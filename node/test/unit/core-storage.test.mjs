import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  BoundedRingBuffer,
  getMongoCollectionSpecs,
  getMysqlSchemaSql,
  getPostgresSchemaSql,
  NodeWatchEngine,
  normalizeAndFingerprintError,
  runWithTraceContext,
  SqliteStorageAdapter,
  TelemetryRedactor,
  validateAndResolveConfig,
} from "../../dist/index.mjs";

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("BoundedRingBuffer enforces capacity and drains oldest-first", () => {
  const buf = new BoundedRingBuffer(3);
  assert.equal(buf.push(1), true);
  assert.equal(buf.push(2), true);
  assert.equal(buf.push(3), true);
  assert.equal(buf.push(4), false); // evicts 1
  assert.equal(buf.droppedCount, 1);
  assert.equal(buf.size, 3);
  assert.deepEqual(buf.drain(2), [2, 3]);
  assert.deepEqual(buf.drainAll(), [4]);
  assert.equal(buf.size, 0);
});

test("TelemetryRedactor scrubs headers, query params, URIs, circular objects, and hashes IPs", () => {
  const redactor = new TelemetryRedactor({
    redactHeaders: ["authorization", "cookie"],
    redactBodyFields: ["password", "token"],
    redactQueryParams: ["api_key"],
    captureIpHash: true,
  });

  assert.equal(
    redactor.redactUrlPath("/v1/orders?status=open&api_key=secret123"),
    "/v1/orders?status=open&api_key=%5BREDACTED%5D"
  );

  const headers = redactor.redactHeaders({
    authorization: "Bearer abc.def.ghi",
    "x-request-id": "req-1",
  });
  assert.equal(headers.authorization, "[REDACTED]");
  assert.equal(headers["x-request-id"], "req-1");

  const payload = { user: "alice", password: "pw", url: "postgres://admin:pw@localhost:5432/app" };
  payload.self = payload;
  const cleaned = redactor.redactObject(payload);
  assert.equal(cleaned.password, "[REDACTED]");
  assert.equal(cleaned.url, "postgres://***@localhost:5432/app");
  assert.equal(cleaned.self, "[CIRCULAR]");

  const hash1 = redactor.hashIp("192.168.1.10");
  const hash2 = redactor.hashIp("192.168.1.10");
  assert.equal(hash1, hash2);
  assert.equal(hash1?.length, 16);
});

test("normalizeAndFingerprintError groups dynamic IDs into stable fingerprints", () => {
  const errA = new Error("Order 12345 failed for user 550e8400-e29b-41d4-a716-446655440000");
  const errB = new Error("Order 98765 failed for user 11111111-2222-3333-4444-555555555555");
  const fpA = normalizeAndFingerprintError(errA);
  const fpB = normalizeAndFingerprintError(errB);
  assert.equal(fpA.fingerprint, fpB.fingerprint);
  assert.equal(fpA.name, "Error");
});

test("Mode 2 schema generators emit valid table/collection definitions", () => {
  assert.match(getPostgresSchemaSql("nw_"), /CREATE TABLE IF NOT EXISTS nw_request_logs/);
  assert.match(getMysqlSchemaSql("custom_"), /CREATE TABLE IF NOT EXISTS custom_error_groups/);
  const mongo = getMongoCollectionSpecs("nw_");
  assert.ok(mongo.some((c) => c.collection === "nw_request_logs" && c.indexes.some((i) => i.expireAfterSeconds === 0)));
});

test("SqliteStorageAdapter auto-initializes .nodewatch, writes batches, queries metrics/errors, and prunes retention", async () => {
  const dir = makeTempDir("nw-sqlite-");
  try {
    const cfg = validateAndResolveConfig(
      { app: { name: "orders-api", environment: "test" }, storage: { retention: "7d" } },
      { cwd: dir, captureProcessErrors: false }
    );
    const engine = await NodeWatchEngine.create({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "orders-api", environment: "test" },
      performance: { flushIntervalMs: 5000, batchSize: 50 },
    });

    assert.ok(fs.existsSync(path.join(dir, ".nodewatch", "nodewatch.db")));
    assert.ok(fs.existsSync(path.join(dir, ".nodewatch", "logs")));

    runWithTraceContext({ traceId: "trace-abc", route: "/checkout", method: "POST" }, () => {
      engine.log("info", "Checkout started for postgres://user:pass@localhost/db", { password: "hidden", step: 1 });
      engine.captureError(new Error("Payment gateway timeout 42"));
      engine.captureError(new Error("Payment gateway timeout 99"));
    });

    engine.recordRequest({ method: "GET", path: "/health", route: "/health", statusCode: 200, durationMs: 12 });
    engine.recordRequest({ method: "POST", path: "/checkout", route: "/checkout", statusCode: 500, durationMs: 650 });

    const flushed = await engine.flush();
    assert.equal(flushed, 5);

    const metrics = await engine.storage.queryMetrics({ projectId: cfg.app.projectId });
    assert.equal(metrics.totalRequests, 2);
    assert.equal(metrics.errorRequests, 1);
    assert.equal(metrics.slowRequests, 1);
    assert.equal(metrics.statusBuckets["2xx"], 1);
    assert.equal(metrics.statusBuckets["5xx"], 1);
    assert.ok(metrics.p95DurationMs >= 12);

    const logs = await engine.storage.queryLogs({ projectId: cfg.app.projectId });
    assert.equal(logs.total, 1);
    assert.equal(logs.items[0].traceId, "trace-abc");
    assert.equal(logs.items[0].meta?.password, "[REDACTED]");
    assert.match(logs.items[0].message, /postgres:\/\/\*\*\*@localhost\/db/);

    const errors = await engine.storage.queryErrors({ projectId: cfg.app.projectId });
    assert.equal(errors.total, 1);
    assert.equal(errors.items[0].occurrenceCount, 2);

    const pruned = await engine.storage.pruneBefore(Date.now() + 10_000);
    assert.ok(pruned.deletedRows >= 4);

    // Persistent monthly NDJSON log file verification + month expiry pruning
    const nowDt = new Date();
    const curYm = `${nowDt.getUTCFullYear()}-${String(nowDt.getUTCMonth() + 1).padStart(2, "0")}`;
    const curLogFile = path.join(cfg.storage.logsDir, `app-${curYm}.ndjson`);
    assert.ok(fs.existsSync(curLogFile), `Expected persisted monthly log file ${curLogFile}`);
    assert.match(fs.readFileSync(curLogFile, "utf8"), /Checkout started/);

    const oldFile = path.join(cfg.storage.logsDir, "app-2020-01.ndjson");
    fs.writeFileSync(oldFile, '{"level":"info","message":"expired"}\n', "utf8");
    const cleanRes = await engine.runRetentionCleanup(Date.now());
    assert.equal(cleanRes.deletedLogFiles, 1);
    assert.equal(fs.existsSync(oldFile), false);
    assert.equal(fs.existsSync(curLogFile), true);

    await engine.shutdown();

    // Verify autoMigrate: false throws cleanly on fresh unmigrated DB
    const dir2 = makeTempDir("nw-sqlite-nomig-");
    try {
      const cfgNoMig = validateAndResolveConfig(
        { app: { name: "x" }, storage: { autoMigrate: false } },
        { cwd: dir2, captureProcessErrors: false }
      );
      const adapter = new SqliteStorageAdapter(cfgNoMig);
      await assert.rejects(() => adapter.init(), /autoMigrate is disabled/);
      await adapter.close();
    } finally {
      fs.rmSync(dir2, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

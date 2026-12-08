import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  MongoMonitorAdapter,
  MysqlMonitorAdapter,
  NodeWatchClient,
  NodeWatchEngine,
  PostgresMonitorAdapter,
  sanitizeQueryFingerprint,
} from "../../dist/index.mjs";

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("sanitizeQueryFingerprint strips string and numeric literals", () => {
  const fp = sanitizeQueryFingerprint("SELECT * FROM users WHERE email = 'a@b.com' AND id = 42 LIMIT 10");
  assert.equal(fp, "SELECT * FROM users WHERE email = '?' AND id = ? LIMIT ?");
});

test("PostgresMonitorAdapter collects health, pool, size, locks, slow queries and wraps client", async () => {
  const slowCaptured = [];
  const mockPg = {
    Pool: class {
      waitingCount = 1;
      async query(sql) {
        if (sql.includes("SELECT 1")) return { rows: [{ ok: 1 }] };
        if (sql.includes("pg_stat_activity")) return { rows: [{ active_count: 4, idle_count: 6 }] };
        if (sql.includes("SHOW max_connections")) return { rows: [{ max_connections: "50" }] };
        if (sql.includes("pg_database_size")) return { rows: [{ db_size: "1048576", deadlocks: 0, locks: 3 }] };
        if (sql.includes("pg_stat_statements")) {
          return { rows: [{ query: "SELECT * FROM orders WHERE id = 123", mean_exec_time: 310.5, calls: 4 }] };
        }
        return { rows: [] };
      }
      async end() {}
    },
  };

  const adapter = new PostgresMonitorAdapter(
    "primary",
    { type: "postgres", connectionString: "postgres://u:p@localhost/db", slowQueryThresholdMs: 20 },
    process.cwd(),
    (fp, dur) => slowCaptured.push({ fp, dur }),
    mockPg
  );

  const stats = await adapter.collectStats();
  assert.equal(stats.health.status, "up");
  assert.equal(stats.pool?.activeConnections, 4);
  assert.equal(stats.pool?.idleConnections, 6);
  assert.equal(stats.pool?.maxConnections, 50);
  assert.equal(stats.pool?.utilizationPercent, 20);
  assert.equal(stats.storage?.databaseSizeBytes, 1048576);
  assert.equal(stats.storage?.activeLocks, 3);
  assert.equal(stats.slowQueries.length, 1);
  assert.equal(stats.slowQueries[0].fingerprint, "SELECT * FROM orders WHERE id = ?");

  // Instrument an app pool and verify slow query capture
  const appPool = adapter.instrumentClient({
    async query(_sql) {
      await new Promise((r) => setTimeout(r, 30));
      return { rows: [] };
    },
  });
  await appPool.query("SELECT * FROM payments WHERE amount > 500");
  assert.equal(slowCaptured.length, 1);
  assert.equal(slowCaptured[0].fp, "SELECT * FROM payments WHERE amount > ?");

  await adapter.disconnect();
});

test("MysqlMonitorAdapter collects stats and degrades gracefully when performance_schema fails", async () => {
  const mockMysql = {
    createPool() {
      return {
        async query(sql) {
          if (sql.includes("SELECT 1")) return [[{ ok: 1 }], []];
          if (sql.includes("SHOW GLOBAL STATUS")) {
            return [
              [
                { Variable_name: "Threads_connected", Value: "12" },
                { Variable_name: "Threads_running", Value: "3" },
                { Variable_name: "Innodb_row_lock_current_waits", Value: "1" },
              ],
              [],
            ];
          }
          if (sql.includes("SHOW VARIABLES")) return [[{ Value: "100" }], []];
          if (sql.includes("information_schema.TABLES")) return [[{ db_size: 2048000, table_count: 14 }], []];
          if (sql.includes("performance_schema")) throw new Error("SELECT command denied");
          return [[], []];
        },
        async end() {},
      };
    },
  };

  const adapter = new MysqlMonitorAdapter(
    "reporting",
    { type: "mysql", host: "localhost", database: "app" },
    process.cwd(),
    undefined,
    mockMysql
  );

  const stats = await adapter.collectStats();
  assert.equal(stats.health.status, "up");
  assert.equal(stats.pool?.activeConnections, 3);
  assert.equal(stats.pool?.idleConnections, 9);
  assert.equal(stats.storage?.databaseSizeBytes, 2048000);
  assert.equal(stats.storage?.tableOrCollectionCount, 14);
  assert.equal(stats.slowQueries.length, 0);
  await adapter.disconnect();
});

test("MongoMonitorAdapter collects stats and handles unprivileged serverStatus gracefully", async () => {
  const mockMongo = {
    MongoClient: class {
      async connect() {}
      db() {
        return {
          async command(cmd) {
            if (cmd.ping) return { ok: 1 };
            if (cmd.dbStats) return { dataSize: 4096, indexSize: 1024, collections: 5 };
            return {};
          },
          admin() {
            return {
              async command() {
                throw new Error("not authorized on admin to execute command serverStatus");
              },
            };
          },
        };
      }
      async close() {}
    },
  };

  const adapter = new MongoMonitorAdapter(
    "mongo_main",
    { type: "mongodb", host: "127.0.0.1", database: "shop" },
    process.cwd(),
    mockMongo
  );

  const stats = await adapter.collectStats();
  assert.equal(stats.health.status, "up");
  assert.equal(stats.storage?.databaseSizeBytes, 5120);
  assert.equal(stats.storage?.tableOrCollectionCount, 5);
  assert.equal(stats.pool, undefined);
  await adapter.disconnect();
});

test("Missing optional DB driver never crashes app and reports redacted down status", async () => {
  const dir = makeTempDir("nw-db-missing-");
  try {
    const adapter = new PostgresMonitorAdapter(
      "primary",
      { type: "postgres", connectionString: "postgres://user:secretpass@127.0.0.1:5432/mydb" },
      dir
    );
    const health = await adapter.checkHealth();
    assert.equal(health.status, "down");
    assert.match(health.error ?? "", /Optional database driver "pg" is not installed/);

    const engine = await NodeWatchEngine.create({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "db-test" },
    });
    engine.recordDbMetric({
      connectionName: "primary",
      dbType: "postgres",
      timestamp: Date.now(),
      status: "down",
      latencyMs: 5,
      error: "Connection failed for postgres://admin:topsecret@db:5432/app",
    });
    await engine.flush();
    const metrics = await engine.storage.queryDbMetrics({ connectionName: "primary" });
    assert.equal(metrics.length, 1);
    assert.match(metrics[0].error ?? "", /postgres:\/\/\*\*\*@db:5432\/app/);
    await engine.shutdown();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("instrumentDatabase and trackQuery log all query hits (fast, slow, and failed) and expose queryLogs", async () => {
  const dir = makeTempDir("nw-db-qlog-");
  const nw = new NodeWatchClient();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "db-query-log-test" },
      monitoring: { database: true, logs: true },
      database: {
        bjv: {
          type: "postgres",
          host: "127.0.0.1",
          port: 5432,
          database: "bjv",
          slowQueryThresholdMs: 25,
          logQueries: true,
        },
      },
      dashboard: { enabled: true, mode: "builtin", basePath: "/_nodewatch" },
    });

    const pool = nw.instrumentDatabase("bjv", {
      async query(sql) {
        if (sql.includes("fail_me")) {
          throw new Error("relation missing");
        }
        return { rows: [{ ok: 1 }] };
      },
    });

    await pool.query("SELECT * FROM users WHERE id = 42");
    nw.trackQuery("bjv", "SELECT * FROM orders WHERE total > 500", 48.5);
    await assert.rejects(() => pool.query("SELECT * FROM fail_me"), /relation missing/);
    await nw.flush();

    const engine = nw.getEngine();
    const logs = await engine.storage.queryLogs({});
    assert.equal(logs.total, 3);
    assert.ok(logs.items.some((l) => l.level === "info" && l.message.includes("SELECT * FROM users WHERE id = ?")));
    assert.ok(logs.items.some((l) => l.level === "warn" && l.message.includes("[SLOW]") && l.meta?.slow === true));
    assert.ok(logs.items.some((l) => l.level === "error" && l.meta?.ok === false && String(l.meta?.error).includes("relation missing")));

    const dbRes = await engine.storage.queryDbSlowQueries({ connectionName: "bjv" });
    assert.equal(dbRes.length, 1);
    assert.equal(dbRes[0].fingerprint, "SELECT * FROM orders WHERE total > ?");
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

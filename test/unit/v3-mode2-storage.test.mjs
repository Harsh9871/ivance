import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  MongoStorageAdapter,
  MysqlStorageAdapter,
  PostgresStorageAdapter,
  validateAndResolveConfig,
} from "../../dist/index.mjs";

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("PostgresStorageAdapter initializes schema, runs migrations, writes batches, and queries metrics/analytics", async () => {
  const executedSql = [];
  let errorGroupRow = { id: "grp-1", project_id: "p1", fingerprint: "fp1", name: "Error", message: "boom", occurrence_count: 1, first_seen_at: 1000, last_seen_at: 1000, status: "open" };
  const mockPg = {
    Pool: class {
      async query(sql, params) {
        executedSql.push({ sql, params });
        if (sql.includes("to_regclass")) return { rows: [{ tbl: null }] };
        if (sql.includes("COUNT(*)")) return { rows: [{ cnt: 1 }] };
        if (sql.includes("FROM custom_request_logs")) {
          return { rows: [{ timestamp: 1000, method: "GET", route_key: "/ok", status_code: 200, duration_ms: 15, is_slow: false }] };
        }
        if (sql.includes("FROM custom_error_groups")) return { rows: [errorGroupRow] };
        if (sql.includes("UPDATE custom_error_groups")) return { rows: [], rowCount: 1 };
        if (sql.includes("DELETE FROM")) return { rows: [], rowCount: 2 };
        return { rows: [] };
      }
      async connect() {
        return {
          query: async (sql, params) => {
            executedSql.push({ sql, params });
            if (sql.includes("FROM custom_migrations")) return { rows: [] };
            if (sql.includes("RETURNING id")) return { rows: [{ id: "grp-1" }] };
            return { rows: [] };
          },
          release() {},
        };
      }
      async end() {}
    },
  };

  const cfg = validateAndResolveConfig({
    app: { name: "pg-app" },
    storage: { type: "postgres", connectionString: "postgres://u:p@localhost/nw", tablePrefix: "custom_" },
  });
  const adapter = new PostgresStorageAdapter(cfg, mockPg);
  await adapter.init();
  assert.ok(executedSql.some((e) => e.sql.includes("CREATE TABLE IF NOT EXISTS custom_request_logs")));
  assert.ok(executedSql.some((e) => e.sql.includes("INSERT INTO custom_migrations")));

  await adapter.writeBatch({
    requests: [{ kind: "request", id: "r1", projectId: cfg.app.projectId, timestamp: 1000, method: "GET", path: "/ok", statusCode: 200, durationMs: 15, isSlow: false }],
    logs: [{ kind: "log", id: "l1", projectId: cfg.app.projectId, timestamp: 1000, level: "info", message: "hello" }],
    errors: [{ kind: "error", id: "e1", projectId: cfg.app.projectId, timestamp: 1000, fingerprint: "fp1", name: "Error", message: "boom" }],
    dbMetrics: [],
    dbSlowQueries: [],
    healthSnapshots: [],
    systemMetrics: [],
    jobs: [],
    analytics: [{ kind: "analytics", id: "a1", projectId: cfg.app.projectId, visitorId: "v1", sessionId: "s1", eventType: "pageview", eventName: "/home", timestamp: 1000 }],
    customMetrics: [],
    securityEvents: [],
  });

  const metrics = await adapter.queryMetrics({ projectId: cfg.app.projectId, from: 0, to: 5000 });
  assert.equal(metrics.totalRequests, 1);
  assert.equal(await adapter.updateErrorStatus("grp-1", "resolved"), true);
  const pruned = await adapter.pruneBefore(2000);
  assert.ok(pruned.deletedRows > 0);
  await adapter.close();

  // autoMigrate: false guard
  const cfgNoMig = validateAndResolveConfig({
    app: { name: "pg-app" },
    storage: { type: "postgres", connectionString: "postgres://u:p@localhost/nw", autoMigrate: false, tablePrefix: "custom_" },
  });
  const adapterNoMig = new PostgresStorageAdapter(cfgNoMig, mockPg);
  await assert.rejects(() => adapterNoMig.init(), /autoMigrate is disabled/);
});

test("MysqlStorageAdapter initializes schema, runs migrations, writes batches, and queries requests", async () => {
  const executed = [];
  const mockMysql = {
    createPool() {
      return {
        async query(sql, params) {
          executed.push({ sql, params });
          if (sql.includes("SHOW TABLES LIKE")) return [[], []];
          if (sql.includes("FROM nw_migrations")) return [[], []];
          if (sql.includes("COUNT(*)")) return [[{ cnt: 1 }], []];
          if (sql.includes("FROM nw_request_logs")) {
            return [[{ id: "r1", project_id: "p1", timestamp: 1000, method: "POST", path: "/pay", route: "/pay", status_code: 201, duration_ms: 42, is_slow: 0 }], []];
          }
          if (sql.includes("UPDATE nw_error_groups")) return [{ affectedRows: 1 }, []];
          if (sql.includes("DELETE FROM")) return [{ affectedRows: 1 }, []];
          return [[], []];
        },
        async getConnection() {
          return {
            async beginTransaction() {},
            async query(sql, params) {
              executed.push({ sql, params });
              if (sql.includes("SELECT id FROM nw_error_groups")) return [[{ id: "g1" }], []];
              return [[], []];
            },
            async commit() {},
            async rollback() {},
            release() {},
          };
        },
        async end() {},
      };
    },
  };

  const cfg = validateAndResolveConfig({
    app: { name: "mysql-app" },
    storage: { type: "mysql", connectionString: "mysql://u:p@localhost/nw" },
  });
  const adapter = new MysqlStorageAdapter(cfg, mockMysql);
  await adapter.init();
  assert.ok(executed.some((e) => e.sql.includes("CREATE TABLE IF NOT EXISTS nw_analytics_events")));

  const reqs = await adapter.queryRequests({ method: "POST" });
  assert.equal(reqs.total, 1);
  assert.equal(reqs.items[0].method, "POST");
  assert.equal(await adapter.updateErrorStatus("g1", "ignored"), true);
  await adapter.close();
});

test("MongoStorageAdapter creates collections/indexes/TTL, writes batches, and queries analytics", async () => {
  const collections = new Map();
  const createdIndexes = [];

  function getCol(name) {
    if (!collections.has(name)) collections.set(name, []);
    const docs = collections.get(name);
    return {
      async createIndex(keys, opts) {
        createdIndexes.push({ name, keys, opts });
      },
      async insertMany(items) {
        docs.push(...items);
      },
      async updateOne(filter, update, opts) {
        let found = docs.find((d) => Object.entries(filter).every(([k, v]) => d[k] === v));
        if (!found && opts?.upsert) {
          found = { ...(update.$setOnInsert ?? {}), ...filter };
          docs.push(found);
        }
        if (found) {
          if (update.$set) Object.assign(found, update.$set);
          if (update.$inc) {
            for (const [k, v] of Object.entries(update.$inc)) {
              found[k] = Number(found[k] ?? 0) + Number(v);
            }
          }
          return { matchedCount: 1, modifiedCount: 1 };
        }
        return { matchedCount: 0, modifiedCount: 0 };
      },
      async findOne(filter) {
        return docs.find((d) => Object.entries(filter).every(([k, v]) => d[k] === v)) ?? null;
      },
      find(filter) {
        let res = docs.filter((d) =>
          Object.entries(filter).every(([k, v]) => {
            if (v && typeof v === "object" && ("$gte" in v || "$lte" in v)) {
              const val = Number(d[k]);
              if (v.$gte !== undefined && val < v.$gte) return false;
              if (v.$lte !== undefined && val > v.$lte) return false;
              return true;
            }
            return d[k] === v;
          })
        );
        const cursor = {
          sort() { return cursor; },
          skip(n) { res = res.slice(n); return cursor; },
          limit(n) { res = res.slice(0, n); return cursor; },
          async toArray() { return res; },
        };
        return cursor;
      },
      async countDocuments(filter) {
        return (await this.find(filter).toArray()).length;
      },
      async deleteMany() {
        const count = docs.length;
        docs.length = 0;
        return { deletedCount: count };
      },
    };
  }

  const mockMongo = {
    MongoClient: class {
      async connect() {}
      db() {
        return {
          collection: getCol,
          listCollections() { return { async toArray() { return []; } }; },
          async command() { return { ok: 1 }; },
        };
      }
      async close() {}
    },
  };

  const cfg = validateAndResolveConfig({
    app: { name: "mongo-app" },
    storage: { type: "mongodb", connectionString: "mongodb://localhost:27017/nw" },
  });
  const adapter = new MongoStorageAdapter(cfg, mockMongo);
  await adapter.init();
  assert.ok(createdIndexes.some((i) => i.name === "nw_request_logs" && i.opts?.expireAfterSeconds === 0));

  await adapter.writeBatch({
    requests: [{ kind: "request", id: "r1", projectId: cfg.app.projectId, timestamp: 1000, method: "GET", path: "/m", statusCode: 200, durationMs: 12, isSlow: false }],
    logs: [],
    errors: [{ kind: "error", id: "e1", projectId: cfg.app.projectId, timestamp: 1000, fingerprint: "fp1", name: "Error", message: "mongo boom" }],
    dbMetrics: [],
    dbSlowQueries: [],
    healthSnapshots: [],
    systemMetrics: [],
    jobs: [],
    analytics: [
      { kind: "analytics", id: "a1", projectId: cfg.app.projectId, visitorId: "v1", sessionId: "s1", eventType: "pageview", eventName: "/start", timestamp: 1000 },
      { kind: "analytics", id: "a2", projectId: cfg.app.projectId, visitorId: "v1", sessionId: "s1", eventType: "conversion", eventName: "paid", value: 50, timestamp: 1100 },
    ],
    customMetrics: [],
    securityEvents: [],
  });

  const an = await adapter.queryAnalytics({ funnelSteps: ["/start", "paid"] });
  assert.equal(an.uniqueVisitors, 1);
  assert.equal(an.conversions, 1);
  assert.equal(an.funnel[1].conversionPercent, 100);

  const errs = await adapter.queryErrors({});
  assert.equal(errs.total, 1);
  assert.equal(await adapter.updateErrorStatus(errs.items[0].id, "resolved"), true);
  await adapter.close();

  // Verify missing driver error message on fresh directory
  const dir = makeTempDir("nw-no-pg-");
  try {
    const missingCfg = validateAndResolveConfig(
      { app: { name: "x" }, storage: { type: "postgres", connectionString: "postgres://u:p@localhost/nw" } },
      { cwd: dir }
    );
    const missingAdapter = new PostgresStorageAdapter(missingCfg);
    await assert.rejects(() => missingAdapter.init(), /Optional database driver "pg" is not installed/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  defineConfig,
  loadAndResolveConfig,
  NodeWatchConfigError,
  parseDurationMs,
  sanitizeConfigForDisplay,
} from "../../dist/index.mjs";

const require = createRequire(import.meta.url);

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("CJS and ESM exports expose defineConfig and config utilities", () => {
  const cjs = require("../../dist/index.cjs");
  assert.equal(typeof cjs.defineConfig, "function");
  assert.equal(typeof cjs.loadAndResolveConfig, "function");
  assert.equal(typeof defineConfig, "function");
});

test("auto-discovers nodewatch.config.js (CJS) and resolves defaults", async () => {
  const dir = makeTempDir("nw-cfg-js-");
  try {
    fs.writeFileSync(
      path.join(dir, "nodewatch.config.js"),
      `module.exports = {
        app: { name: "shop-api", environment: "production" },
        dashboard: { enabled: true, mode: "builtin" },
        storage: { retention: "14d" }
      };`
    );

    const cfg = await loadAndResolveConfig({ cwd: dir }, {});
    assert.equal(cfg.app.name, "shop-api");
    assert.equal(cfg.app.environment, "production");
    assert.equal(cfg.storage.type, "sqlite");
    assert.equal(cfg.storage.path, path.join(dir, ".nodewatch", "nodewatch.db"));
    assert.equal(cfg.storage.retentionMs, 14 * 24 * 60 * 60 * 1000);
    assert.equal(cfg.dashboard.mode, "builtin");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("auto-discovers nodewatch.config.ts natively and supports defineConfig", async () => {
  const dir = makeTempDir("nw-cfg-ts-");
  try {
    fs.writeFileSync(
      path.join(dir, "nodewatch.config.ts"),
      `export default {
        app: { name: "ts-service", environment: "staging" },
        dashboard: { enabled: true, mode: "api", port: 4321 },
        monitoring: { logs: true, errors: true, apiMetrics: true }
      };`
    );

    const cfg = await loadAndResolveConfig({ cwd: dir }, {});
    assert.equal(cfg.app.name, "ts-service");
    assert.equal(cfg.app.environment, "staging");
    assert.equal(cfg.dashboard.mode, "api");
    assert.equal(cfg.dashboard.port, 4321);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("resolves env references, env overrides, and redacts secrets cleanly", async () => {
  const dir = makeTempDir("nw-cfg-env-");
  try {
    fs.writeFileSync(
      path.join(dir, "custom.config.mjs"),
      `export default {
        app: { name: "billing", environment: "production" },
        database: {
          primary: {
            type: "postgres",
            connectionString: "\${DATABASE_URL}"
          }
        },
        dashboard: {
          auth: { apiKey: "env:NW_API_KEY" }
        },
        env: {
          production: {
            performance: { sampleRate: 0.25 }
          }
        }
      };`
    );

    const cfg = await loadAndResolveConfig(
      { cwd: dir, configPath: "./custom.config.mjs" },
      {
        DATABASE_URL: "postgres://admin:supersecret@db.internal:5432/prod",
        NW_API_KEY: "secret-key-123",
      }
    );

    assert.equal(cfg.database.primary?.connectionString, "postgres://admin:supersecret@db.internal:5432/prod");
    assert.equal(cfg.dashboard.auth?.apiKey, "secret-key-123");
    assert.equal(cfg.performance.sampleRate, 0.25);

    const safe = sanitizeConfigForDisplay(cfg);
    assert.equal(safe.database.primary?.connectionString, "postgres://***@db.internal:5432/prod");
    assert.equal(safe.dashboard.auth?.apiKey, "[REDACTED]");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("throws clear NodeWatchConfigError on invalid config values", async () => {
  const dir = makeTempDir("nw-cfg-err-");
  try {
    await assert.rejects(
      () =>
        loadAndResolveConfig(
          {
            cwd: dir,
            app: { name: "bad" },
            storage: { type: "postgres" },
          },
          {}
        ),
      (err) => err instanceof NodeWatchConfigError && err.path === "storage"
    );

    await assert.rejects(
      () =>
        loadAndResolveConfig(
          {
            cwd: dir,
            app: { name: "bad" },
            storage: { retention: "forever" },
          },
          {}
        ),
      (err) => err instanceof NodeWatchConfigError && err.path === "storage.retention"
    );

    assert.equal(parseDurationMs("24h"), 24 * 60 * 60 * 1000);
    assert.equal(parseDurationMs("3mo"), 3 * 30 * 24 * 60 * 60 * 1000);

    const monthCfg = await loadAndResolveConfig(
      {
        cwd: dir,
        app: { name: "month-app" },
        storage: { retentionMonths: 6, persistLogs: true },
      },
      {}
    );
    assert.equal(monthCfg.storage.retention, "6mo");
    assert.equal(monthCfg.storage.retentionMonths, 6);
    assert.equal(monthCfg.storage.retentionMs, 6 * 30 * 24 * 60 * 60 * 1000);
    assert.equal(monthCfg.storage.persistLogs, true);
    assert.equal(monthCfg.storage.logsDir, path.join(dir, ".nodewatch", "logs"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("auto-loads optional IVANCE_SECRET from .env and supports opt-in autoGenerateSecret", async () => {
  const dir = makeTempDir("nw-cfg-secret-");
  try {
    // 1) Optional by default: no .env secret leaves auth undefined
    const noSecretCfg = await loadAndResolveConfig({ cwd: dir, app: { name: "open-app" } }, {});
    assert.equal(noSecretCfg.dashboard.auth, undefined);
    assert.equal(noSecretCfg.dashboard.devtools.traceHeaders, true);
    assert.equal(noSecretCfg.dashboard.devtools.autoGenerateSecret, false);

    // 2) Auto-reads IVANCE_SECRET from .env
    fs.writeFileSync(path.join(dir, ".env"), '# local dev secret\nIVANCE_SECRET="dotenv-secret-42"\n');
    const localEnv = {};
    const dotEnvCfg = await loadAndResolveConfig({ cwd: dir, app: { name: "env-app" } }, localEnv);
    assert.equal(dotEnvCfg.dashboard.auth?.apiKey, "dotenv-secret-42");
    assert.equal(dotEnvCfg.dashboard.devtools.secret, "dotenv-secret-42");
    assert.equal(localEnv.IVANCE_SECRET, "dotenv-secret-42");

    // 3) Opt-in autoGenerateSecret writes IVANCE_SECRET into a fresh .env
    const genDir = makeTempDir("nw-cfg-gensecret-");
    try {
      const genEnv = {};
      const genCfg = await loadAndResolveConfig(
        {
          cwd: genDir,
          app: { name: "auto-sec-app" },
          dashboard: { devtools: { autoGenerateSecret: true } },
        },
        genEnv
      );
      assert.ok(genCfg.dashboard.auth?.apiKey?.startsWith("iv_"));
      assert.equal(genCfg.dashboard.devtools.secret, genCfg.dashboard.auth?.apiKey);
      const written = fs.readFileSync(path.join(genDir, ".env"), "utf8");
      assert.ok(written.includes(`IVANCE_SECRET=${genCfg.dashboard.auth?.apiKey}`));
    } finally {
      fs.rmSync(genDir, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

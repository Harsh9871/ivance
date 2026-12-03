# NodeWatch Release Verification Log

Automated test, typecheck, and benchmark verification records generated via `npm run test:report`.

## Release Verification — v2.0.0 (2026-12-03)

- **Branch / Commit**: `feat/v3-verification-report` @ `0cd74f1`
- **Node.js**: `v24.22.1` (linux x64)
- **Typecheck (`tsc --noEmit`)**: PASS
- **Test Summary**: **30/30 passed**, 0 failed, 0 skipped (2977 ms)

| Test Suite | Passed | Failed | Skipped | Duration |
| :--- | :---: | :---: | :---: | ---: |
| `test/integration/api-dashboard.test.mjs` | 3 | 0 | 0 | 103.3 ms |
| `test/integration/frameworks.test.mjs` | 4 | 0 | 0 | 236.1 ms |
| `test/integration/npm-pack.test.mjs` | 1 | 0 | 0 | 1337.4 ms |
| `test/integration/v2-infrastructure.test.mjs` | 1 | 0 | 0 | 68.7 ms |
| `test/unit/config.test.mjs` | 5 | 0 | 0 | 56.9 ms |
| `test/unit/core-storage.test.mjs` | 5 | 0 | 0 | 22.1 ms |
| `test/unit/db-monitors.test.mjs` | 5 | 0 | 0 | 55.1 ms |
| `test/unit/jobs-alerts.test.mjs` | 3 | 0 | 0 | 58.8 ms |
| `test/unit/system-agent.test.mjs` | 3 | 0 | 0 | 28.0 ms |

<details>
<summary>Detailed test cases for v2.0.0 (30 cases)</summary>

- **`test/integration/api-dashboard.test.mjs`**
  - [PASS] builtin mode mounts dashboard UI with watermark and authenticated APIs on Express (63.2 ms)
  - [PASS] api mode serves standalone REST API with Bearer auth and disables HTML UI (24.5 ms)
  - [PASS] disabled mode still collects metrics while disabling dashboard and API endpoints (15.7 ms)
- **`test/integration/frameworks.test.mjs`**
  - [PASS] Express integration (CJS style init + middleware + error handler) (111.2 ms)
  - [PASS] Fastify integration (await init + app.register(nw.fastify)) (88.9 ms)
  - [PASS] Hono integration (app.use('*', nw.hono())) (14.8 ms)
  - [PASS] Generic node:http integration + health check (21.3 ms)
- **`test/integration/npm-pack.test.mjs`**
  - [PASS] npm pack tarball installs cleanly in a fresh project (CJS + ESM + TS config) (1337.4 ms)
- **`test/integration/v2-infrastructure.test.mjs`**
  - [PASS] V2 end-to-end: UbuntuAgent -> /api/ingest/system -> /api/server, /api/jobs, /api/alerts (68.7 ms)
- **`test/unit/config.test.mjs`**
  - [PASS] CJS and ESM exports expose defineConfig and config utilities (4.6 ms)
  - [PASS] auto-discovers nodewatch.config.js (CJS) and resolves defaults (4.3 ms)
  - [PASS] auto-discovers nodewatch.config.ts natively and supports defineConfig (45.1 ms)
  - [PASS] resolves env references, env overrides, and redacts secrets cleanly (1.7 ms)
  - [PASS] throws clear NodeWatchConfigError on invalid config values (1.2 ms)
- **`test/unit/core-storage.test.mjs`**
  - [PASS] BoundedRingBuffer enforces capacity and drains oldest-first (1.8 ms)
  - [PASS] TelemetryRedactor scrubs headers, query params, URIs, circular objects, and hashes IPs (1.3 ms)
  - [PASS] normalizeAndFingerprintError groups dynamic IDs into stable fingerprints (0.6 ms)
  - [PASS] Mode 2 schema generators emit valid table/collection definitions (0.6 ms)
  - [PASS] SqliteStorageAdapter auto-initializes .nodewatch, writes batches, queries metrics/errors, and prunes retention (17.8 ms)
- **`test/unit/db-monitors.test.mjs`**
  - [PASS] sanitizeQueryFingerprint strips string and numeric literals (0.9 ms)
  - [PASS] PostgresMonitorAdapter collects health, pool, size, locks, slow queries and wraps client (32.4 ms)
  - [PASS] MysqlMonitorAdapter collects stats and degrades gracefully when performance_schema fails (1.5 ms)
  - [PASS] MongoMonitorAdapter collects stats and handles unprivileged serverStatus gracefully (1 ms)
  - [PASS] Missing optional DB driver never crashes app and reports redacted down status (19.3 ms)
- **`test/unit/jobs-alerts.test.mjs`**
  - [PASS] trackJob and recordJob track pending, completed, failed, retry counts, and duration (30.4 ms)
  - [PASS] AlertEngine evaluates thresholds, respects cooldown, auto-resolves, and notifies Telegram + Email (16.1 ms)
  - [PASS] sendEmailAlertSmtp completes full SMTP handshake against a local TCP server (12.3 ms)
- **`test/unit/system-agent.test.mjs`**
  - [PASS] Linux /proc parsers extract CPU, memory, network, and disk I/O accurately (3 ms)
  - [PASS] SystemCollector collects live host metrics and persists via NodeWatchEngine (20.6 ms)
  - [PASS] UbuntuAgent ships metrics to remote collector and retains buffer on transient failure (4.5 ms)

</details>

### Benchmark (2000 requests @ concurrency 20)

| Mode | RPS | Avg Latency | p95 | p99 | RSS | Heap Delta |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline Express | 3387.2 | 5.884 ms | 9.618 ms | 19.817 ms | 174.25 MB | 22.54 MB |
| With NodeWatch | 3361.3 | 5.93 ms | 8.908 ms | 15.537 ms | 222.93 MB | 18.86 MB |

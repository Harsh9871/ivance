# NodeWatch Release Verification Log

Automated test, typecheck, and benchmark verification records generated via `npm run test:report`.

## Release Verification — v5.0.1 (2026-12-12)

- **Branch / Commit**: `feat/slow-query-route-nestjs` @ `09e702f`
- **Node.js**: `v24.22.1` (linux x64)
- **Typecheck (`tsc --noEmit`)**: PASS
- **Test Summary**: **48/48 passed**, 0 failed, 0 skipped (7306 ms)

| Test Suite | Passed | Failed | Skipped | Duration |
| :--- | :---: | :---: | :---: | ---: |
| `test/integration/api-dashboard.test.mjs` | 4 | 0 | 0 | 134.1 ms |
| `test/integration/frameworks.test.mjs` | 4 | 0 | 0 | 215.6 ms |
| `test/integration/npm-pack.test.mjs` | 1 | 0 | 0 | 1402.2 ms |
| `test/integration/sse-stream.test.mjs` | 2 | 0 | 0 | 69.2 ms |
| `test/integration/v2-infrastructure.test.mjs` | 1 | 0 | 0 | 68.9 ms |
| `test/integration/v3-analytics-dashboard.test.mjs` | 1 | 0 | 0 | 76.3 ms |
| `test/integration/v4-ecosystem.test.mjs` | 1 | 0 | 0 | 63.7 ms |
| `test/unit/config.test.mjs` | 6 | 0 | 0 | 57.0 ms |
| `test/unit/core-storage.test.mjs` | 5 | 0 | 0 | 26.7 ms |
| `test/unit/db-monitors.test.mjs` | 6 | 0 | 0 | 68.2 ms |
| `test/unit/jobs-alerts.test.mjs` | 3 | 0 | 0 | 58.7 ms |
| `test/unit/system-agent.test.mjs` | 3 | 0 | 0 | 27.5 ms |
| `test/unit/v3-analytics-errors.test.mjs` | 2 | 0 | 0 | 26.9 ms |
| `test/unit/v3-mode2-storage.test.mjs` | 3 | 0 | 0 | 11.0 ms |
| `test/unit/v4-plugins-metrics.test.mjs` | 2 | 0 | 0 | 28.0 ms |
| `test/unit/v4-security-nestjs-webhook.test.mjs` | 4 | 0 | 0 | 84.3 ms |

<details>
<summary>Detailed test cases for v5.0.1 (48 cases)</summary>

- **`test/integration/api-dashboard.test.mjs`**
  - [PASS] builtin mode mounts dashboard UI with watermark and authenticated APIs on Express (80.7 ms)
  - [PASS] devivance trace headers, /api/devtools/handshake, /api/traces/:traceId, and .env IVANCE_SECRET work end-to-end (24.2 ms)
  - [PASS] api mode serves standalone REST API with Bearer auth and disables HTML UI (14.2 ms)
  - [PASS] disabled mode still collects metrics while disabling dashboard and API endpoints (14.9 ms)
- **`test/integration/frameworks.test.mjs`**
  - [PASS] Express integration (CJS style init + middleware + error handler) (106.6 ms)
  - [PASS] Fastify integration (await init + app.register(nw.fastify)) (78.8 ms)
  - [PASS] Hono integration (app.use('*', nw.hono())) (14.9 ms)
  - [PASS] Generic node:http integration + health check (15.2 ms)
- **`test/integration/npm-pack.test.mjs`**
  - [PASS] npm pack tarball installs cleanly in a fresh project (CJS + ESM + TS config) (1402.2 ms)
- **`test/integration/sse-stream.test.mjs`**
  - [PASS] SSE /api/stream enforces auth and pushes live update events on Express (56 ms)
  - [PASS] SSE /api/stream works with Web ReadableStream on Hono (13.2 ms)
- **`test/integration/v2-infrastructure.test.mjs`**
  - [PASS] V2 end-to-end: UbuntuAgent -> /api/ingest/system -> /api/server, /api/jobs, /api/alerts (68.9 ms)
- **`test/integration/v3-analytics-dashboard.test.mjs`**
  - [PASS] V3 end-to-end: analytics funnels, searchable logs, error resolution, and multi-project ingestion (76.3 ms)
- **`test/integration/v4-ecosystem.test.mjs`**
  - [PASS] V4 end-to-end: custom metrics API, security API, plugins, and dashboard tabs (63.7 ms)
- **`test/unit/config.test.mjs`**
  - [PASS] CJS and ESM exports expose defineConfig and config utilities (7.2 ms)
  - [PASS] auto-discovers nodewatch.config.js (CJS) and resolves defaults (4.2 ms)
  - [PASS] auto-discovers nodewatch.config.ts natively and supports defineConfig (40.7 ms)
  - [PASS] resolves env references, env overrides, and redacts secrets cleanly (1.7 ms)
  - [PASS] throws clear NodeWatchConfigError on invalid config values (1.4 ms)
  - [PASS] auto-loads optional IVANCE_SECRET from .env and supports opt-in autoGenerateSecret (1.7 ms)
- **`test/unit/core-storage.test.mjs`**
  - [PASS] BoundedRingBuffer enforces capacity and drains oldest-first (1.5 ms)
  - [PASS] TelemetryRedactor scrubs headers, query params, URIs, circular objects, and hashes IPs (1 ms)
  - [PASS] normalizeAndFingerprintError groups dynamic IDs into stable fingerprints (0.6 ms)
  - [PASS] Mode 2 schema generators emit valid table/collection definitions (0.7 ms)
  - [PASS] SqliteStorageAdapter auto-initializes .nodewatch, writes batches, queries metrics/errors, and prunes retention (23 ms)
- **`test/unit/db-monitors.test.mjs`**
  - [PASS] sanitizeQueryFingerprint strips string and numeric literals (0.9 ms)
  - [PASS] PostgresMonitorAdapter collects health, pool, size, locks, slow queries and wraps client (32.4 ms)
  - [PASS] MysqlMonitorAdapter collects stats and degrades gracefully when performance_schema fails (1.1 ms)
  - [PASS] MongoMonitorAdapter collects stats and handles unprivileged serverStatus gracefully (1 ms)
  - [PASS] Missing optional DB driver never crashes app and reports redacted down status (20 ms)
  - [PASS] instrumentDatabase and trackQuery log all query hits (fast, slow, and failed) and expose queryLogs (12.7 ms)
- **`test/unit/jobs-alerts.test.mjs`**
  - [PASS] trackJob and recordJob track pending, completed, failed, retry counts, and duration (31.5 ms)
  - [PASS] AlertEngine evaluates thresholds, respects cooldown, auto-resolves, and notifies Telegram + Email (15.1 ms)
  - [PASS] sendEmailAlertSmtp completes full SMTP handshake against a local TCP server (12.1 ms)
- **`test/unit/system-agent.test.mjs`**
  - [PASS] Linux /proc parsers extract CPU, memory, network, and disk I/O accurately (1.8 ms)
  - [PASS] SystemCollector collects live host metrics and persists via NodeWatchEngine (21.3 ms)
  - [PASS] UbuntuAgent ships metrics to remote collector and retains buffer on transient failure (4.5 ms)
- **`test/unit/v3-analytics-errors.test.mjs`**
  - [PASS] V3 analytics tracks visitors, sessions, custom events, conversions, and sequential funnels (16.2 ms)
  - [PASS] V3 error lifecycle supports viewing occurrence events and updating group status (10.7 ms)
- **`test/unit/v3-mode2-storage.test.mjs`**
  - [PASS] PostgresStorageAdapter initializes schema, runs migrations, writes batches, and queries metrics/analytics (4.6 ms)
  - [PASS] MysqlStorageAdapter initializes schema, runs migrations, writes batches, and queries requests (3 ms)
  - [PASS] MongoStorageAdapter creates collections/indexes/TTL, writes batches, and queries analytics (3.4 ms)
- **`test/unit/v4-plugins-metrics.test.mjs`**
  - [PASS] V4 plugin architecture runs lifecycle hooks (init, onEvent filter/enrich, onBeforeFlush, shutdown) (18.1 ms)
  - [PASS] V4 custom metrics API records counters, gauges, and histograms in SQLite (9.9 ms)
- **`test/unit/v4-security-nestjs-webhook.test.mjs`**
  - [PASS] detectSuspiciousRequest flags traversal, dotfiles, SQLi, XSS, and scanner UAs (1.1 ms)
  - [PASS] V4 security monitoring records failed logins, rate limits, audit logs, and suspicious Express probes (45.8 ms)
  - [PASS] NestJS interceptor captures controller exceptions and sendWebhookAlert dispatches JSON (13.2 ms)
  - [PASS] NestJS interceptor propagates route/traceId through RxJS Observables and attributes slow queries (24.2 ms)

</details>

## Release Verification — v5.0.0 (2026-12-11)

- **Branch / Commit**: `feat/v5-devivance-extension` @ `e11d762`
- **Node.js**: `v24.22.1` (linux x64)
- **Typecheck (`tsc --noEmit`)**: PASS
- **Test Summary**: **47/47 passed**, 0 failed, 0 skipped (10807 ms)

| Test Suite | Passed | Failed | Skipped | Duration |
| :--- | :---: | :---: | :---: | ---: |
| `test/integration/api-dashboard.test.mjs` | 4 | 0 | 0 | 134.0 ms |
| `test/integration/frameworks.test.mjs` | 4 | 0 | 0 | 220.1 ms |
| `test/integration/npm-pack.test.mjs` | 1 | 0 | 0 | 4138.5 ms |
| `test/integration/sse-stream.test.mjs` | 2 | 0 | 0 | 129.6 ms |
| `test/integration/v2-infrastructure.test.mjs` | 1 | 0 | 0 | 129.9 ms |
| `test/integration/v3-analytics-dashboard.test.mjs` | 1 | 0 | 0 | 141.5 ms |
| `test/integration/v4-ecosystem.test.mjs` | 1 | 0 | 0 | 106.9 ms |
| `test/unit/config.test.mjs` | 6 | 0 | 0 | 64.8 ms |
| `test/unit/core-storage.test.mjs` | 5 | 0 | 0 | 27.4 ms |
| `test/unit/db-monitors.test.mjs` | 6 | 0 | 0 | 64.0 ms |
| `test/unit/jobs-alerts.test.mjs` | 3 | 0 | 0 | 54.0 ms |
| `test/unit/system-agent.test.mjs` | 3 | 0 | 0 | 26.1 ms |
| `test/unit/v3-analytics-errors.test.mjs` | 2 | 0 | 0 | 30.8 ms |
| `test/unit/v3-mode2-storage.test.mjs` | 3 | 0 | 0 | 9.9 ms |
| `test/unit/v4-plugins-metrics.test.mjs` | 2 | 0 | 0 | 30.5 ms |
| `test/unit/v4-security-nestjs-webhook.test.mjs` | 3 | 0 | 0 | 58.8 ms |

<details>
<summary>Detailed test cases for v5.0.0 (47 cases)</summary>

- **`test/integration/api-dashboard.test.mjs`**
  - [PASS] builtin mode mounts dashboard UI with watermark and authenticated APIs on Express (80.8 ms)
  - [PASS] devivance trace headers, /api/devtools/handshake, /api/traces/:traceId, and .env IVANCE_SECRET work end-to-end (23.9 ms)
  - [PASS] api mode serves standalone REST API with Bearer auth and disables HTML UI (15.1 ms)
  - [PASS] disabled mode still collects metrics while disabling dashboard and API endpoints (14.2 ms)
- **`test/integration/frameworks.test.mjs`**
  - [PASS] Express integration (CJS style init + middleware + error handler) (105.7 ms)
  - [PASS] Fastify integration (await init + app.register(nw.fastify)) (84.1 ms)
  - [PASS] Hono integration (app.use('*', nw.hono())) (14.9 ms)
  - [PASS] Generic node:http integration + health check (15.4 ms)
- **`test/integration/npm-pack.test.mjs`**
  - [PASS] npm pack tarball installs cleanly in a fresh project (CJS + ESM + TS config) (4138.5 ms)
- **`test/integration/sse-stream.test.mjs`**
  - [PASS] SSE /api/stream enforces auth and pushes live update events on Express (102.4 ms)
  - [PASS] SSE /api/stream works with Web ReadableStream on Hono (27.2 ms)
- **`test/integration/v2-infrastructure.test.mjs`**
  - [PASS] V2 end-to-end: UbuntuAgent -> /api/ingest/system -> /api/server, /api/jobs, /api/alerts (129.9 ms)
- **`test/integration/v3-analytics-dashboard.test.mjs`**
  - [PASS] V3 end-to-end: analytics funnels, searchable logs, error resolution, and multi-project ingestion (141.5 ms)
- **`test/integration/v4-ecosystem.test.mjs`**
  - [PASS] V4 end-to-end: custom metrics API, security API, plugins, and dashboard tabs (106.9 ms)
- **`test/unit/config.test.mjs`**
  - [PASS] CJS and ESM exports expose defineConfig and config utilities (8.3 ms)
  - [PASS] auto-discovers nodewatch.config.js (CJS) and resolves defaults (4.8 ms)
  - [PASS] auto-discovers nodewatch.config.ts natively and supports defineConfig (46.1 ms)
  - [PASS] resolves env references, env overrides, and redacts secrets cleanly (1.9 ms)
  - [PASS] throws clear NodeWatchConfigError on invalid config values (1.7 ms)
  - [PASS] auto-loads optional IVANCE_SECRET from .env and supports opt-in autoGenerateSecret (1.9 ms)
- **`test/unit/core-storage.test.mjs`**
  - [PASS] BoundedRingBuffer enforces capacity and drains oldest-first (1.5 ms)
  - [PASS] TelemetryRedactor scrubs headers, query params, URIs, circular objects, and hashes IPs (1.1 ms)
  - [PASS] normalizeAndFingerprintError groups dynamic IDs into stable fingerprints (0.7 ms)
  - [PASS] Mode 2 schema generators emit valid table/collection definitions (1.7 ms)
  - [PASS] SqliteStorageAdapter auto-initializes .nodewatch, writes batches, queries metrics/errors, and prunes retention (22.3 ms)
- **`test/unit/db-monitors.test.mjs`**
  - [PASS] sanitizeQueryFingerprint strips string and numeric literals (0.9 ms)
  - [PASS] PostgresMonitorAdapter collects health, pool, size, locks, slow queries and wraps client (31.7 ms)
  - [PASS] MysqlMonitorAdapter collects stats and degrades gracefully when performance_schema fails (1.9 ms)
  - [PASS] MongoMonitorAdapter collects stats and handles unprivileged serverStatus gracefully (0.6 ms)
  - [PASS] Missing optional DB driver never crashes app and reports redacted down status (15.8 ms)
  - [PASS] instrumentDatabase and trackQuery log all query hits (fast, slow, and failed) and expose queryLogs (12.9 ms)
- **`test/unit/jobs-alerts.test.mjs`**
  - [PASS] trackJob and recordJob track pending, completed, failed, retry counts, and duration (30 ms)
  - [PASS] AlertEngine evaluates thresholds, respects cooldown, auto-resolves, and notifies Telegram + Email (12.8 ms)
  - [PASS] sendEmailAlertSmtp completes full SMTP handshake against a local TCP server (11.2 ms)
- **`test/unit/system-agent.test.mjs`**
  - [PASS] Linux /proc parsers extract CPU, memory, network, and disk I/O accurately (1.8 ms)
  - [PASS] SystemCollector collects live host metrics and persists via NodeWatchEngine (20 ms)
  - [PASS] UbuntuAgent ships metrics to remote collector and retains buffer on transient failure (4.3 ms)
- **`test/unit/v3-analytics-errors.test.mjs`**
  - [PASS] V3 analytics tracks visitors, sessions, custom events, conversions, and sequential funnels (20 ms)
  - [PASS] V3 error lifecycle supports viewing occurrence events and updating group status (10.8 ms)
- **`test/unit/v3-mode2-storage.test.mjs`**
  - [PASS] PostgresStorageAdapter initializes schema, runs migrations, writes batches, and queries metrics/analytics (5.6 ms)
  - [PASS] MysqlStorageAdapter initializes schema, runs migrations, writes batches, and queries requests (1.2 ms)
  - [PASS] MongoStorageAdapter creates collections/indexes/TTL, writes batches, and queries analytics (3.1 ms)
- **`test/unit/v4-plugins-metrics.test.mjs`**
  - [PASS] V4 plugin architecture runs lifecycle hooks (init, onEvent filter/enrich, onBeforeFlush, shutdown) (21 ms)
  - [PASS] V4 custom metrics API records counters, gauges, and histograms in SQLite (9.6 ms)
- **`test/unit/v4-security-nestjs-webhook.test.mjs`**
  - [PASS] detectSuspiciousRequest flags traversal, dotfiles, SQLi, XSS, and scanner UAs (1.1 ms)
  - [PASS] V4 security monitoring records failed logins, rate limits, audit logs, and suspicious Express probes (44.4 ms)
  - [PASS] NestJS interceptor captures controller exceptions and sendWebhookAlert dispatches JSON (13.2 ms)

</details>

## Release Verification — v4.5.0 (2026-12-08)

- **Branch / Commit**: `feat/repo-rename-ivance` @ `dddfdad`
- **Node.js**: `v24.22.1` (linux x64)
- **Typecheck (`tsc --noEmit`)**: PASS
- **Test Summary**: **45/45 passed**, 0 failed, 0 skipped (9477 ms)

| Test Suite | Passed | Failed | Skipped | Duration |
| :--- | :---: | :---: | :---: | ---: |
| `test/integration/api-dashboard.test.mjs` | 3 | 0 | 0 | 108.3 ms |
| `test/integration/frameworks.test.mjs` | 4 | 0 | 0 | 212.6 ms |
| `test/integration/npm-pack.test.mjs` | 1 | 0 | 0 | 3694.7 ms |
| `test/integration/sse-stream.test.mjs` | 2 | 0 | 0 | 74.7 ms |
| `test/integration/v2-infrastructure.test.mjs` | 1 | 0 | 0 | 67.0 ms |
| `test/integration/v3-analytics-dashboard.test.mjs` | 1 | 0 | 0 | 72.4 ms |
| `test/integration/v4-ecosystem.test.mjs` | 1 | 0 | 0 | 56.3 ms |
| `test/unit/config.test.mjs` | 5 | 0 | 0 | 55.2 ms |
| `test/unit/core-storage.test.mjs` | 5 | 0 | 0 | 25.0 ms |
| `test/unit/db-monitors.test.mjs` | 6 | 0 | 0 | 66.8 ms |
| `test/unit/jobs-alerts.test.mjs` | 3 | 0 | 0 | 54.4 ms |
| `test/unit/system-agent.test.mjs` | 3 | 0 | 0 | 27.3 ms |
| `test/unit/v3-analytics-errors.test.mjs` | 2 | 0 | 0 | 26.7 ms |
| `test/unit/v3-mode2-storage.test.mjs` | 3 | 0 | 0 | 9.6 ms |
| `test/unit/v4-plugins-metrics.test.mjs` | 2 | 0 | 0 | 29.5 ms |
| `test/unit/v4-security-nestjs-webhook.test.mjs` | 3 | 0 | 0 | 57.4 ms |

<details>
<summary>Detailed test cases for v4.5.0 (45 cases)</summary>

- **`test/integration/api-dashboard.test.mjs`**
  - [PASS] builtin mode mounts dashboard UI with watermark and authenticated APIs on Express (73.8 ms)
  - [PASS] api mode serves standalone REST API with Bearer auth and disables HTML UI (18.4 ms)
  - [PASS] disabled mode still collects metrics while disabling dashboard and API endpoints (16.1 ms)
- **`test/integration/frameworks.test.mjs`**
  - [PASS] Express integration (CJS style init + middleware + error handler) (103.3 ms)
  - [PASS] Fastify integration (await init + app.register(nw.fastify)) (79.1 ms)
  - [PASS] Hono integration (app.use('*', nw.hono())) (15.2 ms)
  - [PASS] Generic node:http integration + health check (15 ms)
- **`test/integration/npm-pack.test.mjs`**
  - [PASS] npm pack tarball installs cleanly in a fresh project (CJS + ESM + TS config) (3694.7 ms)
- **`test/integration/sse-stream.test.mjs`**
  - [PASS] SSE /api/stream enforces auth and pushes live update events on Express (58.7 ms)
  - [PASS] SSE /api/stream works with Web ReadableStream on Hono (16 ms)
- **`test/integration/v2-infrastructure.test.mjs`**
  - [PASS] V2 end-to-end: UbuntuAgent -> /api/ingest/system -> /api/server, /api/jobs, /api/alerts (67 ms)
- **`test/integration/v3-analytics-dashboard.test.mjs`**
  - [PASS] V3 end-to-end: analytics funnels, searchable logs, error resolution, and multi-project ingestion (72.4 ms)
- **`test/integration/v4-ecosystem.test.mjs`**
  - [PASS] V4 end-to-end: custom metrics API, security API, plugins, and dashboard tabs (56.3 ms)
- **`test/unit/config.test.mjs`**
  - [PASS] CJS and ESM exports expose defineConfig and config utilities (7.3 ms)
  - [PASS] auto-discovers nodewatch.config.js (CJS) and resolves defaults (4 ms)
  - [PASS] auto-discovers nodewatch.config.ts natively and supports defineConfig (40.6 ms)
  - [PASS] resolves env references, env overrides, and redacts secrets cleanly (1.7 ms)
  - [PASS] throws clear NodeWatchConfigError on invalid config values (1.5 ms)
- **`test/unit/core-storage.test.mjs`**
  - [PASS] BoundedRingBuffer enforces capacity and drains oldest-first (1.4 ms)
  - [PASS] TelemetryRedactor scrubs headers, query params, URIs, circular objects, and hashes IPs (1 ms)
  - [PASS] normalizeAndFingerprintError groups dynamic IDs into stable fingerprints (0.6 ms)
  - [PASS] Mode 2 schema generators emit valid table/collection definitions (1.8 ms)
  - [PASS] SqliteStorageAdapter auto-initializes .nodewatch, writes batches, queries metrics/errors, and prunes retention (20.1 ms)
- **`test/unit/db-monitors.test.mjs`**
  - [PASS] sanitizeQueryFingerprint strips string and numeric literals (0.9 ms)
  - [PASS] PostgresMonitorAdapter collects health, pool, size, locks, slow queries and wraps client (31.6 ms)
  - [PASS] MysqlMonitorAdapter collects stats and degrades gracefully when performance_schema fails (1.2 ms)
  - [PASS] MongoMonitorAdapter collects stats and handles unprivileged serverStatus gracefully (0.9 ms)
  - [PASS] Missing optional DB driver never crashes app and reports redacted down status (19.5 ms)
  - [PASS] instrumentDatabase and trackQuery log all query hits (fast, slow, and failed) and expose queryLogs (12.7 ms)
- **`test/unit/jobs-alerts.test.mjs`**
  - [PASS] trackJob and recordJob track pending, completed, failed, retry counts, and duration (30 ms)
  - [PASS] AlertEngine evaluates thresholds, respects cooldown, auto-resolves, and notifies Telegram + Email (13.7 ms)
  - [PASS] sendEmailAlertSmtp completes full SMTP handshake against a local TCP server (10.8 ms)
- **`test/unit/system-agent.test.mjs`**
  - [PASS] Linux /proc parsers extract CPU, memory, network, and disk I/O accurately (1.8 ms)
  - [PASS] SystemCollector collects live host metrics and persists via NodeWatchEngine (21.3 ms)
  - [PASS] UbuntuAgent ships metrics to remote collector and retains buffer on transient failure (4.2 ms)
- **`test/unit/v3-analytics-errors.test.mjs`**
  - [PASS] V3 analytics tracks visitors, sessions, custom events, conversions, and sequential funnels (15.9 ms)
  - [PASS] V3 error lifecycle supports viewing occurrence events and updating group status (10.8 ms)
- **`test/unit/v3-mode2-storage.test.mjs`**
  - [PASS] PostgresStorageAdapter initializes schema, runs migrations, writes batches, and queries metrics/analytics (5.3 ms)
  - [PASS] MysqlStorageAdapter initializes schema, runs migrations, writes batches, and queries requests (1.2 ms)
  - [PASS] MongoStorageAdapter creates collections/indexes/TTL, writes batches, and queries analytics (3.1 ms)
- **`test/unit/v4-plugins-metrics.test.mjs`**
  - [PASS] V4 plugin architecture runs lifecycle hooks (init, onEvent filter/enrich, onBeforeFlush, shutdown) (19.8 ms)
  - [PASS] V4 custom metrics API records counters, gauges, and histograms in SQLite (9.6 ms)
- **`test/unit/v4-security-nestjs-webhook.test.mjs`**
  - [PASS] detectSuspiciousRequest flags traversal, dotfiles, SQLi, XSS, and scanner UAs (1.1 ms)
  - [PASS] V4 security monitoring records failed logins, rate limits, audit logs, and suspicious Express probes (44.2 ms)
  - [PASS] NestJS interceptor captures controller exceptions and sendWebhookAlert dispatches JSON (12.1 ms)

</details>

## Release Verification — v4.4.0 (2026-12-08)

- **Branch / Commit**: `feat/month-retention-pagination` @ `07d3c38`
- **Node.js**: `v24.22.1` (linux x64)
- **Typecheck (`tsc --noEmit`)**: PASS
- **Test Summary**: **45/45 passed**, 0 failed, 0 skipped (7168 ms)

| Test Suite | Passed | Failed | Skipped | Duration |
| :--- | :---: | :---: | :---: | ---: |
| `test/integration/api-dashboard.test.mjs` | 3 | 0 | 0 | 113.6 ms |
| `test/integration/frameworks.test.mjs` | 4 | 0 | 0 | 215.8 ms |
| `test/integration/npm-pack.test.mjs` | 1 | 0 | 0 | 1377.6 ms |
| `test/integration/sse-stream.test.mjs` | 2 | 0 | 0 | 65.9 ms |
| `test/integration/v2-infrastructure.test.mjs` | 1 | 0 | 0 | 67.7 ms |
| `test/integration/v3-analytics-dashboard.test.mjs` | 1 | 0 | 0 | 78.1 ms |
| `test/integration/v4-ecosystem.test.mjs` | 1 | 0 | 0 | 58.2 ms |
| `test/unit/config.test.mjs` | 5 | 0 | 0 | 55.5 ms |
| `test/unit/core-storage.test.mjs` | 5 | 0 | 0 | 23.3 ms |
| `test/unit/db-monitors.test.mjs` | 6 | 0 | 0 | 65.1 ms |
| `test/unit/jobs-alerts.test.mjs` | 3 | 0 | 0 | 54.3 ms |
| `test/unit/system-agent.test.mjs` | 3 | 0 | 0 | 24.7 ms |
| `test/unit/v3-analytics-errors.test.mjs` | 2 | 0 | 0 | 26.5 ms |
| `test/unit/v3-mode2-storage.test.mjs` | 3 | 0 | 0 | 10.2 ms |
| `test/unit/v4-plugins-metrics.test.mjs` | 2 | 0 | 0 | 28.7 ms |
| `test/unit/v4-security-nestjs-webhook.test.mjs` | 3 | 0 | 0 | 54.9 ms |

<details>
<summary>Detailed test cases for v4.4.0 (45 cases)</summary>

- **`test/integration/api-dashboard.test.mjs`**
  - [PASS] builtin mode mounts dashboard UI with watermark and authenticated APIs on Express (79 ms)
  - [PASS] api mode serves standalone REST API with Bearer auth and disables HTML UI (20.2 ms)
  - [PASS] disabled mode still collects metrics while disabling dashboard and API endpoints (14.5 ms)
- **`test/integration/frameworks.test.mjs`**
  - [PASS] Express integration (CJS style init + middleware + error handler) (103.3 ms)
  - [PASS] Fastify integration (await init + app.register(nw.fastify)) (82.2 ms)
  - [PASS] Hono integration (app.use('*', nw.hono())) (14.8 ms)
  - [PASS] Generic node:http integration + health check (15.5 ms)
- **`test/integration/npm-pack.test.mjs`**
  - [PASS] npm pack tarball installs cleanly in a fresh project (CJS + ESM + TS config) (1377.6 ms)
- **`test/integration/sse-stream.test.mjs`**
  - [PASS] SSE /api/stream enforces auth and pushes live update events on Express (51.4 ms)
  - [PASS] SSE /api/stream works with Web ReadableStream on Hono (14.5 ms)
- **`test/integration/v2-infrastructure.test.mjs`**
  - [PASS] V2 end-to-end: UbuntuAgent -> /api/ingest/system -> /api/server, /api/jobs, /api/alerts (67.7 ms)
- **`test/integration/v3-analytics-dashboard.test.mjs`**
  - [PASS] V3 end-to-end: analytics funnels, searchable logs, error resolution, and multi-project ingestion (78.1 ms)
- **`test/integration/v4-ecosystem.test.mjs`**
  - [PASS] V4 end-to-end: custom metrics API, security API, plugins, and dashboard tabs (58.2 ms)
- **`test/unit/config.test.mjs`**
  - [PASS] CJS and ESM exports expose defineConfig and config utilities (6.9 ms)
  - [PASS] auto-discovers nodewatch.config.js (CJS) and resolves defaults (3.8 ms)
  - [PASS] auto-discovers nodewatch.config.ts natively and supports defineConfig (41.7 ms)
  - [PASS] resolves env references, env overrides, and redacts secrets cleanly (1.7 ms)
  - [PASS] throws clear NodeWatchConfigError on invalid config values (1.4 ms)
- **`test/unit/core-storage.test.mjs`**
  - [PASS] BoundedRingBuffer enforces capacity and drains oldest-first (1.4 ms)
  - [PASS] TelemetryRedactor scrubs headers, query params, URIs, circular objects, and hashes IPs (1.1 ms)
  - [PASS] normalizeAndFingerprintError groups dynamic IDs into stable fingerprints (0.6 ms)
  - [PASS] Mode 2 schema generators emit valid table/collection definitions (0.6 ms)
  - [PASS] SqliteStorageAdapter auto-initializes .nodewatch, writes batches, queries metrics/errors, and prunes retention (19.6 ms)
- **`test/unit/db-monitors.test.mjs`**
  - [PASS] sanitizeQueryFingerprint strips string and numeric literals (0.9 ms)
  - [PASS] PostgresMonitorAdapter collects health, pool, size, locks, slow queries and wraps client (31.4 ms)
  - [PASS] MysqlMonitorAdapter collects stats and degrades gracefully when performance_schema fails (1.1 ms)
  - [PASS] MongoMonitorAdapter collects stats and handles unprivileged serverStatus gracefully (0.9 ms)
  - [PASS] Missing optional DB driver never crashes app and reports redacted down status (18.8 ms)
  - [PASS] instrumentDatabase and trackQuery log all query hits (fast, slow, and failed) and expose queryLogs (12 ms)
- **`test/unit/jobs-alerts.test.mjs`**
  - [PASS] trackJob and recordJob track pending, completed, failed, retry counts, and duration (30.7 ms)
  - [PASS] AlertEngine evaluates thresholds, respects cooldown, auto-resolves, and notifies Telegram + Email (12.7 ms)
  - [PASS] sendEmailAlertSmtp completes full SMTP handshake against a local TCP server (11 ms)
- **`test/unit/system-agent.test.mjs`**
  - [PASS] Linux /proc parsers extract CPU, memory, network, and disk I/O accurately (1.7 ms)
  - [PASS] SystemCollector collects live host metrics and persists via NodeWatchEngine (18.8 ms)
  - [PASS] UbuntuAgent ships metrics to remote collector and retains buffer on transient failure (4.2 ms)
- **`test/unit/v3-analytics-errors.test.mjs`**
  - [PASS] V3 analytics tracks visitors, sessions, custom events, conversions, and sequential funnels (15.8 ms)
  - [PASS] V3 error lifecycle supports viewing occurrence events and updating group status (10.7 ms)
- **`test/unit/v3-mode2-storage.test.mjs`**
  - [PASS] PostgresStorageAdapter initializes schema, runs migrations, writes batches, and queries metrics/analytics (5.9 ms)
  - [PASS] MysqlStorageAdapter initializes schema, runs migrations, writes batches, and queries requests (1.2 ms)
  - [PASS] MongoStorageAdapter creates collections/indexes/TTL, writes batches, and queries analytics (3.1 ms)
- **`test/unit/v4-plugins-metrics.test.mjs`**
  - [PASS] V4 plugin architecture runs lifecycle hooks (init, onEvent filter/enrich, onBeforeFlush, shutdown) (20.1 ms)
  - [PASS] V4 custom metrics API records counters, gauges, and histograms in SQLite (8.6 ms)
- **`test/unit/v4-security-nestjs-webhook.test.mjs`**
  - [PASS] detectSuspiciousRequest flags traversal, dotfiles, SQLi, XSS, and scanner UAs (1.1 ms)
  - [PASS] V4 security monitoring records failed logins, rate limits, audit logs, and suspicious Express probes (42 ms)
  - [PASS] NestJS interceptor captures controller exceptions and sendWebhookAlert dispatches JSON (11.7 ms)

</details>

## Release Verification — v4.3.1 (2026-12-03)

- **Branch / Commit**: `feat/v4-db-query-logging` @ `9c90333`
- **Node.js**: `v24.22.1` (linux x64)
- **Typecheck (`tsc --noEmit`)**: PASS
- **Test Summary**: **45/45 passed**, 0 failed, 0 skipped (7074 ms)

| Test Suite | Passed | Failed | Skipped | Duration |
| :--- | :---: | :---: | :---: | ---: |
| `test/integration/api-dashboard.test.mjs` | 3 | 0 | 0 | 97.4 ms |
| `test/integration/frameworks.test.mjs` | 4 | 0 | 0 | 209.0 ms |
| `test/integration/npm-pack.test.mjs` | 1 | 0 | 0 | 1342.4 ms |
| `test/integration/sse-stream.test.mjs` | 2 | 0 | 0 | 66.3 ms |
| `test/integration/v2-infrastructure.test.mjs` | 1 | 0 | 0 | 64.1 ms |
| `test/integration/v3-analytics-dashboard.test.mjs` | 1 | 0 | 0 | 67.8 ms |
| `test/integration/v4-ecosystem.test.mjs` | 1 | 0 | 0 | 57.7 ms |
| `test/unit/config.test.mjs` | 5 | 0 | 0 | 54.8 ms |
| `test/unit/core-storage.test.mjs` | 5 | 0 | 0 | 23.7 ms |
| `test/unit/db-monitors.test.mjs` | 6 | 0 | 0 | 67.8 ms |
| `test/unit/jobs-alerts.test.mjs` | 3 | 0 | 0 | 54.8 ms |
| `test/unit/system-agent.test.mjs` | 3 | 0 | 0 | 25.0 ms |
| `test/unit/v3-analytics-errors.test.mjs` | 2 | 0 | 0 | 28.6 ms |
| `test/unit/v3-mode2-storage.test.mjs` | 3 | 0 | 0 | 9.6 ms |
| `test/unit/v4-plugins-metrics.test.mjs` | 2 | 0 | 0 | 26.3 ms |
| `test/unit/v4-security-nestjs-webhook.test.mjs` | 3 | 0 | 0 | 58.5 ms |

<details>
<summary>Detailed test cases for v4.3.1 (45 cases)</summary>

- **`test/integration/api-dashboard.test.mjs`**
  - [PASS] builtin mode mounts dashboard UI with watermark and authenticated APIs on Express (60.9 ms)
  - [PASS] api mode serves standalone REST API with Bearer auth and disables HTML UI (21.1 ms)
  - [PASS] disabled mode still collects metrics while disabling dashboard and API endpoints (15.4 ms)
- **`test/integration/frameworks.test.mjs`**
  - [PASS] Express integration (CJS style init + middleware + error handler) (106.3 ms)
  - [PASS] Fastify integration (await init + app.register(nw.fastify)) (74.4 ms)
  - [PASS] Hono integration (app.use('*', nw.hono())) (14 ms)
  - [PASS] Generic node:http integration + health check (14.3 ms)
- **`test/integration/npm-pack.test.mjs`**
  - [PASS] npm pack tarball installs cleanly in a fresh project (CJS + ESM + TS config) (1342.4 ms)
- **`test/integration/sse-stream.test.mjs`**
  - [PASS] SSE /api/stream enforces auth and pushes live update events on Express (53.3 ms)
  - [PASS] SSE /api/stream works with Web ReadableStream on Hono (12.9 ms)
- **`test/integration/v2-infrastructure.test.mjs`**
  - [PASS] V2 end-to-end: UbuntuAgent -> /api/ingest/system -> /api/server, /api/jobs, /api/alerts (64.1 ms)
- **`test/integration/v3-analytics-dashboard.test.mjs`**
  - [PASS] V3 end-to-end: analytics funnels, searchable logs, error resolution, and multi-project ingestion (67.8 ms)
- **`test/integration/v4-ecosystem.test.mjs`**
  - [PASS] V4 end-to-end: custom metrics API, security API, plugins, and dashboard tabs (57.7 ms)
- **`test/unit/config.test.mjs`**
  - [PASS] CJS and ESM exports expose defineConfig and config utilities (6.5 ms)
  - [PASS] auto-discovers nodewatch.config.js (CJS) and resolves defaults (4.2 ms)
  - [PASS] auto-discovers nodewatch.config.ts natively and supports defineConfig (41.2 ms)
  - [PASS] resolves env references, env overrides, and redacts secrets cleanly (1.7 ms)
  - [PASS] throws clear NodeWatchConfigError on invalid config values (1.2 ms)
- **`test/unit/core-storage.test.mjs`**
  - [PASS] BoundedRingBuffer enforces capacity and drains oldest-first (1.4 ms)
  - [PASS] TelemetryRedactor scrubs headers, query params, URIs, circular objects, and hashes IPs (1 ms)
  - [PASS] normalizeAndFingerprintError groups dynamic IDs into stable fingerprints (0.6 ms)
  - [PASS] Mode 2 schema generators emit valid table/collection definitions (1.6 ms)
  - [PASS] SqliteStorageAdapter auto-initializes .nodewatch, writes batches, queries metrics/errors, and prunes retention (19.1 ms)
- **`test/unit/db-monitors.test.mjs`**
  - [PASS] sanitizeQueryFingerprint strips string and numeric literals (0.9 ms)
  - [PASS] PostgresMonitorAdapter collects health, pool, size, locks, slow queries and wraps client (32.2 ms)
  - [PASS] MysqlMonitorAdapter collects stats and degrades gracefully when performance_schema fails (1.1 ms)
  - [PASS] MongoMonitorAdapter collects stats and handles unprivileged serverStatus gracefully (1.1 ms)
  - [PASS] Missing optional DB driver never crashes app and reports redacted down status (20.6 ms)
  - [PASS] instrumentDatabase and trackQuery log all query hits (fast, slow, and failed) and expose queryLogs (11.9 ms)
- **`test/unit/jobs-alerts.test.mjs`**
  - [PASS] trackJob and recordJob track pending, completed, failed, retry counts, and duration (30.2 ms)
  - [PASS] AlertEngine evaluates thresholds, respects cooldown, auto-resolves, and notifies Telegram + Email (13.6 ms)
  - [PASS] sendEmailAlertSmtp completes full SMTP handshake against a local TCP server (10.9 ms)
- **`test/unit/system-agent.test.mjs`**
  - [PASS] Linux /proc parsers extract CPU, memory, network, and disk I/O accurately (1.8 ms)
  - [PASS] SystemCollector collects live host metrics and persists via NodeWatchEngine (18.9 ms)
  - [PASS] UbuntuAgent ships metrics to remote collector and retains buffer on transient failure (4.3 ms)
- **`test/unit/v3-analytics-errors.test.mjs`**
  - [PASS] V3 analytics tracks visitors, sessions, custom events, conversions, and sequential funnels (18.5 ms)
  - [PASS] V3 error lifecycle supports viewing occurrence events and updating group status (10.1 ms)
- **`test/unit/v3-mode2-storage.test.mjs`**
  - [PASS] PostgresStorageAdapter initializes schema, runs migrations, writes batches, and queries metrics/analytics (5.2 ms)
  - [PASS] MysqlStorageAdapter initializes schema, runs migrations, writes batches, and queries requests (1.2 ms)
  - [PASS] MongoStorageAdapter creates collections/indexes/TTL, writes batches, and queries analytics (3.2 ms)
- **`test/unit/v4-plugins-metrics.test.mjs`**
  - [PASS] V4 plugin architecture runs lifecycle hooks (init, onEvent filter/enrich, onBeforeFlush, shutdown) (17 ms)
  - [PASS] V4 custom metrics API records counters, gauges, and histograms in SQLite (9.3 ms)
- **`test/unit/v4-security-nestjs-webhook.test.mjs`**
  - [PASS] detectSuspiciousRequest flags traversal, dotfiles, SQLi, XSS, and scanner UAs (1.1 ms)
  - [PASS] V4 security monitoring records failed logins, rate limits, audit logs, and suspicious Express probes (46 ms)
  - [PASS] NestJS interceptor captures controller exceptions and sendWebhookAlert dispatches JSON (11.4 ms)

</details>

## Release Verification — v4.3.0 (2026-12-03)

- **Branch / Commit**: `feat/v4-ui-upgrade` @ `51658cf`
- **Node.js**: `v24.22.1` (linux x64)
- **Typecheck (`tsc --noEmit`)**: PASS
- **Test Summary**: **44/44 passed**, 0 failed, 0 skipped (10883 ms)

| Test Suite | Passed | Failed | Skipped | Duration |
| :--- | :---: | :---: | :---: | ---: |
| `test/integration/api-dashboard.test.mjs` | 3 | 0 | 0 | 99.2 ms |
| `test/integration/frameworks.test.mjs` | 4 | 0 | 0 | 215.3 ms |
| `test/integration/npm-pack.test.mjs` | 1 | 0 | 0 | 5176.1 ms |
| `test/integration/sse-stream.test.mjs` | 2 | 0 | 0 | 69.0 ms |
| `test/integration/v2-infrastructure.test.mjs` | 1 | 0 | 0 | 68.1 ms |
| `test/integration/v3-analytics-dashboard.test.mjs` | 1 | 0 | 0 | 70.2 ms |
| `test/integration/v4-ecosystem.test.mjs` | 1 | 0 | 0 | 56.1 ms |
| `test/unit/config.test.mjs` | 5 | 0 | 0 | 53.7 ms |
| `test/unit/core-storage.test.mjs` | 5 | 0 | 0 | 24.6 ms |
| `test/unit/db-monitors.test.mjs` | 5 | 0 | 0 | 50.9 ms |
| `test/unit/jobs-alerts.test.mjs` | 3 | 0 | 0 | 57.0 ms |
| `test/unit/system-agent.test.mjs` | 3 | 0 | 0 | 24.1 ms |
| `test/unit/v3-analytics-errors.test.mjs` | 2 | 0 | 0 | 28.8 ms |
| `test/unit/v3-mode2-storage.test.mjs` | 3 | 0 | 0 | 9.8 ms |
| `test/unit/v4-plugins-metrics.test.mjs` | 2 | 0 | 0 | 24.8 ms |
| `test/unit/v4-security-nestjs-webhook.test.mjs` | 3 | 0 | 0 | 56.2 ms |

<details>
<summary>Detailed test cases for v4.3.0 (44 cases)</summary>

- **`test/integration/api-dashboard.test.mjs`**
  - [PASS] builtin mode mounts dashboard UI with watermark and authenticated APIs on Express (61.1 ms)
  - [PASS] api mode serves standalone REST API with Bearer auth and disables HTML UI (22 ms)
  - [PASS] disabled mode still collects metrics while disabling dashboard and API endpoints (16 ms)
- **`test/integration/frameworks.test.mjs`**
  - [PASS] Express integration (CJS style init + middleware + error handler) (107.1 ms)
  - [PASS] Fastify integration (await init + app.register(nw.fastify)) (78.5 ms)
  - [PASS] Hono integration (app.use('*', nw.hono())) (14.8 ms)
  - [PASS] Generic node:http integration + health check (14.9 ms)
- **`test/integration/npm-pack.test.mjs`**
  - [PASS] npm pack tarball installs cleanly in a fresh project (CJS + ESM + TS config) (5176.1 ms)
- **`test/integration/sse-stream.test.mjs`**
  - [PASS] SSE /api/stream enforces auth and pushes live update events on Express (56.4 ms)
  - [PASS] SSE /api/stream works with Web ReadableStream on Hono (12.6 ms)
- **`test/integration/v2-infrastructure.test.mjs`**
  - [PASS] V2 end-to-end: UbuntuAgent -> /api/ingest/system -> /api/server, /api/jobs, /api/alerts (68.1 ms)
- **`test/integration/v3-analytics-dashboard.test.mjs`**
  - [PASS] V3 end-to-end: analytics funnels, searchable logs, error resolution, and multi-project ingestion (70.2 ms)
- **`test/integration/v4-ecosystem.test.mjs`**
  - [PASS] V4 end-to-end: custom metrics API, security API, plugins, and dashboard tabs (56.1 ms)
- **`test/unit/config.test.mjs`**
  - [PASS] CJS and ESM exports expose defineConfig and config utilities (6.3 ms)
  - [PASS] auto-discovers nodewatch.config.js (CJS) and resolves defaults (4 ms)
  - [PASS] auto-discovers nodewatch.config.ts natively and supports defineConfig (40.4 ms)
  - [PASS] resolves env references, env overrides, and redacts secrets cleanly (1.7 ms)
  - [PASS] throws clear NodeWatchConfigError on invalid config values (1.2 ms)
- **`test/unit/core-storage.test.mjs`**
  - [PASS] BoundedRingBuffer enforces capacity and drains oldest-first (1.4 ms)
  - [PASS] TelemetryRedactor scrubs headers, query params, URIs, circular objects, and hashes IPs (1 ms)
  - [PASS] normalizeAndFingerprintError groups dynamic IDs into stable fingerprints (0.6 ms)
  - [PASS] Mode 2 schema generators emit valid table/collection definitions (0.6 ms)
  - [PASS] SqliteStorageAdapter auto-initializes .nodewatch, writes batches, queries metrics/errors, and prunes retention (21 ms)
- **`test/unit/db-monitors.test.mjs`**
  - [PASS] sanitizeQueryFingerprint strips string and numeric literals (0.9 ms)
  - [PASS] PostgresMonitorAdapter collects health, pool, size, locks, slow queries and wraps client (31.5 ms)
  - [PASS] MysqlMonitorAdapter collects stats and degrades gracefully when performance_schema fails (1.1 ms)
  - [PASS] MongoMonitorAdapter collects stats and handles unprivileged serverStatus gracefully (1 ms)
  - [PASS] Missing optional DB driver never crashes app and reports redacted down status (16.4 ms)
- **`test/unit/jobs-alerts.test.mjs`**
  - [PASS] trackJob and recordJob track pending, completed, failed, retry counts, and duration (31.4 ms)
  - [PASS] AlertEngine evaluates thresholds, respects cooldown, auto-resolves, and notifies Telegram + Email (15 ms)
  - [PASS] sendEmailAlertSmtp completes full SMTP handshake against a local TCP server (10.6 ms)
- **`test/unit/system-agent.test.mjs`**
  - [PASS] Linux /proc parsers extract CPU, memory, network, and disk I/O accurately (1.8 ms)
  - [PASS] SystemCollector collects live host metrics and persists via NodeWatchEngine (18.1 ms)
  - [PASS] UbuntuAgent ships metrics to remote collector and retains buffer on transient failure (4.3 ms)
- **`test/unit/v3-analytics-errors.test.mjs`**
  - [PASS] V3 analytics tracks visitors, sessions, custom events, conversions, and sequential funnels (17.6 ms)
  - [PASS] V3 error lifecycle supports viewing occurrence events and updating group status (11.2 ms)
- **`test/unit/v3-mode2-storage.test.mjs`**
  - [PASS] PostgresStorageAdapter initializes schema, runs migrations, writes batches, and queries metrics/analytics (4.2 ms)
  - [PASS] MysqlStorageAdapter initializes schema, runs migrations, writes batches, and queries requests (2.4 ms)
  - [PASS] MongoStorageAdapter creates collections/indexes/TTL, writes batches, and queries analytics (3.2 ms)
- **`test/unit/v4-plugins-metrics.test.mjs`**
  - [PASS] V4 plugin architecture runs lifecycle hooks (init, onEvent filter/enrich, onBeforeFlush, shutdown) (16.5 ms)
  - [PASS] V4 custom metrics API records counters, gauges, and histograms in SQLite (8.3 ms)
- **`test/unit/v4-security-nestjs-webhook.test.mjs`**
  - [PASS] detectSuspiciousRequest flags traversal, dotfiles, SQLi, XSS, and scanner UAs (1.1 ms)
  - [PASS] V4 security monitoring records failed logins, rate limits, audit logs, and suspicious Express probes (42.2 ms)
  - [PASS] NestJS interceptor captures controller exceptions and sendWebhookAlert dispatches JSON (12.9 ms)

</details>

## Release Verification — v4.2.1 (2026-12-03)

- **Branch / Commit**: `feat/v4-ui-brand-nodivance` @ `00133ef`
- **Node.js**: `v24.22.1` (linux x64)
- **Typecheck (`tsc --noEmit`)**: PASS
- **Test Summary**: **44/44 passed**, 0 failed, 0 skipped (7385 ms)

| Test Suite | Passed | Failed | Skipped | Duration |
| :--- | :---: | :---: | :---: | ---: |
| `test/integration/api-dashboard.test.mjs` | 3 | 0 | 0 | 107.3 ms |
| `test/integration/frameworks.test.mjs` | 4 | 0 | 0 | 242.4 ms |
| `test/integration/npm-pack.test.mjs` | 1 | 0 | 0 | 1448.7 ms |
| `test/integration/sse-stream.test.mjs` | 2 | 0 | 0 | 75.4 ms |
| `test/integration/v2-infrastructure.test.mjs` | 1 | 0 | 0 | 71.2 ms |
| `test/integration/v3-analytics-dashboard.test.mjs` | 1 | 0 | 0 | 75.2 ms |
| `test/integration/v4-ecosystem.test.mjs` | 1 | 0 | 0 | 57.9 ms |
| `test/unit/config.test.mjs` | 5 | 0 | 0 | 62.7 ms |
| `test/unit/core-storage.test.mjs` | 5 | 0 | 0 | 24.6 ms |
| `test/unit/db-monitors.test.mjs` | 5 | 0 | 0 | 49.2 ms |
| `test/unit/jobs-alerts.test.mjs` | 3 | 0 | 0 | 53.8 ms |
| `test/unit/system-agent.test.mjs` | 3 | 0 | 0 | 26.7 ms |
| `test/unit/v3-analytics-errors.test.mjs` | 2 | 0 | 0 | 27.9 ms |
| `test/unit/v3-mode2-storage.test.mjs` | 3 | 0 | 0 | 9.5 ms |
| `test/unit/v4-plugins-metrics.test.mjs` | 2 | 0 | 0 | 34.4 ms |
| `test/unit/v4-security-nestjs-webhook.test.mjs` | 3 | 0 | 0 | 61.2 ms |

<details>
<summary>Detailed test cases for v4.2.1 (44 cases)</summary>

- **`test/integration/api-dashboard.test.mjs`**
  - [PASS] builtin mode mounts dashboard UI with watermark and authenticated APIs on Express (65.5 ms)
  - [PASS] api mode serves standalone REST API with Bearer auth and disables HTML UI (25.6 ms)
  - [PASS] disabled mode still collects metrics while disabling dashboard and API endpoints (16.2 ms)
- **`test/integration/frameworks.test.mjs`**
  - [PASS] Express integration (CJS style init + middleware + error handler) (114.7 ms)
  - [PASS] Fastify integration (await init + app.register(nw.fastify)) (91.3 ms)
  - [PASS] Hono integration (app.use('*', nw.hono())) (15.2 ms)
  - [PASS] Generic node:http integration + health check (21.2 ms)
- **`test/integration/npm-pack.test.mjs`**
  - [PASS] npm pack tarball installs cleanly in a fresh project (CJS + ESM + TS config) (1448.7 ms)
- **`test/integration/sse-stream.test.mjs`**
  - [PASS] SSE /api/stream enforces auth and pushes live update events on Express (59.2 ms)
  - [PASS] SSE /api/stream works with Web ReadableStream on Hono (16.2 ms)
- **`test/integration/v2-infrastructure.test.mjs`**
  - [PASS] V2 end-to-end: UbuntuAgent -> /api/ingest/system -> /api/server, /api/jobs, /api/alerts (71.2 ms)
- **`test/integration/v3-analytics-dashboard.test.mjs`**
  - [PASS] V3 end-to-end: analytics funnels, searchable logs, error resolution, and multi-project ingestion (75.2 ms)
- **`test/integration/v4-ecosystem.test.mjs`**
  - [PASS] V4 end-to-end: custom metrics API, security API, plugins, and dashboard tabs (57.9 ms)
- **`test/unit/config.test.mjs`**
  - [PASS] CJS and ESM exports expose defineConfig and config utilities (6.3 ms)
  - [PASS] auto-discovers nodewatch.config.js (CJS) and resolves defaults (7.6 ms)
  - [PASS] auto-discovers nodewatch.config.ts natively and supports defineConfig (46.1 ms)
  - [PASS] resolves env references, env overrides, and redacts secrets cleanly (1.7 ms)
  - [PASS] throws clear NodeWatchConfigError on invalid config values (1.1 ms)
- **`test/unit/core-storage.test.mjs`**
  - [PASS] BoundedRingBuffer enforces capacity and drains oldest-first (1.5 ms)
  - [PASS] TelemetryRedactor scrubs headers, query params, URIs, circular objects, and hashes IPs (1 ms)
  - [PASS] normalizeAndFingerprintError groups dynamic IDs into stable fingerprints (0.6 ms)
  - [PASS] Mode 2 schema generators emit valid table/collection definitions (0.6 ms)
  - [PASS] SqliteStorageAdapter auto-initializes .nodewatch, writes batches, queries metrics/errors, and prunes retention (20.8 ms)
- **`test/unit/db-monitors.test.mjs`**
  - [PASS] sanitizeQueryFingerprint strips string and numeric literals (0.9 ms)
  - [PASS] PostgresMonitorAdapter collects health, pool, size, locks, slow queries and wraps client (31.4 ms)
  - [PASS] MysqlMonitorAdapter collects stats and degrades gracefully when performance_schema fails (0.9 ms)
  - [PASS] MongoMonitorAdapter collects stats and handles unprivileged serverStatus gracefully (1.1 ms)
  - [PASS] Missing optional DB driver never crashes app and reports redacted down status (14.8 ms)
- **`test/unit/jobs-alerts.test.mjs`**
  - [PASS] trackJob and recordJob track pending, completed, failed, retry counts, and duration (28.9 ms)
  - [PASS] AlertEngine evaluates thresholds, respects cooldown, auto-resolves, and notifies Telegram + Email (14 ms)
  - [PASS] sendEmailAlertSmtp completes full SMTP handshake against a local TCP server (10.9 ms)
- **`test/unit/system-agent.test.mjs`**
  - [PASS] Linux /proc parsers extract CPU, memory, network, and disk I/O accurately (1.8 ms)
  - [PASS] SystemCollector collects live host metrics and persists via NodeWatchEngine (20.4 ms)
  - [PASS] UbuntuAgent ships metrics to remote collector and retains buffer on transient failure (4.5 ms)
- **`test/unit/v3-analytics-errors.test.mjs`**
  - [PASS] V3 analytics tracks visitors, sessions, custom events, conversions, and sequential funnels (16.7 ms)
  - [PASS] V3 error lifecycle supports viewing occurrence events and updating group status (11.2 ms)
- **`test/unit/v3-mode2-storage.test.mjs`**
  - [PASS] PostgresStorageAdapter initializes schema, runs migrations, writes batches, and queries metrics/analytics (5.2 ms)
  - [PASS] MysqlStorageAdapter initializes schema, runs migrations, writes batches, and queries requests (1.2 ms)
  - [PASS] MongoStorageAdapter creates collections/indexes/TTL, writes batches, and queries analytics (3.1 ms)
- **`test/unit/v4-plugins-metrics.test.mjs`**
  - [PASS] V4 plugin architecture runs lifecycle hooks (init, onEvent filter/enrich, onBeforeFlush, shutdown) (25 ms)
  - [PASS] V4 custom metrics API records counters, gauges, and histograms in SQLite (9.4 ms)
- **`test/unit/v4-security-nestjs-webhook.test.mjs`**
  - [PASS] detectSuspiciousRequest flags traversal, dotfiles, SQLi, XSS, and scanner UAs (1.1 ms)
  - [PASS] V4 security monitoring records failed logins, rate limits, audit logs, and suspicious Express probes (46.5 ms)
  - [PASS] NestJS interceptor captures controller exceptions and sendWebhookAlert dispatches JSON (13.6 ms)

</details>

## Release Verification — v4.2.0 (2026-12-03)

- **Branch / Commit**: `feat/v4-ui-polish` @ `65f7810`
- **Node.js**: `v24.22.1` (linux x64)
- **Typecheck (`tsc --noEmit`)**: PASS
- **Test Summary**: **44/44 passed**, 0 failed, 0 skipped (13069 ms)

| Test Suite | Passed | Failed | Skipped | Duration |
| :--- | :---: | :---: | :---: | ---: |
| `test/integration/api-dashboard.test.mjs` | 3 | 0 | 0 | 110.7 ms |
| `test/integration/frameworks.test.mjs` | 4 | 0 | 0 | 214.6 ms |
| `test/integration/npm-pack.test.mjs` | 1 | 0 | 0 | 7177.2 ms |
| `test/integration/sse-stream.test.mjs` | 2 | 0 | 0 | 77.2 ms |
| `test/integration/v2-infrastructure.test.mjs` | 1 | 0 | 0 | 71.1 ms |
| `test/integration/v3-analytics-dashboard.test.mjs` | 1 | 0 | 0 | 71.4 ms |
| `test/integration/v4-ecosystem.test.mjs` | 1 | 0 | 0 | 60.2 ms |
| `test/unit/config.test.mjs` | 5 | 0 | 0 | 64.1 ms |
| `test/unit/core-storage.test.mjs` | 5 | 0 | 0 | 24.2 ms |
| `test/unit/db-monitors.test.mjs` | 5 | 0 | 0 | 55.9 ms |
| `test/unit/jobs-alerts.test.mjs` | 3 | 0 | 0 | 52.9 ms |
| `test/unit/system-agent.test.mjs` | 3 | 0 | 0 | 25.3 ms |
| `test/unit/v3-analytics-errors.test.mjs` | 2 | 0 | 0 | 28.4 ms |
| `test/unit/v3-mode2-storage.test.mjs` | 3 | 0 | 0 | 8.9 ms |
| `test/unit/v4-plugins-metrics.test.mjs` | 2 | 0 | 0 | 29.0 ms |
| `test/unit/v4-security-nestjs-webhook.test.mjs` | 3 | 0 | 0 | 60.7 ms |

<details>
<summary>Detailed test cases for v4.2.0 (44 cases)</summary>

- **`test/integration/api-dashboard.test.mjs`**
  - [PASS] builtin mode mounts dashboard UI with watermark and authenticated APIs on Express (72.2 ms)
  - [PASS] api mode serves standalone REST API with Bearer auth and disables HTML UI (22.4 ms)
  - [PASS] disabled mode still collects metrics while disabling dashboard and API endpoints (16 ms)
- **`test/integration/frameworks.test.mjs`**
  - [PASS] Express integration (CJS style init + middleware + error handler) (104.6 ms)
  - [PASS] Fastify integration (await init + app.register(nw.fastify)) (80.3 ms)
  - [PASS] Hono integration (app.use('*', nw.hono())) (14.7 ms)
  - [PASS] Generic node:http integration + health check (15 ms)
- **`test/integration/npm-pack.test.mjs`**
  - [PASS] npm pack tarball installs cleanly in a fresh project (CJS + ESM + TS config) (7177.2 ms)
- **`test/integration/sse-stream.test.mjs`**
  - [PASS] SSE /api/stream enforces auth and pushes live update events on Express (61.1 ms)
  - [PASS] SSE /api/stream works with Web ReadableStream on Hono (16.2 ms)
- **`test/integration/v2-infrastructure.test.mjs`**
  - [PASS] V2 end-to-end: UbuntuAgent -> /api/ingest/system -> /api/server, /api/jobs, /api/alerts (71.1 ms)
- **`test/integration/v3-analytics-dashboard.test.mjs`**
  - [PASS] V3 end-to-end: analytics funnels, searchable logs, error resolution, and multi-project ingestion (71.4 ms)
- **`test/integration/v4-ecosystem.test.mjs`**
  - [PASS] V4 end-to-end: custom metrics API, security API, plugins, and dashboard tabs (60.2 ms)
- **`test/unit/config.test.mjs`**
  - [PASS] CJS and ESM exports expose defineConfig and config utilities (8.9 ms)
  - [PASS] auto-discovers nodewatch.config.js (CJS) and resolves defaults (5.8 ms)
  - [PASS] auto-discovers nodewatch.config.ts natively and supports defineConfig (46.5 ms)
  - [PASS] resolves env references, env overrides, and redacts secrets cleanly (1.8 ms)
  - [PASS] throws clear NodeWatchConfigError on invalid config values (1.2 ms)
- **`test/unit/core-storage.test.mjs`**
  - [PASS] BoundedRingBuffer enforces capacity and drains oldest-first (1.4 ms)
  - [PASS] TelemetryRedactor scrubs headers, query params, URIs, circular objects, and hashes IPs (1 ms)
  - [PASS] normalizeAndFingerprintError groups dynamic IDs into stable fingerprints (0.6 ms)
  - [PASS] Mode 2 schema generators emit valid table/collection definitions (1.6 ms)
  - [PASS] SqliteStorageAdapter auto-initializes .nodewatch, writes batches, queries metrics/errors, and prunes retention (19.6 ms)
- **`test/unit/db-monitors.test.mjs`**
  - [PASS] sanitizeQueryFingerprint strips string and numeric literals (0.9 ms)
  - [PASS] PostgresMonitorAdapter collects health, pool, size, locks, slow queries and wraps client (32.6 ms)
  - [PASS] MysqlMonitorAdapter collects stats and degrades gracefully when performance_schema fails (3.1 ms)
  - [PASS] MongoMonitorAdapter collects stats and handles unprivileged serverStatus gracefully (1.6 ms)
  - [PASS] Missing optional DB driver never crashes app and reports redacted down status (17.7 ms)
- **`test/unit/jobs-alerts.test.mjs`**
  - [PASS] trackJob and recordJob track pending, completed, failed, retry counts, and duration (29.2 ms)
  - [PASS] AlertEngine evaluates thresholds, respects cooldown, auto-resolves, and notifies Telegram + Email (12.7 ms)
  - [PASS] sendEmailAlertSmtp completes full SMTP handshake against a local TCP server (10.9 ms)
- **`test/unit/system-agent.test.mjs`**
  - [PASS] Linux /proc parsers extract CPU, memory, network, and disk I/O accurately (1.8 ms)
  - [PASS] SystemCollector collects live host metrics and persists via NodeWatchEngine (19.2 ms)
  - [PASS] UbuntuAgent ships metrics to remote collector and retains buffer on transient failure (4.4 ms)
- **`test/unit/v3-analytics-errors.test.mjs`**
  - [PASS] V3 analytics tracks visitors, sessions, custom events, conversions, and sequential funnels (17.8 ms)
  - [PASS] V3 error lifecycle supports viewing occurrence events and updating group status (10.6 ms)
- **`test/unit/v3-mode2-storage.test.mjs`**
  - [PASS] PostgresStorageAdapter initializes schema, runs migrations, writes batches, and queries metrics/analytics (4.3 ms)
  - [PASS] MysqlStorageAdapter initializes schema, runs migrations, writes batches, and queries requests (1.3 ms)
  - [PASS] MongoStorageAdapter creates collections/indexes/TTL, writes batches, and queries analytics (3.3 ms)
- **`test/unit/v4-plugins-metrics.test.mjs`**
  - [PASS] V4 plugin architecture runs lifecycle hooks (init, onEvent filter/enrich, onBeforeFlush, shutdown) (19.9 ms)
  - [PASS] V4 custom metrics API records counters, gauges, and histograms in SQLite (9 ms)
- **`test/unit/v4-security-nestjs-webhook.test.mjs`**
  - [PASS] detectSuspiciousRequest flags traversal, dotfiles, SQLi, XSS, and scanner UAs (1.1 ms)
  - [PASS] V4 security monitoring records failed logins, rate limits, audit logs, and suspicious Express probes (47.1 ms)
  - [PASS] NestJS interceptor captures controller exceptions and sendWebhookAlert dispatches JSON (12.5 ms)

</details>

### Benchmark (2000 requests @ concurrency 20)

| Mode | RPS | Avg Latency | p95 | p99 | RSS | Heap Delta |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline Express | 3387.9 | 5.883 ms | 9.514 ms | 20.141 ms | 162.4 MB | 16.88 MB |
| With NodeWatch | 3323.1 | 5.999 ms | 8.1 ms | 14.753 ms | 211.72 MB | 19.52 MB |

## Release Verification — v4.1.2 (2026-12-03)

- **Branch / Commit**: `feat/v4-repo-url` @ `115e256`
- **Node.js**: `v24.22.1` (linux x64)
- **Typecheck (`tsc --noEmit`)**: PASS
- **Test Summary**: **44/44 passed**, 0 failed, 0 skipped (9686 ms)

| Test Suite | Passed | Failed | Skipped | Duration |
| :--- | :---: | :---: | :---: | ---: |
| `test/integration/api-dashboard.test.mjs` | 3 | 0 | 0 | 110.5 ms |
| `test/integration/frameworks.test.mjs` | 4 | 0 | 0 | 216.3 ms |
| `test/integration/npm-pack.test.mjs` | 1 | 0 | 0 | 3801.0 ms |
| `test/integration/sse-stream.test.mjs` | 2 | 0 | 0 | 76.3 ms |
| `test/integration/v2-infrastructure.test.mjs` | 1 | 0 | 0 | 70.4 ms |
| `test/integration/v3-analytics-dashboard.test.mjs` | 1 | 0 | 0 | 68.0 ms |
| `test/integration/v4-ecosystem.test.mjs` | 1 | 0 | 0 | 58.3 ms |
| `test/unit/config.test.mjs` | 5 | 0 | 0 | 60.9 ms |
| `test/unit/core-storage.test.mjs` | 5 | 0 | 0 | 23.3 ms |
| `test/unit/db-monitors.test.mjs` | 5 | 0 | 0 | 52.2 ms |
| `test/unit/jobs-alerts.test.mjs` | 3 | 0 | 0 | 58.1 ms |
| `test/unit/system-agent.test.mjs` | 3 | 0 | 0 | 27.2 ms |
| `test/unit/v3-analytics-errors.test.mjs` | 2 | 0 | 0 | 26.6 ms |
| `test/unit/v3-mode2-storage.test.mjs` | 3 | 0 | 0 | 9.7 ms |
| `test/unit/v4-plugins-metrics.test.mjs` | 2 | 0 | 0 | 26.4 ms |
| `test/unit/v4-security-nestjs-webhook.test.mjs` | 3 | 0 | 0 | 56.6 ms |

<details>
<summary>Detailed test cases for v4.1.2 (44 cases)</summary>

- **`test/integration/api-dashboard.test.mjs`**
  - [PASS] builtin mode mounts dashboard UI with watermark and authenticated APIs on Express (62.7 ms)
  - [PASS] api mode serves standalone REST API with Bearer auth and disables HTML UI (30.8 ms)
  - [PASS] disabled mode still collects metrics while disabling dashboard and API endpoints (17 ms)
- **`test/integration/frameworks.test.mjs`**
  - [PASS] Express integration (CJS style init + middleware + error handler) (103.5 ms)
  - [PASS] Fastify integration (await init + app.register(nw.fastify)) (84.1 ms)
  - [PASS] Hono integration (app.use('*', nw.hono())) (14 ms)
  - [PASS] Generic node:http integration + health check (14.8 ms)
- **`test/integration/npm-pack.test.mjs`**
  - [PASS] npm pack tarball installs cleanly in a fresh project (CJS + ESM + TS config) (3801 ms)
- **`test/integration/sse-stream.test.mjs`**
  - [PASS] SSE /api/stream enforces auth and pushes live update events on Express (62 ms)
  - [PASS] SSE /api/stream works with Web ReadableStream on Hono (14.3 ms)
- **`test/integration/v2-infrastructure.test.mjs`**
  - [PASS] V2 end-to-end: UbuntuAgent -> /api/ingest/system -> /api/server, /api/jobs, /api/alerts (70.4 ms)
- **`test/integration/v3-analytics-dashboard.test.mjs`**
  - [PASS] V3 end-to-end: analytics funnels, searchable logs, error resolution, and multi-project ingestion (68 ms)
- **`test/integration/v4-ecosystem.test.mjs`**
  - [PASS] V4 end-to-end: custom metrics API, security API, plugins, and dashboard tabs (58.3 ms)
- **`test/unit/config.test.mjs`**
  - [PASS] CJS and ESM exports expose defineConfig and config utilities (6.4 ms)
  - [PASS] auto-discovers nodewatch.config.js (CJS) and resolves defaults (4.2 ms)
  - [PASS] auto-discovers nodewatch.config.ts natively and supports defineConfig (45.4 ms)
  - [PASS] resolves env references, env overrides, and redacts secrets cleanly (3.7 ms)
  - [PASS] throws clear NodeWatchConfigError on invalid config values (1.3 ms)
- **`test/unit/core-storage.test.mjs`**
  - [PASS] BoundedRingBuffer enforces capacity and drains oldest-first (1.4 ms)
  - [PASS] TelemetryRedactor scrubs headers, query params, URIs, circular objects, and hashes IPs (1 ms)
  - [PASS] normalizeAndFingerprintError groups dynamic IDs into stable fingerprints (0.6 ms)
  - [PASS] Mode 2 schema generators emit valid table/collection definitions (0.6 ms)
  - [PASS] SqliteStorageAdapter auto-initializes .nodewatch, writes batches, queries metrics/errors, and prunes retention (19.6 ms)
- **`test/unit/db-monitors.test.mjs`**
  - [PASS] sanitizeQueryFingerprint strips string and numeric literals (0.9 ms)
  - [PASS] PostgresMonitorAdapter collects health, pool, size, locks, slow queries and wraps client (32.8 ms)
  - [PASS] MysqlMonitorAdapter collects stats and degrades gracefully when performance_schema fails (1.2 ms)
  - [PASS] MongoMonitorAdapter collects stats and handles unprivileged serverStatus gracefully (1 ms)
  - [PASS] Missing optional DB driver never crashes app and reports redacted down status (16.4 ms)
- **`test/unit/jobs-alerts.test.mjs`**
  - [PASS] trackJob and recordJob track pending, completed, failed, retry counts, and duration (31.6 ms)
  - [PASS] AlertEngine evaluates thresholds, respects cooldown, auto-resolves, and notifies Telegram + Email (13.1 ms)
  - [PASS] sendEmailAlertSmtp completes full SMTP handshake against a local TCP server (13.4 ms)
- **`test/unit/system-agent.test.mjs`**
  - [PASS] Linux /proc parsers extract CPU, memory, network, and disk I/O accurately (1.8 ms)
  - [PASS] SystemCollector collects live host metrics and persists via NodeWatchEngine (21.1 ms)
  - [PASS] UbuntuAgent ships metrics to remote collector and retains buffer on transient failure (4.4 ms)
- **`test/unit/v3-analytics-errors.test.mjs`**
  - [PASS] V3 analytics tracks visitors, sessions, custom events, conversions, and sequential funnels (16.5 ms)
  - [PASS] V3 error lifecycle supports viewing occurrence events and updating group status (10.1 ms)
- **`test/unit/v3-mode2-storage.test.mjs`**
  - [PASS] PostgresStorageAdapter initializes schema, runs migrations, writes batches, and queries metrics/analytics (5.3 ms)
  - [PASS] MysqlStorageAdapter initializes schema, runs migrations, writes batches, and queries requests (1.2 ms)
  - [PASS] MongoStorageAdapter creates collections/indexes/TTL, writes batches, and queries analytics (3.2 ms)
- **`test/unit/v4-plugins-metrics.test.mjs`**
  - [PASS] V4 plugin architecture runs lifecycle hooks (init, onEvent filter/enrich, onBeforeFlush, shutdown) (17.2 ms)
  - [PASS] V4 custom metrics API records counters, gauges, and histograms in SQLite (9.1 ms)
- **`test/unit/v4-security-nestjs-webhook.test.mjs`**
  - [PASS] detectSuspiciousRequest flags traversal, dotfiles, SQLi, XSS, and scanner UAs (1.1 ms)
  - [PASS] V4 security monitoring records failed logins, rate limits, audit logs, and suspicious Express probes (43.9 ms)
  - [PASS] NestJS interceptor captures controller exceptions and sendWebhookAlert dispatches JSON (11.6 ms)

</details>

## Release Verification — v4.1.1 (2026-12-03)

- **Branch / Commit**: `feat/v4-rename-nodivance` @ `2e27080`
- **Node.js**: `v24.22.1` (linux x64)
- **Typecheck (`tsc --noEmit`)**: PASS
- **Test Summary**: **44/44 passed**, 0 failed, 0 skipped (11000 ms)

| Test Suite | Passed | Failed | Skipped | Duration |
| :--- | :---: | :---: | :---: | ---: |
| `test/integration/api-dashboard.test.mjs` | 3 | 0 | 0 | 111.0 ms |
| `test/integration/frameworks.test.mjs` | 4 | 0 | 0 | 257.1 ms |
| `test/integration/npm-pack.test.mjs` | 1 | 0 | 0 | 5050.1 ms |
| `test/integration/sse-stream.test.mjs` | 2 | 0 | 0 | 73.9 ms |
| `test/integration/v2-infrastructure.test.mjs` | 1 | 0 | 0 | 66.3 ms |
| `test/integration/v3-analytics-dashboard.test.mjs` | 1 | 0 | 0 | 73.4 ms |
| `test/integration/v4-ecosystem.test.mjs` | 1 | 0 | 0 | 58.6 ms |
| `test/unit/config.test.mjs` | 5 | 0 | 0 | 60.3 ms |
| `test/unit/core-storage.test.mjs` | 5 | 0 | 0 | 24.6 ms |
| `test/unit/db-monitors.test.mjs` | 5 | 0 | 0 | 51.1 ms |
| `test/unit/jobs-alerts.test.mjs` | 3 | 0 | 0 | 58.6 ms |
| `test/unit/system-agent.test.mjs` | 3 | 0 | 0 | 24.9 ms |
| `test/unit/v3-analytics-errors.test.mjs` | 2 | 0 | 0 | 26.8 ms |
| `test/unit/v3-mode2-storage.test.mjs` | 3 | 0 | 0 | 12.2 ms |
| `test/unit/v4-plugins-metrics.test.mjs` | 2 | 0 | 0 | 24.2 ms |
| `test/unit/v4-security-nestjs-webhook.test.mjs` | 3 | 0 | 0 | 55.0 ms |

<details>
<summary>Detailed test cases for v4.1.1 (44 cases)</summary>

- **`test/integration/api-dashboard.test.mjs`**
  - [PASS] builtin mode mounts dashboard UI with watermark and authenticated APIs on Express (67.4 ms)
  - [PASS] api mode serves standalone REST API with Bearer auth and disables HTML UI (26.6 ms)
  - [PASS] disabled mode still collects metrics while disabling dashboard and API endpoints (17 ms)
- **`test/integration/frameworks.test.mjs`**
  - [PASS] Express integration (CJS style init + middleware + error handler) (112.1 ms)
  - [PASS] Fastify integration (await init + app.register(nw.fastify)) (110 ms)
  - [PASS] Hono integration (app.use('*', nw.hono())) (17 ms)
  - [PASS] Generic node:http integration + health check (18 ms)
- **`test/integration/npm-pack.test.mjs`**
  - [PASS] npm pack tarball installs cleanly in a fresh project (CJS + ESM + TS config) (5050.1 ms)
- **`test/integration/sse-stream.test.mjs`**
  - [PASS] SSE /api/stream enforces auth and pushes live update events on Express (59.5 ms)
  - [PASS] SSE /api/stream works with Web ReadableStream on Hono (14.4 ms)
- **`test/integration/v2-infrastructure.test.mjs`**
  - [PASS] V2 end-to-end: UbuntuAgent -> /api/ingest/system -> /api/server, /api/jobs, /api/alerts (66.3 ms)
- **`test/integration/v3-analytics-dashboard.test.mjs`**
  - [PASS] V3 end-to-end: analytics funnels, searchable logs, error resolution, and multi-project ingestion (73.4 ms)
- **`test/integration/v4-ecosystem.test.mjs`**
  - [PASS] V4 end-to-end: custom metrics API, security API, plugins, and dashboard tabs (58.6 ms)
- **`test/unit/config.test.mjs`**
  - [PASS] CJS and ESM exports expose defineConfig and config utilities (6.4 ms)
  - [PASS] auto-discovers nodewatch.config.js (CJS) and resolves defaults (4.2 ms)
  - [PASS] auto-discovers nodewatch.config.ts natively and supports defineConfig (46.8 ms)
  - [PASS] resolves env references, env overrides, and redacts secrets cleanly (1.8 ms)
  - [PASS] throws clear NodeWatchConfigError on invalid config values (1.2 ms)
- **`test/unit/core-storage.test.mjs`**
  - [PASS] BoundedRingBuffer enforces capacity and drains oldest-first (1.4 ms)
  - [PASS] TelemetryRedactor scrubs headers, query params, URIs, circular objects, and hashes IPs (1 ms)
  - [PASS] normalizeAndFingerprintError groups dynamic IDs into stable fingerprints (0.6 ms)
  - [PASS] Mode 2 schema generators emit valid table/collection definitions (0.6 ms)
  - [PASS] SqliteStorageAdapter auto-initializes .nodewatch, writes batches, queries metrics/errors, and prunes retention (20.9 ms)
- **`test/unit/db-monitors.test.mjs`**
  - [PASS] sanitizeQueryFingerprint strips string and numeric literals (0.9 ms)
  - [PASS] PostgresMonitorAdapter collects health, pool, size, locks, slow queries and wraps client (31.2 ms)
  - [PASS] MysqlMonitorAdapter collects stats and degrades gracefully when performance_schema fails (1.1 ms)
  - [PASS] MongoMonitorAdapter collects stats and handles unprivileged serverStatus gracefully (0.9 ms)
  - [PASS] Missing optional DB driver never crashes app and reports redacted down status (17 ms)
- **`test/unit/jobs-alerts.test.mjs`**
  - [PASS] trackJob and recordJob track pending, completed, failed, retry counts, and duration (31.9 ms)
  - [PASS] AlertEngine evaluates thresholds, respects cooldown, auto-resolves, and notifies Telegram + Email (13.9 ms)
  - [PASS] sendEmailAlertSmtp completes full SMTP handshake against a local TCP server (12.8 ms)
- **`test/unit/system-agent.test.mjs`**
  - [PASS] Linux /proc parsers extract CPU, memory, network, and disk I/O accurately (1.8 ms)
  - [PASS] SystemCollector collects live host metrics and persists via NodeWatchEngine (18.8 ms)
  - [PASS] UbuntuAgent ships metrics to remote collector and retains buffer on transient failure (4.4 ms)
- **`test/unit/v3-analytics-errors.test.mjs`**
  - [PASS] V3 analytics tracks visitors, sessions, custom events, conversions, and sequential funnels (16.2 ms)
  - [PASS] V3 error lifecycle supports viewing occurrence events and updating group status (10.6 ms)
- **`test/unit/v3-mode2-storage.test.mjs`**
  - [PASS] PostgresStorageAdapter initializes schema, runs migrations, writes batches, and queries metrics/analytics (4.2 ms)
  - [PASS] MysqlStorageAdapter initializes schema, runs migrations, writes batches, and queries requests (1.4 ms)
  - [PASS] MongoStorageAdapter creates collections/indexes/TTL, writes batches, and queries analytics (6.6 ms)
- **`test/unit/v4-plugins-metrics.test.mjs`**
  - [PASS] V4 plugin architecture runs lifecycle hooks (init, onEvent filter/enrich, onBeforeFlush, shutdown) (15.4 ms)
  - [PASS] V4 custom metrics API records counters, gauges, and histograms in SQLite (8.8 ms)
- **`test/unit/v4-security-nestjs-webhook.test.mjs`**
  - [PASS] detectSuspiciousRequest flags traversal, dotfiles, SQLi, XSS, and scanner UAs (1.1 ms)
  - [PASS] V4 security monitoring records failed logins, rate limits, audit logs, and suspicious Express probes (40.8 ms)
  - [PASS] NestJS interceptor captures controller exceptions and sendWebhookAlert dispatches JSON (13 ms)

</details>

### Benchmark (2000 requests @ concurrency 20)

| Mode | RPS | Avg Latency | p95 | p99 | RSS | Heap Delta |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline Express | 3477 | 5.734 ms | 9.66 ms | 19.161 ms | 164.51 MB | 11.07 MB |
| With NodeWatch | 3571.4 | 5.576 ms | 8.809 ms | 16.082 ms | 211.2 MB | 22.1 MB |

## Release Verification — v4.1.0 (2026-12-03)

- **Branch / Commit**: `feat/v4-sse-live-stream` @ `f9f5000`
- **Node.js**: `v24.22.1` (linux x64)
- **Typecheck (`tsc --noEmit`)**: PASS
- **Test Summary**: **44/44 passed**, 0 failed, 0 skipped (9751 ms)

| Test Suite | Passed | Failed | Skipped | Duration |
| :--- | :---: | :---: | :---: | ---: |
| `test/integration/api-dashboard.test.mjs` | 3 | 0 | 0 | 113.9 ms |
| `test/integration/frameworks.test.mjs` | 4 | 0 | 0 | 244.0 ms |
| `test/integration/npm-pack.test.mjs` | 1 | 0 | 0 | 3738.1 ms |
| `test/integration/sse-stream.test.mjs` | 2 | 0 | 0 | 75.3 ms |
| `test/integration/v2-infrastructure.test.mjs` | 1 | 0 | 0 | 69.8 ms |
| `test/integration/v3-analytics-dashboard.test.mjs` | 1 | 0 | 0 | 73.8 ms |
| `test/integration/v4-ecosystem.test.mjs` | 1 | 0 | 0 | 57.2 ms |
| `test/unit/config.test.mjs` | 5 | 0 | 0 | 60.2 ms |
| `test/unit/core-storage.test.mjs` | 5 | 0 | 0 | 49.2 ms |
| `test/unit/db-monitors.test.mjs` | 5 | 0 | 0 | 54.4 ms |
| `test/unit/jobs-alerts.test.mjs` | 3 | 0 | 0 | 60.2 ms |
| `test/unit/system-agent.test.mjs` | 3 | 0 | 0 | 32.0 ms |
| `test/unit/v3-analytics-errors.test.mjs` | 2 | 0 | 0 | 25.5 ms |
| `test/unit/v3-mode2-storage.test.mjs` | 3 | 0 | 0 | 8.9 ms |
| `test/unit/v4-plugins-metrics.test.mjs` | 2 | 0 | 0 | 25.6 ms |
| `test/unit/v4-security-nestjs-webhook.test.mjs` | 3 | 0 | 0 | 61.2 ms |

<details>
<summary>Detailed test cases for v4.1.0 (44 cases)</summary>

- **`test/integration/api-dashboard.test.mjs`**
  - [PASS] builtin mode mounts dashboard UI with watermark and authenticated APIs on Express (66.6 ms)
  - [PASS] api mode serves standalone REST API with Bearer auth and disables HTML UI (29.6 ms)
  - [PASS] disabled mode still collects metrics while disabling dashboard and API endpoints (17.7 ms)
- **`test/integration/frameworks.test.mjs`**
  - [PASS] Express integration (CJS style init + middleware + error handler) (108.6 ms)
  - [PASS] Fastify integration (await init + app.register(nw.fastify)) (96.1 ms)
  - [PASS] Hono integration (app.use('*', nw.hono())) (15.6 ms)
  - [PASS] Generic node:http integration + health check (23.7 ms)
- **`test/integration/npm-pack.test.mjs`**
  - [PASS] npm pack tarball installs cleanly in a fresh project (CJS + ESM + TS config) (3738.1 ms)
- **`test/integration/sse-stream.test.mjs`**
  - [PASS] SSE /api/stream enforces auth and pushes live update events on Express (60.6 ms)
  - [PASS] SSE /api/stream works with Web ReadableStream on Hono (14.7 ms)
- **`test/integration/v2-infrastructure.test.mjs`**
  - [PASS] V2 end-to-end: UbuntuAgent -> /api/ingest/system -> /api/server, /api/jobs, /api/alerts (69.8 ms)
- **`test/integration/v3-analytics-dashboard.test.mjs`**
  - [PASS] V3 end-to-end: analytics funnels, searchable logs, error resolution, and multi-project ingestion (73.8 ms)
- **`test/integration/v4-ecosystem.test.mjs`**
  - [PASS] V4 end-to-end: custom metrics API, security API, plugins, and dashboard tabs (57.2 ms)
- **`test/unit/config.test.mjs`**
  - [PASS] CJS and ESM exports expose defineConfig and config utilities (7.6 ms)
  - [PASS] auto-discovers nodewatch.config.js (CJS) and resolves defaults (4.4 ms)
  - [PASS] auto-discovers nodewatch.config.ts natively and supports defineConfig (44.9 ms)
  - [PASS] resolves env references, env overrides, and redacts secrets cleanly (1.9 ms)
  - [PASS] throws clear NodeWatchConfigError on invalid config values (1.4 ms)
- **`test/unit/core-storage.test.mjs`**
  - [PASS] BoundedRingBuffer enforces capacity and drains oldest-first (1.4 ms)
  - [PASS] TelemetryRedactor scrubs headers, query params, URIs, circular objects, and hashes IPs (1.1 ms)
  - [PASS] normalizeAndFingerprintError groups dynamic IDs into stable fingerprints (0.6 ms)
  - [PASS] Mode 2 schema generators emit valid table/collection definitions (2 ms)
  - [PASS] SqliteStorageAdapter auto-initializes .nodewatch, writes batches, queries metrics/errors, and prunes retention (44.1 ms)
- **`test/unit/db-monitors.test.mjs`**
  - [PASS] sanitizeQueryFingerprint strips string and numeric literals (1.1 ms)
  - [PASS] PostgresMonitorAdapter collects health, pool, size, locks, slow queries and wraps client (32 ms)
  - [PASS] MysqlMonitorAdapter collects stats and degrades gracefully when performance_schema fails (3.5 ms)
  - [PASS] MongoMonitorAdapter collects stats and handles unprivileged serverStatus gracefully (2.1 ms)
  - [PASS] Missing optional DB driver never crashes app and reports redacted down status (15.7 ms)
- **`test/unit/jobs-alerts.test.mjs`**
  - [PASS] trackJob and recordJob track pending, completed, failed, retry counts, and duration (32.1 ms)
  - [PASS] AlertEngine evaluates thresholds, respects cooldown, auto-resolves, and notifies Telegram + Email (14.9 ms)
  - [PASS] sendEmailAlertSmtp completes full SMTP handshake against a local TCP server (13.2 ms)
- **`test/unit/system-agent.test.mjs`**
  - [PASS] Linux /proc parsers extract CPU, memory, network, and disk I/O accurately (1.8 ms)
  - [PASS] SystemCollector collects live host metrics and persists via NodeWatchEngine (25.6 ms)
  - [PASS] UbuntuAgent ships metrics to remote collector and retains buffer on transient failure (4.6 ms)
- **`test/unit/v3-analytics-errors.test.mjs`**
  - [PASS] V3 analytics tracks visitors, sessions, custom events, conversions, and sequential funnels (15.8 ms)
  - [PASS] V3 error lifecycle supports viewing occurrence events and updating group status (9.7 ms)
- **`test/unit/v3-mode2-storage.test.mjs`**
  - [PASS] PostgresStorageAdapter initializes schema, runs migrations, writes batches, and queries metrics/analytics (4.4 ms)
  - [PASS] MysqlStorageAdapter initializes schema, runs migrations, writes batches, and queries requests (1.3 ms)
  - [PASS] MongoStorageAdapter creates collections/indexes/TTL, writes batches, and queries analytics (3.2 ms)
- **`test/unit/v4-plugins-metrics.test.mjs`**
  - [PASS] V4 plugin architecture runs lifecycle hooks (init, onEvent filter/enrich, onBeforeFlush, shutdown) (16.3 ms)
  - [PASS] V4 custom metrics API records counters, gauges, and histograms in SQLite (9.3 ms)
- **`test/unit/v4-security-nestjs-webhook.test.mjs`**
  - [PASS] detectSuspiciousRequest flags traversal, dotfiles, SQLi, XSS, and scanner UAs (1.1 ms)
  - [PASS] V4 security monitoring records failed logins, rate limits, audit logs, and suspicious Express probes (46.2 ms)
  - [PASS] NestJS interceptor captures controller exceptions and sendWebhookAlert dispatches JSON (14 ms)

</details>

### Benchmark (2000 requests @ concurrency 20)

| Mode | RPS | Avg Latency | p95 | p99 | RSS | Heap Delta |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline Express | 3372.8 | 5.908 ms | 9.59 ms | 21.378 ms | 170.7 MB | 14.22 MB |
| With NodeWatch | 3052.1 | 6.531 ms | 12.811 ms | 20.243 ms | 220.52 MB | 19.77 MB |

## Release Verification — v4.0.1 (2026-12-03)

- **Branch / Commit**: `feat/v4-ui-fix-and-scoped-pkg` @ `c3ab7b7`
- **Node.js**: `v24.22.1` (linux x64)
- **Typecheck (`tsc --noEmit`)**: PASS
- **Test Summary**: **42/42 passed**, 0 failed, 0 skipped (6281 ms)

| Test Suite | Passed | Failed | Skipped | Duration |
| :--- | :---: | :---: | :---: | ---: |
| `test/integration/api-dashboard.test.mjs` | 3 | 0 | 0 | 106.7 ms |
| `test/integration/frameworks.test.mjs` | 4 | 0 | 0 | 239.9 ms |
| `test/integration/npm-pack.test.mjs` | 1 | 0 | 0 | 3588.2 ms |
| `test/integration/v2-infrastructure.test.mjs` | 1 | 0 | 0 | 71.7 ms |
| `test/integration/v3-analytics-dashboard.test.mjs` | 1 | 0 | 0 | 70.1 ms |
| `test/integration/v4-ecosystem.test.mjs` | 1 | 0 | 0 | 62.7 ms |
| `test/unit/config.test.mjs` | 5 | 0 | 0 | 55.3 ms |
| `test/unit/core-storage.test.mjs` | 5 | 0 | 0 | 21.8 ms |
| `test/unit/db-monitors.test.mjs` | 5 | 0 | 0 | 56.4 ms |
| `test/unit/jobs-alerts.test.mjs` | 3 | 0 | 0 | 56.4 ms |
| `test/unit/system-agent.test.mjs` | 3 | 0 | 0 | 26.2 ms |
| `test/unit/v3-analytics-errors.test.mjs` | 2 | 0 | 0 | 27.4 ms |
| `test/unit/v3-mode2-storage.test.mjs` | 3 | 0 | 0 | 10.3 ms |
| `test/unit/v4-plugins-metrics.test.mjs` | 2 | 0 | 0 | 28.5 ms |
| `test/unit/v4-security-nestjs-webhook.test.mjs` | 3 | 0 | 0 | 57.5 ms |

<details>
<summary>Detailed test cases for v4.0.1 (42 cases)</summary>

- **`test/integration/api-dashboard.test.mjs`**
  - [PASS] builtin mode mounts dashboard UI with watermark and authenticated APIs on Express (67 ms)
  - [PASS] api mode serves standalone REST API with Bearer auth and disables HTML UI (24 ms)
  - [PASS] disabled mode still collects metrics while disabling dashboard and API endpoints (15.7 ms)
- **`test/integration/frameworks.test.mjs`**
  - [PASS] Express integration (CJS style init + middleware + error handler) (107 ms)
  - [PASS] Fastify integration (await init + app.register(nw.fastify)) (97.7 ms)
  - [PASS] Hono integration (app.use('*', nw.hono())) (14.3 ms)
  - [PASS] Generic node:http integration + health check (20.9 ms)
- **`test/integration/npm-pack.test.mjs`**
  - [PASS] npm pack tarball installs cleanly in a fresh project (CJS + ESM + TS config) (3588.2 ms)
- **`test/integration/v2-infrastructure.test.mjs`**
  - [PASS] V2 end-to-end: UbuntuAgent -> /api/ingest/system -> /api/server, /api/jobs, /api/alerts (71.7 ms)
- **`test/integration/v3-analytics-dashboard.test.mjs`**
  - [PASS] V3 end-to-end: analytics funnels, searchable logs, error resolution, and multi-project ingestion (70.1 ms)
- **`test/integration/v4-ecosystem.test.mjs`**
  - [PASS] V4 end-to-end: custom metrics API, security API, plugins, and dashboard tabs (62.7 ms)
- **`test/unit/config.test.mjs`**
  - [PASS] CJS and ESM exports expose defineConfig and config utilities (6.2 ms)
  - [PASS] auto-discovers nodewatch.config.js (CJS) and resolves defaults (3.3 ms)
  - [PASS] auto-discovers nodewatch.config.ts natively and supports defineConfig (42.9 ms)
  - [PASS] resolves env references, env overrides, and redacts secrets cleanly (1.8 ms)
  - [PASS] throws clear NodeWatchConfigError on invalid config values (1.2 ms)
- **`test/unit/core-storage.test.mjs`**
  - [PASS] BoundedRingBuffer enforces capacity and drains oldest-first (1.4 ms)
  - [PASS] TelemetryRedactor scrubs headers, query params, URIs, circular objects, and hashes IPs (1 ms)
  - [PASS] normalizeAndFingerprintError groups dynamic IDs into stable fingerprints (0.6 ms)
  - [PASS] Mode 2 schema generators emit valid table/collection definitions (1.8 ms)
  - [PASS] SqliteStorageAdapter auto-initializes .nodewatch, writes batches, queries metrics/errors, and prunes retention (17 ms)
- **`test/unit/db-monitors.test.mjs`**
  - [PASS] sanitizeQueryFingerprint strips string and numeric literals (0.9 ms)
  - [PASS] PostgresMonitorAdapter collects health, pool, size, locks, slow queries and wraps client (31.3 ms)
  - [PASS] MysqlMonitorAdapter collects stats and degrades gracefully when performance_schema fails (1.3 ms)
  - [PASS] MongoMonitorAdapter collects stats and handles unprivileged serverStatus gracefully (0.9 ms)
  - [PASS] Missing optional DB driver never crashes app and reports redacted down status (21.9 ms)
- **`test/unit/jobs-alerts.test.mjs`**
  - [PASS] trackJob and recordJob track pending, completed, failed, retry counts, and duration (32.7 ms)
  - [PASS] AlertEngine evaluates thresholds, respects cooldown, auto-resolves, and notifies Telegram + Email (12.9 ms)
  - [PASS] sendEmailAlertSmtp completes full SMTP handshake against a local TCP server (10.9 ms)
- **`test/unit/system-agent.test.mjs`**
  - [PASS] Linux /proc parsers extract CPU, memory, network, and disk I/O accurately (1.7 ms)
  - [PASS] SystemCollector collects live host metrics and persists via NodeWatchEngine (20 ms)
  - [PASS] UbuntuAgent ships metrics to remote collector and retains buffer on transient failure (4.4 ms)
- **`test/unit/v3-analytics-errors.test.mjs`**
  - [PASS] V3 analytics tracks visitors, sessions, custom events, conversions, and sequential funnels (17.1 ms)
  - [PASS] V3 error lifecycle supports viewing occurrence events and updating group status (10.2 ms)
- **`test/unit/v3-mode2-storage.test.mjs`**
  - [PASS] PostgresStorageAdapter initializes schema, runs migrations, writes batches, and queries metrics/analytics (4.3 ms)
  - [PASS] MysqlStorageAdapter initializes schema, runs migrations, writes batches, and queries requests (2.4 ms)
  - [PASS] MongoStorageAdapter creates collections/indexes/TTL, writes batches, and queries analytics (3.7 ms)
- **`test/unit/v4-plugins-metrics.test.mjs`**
  - [PASS] V4 plugin architecture runs lifecycle hooks (init, onEvent filter/enrich, onBeforeFlush, shutdown) (19.2 ms)
  - [PASS] V4 custom metrics API records counters, gauges, and histograms in SQLite (9.3 ms)
- **`test/unit/v4-security-nestjs-webhook.test.mjs`**
  - [PASS] detectSuspiciousRequest flags traversal, dotfiles, SQLi, XSS, and scanner UAs (1.1 ms)
  - [PASS] V4 security monitoring records failed logins, rate limits, audit logs, and suspicious Express probes (42.4 ms)
  - [PASS] NestJS interceptor captures controller exceptions and sendWebhookAlert dispatches JSON (14 ms)

</details>

### Benchmark (2000 requests @ concurrency 20)

| Mode | RPS | Avg Latency | p95 | p99 | RSS | Heap Delta |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline Express | 3409.1 | 5.846 ms | 9.407 ms | 18.434 ms | 175.51 MB | 16.65 MB |
| With NodeWatch | 3354.2 | 5.929 ms | 9.665 ms | 17.258 ms | 222.45 MB | -3.43 MB |

## Release Verification — v4.0.0 (2026-12-03)

- **Branch / Commit**: `feat/v4-dashboard-release` @ `1b5ee41`
- **Node.js**: `v24.22.1` (linux x64)
- **Typecheck (`tsc --noEmit`)**: PASS
- **Test Summary**: **42/42 passed**, 0 failed, 0 skipped (4049 ms)

| Test Suite | Passed | Failed | Skipped | Duration |
| :--- | :---: | :---: | :---: | ---: |
| `test/integration/api-dashboard.test.mjs` | 3 | 0 | 0 | 101.5 ms |
| `test/integration/frameworks.test.mjs` | 4 | 0 | 0 | 215.1 ms |
| `test/integration/npm-pack.test.mjs` | 1 | 0 | 0 | 1419.7 ms |
| `test/integration/v2-infrastructure.test.mjs` | 1 | 0 | 0 | 64.7 ms |
| `test/integration/v3-analytics-dashboard.test.mjs` | 1 | 0 | 0 | 75.3 ms |
| `test/integration/v4-ecosystem.test.mjs` | 1 | 0 | 0 | 54.9 ms |
| `test/unit/config.test.mjs` | 5 | 0 | 0 | 59.7 ms |
| `test/unit/core-storage.test.mjs` | 5 | 0 | 0 | 26.5 ms |
| `test/unit/db-monitors.test.mjs` | 5 | 0 | 0 | 53.4 ms |
| `test/unit/jobs-alerts.test.mjs` | 3 | 0 | 0 | 56.8 ms |
| `test/unit/system-agent.test.mjs` | 3 | 0 | 0 | 28.8 ms |
| `test/unit/v3-analytics-errors.test.mjs` | 2 | 0 | 0 | 27.1 ms |
| `test/unit/v3-mode2-storage.test.mjs` | 3 | 0 | 0 | 8.6 ms |
| `test/unit/v4-plugins-metrics.test.mjs` | 2 | 0 | 0 | 27.4 ms |
| `test/unit/v4-security-nestjs-webhook.test.mjs` | 3 | 0 | 0 | 60.7 ms |

<details>
<summary>Detailed test cases for v4.0.0 (42 cases)</summary>

- **`test/integration/api-dashboard.test.mjs`**
  - [PASS] builtin mode mounts dashboard UI with watermark and authenticated APIs on Express (61.6 ms)
  - [PASS] api mode serves standalone REST API with Bearer auth and disables HTML UI (23.8 ms)
  - [PASS] disabled mode still collects metrics while disabling dashboard and API endpoints (16.1 ms)
- **`test/integration/frameworks.test.mjs`**
  - [PASS] Express integration (CJS style init + middleware + error handler) (106.1 ms)
  - [PASS] Fastify integration (await init + app.register(nw.fastify)) (78.1 ms)
  - [PASS] Hono integration (app.use('*', nw.hono())) (14.4 ms)
  - [PASS] Generic node:http integration + health check (16.5 ms)
- **`test/integration/npm-pack.test.mjs`**
  - [PASS] npm pack tarball installs cleanly in a fresh project (CJS + ESM + TS config) (1419.7 ms)
- **`test/integration/v2-infrastructure.test.mjs`**
  - [PASS] V2 end-to-end: UbuntuAgent -> /api/ingest/system -> /api/server, /api/jobs, /api/alerts (64.7 ms)
- **`test/integration/v3-analytics-dashboard.test.mjs`**
  - [PASS] V3 end-to-end: analytics funnels, searchable logs, error resolution, and multi-project ingestion (75.3 ms)
- **`test/integration/v4-ecosystem.test.mjs`**
  - [PASS] V4 end-to-end: custom metrics API, security API, plugins, and dashboard tabs (54.9 ms)
- **`test/unit/config.test.mjs`**
  - [PASS] CJS and ESM exports expose defineConfig and config utilities (6.3 ms)
  - [PASS] auto-discovers nodewatch.config.js (CJS) and resolves defaults (4 ms)
  - [PASS] auto-discovers nodewatch.config.ts natively and supports defineConfig (44.6 ms)
  - [PASS] resolves env references, env overrides, and redacts secrets cleanly (2.5 ms)
  - [PASS] throws clear NodeWatchConfigError on invalid config values (2.2 ms)
- **`test/unit/core-storage.test.mjs`**
  - [PASS] BoundedRingBuffer enforces capacity and drains oldest-first (1.8 ms)
  - [PASS] TelemetryRedactor scrubs headers, query params, URIs, circular objects, and hashes IPs (1.2 ms)
  - [PASS] normalizeAndFingerprintError groups dynamic IDs into stable fingerprints (0.6 ms)
  - [PASS] Mode 2 schema generators emit valid table/collection definitions (2 ms)
  - [PASS] SqliteStorageAdapter auto-initializes .nodewatch, writes batches, queries metrics/errors, and prunes retention (20.9 ms)
- **`test/unit/db-monitors.test.mjs`**
  - [PASS] sanitizeQueryFingerprint strips string and numeric literals (0.9 ms)
  - [PASS] PostgresMonitorAdapter collects health, pool, size, locks, slow queries and wraps client (31.5 ms)
  - [PASS] MysqlMonitorAdapter collects stats and degrades gracefully when performance_schema fails (1.1 ms)
  - [PASS] MongoMonitorAdapter collects stats and handles unprivileged serverStatus gracefully (0.9 ms)
  - [PASS] Missing optional DB driver never crashes app and reports redacted down status (19 ms)
- **`test/unit/jobs-alerts.test.mjs`**
  - [PASS] trackJob and recordJob track pending, completed, failed, retry counts, and duration (30.3 ms)
  - [PASS] AlertEngine evaluates thresholds, respects cooldown, auto-resolves, and notifies Telegram + Email (15.8 ms)
  - [PASS] sendEmailAlertSmtp completes full SMTP handshake against a local TCP server (10.7 ms)
- **`test/unit/system-agent.test.mjs`**
  - [PASS] Linux /proc parsers extract CPU, memory, network, and disk I/O accurately (2.7 ms)
  - [PASS] SystemCollector collects live host metrics and persists via NodeWatchEngine (21.7 ms)
  - [PASS] UbuntuAgent ships metrics to remote collector and retains buffer on transient failure (4.4 ms)
- **`test/unit/v3-analytics-errors.test.mjs`**
  - [PASS] V3 analytics tracks visitors, sessions, custom events, conversions, and sequential funnels (16.6 ms)
  - [PASS] V3 error lifecycle supports viewing occurrence events and updating group status (10.6 ms)
- **`test/unit/v3-mode2-storage.test.mjs`**
  - [PASS] PostgresStorageAdapter initializes schema, runs migrations, writes batches, and queries metrics/analytics (4.2 ms)
  - [PASS] MysqlStorageAdapter initializes schema, runs migrations, writes batches, and queries requests (1.3 ms)
  - [PASS] MongoStorageAdapter creates collections/indexes/TTL, writes batches, and queries analytics (3.1 ms)
- **`test/unit/v4-plugins-metrics.test.mjs`**
  - [PASS] V4 plugin architecture runs lifecycle hooks (init, onEvent filter/enrich, onBeforeFlush, shutdown) (18.4 ms)
  - [PASS] V4 custom metrics API records counters, gauges, and histograms in SQLite (9 ms)
- **`test/unit/v4-security-nestjs-webhook.test.mjs`**
  - [PASS] detectSuspiciousRequest flags traversal, dotfiles, SQLi, XSS, and scanner UAs (1.1 ms)
  - [PASS] V4 security monitoring records failed logins, rate limits, audit logs, and suspicious Express probes (47.7 ms)
  - [PASS] NestJS interceptor captures controller exceptions and sendWebhookAlert dispatches JSON (11.9 ms)

</details>

### Benchmark (2000 requests @ concurrency 20)

| Mode | RPS | Avg Latency | p95 | p99 | RSS | Heap Delta |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline Express | 3282.2 | 6.058 ms | 11.102 ms | 20.252 ms | 166.66 MB | 17.38 MB |
| With NodeWatch | 3256.6 | 6.122 ms | 10.835 ms | 14.693 ms | 217.47 MB | 19.75 MB |

## Release Verification — v3.0.0 (2026-12-03)

- **Branch / Commit**: `feat/v3-dashboard-release` @ `46a4af8`
- **Node.js**: `v24.22.1` (linux x64)
- **Typecheck (`tsc --noEmit`)**: PASS
- **Test Summary**: **36/36 passed**, 0 failed, 0 skipped (3480 ms)

| Test Suite | Passed | Failed | Skipped | Duration |
| :--- | :---: | :---: | :---: | ---: |
| `test/integration/api-dashboard.test.mjs` | 3 | 0 | 0 | 104.0 ms |
| `test/integration/frameworks.test.mjs` | 4 | 0 | 0 | 209.2 ms |
| `test/integration/npm-pack.test.mjs` | 1 | 0 | 0 | 1440.1 ms |
| `test/integration/v2-infrastructure.test.mjs` | 1 | 0 | 0 | 68.4 ms |
| `test/integration/v3-analytics-dashboard.test.mjs` | 1 | 0 | 0 | 71.8 ms |
| `test/unit/config.test.mjs` | 5 | 0 | 0 | 59.3 ms |
| `test/unit/core-storage.test.mjs` | 5 | 0 | 0 | 26.1 ms |
| `test/unit/db-monitors.test.mjs` | 5 | 0 | 0 | 49.2 ms |
| `test/unit/jobs-alerts.test.mjs` | 3 | 0 | 0 | 58.9 ms |
| `test/unit/system-agent.test.mjs` | 3 | 0 | 0 | 25.7 ms |
| `test/unit/v3-analytics-errors.test.mjs` | 2 | 0 | 0 | 25.9 ms |
| `test/unit/v3-mode2-storage.test.mjs` | 3 | 0 | 0 | 9.3 ms |

<details>
<summary>Detailed test cases for v3.0.0 (36 cases)</summary>

- **`test/integration/api-dashboard.test.mjs`**
  - [PASS] builtin mode mounts dashboard UI with watermark and authenticated APIs on Express (60.9 ms)
  - [PASS] api mode serves standalone REST API with Bearer auth and disables HTML UI (26.5 ms)
  - [PASS] disabled mode still collects metrics while disabling dashboard and API endpoints (16.6 ms)
- **`test/integration/frameworks.test.mjs`**
  - [PASS] Express integration (CJS style init + middleware + error handler) (99.9 ms)
  - [PASS] Fastify integration (await init + app.register(nw.fastify)) (78.2 ms)
  - [PASS] Hono integration (app.use('*', nw.hono())) (15.3 ms)
  - [PASS] Generic node:http integration + health check (15.8 ms)
- **`test/integration/npm-pack.test.mjs`**
  - [PASS] npm pack tarball installs cleanly in a fresh project (CJS + ESM + TS config) (1440.1 ms)
- **`test/integration/v2-infrastructure.test.mjs`**
  - [PASS] V2 end-to-end: UbuntuAgent -> /api/ingest/system -> /api/server, /api/jobs, /api/alerts (68.4 ms)
- **`test/integration/v3-analytics-dashboard.test.mjs`**
  - [PASS] V3 end-to-end: analytics funnels, searchable logs, error resolution, and multi-project ingestion (71.8 ms)
- **`test/unit/config.test.mjs`**
  - [PASS] CJS and ESM exports expose defineConfig and config utilities (6.1 ms)
  - [PASS] auto-discovers nodewatch.config.js (CJS) and resolves defaults (4.1 ms)
  - [PASS] auto-discovers nodewatch.config.ts natively and supports defineConfig (45.9 ms)
  - [PASS] resolves env references, env overrides, and redacts secrets cleanly (1.8 ms)
  - [PASS] throws clear NodeWatchConfigError on invalid config values (1.3 ms)
- **`test/unit/core-storage.test.mjs`**
  - [PASS] BoundedRingBuffer enforces capacity and drains oldest-first (1.4 ms)
  - [PASS] TelemetryRedactor scrubs headers, query params, URIs, circular objects, and hashes IPs (1 ms)
  - [PASS] normalizeAndFingerprintError groups dynamic IDs into stable fingerprints (0.6 ms)
  - [PASS] Mode 2 schema generators emit valid table/collection definitions (0.6 ms)
  - [PASS] SqliteStorageAdapter auto-initializes .nodewatch, writes batches, queries metrics/errors, and prunes retention (22.5 ms)
- **`test/unit/db-monitors.test.mjs`**
  - [PASS] sanitizeQueryFingerprint strips string and numeric literals (0.9 ms)
  - [PASS] PostgresMonitorAdapter collects health, pool, size, locks, slow queries and wraps client (30.9 ms)
  - [PASS] MysqlMonitorAdapter collects stats and degrades gracefully when performance_schema fails (0.9 ms)
  - [PASS] MongoMonitorAdapter collects stats and handles unprivileged serverStatus gracefully (0.7 ms)
  - [PASS] Missing optional DB driver never crashes app and reports redacted down status (15.8 ms)
- **`test/unit/jobs-alerts.test.mjs`**
  - [PASS] trackJob and recordJob track pending, completed, failed, retry counts, and duration (33.7 ms)
  - [PASS] AlertEngine evaluates thresholds, respects cooldown, auto-resolves, and notifies Telegram + Email (13.6 ms)
  - [PASS] sendEmailAlertSmtp completes full SMTP handshake against a local TCP server (11.6 ms)
- **`test/unit/system-agent.test.mjs`**
  - [PASS] Linux /proc parsers extract CPU, memory, network, and disk I/O accurately (1.8 ms)
  - [PASS] SystemCollector collects live host metrics and persists via NodeWatchEngine (19.6 ms)
  - [PASS] UbuntuAgent ships metrics to remote collector and retains buffer on transient failure (4.4 ms)
- **`test/unit/v3-analytics-errors.test.mjs`**
  - [PASS] V3 analytics tracks visitors, sessions, custom events, conversions, and sequential funnels (15.3 ms)
  - [PASS] V3 error lifecycle supports viewing occurrence events and updating group status (10.6 ms)
- **`test/unit/v3-mode2-storage.test.mjs`**
  - [PASS] PostgresStorageAdapter initializes schema, runs migrations, writes batches, and queries metrics/analytics (4.2 ms)
  - [PASS] MysqlStorageAdapter initializes schema, runs migrations, writes batches, and queries requests (2.1 ms)
  - [PASS] MongoStorageAdapter creates collections/indexes/TTL, writes batches, and queries analytics (3 ms)

</details>

### Benchmark (2000 requests @ concurrency 20)

| Mode | RPS | Avg Latency | p95 | p99 | RSS | Heap Delta |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline Express | 3315.8 | 6.014 ms | 9.985 ms | 18.923 ms | 166.21 MB | 10.62 MB |
| With NodeWatch | 3159.7 | 6.309 ms | 10.996 ms | 21.216 ms | 213.53 MB | 3.01 MB |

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

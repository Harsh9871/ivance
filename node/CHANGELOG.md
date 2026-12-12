# Changelog

All notable changes to **NodeWatch** are documented in this file.

The format follows [Semantic Versioning](https://semver.org/).

## [5.0.1] - 2026-12-12

### Added
- **Slow Query Route & Trace Attribution ([engine.ts](src/core/engine.ts), [context.ts](src/core/context.ts), [router.ts](src/api/router.ts), [ui.ts](src/dashboard/ui.ts))**: Slow database queries (`DbSlowQueryEvent`) now capture and store `route`, `method`, and `traceId` from the active `AsyncLocalStorage` request context across SQLite, PostgreSQL, MySQL, and MongoDB adapters (with backward-compatible v5 schema migrations). The **Recent Slow Queries** table now displays the triggering `Route` and clickable `Trace` link, and `GET /api/traces/:traceId` falls back to slow queries when `logQueries` is disabled.
- **NestJS RxJS Observable & Route Context Interceptor ([nestjs.ts](src/adapters/frameworks/nestjs.ts))**: Enhanced `createNestInterceptor` with zero-dependency RxJS Observable `.pipe()`/`.subscribe()` wrapping alongside Promise support, `req.route.path` route-template resolution, `updateTraceContext()`, and error attribution so slow queries triggered inside NestJS route handlers or interceptors are accurately linked to their route and trace.

## [5.0.0] - 2026-12-11

### Added
- **Standalone Chrome Extension (`devivance/`) & Trace Correlation ([router.ts](src/api/router.ts), [auth.ts](src/api/auth.ts))**: Added `X-Ivance-Trace-Id` and `X-Ivance-Runtime` response headers across Express, Fastify, Hono, Koa, NestJS, and `node:http` adapters alongside `GET /api/devtools/handshake` and `GET /api/traces/:traceId` to link Chrome Inspect Element and Network requests directly to backend telemetry, SQL queries, logs, and stack traces.
- **Optional `.env` Secret & Auto-Config ([env.ts](src/config/env.ts), [validator.ts](src/config/validator.ts), [nodewatch-agent.ts](src/bin/nodewatch-agent.ts))**: Added zero-dependency `.env`/`.env.local` loading for `IVANCE_SECRET` (`X-Ivance-Secret` / `X-Ivance-Key`), opt-in `dashboard.devtools.autoGenerateSecret`, and `npx nodivance-agent init-secret` CLI generation.

## [4.5.0] - 2026-12-09

### Added
- **Month-Based Persistent Log Retention ([persistent-logs.ts](src/storage/persistent-logs.ts), [validator.ts](src/config/validator.ts), [retention.ts](src/storage/retention.ts))**: Added `storage.retentionMonths`, `storage.persistLogs` (default `true`), and `mo` duration strings (`"3mo"`, `"6mo"`, `"12mo"`). Application logs are persisted to monthly rolling NDJSON files (`app-YYYY-MM.ndjson`) under `storage.logsDir` and pruned automatically alongside database telemetry after `N` months.
- **Full Dashboard & API Pagination ([ui.ts](src/dashboard/ui.ts), [router.ts](src/api/router.ts))**: Added Prev/Next and configurable page-size selectors (`25`/`50`/`100`/`200` per page) across Requests, Logs, Errors, and Databases Executed Query Logs (`queryLogsTotal` / `queryLogsLimit` / `queryLogsOffset`), plus **Last 30d**, **Last 90d**, **Last 1y**, and **All Time** (`from=0`) windows.

## [4.4.0] - 2026-12-08

### Changed
- **Glassmorphism & Bento Grid UI ([ui.ts](src/dashboard/ui.ts))**: Upgraded the dashboard to frosted translucent glass surfaces (`backdrop-filter: blur(18px)`), ambient depth gradients, an asymmetric 12-column Bento Grid on Overview combining traffic KPIs, throughput charts, live CPU/Memory/Disk meters, connected DB pulse & query previews, slow routes, and incident feeds, plus smooth cubic-bezier transitions and tab-change animations without SSE flicker.

## [4.3.1] - 2026-12-03

### Added
- **Full Database Query Logging ([base.ts](src/adapters/databases/base.ts), [postgres.ts](src/adapters/databases/postgres.ts), [mysql.ts](src/adapters/databases/mysql.ts), [sdk.ts](src/sdk.ts))**: Instrumented clients (`NodeWatch.instrumentDatabase(connectionName, client)`) and `NodeWatch.trackQuery(...)` now log every executed query (`info` on normal hits, `warn` on slow hits, `error` on failures) with sanitized SQL fingerprint, duration, and active `traceId`, configurable per connection via `logQueries` (default `true`).
- **Databases Query Log View ([router.ts](src/api/router.ts), [ui.ts](src/dashboard/ui.ts))**: `/api/databases` returns recent `queryLogs` and the **Databases** tab renders an **Executed Query Log** panel alongside Slow Queries with trace-ID jump links.

## [4.3.0] - 2026-12-03

### Added & Changed
- **Telemetry Console UI Upgrade ([ui.ts](src/dashboard/ui.ts))**: Refined obsidian telemetry-grid dark UI with live SSE status badge (`SSE · LIVE (N)` + heartbeat flash), dynamic health indicator dot, live Open Errors / Firing Alerts tab counters, interactive SVG charts with Y/X axes and hover crosshair readouts, HTTP status distribution bar, Databases/Recent Errors panel on Overview, utilization bars on Server/Databases/Health tabs, trace-ID log jump links, collapsible error stack traces with copy button, Enter-key & status filters across Requests/Logs/Errors/Jobs/Alerts, and keyboard shortcuts (`R` refresh, `/` search).
- **SSE Heartbeat Frame ([sse.ts](src/api/sse.ts))**: Emits named `event: heartbeat` frames every 10 seconds in addition to `event: connected` and `event: update` telemetry pushes.

## [4.2.1] - 2026-12-03

### Changed
- **UI & Alert Branding**: Updated dashboard title, navbar logo mark (`ND` / `Nodivance`), email footer, README footer, and UI footer watermark (`powered by nodivance -Raithatha Harsh`).

## [4.2.0] - 2026-12-03

### Changed
- **Dashboard UI Overhaul ([ui.ts](src/dashboard/ui.ts))**: Redesigned into a matte-graphite engineering UI with a `100dvh` viewport-locked shell—sticky top navbar, sticky centered IDE-style tab bar directly below the navbar (`justify-content: center; align-items: center`), scrollable workspace, and a permanent sticky bottom watermark footer (`powered by node watch -Raithatha Harsh`), plus request method/slow-only filters and tabular monospace telemetry typography.

## [4.1.2] - 2026-12-03

### Changed
- **Repository Metadata**: Updated `repository`, `homepage`, and `bugs` URLs in [package.json](package.json) to `github.com/Harsh9871/nodivance`.

## [4.1.1] - 2026-12-03

### Changed
- **npm Package Name**: Renamed public npm package to unscoped **`nodivance`** (`npm install nodivance`) and added `nodivance-agent` CLI alias alongside `nodewatch-agent`.

## [4.1.0] - 2026-12-03

### Added
- **Real-Time SSE Streaming (`GET /_nodewatch/api/stream`)**: Added `SseStreamManager` ([src/api/sse.ts](src/api/sse.ts)) pushing throttled `update` events whenever telemetry batches flush, supported across standalone server, Express, Fastify, Hono, and generic `node:http`.
- **Auto-Updating Dashboard UI**: Integrated browser `EventSource` in [ui.ts](src/dashboard/ui.ts) with a `● Live (SSE)` toggle so views update automatically without manual refresh.

## [4.0.1] - 2026-12-03

### Fixed & Changed
- **Built-in Dashboard UI**: Replaced inline `onclick` string-escaped handlers with `data-err-*` event delegation in [ui.ts](src/dashboard/ui.ts) to resolve a browser `<script>` `SyntaxError` that kept the UI stuck on `Loading telemetry...`, and added automated `<script>` parse verification in [api-dashboard.test.mjs](test/integration/api-dashboard.test.mjs).
- **npm Package Name**: Published under scoped package name `@harshraithatha/nodewatch` with `publishConfig.access = "public"`.

## [4.0.0] - 2026-12-03

### Added (V4 — Ecosystem)
- **Plugin Architecture**: Added `NodeWatch.use(plugin)` (`PluginManager`) supporting `onInit`, `onEvent` (enrich/filter), `onBeforeFlush`, and `onShutdown` lifecycle hooks.
- **Custom Metrics**: Added `NodeWatch.increment()`, `NodeWatch.gauge()`, and `NodeWatch.histogram()` backed by `nw_custom_metrics` (migration `004_v4_ecosystem`) and `GET /api/custom-metrics`.
- **Security Monitoring**: Added `recordFailedLogin()`, `recordRateLimit()`, `recordAuditEvent()`, `recordSecurityEvent()`, optional `detectSuspiciousRequests` HTTP inspection, and `GET /api/security`.
- **NestJS & External Webhooks**: Added `NodeWatch.nestjsMiddleware()`, `NodeWatch.nestjsInterceptor()`, and `sendWebhookAlert` channel for Slack/Discord/custom incident webhooks.
- **Dashboard Upgrades**: Added **Custom Metrics** and **Security** dashboard tabs.

## [3.0.0] - 2026-12-03

### Added (V3 — Analytics, Multi-Project & External Storage)
- **Analytics & Funnels**: Added `NodeWatch.trackVisitor()`, `NodeWatch.trackEvent()`, and `NodeWatch.trackConversion()` with `nw_analytics_events` (migration `003_v3_analytics`) and sequential conversion funnel evaluation.
- **Live Mode 2 External Storage**: Implemented `PostgresStorageAdapter`, `MysqlStorageAdapter`, and `MongoStorageAdapter` with automatic schema initialization, versioned migrations, `autoMigrate: false` verification, and shared aggregation logic.
- **Searchable Logs & Error Lifecycle**: Added full-text log search/level filtering, `GET /api/errors/:id` occurrence history, and `POST /api/errors/:id/status` (`open` / `resolved` / `ignored`).
- **Multi-Project Ingestion**: Added authenticated `POST /api/ingest/telemetry` for shipping logs and analytics from multiple Node.js services into a central dashboard.
- **Automated Verification Log**: Added `npm run test:report` (`scripts/verify-release.mjs`) generating `docs/VERIFICATION.md`.

## [2.0.0] - 2026-12-03

### Added (V2 — Infrastructure)
- **Ubuntu/Linux System Monitor**: Pure-Node `/proc` and `fs.statfsSync` collector tracking CPU %, load averages, memory usage, disk space, disk read/write I/O, network RX/TX bytes/sec, and process count.
- **Standalone Ubuntu Agent CLI (`nodewatch-agent`)**: Ships host metrics to a central NodeWatch collector via authenticated `POST /api/ingest/system` with bounded buffering on transient failures.
- **Background Job Monitoring**: `NodeWatch.trackJob()` and `NodeWatch.recordJob()` capturing pending, active, completed, and failed jobs, retry counts, duration, and errors.
- **Alert Engine & Notifications**: Threshold evaluation with cooldown deduplication and auto-resolution for high CPU/RAM/disk, API error spikes, DB down/pool exhaustion, and job failure spikes—supporting **Telegram Bot API** and **zero-dependency SMTP Email**.
- **Storage Migration `002_v2_infrastructure`**: Added `nw_system_metrics`, `nw_job_events`, and `nw_alerts` across SQLite and Mode 2 PostgreSQL/MySQL/MongoDB schema definitions.
- **Dashboard & API Upgrades**: Added `GET /api/server`, `GET /api/jobs`, `GET /api/alerts`, `POST /api/ingest/system`, and interactive Server, Jobs, and Alerts dashboard tabs with historical SVG charts.

## [1.0.0] - 2026-12-03

### Added (V1 — npm MVP)
- **Core SDK & Pipeline**: Asynchronous `NodeWatchEngine` with bounded ring-buffer queue, batched writes, configurable sampling, `AsyncLocalStorage` trace correlation, error fingerprinting/grouping, and aggressive credential redaction.
- **Configuration Loader**: Auto-discovery and validation for `nodewatch.config.js`, `nodewatch.config.ts`, `.mjs`, `.cjs`, `.mts`, and `.cts` with `defineConfig()`, `${ENV_VAR}` interpolation, `env:` references, and environment-specific overrides.
- **Framework Adapters**: Zero-lock-in integrations for **Express**, **Fastify**, **Hono**, **Koa**, **Generic `node:http`**, and **NestJS** (via Express/Fastify adapters), plus manual instrumentation APIs (`log`, `captureError`, `trackQuery`, `trackRequest`).
- **Database Monitoring (Read-Only)**: Optional multi-connection monitoring adapters for **PostgreSQL** (`pg`), **MySQL** (`mysql2`), and **MongoDB** (`mongodb`) covering availability, pool utilization, DB size, locks, and slow-query capture.
- **Storage Engine (Mode 1 + Mode 2 Schemas)**: Default zero-config **SQLite** storage (`.nodewatch/nodewatch.db`, WAL mode) with versioned migrations and configurable retention cleanup, plus predefined Mode 2 schemas for PostgreSQL, MySQL, and MongoDB.
- **Built-in Dashboard & REST API**: `builtin`, `api`, and `disabled` modes with API Key / Bearer / Basic auth, responsive built-in UI, and `/api/*` endpoints for health, metrics, requests, logs, errors, databases, projects, and sanitized config.
- **Packaging & Verification**: Dual ESM/CJS + `.d.ts` build, zero mandatory runtime dependencies, overhead benchmark (`benchmarks/overhead.mjs`), and GitHub Actions CI/CD.

# 5. Dashboard, REST API & Operations

## Dashboard & API Modes

Configure `dashboard` in `nodewatch.config.js` / `nodewatch.config.ts`:

```typescript
dashboard: {
  enabled: true,
  mode: "builtin", // "builtin" | "api" | "disabled"
  basePath: "/_nodewatch",
  port: undefined, // set e.g. 4321 to isolate monitoring UI on a separate local port
  host: "127.0.0.1",
  auth: {
    apiKey: process.env.NODEWATCH_API_KEY,
  },
}
```

- **`builtin`**: Serves the responsive NodeWatch UI at `basePath` and REST API at `${basePath}/api/*`.
- **`api`**: Disables the HTML UI (`404`) and serves authenticated JSON endpoints at `${basePath}/api/*` with CORS enabled for custom frontends.
- **`disabled`**: Disables both UI and API endpoints while keeping configured background telemetry collection active.

## REST API Reference

Authenticate API calls using `X-NodeWatch-Key: <apiKey>`, `Authorization: Bearer <apiKey>`, or HTTP Basic Auth when `dashboard.auth` is configured.

| Endpoint | Description | Query Parameters |
| :--- | :--- | :--- |
| `GET /api/health` | Live process health, queue pressure, and latest snapshot | `projectId` |
| `GET /api/projects` | Registered projects & environments | — |
| `GET /api/overview` | Combined KPI summary, recent errors, DB stats, health | `projectId`, `from`, `to` |
| `GET /api/metrics` | RPM, error rate, avg/p95/p99 latency, status buckets, slow routes, time series | `projectId`, `from`, `to` |
| `GET /api/requests` | Paginated request logs | `projectId`, `statusCode`, `minStatus`, `slowOnly`, `method`, `path`, `limit`, `offset` |
| `GET /api/logs` | Paginated structured logs | `projectId`, `level`, `search`, `traceId`, `limit`, `offset` |
| `GET /api/errors` | Paginated grouped errors & stack traces | `projectId`, `status`, `search`, `limit`, `offset` |
| `GET /api/databases` | Monitored DB health, pool metrics, slow queries | `projectId`, `connectionName`, `limit` |
| `GET /api/stream` | Real-time Server-Sent Events (`text/event-stream`) emitting `connected` & `update` events | `apiKey` (optional query param for browser `EventSource`) |
| `GET /api/config` | Credential-sanitized active configuration | — |

## Security & Redaction

- Sensitive headers (`authorization`, `cookie`, `set-cookie`, `x-api-key`, `x-nodewatch-key`), query parameters (`token`, `api_key`, `password`, `secret`), object keys, and database URI passwords are automatically scrubbed before entering the telemetry queue.
- Client IPs are hashed (`SHA-256` prefix) when `security.captureIpHash` is enabled.
- Always configure `dashboard.auth.apiKey` (or bind `dashboard.host: "127.0.0.1"` behind an authenticated reverse proxy) in production.

## Performance Tuning

```typescript
performance: {
  maxQueueSize: 5000,     // Bounded in-memory ring buffer; drops oldest when full
  flushIntervalMs: 1000,  // Batch flush interval to SQLite WAL
  batchSize: 100,         // Records written per transaction
  sampleRate: 1.0,        // 0.0 - 1.0 (5xx & slow requests are always recorded)
  slowRequestMs: 500,     // Threshold for slow API flagging
}
```

## Ubuntu Agent Note (V2 Roadmap)

V1 focuses on lightweight application, error, log, and database monitoring inside any Node.js process on Linux/Ubuntu or other platforms. The standalone Ubuntu system monitoring agent (CPU/RAM/disk/network across hosts + Telegram/email alerts) is scheduled for **V2**.

## Troubleshooting

- **`autoMigrate is disabled and nw_migrations table does not exist`**: Run the predefined SQL schema before starting with `autoMigrate: false`.
- **`Optional database driver "pg" is not installed`**: Install `pg`, `mysql2`, or `mongodb` in your application project.
- **`Failed to load TypeScript configuration`**: Use Node.js `>= 22.18` or install `jiti` as a devDependency (`npm i -D jiti`).

## npm Publishing & Upgrades

- NodeWatch follows Semantic Versioning (`MAJOR.MINOR.PATCH`).
- Internal SQLite schema upgrades run automatically via `nw_migrations` when upgrading minor/patch versions.
- CI/CD workflows in `.github/workflows/` verify `npm run typecheck` and `npm test` before publishing releases from `main`.

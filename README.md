# NodeWatch

**A lightweight, framework-independent monitoring platform for Node.js.**

NodeWatch is a single-install npm package (`npm install @harshraithatha/nodewatch`) for monitoring application performance, structured logs, grouped errors, database health, and process health—with **zero mandatory Docker, Redis, Prometheus, or Grafana** and **zero mandatory runtime npm dependencies**.

## Features (V1 – V4)

- **Framework-Independent**: First-class adapters for **Express**, **Fastify**, **Hono**, **Koa**, **NestJS** (`nestjsMiddleware`, `nestjsInterceptor`), and **Generic `node:http`**, plus manual instrumentation.
- **JS & TS Configuration**: Auto-discovers `nodewatch.config.js` or `nodewatch.config.ts` with `defineConfig()`, environment overrides, and `${ENV_VAR}` secret resolution.
- **Dual-Mode Storage (SQLite + External DBs)**: Zero-config **SQLite** storage (`.nodewatch/nodewatch.db`, WAL mode) by default, plus optional live **PostgreSQL**, **MySQL**, and **MongoDB** monitoring storage adapters (`nw_*` tables/collections) with versioned migrations and retention cleanup.
- **Read-Only Database Monitoring**: Optional multi-connection monitoring for **PostgreSQL**, **MySQL**, and **MongoDB** without touching business data.
- **Ubuntu/Linux System Monitoring & Agent (`nodewatch-agent`)**: CPU, RAM, disk space, disk I/O, network RX/TX, and process monitoring via Linux `/proc` + standalone shipping agent CLI.
- **Background Jobs & Threshold Alerts**: Track pending/completed/failed jobs & retries, and send cooldown-protected Telegram, SMTP Email, and Webhook alerts.
- **Analytics, Funnels, Custom Metrics & Security**: Track visitors, sessions, custom events, conversion funnels, counters/gauges/histograms, security/audit events, searchable logs, error resolution workflows, and multiple remote projects.
- **Plugin Architecture**: Extend telemetry pipelines via `NodeWatch.use(plugin)`.
- **Three Dashboard Modes**: `builtin` (responsive web UI + REST API), `api` (headless REST API for custom frontends), or `disabled`.
- **Fail-Safe & Bounded Memory**: Bounded ring-buffer queue, batched async writes, configurable sampling, and automatic credential redaction.

## Installation

```bash
npm install @harshraithatha/nodewatch
```

**Requirements**: Node.js `>= 20.11.0` (Node.js `>= 22.5.0` / `24 LTS` recommended for zero-dependency `node:sqlite` and native TypeScript config loading).

## Quick Start

### Express (CommonJS)

```javascript
const express = require("express");
const NodeWatch = require("@harshraithatha/nodewatch");

NodeWatch.init();

const app = express();
app.use(NodeWatch.express());

app.get("/api/orders", (req, res) => {
  NodeWatch.info("Orders fetched");
  res.json({ ok: true });
});

app.use(NodeWatch.expressErrorHandler());
app.listen(3000);
```

Visit `http://localhost:3000/_nodewatch` to open the built-in dashboard.

### Fastify (ESM / TypeScript)

```typescript
import Fastify from "fastify";
import NodeWatch from "@harshraithatha/nodewatch";

const app = Fastify();
await NodeWatch.init();
await app.register(NodeWatch.fastify);

app.get("/health", async () => ({ ok: true }));
await app.listen({ port: 3000 });
```

### Hono

```typescript
import { Hono } from "hono";
import NodeWatch from "@harshraithatha/nodewatch";

await NodeWatch.init();

const app = new Hono();
app.use("*", NodeWatch.hono());
```

## Configuration (`nodewatch.config.ts` / `nodewatch.config.js`)

```typescript
import { defineConfig } from "@harshraithatha/nodewatch";

export default defineConfig({
  app: {
    name: "my-ecommerce",
    environment: "production",
  },
  dashboard: {
    enabled: true,
    mode: "builtin", // "builtin" | "api" | "disabled"
    basePath: "/_nodewatch",
    auth: {
      apiKey: process.env.NODEWATCH_API_KEY,
    },
  },
  database: {
    primary: {
      type: "postgres",
      connectionString: process.env.DATABASE_URL,
    },
  },
  monitoring: {
    logs: true,
    errors: true,
    apiMetrics: true,
    database: true,
  },
  storage: {
    type: "sqlite",
    retention: "7d",
  },
});
```

## Documentation

1. [Getting Started & Configuration](docs/01-getting-started.md) (Installation, JS & TS config, env & secrets)
2. [Framework Integrations](docs/02-framework-integrations.md) (Express, Fastify, Hono, NestJS, Koa, Generic Node.js, Manual APIs)
3. [Database Monitoring Setup & Permissions](docs/03-database-monitoring.md) (PostgreSQL, MySQL, MongoDB)
4. [Internal Storage Modes & Schemas](docs/04-storage-and-schemas.md) (SQLite Mode 1, PostgreSQL/MySQL/MongoDB Mode 2 schemas, migrations, backup & retention)
5. [Dashboard, REST API & Operations](docs/05-dashboard-api-and-operations.md) (Dashboard modes, API reference, custom frontends, security, performance, troubleshooting, npm publishing)
6. [Ubuntu Agent, Background Jobs & Alerts](docs/06-ubuntu-agent-jobs-alerts.md) (Linux `/proc` monitoring, `nodewatch-agent` systemd setup, `trackJob`, Telegram & SMTP Email alerts)
7. [Analytics, Multi-Project & External Storage](docs/07-analytics-multi-project-external-storage.md) (Visitors, custom events, funnels, Mode 2 Postgres/MySQL/MongoDB storage)
8. [Plugins, Custom Metrics, Security & NestJS](docs/08-plugins-custom-metrics-security-nestjs.md) (`NodeWatch.use`, counters/gauges/histograms, security/audit events, NestJS, webhooks)
9. [Release Verification Log](docs/VERIFICATION.md) (Automated per-version test & benchmark records)

## Benchmark

Run the included overhead benchmark (`benchmarks/overhead.mjs`):

```bash
npm run benchmark
```

Measured on Node.js `v24.22.1` (2,000 requests @ concurrency 20 against Express):
- **Baseline Express**: `3265.2 RPS`, `avg 6.104 ms`, `p95 11.633 ms`, `p99 19.777 ms`
- **With NodeWatch (SQLite WAL batched)**: `3290.4 RPS`, `avg 6.058 ms`, `p95 10.617 ms`, `p99 14.109 ms`

## License

Apache-2.0 — see [LICENSE](LICENSE).

---
*powered by node watch -Raithatha Harsh*

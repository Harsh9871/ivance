# 1. Getting Started & Configuration

## Installation

```bash
npm install @harshraithatha/nodewatch
```

NodeWatch requires **Node.js `>= 20.11.0`** (`>= 22.5.0` or `24 LTS` recommended).
On Node.js `>= 22.5`, NodeWatch uses built-in `node:sqlite` and native TypeScript type-stripping with **zero** native or third-party dependencies.

Optional packages (install only what you use):
- SQLite fallback on Node 20: `npm install better-sqlite3`
- TypeScript config fallback on Node 20 or advanced TS syntax: `npm install -D jiti`
- Database monitoring drivers: `pg`, `mysql2`, `mongodb`

## Configuration Discovery Order

When `NodeWatch.init()` is called without an explicit `configPath`, it checks `process.cwd()` (or `options.cwd`) in this order:
1. `NODEWATCH_CONFIG` environment variable (or `options.configPath`)
2. `nodewatch.config.ts` / `nodewatch.config.mts` / `nodewatch.config.cts`
3. `nodewatch.config.js` / `nodewatch.config.mjs` / `nodewatch.config.cjs`

## JavaScript Configuration (`nodewatch.config.js`)

```javascript
module.exports = {
  app: {
    name: "my-ecommerce",
    environment: process.env.NODE_ENV || "production",
  },
  dashboard: {
    enabled: true,
    mode: "builtin",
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
};
```

## TypeScript Configuration (`nodewatch.config.ts`)

```typescript
import { defineConfig } from "@harshraithatha/nodewatch";

export default defineConfig({
  app: {
    name: "my-ecommerce",
    environment: "production",
  },
  dashboard: {
    enabled: true,
    mode: "builtin",
    auth: {
      apiKey: "${NODEWATCH_API_KEY}",
    },
  },
  storage: {
    type: "sqlite",
    path: ".nodewatch/nodewatch.db",
    retention: "14d",
  },
  env: {
    development: {
      performance: { sampleRate: 1.0 },
    },
    production: {
      performance: { sampleRate: 0.5, slowRequestMs: 400 },
    },
  },
});
```

## Secret Management & Environment Overrides

- Reference environment variables via `process.env.VAR`, `"${VAR}"`, `"${VAR:-fallback}"`, or `"env:VAR"`.
- NodeWatch validates all fields on startup and throws `NodeWatchConfigError` with the exact config path if a value is invalid or a referenced secret is missing.
- Credentials (`connectionString` passwords, `password`, `apiKey`, `token`, `secret`) are automatically redacted in logs and `/api/config` responses.

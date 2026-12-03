# Changelog

All notable changes to **NodeWatch** are documented in this file.

The format follows [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-03

### Added (V1 — npm MVP)
- **Core SDK & Pipeline**: Asynchronous `NodeWatchEngine` with bounded ring-buffer queue, batched writes, configurable sampling, `AsyncLocalStorage` trace correlation, error fingerprinting/grouping, and aggressive credential redaction.
- **Configuration Loader**: Auto-discovery and validation for `nodewatch.config.js`, `nodewatch.config.ts`, `.mjs`, `.cjs`, `.mts`, and `.cts` with `defineConfig()`, `${ENV_VAR}` interpolation, `env:` references, and environment-specific overrides.
- **Framework Adapters**: Zero-lock-in integrations for **Express**, **Fastify**, **Hono**, **Koa**, **Generic `node:http`**, and **NestJS** (via Express/Fastify adapters), plus manual instrumentation APIs (`log`, `captureError`, `trackQuery`, `trackRequest`).
- **Database Monitoring (Read-Only)**: Optional multi-connection monitoring adapters for **PostgreSQL** (`pg`), **MySQL** (`mysql2`), and **MongoDB** (`mongodb`) covering availability, pool utilization, DB size, locks, and slow-query capture.
- **Storage Engine (Mode 1 + Mode 2 Schemas)**: Default zero-config **SQLite** storage (`.nodewatch/nodewatch.db`, WAL mode) with versioned migrations and configurable retention cleanup, plus predefined Mode 2 schemas for PostgreSQL, MySQL, and MongoDB.
- **Built-in Dashboard & REST API**: `builtin`, `api`, and `disabled` modes with API Key / Bearer / Basic auth, responsive built-in UI, and `/api/*` endpoints for health, metrics, requests, logs, errors, databases, projects, and sanitized config.
- **Packaging & Verification**: Dual ESM/CJS + `.d.ts` build, zero mandatory runtime dependencies, overhead benchmark (`benchmarks/overhead.mjs`), and GitHub Actions CI/CD.

# AGENTS.md — Repository Instructions for Nodivance & Pyivance

## Dual-Runtime Vision (`nodivance` + `pyivance` + `devivance`)
This monorepo houses **`nodivance`** in [`node/`](node/) (`npm install nodivance`), its sibling Python ecosystem runtime **`pyivance`** in [`python/`](python/) (`pip install pyivance`), and the standalone Chrome MV3 DevTools extension **`devivance`** in [`devivance/`](devivance/) connecting Chrome Inspect Element & Network directly to both runtimes.

### Chrome Extension (`devivance` in `devivance/`) Rules
- **Standalone MV3 Extension**: Keep `devivance/` zero-bundler static HTML/CSS/JS (Manifest V3) connecting seamlessly to both `nodivance` (`/_nodewatch`) and `pyivance` (`/_pyivance`) via `/api/devtools/handshake` and `/api/traces/:traceId`.
- **Optional `.env` Secret & Auto-Config**: Both `nodivance` and `pyivance` support optional `IVANCE_SECRET` loaded automatically from `.env` (plus opt-in `autoGenerateSecret` / `init-secret` CLI helpers) and accepted via `X-Ivance-Secret`.
- **Version Parity**: Keep `nodivance`, `pyivance`, and `devivance` synchronized on the same semantic version across coordinated releases.

### Python Package (`pyivance` in `python/`) Rules
- **Package Name**: `pyivance` (`pip install pyivance`).
- **Version Parity**: Keep `pyivance` in [`python/pyproject.toml`](python/pyproject.toml) matched to the same semantic version as `nodivance` in [`node/package.json`](node/package.json) (e.g., `4.4.0` ↔ `4.4.0`) across coordinated releases.
- **Framework Scope & Shared Host Port**:
  - Focus first-class middleware/integration support on **FastAPI**, **Flask**, and **Django**, sharing the host application port with dashboard route `base_path` configured in **`config.pyivance.py`** (or `pyivance.config.py`).
- **Render Lightweight HTML Template (No Separate SPA Build)**:
  - Do **not** introduce React/Vite/Next/Node frontend build steps for Python.
  - Render the self-contained HTML/CSS/JS telemetry dashboard template using a lightweight Python template engine (`jinja2` with stdlib fallback), matching the `nodivance` UI design ([`node/src/dashboard/ui.ts`](node/src/dashboard/ui.ts)): Glassmorphism + Bento Grid layout, sticky top navbar + centered tab strip, sticky bottom watermark footer (`powered by pyivance - Raithatha Harsh`), and interactive SVG charts.
- **Lightweight Runtime with Built-In SSE**:
  - Keep `pyivance` ultra-lightweight (`sqlite3`, `asyncio`, `threading`, `contextvars`, `http.server` + thin ASGI/WSGI adapters for FastAPI, Flask, and Django).
  - Support real-time **Server-Sent Events (`text/event-stream`)** out of the box (`event: connected`, `event: heartbeat`, `event: update`) so the HTML UI streams live updates automatically without polling/reloading.
- **Shared API & Telemetry Contract**:
  - Mirror the dashboard JSON endpoints (`/api/overview`, `/api/requests`, `/api/logs`, `/api/errors`, `/api/databases`, `/api/server`, `/api/jobs`, `/api/analytics`, `/api/custom-metrics`, `/api/security`, `/api/alerts`, `/api/health`, `/api/config`, `/api/stream`) so the single-file HTML shell works identically across Node and Python.

---

## Node.js Package (`nodivance` in `node/`) Engineering Rules
- **Zero Runtime Dependencies**: Keep `dependencies` empty in [`node/package.json`](node/package.json); integrations (`express`, `fastify`, `hono`, `pg`, `mysql2`, `mongodb`, `better-sqlite3`, `jiti`) remain optional `peerDependencies`.
- **Safe Local Playground**: Local dev files under `node/.playground/` are excluded via `.git/info/exclude` — never commit `node/.playground/` or mutate the local `bjv` PostgreSQL database during demos (read-only `SELECT` queries only).
- **Testing & Verification**: Run `cd node && npm run test:report` (`tsc --noEmit`, `tsup`, and `node --test` suites updating [`node/docs/VERIFICATION.md`](node/docs/VERIFICATION.md)) before merging any code change.
- **Git & Release Flow**:
  - Branch features from `dev` (`feat/<topic>`), merge `--no-ff` into `dev`, merge `--no-ff` into `main`, tag annotated releases (`vX.Y.Z`), and push to `origin`.
  - Never run `npm publish` with `sudo` (user publishes manually from normal user shell inside `node/`).

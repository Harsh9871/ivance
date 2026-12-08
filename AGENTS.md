# AGENTS.md — Repository Instructions for Nodivance & Pyivance

## Dual-Runtime Vision (`nodivance` + `pyivance`)
This repository houses **`nodivance`** (Node.js / TypeScript: `npm install nodivance`) and its sibling Python ecosystem runtime **`pyivance`** (`pip install pyivance`), developed alongside Node.js with shared telemetry semantics and dashboard parity.

### Python Package (`pyivance`) Rules
- **Package Name**: `pyivance` (`pip install pyivance`).
- **Version Parity**: Keep `pyivance` matched to the same semantic version as `nodivance` in `package.json` (e.g., `4.4.0` ↔ `4.4.0`) across coordinated releases.
- **Serve Self-Contained HTML Only (No Separate SPA Build)**:
  - Do **not** introduce React/Vite/Next/Node frontend build steps for Python.
  - Serve the single-file self-contained HTML/CSS/JS telemetry dashboard directly from Python, matching the `nodivance` UI design ([`src/dashboard/ui.ts`](src/dashboard/ui.ts)): Glassmorphism + Bento Grid layout, sticky top navbar + centered tab strip, sticky bottom watermark footer (`powered by ... -Raithatha Harsh`), and interactive SVG charts.
- **Lightweight Runtime with Built-In SSE**:
  - Keep `pyivance` ultra-lightweight with zero heavy required third-party dependencies (prefer Python stdlib `sqlite3`, `asyncio`, `threading`, `http.server` / ASGI & WSGI adapters for FastAPI, Starlette, Flask, Django).
  - Support real-time **Server-Sent Events (`text/event-stream`)** out of the box (`event: connected`, `event: heartbeat`, `event: update`) so the HTML UI streams live updates automatically without polling/reloading.
- **Shared API & Telemetry Contract**:
  - Mirror the dashboard JSON endpoints (`/api/overview`, `/api/requests`, `/api/logs`, `/api/errors`, `/api/databases`, `/api/server`, `/api/jobs`, `/api/analytics`, `/api/custom-metrics`, `/api/security`, `/api/alerts`, `/api/health`, `/api/config`, `/api/stream`) so the single-file HTML shell works identically across Node and Python.

---

## Node.js Package (`nodivance`) Engineering Rules
- **Zero Runtime Dependencies**: Keep `dependencies` empty in [`package.json`](package.json); integrations (`express`, `fastify`, `hono`, `pg`, `mysql2`, `mongodb`, `better-sqlite3`, `jiti`) remain optional `peerDependencies`.
- **Safe Local Playground**: Local dev files under `.playground/` are excluded via `.git/info/exclude` — never commit `.playground/` or mutate the local `bjv` PostgreSQL database during demos (read-only `SELECT` queries only).
- **Testing & Verification**: Run `npm run test:report` (`tsc --noEmit`, `tsup`, and `node --test` suites updating [`docs/VERIFICATION.md`](docs/VERIFICATION.md)) before merging any code change.
- **Git & Release Flow**:
  - Branch features from `dev` (`feat/<topic>`), merge `--no-ff` into `dev`, merge `--no-ff` into `main`, tag annotated releases (`vX.Y.Z`), and push to `origin`.
  - Never run `npm publish` with `sudo` (user publishes manually from normal user shell).

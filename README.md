# Ivance — Nodivance, Pyivance & Devivance

Lightweight, self-contained application monitoring & observability platform with shared telemetry contracts, real-time SSE streaming, Glassmorphism + Bento Grid built-in dashboards, and direct Chrome DevTools Inspect Element tracing.

## Packages

| Component | Package / Target | Install / Load | Directory | Version |
| :--- | :--- | :--- | :--- | :---: |
| **Node.js / TypeScript** | [`nodivance`](node/README.md) | `npm install nodivance` | [`node/`](node/) | `5.0.1` |
| **Python 3.10+** | [`pyivance`](python/README.md) | `pip install pyivance` | [`python/`](python/) | `5.0.1` |
| **Chrome Extension (MV3)** | [`devivance`](devivance/README.md) | [GitHub Releases `.zip`](https://github.com/Harsh9871/ivance/releases/latest) / Load Unpacked | [`devivance/`](devivance/) | `5.0.1` |

## Architecture Highlights
- **Shared Port & Configurable Route**: Mounts inline on your existing app port (Express/Fastify/Hono/Koa/NestJS in Node; **FastAPI, Flask, Django** in Python via `config.pyivance.py`).
- **Real-Time SSE Streaming**: Live `text/event-stream` (`connected`, `heartbeat`, `update`) updates all 12 telemetry tabs without page reloads.
- **Zero Heavy Runtime Bloat**: Mode 1 embedded SQLite by default; optional PostgreSQL/MySQL/MongoDB adapters.

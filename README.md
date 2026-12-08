# Ivance — Nodivance & Pyivance

Lightweight, self-contained application monitoring & observability platform with shared telemetry contracts, real-time SSE streaming, and a Glassmorphism + Bento Grid built-in dashboard.

## Packages

| Runtime | Package | Install | Directory | Version |
| :--- | :--- | :--- | :--- | :---: |
| **Node.js / TypeScript** | [`nodivance`](node/README.md) | `npm install nodivance` | [`node/`](node/) | `4.5.0` |
| **Python 3.10+** | [`pyivance`](python/README.md) | `pip install pyivance` | [`python/`](python/) | `4.5.0` |

## Architecture Highlights
- **Shared Port & Configurable Route**: Mounts inline on your existing app port (Express/Fastify/Hono/Koa/NestJS in Node; **FastAPI, Flask, Django** in Python via `config.pyivance.py`).
- **Real-Time SSE Streaming**: Live `text/event-stream` (`connected`, `heartbeat`, `update`) updates all 12 telemetry tabs without page reloads.
- **Zero Heavy Runtime Bloat**: Mode 1 embedded SQLite by default; optional PostgreSQL/MySQL/MongoDB adapters.

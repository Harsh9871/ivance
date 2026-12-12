# Changelog

## [5.0.1] - 2026-12-12
- Synchronized version parity (`v5.0.1`) with `nodivance` and `pyivance` slow-query route/trace attribution updates.

## [5.0.0] - 2026-12-11
- Initial standalone MV3 release of **Devivance** connecting Chrome DevTools Inspect Element (`$0` sidebar + Devivance panel) and Network traces (`X-Ivance-Trace-Id`) to both `nodivance` (Node.js) and `pyivance` (Python).
- Supports auto-discovery on localhost (`/api/devtools/handshake`), SSE live updates (`/api/stream`), single-request trace correlation (`/api/traces/:traceId`), and optional `.env` `IVANCE_SECRET` authentication (`X-Ivance-Secret`).

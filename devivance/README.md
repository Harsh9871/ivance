# Devivance (`v5.0.0`)

Standalone **Chrome Manifest V3 DevTools Extension** connecting Chrome **Inspect Element** and **Network** directly to **`nodivance`** (Node.js) and **`pyivance`** (Python) backends.

## Features
- **Works With Both Node & Python**: Auto-discovers `/_nodewatch` and `/_pyivance` via `/api/devtools/handshake`.
- **Inspect Element Sidebar (`Devivance Trace`)**: Select any DOM node (`$0`) in Chrome DevTools → **Elements** to correlate `<form action>`, `<a href>`, and page API calls with backend traces.
- **Full DevTools Tab (`Devivance`)**: Live SSE stream, Requests, Logs, Errors, Databases, and single-click Trace Inspector (`X-Ivance-Trace-Id` → SQL queries + logs + stack traces).
- **Optional `.env` Secret**:
  - Open by default for local dev (`localhost` / `127.0.0.1`).
  - Set `IVANCE_SECRET=...` in your app's `.env` (or auto-generate via `npx nodivance-agent init-secret` / `pyivance init-secret` or `dashboard.devtools.autoGenerateSecret`) and paste it once in Devivance (`X-Ivance-Secret`).

## Load Locally in Chrome
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select this [`devivance/`](./) folder.
3. Open your app + press `F12` → look for **Devivance** tab and **Elements → Devivance Trace**.

## Build Chrome Web Store ZIP
```bash
npm run test
npm run pack
```
Outputs `devivance/dist/devivance-v5.0.0.zip`.

---
*powered by devivance - Raithatha Harsh*

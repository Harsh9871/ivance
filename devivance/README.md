# Devivance (`v5.0.1`)

Standalone **Chrome Manifest V3 DevTools Extension** connecting Chrome **Inspect Element** and **Network** directly to **`nodivance`** (Node.js) and **`pyivance`** (Python) backends.

## Features
- **Works With Both Node & Python**: Auto-discovers `/_nodewatch` and `/_pyivance` via `/api/devtools/handshake`.
- **Inspect Element Sidebar (`Devivance Trace`)**: Select any DOM node (`$0`) in Chrome DevTools → **Elements** to correlate `<form action>`, `<a href>`, and page API calls with backend traces.
- **Full DevTools Tab (`Devivance`)**: Live SSE stream, Requests, Logs, Errors, Databases, and single-click Trace Inspector (`X-Ivance-Trace-Id` → SQL queries + logs + stack traces).
- **Optional `.env` Secret**:
  - Open by default for local dev (`localhost` / `127.0.0.1`).
  - Set `IVANCE_SECRET=...` in your app's `.env` (or auto-generate via `npx nodivance-agent init-secret` / `pyivance init-secret` or `dashboard.devtools.autoGenerateSecret`) and paste it once in Devivance (`X-Ivance-Secret`).

## Install From GitHub Releases (Free / Recommended)
1. Download `devivance-v5.0.1.zip` from [**GitHub Releases**](https://github.com/Harsh9871/ivance/releases/latest) and unzip it.
2. Open `chrome://extensions` in Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select the unzipped folder (or [`devivance/`](./) if running from source).
4. Open your app + press `F12` → look for the **Devivance** tab and **Elements → Devivance Trace**.

## Build Release ZIP Locally
```bash
npm run test
npm run pack
```
Outputs `devivance/dist/devivance-v5.0.1.zip`.

---
*powered by devivance - Raithatha Harsh*

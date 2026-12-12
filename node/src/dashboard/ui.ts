export function renderDashboardHtml(basePath: string, appName: string): string {
  const escapedName = appName.replace(/[<>&"']/g, (c) => {
    const map: Record<string, string> = { "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" };
    return map[c] ?? c;
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Nodivance · ${escapedName}</title>
  <style>
    :root {
      --bg: #05070d;
      --chrome: rgba(10, 14, 24, 0.72);
      --tab-strip: rgba(14, 19, 32, 0.62);
      --surface: rgba(17, 23, 38, 0.56);
      --surface-2: rgba(24, 32, 52, 0.64);
      --surface-hover: rgba(34, 45, 72, 0.74);
      --border: rgba(148, 163, 184, 0.14);
      --border-strong: rgba(148, 163, 184, 0.26);
      --glass-highlight: rgba(255, 255, 255, 0.10);
      --text: #eef2ff;
      --muted: #94a3b8;
      --dim: #64748b;
      --accent: #38bdf8;
      --accent-soft: rgba(56, 189, 248, 0.14);
      --ok: #22c55e;
      --ok-soft: rgba(34, 197, 94, 0.14);
      --warn: #f59e0b;
      --warn-soft: rgba(245, 158, 11, 0.14);
      --err: #ef4444;
      --err-soft: rgba(239, 68, 68, 0.14);
      --mono: "JetBrains Mono", "Fira Code", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      --sans: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }

    * { box-sizing: border-box; }

    html, body {
      margin: 0;
      padding: 0;
      height: 100dvh;
      overflow: hidden;
      background-color: var(--bg);
      background-image:
        radial-gradient(circle at 12% 16%, rgba(56, 189, 248, 0.14), transparent 38%),
        radial-gradient(circle at 86% 82%, rgba(99, 102, 241, 0.14), transparent 40%),
        radial-gradient(rgba(148, 163, 184, 0.08) 1px, transparent 1px);
      background-size: 100% 100%, 100% 100%, 26px 26px;
      color: var(--text);
      font-family: var(--sans);
      -webkit-font-smoothing: antialiased;
    }

    body {
      display: flex;
      flex-direction: column;
      position: relative;
    }

    @keyframes ssePulse {
      0%, 100% { box-shadow: 0 0 0 2px rgba(34, 197, 94, 0.20); }
      50% { box-shadow: 0 0 0 6px rgba(56, 189, 248, 0.28); }
    }

    @keyframes tabEnter {
      from { opacity: 0; transform: translateY(7px) scale(0.995); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }

    #content.tab-enter {
      animation: tabEnter 0.24s cubic-bezier(0.22, 1, 0.36, 1);
    }

    /* Sticky Top Chrome: Frosted Glass Navbar + Centered Tab Strip */
    .top-chrome {
      position: sticky;
      top: 0;
      z-index: 50;
      flex-shrink: 0;
      background: var(--chrome);
      backdrop-filter: blur(20px) saturate(150%);
      -webkit-backdrop-filter: blur(20px) saturate(150%);
      border-top: 1px solid rgba(56, 189, 248, 0.28);
      border-bottom: 1px solid var(--border);
      box-shadow: 0 8px 30px rgba(0, 0, 0, 0.32);
    }

    header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 22px;
      border-bottom: 1px solid var(--border);
      background: transparent;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 14px;
      font-weight: 600;
      letter-spacing: -0.01em;
    }

    .brand-mark {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      border-radius: 6px;
      background: var(--surface-2);
      border: 1px solid var(--border-strong);
      color: var(--accent);
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.02em;
    }

    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--ok);
      box-shadow: 0 0 0 2px rgba(34, 197, 94, 0.16);
      animation: ssePulse 2.6s ease-in-out infinite;
      transition: background-color 0.2s ease, box-shadow 0.2s ease;
    }

    .dot.warn { background: var(--warn); box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.18); animation: none; }
    .dot.err { background: var(--err); box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.18); animation: none; }
    .dot.pulse { box-shadow: 0 0 0 6px rgba(56, 189, 248, 0.35); }

    .sse-pill {
      font-family: var(--mono);
      font-size: 11px;
      font-variant-numeric: tabular-nums;
      color: #7dd3fc;
      background: rgba(56, 189, 248, 0.08);
      border: 1px solid rgba(56, 189, 248, 0.28);
      padding: 3px 9px;
      border-radius: 5px;
      transition: border-color 0.2s ease, background-color 0.2s ease, color 0.2s ease;
    }

    .sse-pill.paused {
      color: var(--muted);
      background: var(--surface-2);
      border-color: var(--border);
    }

    .sse-pill.flash {
      border-color: var(--accent);
      background: rgba(56, 189, 248, 0.22);
      color: #e0f2fe;
    }

    .env-pill {
      font-family: var(--mono);
      font-size: 11px;
      color: var(--muted);
      background: var(--surface-2);
      border: 1px solid var(--border);
      padding: 2px 8px;
      border-radius: 4px;
    }

    .sync-pill {
      font-family: var(--mono);
      font-size: 11px;
      color: var(--dim);
      padding: 0 4px;
      font-variant-numeric: tabular-nums;
    }

    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    select, input, button {
      font-family: var(--sans);
      font-size: 12px;
      color: var(--text);
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 5px;
      padding: 5px 10px;
      height: 30px;
      outline: none;
      transition: border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease, opacity 0.14s ease;
    }

    select:hover, input:hover, button:hover:not(:disabled) {
      border-color: var(--border-strong);
      background: var(--surface-hover);
    }

    select:focus, input:focus {
      border-color: var(--accent);
    }

    button {
      cursor: pointer;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      white-space: nowrap;
    }

    button:disabled {
      opacity: 0.42;
      cursor: default;
    }

    button.live-on {
      border-color: rgba(34, 197, 94, 0.45);
      background: rgba(34, 197, 94, 0.08);
      color: #86efac;
    }

    button.btn-subtle {
      height: 26px;
      padding: 0 9px;
      font-size: 11px;
    }

    button.btn-link {
      height: 24px;
      padding: 0 8px;
      font-size: 11px;
      font-family: var(--mono);
      color: var(--accent);
      background: var(--accent-soft);
      border-color: rgba(56, 189, 248, 0.25);
    }

    /* Sticky Centered Tab Strip Below Navbar (IDE / Console Tab Style) */
    nav#tabs {
      display: flex;
      justify-content: center;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px;
      padding: 6px 16px 6px;
      background: var(--tab-strip);
    }

    nav#tabs button {
      height: 30px;
      padding: 0 12px;
      font-size: 12px;
      font-weight: 500;
      color: var(--muted);
      background: transparent;
      border: 1px solid transparent;
      border-radius: 8px;
      transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.18s ease, border-color 0.18s ease, color 0.18s ease, box-shadow 0.2s ease;
    }

    nav#tabs button:hover {
      color: var(--text);
      background: rgba(255, 255, 255, 0.06);
      transform: translateY(-1px);
    }

    nav#tabs button.active {
      color: #f0f9ff;
      background: rgba(56, 189, 248, 0.14);
      border-color: rgba(56, 189, 248, 0.36);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 4px 14px rgba(56, 189, 248, 0.12);
      font-weight: 600;
    }

    .tab-count {
      font-family: var(--mono);
      font-size: 10px;
      font-weight: 700;
      padding: 1px 5px;
      border-radius: 999px;
      background: var(--err-soft);
      color: #fca5a5;
      border: 1px solid rgba(239, 68, 68, 0.28);
      display: none;
    }

    .tab-count.visible { display: inline-block; }

    /* Scrollable Telemetry Workspace */
    main {
      flex: 1 1 auto;
      overflow-y: auto;
      overflow-x: hidden;
      overscroll-behavior: contain;
      padding: 18px 22px 26px;
    }

    main::-webkit-scrollbar { width: 8px; height: 8px; }
    main::-webkit-scrollbar-track { background: var(--bg); }
    main::-webkit-scrollbar-thumb { background: var(--border-strong); border-radius: 4px; }

    .workspace {
      max-width: 1400px;
      width: 100%;
      margin: 0 auto;
    }

    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 14px;
      margin-bottom: 14px;
    }

    /* Bento Grid System */
    .bento-grid {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: 14px;
      margin-bottom: 14px;
    }

    .span-3 { grid-column: span 3; }
    .span-4 { grid-column: span 4; }
    .span-5 { grid-column: span 5; }
    .span-6 { grid-column: span 6; }
    .span-7 { grid-column: span 7; }
    .span-8 { grid-column: span 8; }
    .span-12 { grid-column: span 12; }

    @media (max-width: 1120px) {
      .span-3 { grid-column: span 6; }
      .span-4, .span-5, .span-7, .span-8 { grid-column: span 12; }
    }

    @media (max-width: 640px) {
      .span-3, .span-6 { grid-column: span 12; }
    }

    .bento-grid .panel,
    .bento-grid .card {
      margin-bottom: 0;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .split-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(380px, 1fr));
      gap: 14px;
      margin-bottom: 14px;
    }

    .split-grid .panel { margin-bottom: 0; }

    .card {
      background: linear-gradient(155deg, rgba(24, 32, 52, 0.58) 0%, rgba(13, 18, 30, 0.72) 100%);
      backdrop-filter: blur(18px) saturate(145%);
      -webkit-backdrop-filter: blur(18px) saturate(145%);
      border: 1px solid var(--border);
      border-top-color: var(--glass-highlight);
      border-radius: 14px;
      padding: 16px 18px;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.30), inset 0 1px 0 rgba(255, 255, 255, 0.07);
      transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.22s ease, box-shadow 0.24s ease;
    }

    .card:hover {
      transform: translateY(-2px);
      border-color: var(--border-strong);
      box-shadow: 0 16px 36px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.11);
    }

    .card-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--muted);
      text-transform: uppercase;
      letter-spacing: 0.05em;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }

    .card-val {
      font-family: var(--mono);
      font-variant-numeric: tabular-nums;
      font-size: 23px;
      font-weight: 600;
      margin-top: 7px;
      color: var(--text);
    }

    .card-val.c-ok { color: #4ade80; }
    .card-val.c-warn { color: #fbbf24; }
    .card-val.c-err { color: #f87171; }

    .card-sub {
      font-family: var(--mono);
      font-variant-numeric: tabular-nums;
      font-size: 11px;
      color: var(--muted);
      margin-top: 5px;
    }

    .meter-track {
      width: 100%;
      height: 5px;
      border-radius: 999px;
      background: var(--surface-2);
      border: 1px solid var(--border);
      overflow: hidden;
      margin-top: 9px;
    }

    .meter-fill {
      height: 100%;
      border-radius: 999px;
      background: var(--accent);
      transition: width 0.25s ease;
    }

    .meter-fill.m-ok { background: var(--ok); }
    .meter-fill.m-warn { background: var(--warn); }
    .meter-fill.m-err { background: var(--err); }

    .status-strip {
      display: flex;
      height: 5px;
      border-radius: 999px;
      overflow: hidden;
      background: var(--surface-2);
      margin-top: 9px;
      gap: 1px;
    }

    .panel {
      background: linear-gradient(160deg, rgba(20, 27, 44, 0.56) 0%, rgba(12, 16, 28, 0.72) 100%);
      backdrop-filter: blur(18px) saturate(145%);
      -webkit-backdrop-filter: blur(18px) saturate(145%);
      border: 1px solid var(--border);
      border-top-color: var(--glass-highlight);
      border-radius: 14px;
      padding: 16px 18px;
      margin-bottom: 14px;
      overflow-x: auto;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.06);
      transition: border-color 0.22s ease, box-shadow 0.24s ease;
    }

    .panel:hover {
      border-color: var(--border-strong);
    }

    .mini-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      font-family: var(--mono);
      font-size: 11px;
      margin-top: 8px;
    }

    .mini-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 8px;
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid var(--border);
      font-family: var(--mono);
      font-size: 11px;
    }

    .panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      margin-bottom: 12px;
    }

    .panel h3 {
      margin: 0 0 12px;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.01em;
      color: var(--text);
    }

    .panel-head h3 { margin: 0; }

    .legend {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      font-family: var(--mono);
      font-size: 11px;
      color: var(--muted);
    }

    .legend-item {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .legend-swatch {
      width: 9px;
      height: 3px;
      border-radius: 2px;
      display: inline-block;
    }

    .chart-wrap {
      position: relative;
      width: 100%;
    }

    .chart-readout {
      font-family: var(--mono);
      font-size: 11px;
      color: var(--muted);
      min-height: 16px;
      font-variant-numeric: tabular-nums;
    }

    .chart-box {
      width: 100%;
      height: 195px;
      display: block;
      cursor: crosshair;
    }

    .chart-tick {
      fill: #6c7386;
      font-family: var(--mono);
      font-size: 10px;
      font-variant-numeric: tabular-nums;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
    }

    th, td {
      text-align: left;
      padding: 8px 10px;
      border-bottom: 1px solid var(--border);
      white-space: nowrap;
    }

    th {
      color: var(--muted);
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    tbody tr:hover {
      background: rgba(255, 255, 255, 0.022);
    }

    tbody tr:last-child td {
      border-bottom: none;
    }

    .mono { font-family: var(--mono); }

    .badge {
      font-family: var(--mono);
      padding: 2px 7px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 600;
      display: inline-block;
      border: 1px solid transparent;
    }

    .b-ok { background: var(--ok-soft); color: #4ade80; border-color: rgba(34,197,94,0.25); }
    .b-warn { background: var(--warn-soft); color: #fbbf24; border-color: rgba(245,158,11,0.25); }
    .b-err { background: var(--err-soft); color: #f87171; border-color: rgba(239,68,68,0.25); }
    .b-info { background: var(--accent-soft); color: #7dd3fc; border-color: rgba(56,189,248,0.25); }
    .b-dim { background: var(--surface-2); color: var(--muted); border-color: var(--border); }

    .toolbar {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      align-items: center;
      margin-bottom: 14px;
    }

    .err-card {
      border: 1px solid var(--border);
      background: var(--surface-2);
      border-radius: 6px;
      padding: 12px 14px;
      margin-bottom: 10px;
    }

    .err-card:last-child { margin-bottom: 0; }

    details.stack-box {
      margin-top: 8px;
    }

    details.stack-box summary {
      cursor: pointer;
      font-family: var(--mono);
      font-size: 11px;
      color: var(--muted);
      user-select: none;
      outline: none;
    }

    details.stack-box summary:hover { color: var(--text); }

    pre {
      background: #08090c;
      border: 1px solid var(--border);
      padding: 10px 12px;
      border-radius: 5px;
      overflow-x: auto;
      font-family: var(--mono);
      font-size: 11.5px;
      line-height: 1.5;
      color: #cbd5e1;
      white-space: pre-wrap;
      word-break: break-word;
      margin: 8px 0 0;
    }

    .auth-banner {
      background: rgba(245,158,11,0.08);
      border: 1px solid rgba(245,158,11,0.45);
      border-radius: 6px;
      padding: 10px 14px;
      margin-bottom: 14px;
      display: none;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      font-size: 12px;
    }

    .empty {
      color: var(--dim);
      font-size: 12px;
      padding: 8px 0;
    }
    .pager {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-top: 12px;
      padding-top: 10px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      font-size: 12px;
      color: var(--dim);
      flex-wrap: wrap;
    }
    .pager-controls {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .pager-controls select {
      width: auto;
      padding: 4px 8px;
      font-size: 11px;
    }

    /* Sticky Bottom Glass Watermark Frame - Never Leaves Viewport */
    footer {
      position: sticky;
      bottom: 0;
      z-index: 50;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      height: 32px;
      padding: 0 20px;
      background: var(--chrome);
      backdrop-filter: blur(18px) saturate(145%);
      -webkit-backdrop-filter: blur(18px) saturate(145%);
      border-top: 1px solid var(--border);
      color: var(--muted);
      font-family: var(--mono);
      font-size: 11px;
      letter-spacing: 0.02em;
    }
  </style>
</head>
<body>
  <div class="top-chrome">
    <header>
      <div class="brand">
        <span class="brand-mark">ND</span>
        <span class="dot" id="healthDot" title="Telemetry status"></span>
        <span>Nodivance</span>
        <span class="env-pill" id="envBadge">${escapedName}</span>
      </div>
      <div class="controls">
        <span class="sse-pill" id="sseBadge">SSE · CONNECTING</span>
        <span class="sync-pill" id="syncClock">Synced --:--:--</span>
        <select id="projectSelect" title="Project"></select>
        <select id="windowSelect" title="Time Range">
          <option value="900000">Last 15m</option>
          <option value="3600000" selected>Last 1h</option>
          <option value="86400000">Last 24h</option>
          <option value="604800000">Last 7d</option>
          <option value="2592000000">Last 30d</option>
          <option value="7776000000">Last 90d</option>
          <option value="31536000000">Last 1y</option>
          <option value="0">All Time</option>
        </select>
        <button id="liveBtn" class="live-on" title="Toggle live Server-Sent Events stream">● Live (SSE)</button>
        <button id="refreshBtn" title="Refresh (shortcut: R)">Refresh</button>
      </div>
    </header>

    <nav id="tabs">
      <button class="active" data-tab="overview">Overview</button>
      <button data-tab="requests">Requests</button>
      <button data-tab="logs">Logs</button>
      <button data-tab="errors">Errors <span class="tab-count" id="errTabCount">0</span></button>
      <button data-tab="databases">Databases</button>
      <button data-tab="server">Server</button>
      <button data-tab="jobs">Jobs</button>
      <button data-tab="analytics">Analytics</button>
      <button data-tab="custom">Custom Metrics</button>
      <button data-tab="security">Security</button>
      <button data-tab="alerts">Alerts <span class="tab-count" id="alertTabCount">0</span></button>
      <button data-tab="health">System Health</button>
    </nav>
  </div>

  <main>
    <div class="workspace">
      <div class="auth-banner" id="authBanner">
        <span>API Key required:</span>
        <input type="password" id="apiKeyInput" placeholder="Enter X-NodeWatch-Key" />
        <button id="saveKeyBtn">Unlock</button>
      </div>
      <div id="content"><div class="empty">Loading telemetry...</div></div>
    </div>
  </main>

  <footer>powered by nodivance -Raithatha Harsh</footer>

  <script>
    const BASE = ${JSON.stringify(basePath)};
    let activeTab = "overview";
    let apiKey = sessionStorage.getItem("nw_api_key") || "";
    let logSearch = "";
    let logLevel = "";
    let logTraceId = "";
    let reqMethod = "";
    let reqMinStatus = "";
    let reqPathSearch = "";
    let reqSlowOnly = false;
    let errStatusFilter = "";
    let errSearch = "";
    let jobStatusFilter = "";
    let customTypeFilter = "";
    let alertStatusFilter = "";
    let funnelStepsInput = localStorage.getItem("nw_funnel_steps") || "/landing,signup,purchase";
    let liveEnabled = true;
    let sseSource = null;
    let renderInFlight = false;
    let renderQueued = false;
    let lastProjectsSig = "";
    let lastSyncTs = 0;
    let sseEventCount = 0;
    let shouldAnimateTab = true;
    const pager = {
      requests: { page: 1, limit: 25 },
      logs: { page: 1, limit: 25 },
      errors: { page: 1, limit: 25 },
      dbq: { page: 1, limit: 25 }
    };
    const chartRegistry = {};

    function renderPager(scope, total) {
      const state = pager[scope];
      const totalCount = Number(total || 0);
      const totalPages = Math.max(1, Math.ceil(totalCount / state.limit));
      if (state.page > totalPages) state.page = totalPages;
      const start = totalCount === 0 ? 0 : ((state.page - 1) * state.limit + 1);
      const end = Math.min(totalCount, state.page * state.limit);
      const sizes = [25, 50, 100, 200].map(function (sz) {
        return '<option value="' + sz + '"' + (state.limit === sz ? ' selected' : '') + '>' + sz + ' / page</option>';
      }).join('');
      return '<div class="pager">' +
        '<span>Showing ' + start + '–' + end + ' of ' + totalCount + ' (Page ' + state.page + ' / ' + totalPages + ')</span>' +
        '<div class="pager-controls">' +
        '<select data-limit-scope="' + scope + '" aria-label="Rows per page">' + sizes + '</select>' +
        '<button type="button" class="btn-secondary" data-page-scope="' + scope + '" data-page-val="' + Math.max(1, state.page - 1) + '"' + (state.page <= 1 ? ' disabled' : '') + '>Prev</button>' +
        '<button type="button" class="btn-secondary" data-page-scope="' + scope + '" data-page-val="' + Math.min(totalPages, state.page + 1) + '"' + (state.page >= totalPages ? ' disabled' : '') + '>Next</button>' +
        '</div></div>';
    }

    function esc(s) {
      return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    }

    async function apiRequest(path, opts) {
      const headers = Object.assign({}, (opts && opts.headers) || {});
      if (apiKey) headers["x-nodewatch-key"] = apiKey;
      const res = await fetch(BASE + "/api" + path, Object.assign({}, opts, { headers }));
      if (res.status === 401) {
        document.getElementById("authBanner").style.display = "flex";
        setHealthDot("warn");
        throw new Error("Unauthorized");
      }
      document.getElementById("authBanner").style.display = "none";
      return res.json();
    }

    async function apiGet(path) {
      return apiRequest(path, { method: "GET" });
    }

    function setHealthDot(state, pulse) {
      const dot = document.getElementById("healthDot");
      if (!dot) return;
      dot.className = "dot" + (state === "err" ? " err" : state === "warn" ? " warn" : "") + (pulse ? " pulse" : "");
      if (pulse) {
        setTimeout(() => {
          dot.classList.remove("pulse");
        }, 380);
      }
    }

    function markSynced(pulse) {
      lastSyncTs = Date.now();
      const el = document.getElementById("syncClock");
      if (el) el.textContent = "Synced " + fmtTime(lastSyncTs);
      setHealthDot(liveEnabled ? "ok" : "warn", pulse);
    }

    function updateTabBadge(id, count) {
      const el = document.getElementById(id);
      if (!el) return;
      const n = Number(count || 0);
      el.textContent = n > 99 ? "99+" : String(n);
      el.classList.toggle("visible", n > 0);
    }

    async function setErrorStatus(groupId, status) {
      await apiRequest("/errors/" + encodeURIComponent(groupId) + "/status", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      await safeRender();
    }

    function fmtBytes(b) {
      if (b === null || b === undefined || Number.isNaN(Number(b))) return "-";
      const num = Number(b);
      if (num < 1024) return num + " B";
      if (num < 1048576) return (num / 1024).toFixed(1) + " KB";
      if (num < 1073741824) return (num / 1048576).toFixed(1) + " MB";
      return (num / 1073741824).toFixed(2) + " GB";
    }

    function fmtUptime(sec) {
      const s = Math.max(0, Math.floor(Number(sec || 0)));
      if (s < 60) return s + "s";
      const m = Math.floor(s / 60) % 60;
      const h = Math.floor(s / 3600) % 24;
      const d = Math.floor(s / 86400);
      if (d > 0) return d + "d " + h + "h " + m + "m";
      if (h > 0) return h + "h " + m + "m " + (s % 60) + "s";
      return m + "m " + (s % 60) + "s";
    }

    function fmtNum(n) {
      const v = Number(n || 0);
      if (v >= 1000000) return (v / 1000000).toFixed(1) + "M";
      if (v >= 1000) return (v / 1000).toFixed(1) + "k";
      return Number.isInteger(v) ? String(v) : v.toFixed(1);
    }

    function fmtTime(ts) {
      if (!ts) return "-";
      return new Date(ts).toLocaleTimeString([], { hour12: false });
    }

    function pctClass(pct) {
      const v = Number(pct || 0);
      if (v >= 90) return "m-err";
      if (v >= 70) return "m-warn";
      return "m-ok";
    }

    function methodBadgeClass(method) {
      const m = String(method || "").toUpperCase();
      if (m === "GET" || m === "HEAD") return "b-info";
      if (m === "POST") return "b-ok";
      if (m === "PUT" || m === "PATCH") return "b-warn";
      if (m === "DELETE") return "b-err";
      return "b-dim";
    }

    function renderMeter(pct) {
      const clamped = Math.max(0, Math.min(100, Number(pct || 0)));
      return '<div class="meter-track"><div class="meter-fill ' + pctClass(clamped) + '" style="width:' + clamped.toFixed(1) + '%"></div></div>';
    }

    function renderInteractiveChart(chartId, series, lines, opts) {
      if (!series || series.length === 0) {
        return '<div class="empty">No historical samples in selected window.</div>';
      }
      const w = 900, h = 195;
      const padL = 44, padR = 14, padT = 14, padB = 26;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const fixedMax = opts && opts.fixedMax;
      const suffix = (opts && opts.suffix) || "";
      const timeKey = (opts && opts.timeKey) || "timestamp";
      let maxVal = fixedMax || 1;
      if (!fixedMax) {
        for (const s of series) {
          for (const line of lines) {
            const val = Number(s[line.key] || 0);
            if (val > maxVal) maxVal = val;
          }
        }
      }

      chartRegistry[chartId] = { series, lines, timeKey, suffix, w, padL, padR, plotW };

      let grid = "";
      for (let i = 0; i <= 3; i++) {
        const ratio = i / 3;
        const y = padT + (1 - ratio) * plotH;
        const tickVal = maxVal * ratio;
        grid += '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + y.toFixed(1) + '" stroke="#222633" stroke-width="1"/>';
        grid += '<text class="chart-tick" x="' + (padL - 6) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end">' + fmtNum(tickVal) + suffix + '</text>';
      }

      const xLabels = [0, Math.floor((series.length - 1) / 2), series.length - 1];
      const seenIdx = {};
      for (const idx of xLabels) {
        if (idx < 0 || seenIdx[idx]) continue;
        seenIdx[idx] = true;
        const x = series.length === 1 ? padL + plotW / 2 : padL + (idx / (series.length - 1)) * plotW;
        const anchor = idx === 0 ? "start" : idx === series.length - 1 ? "end" : "middle";
        grid += '<text class="chart-tick" x="' + x.toFixed(1) + '" y="' + (h - 6) + '" text-anchor="' + anchor + '">' + esc(fmtTime(series[idx][timeKey])) + '</text>';
      }

      const renderedLines = lines.map((line, li) => {
        const coords = series.map((s, i) => {
          const x = series.length === 1 ? padL + plotW / 2 : padL + (i / (series.length - 1)) * plotW;
          const val = Math.max(0, Number(s[line.key] || 0));
          const y = padT + plotH - (val / maxVal) * plotH;
          return [x.toFixed(1), y.toFixed(1)];
        });
        const pts = coords.map((c) => c[0] + "," + c[1]).join(" ");
        const area = (li === 0 && opts && opts.fillArea && coords.length > 1)
          ? '<polygon fill="rgba(56,189,248,0.09)" points="' + coords[0][0] + ',' + (padT + plotH) + ' ' + pts + ' ' + coords[coords.length - 1][0] + ',' + (padT + plotH) + '"/>'
          : '';
        const dots = coords.length <= 20
          ? coords.map((c) => '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="2.5" fill="' + line.color + '"/>').join("")
          : '';
        return area + '<polyline fill="none" stroke="' + line.color + '" stroke-width="2" stroke-linejoin="round" points="' + pts + '"/>' + dots;
      }).join("");

      const crosshair = '<line id="' + chartId + '-guide" x1="0" y1="' + padT + '" x2="0" y2="' + (padT + plotH) + '" stroke="#4b5568" stroke-width="1" stroke-dasharray="3 3" style="display:none"/>';

      return '<div class="chart-wrap" data-chart-id="' + chartId + '">' +
        '<svg class="chart-box" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
          grid + renderedLines + crosshair +
        '</svg>' +
      '</div>';
    }

    function latestDbSnapshots(list) {
      const seen = new Map();
      for (const item of (list || [])) {
        const key = item.connectionName || "default";
        const prev = seen.get(key);
        if (!prev || Number(item.timestamp || 0) > Number(prev.timestamp || 0)) {
          seen.set(key, item);
        }
      }
      return Array.from(seen.values());
    }

    async function loadProjects() {
      const data = await apiGet("/projects");
      const projects = data.projects || [];
      const sig = JSON.stringify(projects.map((p) => [p.id, p.name, p.environment]));
      if (sig === lastProjectsSig) return;
      lastProjectsSig = sig;
      const sel = document.getElementById("projectSelect");
      const prev = sel.value;
      sel.innerHTML = projects.map((p) =>
        '<option value="' + esc(p.id) + '">' + esc(p.name) + ' (' + esc(p.environment) + ')</option>'
      ).join("") || '<option value="">Default Project</option>';
      if (prev && Array.from(sel.options).some((o) => o.value === prev)) sel.value = prev;
    }

    async function render() {
      const content = document.getElementById("content");
      try {
        await loadProjects();
        const projectId = document.getElementById("projectSelect").value;
        const winRaw = document.getElementById("windowSelect").value;
        const windowMs = winRaw === "0" ? 0 : Number(winRaw || 3600000);
        const from = windowMs > 0 ? (Date.now() - windowMs) : 0;
        const q = "?projectId=" + encodeURIComponent(projectId) + "&from=" + from;

        if (activeTab === "overview") {
          const [ov, srv, dbs, openErrs, firingAlerts] = await Promise.all([
            apiGet("/overview" + q),
            apiGet("/server" + q + "&limit=1"),
            apiGet("/databases" + q + "&limit=20"),
            apiGet("/errors" + q + "&status=open&limit=1"),
            apiGet("/alerts" + q + "&status=firing&limit=5"),
          ]);
          const m = ov.metrics || {};
          const h = ov.health?.live || {};
          const srvLatest = srv.latest || null;
          const latestDbs = latestDbSnapshots(dbs.metrics || ov.databases || []);
          const recentQueries = (dbs.queryLogs || []).slice(0, 3);
          const sb = m.statusBuckets || {};
          const totalReq = Number(m.totalRequests || 0);
          const b2 = Number(sb["2xx"] || 0), b3 = Number(sb["3xx"] || 0), b4 = Number(sb["4xx"] || 0), b5 = Number(sb["5xx"] || 0);
          const errRate = Number(m.errorRatePercent || 0);
          const errCls = errRate >= 5 ? "c-err" : errRate > 0 ? "c-warn" : "c-ok";
          const peakRpm = (m.timeSeries || []).reduce((acc, pt) => Math.max(acc, Number(pt.requests || 0)), 0);

          updateTabBadge("errTabCount", openErrs.total ?? (ov.recentErrors || []).length);
          updateTabBadge("alertTabCount", (firingAlerts.alerts || []).length);
          document.getElementById("envBadge").textContent = ov.project ? (ov.project.name + " · " + ov.project.environment) : "ready";

          const statusStrip = totalReq > 0
            ? '<div class="status-strip" title="2xx: ' + b2 + ' | 3xx: ' + b3 + ' | 4xx: ' + b4 + ' | 5xx: ' + b5 + '">' +
                '<div style="width:' + ((b2 / totalReq) * 100).toFixed(1) + '%;background:var(--ok)"></div>' +
                '<div style="width:' + ((b3 / totalReq) * 100).toFixed(1) + '%;background:var(--accent)"></div>' +
                '<div style="width:' + ((b4 / totalReq) * 100).toFixed(1) + '%;background:var(--warn)"></div>' +
                '<div style="width:' + ((b5 / totalReq) * 100).toFixed(1) + '%;background:var(--err)"></div>' +
              '</div>'
            : '<div class="status-strip"></div>';

          const maxSlow = Math.max(1, ...(m.topSlowRoutes || []).map((r) => Number(r.maxDurationMs || 0)));

          const infraTile =
            '<div class="panel span-4">' +
              '<div class="panel-head"><h3>System &amp; DB Pulse</h3><div style="display:flex;gap:6px"><button class="btn-subtle" data-jump-tab="server">Server</button><button class="btn-subtle" data-jump-tab="databases">DBs</button></div></div>' +
              (srvLatest
                ? '<div>' +
                    '<div class="mini-row" style="margin-top:2px"><span>CPU</span><span>' + srvLatest.cpuPercent + '% · Load ' + srvLatest.load1m + '</span></div>' + renderMeter(srvLatest.cpuPercent) +
                    '<div class="mini-row"><span>Memory</span><span>' + fmtBytes(srvLatest.memUsedBytes) + ' / ' + fmtBytes(srvLatest.memTotalBytes) + ' (' + srvLatest.memPercent + '%)</span></div>' + renderMeter(srvLatest.memPercent) +
                    '<div class="mini-row"><span>Disk</span><span>' + srvLatest.diskPercent + '% · RX ' + fmtBytes(srvLatest.netRxBytesSec) + '/s</span></div>' + renderMeter(srvLatest.diskPercent) +
                  '</div>'
                : '<div class="empty">Enable monitoring.server for host metrics.</div>') +
              '<div style="margin-top:12px;border-top:1px solid var(--border);padding-top:10px">' +
                '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">' +
                  (latestDbs.length
                    ? latestDbs.map((db) => '<span class="badge ' + (db.status === "up" ? "b-ok" : "b-err") + '">' + esc(db.connectionName) + ' · ' + esc(db.dbType) + ' · ' + esc(db.status) + ' (' + db.latencyMs + 'ms)</span>').join("")
                    : '<span class="empty">No active DB monitors</span>') +
                '</div>' +
                (recentQueries.length
                  ? recentQueries.map((ql) =>
                      '<div class="mini-row" style="margin-top:5px;color:var(--muted)"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:74%">' + esc(ql.fingerprint) + '</span><span class="badge ' + (ql.slow ? "b-warn" : "b-ok") + '">' + ql.durationMs + 'ms</span></div>'
                    ).join("")
                  : '') +
              '</div>' +
            '</div>';

          content.innerHTML =
            '<div class="bento-grid">' +
              '<div class="card span-3"><div class="card-label"><span>Total Requests</span><span class="badge b-info">' + (m.rpm ?? 0) + '/m</span></div><div class="card-val">' + totalReq + '</div><div class="card-sub">slow ' + (m.slowRequests ?? 0) + ' · 2xx ' + b2 + '</div>' + statusStrip + '</div>' +
              '<div class="card span-3"><div class="card-label"><span>Latency (p95)</span><span class="badge b-dim">p99 ' + (m.p99DurationMs ?? 0) + 'ms</span></div><div class="card-val">' + (m.p95DurationMs ?? 0) + ' ms</div><div class="card-sub">avg ' + (m.avgDurationMs ?? 0) + ' ms</div></div>' +
              '<div class="card span-3"><div class="card-label"><span>Error Rate</span><span class="badge ' + (errRate > 0 ? "b-err" : "b-ok") + '">' + (m.errorRequests ?? 0) + ' 5xx</span></div><div class="card-val ' + errCls + '">' + errRate + '%</div><div class="card-sub">' + b4 + ' client 4xx responses</div>' + renderMeter(Math.min(100, errRate * 4)) + '</div>' +
              '<div class="card span-3"><div class="card-label"><span>Runtime RSS</span><span class="badge b-ok">' + fmtUptime(h.uptimeSec) + '</span></div><div class="card-val">' + fmtBytes(h.rssBytes) + '</div><div class="card-sub">event loop lag ' + (h.eventLoopLagMs ?? 0) + ' ms</div></div>' +
              '<div class="panel span-8">' +
                '<div class="panel-head">' +
                  '<h3>Request &amp; Error Throughput</h3>' +
                  '<div class="legend">' +
                    '<span class="chart-readout" id="chart-ov-readout">Peak ' + peakRpm + ' req/bucket</span>' +
                    '<span class="legend-item"><span class="legend-swatch" style="background:#38bdf8"></span>Requests</span>' +
                    '<span class="legend-item"><span class="legend-swatch" style="background:#ef4444"></span>Errors</span>' +
                  '</div>' +
                '</div>' +
                renderInteractiveChart("chart-ov", m.timeSeries, [
                  { key: "requests", label: "Req", color: "#38bdf8" },
                  { key: "errors", label: "Err", color: "#ef4444" },
                ], { timeKey: "bucketTs", fillArea: true }) +
              '</div>' +
              infraTile +
              '<div class="panel span-7">' +
                '<div class="panel-head"><h3>Top Slow Routes</h3><button class="btn-subtle" data-jump-tab="requests">All Requests</button></div>' +
                '<table><thead><tr><th>Method</th><th>Route</th><th>Hits</th><th>Avg</th><th>Max</th></tr></thead><tbody>' +
                  ((m.topSlowRoutes || []).map((r) => {
                    const barW = Math.max(8, Math.round((Number(r.maxDurationMs || 0) / maxSlow) * 100));
                    return '<tr><td><span class="badge ' + methodBadgeClass(r.method) + '">' + esc(r.method) + '</span></td>' +
                      '<td class="mono">' + esc(r.route) + '</td><td>' + r.count + '</td>' +
                      '<td class="mono">' + r.avgDurationMs + ' ms</td>' +
                      '<td class="mono">' + r.maxDurationMs + ' ms<div class="meter-track" style="margin-top:4px;height:3px"><div class="meter-fill ' + (r.maxDurationMs >= 500 ? 'm-warn' : 'm-ok') + '" style="width:' + barW + '%"></div></div></td></tr>';
                  }).join("") || '<tr><td colspan="5" class="empty">No routes recorded yet.</td></tr>') +
                '</tbody></table>' +
              '</div>' +
              '<div class="panel span-5">' +
                '<div class="panel-head"><h3>Incident Feed &amp; Exceptions</h3><button class="btn-subtle" data-jump-tab="errors">Inspect Errors</button></div>' +
                ((ov.recentErrors || []).length ? '<table><thead><tr><th>Error</th><th>Status</th><th>Count</th></tr></thead><tbody>' +
                  ov.recentErrors.map((e) =>
                    '<tr><td style="white-space:normal"><strong>' + esc(e.name) + '</strong>: ' + esc(e.message) + '</td>' +
                    '<td><span class="badge ' + (e.status === "resolved" ? "b-ok" : "b-warn") + '">' + esc(e.status) + '</span></td>' +
                    '<td class="mono">' + e.occurrenceCount + 'x</td></tr>'
                  ).join("") + '</tbody></table>' : '<div class="empty">Zero active exceptions in window.</div>') +
              '</div>' +
            '</div>';
        } else if (activeTab === "requests") {
          const rState = pager.requests;
          const rOffset = (rState.page - 1) * rState.limit;
          const rq = q + "&limit=" + rState.limit + "&offset=" + rOffset +
            (reqMethod ? "&method=" + encodeURIComponent(reqMethod) : "") +
            (reqMinStatus ? "&minStatus=" + encodeURIComponent(reqMinStatus) : "") +
            (reqPathSearch ? "&path=" + encodeURIComponent(reqPathSearch) : "") +
            (reqSlowOnly ? "&slowOnly=true" : "");
          const data = await apiGet("/requests" + rq);
          content.innerHTML =
            '<div class="toolbar">' +
              '<input id="reqPathBox" placeholder="Filter by path (e.g. /checkout)..." value="' + esc(reqPathSearch) + '" style="flex:1;min-width:190px" />' +
              '<select id="reqMethodSel">' +
                '<option value="">All Methods</option>' +
                ['GET','POST','PUT','PATCH','DELETE'].map((m) => '<option value="' + m + '"' + (reqMethod === m ? ' selected' : '') + '>' + m + '</option>').join('') +
              '</select>' +
              '<select id="reqStatusSel">' +
                '<option value="">All Status</option>' +
                '<option value="400"' + (reqMinStatus === "400" ? ' selected' : '') + '>4xx / 5xx</option>' +
                '<option value="500"' + (reqMinStatus === "500" ? ' selected' : '') + '>5xx Only</option>' +
              '</select>' +
              '<button id="reqSlowBtn" class="' + (reqSlowOnly ? 'live-on' : '') + '">' + (reqSlowOnly ? 'Slow Only: ON' : 'Slow Only: OFF') + '</button>' +
              '<button id="reqApplyBtn">Apply</button>' +
              ((reqMethod || reqMinStatus || reqPathSearch || reqSlowOnly) ? '<button id="reqClearBtn" class="btn-subtle">Clear</button>' : '') +
            '</div>' +
            '<div class="panel"><h3>Recent Requests (' + (data.total ?? 0) + ')</h3><table><thead><tr><th>Time</th><th>Method</th><th>Path</th><th>Status</th><th>Duration</th><th>Trace</th></tr></thead><tbody>' +
            ((data.items || []).map((r) => {
              const cls = r.statusCode >= 500 ? "b-err" : r.statusCode >= 400 ? "b-warn" : "b-ok";
              const slowBadge = r.isSlow ? ' <span class="badge b-warn">SLOW</span>' : '';
              const traceCell = r.traceId ? '<button class="btn-link" data-trace-jump="' + esc(r.traceId) + '">' + esc(String(r.traceId).slice(0, 10)) + '</button>' : '<span class="mono" style="color:var(--dim)">-</span>';
              return '<tr><td class="mono">' + fmtTime(r.timestamp) + '</td><td><span class="badge ' + methodBadgeClass(r.method) + '">' + esc(r.method) + '</span></td><td class="mono">' + esc(r.route || r.path) + '</td><td><span class="badge ' + cls + '">' + r.statusCode + '</span></td><td class="mono">' + r.durationMs + ' ms' + slowBadge + '</td><td>' + traceCell + '</td></tr>';
            }).join("") || '<tr><td colspan="6" class="empty">No matching requests.</td></tr>') +
            '</tbody></table>' + renderPager("requests", data.total ?? 0) + '</div>';
          const applyReq = () => {
            reqPathSearch = document.getElementById("reqPathBox").value.trim();
            reqMethod = document.getElementById("reqMethodSel").value;
            reqMinStatus = document.getElementById("reqStatusSel").value;
            pager.requests.page = 1;
            void safeRender();
          };
          document.getElementById("reqMethodSel").onchange = applyReq;
          document.getElementById("reqStatusSel").onchange = applyReq;
          document.getElementById("reqApplyBtn").onclick = applyReq;
          document.getElementById("reqPathBox").onkeydown = (e) => { if (e.key === "Enter") applyReq(); };
          document.getElementById("reqSlowBtn").onclick = () => { reqSlowOnly = !reqSlowOnly; pager.requests.page = 1; void safeRender(); };
          const clearBtn = document.getElementById("reqClearBtn");
          if (clearBtn) clearBtn.onclick = () => {
            reqMethod = ""; reqMinStatus = ""; reqPathSearch = ""; reqSlowOnly = false; pager.requests.page = 1; void safeRender();
          };
        } else if (activeTab === "logs") {
          const lState = pager.logs;
          const lOffset = (lState.page - 1) * lState.limit;
          const lq = q + "&limit=" + lState.limit + "&offset=" + lOffset +
            (logLevel ? "&level=" + encodeURIComponent(logLevel) : "") +
            (logSearch ? "&search=" + encodeURIComponent(logSearch) : "") +
            (logTraceId ? "&traceId=" + encodeURIComponent(logTraceId) : "");
          const data = await apiGet("/logs" + lq);
          content.innerHTML =
            '<div class="toolbar">' +
              '<input id="logSearchBox" placeholder="Search log messages (Enter to filter)..." value="' + esc(logSearch) + '" style="flex:1;min-width:200px" />' +
              '<select id="logLevelSel">' +
                '<option value="">All Levels</option>' +
                ['debug','info','warn','error','fatal'].map((lvl) => '<option value="' + lvl + '"' + (logLevel === lvl ? ' selected' : '') + '>' + lvl + '</option>').join('') +
              '</select>' +
              '<button id="logSearchBtn">Apply Filter</button>' +
              (logTraceId ? '<span class="badge b-info">trace: ' + esc(logTraceId) + '</span>' : '') +
              ((logLevel || logSearch || logTraceId) ? '<button id="logClearBtn" class="btn-subtle">Clear</button>' : '') +
            '</div>' +
            '<div class="panel"><h3>Application Logs (' + (data.total ?? 0) + ')</h3><table><thead><tr><th>Time</th><th>Level</th><th>Message</th><th>Trace ID</th></tr></thead><tbody>' +
            ((data.items || []).map((l) => {
              const cls = l.level === "error" || l.level === "fatal" ? "b-err" : l.level === "warn" ? "b-warn" : l.level === "info" ? "b-info" : "b-dim";
              const metaStr = l.meta && Object.keys(l.meta).length ? '<div class="mono" style="color:var(--muted);font-size:11px;margin-top:3px">' + esc(JSON.stringify(l.meta)) + '</div>' : '';
              return '<tr><td class="mono">' + fmtTime(l.timestamp) + '</td><td><span class="badge ' + cls + '">' + esc(l.level) + '</span></td><td style="white-space:normal">' + esc(l.message) + metaStr + '</td><td class="mono">' + (l.traceId ? '<button class="btn-link" data-trace-jump="' + esc(l.traceId) + '">' + esc(String(l.traceId).slice(0, 12)) + '</button>' : '-') + '</td></tr>';
            }).join("") || '<tr><td colspan="4" class="empty">No logs recorded yet.</td></tr>') +
            '</tbody></table>' + renderPager("logs", data.total ?? 0) + '</div>';
          const applyLogs = () => {
            logSearch = document.getElementById("logSearchBox").value.trim();
            logLevel = document.getElementById("logLevelSel").value;
            pager.logs.page = 1;
            void safeRender();
          };
          document.getElementById("logSearchBtn").onclick = applyLogs;
          document.getElementById("logLevelSel").onchange = applyLogs;
          document.getElementById("logSearchBox").onkeydown = (e) => { if (e.key === "Enter") applyLogs(); };
          const clearBtn = document.getElementById("logClearBtn");
          if (clearBtn) clearBtn.onclick = () => {
            logSearch = ""; logLevel = ""; logTraceId = ""; pager.logs.page = 1; void safeRender();
          };
        } else if (activeTab === "errors") {
          const eState = pager.errors;
          const eOffset = (eState.page - 1) * eState.limit;
          const eq = q + "&limit=" + eState.limit + "&offset=" + eOffset +
            (errStatusFilter ? "&status=" + encodeURIComponent(errStatusFilter) : "") +
            (errSearch ? "&search=" + encodeURIComponent(errSearch) : "");
          const data = await apiGet("/errors" + eq);
          const items = data.items || [];
          const openCount = items.filter((i) => i.status === "open").length;
          if (!errStatusFilter && !errSearch) updateTabBadge("errTabCount", data.total ?? openCount);
          content.innerHTML =
            '<div class="toolbar">' +
              '<input id="errSearchBox" placeholder="Search exception or message..." value="' + esc(errSearch) + '" style="flex:1;min-width:200px" />' +
              '<select id="errStatusSel">' +
                '<option value="">All Status</option>' +
                ['open','resolved','ignored'].map((st) => '<option value="' + st + '"' + (errStatusFilter === st ? ' selected' : '') + '>' + st + '</option>').join('') +
              '</select>' +
              '<button id="errApplyBtn">Filter</button>' +
              ((errStatusFilter || errSearch) ? '<button id="errClearBtn" class="btn-subtle">Clear</button>' : '') +
            '</div>' +
            '<div class="panel"><h3>Grouped Errors (' + (data.total ?? 0) + ')</h3>' +
            (items.map((e, idx) =>
              '<div class="err-card">' +
                '<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">' +
                  '<div><strong>' + esc(e.name) + ': ' + esc(e.message) + '</strong> <span class="badge ' + (e.status === "resolved" ? "b-ok" : e.status === "ignored" ? "b-dim" : "b-warn") + '">' + esc(e.status) + '</span></div>' +
                  '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">' +
                    '<span class="badge b-err">' + e.occurrenceCount + 'x · last ' + fmtTime(e.lastSeenAt) + '</span>' +
                    (e.latestStackTrace ? '<button class="btn-subtle" data-copy-stack="' + esc(e.latestStackTrace) + '">Copy Stack</button>' : '') +
                    '<button class="btn-subtle" data-err-id="' + esc(e.id) + '" data-err-status="resolved"' + (e.status === "resolved" ? " disabled" : "") + '>Resolve</button>' +
                    '<button class="btn-subtle" data-err-id="' + esc(e.id) + '" data-err-status="ignored"' + (e.status === "ignored" ? " disabled" : "") + '>Ignore</button>' +
                    '<button class="btn-subtle" data-err-id="' + esc(e.id) + '" data-err-status="open"' + (e.status === "open" ? " disabled" : "") + '>Reopen</button>' +
                  '</div>' +
                '</div>' +
                (e.latestStackTrace ? '<details class="stack-box"' + (idx === 0 ? " open" : "") + '><summary>Stack trace (first seen ' + esc(fmtTime(e.firstSeenAt)) + ')</summary><pre>' + esc(e.latestStackTrace) + '</pre></details>' : '') +
              '</div>'
            ).join("") || '<div class="empty">No matching error groups captured.</div>') +
            renderPager("errors", data.total ?? 0) +
            '</div>';
          const applyErr = () => {
            errSearch = document.getElementById("errSearchBox").value.trim();
            errStatusFilter = document.getElementById("errStatusSel").value;
            pager.errors.page = 1;
            void safeRender();
          };
          document.getElementById("errApplyBtn").onclick = applyErr;
          document.getElementById("errStatusSel").onchange = applyErr;
          document.getElementById("errSearchBox").onkeydown = (e) => { if (e.key === "Enter") applyErr(); };
          const clearBtn = document.getElementById("errClearBtn");
          if (clearBtn) clearBtn.onclick = () => { errStatusFilter = ""; errSearch = ""; pager.errors.page = 1; void safeRender(); };
        } else if (activeTab === "databases") {
          const dState = pager.dbq;
          const dOffset = (dState.page - 1) * dState.limit;
          const data = await apiGet("/databases" + q + "&limit=" + dState.limit + "&offset=" + dOffset);
          const latestDbs = latestDbSnapshots(data.metrics || []);
          const dbHistory = [...(data.metrics || [])].reverse();
          const qlTotal = data.queryLogsTotal ?? (data.queryLogs || []).length;
          content.innerHTML = '<div class="panel"><h3>Database Connections (' + latestDbs.length + ')</h3><table><thead><tr><th>Connection</th><th>Type</th><th>Status</th><th>Latency</th><th>Pool</th><th>Size</th><th>Locks</th><th>Last Poll</th></tr></thead><tbody>' +
            (latestDbs.map((d) => {
              const cls = d.status === "up" ? "b-ok" : "b-err";
              const poolPct = d.maxConnections ? Math.round(((d.activeConnections || 0) / d.maxConnections) * 100) : 0;
              return '<tr><td class="mono">' + esc(d.connectionName) + '</td><td><span class="badge b-info">' + esc(d.dbType) + '</span></td><td><span class="badge ' + cls + '">' + esc(d.status) + '</span></td><td class="mono">' + d.latencyMs + ' ms</td>' +
                '<td class="mono">' + (d.activeConnections ?? "-") + ' / ' + (d.maxConnections ?? "-") + (d.maxConnections ? '<div class="meter-track" style="margin-top:4px;height:3px;width:90px"><div class="meter-fill ' + pctClass(poolPct) + '" style="width:' + poolPct + '%"></div></div>' : '') + '</td>' +
                '<td class="mono">' + fmtBytes(d.dbSizeBytes) + '</td><td class="mono">' + (d.activeLocks ?? "-") + '</td><td class="mono">' + fmtTime(d.timestamp) + '</td></tr>';
            }).join("") || '<tr><td colspan="8" class="empty">No database monitors configured.</td></tr>') +
            '</tbody></table></div>' +
            '<div class="panel">' +
              '<div class="panel-head"><h3>Database Latency History</h3><div class="legend"><span class="chart-readout" id="chart-db-readout">Hover chart to inspect probe latency</span><span class="legend-item"><span class="legend-swatch" style="background:#38bdf8"></span>Latency (ms)</span></div></div>' +
              renderInteractiveChart("chart-db", dbHistory, [{ key: "latencyMs", label: "Latency", color: "#38bdf8" }], { suffix: "ms", timeKey: "timestamp", fillArea: true }) +
            '</div>' +
            '<div class="panel">' +
              '<div class="panel-head"><h3>Executed Query Log (' + qlTotal + ')</h3><button class="btn-subtle" data-jump-tab="logs">Open Full Logs</button></div>' +
              '<table><thead><tr><th>Time</th><th>Connection</th><th>Status</th><th>Duration</th><th>Trace</th><th>Query</th></tr></thead><tbody>' +
              ((data.queryLogs || []).map((ql) => {
                const stCls = !ql.ok ? "b-err" : ql.slow ? "b-warn" : "b-ok";
                const stText = !ql.ok ? "ERR" : ql.slow ? "SLOW" : "OK";
                const trCell = ql.traceId ? '<button class="btn-link" data-trace-jump="' + esc(ql.traceId) + '">' + esc(String(ql.traceId).slice(0, 10)) + '</button>' : '<span class="mono" style="color:var(--dim)">-</span>';
                return '<tr><td class="mono">' + fmtTime(ql.timestamp) + '</td><td class="mono">' + esc(ql.connectionName) + '</td><td><span class="badge ' + stCls + '">' + stText + '</span></td><td class="mono">' + ql.durationMs + ' ms</td><td>' + trCell + '</td><td class="mono" style="white-space:normal">' + esc(ql.fingerprint) + (ql.error ? '<div style="color:#f87171;font-size:11px;margin-top:2px">' + esc(ql.error) + '</div>' : '') + '</td></tr>';
              }).join("") || '<tr><td colspan="6" class="empty">No executed queries captured yet. Wrap your client with NodeWatch.instrumentDatabase(connName, client) or call NodeWatch.trackQuery(...).</td></tr>') +
              '</tbody></table>' + renderPager("dbq", qlTotal) + '</div>' +
            '<div class="panel"><h3>Recent Slow Queries</h3><table><thead><tr><th>Time</th><th>Connection</th><th>Route</th><th>Duration</th><th>Trace</th><th>Fingerprint</th></tr></thead><tbody>' +
            ((data.slowQueries || []).map((qItem) => {
              const routeCell = qItem.route ? esc((qItem.method ? qItem.method + " " : "") + qItem.route) : '<span style="color:var(--dim)">-</span>';
              const sqTraceCell = qItem.traceId ? '<button class="btn-link" data-trace-jump="' + esc(qItem.traceId) + '">' + esc(String(qItem.traceId).slice(0, 10)) + '</button>' : '<span class="mono" style="color:var(--dim)">-</span>';
              return '<tr><td class="mono">' + fmtTime(qItem.timestamp) + '</td><td class="mono">' + esc(qItem.connectionName) + '</td><td class="mono">' + routeCell + '</td><td class="mono"><span class="badge b-warn">' + qItem.durationMs + ' ms</span></td><td>' + sqTraceCell + '</td><td class="mono" style="white-space:normal">' + esc(qItem.fingerprint) + '</td></tr>';
            }).join("") || '<tr><td colspan="6" class="empty">No slow queries recorded.</td></tr>') +
            '</tbody></table></div>';
        } else if (activeTab === "server") {
          const data = await apiGet("/server" + q);
          const s = data.latest;
          content.innerHTML = (s ?
            '<div class="grid">' +
              '<div class="card"><div class="card-label">CPU Usage</div><div class="card-val">' + s.cpuPercent + '%</div><div class="card-sub">Load ' + s.load1m + ' / ' + s.load5m + ' / ' + s.load15m + '</div>' + renderMeter(s.cpuPercent) + '</div>' +
              '<div class="card"><div class="card-label">Memory</div><div class="card-val">' + s.memPercent + '%</div><div class="card-sub">' + fmtBytes(s.memUsedBytes) + ' / ' + fmtBytes(s.memTotalBytes) + '</div>' + renderMeter(s.memPercent) + '</div>' +
              '<div class="card"><div class="card-label">Disk (' + esc(s.serverId) + ')</div><div class="card-val">' + s.diskPercent + '%</div><div class="card-sub">' + fmtBytes(s.diskUsedBytes) + ' / ' + fmtBytes(s.diskTotalBytes) + '</div>' + renderMeter(s.diskPercent) + '</div>' +
              '<div class="card"><div class="card-label">Network &amp; Disk I/O</div><div class="card-val">' + fmtBytes(s.netRxBytesSec) + '/s</div><div class="card-sub">TX ' + fmtBytes(s.netTxBytesSec) + '/s · R/W ' + fmtBytes(s.diskReadBytesSec) + '/' + fmtBytes(s.diskWriteBytesSec) + ' · ' + s.processCount + ' procs</div></div>' +
            '</div>' : '<div class="panel"><div class="empty">No server metrics collected yet. Enable monitoring.server: true or run nodivance-agent.</div></div>') +
            '<div class="panel">' +
              '<div class="panel-head">' +
                '<h3>Resource Utilization History</h3>' +
                '<div class="legend">' +
                  '<span class="chart-readout" id="chart-srv-readout">Hover chart to inspect samples</span>' +
                  '<span class="legend-item"><span class="legend-swatch" style="background:#38bdf8"></span>CPU %</span>' +
                  '<span class="legend-item"><span class="legend-swatch" style="background:#f59e0b"></span>Memory %</span>' +
                  '<span class="legend-item"><span class="legend-swatch" style="background:#22c55e"></span>Disk %</span>' +
                '</div>' +
              '</div>' +
              renderInteractiveChart("chart-srv", data.history, [
                { key: "cpuPercent", label: "CPU", color: "#38bdf8" },
                { key: "memPercent", label: "Mem", color: "#f59e0b" },
                { key: "diskPercent", label: "Disk", color: "#22c55e" },
              ], { fixedMax: 100, suffix: "%", timeKey: "timestamp" }) +
            '</div>';
        } else if (activeTab === "jobs") {
          const jq = q + (jobStatusFilter ? "&status=" + encodeURIComponent(jobStatusFilter) : "");
          const data = await apiGet("/jobs" + jq);
          content.innerHTML =
            '<div class="grid">' +
              '<div class="card"><div class="card-label">Completed</div><div class="card-val c-ok">' + (data.completed ?? 0) + '</div></div>' +
              '<div class="card"><div class="card-label">Failed</div><div class="card-val c-err">' + (data.failed ?? 0) + '</div></div>' +
              '<div class="card"><div class="card-label">Pending / Active</div><div class="card-val">' + (data.pending ?? 0) + ' / ' + (data.active ?? 0) + '</div></div>' +
              '<div class="card"><div class="card-label">Avg Duration</div><div class="card-val">' + (data.avgDurationMs ?? 0) + ' ms</div></div>' +
            '</div>' +
            '<div class="toolbar">' +
              '<select id="jobStatusSel">' +
                '<option value="">All Job Statuses</option>' +
                ['completed','failed','active','pending'].map((st) => '<option value="' + st + '"' + (jobStatusFilter === st ? ' selected' : '') + '>' + st + '</option>').join('') +
              '</select>' +
              (jobStatusFilter ? '<button id="jobClearBtn" class="btn-subtle">Clear</button>' : '') +
            '</div>' +
            '<div class="panel"><h3>Recent Background Jobs</h3><table><thead><tr><th>Time</th><th>Queue</th><th>Job</th><th>Status</th><th>Attempts</th><th>Duration</th></tr></thead><tbody>' +
            ((data.recent || []).map((j) => {
              const cls = j.status === "failed" ? "b-err" : j.status === "completed" ? "b-ok" : "b-warn";
              return '<tr><td class="mono">' + fmtTime(j.timestamp) + '</td><td class="mono">' + esc(j.queueName) + '</td><td class="mono">' + esc(j.jobName) + (j.errorMessage ? '<div style="color:#f87171;font-size:11px;margin-top:2px">' + esc(j.errorMessage) + '</div>' : '') + '</td><td><span class="badge ' + cls + '">' + esc(j.status) + '</span></td><td class="mono">' + j.attempts + '</td><td class="mono">' + (j.durationMs ?? "-") + ' ms</td></tr>';
            }).join("") || '<tr><td colspan="6" class="empty">No jobs recorded yet.</td></tr>') +
            '</tbody></table></div>';
          document.getElementById("jobStatusSel").onchange = (e) => { jobStatusFilter = e.target.value; void safeRender(); };
          const jobClr = document.getElementById("jobClearBtn");
          if (jobClr) jobClr.onclick = () => { jobStatusFilter = ""; void safeRender(); };
        } else if (activeTab === "analytics") {
          const data = await apiGet("/analytics" + q + "&steps=" + encodeURIComponent(funnelStepsInput));
          content.innerHTML =
            '<div class="grid">' +
              '<div class="card"><div class="card-label">Unique Visitors</div><div class="card-val">' + (data.uniqueVisitors ?? 0) + '</div></div>' +
              '<div class="card"><div class="card-label">Sessions</div><div class="card-val">' + (data.uniqueSessions ?? 0) + '</div><div class="card-sub">' + (data.pageviews ?? 0) + ' pageviews</div></div>' +
              '<div class="card"><div class="card-label">Conversions</div><div class="card-val c-ok">' + (data.conversions ?? 0) + '</div><div class="card-sub">' + (data.conversionRatePercent ?? 0) + '% session rate</div></div>' +
              '<div class="card"><div class="card-label">Custom Events</div><div class="card-val">' + (data.customEvents ?? 0) + '</div></div>' +
            '</div>' +
            '<div class="panel">' +
              '<div class="panel-head">' +
                '<h3>Conversion Funnel</h3>' +
                '<div style="display:flex;gap:8px;flex:1;max-width:460px">' +
                  '<input id="funnelInput" value="' + esc(funnelStepsInput) + '" style="flex:1" placeholder="step1,step2,step3" />' +
                  '<button id="funnelApplyBtn">Apply</button>' +
                '</div>' +
              '</div>' +
              ((data.funnel || []).map((f) =>
                '<div style="margin:10px 0">' +
                  '<div style="display:flex;justify-content:space-between;font-size:12px;font-family:var(--mono)"><span>' + esc(f.step) + '</span><span>' + f.sessions + ' sessions (' + f.conversionPercent + '%)</span></div>' +
                  '<div style="background:var(--surface-2);height:8px;border-radius:4px;overflow:hidden;margin-top:5px"><div style="background:var(--accent);height:100%;width:' + f.conversionPercent + '%"></div></div>' +
                '</div>'
              ).join("") || '<div class="empty">No funnel steps configured.</div>') +
            '</div>' +
            '<div class="panel"><h3>Top Events</h3><table><thead><tr><th>Event</th><th>Type</th><th>Count</th><th>Total Value</th></tr></thead><tbody>' +
            ((data.topEvents || []).map((ev) =>
              '<tr><td class="mono">' + esc(ev.eventName) + '</td><td><span class="badge b-info">' + esc(ev.eventType) + '</span></td><td class="mono">' + ev.count + '</td><td class="mono">' + ev.totalValue + '</td></tr>'
            ).join("") || '<tr><td colspan="4" class="empty">No analytics events yet.</td></tr>') +
            '</tbody></table></div>';
          const applyFunnel = () => {
            funnelStepsInput = document.getElementById("funnelInput").value.trim();
            localStorage.setItem("nw_funnel_steps", funnelStepsInput);
            void safeRender();
          };
          document.getElementById("funnelApplyBtn").onclick = applyFunnel;
          document.getElementById("funnelInput").onkeydown = (e) => { if (e.key === "Enter") applyFunnel(); };
        } else if (activeTab === "custom") {
          const cq = q + (customTypeFilter ? "&type=" + encodeURIComponent(customTypeFilter) : "");
          const data = await apiGet("/custom-metrics" + cq);
          content.innerHTML =
            '<div class="toolbar">' +
              '<select id="customTypeSel">' +
                '<option value="">All Metric Types</option>' +
                ['counter','gauge','histogram'].map((tp) => '<option value="' + tp + '"' + (customTypeFilter === tp ? ' selected' : '') + '>' + tp + '</option>').join('') +
              '</select>' +
            '</div>' +
            '<div class="panel"><h3>Custom Metrics Summary</h3><table><thead><tr><th>Metric</th><th>Type</th><th>Count</th><th>Sum</th><th>Latest</th><th>Avg (Min / Max)</th></tr></thead><tbody>' +
            ((data.series || []).map((m) =>
              '<tr><td class="mono">' + esc(m.name) + '</td><td><span class="badge b-info">' + esc(m.metricType) + '</span></td><td class="mono">' + m.count + '</td><td class="mono">' + m.sum + '</td><td class="mono">' + m.latest + '</td><td class="mono">' + m.avg + ' (' + m.min + ' / ' + m.max + ')</td></tr>'
            ).join("") || '<tr><td colspan="6" class="empty">No custom metrics recorded yet.</td></tr>') +
            '</tbody></table></div>';
          document.getElementById("customTypeSel").onchange = (e) => { customTypeFilter = e.target.value; void safeRender(); };
        } else if (activeTab === "security") {
          const data = await apiGet("/security" + q);
          content.innerHTML =
            '<div class="panel"><h3>Security &amp; Audit Events</h3><table><thead><tr><th>Time</th><th>Type</th><th>Severity</th><th>Actor</th><th>Path</th><th>Details</th></tr></thead><tbody>' +
            ((data.events || []).map((s) => {
              const cls = s.severity === "critical" || s.severity === "high" ? "b-err" : s.severity === "medium" ? "b-warn" : "b-ok";
              return '<tr><td class="mono">' + fmtTime(s.timestamp) + '</td><td class="mono">' + esc(s.eventType) + '</td><td><span class="badge ' + cls + '">' + esc(s.severity) + '</span></td><td class="mono">' + esc(s.actor || "-") + '</td><td class="mono">' + esc(s.path || "-") + '</td><td class="mono" style="white-space:normal">' + esc(s.details ? JSON.stringify(s.details) : "-") + '</td></tr>';
            }).join("") || '<tr><td colspan="6" class="empty">No security events recorded.</td></tr>') +
            '</tbody></table></div>';
        } else if (activeTab === "alerts") {
          const aq = q + (alertStatusFilter ? "&status=" + encodeURIComponent(alertStatusFilter) : "");
          const data = await apiGet("/alerts" + aq);
          const list = data.alerts || [];
          if (!alertStatusFilter) {
            updateTabBadge("alertTabCount", list.filter((a) => a.status === "firing").length);
          }
          content.innerHTML =
            '<div class="toolbar">' +
              '<select id="alertStatusSel">' +
                '<option value="">All Alerts</option>' +
                ['firing','resolved'].map((st) => '<option value="' + st + '"' + (alertStatusFilter === st ? ' selected' : '') + '>' + st + '</option>').join('') +
              '</select>' +
            '</div>' +
            '<div class="panel"><h3>Alerts History</h3><table><thead><tr><th>Fired</th><th>Rule</th><th>Severity</th><th>Metric</th><th>Status</th><th>Message</th></tr></thead><tbody>' +
            (list.map((a) => {
              const cls = a.status === "resolved" ? "b-ok" : a.severity === "critical" ? "b-err" : "b-warn";
              return '<tr><td class="mono">' + fmtTime(a.firedAt) + '</td><td class="mono">' + esc(a.ruleName) + '</td><td><span class="badge ' + (a.severity === "critical" ? "b-err" : a.severity === "warn" ? "b-warn" : "b-info") + '">' + esc(a.severity) + '</span></td><td class="mono">' + a.value + ' / ' + a.threshold + '</td><td><span class="badge ' + cls + '">' + esc(a.status) + '</span></td><td style="white-space:normal">' + esc(a.message) + '</td></tr>';
            }).join("") || '<tr><td colspan="6" class="empty">No alerts triggered.</td></tr>') +
            '</tbody></table></div>';
          document.getElementById("alertStatusSel").onchange = (e) => { alertStatusFilter = e.target.value; void safeRender(); };
        } else if (activeTab === "health") {
          const [h, cfg] = await Promise.all([apiGet("/health"), apiGet("/config")]);
          const live = h.live || {};
          const internal = h.internal || {};
          const heapPct = live.heapTotalBytes ? Math.round((live.heapUsedBytes / live.heapTotalBytes) * 100) : 0;
          const queuePct = internal.queueCapacity ? Math.round(((internal.queueSize || 0) / internal.queueCapacity) * 100) : 0;
          content.innerHTML =
            '<div class="grid">' +
              '<div class="card"><div class="card-label">Node.js Runtime</div><div class="card-val">' + esc(live.nodeVersion) + '</div><div class="card-sub">PID ' + (live.pid ?? "-") + ' · up ' + fmtUptime(live.uptimeSec) + '</div></div>' +
              '<div class="card"><div class="card-label">Heap Used</div><div class="card-val">' + fmtBytes(live.heapUsedBytes) + '</div><div class="card-sub">Total ' + fmtBytes(live.heapTotalBytes) + ' (' + heapPct + '%)</div>' + renderMeter(heapPct) + '</div>' +
              '<div class="card"><div class="card-label">Event Loop &amp; RSS</div><div class="card-val">' + (live.eventLoopLagMs ?? 0) + ' ms</div><div class="card-sub">RSS ' + fmtBytes(live.rssBytes) + '</div></div>' +
              '<div class="card"><div class="card-label">Telemetry Queue</div><div class="card-val">' + (internal.queueSize ?? 0) + ' / ' + (internal.queueCapacity ?? 0) + '</div><div class="card-sub">Dropped ' + (internal.droppedEvents ?? 0) + '</div>' + renderMeter(queuePct) + '</div>' +
            '</div>' +
            '<div class="panel"><h3>Sanitized Configuration</h3><pre>' + esc(JSON.stringify(cfg, null, 2)) + '</pre></div>';
        }
        markSynced(false);
      } catch (err) {
        if (err && err.message !== "Unauthorized") {
          setHealthDot("err");
          content.innerHTML = '<div class="panel" style="color:var(--err)">Failed to load telemetry: ' + esc(err.message) + '</div>';
        }
      }
    }

    async function safeRender() {
      if (renderInFlight) {
        renderQueued = true;
        return;
      }
      renderInFlight = true;
      try {
        await render();
        if (shouldAnimateTab) {
          shouldAnimateTab = false;
          const el = document.getElementById("content");
          if (el) {
            el.classList.remove("tab-enter");
            void el.offsetWidth;
            el.classList.add("tab-enter");
          }
        }
      } finally {
        renderInFlight = false;
        if (renderQueued) {
          renderQueued = false;
          void safeRender();
        }
      }
    }

    function switchTab(tabName) {
      activeTab = tabName;
      shouldAnimateTab = true;
      document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabName));
      void safeRender();
    }

    function updateSseBadge(label, state, flash) {
      const badge = document.getElementById("sseBadge");
      if (!badge) return;
      badge.textContent = label;
      badge.classList.toggle("paused", state === "paused");
      if (flash) {
        badge.classList.add("flash");
        setTimeout(() => badge.classList.remove("flash"), 420);
      }
    }

    function connectSse() {
      if (sseSource) {
        sseSource.close();
        sseSource = null;
      }
      if (!liveEnabled || typeof EventSource === "undefined") {
        setHealthDot("warn");
        updateSseBadge("SSE · PAUSED (" + sseEventCount + ")", "paused", false);
        return;
      }
      updateSseBadge("SSE · CONNECTING", "ok", false);
      const streamUrl = BASE + "/api/stream" + (apiKey ? "?apiKey=" + encodeURIComponent(apiKey) : "");
      const es = new EventSource(streamUrl);
      sseSource = es;

      es.addEventListener("connected", () => {
        const btn = document.getElementById("liveBtn");
        if (btn) btn.textContent = "● Live (SSE)";
        updateSseBadge("SSE · LIVE (" + sseEventCount + ")", "ok", true);
        setHealthDot("ok", true);
      });

      es.addEventListener("heartbeat", () => {
        if (!liveEnabled) return;
        sseEventCount += 1;
        updateSseBadge("SSE · LIVE (" + sseEventCount + ")", "ok", true);
      });

      es.addEventListener("update", () => {
        if (!liveEnabled) return;
        sseEventCount += 1;
        updateSseBadge("SSE · LIVE (" + sseEventCount + ")", "ok", true);
        markSynced(true);
        const activeEl = document.activeElement;
        if (activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "SELECT")) {
          return;
        }
        void safeRender();
      });

      es.onerror = () => {
        const btn = document.getElementById("liveBtn");
        if (btn && liveEnabled) btn.textContent = "○ Reconnecting...";
        updateSseBadge("SSE · RECONNECTING", "paused", false);
        setHealthDot("warn");
      };
    }

    const contentEl = document.getElementById("content");

    contentEl.addEventListener("click", (e) => {
      const pageBtn = e.target.closest("button[data-page-scope]");
      if (pageBtn) {
        const sc = pageBtn.dataset.pageScope;
        if (sc && pager[sc]) {
          pager[sc].page = Math.max(1, Number(pageBtn.dataset.pageVal || 1));
          void safeRender();
        }
        return;
      }
      const errBtn = e.target.closest("button[data-err-id]");
      if (errBtn) {
        void setErrorStatus(errBtn.dataset.errId, errBtn.dataset.errStatus);
        return;
      }
      const jumpBtn = e.target.closest("button[data-jump-tab]");
      if (jumpBtn) {
        switchTab(jumpBtn.dataset.jumpTab);
        return;
      }
      const traceBtn = e.target.closest("button[data-trace-jump]");
      if (traceBtn) {
        logTraceId = traceBtn.dataset.traceJump || "";
        pager.logs.page = 1;
        switchTab("logs");
        return;
      }
      const copyBtn = e.target.closest("button[data-copy-stack]");
      if (copyBtn && navigator.clipboard) {
        void navigator.clipboard.writeText(copyBtn.dataset.copyStack || "");
        const prev = copyBtn.textContent;
        copyBtn.textContent = "Copied";
        setTimeout(() => { copyBtn.textContent = prev; }, 1200);
      }
    });

    contentEl.addEventListener("change", (e) => {
      const limitSel = e.target.closest("select[data-limit-scope]");
      if (limitSel) {
        const sc = limitSel.dataset.limitScope;
        if (sc && pager[sc]) {
          pager[sc].limit = Math.max(1, Number(limitSel.value || 25));
          pager[sc].page = 1;
          void safeRender();
        }
      }
    });

    contentEl.addEventListener("mousemove", (e) => {
      const wrap = e.target.closest(".chart-wrap[data-chart-id]");
      if (!wrap) return;
      const chartId = wrap.dataset.chartId;
      const meta = chartRegistry[chartId];
      if (!meta || !meta.series.length) return;
      const rect = wrap.getBoundingClientRect();
      if (!rect.width) return;
      const relX = ((e.clientX - rect.left) / rect.width) * meta.w;
      const ratio = Math.max(0, Math.min(1, (relX - meta.padL) / Math.max(1, meta.plotW)));
      const idx = Math.round(ratio * (meta.series.length - 1));
      const pt = meta.series[idx];
      if (!pt) return;
      const gx = meta.series.length === 1 ? meta.padL + meta.plotW / 2 : meta.padL + (idx / (meta.series.length - 1)) * meta.plotW;
      const guide = document.getElementById(chartId + "-guide");
      if (guide) {
        guide.setAttribute("x1", gx.toFixed(1));
        guide.setAttribute("x2", gx.toFixed(1));
        guide.style.display = "block";
      }
      const readout = document.getElementById(chartId + "-readout");
      if (readout) {
        const vals = meta.lines.map((l) => l.label + ": " + Number(pt[l.key] || 0) + meta.suffix).join(" · ");
        readout.textContent = fmtTime(pt[meta.timeKey]) + " — " + vals;
      }
    });

    contentEl.addEventListener("mouseleave", (e) => {
      if (!e.target || typeof e.target.closest !== "function") return;
      const wrap = e.target.closest(".chart-wrap[data-chart-id]");
      if (!wrap) return;
      const guide = document.getElementById(wrap.dataset.chartId + "-guide");
      if (guide) guide.style.display = "none";
    }, true);

    document.getElementById("tabs").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-tab]");
      if (!btn) return;
      switchTab(btn.dataset.tab);
    });

    document.getElementById("liveBtn").addEventListener("click", () => {
      liveEnabled = !liveEnabled;
      const btn = document.getElementById("liveBtn");
      btn.classList.toggle("live-on", liveEnabled);
      btn.textContent = liveEnabled ? "● Live (SSE)" : "○ Paused";
      connectSse();
    });

    document.getElementById("refreshBtn").addEventListener("click", () => void safeRender());
    document.getElementById("projectSelect").addEventListener("change", () => {
      Object.keys(pager).forEach((k) => { pager[k].page = 1; });
      void safeRender();
    });
    document.getElementById("windowSelect").addEventListener("change", () => {
      Object.keys(pager).forEach((k) => { pager[k].page = 1; });
      void safeRender();
    });
    document.getElementById("saveKeyBtn").addEventListener("click", () => {
      apiKey = document.getElementById("apiKeyInput").value.trim();
      sessionStorage.setItem("nw_api_key", apiKey);
      connectSse();
      void safeRender();
    });

    document.addEventListener("keydown", (e) => {
      const tag = document.activeElement ? document.activeElement.tagName : "";
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "r" || e.key === "R") {
        void safeRender();
      } else if (e.key === "/") {
        const searchEl = document.getElementById("logSearchBox") || document.getElementById("reqPathBox") || document.getElementById("errSearchBox");
        if (searchEl) {
          e.preventDefault();
          searchEl.focus();
        }
      }
    });

    connectSse();
    void safeRender();
  </script>
</body>
</html>`;
}

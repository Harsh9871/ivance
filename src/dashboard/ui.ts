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
  <title>NodeWatch — ${escapedName}</title>
  <style>
    :root {
      --bg: #0b1120;
      --surface: #111827;
      --surface-2: #1e293b;
      --border: #263248;
      --text: #e2e8f0;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --ok: #22c55e;
      --warn: #f59e0b;
      --err: #ef4444;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      min-height: 100vh;
      display: flex;
      flex-direction: column;
    }
    header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 24px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
    }
    .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 18px; }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--ok); box-shadow: 0 0 8px var(--ok); }
    .controls { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    select, input, button {
      background: var(--surface-2);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 6px 10px;
      font-size: 13px;
    }
    button { cursor: pointer; }
    button:hover { border-color: var(--accent); }
    button.active { background: var(--accent); color: #0b1120; font-weight: 600; border-color: var(--accent); }
    nav {
      display: flex;
      gap: 8px;
      padding: 12px 24px;
      border-bottom: 1px solid var(--border);
      overflow-x: auto;
    }
    main { flex: 1; padding: 20px 24px; max-width: 1400px; width: 100%; margin: 0 auto; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 14px; margin-bottom: 20px; }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 14px 16px;
    }
    .card-label { font-size: 12px; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
    .card-val { font-size: 24px; font-weight: 700; margin-top: 6px; }
    .card-sub { font-size: 12px; color: var(--muted); margin-top: 4px; }
    .panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 16px;
      margin-bottom: 18px;
      overflow-x: auto;
    }
    .panel h3 { margin: 0 0 12px; font-size: 15px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--border); white-space: nowrap; }
    th { color: var(--muted); font-weight: 600; }
    .badge { padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; display: inline-block; }
    .b-ok { background: rgba(34,197,94,.15); color: var(--ok); }
    .b-warn { background: rgba(245,158,11,.15); color: var(--warn); }
    .b-err { background: rgba(239,68,68,.15); color: var(--err); }
    .chart-box { width: 100%; height: 180px; }
    pre {
      background: #070b14;
      padding: 10px;
      border-radius: 6px;
      overflow-x: auto;
      font-size: 12px;
      color: #cbd5e1;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .auth-banner {
      background: rgba(245,158,11,.12);
      border: 1px solid var(--warn);
      border-radius: 8px;
      padding: 12px 16px;
      margin-bottom: 16px;
      display: none;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    footer {
      text-align: center;
      padding: 14px 24px;
      border-top: 1px solid var(--border);
      color: var(--muted);
      font-size: 12px;
      background: var(--surface);
    }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <span class="dot" id="healthDot"></span>
      <span>NodeWatch</span>
      <span style="color:var(--muted);font-weight:400;font-size:13px" id="envBadge"></span>
    </div>
    <div class="controls">
      <select id="projectSelect" title="Project"></select>
      <select id="windowSelect" title="Time Range">
        <option value="900000">Last 15m</option>
        <option value="3600000" selected>Last 1h</option>
        <option value="86400000">Last 24h</option>
        <option value="604800000">Last 7d</option>
      </select>
      <button id="liveBtn" class="active" title="Toggle live Server-Sent Events stream">● Live (SSE)</button>
      <button id="refreshBtn">Refresh</button>
    </div>
  </header>

  <nav id="tabs">
    <button class="active" data-tab="overview">Overview</button>
    <button data-tab="requests">Requests</button>
    <button data-tab="logs">Logs</button>
    <button data-tab="errors">Errors</button>
    <button data-tab="databases">Databases</button>
    <button data-tab="server">Server</button>
    <button data-tab="jobs">Jobs</button>
    <button data-tab="analytics">Analytics</button>
    <button data-tab="custom">Custom Metrics</button>
    <button data-tab="security">Security</button>
    <button data-tab="alerts">Alerts</button>
    <button data-tab="health">System Health</button>
  </nav>

  <main>
    <div class="auth-banner" id="authBanner">
      <span>API Key required:</span>
      <input type="password" id="apiKeyInput" placeholder="Enter X-NodeWatch-Key" />
      <button id="saveKeyBtn">Unlock</button>
    </div>
    <div id="content">Loading telemetry...</div>
  </main>

  <footer>powered by node watch -Raithatha Harsh</footer>

  <script>
    const BASE = ${JSON.stringify(basePath)};
    let activeTab = "overview";
    let apiKey = sessionStorage.getItem("nw_api_key") || "";
    let logSearch = "";
    let logLevel = "";
    let funnelStepsInput = localStorage.getItem("nw_funnel_steps") || "/landing,signup,purchase";
    let liveEnabled = true;
    let sseSource = null;
    let renderInFlight = false;
    let renderQueued = false;

    function esc(s) {
      return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    }

    async function apiRequest(path, opts) {
      const headers = Object.assign({}, (opts && opts.headers) || {});
      if (apiKey) headers["x-nodewatch-key"] = apiKey;
      const res = await fetch(BASE + "/api" + path, Object.assign({}, opts, { headers }));
      if (res.status === 401) {
        document.getElementById("authBanner").style.display = "flex";
        throw new Error("Unauthorized");
      }
      document.getElementById("authBanner").style.display = "none";
      return res.json();
    }

    async function apiGet(path) {
      return apiRequest(path, { method: "GET" });
    }

    async function setErrorStatus(groupId, status) {
      await apiRequest("/errors/" + encodeURIComponent(groupId) + "/status", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      await render();
    }

    function fmtBytes(b) {
      if (!b && b !== 0) return "-";
      if (b < 1024) return b + " B";
      if (b < 1048576) return (b / 1024).toFixed(1) + " KB";
      return (b / 1048576).toFixed(1) + " MB";
    }

    function fmtTime(ts) {
      return new Date(ts).toLocaleTimeString();
    }

    function renderMultiLineSvg(series, lines) {
      if (!series || series.length === 0) return '<div style="color:var(--muted);font-size:13px">No historical samples in selected window.</div>';
      const w = 800, h = 160, pad = 20;
      const paths = lines.map((line) => {
        const maxVal = Math.max(100, ...series.map((s) => Number(s[line.key] || 0)));
        const pts = series.map((s, i) => {
          const x = series.length === 1 ? w / 2 : pad + (i / (series.length - 1)) * (w - pad * 2);
          const y = h - pad - (Number(s[line.key] || 0) / maxVal) * (h - pad * 2);
          return x.toFixed(1) + "," + y.toFixed(1);
        }).join(" ");
        return '<polyline fill="none" stroke="' + line.color + '" stroke-width="2.2" points="' + pts + '"/>';
      }).join("");
      return '<svg class="chart-box" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' + paths + '</svg>';
    }

    function renderSeriesSvg(series) {
      if (!series || series.length === 0) return '<div style="color:var(--muted);font-size:13px">No request time-series data in selected window.</div>';
      const w = 800, h = 160, pad = 20;
      const maxReq = Math.max(1, ...series.map((s) => s.requests));
      const pts = series.map((s, i) => {
        const x = series.length === 1 ? w / 2 : pad + (i / (series.length - 1)) * (w - pad * 2);
        const y = h - pad - (s.requests / maxReq) * (h - pad * 2);
        return x.toFixed(1) + "," + y.toFixed(1);
      }).join(" ");
      return '<svg class="chart-box" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
        '<polyline fill="none" stroke="#38bdf8" stroke-width="2.5" points="' + pts + '"/>' +
        '</svg>';
    }

    async function loadProjects() {
      const data = await apiGet("/projects");
      const sel = document.getElementById("projectSelect");
      const prev = sel.value;
      sel.innerHTML = (data.projects || []).map((p) =>
        '<option value="' + esc(p.id) + '">' + esc(p.name) + ' (' + esc(p.environment) + ')</option>'
      ).join("") || '<option value="">Default Project</option>';
      if (prev && Array.from(sel.options).some((o) => o.value === prev)) sel.value = prev;
    }

    async function render() {
      const content = document.getElementById("content");
      try {
        await loadProjects();
        const projectId = document.getElementById("projectSelect").value;
        const windowMs = Number(document.getElementById("windowSelect").value || 3600000);
        const from = Date.now() - windowMs;
        const q = "?projectId=" + encodeURIComponent(projectId) + "&from=" + from;

        if (activeTab === "overview") {
          const ov = await apiGet("/overview" + q);
          const m = ov.metrics || {};
          const h = ov.health?.live || {};
          document.getElementById("envBadge").textContent = ov.project ? (ov.project.name + " · " + ov.project.environment) : "";
          content.innerHTML =
            '<div class="grid">' +
              '<div class="card"><div class="card-label">Total Requests</div><div class="card-val">' + (m.totalRequests ?? 0) + '</div><div class="card-sub">' + (m.rpm ?? 0) + ' req/min</div></div>' +
              '<div class="card"><div class="card-label">Error Rate</div><div class="card-val">' + (m.errorRatePercent ?? 0) + '%</div><div class="card-sub">' + (m.errorRequests ?? 0) + ' 5xx responses</div></div>' +
              '<div class="card"><div class="card-label">Latency (p95 / p99)</div><div class="card-val">' + (m.p95DurationMs ?? 0) + ' ms</div><div class="card-sub">avg ' + (m.avgDurationMs ?? 0) + ' ms · p99 ' + (m.p99DurationMs ?? 0) + ' ms</div></div>' +
              '<div class="card"><div class="card-label">Process RSS / Lag</div><div class="card-val">' + fmtBytes(h.rssBytes) + '</div><div class="card-sub">EL lag ' + (h.eventLoopLagMs ?? 0) + ' ms · up ' + (h.uptimeSec ?? 0) + 's</div></div>' +
            '</div>' +
            '<div class="panel"><h3>Request Volume Over Time</h3>' + renderSeriesSvg(m.timeSeries) + '</div>' +
            '<div class="panel"><h3>Top Slow Routes</h3><table><thead><tr><th>Method</th><th>Route</th><th>Count</th><th>Avg (ms)</th><th>Max (ms)</th></tr></thead><tbody>' +
            ((m.topSlowRoutes || []).map((r) =>
              '<tr><td>' + esc(r.method) + '</td><td>' + esc(r.route) + '</td><td>' + r.count + '</td><td>' + r.avgDurationMs + '</td><td>' + r.maxDurationMs + '</td></tr>'
            ).join("") || '<tr><td colspan="5" style="color:var(--muted)">No routes recorded yet.</td></tr>') +
            '</tbody></table></div>';
        } else if (activeTab === "requests") {
          const data = await apiGet("/requests" + q + "&limit=100");
          content.innerHTML = '<div class="panel"><h3>Recent Requests (' + (data.total ?? 0) + ')</h3><table><thead><tr><th>Time</th><th>Method</th><th>Path</th><th>Status</th><th>Duration</th><th>Slow</th></tr></thead><tbody>' +
            ((data.items || []).map((r) => {
              const cls = r.statusCode >= 500 ? "b-err" : r.statusCode >= 400 ? "b-warn" : "b-ok";
              return '<tr><td>' + fmtTime(r.timestamp) + '</td><td>' + esc(r.method) + '</td><td>' + esc(r.route || r.path) + '</td><td><span class="badge ' + cls + '">' + r.statusCode + '</span></td><td>' + r.durationMs + ' ms</td><td>' + (r.isSlow ? '<span class="badge b-warn">SLOW</span>' : '-') + '</td></tr>';
            }).join("") || '<tr><td colspan="6" style="color:var(--muted)">No requests yet.</td></tr>') +
            '</tbody></table></div>';
        } else if (activeTab === "logs") {
          const lq = q + "&limit=100" + (logLevel ? "&level=" + encodeURIComponent(logLevel) : "") + (logSearch ? "&search=" + encodeURIComponent(logSearch) : "");
          const data = await apiGet("/logs" + lq);
          content.innerHTML =
            '<div class="panel" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">' +
              '<input id="logSearchBox" placeholder="Search logs..." value="' + esc(logSearch) + '" style="flex:1;min-width:180px" />' +
              '<select id="logLevelSel">' +
                '<option value="">All Levels</option>' +
                ['debug','info','warn','error','fatal'].map((lvl) => '<option value="' + lvl + '"' + (logLevel === lvl ? ' selected' : '') + '>' + lvl + '</option>').join('') +
              '</select>' +
              '<button id="logSearchBtn">Filter</button>' +
            '</div>' +
            '<div class="panel"><h3>Application Logs (' + (data.total ?? 0) + ')</h3><table><thead><tr><th>Time</th><th>Level</th><th>Message</th><th>Trace</th></tr></thead><tbody>' +
            ((data.items || []).map((l) => {
              const cls = l.level === "error" || l.level === "fatal" ? "b-err" : l.level === "warn" ? "b-warn" : "b-ok";
              return '<tr><td>' + fmtTime(l.timestamp) + '</td><td><span class="badge ' + cls + '">' + esc(l.level) + '</span></td><td style="white-space:normal">' + esc(l.message) + '</td><td>' + esc(l.traceId || "-") + '</td></tr>';
            }).join("") || '<tr><td colspan="4" style="color:var(--muted)">No logs recorded yet.</td></tr>') +
            '</tbody></table></div>';
          document.getElementById("logSearchBtn").onclick = () => {
            logSearch = document.getElementById("logSearchBox").value.trim();
            logLevel = document.getElementById("logLevelSel").value;
            void render();
          };
        } else if (activeTab === "errors") {
          const data = await apiGet("/errors" + q + "&limit=50");
          content.innerHTML = '<div class="panel"><h3>Grouped Errors (' + (data.total ?? 0) + ')</h3>' +
            ((data.items || []).map((e) =>
              '<div style="border-bottom:1px solid var(--border);padding:12px 0">' +
                '<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">' +
                  '<div><strong>' + esc(e.name) + ': ' + esc(e.message) + '</strong> <span class="badge ' + (e.status === "resolved" ? "b-ok" : "b-warn") + '">' + esc(e.status) + '</span></div>' +
                  '<div style="display:flex;gap:6px;align-items:center">' +
                    '<span class="badge b-err">' + e.occurrenceCount + 'x · Last ' + fmtTime(e.lastSeenAt) + '</span>' +
                    '<button data-err-id="' + esc(e.id) + '" data-err-status="resolved">Resolve</button>' +
                    '<button data-err-id="' + esc(e.id) + '" data-err-status="ignored">Ignore</button>' +
                    '<button data-err-id="' + esc(e.id) + '" data-err-status="open">Reopen</button>' +
                  '</div>' +
                '</div>' +
                (e.latestStackTrace ? '<pre>' + esc(e.latestStackTrace) + '</pre>' : '') +
              '</div>'
            ).join("") || '<div style="color:var(--muted)">No errors captured.</div>') +
            '</div>';
        } else if (activeTab === "databases") {
          const data = await apiGet("/databases" + q);
          content.innerHTML = '<div class="panel"><h3>Database Connections</h3><table><thead><tr><th>Connection</th><th>Type</th><th>Status</th><th>Latency</th><th>Active/Max</th><th>Size</th><th>Locks</th></tr></thead><tbody>' +
            ((data.metrics || []).map((d) => {
              const cls = d.status === "up" ? "b-ok" : "b-err";
              return '<tr><td>' + esc(d.connectionName) + '</td><td>' + esc(d.dbType) + '</td><td><span class="badge ' + cls + '">' + esc(d.status) + '</span></td><td>' + d.latencyMs + ' ms</td><td>' + (d.activeConnections ?? "-") + ' / ' + (d.maxConnections ?? "-") + '</td><td>' + fmtBytes(d.dbSizeBytes) + '</td><td>' + (d.activeLocks ?? "-") + '</td></tr>';
            }).join("") || '<tr><td colspan="7" style="color:var(--muted)">No database monitors configured.</td></tr>') +
            '</tbody></table></div>' +
            '<div class="panel"><h3>Recent Slow Queries</h3><table><thead><tr><th>Time</th><th>Connection</th><th>Duration</th><th>Fingerprint</th></tr></thead><tbody>' +
            ((data.slowQueries || []).map((qItem) =>
              '<tr><td>' + fmtTime(qItem.timestamp) + '</td><td>' + esc(qItem.connectionName) + '</td><td>' + qItem.durationMs + ' ms</td><td style="white-space:normal">' + esc(qItem.fingerprint) + '</td></tr>'
            ).join("") || '<tr><td colspan="4" style="color:var(--muted)">No slow queries recorded.</td></tr>') +
            '</tbody></table></div>';
        } else if (activeTab === "server") {
          const data = await apiGet("/server" + q);
          const s = data.latest;
          content.innerHTML = (s ?
            '<div class="grid">' +
              '<div class="card"><div class="card-label">CPU Usage</div><div class="card-val">' + s.cpuPercent + '%</div><div class="card-sub">Load ' + s.load1m + ' / ' + s.load5m + ' / ' + s.load15m + '</div></div>' +
              '<div class="card"><div class="card-label">Memory</div><div class="card-val">' + s.memPercent + '%</div><div class="card-sub">' + fmtBytes(s.memUsedBytes) + ' / ' + fmtBytes(s.memTotalBytes) + '</div></div>' +
              '<div class="card"><div class="card-label">Disk (' + esc(s.serverId) + ')</div><div class="card-val">' + s.diskPercent + '%</div><div class="card-sub">' + fmtBytes(s.diskUsedBytes) + ' / ' + fmtBytes(s.diskTotalBytes) + '</div></div>' +
              '<div class="card"><div class="card-label">Network I/O</div><div class="card-val">' + fmtBytes(s.netRxBytesSec) + '/s</div><div class="card-sub">TX ' + fmtBytes(s.netTxBytesSec) + '/s · Procs ' + s.processCount + '</div></div>' +
            '</div>' : '<div class="panel" style="color:var(--muted)">No server metrics collected yet. Enable monitoring.server: true or run nodewatch-agent.</div>') +
            '<div class="panel"><h3>CPU (Blue) &amp; Memory (Amber) History %</h3>' +
            renderMultiLineSvg(data.history, [{ key: "cpuPercent", color: "#38bdf8" }, { key: "memPercent", color: "#f59e0b" }]) +
            '</div>';
        } else if (activeTab === "jobs") {
          const data = await apiGet("/jobs" + q);
          content.innerHTML =
            '<div class="grid">' +
              '<div class="card"><div class="card-label">Completed</div><div class="card-val">' + (data.completed ?? 0) + '</div></div>' +
              '<div class="card"><div class="card-label">Failed</div><div class="card-val" style="color:var(--err)">' + (data.failed ?? 0) + '</div></div>' +
              '<div class="card"><div class="card-label">Pending / Active</div><div class="card-val">' + (data.pending ?? 0) + ' / ' + (data.active ?? 0) + '</div></div>' +
              '<div class="card"><div class="card-label">Avg Duration</div><div class="card-val">' + (data.avgDurationMs ?? 0) + ' ms</div></div>' +
            '</div>' +
            '<div class="panel"><h3>Recent Background Jobs</h3><table><thead><tr><th>Time</th><th>Queue</th><th>Job</th><th>Status</th><th>Attempts</th><th>Duration</th></tr></thead><tbody>' +
            ((data.recent || []).map((j) => {
              const cls = j.status === "failed" ? "b-err" : j.status === "completed" ? "b-ok" : "b-warn";
              return '<tr><td>' + fmtTime(j.timestamp) + '</td><td>' + esc(j.queueName) + '</td><td>' + esc(j.jobName) + '</td><td><span class="badge ' + cls + '">' + esc(j.status) + '</span></td><td>' + j.attempts + '</td><td>' + (j.durationMs ?? "-") + ' ms</td></tr>';
            }).join("") || '<tr><td colspan="6" style="color:var(--muted)">No jobs recorded yet.</td></tr>') +
            '</tbody></table></div>';
        } else if (activeTab === "analytics") {
          const data = await apiGet("/analytics" + q + "&steps=" + encodeURIComponent(funnelStepsInput));
          content.innerHTML =
            '<div class="grid">' +
              '<div class="card"><div class="card-label">Unique Visitors</div><div class="card-val">' + (data.uniqueVisitors ?? 0) + '</div></div>' +
              '<div class="card"><div class="card-label">Sessions</div><div class="card-val">' + (data.uniqueSessions ?? 0) + '</div><div class="card-sub">' + (data.pageviews ?? 0) + ' pageviews</div></div>' +
              '<div class="card"><div class="card-label">Conversions</div><div class="card-val">' + (data.conversions ?? 0) + '</div><div class="card-sub">' + (data.conversionRatePercent ?? 0) + '% session rate</div></div>' +
              '<div class="card"><div class="card-label">Custom Events</div><div class="card-val">' + (data.customEvents ?? 0) + '</div></div>' +
            '</div>' +
            '<div class="panel">' +
              '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:12px">' +
                '<h3 style="margin:0">Conversion Funnel</h3>' +
                '<input id="funnelInput" value="' + esc(funnelStepsInput) + '" style="flex:1;min-width:220px" placeholder="step1,step2,step3" />' +
                '<button id="funnelApplyBtn">Apply Steps</button>' +
              '</div>' +
              ((data.funnel || []).map((f) =>
                '<div style="margin:8px 0">' +
                  '<div style="display:flex;justify-content:space-between;font-size:13px"><span>' + esc(f.step) + '</span><span>' + f.sessions + ' sessions (' + f.conversionPercent + '%)</span></div>' +
                  '<div style="background:var(--surface-2);height:10px;border-radius:6px;overflow:hidden;margin-top:4px"><div style="background:var(--accent);height:100%;width:' + f.conversionPercent + '%"></div></div>' +
                '</div>'
              ).join("") || '<div style="color:var(--muted)">No funnel steps configured.</div>') +
            '</div>' +
            '<div class="panel"><h3>Top Events</h3><table><thead><tr><th>Event</th><th>Type</th><th>Count</th><th>Total Value</th></tr></thead><tbody>' +
            ((data.topEvents || []).map((ev) =>
              '<tr><td>' + esc(ev.eventName) + '</td><td>' + esc(ev.eventType) + '</td><td>' + ev.count + '</td><td>' + ev.totalValue + '</td></tr>'
            ).join("") || '<tr><td colspan="4" style="color:var(--muted)">No analytics events yet.</td></tr>') +
            '</tbody></table></div>';
          document.getElementById("funnelApplyBtn").onclick = () => {
            funnelStepsInput = document.getElementById("funnelInput").value.trim();
            localStorage.setItem("nw_funnel_steps", funnelStepsInput);
            void render();
          };
        } else if (activeTab === "custom") {
          const data = await apiGet("/custom-metrics" + q);
          content.innerHTML =
            '<div class="panel"><h3>Custom Metrics Summary</h3><table><thead><tr><th>Metric</th><th>Type</th><th>Count</th><th>Sum</th><th>Latest</th><th>Avg (Min / Max)</th></tr></thead><tbody>' +
            ((data.series || []).map((m) =>
              '<tr><td>' + esc(m.name) + '</td><td>' + esc(m.metricType) + '</td><td>' + m.count + '</td><td>' + m.sum + '</td><td>' + m.latest + '</td><td>' + m.avg + ' (' + m.min + ' / ' + m.max + ')</td></tr>'
            ).join("") || '<tr><td colspan="6" style="color:var(--muted)">No custom metrics recorded yet.</td></tr>') +
            '</tbody></table></div>';
        } else if (activeTab === "security") {
          const data = await apiGet("/security" + q);
          content.innerHTML =
            '<div class="panel"><h3>Security &amp; Audit Events</h3><table><thead><tr><th>Time</th><th>Type</th><th>Severity</th><th>Actor</th><th>Path</th><th>Details</th></tr></thead><tbody>' +
            ((data.events || []).map((s) => {
              const cls = s.severity === "critical" || s.severity === "high" ? "b-err" : s.severity === "medium" ? "b-warn" : "b-ok";
              return '<tr><td>' + fmtTime(s.timestamp) + '</td><td>' + esc(s.eventType) + '</td><td><span class="badge ' + cls + '">' + esc(s.severity) + '</span></td><td>' + esc(s.actor || "-") + '</td><td>' + esc(s.path || "-") + '</td><td style="white-space:normal">' + esc(s.details ? JSON.stringify(s.details) : "-") + '</td></tr>';
            }).join("") || '<tr><td colspan="6" style="color:var(--muted)">No security events recorded.</td></tr>') +
            '</tbody></table></div>';
        } else if (activeTab === "alerts") {
          const data = await apiGet("/alerts" + q);
          content.innerHTML = '<div class="panel"><h3>Alerts History</h3><table><thead><tr><th>Fired</th><th>Rule</th><th>Severity</th><th>Metric</th><th>Status</th><th>Message</th></tr></thead><tbody>' +
            ((data.alerts || []).map((a) => {
              const cls = a.status === "resolved" ? "b-ok" : a.severity === "critical" ? "b-err" : "b-warn";
              return '<tr><td>' + fmtTime(a.firedAt) + '</td><td>' + esc(a.ruleName) + '</td><td>' + esc(a.severity) + '</td><td>' + a.value + ' / ' + a.threshold + '</td><td><span class="badge ' + cls + '">' + esc(a.status) + '</span></td><td style="white-space:normal">' + esc(a.message) + '</td></tr>';
            }).join("") || '<tr><td colspan="6" style="color:var(--muted)">No alerts triggered.</td></tr>') +
            '</tbody></table></div>';
        } else if (activeTab === "health") {
          const h = await apiGet("/health");
          const cfg = await apiGet("/config");
          content.innerHTML =
            '<div class="grid">' +
              '<div class="card"><div class="card-label">Node.js</div><div class="card-val">' + esc(h.live?.nodeVersion) + '</div><div class="card-sub">PID ' + (h.live?.pid ?? "-") + '</div></div>' +
              '<div class="card"><div class="card-label">Heap Used</div><div class="card-val">' + fmtBytes(h.live?.heapUsedBytes) + '</div><div class="card-sub">Total ' + fmtBytes(h.live?.heapTotalBytes) + '</div></div>' +
              '<div class="card"><div class="card-label">Queue Size</div><div class="card-val">' + (h.internal?.queueSize ?? 0) + ' / ' + (h.internal?.queueCapacity ?? 0) + '</div><div class="card-sub">Dropped ' + (h.internal?.droppedEvents ?? 0) + '</div></div>' +
            '</div>' +
            '<div class="panel"><h3>Sanitized Configuration</h3><pre>' + esc(JSON.stringify(cfg, null, 2)) + '</pre></div>';
        }
      } catch (err) {
        if (err && err.message !== "Unauthorized") {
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
      } finally {
        renderInFlight = false;
        if (renderQueued) {
          renderQueued = false;
          void safeRender();
        }
      }
    }

    function connectSse() {
      if (sseSource) {
        sseSource.close();
        sseSource = null;
      }
      if (!liveEnabled || typeof EventSource === "undefined") {
        return;
      }
      const streamUrl = BASE + "/api/stream" + (apiKey ? "?apiKey=" + encodeURIComponent(apiKey) : "");
      const es = new EventSource(streamUrl);
      sseSource = es;

      es.addEventListener("connected", () => {
        const btn = document.getElementById("liveBtn");
        if (btn) btn.textContent = "● Live (SSE)";
      });

      es.addEventListener("update", () => {
        if (!liveEnabled) return;
        const activeEl = document.activeElement;
        if (activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "SELECT")) {
          return;
        }
        void safeRender();
      });

      es.onerror = () => {
        const btn = document.getElementById("liveBtn");
        if (btn && liveEnabled) btn.textContent = "○ Reconnecting...";
      };
    }

    document.getElementById("content").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-err-id]");
      if (!btn) return;
      void setErrorStatus(btn.dataset.errId, btn.dataset.errStatus);
    });

    document.getElementById("tabs").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-tab]");
      if (!btn) return;
      activeTab = btn.dataset.tab;
      document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b === btn));
      void safeRender();
    });

    document.getElementById("liveBtn").addEventListener("click", () => {
      liveEnabled = !liveEnabled;
      const btn = document.getElementById("liveBtn");
      btn.classList.toggle("active", liveEnabled);
      btn.textContent = liveEnabled ? "● Live (SSE)" : "○ Paused";
      connectSse();
    });

    document.getElementById("refreshBtn").addEventListener("click", () => void safeRender());
    document.getElementById("projectSelect").addEventListener("change", () => void safeRender());
    document.getElementById("windowSelect").addEventListener("change", () => void safeRender());
    document.getElementById("saveKeyBtn").addEventListener("click", () => {
      apiKey = document.getElementById("apiKeyInput").value.trim();
      sessionStorage.setItem("nw_api_key", apiKey);
      connectSse();
      void safeRender();
    });

    connectSse();
    void safeRender();
  </script>
</body>
</html>`;
}

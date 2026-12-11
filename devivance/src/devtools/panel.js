import {
  autoDiscoverBackend,
  buildAuthHeaders,
  escHtml,
  extractElementHintsScript,
  fetchApi,
  fmtMs,
  fmtTime,
  loadSettings,
  normalizeBaseUrl,
  probeHandshake,
  saveSettings,
} from "../shared/client.js";

const runtimeBadge = document.getElementById("runtimeBadge");
const sseBadge = document.getElementById("sseBadge");
const inspectElBtn = document.getElementById("inspectElBtn");
const autoDetectBtn = document.getElementById("autoDetectBtn");
const refreshAllBtn = document.getElementById("refreshAllBtn");
const baseUrlInput = document.getElementById("baseUrlInput");
const secretInput = document.getElementById("secretInput");
const connectBtn = document.getElementById("connectBtn");
const tabBar = document.getElementById("tabBar");
const mainTitle = document.getElementById("mainTitle");
const mainCount = document.getElementById("mainCount");
const mainContent = document.getElementById("mainContent");
const detailPill = document.getElementById("detailPill");
const detailContent = document.getElementById("detailContent");
const footerProject = document.getElementById("footerProject");

const state = {
  baseUrl: "",
  secret: "",
  handshake: null,
  tab: "traces",
  browserTraces: [],
  backendRequests: [],
  backendLogs: [],
  backendErrors: [],
  backendDatabases: null,
  selectedTraceId: null,
  element: null,
  sseSource: null,
};

function getHeader(headers, name) {
  const target = name.toLowerCase();
  const h = (headers || []).find((x) => String(x.name || "").toLowerCase() === target);
  return h ? h.value : "";
}

function updateBadges() {
  const hs = state.handshake;
  if (!hs) {
    runtimeBadge.className = "pill warn";
    runtimeBadge.textContent = "Disconnected";
    footerProject.textContent = "--";
    return;
  }
  if (hs.authRequired && !hs.authenticated) {
    runtimeBadge.className = "pill warn";
    runtimeBadge.textContent = `${hs.runtime} · Secret Required`;
    footerProject.textContent = `${hs.appName} (${hs.secretEnvVar})`;
    return;
  }
  runtimeBadge.className = "pill ok";
  runtimeBadge.textContent = `${hs.runtime} v${hs.version} · ${hs.appName}`;
  footerProject.textContent = `${hs.projectId} · ${hs.environment}`;
}

function closeSse() {
  if (state.sseSource) {
    state.sseSource.close();
    state.sseSource = null;
  }
  sseBadge.className = "pill";
  sseBadge.textContent = "Idle";
}

function connectSse() {
  closeSse();
  const hs = state.handshake;
  if (!hs || (hs.authRequired && !hs.authenticated) || typeof EventSource === "undefined") {
    return;
  }
  const streamUrl = state.secret
    ? `${state.baseUrl}/api/stream?secret=${encodeURIComponent(state.secret)}`
    : `${state.baseUrl}/api/stream`;
  const es = new EventSource(streamUrl);
  state.sseSource = es;

  es.addEventListener("connected", () => {
    sseBadge.className = "pill ok";
    sseBadge.textContent = "SSE Live";
  });
  es.addEventListener("heartbeat", () => {
    sseBadge.className = "pill ok";
    sseBadge.textContent = "SSE Live";
  });
  es.addEventListener("update", () => {
    void loadBackendData();
  });
  es.onerror = () => {
    sseBadge.className = "pill warn";
    sseBadge.textContent = "SSE Reconnecting";
  };
}

async function getInspectedPageUrl() {
  if (!chrome.devtools?.inspectedWindow?.eval) return "";
  return new Promise((resolve) => {
    chrome.devtools.inspectedWindow.eval("window.location.href", (val) => resolve(typeof val === "string" ? val : ""));
  });
}

async function connectBackend({ discoverIfMissing = true } = {}) {
  const cleanUrl = normalizeBaseUrl(baseUrlInput.value || state.baseUrl);
  const secret = (secretInput.value ?? state.secret ?? "").trim();
  state.secret = secret;

  let hs = cleanUrl ? await probeHandshake(cleanUrl, secret) : null;
  if (!hs && discoverIfMissing) {
    const pageUrl = await getInspectedPageUrl();
    hs = await autoDiscoverBackend(pageUrl, secret, cleanUrl);
  }
  state.handshake = hs;
  if (hs) {
    state.baseUrl = hs.baseUrl;
    baseUrlInput.value = hs.baseUrl;
    await saveSettings({ baseUrl: hs.baseUrl, secret });
  }
  updateBadges();

  if (hs && (!hs.authRequired || hs.authenticated)) {
    connectSse();
    await loadBackendData();
  } else {
    closeSse();
    renderMainPane();
  }
}

async function loadBackendData() {
  const hs = state.handshake;
  if (!hs || (hs.authRequired && !hs.authenticated)) return;
  try {
    const [reqData, logData, errData, dbData] = await Promise.all([
      fetchApi(state.baseUrl, state.secret, "/api/requests?limit=40"),
      fetchApi(state.baseUrl, state.secret, "/api/logs?limit=40"),
      fetchApi(state.baseUrl, state.secret, "/api/errors?limit=25"),
      fetchApi(state.baseUrl, state.secret, "/api/databases?limit=30"),
    ]);
    state.backendRequests = reqData.items || [];
    state.backendLogs = logData.items || [];
    state.backendErrors = errData.items || [];
    state.backendDatabases = dbData || null;
  } catch (err) {
    if (err.status === 401 && state.handshake) {
      state.handshake.authenticated = false;
      updateBadges();
      closeSse();
    }
  }
  renderMainPane();
}

async function openTrace(traceId) {
  if (!traceId || !state.baseUrl) return;
  state.selectedTraceId = traceId;
  renderMainPane();

  detailPill.className = "pill accent";
  detailPill.textContent = traceId.slice(0, 12);
  detailContent.innerHTML = `<span class="muted">Fetching trace <span class="mono">${escHtml(traceId)}</span>...</span>`;

  try {
    const data = await fetchApi(state.baseUrl, state.secret, `/api/traces/${encodeURIComponent(traceId)}`);
    const req = data.request;
    const queries = data.dbQueries || [];
    const logs = data.logs || [];
    const errors = data.errors || [];

    detailContent.innerHTML = `
      <div style="margin-bottom:10px;">
        <div class="kv"><span class="muted">Runtime</span><span class="pill accent">${escHtml(data.runtime)}</span></div>
        <div class="kv"><span class="muted">Trace ID</span><span class="mono">${escHtml(traceId)}</span></div>
        ${
          req
            ? `<div class="kv"><span class="muted">Route</span><span class="mono">${escHtml(req.method)} ${escHtml(req.path)}</span></div>
               <div class="kv"><span class="muted">Status / Duration</span><span class="pill ${req.statusCode >= 500 ? "err" : req.statusCode >= 400 ? "warn" : "ok"}">${req.statusCode} · ${fmtMs(req.durationMs)}</span></div>`
            : `<div class="muted" style="padding:4px 0;">Request queued (not yet flushed or sampled out).</div>`
        }
      </div>

      <div style="font-weight:700; color:var(--muted); margin: 8px 0 4px;">DB Queries (${queries.length})</div>
      ${
        queries.length
          ? queries
              .map(
                (q) => `<div class="kv"><span class="mono">${escHtml(q.connectionName)}: ${escHtml(q.fingerprint)}</span><span class="pill ${q.ok === false ? "err" : q.slow ? "warn" : "ok"}">${fmtMs(q.durationMs)}</span></div>`
              )
              .join("")
          : `<div class="dim">No database queries recorded for this trace.</div>`
      }

      <div style="font-weight:700; color:var(--muted); margin: 10px 0 4px;">Logs (${logs.length})</div>
      ${
        logs.length
          ? logs
              .map(
                (l) => `<div class="kv"><span>[${escHtml(l.level)}] ${escHtml(l.message)}</span><span class="dim">${fmtTime(l.timestamp)}</span></div>`
              )
              .join("")
          : `<div class="dim">No logs recorded for this trace.</div>`
      }

      ${
        errors.length
          ? `<div style="font-weight:700; color:var(--err); margin: 10px 0 4px;">Errors (${errors.length})</div>` +
            errors.map((e) => `<pre>${escHtml(e.stackTrace || "Captured error")}</pre>`).join("")
          : ""
      }
    `;
  } catch (err) {
    detailContent.innerHTML = `<span style="color:var(--err);">${escHtml(err.message)}</span>`;
  }
}

function renderMainPane() {
  const hs = state.handshake;
  if (!hs) {
    mainTitle.textContent = "Connect to Nodivance or Pyivance";
    mainCount.textContent = "--";
    mainContent.innerHTML = `<div class="muted">No active backend detected. Start your Node.js (<span class="mono">/_nodewatch</span>) or Python (<span class="mono">/_pyivance</span>) server and click <strong>Auto-Detect</strong>.</div>`;
    return;
  }
  if (hs.authRequired && !hs.authenticated) {
    mainTitle.textContent = "Authentication Required";
    mainCount.textContent = "Locked";
    mainContent.innerHTML = `<div class="muted">Backend <span class="mono">${escHtml(hs.baseUrl)}</span> requires <span class="mono">${escHtml(hs.secretEnvVar)}</span> from your <span class="mono">.env</span>. Enter it above and click <strong>Connect</strong>.</div>`;
    return;
  }

  if (state.tab === "traces") {
    mainTitle.textContent = "Live Browser <-> Backend Traces";
    const merged = new Map();
    for (const b of state.browserTraces) {
      merged.set(b.traceId, b);
    }
    for (const r of state.backendRequests) {
      if (r.traceId && !merged.has(r.traceId)) {
        merged.set(r.traceId, {
          traceId: r.traceId,
          method: r.method,
          path: r.path,
          status: r.statusCode,
          durationMs: r.durationMs,
          runtime: hs.runtime,
          ts: r.timestamp,
          source: "backend",
        });
      }
    }
    const rows = Array.from(merged.values()).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    mainCount.textContent = `${rows.length}`;
    if (!rows.length) {
      mainContent.innerHTML = `<div class="dim">Reload or interact with your app while DevTools is open. Responses carrying <span class="mono">X-Ivance-Trace-Id</span> appear live.</div>`;
      return;
    }
    mainContent.innerHTML = `<table><thead><tr><th>Req</th><th>Status</th><th>Latency</th><th>Source</th></tr></thead><tbody>
      ${rows
        .map(
          (r) => `<tr class="clickable ${state.selectedTraceId === r.traceId ? "selected" : ""}" data-trace-id="${escHtml(r.traceId)}">
            <td class="mono"><strong>${escHtml(r.method)}</strong> ${escHtml(r.path)}</td>
            <td><span class="pill ${r.status >= 500 ? "err" : r.status >= 400 ? "warn" : "ok"}">${r.status}</span></td>
            <td class="mono">${fmtMs(r.durationMs)}</td>
            <td class="muted">${escHtml(r.source || "chrome")}</td>
          </tr>`
        )
        .join("")}
    </tbody></table>`;
    return;
  }

  if (state.tab === "requests") {
    mainTitle.textContent = "Backend HTTP Requests";
    mainCount.textContent = `${state.backendRequests.length}`;
    mainContent.innerHTML = state.backendRequests.length
      ? `<table><thead><tr><th>Method &amp; Path</th><th>Status</th><th>Time</th><th>Trace</th></tr></thead><tbody>
        ${state.backendRequests
          .map(
            (r) => `<tr class="clickable ${r.traceId && state.selectedTraceId === r.traceId ? "selected" : ""}" data-trace-id="${escHtml(r.traceId || "")}">
              <td class="mono"><strong>${escHtml(r.method)}</strong> ${escHtml(r.path)}</td>
              <td><span class="pill ${r.statusCode >= 500 ? "err" : r.statusCode >= 400 ? "warn" : "ok"}">${r.statusCode}</span></td>
              <td class="mono">${fmtMs(r.durationMs)}</td>
              <td class="dim mono">${r.traceId ? escHtml(r.traceId.slice(0, 8)) : "--"}</td>
            </tr>`
          )
          .join("")}
      </tbody></table>`
      : `<div class="dim">No requests recorded yet.</div>`;
    return;
  }

  if (state.tab === "logs") {
    mainTitle.textContent = "Application Logs";
    mainCount.textContent = `${state.backendLogs.length}`;
    mainContent.innerHTML = state.backendLogs.length
      ? `<table><thead><tr><th>Level</th><th>Message</th><th>Trace</th></tr></thead><tbody>
        ${state.backendLogs
          .map(
            (l) => `<tr class="${l.traceId ? "clickable" : ""}" data-trace-id="${escHtml(l.traceId || "")}">
              <td><span class="pill ${l.level === "error" || l.level === "fatal" ? "err" : l.level === "warn" ? "warn" : "accent"}">${escHtml(l.level)}</span></td>
              <td>${escHtml(l.message)}</td>
              <td class="dim mono">${l.traceId ? escHtml(l.traceId.slice(0, 8)) : "--"}</td>
            </tr>`
          )
          .join("")}
      </tbody></table>`
      : `<div class="dim">No logs yet.</div>`;
    return;
  }

  if (state.tab === "errors") {
    mainTitle.textContent = "Error Groups";
    mainCount.textContent = `${state.backendErrors.length}`;
    mainContent.innerHTML = state.backendErrors.length
      ? state.backendErrors
          .map(
            (e) => `<div class="card" style="margin-bottom:8px;">
              <div style="display:flex; justify-content:space-between; gap:8px;">
                <strong>${escHtml(e.name)}: ${escHtml(e.message)}</strong>
                <span class="pill err">x${e.occurrenceCount}</span>
              </div>
              ${e.latestStackTrace ? `<pre>${escHtml(e.latestStackTrace)}</pre>` : ""}
            </div>`
          )
          .join("")
      : `<div class="dim">Zero error groups recorded.</div>`;
    return;
  }

  if (state.tab === "databases") {
    const db = state.backendDatabases;
    const metrics = db?.metrics || [];
    const queryLogs = db?.queryLogs || [];
    mainTitle.textContent = "Database Health & Query Log";
    mainCount.textContent = `${queryLogs.length} queries`;
    mainContent.innerHTML = `
      ${metrics
        .map(
          (m) => `<div class="kv"><span><strong>${escHtml(m.connectionName)}</strong> (${escHtml(m.dbType)})</span><span class="pill ${m.status === "up" ? "ok" : "err"}">${escHtml(m.status)} · ${fmtMs(m.latencyMs)}</span></div>`
        )
        .join("")}
      <div style="margin-top:10px;">
      ${
        queryLogs.length
          ? `<table><thead><tr><th>Conn</th><th>SQL Fingerprint</th><th>Duration</th></tr></thead><tbody>
              ${queryLogs
                .map(
                  (q) => `<tr class="${q.traceId ? "clickable" : ""}" data-trace-id="${escHtml(q.traceId || "")}">
                    <td class="mono">${escHtml(q.connectionName)}</td>
                    <td class="mono">${escHtml(q.fingerprint)}</td>
                    <td><span class="pill ${q.ok === false ? "err" : q.slow ? "warn" : "ok"}">${fmtMs(q.durationMs)}</span></td>
                  </tr>`
                )
                .join("")}
            </tbody></table>`
          : `<div class="dim">No database queries logged yet.</div>`
      }
      </div>
    `;
    return;
  }

  if (state.tab === "element") {
    const el = state.element;
    mainTitle.textContent = "Inspected Chrome Element ($0)";
    mainCount.textContent = el ? el.tag : "--";
    if (!el) {
      mainContent.innerHTML = `<div class="muted">Inspect an element in Chrome <strong>Elements</strong> tab, then click <strong>Sync $0 Element</strong>.</div>`;
      return;
    }
    const matching = state.backendRequests.filter(
      (r) => (el.routeHints || []).some((h) => r.path?.includes(h)) || r.path === el.pagePath
    );
    mainContent.innerHTML = `
      <div class="kv"><span class="muted">Selector</span><span class="mono">${escHtml(el.selector)}</span></div>
      ${el.text ? `<div class="kv"><span class="muted">Text</span><span>${escHtml(el.text)}</span></div>` : ""}
      <div class="kv"><span class="muted">Page Path</span><span class="mono">${escHtml(el.pagePath)}</span></div>
      <div class="kv"><span class="muted">Route Hints</span><span class="mono">${escHtml((el.routeHints || []).join(", ") || "none")}</span></div>
      <div style="margin-top:10px; font-weight:700; color:var(--muted);">Matching Backend Requests (${matching.length})</div>
      ${
        matching.length
          ? `<table><tbody>${matching
              .map(
                (r) => `<tr class="${r.traceId ? "clickable" : ""}" data-trace-id="${escHtml(r.traceId || "")}">
                  <td class="mono">${escHtml(r.method)} ${escHtml(r.path)}</td>
                  <td><span class="pill ${r.statusCode >= 400 ? "warn" : "ok"}">${r.statusCode} · ${fmtMs(r.durationMs)}</span></td>
                </tr>`
              )
              .join("")}</tbody></table>`
          : `<div class="dim">No requests matched those hints yet.</div>`
      }
    `;
  }
}

function syncInspectedElement() {
  if (!chrome.devtools?.inspectedWindow?.eval) return;
  chrome.devtools.inspectedWindow.eval(extractElementHintsScript(), (res) => {
    state.element = res || null;
    if (state.tab === "element") renderMainPane();
  });
}

tabBar.addEventListener("click", (ev) => {
  const btn = ev.target.closest("[data-tab]");
  if (!btn) return;
  state.tab = btn.getAttribute("data-tab");
  for (const el of tabBar.querySelectorAll(".tab-btn")) {
    el.classList.toggle("active", el === btn);
  }
  renderMainPane();
});

mainContent.addEventListener("click", (ev) => {
  const row = ev.target.closest("[data-trace-id]");
  if (!row) return;
  const tid = row.getAttribute("data-trace-id");
  if (tid) void openTrace(tid);
});

connectBtn.addEventListener("click", () => void connectBackend({ discoverIfMissing: false }));
autoDetectBtn.addEventListener("click", () => {
  baseUrlInput.value = "";
  void connectBackend({ discoverIfMissing: true });
});
refreshAllBtn.addEventListener("click", () => void loadBackendData());
inspectElBtn.addEventListener("click", () => {
  syncInspectedElement();
  state.tab = "element";
  for (const el of tabBar.querySelectorAll(".tab-btn")) {
    el.classList.toggle("active", el.getAttribute("data-tab") === "element");
  }
  renderMainPane();
});

if (chrome.devtools?.panels?.elements?.onSelectionChanged) {
  chrome.devtools.panels.elements.onSelectionChanged.addListener(() => {
    syncInspectedElement();
  });
}

if (chrome.devtools?.network?.onRequestFinished) {
  chrome.devtools.network.onRequestFinished.addListener((entry) => {
    const headers = entry?.response?.headers || [];
    const traceId = getHeader(headers, "x-ivance-trace-id");
    if (!traceId) return;
    let pathname = entry.request?.url || "/";
    try {
      const u = new URL(pathname);
      pathname = `${u.pathname}${u.search}`;
    } catch {
      // keep raw
    }
    state.browserTraces.unshift({
      traceId,
      method: entry.request?.method || "GET",
      path: pathname,
      status: entry.response?.status || 200,
      durationMs: entry.time || 0,
      runtime: getHeader(headers, "x-ivance-runtime") || state.handshake?.runtime || "ivance",
      ts: Date.now(),
      source: "chrome",
    });
    if (state.browserTraces.length > 100) state.browserTraces.length = 100;
    if (state.tab === "traces") renderMainPane();
  });
}

async function init() {
  const settings = await loadSettings();
  state.baseUrl = settings.baseUrl || "";
  state.secret = settings.secret || "";
  baseUrlInput.value = state.baseUrl;
  secretInput.value = state.secret;
  syncInspectedElement();
  await connectBackend({ discoverIfMissing: true });
}

void init();

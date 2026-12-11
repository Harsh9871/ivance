import {
  autoDiscoverBackend,
  escHtml,
  extractElementHintsScript,
  fetchApi,
  fmtMs,
  loadSettings,
  probeHandshake,
  saveSettings,
} from "../shared/client.js";

const connPill = document.getElementById("connPill");
const elBox = document.getElementById("elBox");
const reqList = document.getElementById("reqList");
const refreshBtn = document.getElementById("refreshBtn");
const traceDetailCard = document.getElementById("traceDetailCard");
const traceRuntime = document.getElementById("traceRuntime");
const traceDetailBody = document.getElementById("traceDetailBody");

const state = {
  baseUrl: "",
  secret: "",
  handshake: null,
  element: null,
  networkTraces: [], // captured { traceId, runtime, method, url, path, status, durationMs, ts }
  selectedTraceId: null,
};

function getHeaderValue(headers, name) {
  const lower = name.toLowerCase();
  const hit = (headers || []).find((h) => String(h.name || "").toLowerCase() === lower);
  return hit ? hit.value : "";
}

async function inspectCurrentElement() {
  if (!chrome.devtools?.inspectedWindow?.eval) return;
  chrome.devtools.inspectedWindow.eval(extractElementHintsScript(), (res, err) => {
    if (err || !res) {
      elBox.innerHTML = `<span class="dim">No DOM element selected ($0).</span>`;
      state.element = null;
      return;
    }
    state.element = res;
    const hintsHtml = (res.routeHints || []).length
      ? res.routeHints.map((r) => `<span class="pill accent mono">${escHtml(r)}</span>`).join(" ")
      : `<span class="dim">No explicit action/href route attribute</span>`;

    elBox.innerHTML = `
      <div class="kv"><span class="muted">Element</span><span class="mono">${escHtml(res.selector)}</span></div>
      ${res.text ? `<div class="kv"><span class="muted">Label</span><span>${escHtml(res.text)}</span></div>` : ""}
      <div class="kv"><span class="muted">Page</span><span class="mono">${escHtml(res.pagePath)}</span></div>
      <div style="margin-top:6px; display:flex; flex-wrap:wrap; gap:4px;">${hintsHtml}</div>
    `;
    void refreshMatches();
  });
}

async function ensureBackend() {
  const settings = await loadSettings();
  state.secret = settings.secret || "";
  state.baseUrl = settings.baseUrl || "";

  let hs = state.baseUrl ? await probeHandshake(state.baseUrl, state.secret) : null;
  if (!hs && chrome.devtools?.inspectedWindow?.eval) {
    const pageUrl = await new Promise((resolve) => {
      chrome.devtools.inspectedWindow.eval("window.location.href", (val) => resolve(typeof val === "string" ? val : ""));
    });
    hs = await autoDiscoverBackend(pageUrl, state.secret, state.baseUrl);
    if (hs) {
      state.baseUrl = hs.baseUrl;
      await saveSettings({ baseUrl: hs.baseUrl });
    }
  }
  state.handshake = hs;

  if (!hs) {
    connPill.className = "pill warn";
    connPill.textContent = "Offline";
    return false;
  }
  if (hs.authRequired && !hs.authenticated) {
    connPill.className = "pill warn";
    connPill.textContent = "Locked (.env secret)";
    return false;
  }
  connPill.className = "pill ok";
  connPill.textContent = hs.runtime;
  return true;
}

async function loadTraceDetail(traceId) {
  if (!state.baseUrl || !traceId) return;
  state.selectedTraceId = traceId;
  renderTraceList();

  traceDetailCard.style.display = "block";
  traceDetailBody.innerHTML = `<span class="muted">Loading backend trace <span class="mono">${escHtml(traceId)}</span>...</span>`;
  try {
    const data = await fetchApi(state.baseUrl, state.secret, `/api/traces/${encodeURIComponent(traceId)}`);
    traceRuntime.textContent = data.runtime || state.handshake?.runtime || "ivance";
    const req = data.request;
    const sqlHtml = (data.dbQueries || []).length
      ? data.dbQueries
          .map(
            (q) => `<div class="kv"><span class="mono">${escHtml(q.connectionName)}: ${escHtml(q.fingerprint)}</span><span class="pill ${q.ok === false ? "err" : q.slow ? "warn" : "ok"}">${fmtMs(q.durationMs)}</span></div>`
          )
          .join("")
      : `<div class="dim">No SQL queries tied to this trace.</div>`;
    const logsHtml = (data.logs || []).length
      ? data.logs.map((l) => `<div class="kv"><span>[${escHtml(l.level)}] ${escHtml(l.message)}</span></div>`).join("")
      : `<div class="dim">No app logs tied to this trace.</div>`;
    const errHtml = (data.errors || []).length
      ? data.errors.map((e) => `<pre>${escHtml(e.stackTrace || "Error captured")}</pre>`).join("")
      : "";

    traceDetailBody.innerHTML = `
      ${
        req
          ? `<div class="kv"><span class="mono">${escHtml(req.method)} ${escHtml(req.path)}</span><span class="pill ${req.statusCode >= 500 ? "err" : req.statusCode >= 400 ? "warn" : "ok"}">${req.statusCode} · ${fmtMs(req.durationMs)}</span></div>`
          : `<div class="muted">Trace ID: <span class="mono">${escHtml(traceId)}</span> (flush pending or not persisted)</div>`
      }
      <div style="margin-top:8px; font-weight:600; color:var(--muted);">DB Queries (${(data.dbQueries || []).length})</div>
      ${sqlHtml}
      <div style="margin-top:8px; font-weight:600; color:var(--muted);">Logs (${(data.logs || []).length})</div>
      ${logsHtml}
      ${errHtml ? `<div style="margin-top:8px; font-weight:600; color:var(--err);">Errors</div>${errHtml}` : ""}
    `;
  } catch (err) {
    traceDetailBody.innerHTML = `<span style="color:var(--err);">${escHtml(err.message)}</span>`;
  }
}

let cachedBackendReqs = [];

function renderTraceList() {
  const hints = state.element?.routeHints || [];
  const pagePath = state.element?.pagePath || "";

  // Merge Chrome captured network traces + recent backend requests
  const byTrace = new Map();
  for (const t of state.networkTraces) {
    if (t.traceId) byTrace.set(t.traceId, t);
  }
  for (const r of cachedBackendReqs) {
    if (r.traceId && !byTrace.has(r.traceId)) {
      byTrace.set(r.traceId, {
        traceId: r.traceId,
        method: r.method,
        path: r.path,
        status: r.statusCode,
        durationMs: r.durationMs,
        ts: r.timestamp,
      });
    }
  }

  let items = Array.from(byTrace.values()).sort((a, b) => (b.ts || 0) - (a.ts || 0));
  if (hints.length) {
    const scored = items.map((item) => {
      const hit = hints.some((h) => item.path?.includes(h)) || (pagePath && item.path === pagePath);
      return { item, score: hit ? 1 : 0 };
    });
    scored.sort((a, b) => b.score - a.score || (b.item.ts || 0) - (a.item.ts || 0));
    items = scored.map((s) => s.item);
  }

  if (!items.length) {
    reqList.innerHTML = `<span class="dim">Trigger a request on this page or form to link backend traces.</span>`;
    return;
  }

  reqList.innerHTML = items
    .slice(0, 12)
    .map(
      (it) => `
      <div class="trace-item ${state.selectedTraceId === it.traceId ? "active" : ""}" data-trace-id="${escHtml(it.traceId)}">
        <div style="display:flex; justify-content:space-between; gap:6px; align-items:center;">
          <span class="mono"><strong>${escHtml(it.method)}</strong> ${escHtml(it.path)}</span>
          <span class="pill ${it.status >= 500 ? "err" : it.status >= 400 ? "warn" : "ok"}">${it.status} · ${fmtMs(it.durationMs)}</span>
        </div>
        <div class="dim mono" style="font-size:10px; margin-top:2px;">trace: ${escHtml(it.traceId)}</div>
      </div>`
    )
    .join("");
}

async function refreshMatches() {
  const ready = await ensureBackend();
  if (ready) {
    try {
      const data = await fetchApi(state.baseUrl, state.secret, "/api/requests?limit=25");
      cachedBackendReqs = data.items || [];
    } catch {
      cachedBackendReqs = [];
    }
  }
  renderTraceList();
}

reqList.addEventListener("click", (ev) => {
  const row = ev.target.closest("[data-trace-id]");
  if (!row) return;
  void loadTraceDetail(row.getAttribute("data-trace-id"));
});

refreshBtn.addEventListener("click", () => {
  void inspectCurrentElement();
});

if (chrome.devtools?.panels?.elements?.onSelectionChanged) {
  chrome.devtools.panels.elements.onSelectionChanged.addListener(() => {
    void inspectCurrentElement();
  });
}

if (chrome.devtools?.network?.onRequestFinished) {
  chrome.devtools.network.onRequestFinished.addListener((entry) => {
    const headers = entry?.response?.headers || [];
    const traceId = getHeaderValue(headers, "x-ivance-trace-id");
    if (!traceId) return;
    let pathname = entry.request?.url || "/";
    try {
      const u = new URL(pathname);
      pathname = `${u.pathname}${u.search}`;
    } catch {
      // keep raw
    }
    state.networkTraces.unshift({
      traceId,
      runtime: getHeaderValue(headers, "x-ivance-runtime") || "ivance",
      method: entry.request?.method || "GET",
      path: pathname,
      status: entry.response?.status || 200,
      durationMs: entry.time || 0,
      ts: Date.now(),
    });
    if (state.networkTraces.length > 60) state.networkTraces.length = 60;
    renderTraceList();
  });
}

void inspectCurrentElement();

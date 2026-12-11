export const STORAGE_KEY = "devivance_settings_v1";

export const DEFAULT_CANDIDATE_PATHS = ["/_nodewatch", "/_pyivance", "/_mon", "/_observe"];
export const DEFAULT_LOCAL_PORTS = [3000, 3001, 4000, 5000, 8000, 8080];

export function normalizeBaseUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (!/^https?:\/\//i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return trimmed;
}

export function buildAuthHeaders(secret) {
  const headers = { Accept: "application/json" };
  const cleanSecret = typeof secret === "string" ? secret.trim() : "";
  if (cleanSecret) {
    headers["X-Ivance-Secret"] = cleanSecret;
    headers["X-NodeWatch-Key"] = cleanSecret;
    headers["X-Pyivance-Key"] = cleanSecret;
  }
  return headers;
}

export async function probeHandshake(baseUrl, secret = "", timeoutMs = 2200) {
  const cleanBase = normalizeBaseUrl(baseUrl);
  if (!cleanBase) return null;

  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(`${cleanBase}/api/devtools/handshake`, {
      method: "GET",
      headers: buildAuthHeaders(secret),
      signal: ctrl?.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || data.ok !== true || !data.runtime) return null;
    return {
      ...data,
      baseUrl: cleanBase,
    };
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function buildDiscoveryCandidates(pageUrl, savedBaseUrl = "") {
  const urls = [];
  const seen = new Set();
  const push = (u) => {
    const clean = normalizeBaseUrl(u);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      urls.push(clean);
    }
  };

  if (savedBaseUrl) push(savedBaseUrl);

  let pageOrigin = "";
  let isLocalPage = true;
  if (pageUrl && /^https?:\/\//i.test(pageUrl)) {
    try {
      const parsed = new URL(pageUrl);
      pageOrigin = parsed.origin;
      isLocalPage =
        parsed.hostname === "localhost" ||
        parsed.hostname === "127.0.0.1" ||
        parsed.hostname === "[::1]";
      for (const bp of DEFAULT_CANDIDATE_PATHS) {
        push(`${pageOrigin}${bp}`);
      }
    } catch {
      // ignore invalid URL
    }
  }

  if (isLocalPage) {
    for (const port of DEFAULT_LOCAL_PORTS) {
      for (const host of ["127.0.0.1", "localhost"]) {
        for (const bp of ["/_nodewatch", "/_pyivance"]) {
          push(`http://${host}:${port}${bp}`);
        }
      }
    }
  }

  return urls;
}

export async function autoDiscoverBackend(pageUrl, secret = "", savedBaseUrl = "") {
  const candidates = buildDiscoveryCandidates(pageUrl, savedBaseUrl);
  const batchSize = 6;
  for (let i = 0; i < candidates.length; i += batchSize) {
    const chunk = candidates.slice(i, i + batchSize);
    const hits = await Promise.all(chunk.map((url) => probeHandshake(url, secret, 1200)));
    const found = hits.find(Boolean);
    if (found) return found;
  }
  return null;
}

export async function fetchApi(baseUrl, secret, endpointPath) {
  const cleanBase = normalizeBaseUrl(baseUrl);
  const rel = endpointPath.startsWith("/") ? endpointPath : `/${endpointPath}`;
  const res = await fetch(`${cleanBase}${rel}`, {
    method: "GET",
    headers: buildAuthHeaders(secret),
    cache: "no-store",
  });
  if (res.status === 401) {
    const err = new Error("Unauthorized: IVANCE_SECRET or dashboard API key required.");
    err.status = 401;
    throw err;
  }
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} from ${rel}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export function extractElementHintsScript() {
  return `(() => {
    const el = $0;
    if (!el || el.nodeType !== 1) return null;
    const tag = el.tagName.toLowerCase();
    const id = el.id || null;
    const classes = el.className && typeof el.className === "string"
      ? el.className.trim().split(/\\s+/).filter(Boolean).slice(0, 6)
      : [];
    const form = el.closest("form");
    const anchor = el.closest("a");
    const attrs = {};
    for (const name of ["action", "href", "method", "name", "data-endpoint", "data-api", "data-route", "data-testid"]) {
      const v = el.getAttribute(name);
      if (v) attrs[name] = v;
    }
    const routeHints = [];
    const pushHint = (raw) => {
      if (!raw || typeof raw !== "string") return;
      try {
        const u = new URL(raw, window.location.origin);
        if (u.pathname && u.pathname !== "/") routeHints.push(u.pathname);
      } catch {
        if (raw.startsWith("/")) routeHints.push(raw.split("?")[0]);
      }
    };
    pushHint(attrs["data-endpoint"]);
    pushHint(attrs["data-api"]);
    pushHint(attrs["data-route"]);
    pushHint(attrs.action || form?.getAttribute("action"));
    pushHint(attrs.href || anchor?.getAttribute("href"));

    let selector = tag;
    if (id) selector += "#" + id;
    else if (classes.length) selector += "." + classes.slice(0, 2).join(".");

    const text = (el.innerText || el.value || el.getAttribute("aria-label") || "").trim().replace(/\\s+/g, " ").slice(0, 80);
    return {
      selector,
      tag,
      id,
      classes,
      text,
      attrs,
      formAction: form?.getAttribute("action") || null,
      formMethod: (form?.getAttribute("method") || "GET").toUpperCase(),
      linkHref: anchor?.getAttribute("href") || null,
      routeHints: Array.from(new Set(routeHints)),
      pagePath: window.location.pathname,
    };
  })()`;
}

export async function loadSettings() {
  if (typeof chrome === "undefined" || !chrome.storage?.local) {
    return { baseUrl: "", secret: "", autoConnectLocal: true };
  }
  const res = await chrome.storage.local.get(STORAGE_KEY);
  return {
    baseUrl: "",
    secret: "",
    autoConnectLocal: true,
    ...(res?.[STORAGE_KEY] || {}),
  };
}

export async function saveSettings(next) {
  if (typeof chrome === "undefined" || !chrome.storage?.local) return next;
  const current = await loadSettings();
  const merged = { ...current, ...next };
  await chrome.storage.local.set({ [STORAGE_KEY]: merged });
  return merged;
}

export function escHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function fmtMs(ms) {
  const num = Number(ms);
  if (!Number.isFinite(num)) return "0ms";
  return num >= 1000 ? `${(num / 1000).toFixed(2)}s` : `${num.toFixed(1)}ms`;
}

export function fmtTime(ts) {
  if (!ts) return "--";
  try {
    return new Date(Number(ts)).toLocaleTimeString();
  } catch {
    return "--";
  }
}

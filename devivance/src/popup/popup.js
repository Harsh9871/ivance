import {
  autoDiscoverBackend,
  escHtml,
  loadSettings,
  normalizeBaseUrl,
  probeHandshake,
  saveSettings,
} from "../shared/client.js";

const runtimePill = document.getElementById("runtimePill");
const baseUrlInput = document.getElementById("baseUrlInput");
const secretInput = document.getElementById("secretInput");
const autoBtn = document.getElementById("autoBtn");
const saveBtn = document.getElementById("saveBtn");
const openDashBtn = document.getElementById("openDashBtn");
const statusBox = document.getElementById("statusBox");

function renderHandshake(hs, baseTried) {
  if (!hs) {
    runtimePill.className = "pill warn";
    runtimePill.textContent = "Disconnected";
    statusBox.innerHTML = baseTried
      ? `No active <strong>nodivance</strong> / <strong>pyivance</strong> server answered at <span class="mono">${escHtml(baseTried)}</span>.`
      : `Click <strong>Auto-Detect</strong> on a running Node.js or Python app.`;
    openDashBtn.disabled = !baseTried;
    return;
  }

  openDashBtn.disabled = false;
  if (hs.authRequired && !hs.authenticated) {
    runtimePill.className = "pill warn";
    runtimePill.textContent = `${hs.runtime} · Locked`;
    statusBox.innerHTML = `Connected to <strong>${escHtml(hs.appName)}</strong> (<span class="mono">${escHtml(hs.runtime)} v${escHtml(hs.version)}</span>), but <span class="mono">${escHtml(hs.secretEnvVar)}</span> is required. Paste your <span class="mono">.env</span> secret above.`;
    return;
  }

  runtimePill.className = "pill ok";
  runtimePill.textContent = `${hs.runtime} · Live`;
  statusBox.innerHTML = `Connected to <strong>${escHtml(hs.appName)}</strong> (<span class="mono">${escHtml(hs.runtime)} v${escHtml(hs.version)}</span> · ${escHtml(hs.environment)}). Auth: <strong>${hs.authRequired ? "Secret OK" : "Optional (Local)"}</strong>.`;
}

async function getActiveTabUrl() {
  if (!chrome.tabs?.query) return "";
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0]?.url || "";
}

async function ensureOriginPermission(baseUrl) {
  if (!chrome.permissions?.request) return true;
  try {
    const parsed = new URL(baseUrl);
    if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") return true;
    return await chrome.permissions.request({ origins: [`${parsed.origin}/*`] });
  } catch {
    return true;
  }
}

let userInteracted = false;

async function init() {
  const settings = await loadSettings();
  if (!userInteracted) {
    baseUrlInput.value = settings.baseUrl || "";
    secretInput.value = settings.secret || "";
  }

  if (settings.baseUrl) {
    const hs = await probeHandshake(settings.baseUrl, settings.secret);
    if (!userInteracted) {
      renderHandshake(hs, settings.baseUrl);
    }
    if (hs) return;
  }

  const pageUrl = await getActiveTabUrl();
  const discovered = await autoDiscoverBackend(pageUrl, settings.secret, settings.baseUrl);
  if (userInteracted) return;
  if (discovered) {
    baseUrlInput.value = discovered.baseUrl;
    await saveSettings({ baseUrl: discovered.baseUrl });
  }
  renderHandshake(discovered, baseUrlInput.value);
}

baseUrlInput.addEventListener("input", () => { userInteracted = true; });
secretInput.addEventListener("input", () => { userInteracted = true; });

autoBtn.addEventListener("click", async () => {
  userInteracted = true;
  autoBtn.disabled = true;
  runtimePill.className = "pill";
  runtimePill.textContent = "Scanning...";
  try {
    const pageUrl = await getActiveTabUrl();
    const found = await autoDiscoverBackend(pageUrl, secretInput.value, baseUrlInput.value);
    if (found) {
      baseUrlInput.value = found.baseUrl;
      await saveSettings({ baseUrl: found.baseUrl, secret: secretInput.value.trim() });
    }
    renderHandshake(found, baseUrlInput.value);
  } finally {
    autoBtn.disabled = false;
  }
});

saveBtn.addEventListener("click", async () => {
  userInteracted = true;
  const baseUrl = normalizeBaseUrl(baseUrlInput.value);
  const secret = secretInput.value.trim();
  if (!baseUrl) {
    renderHandshake(null, "");
    return;
  }
  saveBtn.disabled = true;
  try {
    await ensureOriginPermission(baseUrl);
    await saveSettings({ baseUrl, secret });
    const hs = await probeHandshake(baseUrl, secret);
    renderHandshake(hs, baseUrl);
  } finally {
    saveBtn.disabled = false;
  }
});

openDashBtn.addEventListener("click", async () => {
  const clean = normalizeBaseUrl(baseUrlInput.value);
  if (!clean || !chrome.tabs?.create) return;
  const secret = secretInput.value.trim();
  const target = secret ? `${clean}/?secret=${encodeURIComponent(secret)}` : clean;
  await chrome.tabs.create({ url: target });
});

void init();

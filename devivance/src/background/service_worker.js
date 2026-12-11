import { autoDiscoverBackend, loadSettings, probeHandshake, saveSettings } from "../shared/client.js";

async function updateActionBadge(handshake) {
  if (!chrome.action?.setBadgeText) return;
  if (!handshake) {
    await chrome.action.setBadgeText({ text: "" });
    return;
  }
  const text = handshake.runtime === "pyivance" ? "PY" : "JS";
  const color = handshake.authRequired && !handshake.authenticated ? "#f59e0b" : "#38bdf8";
  await chrome.action.setBadgeBackgroundColor({ color });
  await chrome.action.setBadgeText({ text });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== "object") return false;

  if (msg.type === "DEVIVANCE_DISCOVER") {
    (async () => {
      const settings = await loadSettings();
      const secret = typeof msg.secret === "string" ? msg.secret : settings.secret;
      const savedBase = typeof msg.baseUrl === "string" && msg.baseUrl ? msg.baseUrl : settings.baseUrl;
      const found = await autoDiscoverBackend(msg.pageUrl || "", secret, savedBase);
      if (found) {
        await saveSettings({ baseUrl: found.baseUrl });
      }
      await updateActionBadge(found);
      sendResponse({ ok: Boolean(found), handshake: found });
    })();
    return true;
  }

  if (msg.type === "DEVIVANCE_PROBE") {
    (async () => {
      const settings = await loadSettings();
      const base = msg.baseUrl || settings.baseUrl;
      const secret = msg.secret !== undefined ? msg.secret : settings.secret;
      const hs = await probeHandshake(base, secret);
      await updateActionBadge(hs);
      sendResponse({ ok: Boolean(hs), handshake: hs });
    })();
    return true;
  }

  return false;
});

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import expressPkg from "express";
import NodeWatch from "../../dist/index.mjs";

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

async function listenHttp(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  return `http://127.0.0.1:${addr.port}`;
}

test("V4 end-to-end: custom metrics API, security API, plugins, and dashboard tabs", async () => {
  const dir = makeTempDir("nw-v4-e2e-");
  const nw = NodeWatch.create();
  try {
    await nw.use({
      name: "tag-audit-plugin",
      onEvent(ev) {
        if (ev.kind === "custom_metric") {
          return { ...ev, tags: { ...ev.tags, envTag: "v4" } };
        }
        return ev;
      },
    });

    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "ecosystem-app", environment: "production" },
      monitoring: { security: true },
      security: { detectSuspiciousRequests: true },
      dashboard: {
        enabled: true,
        mode: "builtin",
        basePath: "/_nodewatch",
        auth: { apiKey: "v4-key" },
      },
    });

    const app = expressPkg();
    app.use(nw.express());
    app.get("/healthz", (_req, res) => res.send("ok"));
    const server = http.createServer(app);
    const baseUrl = await listenHttp(server);

    try {
      nw.increment("api.cache_hit", 4);
      nw.histogram("payment.latency_ms", 85);
      nw.recordAuditEvent({ actor: "root", action: "config.updated", target: "rate_limit" });
      await fetch(`${baseUrl}/healthz?file=../../etc/passwd`);
      await nw.flush();

      const headers = { "x-nodewatch-key": "v4-key" };

      const cmRes = await fetch(`${baseUrl}/_nodewatch/api/custom-metrics`, { headers });
      assert.equal(cmRes.status, 200);
      const cmJson = await cmRes.json();
      assert.equal(cmJson.series.length, 2);
      assert.equal(cmJson.recent[0].tags.envTag, "v4");

      const secRes = await fetch(`${baseUrl}/_nodewatch/api/security`, { headers });
      assert.equal(secRes.status, 200);
      const secJson = await secRes.json();
      assert.equal(secJson.events.length, 2);

      const uiHtml = await (await fetch(`${baseUrl}/_nodewatch`)).text();
      assert.match(uiHtml, /data-tab="custom"/);
      assert.match(uiHtml, /data-tab="security"/);
      assert.match(uiHtml, /powered by node watch -Raithatha Harsh/);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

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

test("V3 end-to-end: analytics funnels, searchable logs, error resolution, and multi-project ingestion", async () => {
  const dir = makeTempDir("nw-v3-e2e-");
  const nw = NodeWatch.create();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "central-v3", environment: "production" },
      monitoring: { analytics: true, errors: true, logs: true },
      dashboard: {
        enabled: true,
        mode: "builtin",
        basePath: "/_nodewatch",
        auth: { apiKey: "v3-key" },
      },
    });

    const app = expressPkg();
    app.use(nw.express());
    const server = http.createServer(app);
    const baseUrl = await listenHttp(server);

    try {
      nw.trackVisitor({ visitorId: "u1", sessionId: "s1", path: "/home" });
      nw.trackEvent("signup", { visitorId: "u1", sessionId: "s1" });
      nw.trackConversion("checkout", { visitorId: "u1", sessionId: "s1", value: 149 });
      nw.info("Payment processed for order #881");
      nw.warn("Cache miss for user profile");
      nw.captureError(new Error("Redis read timeout 11"));
      await nw.flush();

      const headers = { "x-nodewatch-key": "v3-key", "content-type": "application/json" };

      // 1. Analytics + funnel evaluation
      const anRes = await fetch(`${baseUrl}/_nodewatch/api/analytics?steps=/home,signup,checkout`, { headers });
      assert.equal(anRes.status, 200);
      const anJson = await anRes.json();
      assert.equal(anJson.uniqueVisitors, 1);
      assert.equal(anJson.conversions, 1);
      assert.equal(anJson.funnel.length, 3);
      assert.equal(anJson.funnel[2].conversionPercent, 100);

      // 2. Searchable logs
      const logsRes = await fetch(`${baseUrl}/_nodewatch/api/logs?search=Payment&level=info`, { headers });
      const logsJson = await logsRes.json();
      assert.equal(logsJson.total, 1);
      assert.match(logsJson.items[0].message, /Payment processed/);

      // 3. Error group occurrence detail & status resolution
      const errsJson = await (await fetch(`${baseUrl}/_nodewatch/api/errors`, { headers })).json();
      assert.equal(errsJson.total, 1);
      const grpId = errsJson.items[0].id;
      const evtRes = await fetch(`${baseUrl}/_nodewatch/api/errors/${grpId}`, { headers });
      const evtJson = await evtRes.json();
      assert.equal(evtJson.events.length, 1);

      const statusRes = await fetch(`${baseUrl}/_nodewatch/api/errors/${grpId}/status`, {
        method: "POST",
        headers,
        body: JSON.stringify({ status: "resolved" }),
      });
      assert.equal(statusRes.status, 200);

      // 4. Multi-project remote ingestion
      const ingestRes = await fetch(`${baseUrl}/_nodewatch/api/ingest/telemetry`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          project: { id: "mobile-bff-prod", name: "mobile-bff", environment: "production", serverId: "app-2" },
          logs: [{ level: "info", message: "Remote BFF ready" }],
          analytics: [{ visitorId: "m1", sessionId: "ms1", eventType: "conversion", eventName: "pro_upgrade", value: 29 }],
        }),
      });
      assert.equal(ingestRes.status, 200);

      const projectsJson = await (await fetch(`${baseUrl}/_nodewatch/api/projects`, { headers })).json();
      assert.ok(projectsJson.projects.some((p) => p.id === "mobile-bff-prod"));

      const remoteAn = await (
        await fetch(`${baseUrl}/_nodewatch/api/analytics?projectId=mobile-bff-prod`, { headers })
      ).json();
      assert.equal(remoteAn.conversions, 1);

      // 5. Built-in UI includes Analytics tab and watermark
      const uiHtml = await (await fetch(`${baseUrl}/_nodewatch`)).text();
      assert.match(uiHtml, /data-tab="analytics"/);
      assert.match(uiHtml, /powered by node watch -Raithatha Harsh/);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import expressPkg from "express";
import NodeWatch, { UbuntuAgent } from "../../dist/index.mjs";

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

async function listenHttp(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  return `http://127.0.0.1:${addr.port}`;
}

test("V2 end-to-end: UbuntuAgent -> /api/ingest/system -> /api/server, /api/jobs, /api/alerts", async () => {
  const dir = makeTempDir("nw-v2-e2e-");
  const nw = NodeWatch.create();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "central-monitor", environment: "production", serverId: "central-01" },
      monitoring: { server: true, jobs: true },
      dashboard: {
        enabled: true,
        mode: "builtin",
        basePath: "/_nodewatch",
        auth: { apiKey: "v2-secret-key" },
      },
    });

    const app = expressPkg();
    app.use(nw.express());
    const server = http.createServer(app);
    const baseUrl = await listenHttp(server);

    try {
      await nw.trackJob("billing.reconcile", async () => "ok", { queueName: "billing" });
      await nw.flush();

      // Remote Ubuntu agent shipping to central collector
      const agent = await UbuntuAgent.create({
        cwd: dir,
        app: { name: "worker-node", environment: "production", serverId: "ubuntu-vps-99" },
        collectorUrl: `${baseUrl}/_nodewatch`,
        collectorApiKey: "v2-secret-key",
      });
      agent.collectOnce();
      const shipped = await agent.shipPending();
      assert.equal(shipped, 1);
      agent.stop();

      const headers = { "x-nodewatch-key": "v2-secret-key" };

      // Unauthenticated ingest must be rejected
      const badIngest = await fetch(`${baseUrl}/_nodewatch/api/ingest/system`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ metrics: [] }),
      });
      assert.equal(badIngest.status, 401);

      // Server API shows remote agent metrics
      const remoteProjId = (await nw.getEngine().storage.listProjects()).find((p) => p.serverId === "ubuntu-vps-99")?.id;
      assert.ok(remoteProjId);
      const srvRes = await fetch(`${baseUrl}/_nodewatch/api/server?projectId=${remoteProjId}`, { headers });
      assert.equal(srvRes.status, 200);
      const srvJson = await srvRes.json();
      assert.equal(srvJson.latest.serverId, "ubuntu-vps-99");

      // Jobs API
      const jobsRes = await fetch(`${baseUrl}/_nodewatch/api/jobs`, { headers });
      assert.equal(jobsRes.status, 200);
      const jobsJson = await jobsRes.json();
      assert.equal(jobsJson.completed, 1);

      // Alerts API
      const alertsRes = await fetch(`${baseUrl}/_nodewatch/api/alerts`, { headers });
      assert.equal(alertsRes.status, 200);
      const alertsJson = await alertsRes.json();
      assert.ok(Array.isArray(alertsJson.alerts));

      // Built-in UI includes V2 tabs and watermark
      const uiHtml = await (await fetch(`${baseUrl}/_nodewatch`)).text();
      assert.match(uiHtml, /data-tab="server"/);
      assert.match(uiHtml, /data-tab="jobs"/);
      assert.match(uiHtml, /data-tab="alerts"/);
      assert.match(uiHtml, /powered by node watch -Raithatha Harsh/);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

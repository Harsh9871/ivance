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

test("builtin mode mounts dashboard UI with watermark and authenticated APIs on Express", async () => {
  const dir = makeTempDir("nw-dash-builtin-");
  const nw = NodeWatch.create();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "dash-demo", environment: "production" },
      dashboard: {
        enabled: true,
        mode: "builtin",
        basePath: "/_nodewatch",
        auth: { apiKey: "nw-secret-123" },
      },
    });

    const app = expressPkg();
    app.use(nw.express());
    app.get("/hello", (_req, res) => {
      nw.info("Hello endpoint hit");
      res.json({ ok: true });
    });

    const server = http.createServer(app);
    const baseUrl = await listenHttp(server);
    try {
      await fetch(`${baseUrl}/hello`);
      await nw.flush();

      // Dashboard HTML shell + verify layout locks & embedded JS parses cleanly
      const htmlRes = await fetch(`${baseUrl}/_nodewatch`);
      assert.equal(htmlRes.status, 200);
      const html = await htmlRes.text();
      assert.match(html, /Nodivance/);
      assert.match(html, /powered by nodivance -Raithatha Harsh/);
      assert.match(html, /justify-content:\s*center/);
      assert.match(html, /align-items:\s*center/);
      assert.match(html, /height:\s*100dvh/);
      const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
      assert.ok(scriptMatch && scriptMatch[1], "Expected inline dashboard <script>");
      new Function(scriptMatch[1]);

      // Unauthenticated API request rejected
      const unauth = await fetch(`${baseUrl}/_nodewatch/api/overview`);
      assert.equal(unauth.status, 401);

      // Authenticated API requests succeed and redact credentials
      const headers = { "x-nodewatch-key": "nw-secret-123" };
      const ovRes = await fetch(`${baseUrl}/_nodewatch/api/overview`, { headers });
      assert.equal(ovRes.status, 200);
      const ov = await ovRes.json();
      assert.equal(ov.metrics.totalRequests, 1);
      assert.equal(ov.project.name, "dash-demo");

      const logsRes = await fetch(`${baseUrl}/_nodewatch/api/logs`, { headers });
      const logs = await logsRes.json();
      assert.equal(logs.total, 1);

      // Pagination across logs & database query logs
      for (let i = 0; i < 4; i++) {
        nw.info(`paginated log #${i}`);
        nw.trackQuery("pg_main", `SELECT ${i} FROM items WHERE id = ${i}`, 12 + i);
      }
      await nw.flush();

      const allLogsRes = await fetch(`${baseUrl}/_nodewatch/api/logs?limit=20&offset=0`, { headers });
      const allLogs = await allLogsRes.json();

      const pagedLogsRes = await fetch(`${baseUrl}/_nodewatch/api/logs?limit=2&offset=2`, { headers });
      const pagedLogs = await pagedLogsRes.json();
      assert.equal(pagedLogs.total, allLogs.total);
      assert.ok(pagedLogs.total >= 5);
      assert.equal(pagedLogs.limit, 2);
      assert.equal(pagedLogs.offset, 2);
      assert.equal(pagedLogs.items.length, 2);
      assert.deepEqual(
        pagedLogs.items.map((x) => x.id),
        allLogs.items.slice(2, 4).map((x) => x.id)
      );

      const allDbRes = await fetch(`${baseUrl}/_nodewatch/api/databases?limit=20&offset=0`, { headers });
      const allDb = await allDbRes.json();

      const pagedDbRes = await fetch(`${baseUrl}/_nodewatch/api/databases?limit=2&offset=1`, { headers });
      const pagedDb = await pagedDbRes.json();
      assert.equal(pagedDb.queryLogsTotal, 4);
      assert.equal(pagedDb.queryLogsLimit, 2);
      assert.equal(pagedDb.queryLogsOffset, 1);
      assert.equal(pagedDb.queryLogs.length, 2);
      assert.deepEqual(
        pagedDb.queryLogs.map((x) => x.id),
        allDb.queryLogs.slice(1, 3).map((x) => x.id)
      );

      const cfgRes = await fetch(`${baseUrl}/_nodewatch/api/config`, { headers });
      const cfg = await cfgRes.json();
      assert.equal(cfg.dashboard.auth.apiKey, "[REDACTED]");
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("devivance trace headers, /api/devtools/handshake, /api/traces/:traceId, and .env IVANCE_SECRET work end-to-end", async () => {
  const dir = makeTempDir("nw-devtools-trace-");
  fs.writeFileSync(path.join(dir, ".env"), "IVANCE_SECRET=iv-test-secret-999\n");
  const nw = NodeWatch.create();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "trace-demo" },
      dashboard: { basePath: "/_nodewatch" },
    });

    const app = expressPkg();
    app.use(nw.express());
    app.get("/checkout", (_req, res) => {
      nw.info("starting checkout");
      nw.trackQuery("pg_main", "SELECT id, total FROM orders WHERE id = 77", 14.5);
      res.json({ ok: true });
    });

    const server = http.createServer(app);
    const baseUrl = await listenHttp(server);
    try {
      // Handshake works without secret and reports authRequired: true
      const hsUnauth = await fetch(`${baseUrl}/_nodewatch/api/devtools/handshake`);
      assert.equal(hsUnauth.status, 200);
      const hsUnauthJson = await hsUnauth.json();
      assert.equal(hsUnauthJson.runtime, "nodivance");
      assert.equal(hsUnauthJson.authRequired, true);
      assert.equal(hsUnauthJson.authenticated, false);
      assert.equal(hsUnauthJson.secretEnvVar, "IVANCE_SECRET");

      // API rejects missing secret
      const blocked = await fetch(`${baseUrl}/_nodewatch/api/traces/abc`);
      assert.equal(blocked.status, 401);

      // Handshake accepts X-Ivance-Secret header
      const hsAuth = await fetch(`${baseUrl}/_nodewatch/api/devtools/handshake`, {
        headers: { "X-Ivance-Secret": "iv-test-secret-999" },
      });
      const hsAuthJson = await hsAuth.json();
      assert.equal(hsAuthJson.authenticated, true);

      // Hit /checkout and inspect X-Ivance-Trace-Id header returned to Chrome/client
      const checkoutRes = await fetch(`${baseUrl}/checkout`);
      assert.equal(checkoutRes.status, 200);
      const traceId = checkoutRes.headers.get("x-ivance-trace-id");
      assert.ok(traceId && traceId.length >= 8);
      assert.equal(checkoutRes.headers.get("x-ivance-runtime"), "nodivance");

      await nw.flush();

      // Lookup correlated request + app log + DB query via /api/traces/:traceId
      const traceRes = await fetch(`${baseUrl}/_nodewatch/api/traces/${encodeURIComponent(traceId)}`, {
        headers: { "X-Ivance-Secret": "iv-test-secret-999" },
      });
      assert.equal(traceRes.status, 200);
      const trace = await traceRes.json();
      assert.equal(trace.traceId, traceId);
      assert.equal(trace.runtime, "nodivance");
      assert.equal(trace.request?.path, "/checkout");
      assert.ok(trace.logs.some((l) => l.message === "starting checkout"));
      assert.ok(trace.dbQueries.some((q) => q.connectionName === "pg_main"));
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    delete process.env.IVANCE_SECRET;
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("api mode serves standalone REST API with Bearer auth and disables HTML UI", async () => {
  const dir = makeTempDir("nw-dash-api-");
  const nw = NodeWatch.create();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "api-only-app" },
      dashboard: {
        enabled: true,
        mode: "api",
        port: 0,
        host: "127.0.0.1",
        auth: { apiKey: "bearer-token-xyz" },
      },
    });

    const dashUrl = nw.getDashboardUrl();
    assert.ok(dashUrl && dashUrl.startsWith("http://127.0.0.1:"));

    const uiRes = await fetch(dashUrl);
    assert.equal(uiRes.status, 404);

    const unauth = await fetch(`${dashUrl}/api/health`);
    assert.equal(unauth.status, 401);

    const healthRes = await fetch(`${dashUrl}/api/health`, {
      headers: { Authorization: "Bearer bearer-token-xyz" },
    });
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, "ok");
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("disabled mode still collects metrics while disabling dashboard and API endpoints", async () => {
  const dir = makeTempDir("nw-dash-disabled-");
  const nw = NodeWatch.create();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "headless-app" },
      dashboard: { enabled: true, mode: "disabled" },
    });

    const app = expressPkg();
    app.use(nw.express());
    app.get("/ping", (_req, res) => res.send("pong"));

    const server = http.createServer(app);
    const baseUrl = await listenHttp(server);
    try {
      const r1 = await fetch(`${baseUrl}/ping`);
      assert.equal(r1.status, 200);

      const dashRes = await fetch(`${baseUrl}/_nodewatch`);
      assert.equal(dashRes.status, 404);

      await nw.flush();
      const reqs = await nw.getEngine().storage.queryRequests({});
      assert.ok(reqs.items.some((r) => r.path === "/ping" && r.statusCode === 200));
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

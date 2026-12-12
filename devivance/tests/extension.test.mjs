import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import express from "../../node/node_modules/express/index.js";
import NodeWatch from "../../node/dist/index.mjs";
import {
  autoDiscoverBackend,
  buildAuthHeaders,
  buildDiscoveryCandidates,
  extractElementHintsScript,
  fetchApi,
  probeHandshake,
} from "../src/shared/client.js";

const ROOT = path.resolve(import.meta.dirname, "..");

test("manifest.json is valid MV3 v5.0.1 and all referenced assets exist", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, "5.0.1");

  for (const iconPath of Object.values(manifest.icons)) {
    assert.ok(fs.existsSync(path.join(ROOT, iconPath)), `Missing icon: ${iconPath}`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, manifest.action.default_popup)));
  assert.ok(fs.existsSync(path.join(ROOT, manifest.devtools_page)));
  assert.ok(fs.existsSync(path.join(ROOT, manifest.background.service_worker)));

  // Ensure every script compiles cleanly as JS syntax
  for (const rel of [
    "src/shared/client.js",
    "src/background/service_worker.js",
    "src/popup/popup.js",
    "src/devtools/devtools.js",
    "src/devtools/panel.js",
    "src/devtools/sidebar.js",
  ]) {
    execFileSync(process.execPath, ["--check", path.join(ROOT, rel)]);
  }
});

test("devivance client discovers and authenticates against live Nodivance server with .env IVANCE_SECRET", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "devivance-e2e-"));
  const nw = NodeWatch.create();
  try {
    fs.writeFileSync(path.join(tmpDir, ".env"), "IVANCE_SECRET=devivance-e2e-token\n");
    await nw.init({
      cwd: tmpDir,
      captureProcessErrors: false,
      app: { name: "devivance-test-app" },
      dashboard: { basePath: "/_nodewatch" },
    });

    const app = express();
    app.use(nw.express());
    app.get("/api/orders", (_req, res) => {
      nw.info("loading orders for inspected button");
      nw.trackQuery("pg_main", "SELECT id, amount FROM orders LIMIT 5", 8.2);
      res.json({ orders: [1, 2] });
    });

    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    const origin = `http://127.0.0.1:${addr.port}`;

    try {
      const candidates = buildDiscoveryCandidates(`${origin}/orders`);
      assert.ok(candidates.includes(`${origin}/_nodewatch`));

      // Auto-discover via shared client
      const hsLocked = await autoDiscoverBackend(`${origin}/orders`, "", "");
      assert.ok(hsLocked);
      assert.equal(hsLocked.runtime, "nodivance");
      assert.equal(hsLocked.authRequired, true);
      assert.equal(hsLocked.authenticated, false);

      // Probe with IVANCE_SECRET
      const hsAuth = await probeHandshake(hsLocked.baseUrl, "devivance-e2e-token");
      assert.ok(hsAuth);
      assert.equal(hsAuth.authenticated, true);
      assert.equal(buildAuthHeaders("devivance-e2e-token")["X-Ivance-Secret"], "devivance-e2e-token");

      // Simulate Chrome request receiving X-Ivance-Trace-Id header
      const orderRes = await fetch(`${origin}/api/orders`);
      const traceId = orderRes.headers.get("x-ivance-trace-id");
      assert.ok(traceId);
      await nw.flush();

      // Devivance client fetches correlated trace from backend
      const trace = await fetchApi(hsAuth.baseUrl, "devivance-e2e-token", `/api/traces/${encodeURIComponent(traceId)}`);
      assert.equal(trace.runtime, "nodivance");
      assert.equal(trace.request?.path, "/api/orders");
      assert.ok(trace.logs.some((l) => l.message === "loading orders for inspected button"));
      assert.ok(trace.dbQueries.some((q) => q.connectionName === "pg_main"));
      assert.ok(extractElementHintsScript().includes("routeHints"));
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    delete process.env.IVANCE_SECRET;
    await nw.shutdown();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("devivance client discovers and correlates traces against live Pyivance WSGI HTTP server", async (t) => {
  const venvPy = path.resolve(ROOT, "..", "python", ".venv", "bin", "python");
  let pyBin = fs.existsSync(venvPy) ? venvPy : "python3";
  if (!fs.existsSync(venvPy)) {
    try {
      execFileSync(pyBin, ["-c", "import pyivance"], {
        env: { ...process.env, PYTHONPATH: path.resolve(ROOT, "..", "python", "src") },
        stdio: "ignore",
      });
    } catch {
      t.skip("python environment for pyivance not available");
      return;
    }
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "devivance-py-e2e-"));
  fs.writeFileSync(path.join(tmpDir, ".env"), "IVANCE_SECRET=py-devivance-secret\n");

  const pySrc = path.resolve(ROOT, "..", "python", "src");
  const serverScript = `
import json, sys
from wsgiref.simple_server import make_server
from pyivance import PyivanceClient
from pyivance.adapters.flask_adapter import PyivanceWSGIMiddleware

client = PyivanceClient().init({"cwd": sys.argv[1], "app": {"name": "py-devivance-live"}})

def app(environ, start_response):
    client.info("python checkout trace log")
    client.track_query("pg_py", "SELECT id FROM users WHERE active = true", 6.5)
    start_response("200 OK", [("Content-Type", "application/json")])
    return [b'{"py":true}']

wrapped = PyivanceWSGIMiddleware(app, client=client)
httpd = make_server("127.0.0.1", 0, wrapped)
print(json.dumps({"port": httpd.server_port}), flush=True)
try:
    httpd.serve_forever()
finally:
    client.shutdown()
`;

  const child = spawn(pyBin, ["-c", serverScript, tmpDir], {
    env: { ...process.env, PYTHONPATH: pySrc },
    stdio: ["ignore", "pipe", "pipe"],
  });

  try {
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Timed out waiting for Pyivance server")), 5000);
      let buf = "";
      child.stdout.on("data", (chunk) => {
        buf += chunk.toString("utf8");
        const nl = buf.indexOf("\n");
        if (nl !== -1) {
          clearTimeout(timer);
          resolve(JSON.parse(buf.slice(0, nl)).port);
        }
      });
      child.stderr.on("data", (d) => {
        // capture stderr if exits early
        buf += d.toString("utf8");
      });
      child.once("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`Pyivance exited early (${code}): ${buf}`));
      });
    });

    const origin = `http://127.0.0.1:${port}`;
    const hs = await autoDiscoverBackend(`${origin}/checkout`, "py-devivance-secret", "");
    assert.ok(hs);
    assert.equal(hs.runtime, "pyivance");
    assert.equal(hs.authRequired, true);
    assert.equal(hs.authenticated, true);

    const res = await fetch(`${origin}/checkout`);
    assert.equal(res.status, 200);
    const traceId = res.headers.get("x-ivance-trace-id");
    assert.ok(traceId);
    assert.equal(res.headers.get("x-ivance-runtime"), "pyivance");

    // Allow short async flush (default flush_interval_ms = 500ms)
    await new Promise((r) => setTimeout(r, 700));

    const trace = await fetchApi(hs.baseUrl, "py-devivance-secret", `/api/traces/${encodeURIComponent(traceId)}`);
    assert.equal(trace.runtime, "pyivance");
    assert.equal(trace.request?.path, "/checkout");
    assert.ok(trace.logs.some((l) => l.message === "python checkout trace log"));
    assert.ok(trace.dbQueries.some((q) => q.connectionName === "pg_py"));
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.once("exit", resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

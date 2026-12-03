import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";
import NodeWatch from "../dist/index.mjs";

function percentile(sorted, p) {
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx] ?? 0;
}

async function runLoad(baseUrl, totalRequests, concurrency) {
  const latencies = [];
  let completed = 0;
  const startAll = process.hrtime.bigint();

  async function worker() {
    while (true) {
      const idx = completed++;
      if (idx >= totalRequests) break;
      const t0 = process.hrtime.bigint();
      const res = await fetch(`${baseUrl}/api/ping`);
      await res.arrayBuffer();
      latencies.push(Number(process.hrtime.bigint() - t0) / 1e6);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const totalSec = Number(process.hrtime.bigint() - startAll) / 1e9;
  latencies.sort((a, b) => a - b);

  return {
    totalRequests,
    rps: Number((totalRequests / totalSec).toFixed(1)),
    avgMs: Number((latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(3)),
    p95Ms: Number(percentile(latencies, 95).toFixed(3)),
    p99Ms: Number(percentile(latencies, 99).toFixed(3)),
  };
}

async function benchBaseline(totalRequests, concurrency) {
  const app = express();
  app.get("/api/ping", (_req, res) => res.json({ ok: true }));
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  // Warmup
  await runLoad(baseUrl, 200, 10);
  const memBefore = process.memoryUsage();
  const stats = await runLoad(baseUrl, totalRequests, concurrency);
  const memAfter = process.memoryUsage();
  await new Promise((r) => server.close(r));

  return {
    ...stats,
    rssMb: Number((memAfter.rss / 1048576).toFixed(2)),
    heapDeltaMb: Number(((memAfter.heapUsed - memBefore.heapUsed) / 1048576).toFixed(2)),
  };
}

async function benchWithNodeWatch(totalRequests, concurrency) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nw-bench-"));
  const nw = NodeWatch.create();
  await nw.init({
    cwd: dir,
    captureProcessErrors: false,
    app: { name: "bench-app", environment: "production" },
    dashboard: { enabled: true, mode: "builtin" },
    performance: { flushIntervalMs: 500, batchSize: 200, maxQueueSize: 5000 },
  });

  const app = express();
  app.use(nw.express());
  app.get("/api/ping", (_req, res) => res.json({ ok: true }));
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  // Warmup
  await runLoad(baseUrl, 200, 10);
  await nw.flush();
  const memBefore = process.memoryUsage();
  const stats = await runLoad(baseUrl, totalRequests, concurrency);
  await nw.flush();
  const memAfter = process.memoryUsage();

  await new Promise((r) => server.close(r));
  await nw.shutdown();
  fs.rmSync(dir, { recursive: true, force: true });

  return {
    ...stats,
    rssMb: Number((memAfter.rss / 1048576).toFixed(2)),
    heapDeltaMb: Number(((memAfter.heapUsed - memBefore.heapUsed) / 1048576).toFixed(2)),
  };
}

const TOTAL = 2000;
const CONCURRENCY = 20;

const baseline = await benchBaseline(TOTAL, CONCURRENCY);
const monitored = await benchWithNodeWatch(TOTAL, CONCURRENCY);

console.log(JSON.stringify({ node: process.version, totalRequests: TOTAL, concurrency: CONCURRENCY, baseline, monitored }, null, 2));

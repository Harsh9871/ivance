import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import expressPkg from "express";
import { Hono } from "hono";
import NodeWatch from "../../dist/index.mjs";

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

async function readSseUntil(stream, predicate, timeoutMs = 3000) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let acc = "";
  const deadline = Date.now() + timeoutMs;

  try {
    while (Date.now() < deadline) {
      const remaining = Math.max(10, deadline - Date.now());
      const res = await Promise.race([
        reader.read(),
        new Promise((_, rej) => setTimeout(() => rej(new Error("SSE read timeout")), remaining)),
      ]);
      if (res.done) break;
      acc += decoder.decode(res.value, { stream: true });
      if (predicate(acc)) return acc;
    }
    throw new Error(`SSE predicate not satisfied in time. Received:\n${acc}`);
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

test("SSE /api/stream enforces auth and pushes live update events on Express", async () => {
  const dir = makeTempDir("nw-sse-exp-");
  const nw = NodeWatch.create();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "sse-express" },
      dashboard: {
        enabled: true,
        mode: "builtin",
        basePath: "/_nodewatch",
        auth: { apiKey: "sse-secret" },
      },
      performance: { flushIntervalMs: 5000 },
    });

    const app = expressPkg();
    app.use(nw.express());
    app.get("/ping", (_req, res) => res.json({ ok: true }));

    const server = http.createServer(app);
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const addr = server.address();
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const unauth = await fetch(`${baseUrl}/_nodewatch/api/stream`);
      assert.equal(unauth.status, 401);

      const streamRes = await fetch(`${baseUrl}/_nodewatch/api/stream?apiKey=sse-secret`);
      assert.equal(streamRes.status, 200);
      assert.match(streamRes.headers.get("content-type") ?? "", /text\/event-stream/);

      // Trigger telemetry flush while SSE is connected
      const readPromise = readSseUntil(
        streamRes.body,
        (txt) => txt.includes("event: connected") && txt.includes("event: update")
      );
      await fetch(`${baseUrl}/ping`);
      await nw.flush();

      const sseData = await readPromise;
      assert.match(sseData, /event: connected/);
      assert.match(sseData, /event: update/);
    } finally {
      await new Promise((r) => server.close(r));
    }
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("SSE /api/stream works with Web ReadableStream on Hono", async () => {
  const dir = makeTempDir("nw-sse-hono-");
  const nw = NodeWatch.create();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "sse-hono" },
      dashboard: { enabled: true, mode: "builtin", basePath: "/_nodewatch" },
    });

    const app = new Hono();
    app.use("*", nw.hono());

    const res = await app.request("http://localhost/_nodewatch/api/stream");
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /text\/event-stream/);

    const readPromise = readSseUntil(
      res.body,
      (txt) => txt.includes("event: connected") && txt.includes("event: update")
    );
    nw.info("SSE trigger log");
    await nw.flush();

    const text = await readPromise;
    assert.match(text, /event: connected/);
    assert.match(text, /event: update/);
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import expressPkg from "express";
import Fastify from "fastify";
import { Hono } from "hono";
import NodeWatch from "../../dist/index.mjs";

const require = createRequire(import.meta.url);

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

async function listenHttp(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  return `http://127.0.0.1:${addr.port}`;
}

test("Express integration (CJS style init + middleware + error handler)", async () => {
  const dir = makeTempDir("nw-exp-");
  const nwCjs = require("../../dist/index.cjs");
  const nw = nwCjs.create();
  try {
    // Deliberately call init() without await first, matching Section 4 example
    const initPromise = nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "express-app", environment: "test" },
      dashboard: { enabled: false },
      performance: { slowRequestMs: 30 },
    });

    const app = expressPkg();
    app.use(nw.express());
    app.get("/users/:id", (req, res) => {
      nw.info("Loaded user", { userId: req.params.id });
      res.json({ id: req.params.id });
    });
    app.get("/slow", async (_req, res) => {
      await new Promise((r) => setTimeout(r, 45));
      res.send("slow-ok");
    });
    app.get("/boom", () => {
      throw new Error("Express boom");
    });
    app.use(nw.expressErrorHandler());
    app.use((_err, _req, res, _next) => {
      res.status(500).json({ error: "failed" });
    });

    await initPromise;
    const server = http.createServer(app);
    const baseUrl = await listenHttp(server);

    try {
      const r1 = await fetch(`${baseUrl}/users/42`);
      assert.equal(r1.status, 200);
      const r2 = await fetch(`${baseUrl}/slow`);
      assert.equal(r2.status, 200);
      const r3 = await fetch(`${baseUrl}/boom`);
      assert.equal(r3.status, 500);

      await nw.flush();
      const engine = nw.getEngine();
      const reqs = await engine.storage.queryRequests({});
      assert.equal(reqs.total, 3);
      assert.ok(reqs.items.some((r) => r.route === "/users/:id" && r.statusCode === 200));
      assert.ok(reqs.items.some((r) => r.route === "/slow" && r.isSlow === true));
      assert.ok(reqs.items.some((r) => r.statusCode === 500));

      const logs = await engine.storage.queryLogs({});
      assert.equal(logs.total, 1);
      assert.ok(logs.items[0].traceId);

      const errors = await engine.storage.queryErrors({});
      assert.equal(errors.total, 1);
      assert.match(errors.items[0].message, /Express boom/);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Fastify integration (await init + app.register(nw.fastify))", async () => {
  const dir = makeTempDir("nw-fast-");
  const nw = NodeWatch.create();
  const app = Fastify();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "fastify-app", environment: "test" },
      dashboard: { enabled: false },
    });

    await app.register(nw.fastify);

    app.get("/items/:id", async (req) => {
      nw.info("Fastify item fetched");
      return { id: req.params.id };
    });

    app.get("/fail", async () => {
      throw new Error("Fastify failure");
    });

    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    const r1 = await fetch(`${address}/items/99`);
    assert.equal(r1.status, 200);
    const r2 = await fetch(`${address}/fail`);
    assert.equal(r2.status, 500);

    await nw.flush();
    const engine = nw.getEngine();
    const reqs = await engine.storage.queryRequests({});
    assert.equal(reqs.total, 2);
    assert.ok(reqs.items.some((r) => r.route === "/items/:id" && r.statusCode === 200));
    assert.ok(reqs.items.some((r) => r.statusCode === 500));

    const errors = await engine.storage.queryErrors({});
    assert.equal(errors.total, 1);
    assert.match(errors.items[0].message, /Fastify failure/);
  } finally {
    await app.close();
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Hono integration (app.use('*', nw.hono()))", async () => {
  const dir = makeTempDir("nw-hono-");
  const nw = NodeWatch.create();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "hono-app", environment: "test" },
      dashboard: { enabled: false },
    });

    const app = new Hono();
    app.use("*", nw.hono());
    app.get("/ping", (c) => {
      nw.info("Hono ping");
      return c.json({ ok: true });
    });
    app.get("/err", () => {
      throw new Error("Hono explosion");
    });

    const resOk = await app.request("http://localhost/ping");
    assert.equal(resOk.status, 200);

    const resErr = await app.request("http://localhost/err");
    assert.equal(resErr.status, 500);

    await nw.flush();
    const engine = nw.getEngine();
    const reqs = await engine.storage.queryRequests({});
    assert.equal(reqs.total, 2);
    assert.ok(reqs.items.some((r) => r.path === "/ping" && r.statusCode === 200));
    assert.ok(reqs.items.some((r) => r.path === "/err" && r.statusCode === 500));

    const errors = await engine.storage.queryErrors({});
    assert.equal(errors.total, 1);
    assert.match(errors.items[0].message, /Hono explosion/);
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Generic node:http integration + health check", async () => {
  const dir = makeTempDir("nw-http-");
  const nw = NodeWatch.create();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "raw-http-app", environment: "test" },
      dashboard: { enabled: false },
    });

    const server = http.createServer(
      nw.http(async (req, res) => {
        if (req.url === "/ok") {
          nw.info("Raw HTTP ok");
          res.statusCode = 200;
          res.end("hello");
          return;
        }
        throw new Error("Raw HTTP error");
      })
    );

    const baseUrl = await listenHttp(server);
    try {
      const r1 = await fetch(`${baseUrl}/ok`);
      assert.equal(r1.status, 200);
      const r2 = await fetch(`${baseUrl}/bad`);
      assert.equal(r2.status, 500);

      const health = nw.getHealth();
      assert.equal(health?.status, "ok");
      assert.ok((health?.rssBytes ?? 0) > 0);

      await nw.flush();
      const engine = nw.getEngine();
      const reqs = await engine.storage.queryRequests({});
      assert.equal(reqs.total, 2);
      const errs = await engine.storage.queryErrors({});
      assert.equal(errs.total, 1);
      const latestHealth = await engine.storage.queryLatestHealth();
      assert.ok(latestHealth !== null);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

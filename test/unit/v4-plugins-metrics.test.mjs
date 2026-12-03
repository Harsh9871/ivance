import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import NodeWatch from "../../dist/index.mjs";

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("V4 plugin architecture runs lifecycle hooks (init, onEvent filter/enrich, onBeforeFlush, shutdown)", async () => {
  const dir = makeTempDir("nw-v4-plug-");
  const nw = NodeWatch.create();
  const hookOrder = [];
  let flushedBatches = 0;

  try {
    await nw.use({
      name: "enrich-and-filter",
      onInit() {
        hookOrder.push("init");
      },
      onEvent(ev) {
        if (ev.kind === "log" && ev.message.includes("DROP_ME")) {
          return null;
        }
        if (ev.kind === "log") {
          return { ...ev, message: `[plugin] ${ev.message}` };
        }
        return ev;
      },
      onBeforeFlush(batch) {
        if (batch.logs.length > 0) flushedBatches++;
      },
      onShutdown() {
        hookOrder.push("shutdown");
      },
    });

    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "plugin-app" },
      dashboard: { enabled: false },
    });

    nw.info("keep this log");
    nw.info("DROP_ME secret debug");
    await nw.flush();

    const logs = await nw.getEngine().storage.queryLogs({});
    assert.equal(logs.total, 1);
    assert.equal(logs.items[0].message, "[plugin] keep this log");
    assert.equal(flushedBatches, 1);

    await nw.shutdown();
    assert.deepEqual(hookOrder, ["init", "shutdown"]);
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("V4 custom metrics API records counters, gauges, and histograms in SQLite", async () => {
  const dir = makeTempDir("nw-v4-cm-");
  const nw = NodeWatch.create();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "metrics-app" },
      dashboard: { enabled: false },
    });

    nw.increment("orders.created", 1, { region: "us-east" });
    nw.increment("orders.created", 2, { region: "eu-west" });
    nw.gauge("queue.depth", 42);
    nw.gauge("queue.depth", 17);
    nw.histogram("checkout.duration_ms", 120);
    nw.histogram("checkout.duration_ms", 240);
    await nw.flush();

    const summary = await nw.getEngine().storage.queryCustomMetrics({});
    const orders = summary.series.find((s) => s.name === "orders.created");
    const depth = summary.series.find((s) => s.name === "queue.depth");
    const checkout = summary.series.find((s) => s.name === "checkout.duration_ms");

    assert.equal(orders?.sum, 3);
    assert.equal(depth?.latest, 17);
    assert.equal(checkout?.avg, 180);
    assert.equal(checkout?.min, 120);
    assert.equal(checkout?.max, 240);
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

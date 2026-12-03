import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import NodeWatch, {
  parseProcDiskStats,
  parseProcMeminfo,
  parseProcNetDev,
  parseProcStatCpu,
  SystemCollector,
  UbuntuAgent,
} from "../../dist/index.mjs";

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("Linux /proc parsers extract CPU, memory, network, and disk I/O accurately", () => {
  const cpu = parseProcStatCpu("cpu  1000 50 500 8000 200 10 40 0 0 0\ncpu0 500 ...");
  assert.deepEqual(cpu, { idle: 8200, total: 9800 });

  const mem = parseProcMeminfo("MemTotal:       16384000 kB\nMemFree:         2000000 kB\nMemAvailable:    8192000 kB\n");
  assert.ok(mem);
  assert.equal(mem.totalBytes, 16384000 * 1024);
  assert.equal(mem.percent, 50);

  const net = parseProcNetDev(
    "Inter-|   Receive                                                |  Transmit\n" +
      " face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets\n" +
      "    lo: 1000 10 0 0 0 0 0 0 1000 10\n" +
      "  eth0: 50000 100 0 0 0 0 0 0 25000 80\n"
  );
  assert.deepEqual(net, { rxBytes: 50000, txBytes: 25000 });

  const disk = parseProcDiskStats(
    "   8       0 sda 100 0 2000 10 50 0 1000 5 0 10 15\n" +
      "   8       1 sda1 100 0 2000 10 50 0 1000 5 0 10 15\n"
  );
  // Only sda (whole disk) counted, not sda1 partition
  assert.deepEqual(disk, { readBytes: 2000 * 512, writeBytes: 1000 * 512 });
});

test("SystemCollector collects live host metrics and persists via NodeWatchEngine", async () => {
  const dir = makeTempDir("nw-sys-");
  const nw = NodeWatch.create();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "sys-app", serverId: "ubuntu-01" },
      monitoring: { server: true },
      server: { pollIntervalMs: 60_000, diskPath: "/" },
      dashboard: { enabled: false },
    });

    const collector = new SystemCollector({ serverId: "ubuntu-01", diskPath: "/" });
    const s1 = collector.collectOnce(1000);
    const s2 = collector.collectOnce(2000);
    assert.ok(s1.memTotalBytes > 0);
    assert.ok(s2.cpuPercent >= 0 && s2.cpuPercent <= 100);
    assert.ok(s2.processCount >= 1);

    await nw.flush();
    const stored = await nw.getEngine().storage.querySystemMetrics({ serverId: "ubuntu-01" });
    assert.ok(stored.length >= 1);
    assert.equal(stored[0].serverId, "ubuntu-01");
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("UbuntuAgent ships metrics to remote collector and retains buffer on transient failure", async () => {
  const dir = makeTempDir("nw-agent-");
  const receivedPayloads = [];
  let shouldFail = true;

  try {
    const agent = await UbuntuAgent.create({
      cwd: dir,
      app: { name: "edge-node", environment: "production", serverId: "vps-lon-1" },
      collectorUrl: "https://monitor.example.internal/_nodewatch",
      collectorApiKey: "agent-secret-key",
      fetchImpl: async (url, init) => {
        if (shouldFail) {
          return new Response("busy", { status: 503 });
        }
        receivedPayloads.push({ url, headers: init?.headers, body: JSON.parse(init?.body) });
        return new Response(JSON.stringify({ accepted: 1 }), { status: 200 });
      },
    });

    agent.collectOnce();
    const sent1 = await agent.shipPending();
    assert.equal(sent1, 0);
    assert.equal(receivedPayloads.length, 0);

    shouldFail = false;
    const sent2 = await agent.shipPending();
    assert.equal(sent2, 1);
    assert.equal(receivedPayloads.length, 1);
    assert.equal(receivedPayloads[0].url, "https://monitor.example.internal/_nodewatch/api/ingest/system");
    assert.equal(receivedPayloads[0].headers["x-nodewatch-key"], "agent-secret-key");
    assert.equal(receivedPayloads[0].body.metrics[0].serverId, "vps-lon-1");
    agent.stop();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

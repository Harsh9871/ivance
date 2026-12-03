import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import NodeWatch, { AlertEngine, sendEmailAlertSmtp } from "../../dist/index.mjs";

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("trackJob and recordJob track pending, completed, failed, retry counts, and duration", async () => {
  const dir = makeTempDir("nw-jobs-");
  const nw = NodeWatch.create();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "worker-svc" },
      monitoring: { jobs: true },
      dashboard: { enabled: false },
    });

    nw.recordJob({ jobName: "email.send", queueName: "mail", status: "pending", attempts: 1 });
    const result = await nw.trackJob("invoice.pdf", async () => {
      await new Promise((r) => setTimeout(r, 10));
      return "pdf-bytes";
    });
    assert.equal(result, "pdf-bytes");

    await assert.rejects(
      () =>
        nw.trackJob(
          "webhook.deliver",
          async () => {
            throw new Error("Remote timeout");
          },
          { queueName: "webhooks", attempts: 3 }
        ),
      /Remote timeout/
    );

    await nw.flush();
    const summary = await nw.getEngine().storage.queryJobs({});
    assert.equal(summary.pending, 1);
    assert.equal(summary.active, 2);
    assert.equal(summary.completed, 1);
    assert.equal(summary.failed, 1);
    assert.ok(summary.avgDurationMs > 0);
    assert.ok(summary.recent.some((j) => j.jobName === "webhook.deliver" && j.attempts === 3 && j.status === "failed"));
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("AlertEngine evaluates thresholds, respects cooldown, auto-resolves, and notifies Telegram + Email", async () => {
  const dir = makeTempDir("nw-alerts-");
  const nw = NodeWatch.create();
  const telegramCalls = [];
  const emailCalls = [];

  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "alert-app", serverId: "ubuntu-02" },
      monitoring: { jobs: true, database: true, apiMetrics: true },
      alerts: {
        enabled: false, // evaluate deterministically in test
        cooldownMs: 60_000,
        thresholds: {
          cpuPercent: 85,
          memPercent: 90,
          diskPercent: 90,
          errorRatePercent: 20,
          dbPoolUtilizationPercent: 80,
          failedJobsWindow: 2,
        },
        telegram: { botToken: "tg-token", chatId: "12345" },
        email: { host: "smtp.example.com", from: "alerts@example.com", to: "ops@example.com" },
      },
      dashboard: { enabled: false },
    });

    const engine = nw.getEngine();
    const alertEngine = new AlertEngine(engine, {
      telegram: async (cfg, alert) => {
        telegramCalls.push({ cfg, alert });
        return { channel: "telegram", ok: true };
      },
      email: async (cfg, alert) => {
        emailCalls.push({ cfg, alert });
        return { channel: "email", ok: true };
      },
    });

    // Trigger CPU, DB pool exhaustion, and Job failures
    const now = Date.now();
    engine.recordSystemMetric({
      serverId: "ubuntu-02",
      timestamp: now,
      cpuPercent: 95,
      load1m: 4,
      load5m: 3,
      load15m: 2,
      memTotalBytes: 1000,
      memUsedBytes: 500,
      memPercent: 50,
      diskTotalBytes: 1000,
      diskUsedBytes: 400,
      diskPercent: 40,
      diskReadBytesSec: 0,
      diskWriteBytesSec: 0,
      netRxBytesSec: 0,
      netTxBytesSec: 0,
      processCount: 50,
    });
    engine.recordDbMetric({
      connectionName: "primary",
      dbType: "postgres",
      timestamp: now,
      status: "up",
      latencyMs: 5,
      activeConnections: 18,
      idleConnections: 1,
      maxConnections: 20,
    });
    nw.recordJob({ jobName: "sync", status: "failed", errorMessage: "err1" });
    nw.recordJob({ jobName: "sync", status: "failed", errorMessage: "err2" });
    await nw.flush();

    const evalNow = Date.now();
    const fired = await alertEngine.evaluateOnce(evalNow);
    assert.ok(fired.some((a) => a.ruleName === "high_cpu_usage" && a.status === "firing"));
    assert.ok(fired.some((a) => a.ruleName === "db_pool_exhaustion:primary" && a.status === "firing"));
    assert.ok(fired.some((a) => a.ruleName === "job_failure_spike" && a.status === "firing"));
    assert.equal(telegramCalls.length, 3);
    assert.equal(emailCalls.length, 3);

    // Within cooldown: should NOT re-notify
    await alertEngine.evaluateOnce(evalNow + 10_000);
    assert.equal(telegramCalls.length, 3);

    // Recover CPU -> auto-resolve notification sent
    engine.recordSystemMetric({
      serverId: "ubuntu-02",
      timestamp: evalNow + 20_000,
      cpuPercent: 25,
      load1m: 1,
      load5m: 1,
      load15m: 1,
      memTotalBytes: 1000,
      memUsedBytes: 500,
      memPercent: 50,
      diskTotalBytes: 1000,
      diskUsedBytes: 400,
      diskPercent: 40,
      diskReadBytesSec: 0,
      diskWriteBytesSec: 0,
      netRxBytesSec: 0,
      netTxBytesSec: 0,
      processCount: 50,
    });
    await nw.flush();

    const secondPass = await alertEngine.evaluateOnce(evalNow + 20_000);
    assert.ok(secondPass.some((a) => a.ruleName === "high_cpu_usage" && a.status === "resolved"));

    const persisted = await engine.storage.queryAlerts({});
    assert.ok(persisted.some((a) => a.ruleName === "high_cpu_usage" && a.status === "resolved"));
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("sendEmailAlertSmtp completes full SMTP handshake against a local TCP server", async () => {
  const receivedCommands = [];
  let bodyBuffer = "";
  let inData = false;

  const server = net.createServer((socket) => {
    socket.write("220 mock.smtp.local ESMTP\r\n");
    let buf = "";
    socket.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      while (buf.includes("\r\n")) {
        const idx = buf.indexOf("\r\n");
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        if (inData) {
          if (line === ".") {
            inData = false;
            socket.write("250 2.0.0 OK queued\r\n");
          } else {
            bodyBuffer += line + "\n";
          }
          continue;
        }
        receivedCommands.push(line);
        if (line.startsWith("EHLO")) socket.write("250-mock.smtp.local\r\n250 OK\r\n");
        else if (line.startsWith("MAIL FROM") || line.startsWith("RCPT TO")) socket.write("250 OK\r\n");
        else if (line === "DATA") {
          inData = true;
          socket.write("354 Start mail input\r\n");
        } else if (line === "QUIT") {
          socket.write("221 Bye\r\n");
          socket.end();
        }
      }
    });
  });

  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  try {
    const res = await sendEmailAlertSmtp(
      {
        host: "127.0.0.1",
        port: addr.port,
        secure: false,
        from: "nodewatch@local",
        to: "admin@local",
      },
      {
        id: "a1",
        projectId: "p1",
        ruleName: "high_cpu_usage",
        severity: "critical",
        metric: "cpuPercent",
        value: 96,
        threshold: 90,
        message: "CPU high",
        channels: ["email"],
        status: "firing",
        firedAt: Date.now(),
      }
    );
    assert.equal(res.ok, true);
    assert.match(bodyBuffer, /Subject: \[NodeWatch FIRING\] high_cpu_usage/);
    assert.match(bodyBuffer, /powered by node watch -Raithatha Harsh/);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

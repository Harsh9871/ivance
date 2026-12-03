import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import expressPkg from "express";
import NodeWatch, { detectSuspiciousRequest, sendWebhookAlert } from "../../dist/index.mjs";

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("detectSuspiciousRequest flags traversal, dotfiles, SQLi, XSS, and scanner UAs", () => {
  assert.equal(detectSuspiciousRequest("/api/users", { "user-agent": "Mozilla/5.0" }), null);
  assert.equal(detectSuspiciousRequest("/files/../../etc/passwd", {}), "path_traversal");
  assert.equal(detectSuspiciousRequest("/.env", {}), "sensitive_dotfile_probe");
  assert.equal(detectSuspiciousRequest("/items?q=1%20UNION%20SELECT%20*", {}), "sql_injection_probe");
  assert.equal(detectSuspiciousRequest("/search?q=<script>alert(1)</script>", {}), "xss_probe");
  assert.equal(detectSuspiciousRequest("/", { "user-agent": "sqlmap/1.7" }), "scanner_user_agent");
});

test("V4 security monitoring records failed logins, rate limits, audit logs, and suspicious Express probes", async () => {
  const dir = makeTempDir("nw-v4-sec-");
  const nw = NodeWatch.create();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "sec-app" },
      monitoring: { security: true },
      security: { detectSuspiciousRequests: true },
      dashboard: { enabled: false },
    });

    nw.recordFailedLogin({ actor: "alice@example.com", ip: "1.2.3.4", reason: "bad_password" });
    nw.recordRateLimit({ ip: "1.2.3.4", path: "/api/login", limit: 5 });
    nw.recordAuditEvent({ actor: "admin", action: "user.role.update", target: "user_42" });

    const app = expressPkg();
    app.use(nw.express());
    app.get("/probe", (_req, res) => res.send("ok"));
    const server = http.createServer(app);
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const addr = server.address();
    try {
      await fetch(`http://127.0.0.1:${addr.port}/probe?q=1%20OR%201=1`);
    } finally {
      await new Promise((r) => server.close(r));
    }

    await nw.flush();
    const events = await nw.getEngine().storage.querySecurityEvents({});
    assert.equal(events.length, 4);
    assert.ok(events.some((e) => e.eventType === "failed_login" && e.ipHash));
    assert.ok(events.some((e) => e.eventType === "rate_limit"));
    assert.ok(events.some((e) => e.eventType === "admin_audit"));
    assert.ok(events.some((e) => e.eventType === "suspicious_request"));
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("NestJS interceptor captures controller exceptions and sendWebhookAlert dispatches JSON", async () => {
  const dir = makeTempDir("nw-v4-nest-");
  const nw = NodeWatch.create();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "nest-app" },
      dashboard: { enabled: false },
    });

    const interceptor = nw.nestjsInterceptor();
    await assert.rejects(
      () =>
        interceptor.intercept(
          {
            switchToHttp: () => ({
              getRequest: () => ({ method: "POST", route: { path: "/orders" } }),
            }),
          },
          {
            handle: () => Promise.reject(new Error("Nest controller boom")),
          }
        ),
      /Nest controller boom/
    );

    await nw.flush();
    const errors = await nw.getEngine().storage.queryErrors({});
    assert.equal(errors.total, 1);

    let webhookBody = null;
    const whRes = await sendWebhookAlert(
      { url: "https://hooks.example.com/alert", headers: { "x-custom": "1" } },
      {
        id: "al-1",
        projectId: "p1",
        ruleName: "high_cpu_usage",
        severity: "critical",
        metric: "cpuPercent",
        value: 95,
        threshold: 90,
        message: "CPU 95%",
        channels: ["webhook"],
        status: "firing",
        firedAt: Date.now(),
      },
      async (_url, init) => {
        webhookBody = JSON.parse(init?.body);
        return new Response("ok", { status: 200 });
      }
    );
    assert.equal(whRes.ok, true);
    assert.equal(webhookBody.event, "nodewatch.alert");
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

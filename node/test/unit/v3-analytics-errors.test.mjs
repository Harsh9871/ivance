import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import NodeWatch from "../../dist/index.mjs";

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("V3 analytics tracks visitors, sessions, custom events, conversions, and sequential funnels", async () => {
  const dir = makeTempDir("nw-an-");
  const nw = NodeWatch.create();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "shop-web", environment: "production" },
      monitoring: { analytics: true },
      dashboard: { enabled: false },
    });

    // Session 1: completes full funnel (landing -> signup -> purchase)
    nw.trackVisitor({ visitorId: "v1", sessionId: "s1", path: "/landing" });
    nw.trackEvent("signup", { visitorId: "v1", sessionId: "s1" });
    nw.trackConversion("purchase", { visitorId: "v1", sessionId: "s1", value: 99.5 });

    // Session 2: drops off after signup
    nw.trackVisitor({ visitorId: "v2", sessionId: "s2", path: "/landing" });
    nw.trackEvent("signup", { visitorId: "v2", sessionId: "s2" });

    // Session 3: only views landing
    nw.trackVisitor({ visitorId: "v3", sessionId: "s3", path: "/landing" });

    await nw.flush();
    const storage = nw.getEngine().storage;
    const summary = await storage.queryAnalytics({
      funnelSteps: ["/landing", "signup", "purchase"],
    });

    assert.equal(summary.uniqueVisitors, 3);
    assert.equal(summary.uniqueSessions, 3);
    assert.equal(summary.pageviews, 3);
    assert.equal(summary.customEvents, 2);
    assert.equal(summary.conversions, 1);
    assert.equal(summary.conversionRatePercent, 33.33);
    assert.deepEqual(summary.funnel, [
      { step: "/landing", sessions: 3, conversionPercent: 100 },
      { step: "signup", sessions: 2, conversionPercent: 66.67 },
      { step: "purchase", sessions: 1, conversionPercent: 33.33 },
    ]);
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("V3 error lifecycle supports viewing occurrence events and updating group status", async () => {
  const dir = makeTempDir("nw-err-life-");
  const nw = NodeWatch.create();
  try {
    await nw.init({
      cwd: dir,
      captureProcessErrors: false,
      app: { name: "err-svc" },
      monitoring: { errors: true },
      dashboard: { enabled: false },
    });

    nw.captureError(new Error("Cache connection reset 101"), { node: "a" });
    nw.captureError(new Error("Cache connection reset 202"), { node: "b" });
    await nw.flush();

    const storage = nw.getEngine().storage;
    const groups = await storage.queryErrors({});
    assert.equal(groups.total, 1);
    const groupId = groups.items[0].id;
    assert.equal(groups.items[0].status, "open");

    const events = await storage.queryErrorEvents(groupId);
    assert.equal(events.length, 2);

    const updated = await storage.updateErrorStatus(groupId, "resolved");
    assert.equal(updated, true);

    const resolvedGroups = await storage.queryErrors({ status: "resolved" });
    assert.equal(resolvedGroups.total, 1);
    assert.equal(resolvedGroups.items[0].id, groupId);
  } finally {
    await nw.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

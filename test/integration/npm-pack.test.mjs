import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");

test("npm pack tarball installs cleanly in a fresh project (CJS + ESM + TS config)", () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "nw-pack-"));
  let tgzPath = "";
  try {
    const packOut = execFileSync("npm", ["pack", "--pack-destination", workDir], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    }).trim();
    const tgzName = packOut.split("\n").pop()?.trim();
    assert.ok(tgzName && tgzName.endsWith(".tgz"), `Expected tarball name, got: ${packOut}`);
    tgzPath = path.join(workDir, tgzName);

    const freshAppDir = path.join(workDir, "fresh-app");
    fs.mkdirSync(freshAppDir);
    fs.writeFileSync(
      path.join(freshAppDir, "package.json"),
      JSON.stringify({ name: "fresh-app", version: "1.0.0", private: true })
    );

    execFileSync("npm", ["install", "--no-audit", "--no-fund", tgzPath], {
      cwd: freshAppDir,
      encoding: "utf8",
    });

    // Write nodewatch.config.ts and verify CJS + ESM usage inside the fresh project
    fs.writeFileSync(
      path.join(freshAppDir, "nodewatch.config.ts"),
      `export default {
        app: { name: "fresh-packed-app", environment: "production" },
        dashboard: { enabled: true, mode: "builtin" },
        storage: { type: "sqlite", retention: "7d" }
      };`
    );

    const cjsVerify = `
      const assert = require("node:assert/strict");
      const NodeWatch = require("@harshraithatha/nodewatch");
      (async () => {
        await NodeWatch.init({ cwd: __dirname, captureProcessErrors: false });
        NodeWatch.info("Fresh CJS install works");
        await NodeWatch.flush();
        const engine = NodeWatch.getEngine();
        assert.equal(engine.config.app.name, "fresh-packed-app");
        const logs = await engine.storage.queryLogs({});
        assert.equal(logs.total, 1);
        await NodeWatch.shutdown();
      })();
    `;
    execFileSync("node", ["-e", cjsVerify], { cwd: freshAppDir, encoding: "utf8" });

    const esmVerify = `
      import assert from "node:assert/strict";
      import NodeWatch, { defineConfig } from "@harshraithatha/nodewatch";
      const cfg = defineConfig({ app: { name: "esm-check" } });
      assert.equal(cfg.app.name, "esm-check");
      assert.equal(typeof NodeWatch.express, "function");
      assert.equal(typeof NodeWatch.fastify, "function");
      assert.equal(typeof NodeWatch.hono, "function");
    `;
    execFileSync("node", ["--input-type=module", "-e", esmVerify], { cwd: freshAppDir, encoding: "utf8" });
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});

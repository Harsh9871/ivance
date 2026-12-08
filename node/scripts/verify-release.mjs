import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { run } from "node:test";

const ROOT = path.resolve(import.meta.dirname, "..");
const REPORT_PATH = path.join(ROOT, "docs", "VERIFICATION.md");
const includeBench = process.argv.includes("--bench");

function collectTestFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".test.mjs"))
    .sort()
    .map((f) => path.join(dir, f));
}

function getPkgVersion() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  return String(pkg.version);
}

function getGitInfo() {
  try {
    const branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: ROOT,
      encoding: "utf8",
    }).trim();
    const sha = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: ROOT,
      encoding: "utf8",
    }).trim();
    return { branch, sha };
  } catch {
    return { branch: "unknown", sha: "unknown" };
  }
}

async function main() {
  const version = getPkgVersion();
  const git = getGitInfo();

  process.stdout.write("[verify-release] Running TypeScript check and build...\n");
  execFileSync("npm", ["run", "typecheck"], { cwd: ROOT, stdio: "inherit" });
  execFileSync("npm", ["run", "build"], { cwd: ROOT, stdio: "inherit" });

  const unitFiles = collectTestFiles(path.join(ROOT, "test", "unit"));
  const integrationFiles = collectTestFiles(path.join(ROOT, "test", "integration"));
  const files = [...unitFiles, ...integrationFiles];

  process.stdout.write(`[verify-release] Running ${files.length} test files...\n`);

  const byFile = new Map();
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  const startAll = Date.now();

  const stream = run({ files, concurrency: false });
  for await (const event of stream) {
    if (event.type === "test:pass" && event.data.nesting === 0) {
      passed++;
      const rel = path.relative(ROOT, event.data.file || "unknown");
      const entry = byFile.get(rel) ?? { pass: 0, fail: 0, skip: 0, durationMs: 0, cases: [] };
      entry.pass++;
      entry.durationMs += Number(event.data.details?.duration_ms ?? 0);
      entry.cases.push({ name: event.data.name, status: "PASS", ms: Number((event.data.details?.duration_ms ?? 0).toFixed(1)) });
      byFile.set(rel, entry);
    } else if (event.type === "test:fail" && event.data.nesting === 0) {
      failed++;
      const rel = path.relative(ROOT, event.data.file || "unknown");
      const entry = byFile.get(rel) ?? { pass: 0, fail: 0, skip: 0, durationMs: 0, cases: [] };
      entry.fail++;
      entry.durationMs += Number(event.data.details?.duration_ms ?? 0);
      entry.cases.push({ name: event.data.name, status: "FAIL", ms: Number((event.data.details?.duration_ms ?? 0).toFixed(1)) });
      byFile.set(rel, entry);
    } else if (event.type === "test:skip" && event.data.nesting === 0) {
      skipped++;
      const rel = path.relative(ROOT, event.data.file || "unknown");
      const entry = byFile.get(rel) ?? { pass: 0, fail: 0, skip: 0, durationMs: 0, cases: [] };
      entry.skip++;
      entry.cases.push({ name: event.data.name, status: "SKIP", ms: 0 });
      byFile.set(rel, entry);
    }
  }

  const totalDurationMs = Date.now() - startAll;
  const total = passed + failed + skipped;

  let benchJson = null;
  if (includeBench) {
    process.stdout.write("[verify-release] Running overhead benchmark...\n");
    const out = execFileSync("node", ["benchmarks/overhead.mjs"], { cwd: ROOT, encoding: "utf8" });
    benchJson = JSON.parse(out);
  }

  const timestampIso = new Date().toISOString();
  const lines = [
    `## Release Verification — v${version} (${timestampIso.slice(0, 10)})`,
    "",
    `- **Branch / Commit**: \`${git.branch}\` @ \`${git.sha}\``,
    `- **Node.js**: \`${process.version}\` (${process.platform} ${process.arch})`,
    `- **Typecheck (\`tsc --noEmit\`)**: PASS`,
    `- **Test Summary**: **${passed}/${total} passed**, ${failed} failed, ${skipped} skipped (${totalDurationMs} ms)`,
    "",
    "| Test Suite | Passed | Failed | Skipped | Duration |",
    "| :--- | :---: | :---: | :---: | ---: |",
  ];

  for (const [file, info] of Array.from(byFile.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
    lines.push(
      `| \`${file}\` | ${info.pass} | ${info.fail} | ${info.skip} | ${info.durationMs.toFixed(1)} ms |`
    );
  }

  lines.push("");
  lines.push("<details>");
  lines.push(`<summary>Detailed test cases for v${version} (${total} cases)</summary>`);
  lines.push("");
  for (const [file, info] of Array.from(byFile.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
    lines.push(`- **\`${file}\`**`);
    for (const c of info.cases) {
      lines.push(`  - [${c.status}] ${c.name} (${c.ms} ms)`);
    }
  }
  lines.push("");
  lines.push("</details>");

  if (benchJson) {
    lines.push("");
    lines.push(`### Benchmark (${benchJson.totalRequests} requests @ concurrency ${benchJson.concurrency})`);
    lines.push("");
    lines.push("| Mode | RPS | Avg Latency | p95 | p99 | RSS | Heap Delta |");
    lines.push("| :--- | ---: | ---: | ---: | ---: | ---: | ---: |");
    lines.push(
      `| Baseline Express | ${benchJson.baseline.rps} | ${benchJson.baseline.avgMs} ms | ${benchJson.baseline.p95Ms} ms | ${benchJson.baseline.p99Ms} ms | ${benchJson.baseline.rssMb} MB | ${benchJson.baseline.heapDeltaMb} MB |`
    );
    lines.push(
      `| With NodeWatch | ${benchJson.monitored.rps} | ${benchJson.monitored.avgMs} ms | ${benchJson.monitored.p95Ms} ms | ${benchJson.monitored.p99Ms} ms | ${benchJson.monitored.rssMb} MB | ${benchJson.monitored.heapDeltaMb} MB |`
    );
  }

  lines.push("");
  const newSection = lines.join("\n");

  const header =
    "# NodeWatch Release Verification Log\n\n" +
    "Automated test, typecheck, and benchmark verification records generated via `npm run test:report`.\n\n";

  let existingBody = "";
  if (fs.existsSync(REPORT_PATH)) {
    const raw = fs.readFileSync(REPORT_PATH, "utf8");
    const firstSectionIdx = raw.indexOf("## Release Verification");
    if (firstSectionIdx !== -1) {
      existingBody = raw.slice(firstSectionIdx);
      // Replace existing section for the same version if re-run
      const verHeading = `## Release Verification — v${version} `;
      const idx = existingBody.indexOf(verHeading);
      if (idx !== -1) {
        const nextIdx = existingBody.indexOf("\n## Release Verification", idx + verHeading.length);
        existingBody =
          existingBody.slice(0, idx) + (nextIdx !== -1 ? existingBody.slice(nextIdx + 1) : "");
      }
    }
  }

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, `${header}${newSection}${existingBody ? `\n${existingBody.trimStart()}` : ""}`);
  process.stdout.write(`[verify-release] Wrote ${path.relative(ROOT, REPORT_PATH)} (${passed}/${total} passed).\n`);

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

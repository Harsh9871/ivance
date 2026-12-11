import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const MANIFEST_PATH = path.join(ROOT, "manifest.json");
const DIST_DIR = path.join(ROOT, "dist");

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
const version = String(manifest.version || "5.0.0");
const outZip = path.join(DIST_DIR, `devivance-v${version}.zip`);

fs.mkdirSync(DIST_DIR, { recursive: true });
if (fs.existsSync(outZip)) {
  fs.unlinkSync(outZip);
}

// Deterministic zip via Python stdlib zipfile (zero npm/external binary requirements)
const pyScript = `
import os, sys, zipfile
root = sys.argv[1]
out_zip = sys.argv[2]
include_top = ("manifest.json", "README.md", "CHANGELOG.md", "icons", "src")
with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for entry in include_top:
        full = os.path.join(root, entry)
        if not os.path.exists(full):
            continue
        if os.path.isfile(full):
            zf.write(full, entry)
        else:
            for dirpath, _, filenames in sorted(os.walk(full)):
                for fn in sorted(filenames):
                    p = os.path.join(dirpath, fn)
                    rel = os.path.relpath(p, root).replace("\\\\", "/")
                    zf.write(p, rel)
`;

execFileSync("python3", ["-c", pyScript, ROOT, outZip], { stdio: "inherit" });
const stat = fs.statSync(outZip);
console.log(`[Devivance] Packaged Chrome extension: ${outZip} (${stat.size} bytes)`);

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { InitOptions, NodeWatchConfig, ResolvedNodeWatchConfig } from "../types/config.js";
import { applyEnvironmentOverrides, deepMerge, loadDotEnv, resolveEnvReferences } from "./env.js";
import { NodeWatchConfigError } from "./errors.js";
import { extractInlineConfig, validateAndResolveConfig } from "./validator.js";

const CONFIG_CANDIDATES = [
  "nodewatch.config.ts",
  "nodewatch.config.mts",
  "nodewatch.config.cts",
  "nodewatch.config.js",
  "nodewatch.config.mjs",
  "nodewatch.config.cjs",
] as const;

const TS_EXTENSIONS = new Set([".ts", ".mts", ".cts"]);

function unwrapDefaultExport(loaded: unknown): NodeWatchConfig {
  if (loaded && typeof loaded === "object" && "default" in loaded) {
    const inner = (loaded as { default: unknown }).default;
    // Handle CJS-wrapped ESM default exports (`{ default: { default: config } }`)
    if (inner && typeof inner === "object" && "default" in inner) {
      return (inner as { default: NodeWatchConfig }).default;
    }
    return inner as NodeWatchConfig;
  }
  return loaded as NodeWatchConfig;
}

async function importWithCacheBust(absPath: string): Promise<unknown> {
  const fileUrl = pathToFileURL(absPath);
  // Append mtime query so repeated init() calls in tests pick up modified config files
  const stat = fs.statSync(absPath);
  fileUrl.searchParams.set("t", String(stat.mtimeMs));
  return import(fileUrl.href);
}

function getProjectRequire(cwd: string): NodeRequire {
  return createRequire(path.join(cwd, "__nodewatch_require__.js"));
}

async function loadTypeScriptConfig(absPath: string, cwd: string): Promise<NodeWatchConfig> {
  // Tier 1: Node.js native TypeScript execution (Node >= 22.18 / 24+)
  try {
    const loaded = await importWithCacheBust(absPath);
    return unwrapDefaultExport(loaded);
  } catch (nativeErr) {
    // Tier 2: Optional `jiti` loader
    try {
      const req = getProjectRequire(cwd);
      const jitiMod = req("jiti") as
        | { createJiti?: (id: string) => (path: string) => unknown }
        | ((id: string, opts?: Record<string, unknown>) => (path: string) => unknown);
      const anchor = path.join(cwd, "__nodewatch_jiti__.js");
      const loader =
        typeof jitiMod === "function"
          ? jitiMod(anchor, { interopDefault: true })
          : jitiMod.createJiti?.(anchor);
      if (loader) {
        const res = await Promise.resolve(loader(absPath));
        return unwrapDefaultExport(res);
      }
    } catch {
      // jiti not installed or failed, try tsx
    }

    // Tier 3: Optional `tsx` loader
    try {
      const req = getProjectRequire(cwd);
      const tsxPath = req.resolve("tsx/esm/api");
      const tsxApi = (await import(pathToFileURL(tsxPath).href)) as {
        tsImport: (spec: string, parent: string) => Promise<unknown>;
      };
      const res = await tsxApi.tsImport(absPath, pathToFileURL(path.join(cwd, "package.json")).href);
      return unwrapDefaultExport(res);
    } catch {
      // tsx not installed
    }

    const reason = nativeErr instanceof Error ? nativeErr.message : String(nativeErr);
    throw new NodeWatchConfigError(
      `Failed to load TypeScript configuration at "${absPath}". ` +
        `Use Node.js >= 22.18 for native TypeScript config loading, install "jiti" (npm i -D jiti), ` +
        `or use nodewatch.config.js. Underlying error: ${reason}`
    );
  }
}

async function loadJavaScriptConfig(absPath: string, cwd: string): Promise<NodeWatchConfig> {
  const ext = path.extname(absPath).toLowerCase();
  if (ext === ".cjs") {
    const req = getProjectRequire(cwd);
    delete req.cache[absPath];
    return unwrapDefaultExport(req(absPath));
  }

  try {
    const loaded = await importWithCacheBust(absPath);
    return unwrapDefaultExport(loaded);
  } catch (err) {
    // Fallback to CJS require if project has module quirks
    try {
      const req = getProjectRequire(cwd);
      delete req.cache[absPath];
      return unwrapDefaultExport(req(absPath));
    } catch {
      const msg = err instanceof Error ? err.message : String(err);
      throw new NodeWatchConfigError(`Failed to load configuration at "${absPath}": ${msg}`);
    }
  }
}

export function discoverConfigFile(cwd: string, explicitPath?: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const target = explicitPath || env.NODEWATCH_CONFIG;
  if (target) {
    const resolved = path.isAbsolute(target) ? target : path.resolve(cwd, target);
    if (!fs.existsSync(resolved)) {
      throw new NodeWatchConfigError(`Configuration file not found at "${resolved}"`);
    }
    return resolved;
  }

  for (const candidate of CONFIG_CANDIDATES) {
    const full = path.join(cwd, candidate);
    if (fs.existsSync(full)) {
      return full;
    }
  }
  return undefined;
}

export async function loadRawConfigFile(absPath: string, cwd = path.dirname(absPath)): Promise<NodeWatchConfig> {
  const ext = path.extname(absPath).toLowerCase();
  if (TS_EXTENSIONS.has(ext)) {
    return loadTypeScriptConfig(absPath, cwd);
  }
  return loadJavaScriptConfig(absPath, cwd);
}

export async function loadAndResolveConfig(
  options: InitOptions = {},
  env: NodeJS.ProcessEnv = process.env
): Promise<ResolvedNodeWatchConfig> {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  loadDotEnv(cwd, env);
  const configFilePath = discoverConfigFile(cwd, options.configPath, env);

  let fileConfig: NodeWatchConfig = {};
  if (configFilePath) {
    const loaded = await loadRawConfigFile(configFilePath, cwd);
    if (!loaded || typeof loaded !== "object" || Array.isArray(loaded)) {
      throw new NodeWatchConfigError(
        `Configuration file "${configFilePath}" must export an object (module.exports = {...} or export default {...}).`
      );
    }
    fileConfig = loaded;
  }

  const inlineConfig = extractInlineConfig(options);
  const merged = deepMerge(fileConfig as Record<string, unknown>, inlineConfig as Record<string, unknown>) as NodeWatchConfig;
  const withEnvOverrides = applyEnvironmentOverrides(merged, env);
  const resolvedEnv = resolveEnvReferences(withEnvOverrides, env);

  return validateAndResolveConfig(resolvedEnv, {
    cwd,
    configFilePath,
    captureProcessErrors: options.captureProcessErrors,
    env,
  });
}

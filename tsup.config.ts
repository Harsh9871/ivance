import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    "nodewatch-agent": "src/bin/nodewatch-agent.ts",
  },
  format: ["esm", "cjs"],
  dts: true,
  sourcemap: true,
  clean: true,
  splitting: false,
  treeshake: true,
  target: "node20",
  outExtension({ format }) {
    return {
      js: format === "esm" ? ".mjs" : ".cjs",
    };
  },
  external: [
    "node:sqlite",
    "better-sqlite3",
    "jiti",
    "tsx",
    "pg",
    "mysql2",
    "mongodb",
    "express",
    "fastify",
    "hono"
  ],
});

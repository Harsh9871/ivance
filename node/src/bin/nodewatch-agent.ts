#!/usr/bin/env node
import { ensureDotEnvSecret } from "../config/env.js";
import { UbuntuAgent } from "../agent/ubuntu-agent.js";

function parseArgs(argv: string[]) {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg || !arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const val = argv[i + 1];
    if (val && !val.startsWith("--")) {
      out[key] = val;
      i++;
    } else {
      out[key] = "true";
    }
  }
  return out;
}

async function main() {
  const rawArgv = process.argv.slice(2);
  const args = parseArgs(rawArgv);

  if (rawArgv[0] === "init-secret" || args["init-secret"] === "true") {
    const result = ensureDotEnvSecret(args.cwd || process.cwd(), {
      envVarName: args["env-var"] || "IVANCE_SECRET",
      secret: args.secret,
    });
    process.stdout.write(
      `[Nodivance] ${result.created ? "Generated" : "Using existing"} IVANCE_SECRET in ${result.envPath}\n`
    );
    if (args.show === "true" || result.created) {
      process.stdout.write(`IVANCE_SECRET=${result.secret}\n`);
    }
    return;
  }
  const agent = await UbuntuAgent.create({
    configPath: args.config,
    collectorUrl: args.url || process.env.NODEWATCH_COLLECTOR_URL,
    collectorApiKey: args.key || process.env.NODEWATCH_API_KEY,
    pollIntervalMs: args.interval ? Number(args.interval) : undefined,
    app: args["server-id"] ? { name: args.name || "ubuntu-agent", serverId: args["server-id"] } : undefined,
  });

  agent.start();
  process.stdout.write("[NodeWatch Agent] Ubuntu/Linux system monitoring agent started.\n");

  const shutdown = () => {
    agent.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  process.stderr.write(`[NodeWatch Agent] Fatal startup error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});

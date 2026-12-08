import http from "node:http";
import {
  type DashboardRequestHandler,
  extractPathname,
  isSseStreamPath,
  readNodeRequestBody,
  writeNormalizedResponseToNodeRes,
} from "../adapters/frameworks/base.js";
import type { SseStreamManager } from "./sse.js";

export interface StandaloneDashboardServer {
  readonly port: number;
  readonly host: string;
  readonly url: string;
  close(): Promise<void>;
}

export async function startStandaloneDashboardServer(
  handler: DashboardRequestHandler,
  options: { host: string; port: number; basePath: string; sseManager?: SseStreamManager | null }
): Promise<StandaloneDashboardServer> {
  const server = http.createServer(async (req, res) => {
    try {
      const rawUrl = req.url || "/";
      if (rawUrl === "/" && options.basePath !== "/") {
        res.statusCode = 302;
        res.setHeader("Location", options.basePath);
        res.end();
        return;
      }
      if (
        options.sseManager &&
        req.method === "GET" &&
        isSseStreamPath(extractPathname(rawUrl), options.basePath)
      ) {
        options.sseManager.handleNodeSse(rawUrl, req.headers, res);
        return;
      }
      const body =
        req.method !== "GET" && req.method !== "HEAD" ? await readNodeRequestBody(req) : undefined;
      const out = await handler({
        method: req.method || "GET",
        url: rawUrl,
        headers: req.headers,
        body,
      });
      writeNormalizedResponseToNodeRes(res, out);
    } catch {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: "Internal Server Error" }));
      }
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, options.host, () => {
      server.off("error", reject);
      resolve();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : options.port;
  const host = options.host;
  const url = `http://${host}:${actualPort}${options.basePath}`;

  return {
    port: actualPort,
    host,
    url,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

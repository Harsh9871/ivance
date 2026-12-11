import type { ServerResponse } from "node:http";
import type { NodeWatchEngine } from "../core/engine.js";
import { isAuthorizedRequest } from "./auth.js";

interface SseClient {
  write(chunk: string): void;
  close(): void;
}

export class SseStreamManager {
  private readonly clients = new Set<SseClient>();
  private readonly maxClients = 100;
  private readonly unsubFlush: () => void;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private pendingBroadcastTimer: NodeJS.Timeout | null = null;
  private lastBroadcastAt = 0;
  private readonly minBroadcastIntervalMs = 400;

  constructor(private readonly engine: NodeWatchEngine) {
    this.unsubFlush = engine.onFlush((count) => {
      this.scheduleBroadcast(count);
    });
  }

  private ensureHeartbeat(): void {
    if (this.heartbeatTimer || this.clients.size === 0) return;
    this.heartbeatTimer = setInterval(() => {
      const payload = `event: heartbeat\ndata: ${JSON.stringify({ ts: Date.now(), clients: this.clients.size })}\n\n`;
      for (const client of this.clients) {
        try {
          client.write(payload);
        } catch {
          this.removeClient(client);
        }
      }
    }, 10_000);
    this.heartbeatTimer.unref();
  }

  private removeClient(client: SseClient): void {
    this.clients.delete(client);
    if (this.clients.size === 0 && this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleBroadcast(count: number): void {
    if (this.clients.size === 0) return;
    const elapsed = Date.now() - this.lastBroadcastAt;
    if (elapsed >= this.minBroadcastIntervalMs) {
      this.broadcastUpdate(count);
      return;
    }
    if (!this.pendingBroadcastTimer) {
      this.pendingBroadcastTimer = setTimeout(() => {
        this.pendingBroadcastTimer = null;
        this.broadcastUpdate(count);
      }, this.minBroadcastIntervalMs - elapsed);
      this.pendingBroadcastTimer.unref();
    }
  }

  public broadcastUpdate(writtenCount = 0): void {
    if (this.clients.size === 0) return;
    this.lastBroadcastAt = Date.now();
    const payload = `event: update\ndata: ${JSON.stringify({ ts: this.lastBroadcastAt, count: writtenCount })}\n\n`;
    for (const client of this.clients) {
      try {
        client.write(payload);
      } catch {
        this.removeClient(client);
      }
    }
  }

  public authorize(
    reqUrl: string,
    headers: Record<string, string | string[] | undefined>
  ): { authorized: boolean; challengeBasic?: boolean } {
    const parsed = new URL(reqUrl, "http://127.0.0.1");
    const secretParam = parsed.searchParams.get("apiKey") || parsed.searchParams.get("secret");
    return isAuthorizedRequest(headers, secretParam, {
      ...this.engine.config.dashboard.auth,
      devtools: this.engine.config.dashboard.devtools,
    });
  }

  public handleNodeSse(
    reqUrl: string,
    headers: Record<string, string | string[] | undefined>,
    res: ServerResponse
  ): void {
    const auth = this.authorize(reqUrl, headers);
    if (!auth.authorized) {
      res.statusCode = 401;
      res.setHeader("content-type", "application/json; charset=utf-8");
      if (auth.challengeBasic) {
        res.setHeader("www-authenticate", 'Basic realm="NodeWatch SSE"');
      }
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }

    if (this.clients.size >= this.maxClients) {
      res.statusCode = 503;
      res.end(JSON.stringify({ error: "Too many active SSE stream clients" }));
      return;
    }

    res.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
      "access-control-allow-origin": "*",
    });

    const client: SseClient = {
      write: (chunk) => {
        if (!res.writableEnded && !res.destroyed) {
          res.write(chunk);
        }
      },
      close: () => {
        if (!res.writableEnded && !res.destroyed) {
          res.end();
        }
      },
    };

    this.clients.add(client);
    this.ensureHeartbeat();
    client.write(`event: connected\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`);

    const onClose = () => this.removeClient(client);
    res.once("close", onClose);
    res.once("error", onClose);
  }

  public createWebSseResponse(
    reqUrl: string,
    headers: Record<string, string | string[] | undefined>
  ): Response {
    const auth = this.authorize(reqUrl, headers);
    if (!auth.authorized) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "content-type": "application/json; charset=utf-8" },
      });
    }

    if (this.clients.size >= this.maxClients) {
      return new Response(JSON.stringify({ error: "Too many active SSE stream clients" }), {
        status: 503,
        headers: { "content-type": "application/json; charset=utf-8" },
      });
    }

    const encoder = new TextEncoder();
    let clientRef: SseClient | null = null;

    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        const client: SseClient = {
          write: (chunk) => {
            controller.enqueue(encoder.encode(chunk));
          },
          close: () => {
            try {
              controller.close();
            } catch {
              // ignore already closed
            }
          },
        };
        clientRef = client;
        this.clients.add(client);
        this.ensureHeartbeat();
        client.write(`event: connected\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`);
      },
      cancel: () => {
        if (clientRef) {
          this.removeClient(clientRef);
          clientRef = null;
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
        "access-control-allow-origin": "*",
      },
    });
  }

  public closeAll(): void {
    this.unsubFlush();
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.pendingBroadcastTimer) {
      clearTimeout(this.pendingBroadcastTimer);
      this.pendingBroadcastTimer = null;
    }
    for (const client of this.clients) {
      try {
        client.close();
      } catch {
        // ignore
      }
    }
    this.clients.clear();
  }
}

import crypto from "node:crypto";
import type { DashboardRequestHandler } from "../adapters/frameworks/base.js";
import type { HealthCollector } from "../collectors/health-collector.js";
import { sanitizeConfigForDisplay } from "../config/env.js";
import type { NodeWatchEngine } from "../core/engine.js";
import { renderDashboardHtml } from "../dashboard/ui.js";
import type {
  AlertStatus,
  AnalyticsEventType,
  CustomMetricType,
  JobStatus,
  SecurityEventType,
  SystemMetricSnapshot,
} from "../types/events.js";
import type { LogLevel } from "../types/config.js";
import { isAuthorizedRequest } from "./auth.js";

const CORS_ALLOW_HEADERS =
  "Content-Type, Authorization, X-NodeWatch-Key, X-Pyivance-Key, X-Ivance-Key, X-Ivance-Secret, X-Ivance-Trace-Id";
const NODIVANCE_VERSION = "5.0.1";

function jsonResponse(
  status: number,
  data: unknown,
  extraHeaders?: Record<string, string>
): { status: number; headers: Record<string, string>; body: string } {
  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": CORS_ALLOW_HEADERS,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-expose-headers": "X-Ivance-Trace-Id, X-Ivance-Runtime",
    ...extraHeaders,
  };
  return {
    status,
    headers,
    body: JSON.stringify(data),
  };
}

function parseOptionalInt(val: string | null): number | undefined {
  if (!val) return undefined;
  const num = Number(val);
  return Number.isFinite(num) ? Math.trunc(num) : undefined;
}

export function createDashboardRouter(
  engine: NodeWatchEngine,
  healthCollector: HealthCollector
): DashboardRequestHandler {
  const { dashboard } = engine.config;
  const basePath = dashboard.basePath;

  return async (req) => {
    if (!dashboard.enabled || dashboard.mode === "disabled") {
      return jsonResponse(404, { error: "NodeWatch dashboard and API are disabled." });
    }

    if (req.method === "OPTIONS") {
      return {
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": CORS_ALLOW_HEADERS,
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-expose-headers": "X-Ivance-Trace-Id, X-Ivance-Runtime",
        },
        body: "",
      };
    }

    const parsed = new URL(req.url, "http://127.0.0.1");
    let relPath = parsed.pathname;
    if (relPath.startsWith(basePath)) {
      relPath = relPath.slice(basePath.length) || "/";
    }

    // Serve UI shell in builtin mode (HTML loads and prompts for API key if needed; Basic Auth challenges immediately)
    if (relPath === "/" || relPath === "") {
      if (dashboard.mode === "api") {
        return jsonResponse(404, { error: "Built-in dashboard UI is disabled in api mode." });
      }
      if (dashboard.auth?.username && dashboard.auth?.password && !dashboard.auth?.apiKey) {
        const check = isAuthorizedRequest(req.headers, parsed.searchParams.get("apiKey"), dashboard.auth);
        if (!check.authorized) {
          return {
            status: 401,
            headers: {
              "www-authenticate": 'Basic realm="NodeWatch Dashboard"',
              "content-type": "text/plain",
            },
            body: "Unauthorized",
          };
        }
      }
      return {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
        },
        body: renderDashboardHtml(basePath, engine.config.app.name),
      };
    }

    if (!relPath.startsWith("/api")) {
      return jsonResponse(404, { error: "Not found" });
    }

    const authOptions = {
      ...dashboard.auth,
      devtools: dashboard.devtools,
    };
    const secretParam = parsed.searchParams.get("apiKey") || parsed.searchParams.get("secret");

    if (relPath === "/api/devtools/handshake") {
      const authCheck = isAuthorizedRequest(req.headers, secretParam, authOptions);
      const authRequired = Boolean(
        authOptions.apiKey ||
          authOptions.devtools?.secret ||
          (authOptions.username && authOptions.password)
      );
      return jsonResponse(200, {
        ok: true,
        runtime: "nodivance",
        version: NODIVANCE_VERSION,
        appName: engine.config.app.name,
        environment: engine.config.app.environment,
        projectId: engine.config.app.projectId,
        basePath,
        authRequired,
        secretEnvVar: "IVANCE_SECRET",
        traceHeaders: dashboard.devtools.traceHeaders,
        authenticated: authCheck.authorized,
      });
    }

    // Authenticate all API routes when auth is configured
    const authResult = isAuthorizedRequest(req.headers, secretParam, authOptions);
    if (!authResult.authorized) {
      const challengeHeaders: Record<string, string> | undefined = authResult.challengeBasic
        ? { "www-authenticate": 'Basic realm="NodeWatch API"' }
        : undefined;
      return jsonResponse(401, { error: "Unauthorized" }, challengeHeaders);
    }

    const apiPath = relPath.slice(4) || "/";
    const sp = parsed.searchParams;
    const projectId = sp.get("projectId") || engine.config.app.projectId;
    const from = parseOptionalInt(sp.get("from"));
    const to = parseOptionalInt(sp.get("to"));
    const limit = parseOptionalInt(sp.get("limit"));
    const offset = parseOptionalInt(sp.get("offset"));

    try {
      if (apiPath === "/health") {
        const snapshot = await engine.storage.queryLatestHealth(projectId);
        return jsonResponse(200, {
          status: "ok",
          live: healthCollector.getLiveStatus(),
          latestSnapshot: snapshot,
          internal: engine.getInternalStats(),
        });
      }

      if (apiPath === "/projects") {
        const projects = await engine.storage.listProjects();
        return jsonResponse(200, { projects });
      }

      if (apiPath === "/overview") {
        const [projects, metrics, errors, dbMetrics] = await Promise.all([
          engine.storage.listProjects(),
          engine.storage.queryMetrics({ projectId, from, to }),
          engine.storage.queryErrors({ projectId, from, to, limit: 5 }),
          engine.storage.queryDbMetrics({ projectId, limit: 10 }),
        ]);
        const project = projects.find((p) => p.id === projectId) ?? projects[0] ?? null;
        return jsonResponse(200, {
          project,
          metrics,
          recentErrors: errors.items,
          databases: dbMetrics,
          health: { live: healthCollector.getLiveStatus() },
        });
      }

      if (apiPath === "/metrics") {
        const metrics = await engine.storage.queryMetrics({ projectId, from, to });
        return jsonResponse(200, metrics);
      }

      if (apiPath === "/requests") {
        const requests = await engine.storage.queryRequests({
          projectId,
          from,
          to,
          limit,
          offset,
          statusCode: parseOptionalInt(sp.get("statusCode")),
          minStatus: parseOptionalInt(sp.get("minStatus")),
          slowOnly: sp.get("slowOnly") === "true",
          method: sp.get("method") || undefined,
          pathContains: sp.get("path") || undefined,
        });
        return jsonResponse(200, requests);
      }

      if (apiPath === "/logs") {
        const levelParam = sp.get("level") as LogLevel | null;
        const logs = await engine.storage.queryLogs({
          projectId,
          from,
          to,
          limit,
          offset,
          level: levelParam || undefined,
          search: sp.get("search") || undefined,
          traceId: sp.get("traceId") || undefined,
        });
        return jsonResponse(200, logs);
      }

      if (apiPath === "/errors") {
        const statusParam = sp.get("status") as "open" | "resolved" | "ignored" | null;
        const errors = await engine.storage.queryErrors({
          projectId,
          from,
          to,
          limit,
          offset,
          status: statusParam || undefined,
          search: sp.get("search") || undefined,
        });
        return jsonResponse(200, errors);
      }

      if (apiPath.startsWith("/errors/")) {
        const rest = apiPath.slice("/errors/".length);
        if (rest.endsWith("/status") && req.method === "POST") {
          const groupId = rest.slice(0, -"/status".length);
          const body = req.body ? (JSON.parse(req.body) as { status?: string }) : {};
          if (body.status !== "open" && body.status !== "resolved" && body.status !== "ignored") {
            return jsonResponse(400, { error: 'Invalid status: expected "open", "resolved", or "ignored"' });
          }
          const updated = await engine.storage.updateErrorStatus(groupId, body.status);
          return updated ? jsonResponse(200, { id: groupId, status: body.status }) : jsonResponse(404, { error: "Error group not found" });
        }
        const events = await engine.storage.queryErrorEvents(rest, limit ?? 50);
        return jsonResponse(200, { groupId: rest, events });
      }

      if (apiPath === "/traces" || apiPath.startsWith("/traces/")) {
        const traceId = (apiPath.startsWith("/traces/")
          ? decodeURIComponent(apiPath.slice("/traces/".length))
          : sp.get("traceId") || ""
        ).trim();
        if (!traceId) {
          return jsonResponse(400, { error: "Missing traceId" });
        }
        const [reqRes, logRes, slowRes, errorEvents] = await Promise.all([
          engine.storage.queryRequests({ projectId, traceId, limit: 20 }),
          engine.storage.queryLogs({ projectId, traceId, limit: 200 }),
          engine.storage.queryDbSlowQueries({ projectId, traceId, limit: 100 }),
          engine.storage.queryErrorEventsByTraceId
            ? engine.storage.queryErrorEventsByTraceId(traceId, projectId)
            : Promise.resolve([]),
        ]);
        const loggedQueries = logRes.items
          .filter((l) => l.meta?.kind === "db_query")
          .map((l) => ({
            id: l.id,
            timestamp: l.timestamp,
            level: l.level,
            connectionName: String(l.meta?.connectionName ?? ""),
            fingerprint: String(l.meta?.fingerprint ?? l.message),
            durationMs: Number(l.meta?.durationMs ?? 0),
            slow: Boolean(l.meta?.slow),
            ok: l.meta?.ok !== false,
            error: typeof l.meta?.error === "string" ? l.meta.error : undefined,
            route: typeof l.meta?.route === "string" ? l.meta.route : undefined,
            method: typeof l.meta?.method === "string" ? l.meta.method : undefined,
            traceId: l.traceId,
          }));
        const dbQueries =
          loggedQueries.length > 0
            ? loggedQueries
            : slowRes.map((sq) => ({
                id: sq.id,
                timestamp: sq.timestamp,
                level: "warn" as const,
                connectionName: sq.connectionName,
                fingerprint: sq.fingerprint,
                durationMs: sq.durationMs,
                slow: true,
                ok: true,
                route: sq.route,
                method: sq.method,
                traceId: sq.traceId,
              }));
        const appLogs = logRes.items.filter((l) => l.meta?.kind !== "db_query");
        return jsonResponse(200, {
          traceId,
          runtime: "nodivance",
          request: reqRes.items[0] ?? null,
          requests: reqRes.items,
          logs: appLogs,
          dbQueries,
          errors: errorEvents,
        });
      }

      if (apiPath === "/analytics") {
        const stepsRaw = sp.get("steps");
        const funnelSteps = stepsRaw
          ? stepsRaw.split(",").map((s) => s.trim()).filter(Boolean)
          : [];
        const analytics = await engine.storage.queryAnalytics({
          projectId,
          from,
          to,
          limit,
          funnelSteps,
          eventName: sp.get("eventName") || undefined,
        });
        return jsonResponse(200, analytics);
      }

      if (apiPath === "/custom-metrics") {
        const metricType = sp.get("type") as CustomMetricType | null;
        const metrics = await engine.storage.queryCustomMetrics({
          projectId,
          from,
          to,
          limit,
          name: sp.get("name") || undefined,
          metricType: metricType || undefined,
        });
        return jsonResponse(200, metrics);
      }

      if (apiPath === "/security") {
        const eventType = sp.get("eventType") as SecurityEventType | null;
        const events = await engine.storage.querySecurityEvents({
          projectId,
          from,
          to,
          limit,
          eventType: eventType || undefined,
        });
        return jsonResponse(200, { events });
      }

      if (apiPath === "/databases") {
        const connectionName = sp.get("connectionName") || undefined;
        const qLimit = Math.min(limit ?? 50, 200);
        const qOffset = offset ?? 0;
        const [metrics, slowQueries, dbLogRows] = await Promise.all([
          engine.storage.queryDbMetrics({ projectId, from, to, limit, connectionName }),
          engine.storage.queryDbSlowQueries({ projectId, from, to, limit, connectionName }),
          engine.storage.queryLogs({
            projectId,
            from,
            to,
            limit: qLimit,
            offset: qOffset,
            search: connectionName ? `[DB:${connectionName}]` : "[DB:",
          }),
        ]);
        const queryLogs = dbLogRows.items
          .filter((l) => l.meta?.kind === "db_query" && (!connectionName || l.meta?.connectionName === connectionName))
          .map((l) => ({
            id: l.id,
            timestamp: l.timestamp,
            level: l.level,
            connectionName: String(l.meta?.connectionName ?? ""),
            fingerprint: String(l.meta?.fingerprint ?? l.message),
            durationMs: Number(l.meta?.durationMs ?? 0),
            slow: Boolean(l.meta?.slow),
            ok: l.meta?.ok !== false,
            error: typeof l.meta?.error === "string" ? l.meta.error : undefined,
            traceId: l.traceId,
          }));
        return jsonResponse(200, {
          metrics,
          slowQueries,
          queryLogs,
          queryLogsTotal: dbLogRows.total,
          queryLogsLimit: dbLogRows.limit,
          queryLogsOffset: dbLogRows.offset,
        });
      }

      if (apiPath === "/server") {
        const serverId = sp.get("serverId") || undefined;
        const history = await engine.storage.querySystemMetrics({ projectId, serverId, from, to, limit });
        return jsonResponse(200, {
          latest: history[0] ?? null,
          history: [...history].reverse(),
        });
      }

      if (apiPath === "/jobs") {
        const statusParam = sp.get("status") as JobStatus | null;
        const summary = await engine.storage.queryJobs({
          projectId,
          from,
          to,
          limit,
          status: statusParam || undefined,
          queueName: sp.get("queueName") || undefined,
          jobName: sp.get("jobName") || undefined,
        });
        return jsonResponse(200, summary);
      }

      if (apiPath === "/alerts") {
        const statusParam = sp.get("status") as AlertStatus | null;
        const alerts = await engine.storage.queryAlerts({
          projectId,
          from,
          to,
          limit,
          status: statusParam || undefined,
        });
        return jsonResponse(200, { alerts });
      }

      if (apiPath === "/ingest/system" && req.method === "POST") {
        const parsedBody = req.body ? (JSON.parse(req.body) as {
          project?: { id?: string; name?: string; environment?: string; serverId?: string };
          metrics?: Array<Omit<SystemMetricSnapshot, "kind" | "id" | "projectId">>;
        }) : null;
        if (!parsedBody || !Array.isArray(parsedBody.metrics)) {
          return jsonResponse(400, { error: "Invalid payload: expected { metrics: [...] }" });
        }

        const targetProjectId = parsedBody.project?.id || projectId;
        const now = Date.now();
        if (parsedBody.project?.id && parsedBody.project?.name) {
          await engine.storage.upsertProject({
            id: targetProjectId,
            name: parsedBody.project.name,
            environment: parsedBody.project.environment || "production",
            serverId: parsedBody.project.serverId || "remote-agent",
            createdAt: now,
            lastSeenAt: now,
          });
        }

        for (const m of parsedBody.metrics) {
          engine.recordSystemMetric({ ...m, projectId: targetProjectId });
        }
        await engine.flush();
        return jsonResponse(200, { accepted: parsedBody.metrics.length });
      }

      if (apiPath === "/ingest/telemetry" && req.method === "POST") {
        const parsedBody = req.body ? (JSON.parse(req.body) as {
          project?: { id?: string; name?: string; environment?: string; serverId?: string };
          logs?: Array<{ level?: LogLevel; message: string; meta?: Record<string, unknown> }>;
          analytics?: Array<{
            visitorId: string;
            sessionId: string;
            eventType: AnalyticsEventType;
            eventName: string;
            path?: string;
            referrer?: string;
            value?: number;
            meta?: Record<string, unknown>;
          }>;
        }) : null;
        if (!parsedBody) {
          return jsonResponse(400, { error: "Invalid JSON payload" });
        }

        const targetProjectId = parsedBody.project?.id || projectId;
        const now = Date.now();
        if (parsedBody.project?.id && parsedBody.project?.name) {
          await engine.storage.upsertProject({
            id: targetProjectId,
            name: parsedBody.project.name,
            environment: parsedBody.project.environment || "production",
            serverId: parsedBody.project.serverId || "remote-node",
            createdAt: now,
            lastSeenAt: now,
          });
        }

        let accepted = 0;
        for (const a of parsedBody.analytics ?? []) {
          engine.recordAnalytics({ ...a, projectId: targetProjectId });
          accepted++;
        }
        if (Array.isArray(parsedBody.logs)) {
          for (const l of parsedBody.logs) {
            engine.enqueue({
              kind: "log",
              id: crypto.randomUUID(),
              projectId: targetProjectId,
              timestamp: now,
              level: l.level ?? "info",
              message: engine.redactor.redactString(l.message),
              meta: l.meta ? (engine.redactor.redactObject(l.meta) as Record<string, unknown>) : undefined,
            });
            accepted++;
          }
        }
        await engine.flush();
        return jsonResponse(200, { accepted, projectId: targetProjectId });
      }

      if (apiPath === "/config") {
        return jsonResponse(200, sanitizeConfigForDisplay(engine.config));
      }

      return jsonResponse(404, { error: `Unknown NodeWatch API endpoint: ${apiPath}` });
    } catch (err) {
      const msg = engine.redactor.redactString(err instanceof Error ? err.message : String(err));
      return jsonResponse(500, { error: msg });
    }
  };
}

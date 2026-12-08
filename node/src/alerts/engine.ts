import crypto from "node:crypto";
import type { NodeWatchEngine } from "../core/engine.js";
import type { AlertRecord, AlertSeverity } from "../types/events.js";
import { type AlertTransportResult, sendEmailAlertSmtp, sendTelegramAlert, sendWebhookAlert } from "./channels.js";

export interface AlertDispatchHandlers {
  telegram?: typeof sendTelegramAlert;
  email?: typeof sendEmailAlertSmtp;
  webhook?: typeof sendWebhookAlert;
  fetchImpl?: typeof fetch;
}

interface RuleEvaluation {
  ruleName: string;
  metric: string;
  value: number;
  threshold: number;
  severity: AlertSeverity;
  triggered: boolean;
  message: string;
}

export class AlertEngine {
  private timer: NodeJS.Timeout | null = null;
  private evaluating = false;
  private readonly activeAlerts = new Map<string, AlertRecord>();
  private readonly lastNotifiedAt = new Map<string, number>();

  constructor(
    private readonly engine: NodeWatchEngine,
    private readonly handlers: AlertDispatchHandlers = {}
  ) {}

  public start(): void {
    if (!this.engine.config.alerts.enabled || this.timer) return;
    this.timer = setInterval(() => {
      void this.evaluateOnce();
    }, this.engine.config.alerts.evaluationIntervalMs);
    this.timer.unref();
  }

  public async evaluateOnce(now = Date.now()): Promise<AlertRecord[]> {
    if (this.evaluating) return [];
    this.evaluating = true;
    const processed: AlertRecord[] = [];

    try {
      const cfg = this.engine.config;
      const projectId = cfg.app.projectId;
      const th = cfg.alerts.thresholds;
      const windowFrom = now - Math.max(cfg.alerts.evaluationIntervalMs * 2, 60_000);

      const [sysRows, reqMetrics, dbRows, jobsSummary] = await Promise.all([
        this.engine.storage.querySystemMetrics({ projectId, limit: 1 }),
        this.engine.storage.queryMetrics({ projectId, from: windowFrom, to: now }),
        this.engine.storage.queryDbMetrics({ projectId, limit: 10 }),
        this.engine.storage.queryJobs({ projectId, from: windowFrom, to: now, limit: 1 }),
      ]);

      const evaluations: RuleEvaluation[] = [];

      const latestSys = sysRows[0];
      if (latestSys) {
        evaluations.push({
          ruleName: "high_cpu_usage",
          metric: "cpuPercent",
          value: latestSys.cpuPercent,
          threshold: th.cpuPercent,
          severity: "critical",
          triggered: latestSys.cpuPercent >= th.cpuPercent,
          message: `Host ${latestSys.serverId} CPU at ${latestSys.cpuPercent}%`,
        });
        evaluations.push({
          ruleName: "high_memory_usage",
          metric: "memPercent",
          value: latestSys.memPercent,
          threshold: th.memPercent,
          severity: "critical",
          triggered: latestSys.memPercent >= th.memPercent,
          message: `Host ${latestSys.serverId} RAM at ${latestSys.memPercent}%`,
        });
        evaluations.push({
          ruleName: "high_disk_usage",
          metric: "diskPercent",
          value: latestSys.diskPercent,
          threshold: th.diskPercent,
          severity: "warn",
          triggered: latestSys.diskPercent >= th.diskPercent,
          message: `Host ${latestSys.serverId} Disk at ${latestSys.diskPercent}%`,
        });
      }

      if (reqMetrics.totalRequests >= 5) {
        evaluations.push({
          ruleName: "api_error_spike",
          metric: "errorRatePercent",
          value: reqMetrics.errorRatePercent,
          threshold: th.errorRatePercent,
          severity: "critical",
          triggered: reqMetrics.errorRatePercent >= th.errorRatePercent,
          message: `API 5xx error rate at ${reqMetrics.errorRatePercent}% (${reqMetrics.errorRequests}/${reqMetrics.totalRequests})`,
        });
      }

      // Check latest status per DB connection
      const seenDb = new Set<string>();
      for (const db of dbRows) {
        if (seenDb.has(db.connectionName)) continue;
        seenDb.add(db.connectionName);

        evaluations.push({
          ruleName: `db_down:${db.connectionName}`,
          metric: "dbStatus",
          value: db.status === "down" ? 1 : 0,
          threshold: 1,
          severity: "critical",
          triggered: db.status === "down",
          message: `Database "${db.connectionName}" (${db.dbType}) is down: ${db.error ?? "unreachable"}`,
        });

        if (db.maxConnections && db.maxConnections > 0) {
          const used = (db.activeConnections ?? 0) + (db.idleConnections ?? 0);
          const util = Number(((used / db.maxConnections) * 100).toFixed(2));
          evaluations.push({
            ruleName: `db_pool_exhaustion:${db.connectionName}`,
            metric: "dbPoolUtilizationPercent",
            value: util,
            threshold: th.dbPoolUtilizationPercent,
            severity: "warn",
            triggered: util >= th.dbPoolUtilizationPercent,
            message: `Database "${db.connectionName}" pool utilization at ${util}% (${used}/${db.maxConnections})`,
          });
        }
      }

      evaluations.push({
        ruleName: "job_failure_spike",
        metric: "failedJobsWindow",
        value: jobsSummary.failed,
        threshold: th.failedJobsWindow,
        severity: "warn",
        triggered: jobsSummary.failed >= th.failedJobsWindow,
        message: `${jobsSummary.failed} background jobs failed in recent window`,
      });

      const channels = this.getConfiguredChannelNames();
      const cooldownMs = cfg.alerts.cooldownMs;

      for (const ev of evaluations) {
        const existing = this.activeAlerts.get(ev.ruleName);
        if (ev.triggered) {
          const lastSent = this.lastNotifiedAt.get(ev.ruleName) ?? 0;
          const shouldNotify = !existing || now - lastSent >= cooldownMs;
          const record: AlertRecord = existing
            ? { ...existing, value: ev.value, message: ev.message, status: "firing" }
            : {
                id: crypto.randomUUID(),
                projectId,
                ruleName: ev.ruleName,
                severity: ev.severity,
                metric: ev.metric,
                value: ev.value,
                threshold: ev.threshold,
                message: ev.message,
                channels,
                status: "firing",
                firedAt: now,
              };

          this.activeAlerts.set(ev.ruleName, record);
          await this.engine.storage.upsertAlert(record);
          processed.push(record);

          if (shouldNotify && channels.length > 0) {
            this.lastNotifiedAt.set(ev.ruleName, now);
            await this.dispatch(record);
          }
        } else if (existing && existing.status === "firing") {
          const resolved: AlertRecord = {
            ...existing,
            value: ev.value,
            status: "resolved",
            resolvedAt: now,
            message: `${ev.ruleName} recovered (${ev.metric} = ${ev.value})`,
          };
          this.activeAlerts.delete(ev.ruleName);
          this.lastNotifiedAt.delete(ev.ruleName);
          await this.engine.storage.upsertAlert(resolved);
          processed.push(resolved);
          if (channels.length > 0) {
            await this.dispatch(resolved);
          }
        }
      }
    } finally {
      this.evaluating = false;
    }

    return processed;
  }

  private getConfiguredChannelNames(): string[] {
    const names: string[] = [];
    const alerts = this.engine.config.alerts;
    if (alerts.telegram && (alerts.telegram.enabled ?? true) && alerts.telegram.botToken && alerts.telegram.chatId) {
      names.push("telegram");
    }
    if (alerts.email && (alerts.email.enabled ?? true) && alerts.email.host && alerts.email.from) {
      names.push("email");
    }
    if (alerts.webhook && (alerts.webhook.enabled ?? true) && alerts.webhook.url) {
      names.push("webhook");
    }
    return names;
  }

  private async dispatch(alert: AlertRecord): Promise<AlertTransportResult[]> {
    const alerts = this.engine.config.alerts;
    const tasks: Array<Promise<AlertTransportResult>> = [];

    if (alerts.telegram && (alerts.telegram.enabled ?? true) && alerts.telegram.botToken && alerts.telegram.chatId) {
      const fn = this.handlers.telegram ?? sendTelegramAlert;
      tasks.push(fn(alerts.telegram, alert, this.handlers.fetchImpl));
    }
    if (alerts.email && (alerts.email.enabled ?? true) && alerts.email.host && alerts.email.from) {
      const fn = this.handlers.email ?? sendEmailAlertSmtp;
      tasks.push(fn(alerts.email, alert));
    }
    if (alerts.webhook && (alerts.webhook.enabled ?? true) && alerts.webhook.url) {
      const fn = this.handlers.webhook ?? sendWebhookAlert;
      tasks.push(fn(alerts.webhook, alert, this.handlers.fetchImpl));
    }

    return Promise.all(tasks);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

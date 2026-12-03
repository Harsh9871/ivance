import crypto from "node:crypto";
import type { NodeWatchEngine } from "../core/engine.js";
import type { JobStatus } from "../types/events.js";

export interface TrackJobOptions {
  jobId?: string;
  queueName?: string;
  attempts?: number;
  meta?: Record<string, unknown>;
}

export interface RecordJobInput {
  jobName: string;
  jobId?: string;
  queueName?: string;
  status: JobStatus;
  durationMs?: number;
  attempts?: number;
  errorMessage?: string;
  meta?: Record<string, unknown>;
}

export function recordJobEvent(engine: NodeWatchEngine, input: RecordJobInput): void {
  engine.recordJob({
    jobName: input.jobName,
    jobId: input.jobId ?? crypto.randomUUID(),
    queueName: input.queueName ?? "default",
    status: input.status,
    durationMs: input.durationMs,
    attempts: input.attempts ?? 1,
    errorMessage: input.errorMessage,
    meta: input.meta,
  });
}

export async function trackJobExecution<T>(
  engine: NodeWatchEngine,
  jobName: string,
  fn: () => Promise<T> | T,
  options: TrackJobOptions = {}
): Promise<T> {
  const jobId = options.jobId ?? crypto.randomUUID();
  const queueName = options.queueName ?? "default";
  const attempts = options.attempts ?? 1;
  const startNs = process.hrtime.bigint();

  engine.recordJob({
    jobName,
    jobId,
    queueName,
    status: "active",
    attempts,
    meta: options.meta,
  });

  try {
    const result = await fn();
    const durationMs = Number((Number(process.hrtime.bigint() - startNs) / 1e6).toFixed(3));
    engine.recordJob({
      jobName,
      jobId,
      queueName,
      status: "completed",
      durationMs,
      attempts,
      meta: options.meta,
    });
    return result;
  } catch (err) {
    const durationMs = Number((Number(process.hrtime.bigint() - startNs) / 1e6).toFixed(3));
    const errorMessage = err instanceof Error ? err.message : String(err);
    engine.recordJob({
      jobName,
      jobId,
      queueName,
      status: "failed",
      durationMs,
      attempts,
      errorMessage,
      meta: options.meta,
    });
    engine.captureError(err, { source: "background_job", jobName, jobId, queueName, attempts });
    throw err;
  }
}

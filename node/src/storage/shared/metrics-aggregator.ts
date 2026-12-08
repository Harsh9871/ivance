import type { AnalyticsSummary, CustomMetricAggregation, CustomMetricsSummary, RequestMetricsSummary } from "../../types/adapters.js";
import type { AnalyticsTelemetryEvent, CustomMetricEvent } from "../../types/events.js";

export interface RawRequestMetricRow {
  timestamp: number;
  method: string;
  routeKey: string;
  statusCode: number;
  durationMs: number;
  isSlow: boolean;
}

function computePercentile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return 0;
  const idx = Math.min(sortedAsc.length - 1, Math.max(0, Math.ceil((p / 100) * sortedAsc.length) - 1));
  return Number((sortedAsc[idx] ?? 0).toFixed(2));
}

export function aggregateRequestMetrics(
  rows: RawRequestMetricRow[],
  from: number,
  to: number
): RequestMetricsSummary {
  const totalRequests = rows.length;
  if (totalRequests === 0) {
    return {
      totalRequests: 0,
      errorRequests: 0,
      errorRatePercent: 0,
      slowRequests: 0,
      avgDurationMs: 0,
      p95DurationMs: 0,
      p99DurationMs: 0,
      rpm: 0,
      statusBuckets: { "2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0 },
      topSlowRoutes: [],
      timeSeries: [],
    };
  }

  let errorRequests = 0;
  let slowRequests = 0;
  let durationSum = 0;
  const durations: number[] = [];
  const statusBuckets: Record<string, number> = { "2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0 };
  const routeMap = new Map<string, { method: string; route: string; count: number; totalMs: number; maxMs: number }>();
  const bucketSizeMs = 60_000;
  const seriesMap = new Map<number, { requests: number; errors: number; totalMs: number }>();

  for (const r of rows) {
    durations.push(r.durationMs);
    durationSum += r.durationMs;
    if (r.statusCode >= 500) errorRequests++;
    if (r.isSlow) slowRequests++;

    const bucketKey = `${Math.floor(r.statusCode / 100)}xx`;
    statusBuckets[bucketKey] = (statusBuckets[bucketKey] ?? 0) + 1;

    const rKey = `${r.method} ${r.routeKey}`;
    const existingRoute = routeMap.get(rKey);
    if (existingRoute) {
      existingRoute.count++;
      existingRoute.totalMs += r.durationMs;
      if (r.durationMs > existingRoute.maxMs) existingRoute.maxMs = r.durationMs;
    } else {
      routeMap.set(rKey, { method: r.method, route: r.routeKey, count: 1, totalMs: r.durationMs, maxMs: r.durationMs });
    }

    const tsBucket = Math.floor(r.timestamp / bucketSizeMs) * bucketSizeMs;
    const existingSeries = seriesMap.get(tsBucket);
    if (existingSeries) {
      existingSeries.requests++;
      if (r.statusCode >= 500) existingSeries.errors++;
      existingSeries.totalMs += r.durationMs;
    } else {
      seriesMap.set(tsBucket, { requests: 1, errors: r.statusCode >= 500 ? 1 : 0, totalMs: r.durationMs });
    }
  }

  durations.sort((a, b) => a - b);
  const windowMinutes = Math.max(1, (to - from) / 60_000);

  const topSlowRoutes = Array.from(routeMap.values())
    .map((item) => ({
      method: item.method,
      route: item.route,
      count: item.count,
      avgDurationMs: Number((item.totalMs / item.count).toFixed(2)),
      maxDurationMs: Number(item.maxMs.toFixed(2)),
    }))
    .sort((a, b) => b.avgDurationMs - a.avgDurationMs)
    .slice(0, 10);

  const timeSeries = Array.from(seriesMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([bucketTs, val]) => ({
      bucketTs,
      requests: val.requests,
      errors: val.errors,
      avgDurationMs: Number((val.totalMs / val.requests).toFixed(2)),
    }));

  return {
    totalRequests,
    errorRequests,
    errorRatePercent: Number(((errorRequests / totalRequests) * 100).toFixed(2)),
    slowRequests,
    avgDurationMs: Number((durationSum / totalRequests).toFixed(2)),
    p95DurationMs: computePercentile(durations, 95),
    p99DurationMs: computePercentile(durations, 99),
    rpm: Number((totalRequests / windowMinutes).toFixed(2)),
    statusBuckets,
    topSlowRoutes,
    timeSeries,
  };
}

export function aggregateAnalyticsEvents(
  events: Array<Omit<AnalyticsTelemetryEvent, "kind">>,
  funnelSteps: string[] = [],
  recentLimit = 50
): AnalyticsSummary {
  const visitors = new Set<string>();
  const sessions = new Set<string>();
  const convertingSessions = new Set<string>();
  const eventMap = new Map<string, { eventName: string; eventType: string; count: number; totalValue: number }>();
  const stepSessions = new Map<string, Set<string>>();

  let pageviews = 0;
  let customEvents = 0;
  let conversions = 0;

  for (const ev of events) {
    visitors.add(ev.visitorId);
    sessions.add(ev.sessionId);

    if (ev.eventType === "pageview") pageviews++;
    else if (ev.eventType === "custom") customEvents++;
    else if (ev.eventType === "conversion") {
      conversions++;
      convertingSessions.add(ev.sessionId);
    }

    const key = `${ev.eventType}:${ev.eventName}`;
    const existing = eventMap.get(key);
    const val = ev.value ?? 0;
    if (existing) {
      existing.count++;
      existing.totalValue += val;
    } else {
      eventMap.set(key, { eventName: ev.eventName, eventType: ev.eventType, count: 1, totalValue: val });
    }

    let set = stepSessions.get(ev.eventName);
    if (!set) {
      set = new Set<string>();
      stepSessions.set(ev.eventName, set);
    }
    set.add(ev.sessionId);
  }

  // Sequential funnel evaluation across ordered step names
  const funnel: AnalyticsSummary["funnel"] = [];
  if (funnelSteps.length > 0) {
    let eligibleSessions: Set<string> | null = null;
    let firstCount = 0;

    for (let i = 0; i < funnelSteps.length; i++) {
      const step = funnelSteps[i]!;
      const reached = stepSessions.get(step) ?? new Set<string>();
      if (i === 0) {
        eligibleSessions = new Set(reached);
        firstCount = eligibleSessions.size;
      } else {
        const nextEligible = new Set<string>();
        for (const s of eligibleSessions ?? []) {
          if (reached.has(s)) nextEligible.add(s);
        }
        eligibleSessions = nextEligible;
      }
      const count = eligibleSessions.size;
      funnel.push({
        step,
        sessions: count,
        conversionPercent: firstCount > 0 ? Number(((count / firstCount) * 100).toFixed(2)) : 0,
      });
    }
  }

  const topEvents = Array.from(eventMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 15);

  const sortedRecent = [...events].sort((a, b) => b.timestamp - a.timestamp).slice(0, recentLimit);

  return {
    uniqueVisitors: visitors.size,
    uniqueSessions: sessions.size,
    pageviews,
    customEvents,
    conversions,
    conversionRatePercent:
      sessions.size > 0 ? Number(((convertingSessions.size / sessions.size) * 100).toFixed(2)) : 0,
    topEvents,
    funnel,
    recent: sortedRecent,
  };
}

export function aggregateCustomMetrics(
  events: Array<Omit<CustomMetricEvent, "kind">>,
  recentLimit = 100
): CustomMetricsSummary {
  const byName = new Map<string, CustomMetricAggregation>();
  const sortedAsc = [...events].sort((a, b) => a.timestamp - b.timestamp);

  for (const ev of sortedAsc) {
    const key = `${ev.metricType}:${ev.name}`;
    const existing = byName.get(key);
    if (existing) {
      existing.count++;
      existing.sum = Number((existing.sum + ev.value).toFixed(4));
      existing.latest = ev.value;
      if (ev.value < existing.min) existing.min = ev.value;
      if (ev.value > existing.max) existing.max = ev.value;
      existing.avg = Number((existing.sum / existing.count).toFixed(4));
    } else {
      byName.set(key, {
        name: ev.name,
        metricType: ev.metricType,
        count: 1,
        sum: ev.value,
        latest: ev.value,
        min: ev.value,
        max: ev.value,
        avg: ev.value,
      });
    }
  }

  return {
    series: Array.from(byName.values()),
    recent: [...sortedAsc].reverse().slice(0, recentLimit),
  };
}

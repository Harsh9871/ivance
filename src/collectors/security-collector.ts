import type { NodeWatchEngine } from "../core/engine.js";

const SUSPICIOUS_PATTERNS: Array<{ reason: string; re: RegExp }> = [
  { reason: "path_traversal", re: /\.\.[/\\]/i },
  { reason: "sensitive_dotfile_probe", re: /\/\.(env|git|htaccess|htpasswd)\b/i },
  { reason: "sql_injection_probe", re: /(\bunion\s+select\b|\bor\s+1\s*=\s*1\b|;--)/i },
  { reason: "xss_probe", re: /<script\b/i },
];

export function detectSuspiciousRequest(
  rawUrl: string,
  headers: Record<string, string | string[] | undefined>
): string | null {
  let decoded = rawUrl;
  try {
    decoded = decodeURIComponent(rawUrl);
  } catch {
    decoded = rawUrl;
  }

  for (const pat of SUSPICIOUS_PATTERNS) {
    if (pat.re.test(decoded)) {
      return pat.reason;
    }
  }

  const uaRaw = headers["user-agent"];
  const ua = Array.isArray(uaRaw) ? uaRaw[0] : uaRaw;
  if (ua && /\b(sqlmap|nikto|nessus|masscan)\b/i.test(ua)) {
    return "scanner_user_agent";
  }

  return null;
}

export function inspectAndRecordSuspiciousRequest(
  engine: NodeWatchEngine,
  rawUrl: string,
  headers: Record<string, string | string[] | undefined>,
  ip?: string
): void {
  if (!engine.config.monitoring.security || !engine.config.security.detectSuspiciousRequests) {
    return;
  }
  const reason = detectSuspiciousRequest(rawUrl, headers);
  if (reason) {
    engine.recordSecurityEvent({
      eventType: "suspicious_request",
      severity: "high",
      ip,
      path: rawUrl,
      details: { reason },
    });
  }
}

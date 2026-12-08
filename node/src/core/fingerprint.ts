import crypto from "node:crypto";

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const HEX_RE = /\b0x[0-9a-f]+\b/gi;
const NUM_RE = /\b\d+\b/g;

export interface ParsedErrorInfo {
  name: string;
  message: string;
  stackTrace?: string;
  fingerprint: string;
}

function normalizeMessage(msg: string): string {
  return msg.replace(UUID_RE, "<uuid>").replace(HEX_RE, "<hex>").replace(NUM_RE, "<num>").trim();
}

function extractTopAppFrame(stack?: string): string {
  if (!stack) return "";
  const lines = stack.split("\n").slice(1);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (!trimmed.includes("node_modules") && !trimmed.includes("node:internal")) {
      return trimmed.replace(/:\d+:\d+\)?$/, "");
    }
  }
  return lines[0]?.trim() ?? "";
}

export function normalizeAndFingerprintError(err: unknown): ParsedErrorInfo {
  let name = "Error";
  let message = "Unknown error";
  let stackTrace: string | undefined;

  if (err instanceof Error) {
    name = err.name || "Error";
    message = err.message || err.name;
    stackTrace = err.stack;
  } else if (typeof err === "string") {
    name = "Error";
    message = err;
  } else if (err && typeof err === "object") {
    const rec = err as Record<string, unknown>;
    name = typeof rec.name === "string" ? rec.name : "Error";
    message = typeof rec.message === "string" ? rec.message : JSON.stringify(err);
    stackTrace = typeof rec.stack === "string" ? rec.stack : undefined;
  }

  const normalizedMsg = normalizeMessage(message);
  const topFrame = extractTopAppFrame(stackTrace);
  const fingerprint = crypto
    .createHash("sha256")
    .update(`${name}|${normalizedMsg}|${topFrame}`)
    .digest("hex")
    .slice(0, 24);

  return {
    name,
    message,
    stackTrace,
    fingerprint,
  };
}

import crypto from "node:crypto";
import type { DashboardAuthConfig } from "../types/config.js";

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isAuthorizedRequest(
  headers: Record<string, string | string[] | undefined>,
  queryApiKey: string | null,
  auth?: DashboardAuthConfig
): { authorized: boolean; challengeBasic?: boolean } {
  if (!auth || (!auth.apiKey && !(auth.username && auth.password))) {
    return { authorized: true };
  }

  const xKeyRaw = headers["x-nodewatch-key"];
  const xKey = Array.isArray(xKeyRaw) ? xKeyRaw[0] : xKeyRaw;
  if (auth.apiKey && xKey && timingSafeEquals(xKey, auth.apiKey)) {
    return { authorized: true };
  }

  if (auth.apiKey && queryApiKey && timingSafeEquals(queryApiKey, auth.apiKey)) {
    return { authorized: true };
  }

  const authHeaderRaw = headers.authorization;
  const authHeader = Array.isArray(authHeaderRaw) ? authHeaderRaw[0] : authHeaderRaw;

  if (authHeader) {
    if (auth.apiKey && authHeader.toLowerCase().startsWith("bearer ")) {
      const token = authHeader.slice(7).trim();
      if (timingSafeEquals(token, auth.apiKey)) {
        return { authorized: true };
      }
    }

    if (auth.username && auth.password && authHeader.toLowerCase().startsWith("basic ")) {
      const encoded = authHeader.slice(6).trim();
      const decoded = Buffer.from(encoded, "base64").toString("utf8");
      const colonIdx = decoded.indexOf(":");
      if (colonIdx !== -1) {
        const user = decoded.slice(0, colonIdx);
        const pass = decoded.slice(colonIdx + 1);
        if (timingSafeEquals(user, auth.username) && timingSafeEquals(pass, auth.password)) {
          return { authorized: true };
        }
      }
    }
  }

  return {
    authorized: false,
    challengeBasic: Boolean(auth.username && auth.password && !auth.apiKey),
  };
}

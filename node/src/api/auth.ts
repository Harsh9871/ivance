import crypto from "node:crypto";
import type { DashboardAuthConfig } from "../types/config.js";

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface AuthCheckOptions {
  apiKey?: string;
  username?: string;
  password?: string;
  devtools?: { secret?: string };
}

export function isAuthorizedRequest(
  headers: Record<string, string | string[] | undefined>,
  queryApiKey: string | null,
  auth?: AuthCheckOptions | DashboardAuthConfig
): { authorized: boolean; challengeBasic?: boolean } {
  const devtoolsSecret = (auth as AuthCheckOptions | undefined)?.devtools?.secret;
  const effectiveKey = auth?.apiKey || devtoolsSecret;
  if (!auth || (!effectiveKey && !(auth.username && auth.password))) {
    return { authorized: true };
  }

  const candidateSecrets = [auth.apiKey, devtoolsSecret].filter((v): v is string => Boolean(v));

  for (const hdrName of ["x-ivance-secret", "x-ivance-key", "x-nodewatch-key", "x-pyivance-key"]) {
    const raw = headers[hdrName];
    const val = Array.isArray(raw) ? raw[0] : raw;
    if (val && candidateSecrets.some((sec) => timingSafeEquals(val, sec))) {
      return { authorized: true };
    }
  }

  if (queryApiKey && candidateSecrets.some((sec) => timingSafeEquals(queryApiKey, sec))) {
    return { authorized: true };
  }

  const authHeaderRaw = headers.authorization;
  const authHeader = Array.isArray(authHeaderRaw) ? authHeaderRaw[0] : authHeaderRaw;

  if (authHeader) {
    if (candidateSecrets.length > 0 && authHeader.toLowerCase().startsWith("bearer ")) {
      const token = authHeader.slice(7).trim();
      if (candidateSecrets.some((sec) => timingSafeEquals(token, sec))) {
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
    challengeBasic: Boolean(auth.username && auth.password && candidateSecrets.length === 0),
  };
}

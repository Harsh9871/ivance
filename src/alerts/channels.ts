import net from "node:net";
import tls from "node:tls";
import type { EmailAlertConfig, TelegramAlertConfig, WebhookAlertConfig } from "../types/config.js";
import type { AlertRecord } from "../types/events.js";

export type AlertTransportResult = { channel: string; ok: boolean; error?: string };

export async function sendTelegramAlert(
  config: TelegramAlertConfig,
  alert: AlertRecord,
  fetchImpl: typeof fetch = fetch
): Promise<AlertTransportResult> {
  const icon = alert.status === "resolved" ? "✅ RESOLVED" : alert.severity === "critical" ? "🚨 CRITICAL" : "⚠️ ALERT";
  const text = [
    `${icon}: ${alert.ruleName}`,
    `Metric: ${alert.metric} = ${alert.value} (threshold: ${alert.threshold})`,
    `Details: ${alert.message}`,
    `Time: ${new Date(alert.status === "resolved" && alert.resolvedAt ? alert.resolvedAt : alert.firedAt).toISOString()}`,
  ].join("\n");

  try {
    const res = await fetchImpl(`https://api.telegram.org/bot${config.botToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: config.chatId,
        text,
      }),
    });
    if (!res.ok) {
      return { channel: "telegram", ok: false, error: `Telegram API returned HTTP ${res.status}` };
    }
    return { channel: "telegram", ok: true };
  } catch (err) {
    return { channel: "telegram", ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function readSmtpLine(socket: net.Socket | tls.TLSSocket, timeoutMs = 10_000): Promise<{ code: number; text: string }> {
  return new Promise((resolve, reject) => {
    let buffer = "";
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("SMTP response timeout"));
    }, timeoutMs);

    const onData = (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split("\r\n");
      // Multiline SMTP replies use '-' after code; final line uses ' '
      for (let i = 0; i < lines.length - 1; i++) {
        const line = lines[i] ?? "";
        const m = /^(\d{3})([ -])(.*)$/.exec(line);
        if (m && m[2] === " ") {
          cleanup();
          resolve({ code: Number(m[1]), text: lines.slice(0, i + 1).join("\n") });
          return;
        }
      }
    };

    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };

    const cleanup = () => {
      clearTimeout(timer);
      socket.off("data", onData);
      socket.off("error", onError);
    };

    socket.on("data", onData);
    socket.on("error", onError);
  });
}

async function smtpCommand(
  socket: net.Socket | tls.TLSSocket,
  cmd: string,
  expectedCodes: number[]
): Promise<{ code: number; text: string }> {
  socket.write(`${cmd}\r\n`);
  const res = await readSmtpLine(socket);
  if (!expectedCodes.includes(res.code)) {
    throw new Error(`SMTP command "${cmd.split(" ")[0]}" failed (${res.code}): ${res.text}`);
  }
  return res;
}

export async function sendEmailAlertSmtp(config: EmailAlertConfig, alert: AlertRecord): Promise<AlertTransportResult> {
  const port = config.port ?? (config.secure ? 465 : 587);
  const recipients = Array.isArray(config.to) ? config.to : [config.to];

  let socket: net.Socket | tls.TLSSocket | null = null;
  try {
    socket = config.secure
      ? tls.connect({ host: config.host, port })
      : net.connect({ host: config.host, port });

    await new Promise<void>((resolve, reject) => {
      socket!.once("connect", () => resolve());
      socket!.once("error", reject);
    });

    const greeting = await readSmtpLine(socket);
    if (greeting.code !== 220) {
      throw new Error(`Unexpected SMTP greeting (${greeting.code}): ${greeting.text}`);
    }

    const ehlo = await smtpCommand(socket, "EHLO nodewatch.local", [250]);

    if (!config.secure && ehlo.text.toUpperCase().includes("STARTTLS")) {
      await smtpCommand(socket, "STARTTLS", [220]);
      socket = tls.connect({ socket: socket as net.Socket, host: config.host });
      await new Promise<void>((resolve, reject) => {
        socket!.once("secureConnect", () => resolve());
        socket!.once("error", reject);
      });
      await smtpCommand(socket, "EHLO nodewatch.local", [250]);
    }

    if (config.user && config.password) {
      await smtpCommand(socket, "AUTH LOGIN", [334]);
      await smtpCommand(socket, Buffer.from(config.user, "utf8").toString("base64"), [334]);
      await smtpCommand(socket, Buffer.from(config.password, "utf8").toString("base64"), [235]);
    }

    await smtpCommand(socket, `MAIL FROM:<${config.from}>`, [250]);
    for (const rcpt of recipients) {
      await smtpCommand(socket, `RCPT TO:<${rcpt}>`, [250, 251]);
    }

    await smtpCommand(socket, "DATA", [354]);
    const subject = `[NodeWatch ${alert.status.toUpperCase()}] ${alert.ruleName}`;
    const body = [
      `From: ${config.from}`,
      `To: ${recipients.join(", ")}`,
      `Subject: ${subject}`,
      `Content-Type: text/plain; charset=utf-8`,
      "",
      `Rule: ${alert.ruleName}`,
      `Severity: ${alert.severity}`,
      `Status: ${alert.status}`,
      `Metric: ${alert.metric} = ${alert.value} (threshold: ${alert.threshold})`,
      `Message: ${alert.message}`,
      "",
      "-- powered by node watch -Raithatha Harsh",
      ".",
    ].join("\r\n");

    await smtpCommand(socket, body, [250]);
    await smtpCommand(socket, "QUIT", [221]).catch(() => undefined);
    socket.end();
    return { channel: "email", ok: true };
  } catch (err) {
    socket?.destroy();
    return { channel: "email", ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function sendWebhookAlert(
  config: WebhookAlertConfig,
  alert: AlertRecord,
  fetchImpl: typeof fetch = fetch
): Promise<AlertTransportResult> {
  try {
    const res = await fetchImpl(config.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(config.headers ?? {}),
      },
      body: JSON.stringify({
        event: "nodewatch.alert",
        text: `[${alert.status.toUpperCase()}] ${alert.ruleName}: ${alert.message}`,
        alert,
      }),
    });
    if (!res.ok) {
      return { channel: "webhook", ok: false, error: `Webhook returned HTTP ${res.status}` };
    }
    return { channel: "webhook", ok: true };
  } catch (err) {
    return { channel: "webhook", ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

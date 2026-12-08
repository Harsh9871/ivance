# 6. Ubuntu System Agent, Background Jobs & Alerts (V2)

## 1. Ubuntu / Linux System Monitoring

Enable in-process host monitoring (CPU %, load averages, memory, disk space, disk I/O, network RX/TX, process count) directly in your Node.js app:

```typescript
export default defineConfig({
  app: { name: "api-server", serverId: "ubuntu-prod-01" },
  monitoring: {
    server: true,
  },
  server: {
    pollIntervalMs: 15000,
    diskPath: "/",
  },
});
```

On Linux/Ubuntu, NodeWatch reads `/proc/stat`, `/proc/meminfo`, `/proc/diskstats`, `/proc/net/dev`, `/proc`, and `fs.statfsSync()` directly—spawning zero external processes.

### Standalone Ubuntu Agent (`nodewatch-agent`)

Run the lightweight agent on any Ubuntu VPS to ship system telemetry to a central NodeWatch server:

```bash
npx nodewatch-agent \
  --url https://monitor.yourdomain.com/_nodewatch \
  --key "$NODEWATCH_API_KEY" \
  --server-id ubuntu-vps-01 \
  --interval 15000
```

#### Example `systemd` Service (`/etc/systemd/system/nodewatch-agent.service`)

```ini
[Unit]
Description=NodeWatch Ubuntu System Agent
After=network.target

[Service]
Type=simple
User=ubuntu
Environment=NODEWATCH_API_KEY=your-secret-key
ExecStart=/usr/bin/npx nodewatch-agent --url https://monitor.yourdomain.com/_nodewatch --server-id ubuntu-vps-01
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

---

## 2. Background Job Monitoring

Enable `monitoring.jobs: true` and wrap async jobs or report queue transitions:

```typescript
// Automatic timing, status transitions, and error capture
await NodeWatch.trackJob(
  "invoice.generate",
  async () => {
    await generatePdf(orderId);
  },
  { queueName: "billing", attempts: 1 }
);

// Or record manual queue lifecycle events (e.g. from BullMQ workers)
NodeWatch.recordJob({
  jobName: "email.welcome",
  queueName: "mail",
  status: "completed",
  durationMs: 42.5,
  attempts: 1,
});
```

---

## 3. Threshold Alerts (Telegram & SMTP Email)

Configure automatic threshold alerts with cooldown deduplication and auto-recovery notifications:

```typescript
export default defineConfig({
  alerts: {
    enabled: true,
    evaluationIntervalMs: 30000,
    cooldownMs: 300000, // 5 minutes
    thresholds: {
      cpuPercent: 90,
      memPercent: 90,
      diskPercent: 85,
      errorRatePercent: 10,
      dbPoolUtilizationPercent: 90,
      failedJobsWindow: 5,
    },
    telegram: {
      botToken: process.env.TELEGRAM_BOT_TOKEN!,
      chatId: process.env.TELEGRAM_CHAT_ID!,
    },
    email: {
      host: process.env.SMTP_HOST!,
      port: 587,
      user: process.env.SMTP_USER,
      password: process.env.SMTP_PASSWORD,
      from: "alerts@yourdomain.com",
      to: ["ops@yourdomain.com"],
    },
  },
});
```

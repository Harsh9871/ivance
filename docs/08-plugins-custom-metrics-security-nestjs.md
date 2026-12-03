# 8. Plugins, Custom Metrics, Security Monitoring & NestJS (V4)

## 1. Plugin Architecture (`NodeWatch.use`)

Extend NodeWatch with lifecycle plugins (`onInit`, `onEvent`, `onBeforeFlush`, `onShutdown`):

```typescript
import NodeWatch from "@harshraithatha/nodewatch";

await NodeWatch.use({
  name: "environment-tagger",
  onEvent(event) {
    if (event.kind === "custom_metric") {
      return { ...event, tags: { ...event.tags, region: process.env.REGION || "us-east" } };
    }
    return event;
  },
  onBeforeFlush(batch) {
    // Forward batches to an external sink if desired
  },
});
```

---

## 2. Custom Metrics (`increment`, `gauge`, `histogram`)

```typescript
NodeWatch.increment("orders.placed", 1, { currency: "USD" });
NodeWatch.gauge("workers.active", 8);
NodeWatch.histogram("pdf.render_ms", 143.2);
```

Query aggregated custom metrics via `GET /_nodewatch/api/custom-metrics` or view them in the **Custom Metrics** dashboard tab.

---

## 3. Security Monitoring & Suspicious Request Detection

```typescript
NodeWatch.recordFailedLogin({ actor: "user@example.com", ip: req.ip, reason: "invalid_otp" });
NodeWatch.recordRateLimit({ ip: req.ip, path: req.path, limit: 100 });
NodeWatch.recordAuditEvent({ actor: adminId, action: "api_key.rotated", target: projectId });
```

Enable automatic suspicious request inspection in `nodewatch.config.ts`:

```typescript
export default defineConfig({
  monitoring: { security: true },
  security: { detectSuspiciousRequests: true },
});
```

---

## 4. NestJS Middleware & Exception Interceptor

```typescript
import { Injectable, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import NodeWatch from "@harshraithatha/nodewatch";

@Module({})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(NodeWatch.nestjsMiddleware()).forRoutes("*");
  }
}

// Optional global error capture interceptor:
app.useGlobalInterceptors(NodeWatch.nestjsInterceptor());
```

---

## 5. External Webhook Alerts (Slack / Discord / Custom)

```typescript
alerts: {
  enabled: true,
  webhook: {
    url: process.env.SLACK_WEBHOOK_URL!,
    headers: { "X-Source": "nodewatch" },
  },
}
```

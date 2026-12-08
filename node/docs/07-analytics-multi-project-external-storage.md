# 7. Analytics, Multi-Project Management & External Storage (V3)

## 1. User Analytics, Custom Events & Funnels

Enable `monitoring.analytics: true` in your config:

```typescript
// Record pageviews / visitors
NodeWatch.trackVisitor({
  visitorId: "usr_123",
  sessionId: "sess_abc",
  path: "/pricing",
  referrer: "https://google.com",
});

// Record custom product events
NodeWatch.trackEvent("signup_started", {
  visitorId: "usr_123",
  sessionId: "sess_abc",
  meta: { plan: "pro" },
});

// Record conversion events with optional monetary value
NodeWatch.trackConversion("subscription_paid", {
  visitorId: "usr_123",
  sessionId: "sess_abc",
  value: 49.0,
});
```

Evaluate sequential funnels over REST (`GET /_nodewatch/api/analytics?steps=/pricing,signup_started,subscription_paid`) or directly in the **Analytics** dashboard tab.

---

## 2. Multi-Project Central Ingestion

Remote Node.js apps can ship logs and analytics to a central NodeWatch collector via authenticated `POST /_nodewatch/api/ingest/telemetry`:

```bash
curl -X POST https://monitor.yourdomain.com/_nodewatch/api/ingest/telemetry \
  -H "X-NodeWatch-Key: $NODEWATCH_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "project": { "id": "checkout-prod", "name": "checkout-api", "environment": "production" },
    "logs": [{ "level": "info", "message": "Order created" }],
    "analytics": [{ "visitorId": "v1", "sessionId": "s1", "eventType": "conversion", "eventName": "order_paid", "value": 99 }]
  }'
```

Select any registered project from the project dropdown in the top header of the dashboard.

---

## 3. Live Mode 2 External Storage (PostgreSQL, MySQL, MongoDB)

Install your chosen database driver (`pg`, `mysql2`, or `mongodb`) and point `storage` to your dedicated monitoring database:

```typescript
export default defineConfig({
  app: { name: "my-store", environment: "production" },
  storage: {
    type: "postgres", // or "mysql" | "mongodb"
    connectionString: process.env.NODEWATCH_DATABASE_URL,
    tablePrefix: "nw_",
    autoMigrate: true,
    retention: "30d",
  },
});
```

NodeWatch automatically initializes `nw_*` tables/collections, runs versioned migrations (`001`–`003`), isolates monitoring data from your business tables, and enforces TTL / retention cleanup.

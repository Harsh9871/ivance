# 2. Framework Integrations

NodeWatch works with any Node.js HTTP framework or standalone Node.js service.

## Express

```javascript
const express = require("express");
const NodeWatch = require("@harshraithatha/nodewatch");

NodeWatch.init();

const app = express();
app.use(NodeWatch.express());

app.get("/users/:id", (req, res) => {
  NodeWatch.info("Fetched user", { userId: req.params.id });
  res.json({ id: req.params.id });
});

// Capture Express errors before your final error responder
app.use(NodeWatch.expressErrorHandler());
app.listen(3000);
```

## Fastify

```typescript
import Fastify from "fastify";
import NodeWatch from "@harshraithatha/nodewatch";

const app = Fastify();
await NodeWatch.init();
await app.register(NodeWatch.fastify);

app.get("/orders/:id", async (req) => ({ id: req.params.id }));
await app.listen({ port: 3000 });
```

## Hono

```typescript
import { Hono } from "hono";
import NodeWatch from "@harshraithatha/nodewatch";

await NodeWatch.init();

const app = new Hono();
app.use("*", NodeWatch.hono());
app.get("/", (c) => c.json({ ok: true }));
```

## NestJS

NestJS runs on top of Express or Fastify underneath. Mount the corresponding adapter in `main.ts`:

```typescript
// Express platform (default in NestJS)
import { NestFactory } from "@nestjs/core";
import NodeWatch from "@harshraithatha/nodewatch";
import { AppModule } from "./app.module";

async function bootstrap() {
  await NodeWatch.init();
  const app = await NestFactory.create(AppModule);
  app.use(NodeWatch.express());
  await app.listen(3000);
}
bootstrap();
```

For `@nestjs/platform-fastify`, register `NodeWatch.fastify` on the `NestFastifyApplication` via `await app.register(NodeWatch.fastify)`.

## Koa

```javascript
const Koa = require("koa");
const NodeWatch = require("@harshraithatha/nodewatch");

await NodeWatch.init();
const app = new Koa();
app.use(NodeWatch.koa());
```

## Generic Node.js (`node:http`) & Manual Instrumentation

```javascript
const http = require("node:http");
const NodeWatch = require("@harshraithatha/nodewatch");

await NodeWatch.init();

const server = http.createServer(
  NodeWatch.http(async (req, res) => {
    NodeWatch.info("Handling request", { url: req.url });
    res.end("ok");
  })
);
server.listen(3000);
```

### Manual Instrumentation APIs
- `NodeWatch.trackRequest(req, res, { route })` — attach request timing to any raw `IncomingMessage` / `ServerResponse`.
- `NodeWatch.log(level, message, meta?)` / `.info()` / `.warn()` / `.error()` — structured logging with automatic active request `traceId` correlation.
- `NodeWatch.captureError(err, context?)` — capture and group custom errors.
- `NodeWatch.trackQuery(connectionName, sqlOrOp, durationMs)` — manually record slow queries.
- `NodeWatch.instrumentDatabase(connectionName, pool)` — wrap a `pg` or `mysql2` pool to capture slow queries automatically.
- `NodeWatch.flush()` & `NodeWatch.shutdown()` — flush queued telemetry and close storage gracefully on `SIGTERM`/`SIGINT`.

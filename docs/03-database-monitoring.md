# 3. Database Monitoring Setup & Permissions

> **Important Distinction**: Monitored application databases (`config.database`) are **your business databases** observed strictly in **read-only mode**. NodeWatch never writes rows or creates tables inside your business databases.

## Multiple Connections

```typescript
export default defineConfig({
  database: {
    primary: {
      type: "postgres",
      connectionString: process.env.PRIMARY_DB_URL,
      pollIntervalMs: 15000,
      slowQueryThresholdMs: 200,
    },
    analytics: {
      type: "mysql",
      connectionString: process.env.MYSQL_ANALYTICS_URL,
    },
    catalog: {
      type: "mongodb",
      connectionString: process.env.MONGO_URL,
      database: "catalog",
    },
  },
});
```

---

## PostgreSQL (`pg`)

Install the optional driver: `npm install pg`

### Recommended Read-Only Monitoring Role

```sql
CREATE USER nodewatch_ro WITH PASSWORD 'strong-password';
GRANT CONNECT ON DATABASE your_app_db TO nodewatch_ro;
-- Optional for cluster-wide session/lock/query visibility:
GRANT pg_monitor TO nodewatch_ro;
```

| Metric | Required Permission | Notes |
| :--- | :--- | :--- |
| Availability (`SELECT 1`), DB size | `CONNECT` | Works with minimal privileges |
| All active/idle connections & locks | `pg_monitor` role | Without `pg_monitor`, only own role sessions are visible |
| Historical slow queries | `pg_stat_statements` + `pg_monitor` | Automatically skipped if extension is absent |
| In-process slow query capture | None (uses `NodeWatch.instrumentDatabase("primary", pool)`) | Scrubs string/numeric literals |

---

## MySQL (`mysql2`)

Install the optional driver: `npm install mysql2`

### Recommended Read-Only Monitoring User

```sql
CREATE USER 'nodewatch_ro'@'%' IDENTIFIED BY 'strong-password';
GRANT PROCESS ON *.* TO 'nodewatch_ro'@'%';
GRANT SELECT ON performance_schema.* TO 'nodewatch_ro'@'%';
```

| Metric | Required Permission | Notes |
| :--- | :--- | :--- |
| Availability, DB size, table count | Basic login + `information_schema` | Standard read access |
| Thread counts & InnoDB lock waits | `PROCESS` (global) | Gracefully skipped if omitted |
| Statement digest slow queries | `SELECT` on `performance_schema.*` | Gracefully skipped if disabled |

---

## MongoDB (`mongodb`)

Install the optional driver: `npm install mongodb`

### Recommended Read-Only Monitoring User

```javascript
db.getSiblingDB("admin").createUser({
  user: "nodewatch_ro",
  pwd: "strong-password",
  roles: [
    { role: "read", db: "your_app_db" },
    { role: "clusterMonitor", db: "admin" }
  ]
});
```

| Metric | Required Role | Notes |
| :--- | :--- | :--- |
| Availability (`ping`), `dbStats`, collection count | `read` | Minimal read-only role |
| Connection pool & lock queues (`serverStatus`) | `clusterMonitor` on `admin` | Gracefully omitted if unprivileged |
| Slow operations (`system.profile`) | `read` + database profiling enabled | Optional |

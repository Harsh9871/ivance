# 4. Internal Storage Modes, Schemas & Migrations

> NodeWatch keeps its **internal monitoring storage** (`config.storage`) completely separate from your monitored application databases.

## Mode 1: Default SQLite Storage (Zero Setup)

When `storage` is omitted (or `storage.type: "sqlite"`):
- NodeWatch creates `.nodewatch/nodewatch.db` and `.nodewatch/logs/` automatically.
- Enables SQLite **WAL mode** (`journal_mode = WAL`, `synchronous = NORMAL`, `foreign_keys = ON`).
- Runs versioned migrations automatically (`nw_migrations`).
- Prunes telemetry older than `storage.retention` (default `"7d"`).

```javascript
module.exports = {
  app: { name: "my-store" },
  storage: {
    type: "sqlite",
    path: ".nodewatch/nodewatch.db",
    retention: "7d",
  },
};
```

## Mode 2: External Database Storage (PostgreSQL, MySQL, MongoDB)

*(Live Mode 2 external storage adapters `PostgresStorageAdapter`, `MysqlStorageAdapter`, and `MongoStorageAdapter` are supported starting in **V3**, alongside `getPostgresSchemaSql()`, `getMysqlSchemaSql()`, and `getMongoCollectionSpecs()`.)*

```javascript
module.exports = {
  app: { name: "my-store" },
  storage: {
    type: "postgres", // or "mysql" | "mongodb"
    connectionString: process.env.NODEWATCH_DATABASE_URL,
    tablePrefix: "nw_",
    autoMigrate: true, // set false if DBAs manage migrations manually
    retention: "30d",
  },
};
```

---

## Predefined Relational Schema (SQLite / PostgreSQL / MySQL)

All tables default to the `nw_` prefix and enforce cascade cleanup via `project_id`.

### 1. `nw_migrations`
| Column | SQLite | PostgreSQL | MySQL | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `version` | `INTEGER PRIMARY KEY` | `INTEGER PRIMARY KEY` | `INT PRIMARY KEY` | Schema version |
| `name` | `TEXT NOT NULL` | `VARCHAR(255) NOT NULL` | `VARCHAR(255) NOT NULL` | Migration name |
| `applied_at` | `INTEGER NOT NULL` | `BIGINT NOT NULL` | `BIGINT NOT NULL` | Epoch ms |

### 2. `nw_projects`
- **Columns**: `id` (PK), `name`, `environment`, `server_id`, `created_at` (BIGINT), `last_seen_at` (BIGINT)
- **Indexes**: `idx_nw_projects_name_env (name, environment)`

### 3. `nw_request_logs`
- **Columns**: `id` (PK), `project_id` (FK -> `nw_projects.id` `ON DELETE CASCADE`), `timestamp` (BIGINT), `method`, `path`, `route`, `status_code` (INT), `duration_ms` (REAL/DOUBLE), `is_slow` (BOOLEAN/INT), `bytes_out` (INT), `trace_id`, `ip_hash`
- **Indexes**: `(project_id, timestamp DESC)`, `(project_id, status_code, timestamp DESC)`, `(project_id, is_slow, timestamp DESC)`

### 4. `nw_app_logs`
- **Columns**: `id` (PK), `project_id` (FK), `timestamp`, `level`, `message`, `meta_json` (TEXT/JSONB/JSON), `trace_id`
- **Indexes**: `(project_id, timestamp DESC)`, `(project_id, level, timestamp DESC)`

### 5. `nw_error_groups` & 6. `nw_error_events`
- `nw_error_groups`: `id` (PK), `project_id` (FK), `fingerprint`, `name`, `message`, `occurrence_count`, `first_seen_at`, `last_seen_at`, `status` (`open|resolved|ignored`), `latest_stack_trace`, `latest_context_json`
  - **Unique Index**: `(project_id, fingerprint)`
- `nw_error_events`: `id` (PK), `group_id` (FK -> `nw_error_groups.id`), `project_id` (FK), `timestamp`, `stack_trace`, `context_json`, `trace_id`
  - **Indexes**: `(group_id, timestamp DESC)`, `(project_id, timestamp DESC)`

### 7. `nw_db_metrics` & 8. `nw_db_slow_queries`
- `nw_db_metrics`: `id` (PK), `project_id` (FK), `connection_name`, `db_type`, `timestamp`, `status`, `latency_ms`, `active_connections`, `idle_connections`, `max_connections`, `db_size_bytes`, `active_locks`, `deadlocks`, `error`
  - **Index**: `(project_id, connection_name, timestamp DESC)`
- `nw_db_slow_queries`: `id` (PK), `project_id` (FK), `connection_name`, `timestamp`, `fingerprint`, `duration_ms`
  - **Index**: `(project_id, connection_name, timestamp DESC)`

### 9. `nw_health_snapshots`
- **Columns**: `id` (PK), `project_id` (FK), `timestamp`, `uptime_sec`, `rss_bytes`, `heap_used_bytes`, `event_loop_lag_ms`, `cpu_user_us`, `cpu_system_us`
- **Index**: `(project_id, timestamp DESC)`

---

## Predefined MongoDB Collections & Indexes

- `nw_migrations`: `{ version, name, appliedAt }` — Unique index `{ version: 1 }`
- `nw_projects`: `{ _id, name, environment, serverId, createdAt, lastSeenAt }` — Index `{ name: 1, environment: 1 }`
- `nw_request_logs`: Compound `{ projectId: 1, timestamp: -1 }`, `{ projectId: 1, statusCode: 1, timestamp: -1 }`, TTL `{ expiresAt: 1 }` (`expireAfterSeconds: 0`)
- `nw_app_logs`: Compound `{ projectId: 1, level: 1, timestamp: -1 }`, TTL `{ expiresAt: 1 }`
- `nw_error_groups`: Unique `{ projectId: 1, fingerprint: 1 }`, `{ projectId: 1, lastSeenAt: -1 }`
- `nw_error_events`: Compound `{ groupId: 1, timestamp: -1 }`, TTL `{ expiresAt: 1 }`
- `nw_db_metrics`, `nw_db_slow_queries`, `nw_health_snapshots`: Compound `{ projectId: 1, timestamp: -1 }`, TTL `{ expiresAt: 1 }`

---

## Backup, Restore & Retention Procedures

- **Retention Cleanup**: `RetentionManager` runs hourly and deletes records older than `Date.now() - retentionMs` in a single transaction.
- **SQLite Backup**: Use SQLite's online backup or `sqlite3 .nodewatch/nodewatch.db ".backup backup.db"` (safe while WAL mode is active).
- **SQLite Restore**: Stop the app, replace `.nodewatch/nodewatch.db` (remove stale `-wal`/`-shm` files), and restart.
- **Manual Migrations (`autoMigrate: false`)**: Export the DDL from `getPostgresSchemaSql()` / `getMysqlSchemaSql()` and apply it via your DBA pipeline before setting `autoMigrate: false`.

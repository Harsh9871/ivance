export interface SqliteMigration {
  version: number;
  name: string;
  upSql: string;
}

export const SQLITE_MIGRATIONS: readonly SqliteMigration[] = [
  {
    version: 1,
    name: "001_initial_schema",
    upSql: `
      CREATE TABLE IF NOT EXISTS nw_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS nw_projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        environment TEXT NOT NULL,
        server_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_nw_projects_name_env ON nw_projects (name, environment);

      CREATE TABLE IF NOT EXISTS nw_request_logs (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES nw_projects(id) ON DELETE CASCADE,
        timestamp INTEGER NOT NULL,
        method TEXT NOT NULL,
        path TEXT NOT NULL,
        route TEXT,
        status_code INTEGER NOT NULL,
        duration_ms REAL NOT NULL,
        is_slow INTEGER NOT NULL DEFAULT 0,
        bytes_out INTEGER,
        trace_id TEXT,
        ip_hash TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_nw_req_proj_ts ON nw_request_logs (project_id, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_nw_req_proj_status_ts ON nw_request_logs (project_id, status_code, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_nw_req_proj_slow_ts ON nw_request_logs (project_id, is_slow, timestamp DESC);

      CREATE TABLE IF NOT EXISTS nw_app_logs (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES nw_projects(id) ON DELETE CASCADE,
        timestamp INTEGER NOT NULL,
        level TEXT NOT NULL,
        message TEXT NOT NULL,
        meta_json TEXT,
        trace_id TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_nw_logs_proj_ts ON nw_app_logs (project_id, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_nw_logs_proj_level_ts ON nw_app_logs (project_id, level, timestamp DESC);

      CREATE TABLE IF NOT EXISTS nw_error_groups (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES nw_projects(id) ON DELETE CASCADE,
        fingerprint TEXT NOT NULL,
        name TEXT NOT NULL,
        message TEXT NOT NULL,
        occurrence_count INTEGER NOT NULL DEFAULT 1,
        first_seen_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'open',
        latest_stack_trace TEXT,
        latest_context_json TEXT
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_nw_errgrp_proj_fp ON nw_error_groups (project_id, fingerprint);
      CREATE INDEX IF NOT EXISTS idx_nw_errgrp_proj_last_seen ON nw_error_groups (project_id, last_seen_at DESC);

      CREATE TABLE IF NOT EXISTS nw_error_events (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL REFERENCES nw_error_groups(id) ON DELETE CASCADE,
        project_id TEXT NOT NULL REFERENCES nw_projects(id) ON DELETE CASCADE,
        timestamp INTEGER NOT NULL,
        stack_trace TEXT,
        context_json TEXT,
        trace_id TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_nw_errevt_grp_ts ON nw_error_events (group_id, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_nw_errevt_proj_ts ON nw_error_events (project_id, timestamp DESC);

      CREATE TABLE IF NOT EXISTS nw_db_metrics (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES nw_projects(id) ON DELETE CASCADE,
        connection_name TEXT NOT NULL,
        db_type TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        status TEXT NOT NULL,
        latency_ms REAL NOT NULL,
        active_connections INTEGER,
        idle_connections INTEGER,
        max_connections INTEGER,
        db_size_bytes INTEGER,
        active_locks INTEGER,
        deadlocks INTEGER,
        error TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_nw_dbm_proj_conn_ts ON nw_db_metrics (project_id, connection_name, timestamp DESC);

      CREATE TABLE IF NOT EXISTS nw_db_slow_queries (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES nw_projects(id) ON DELETE CASCADE,
        connection_name TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        fingerprint TEXT NOT NULL,
        duration_ms REAL NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_nw_dbsq_proj_conn_ts ON nw_db_slow_queries (project_id, connection_name, timestamp DESC);

      CREATE TABLE IF NOT EXISTS nw_health_snapshots (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES nw_projects(id) ON DELETE CASCADE,
        timestamp INTEGER NOT NULL,
        uptime_sec INTEGER NOT NULL,
        rss_bytes INTEGER NOT NULL,
        heap_used_bytes INTEGER NOT NULL,
        event_loop_lag_ms REAL NOT NULL,
        cpu_user_us INTEGER NOT NULL,
        cpu_system_us INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_nw_health_proj_ts ON nw_health_snapshots (project_id, timestamp DESC);
    `,
  },
];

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
  {
    version: 2,
    name: "002_v2_infrastructure",
    upSql: `
      CREATE TABLE IF NOT EXISTS nw_system_metrics (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES nw_projects(id) ON DELETE CASCADE,
        server_id TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        cpu_percent REAL NOT NULL,
        load_1m REAL NOT NULL,
        load_5m REAL NOT NULL,
        load_15m REAL NOT NULL,
        mem_total_bytes INTEGER NOT NULL,
        mem_used_bytes INTEGER NOT NULL,
        mem_percent REAL NOT NULL,
        disk_total_bytes INTEGER NOT NULL,
        disk_used_bytes INTEGER NOT NULL,
        disk_percent REAL NOT NULL,
        disk_read_bytes_sec REAL NOT NULL,
        disk_write_bytes_sec REAL NOT NULL,
        net_rx_bytes_sec REAL NOT NULL,
        net_tx_bytes_sec REAL NOT NULL,
        process_count INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_nw_sys_proj_srv_ts ON nw_system_metrics (project_id, server_id, timestamp DESC);

      CREATE TABLE IF NOT EXISTS nw_job_events (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES nw_projects(id) ON DELETE CASCADE,
        job_name TEXT NOT NULL,
        job_id TEXT NOT NULL,
        queue_name TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        status TEXT NOT NULL,
        duration_ms REAL,
        attempts INTEGER NOT NULL DEFAULT 1,
        error_message TEXT,
        meta_json TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_nw_jobs_proj_ts ON nw_job_events (project_id, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_nw_jobs_proj_status_ts ON nw_job_events (project_id, status, timestamp DESC);

      CREATE TABLE IF NOT EXISTS nw_alerts (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES nw_projects(id) ON DELETE CASCADE,
        rule_name TEXT NOT NULL,
        severity TEXT NOT NULL,
        metric TEXT NOT NULL,
        value REAL NOT NULL,
        threshold REAL NOT NULL,
        message TEXT NOT NULL,
        channels_json TEXT NOT NULL,
        status TEXT NOT NULL,
        fired_at INTEGER NOT NULL,
        resolved_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_nw_alerts_proj_fired ON nw_alerts (project_id, fired_at DESC);
      CREATE INDEX IF NOT EXISTS idx_nw_alerts_proj_status ON nw_alerts (project_id, status);
    `,
  },
  {
    version: 3,
    name: "003_v3_analytics",
    upSql: `
      CREATE TABLE IF NOT EXISTS nw_analytics_events (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES nw_projects(id) ON DELETE CASCADE,
        visitor_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        event_name TEXT NOT NULL,
        path TEXT,
        referrer TEXT,
        value REAL,
        meta_json TEXT,
        timestamp INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_nw_an_proj_ts ON nw_analytics_events (project_id, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_nw_an_proj_name_ts ON nw_analytics_events (project_id, event_name, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_nw_an_proj_sess ON nw_analytics_events (project_id, session_id);
    `,
  },
  {
    version: 4,
    name: "004_v4_ecosystem",
    upSql: `
      CREATE TABLE IF NOT EXISTS nw_custom_metrics (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES nw_projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        metric_type TEXT NOT NULL,
        value REAL NOT NULL,
        tags_json TEXT,
        timestamp INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_nw_cm_proj_name_ts ON nw_custom_metrics (project_id, name, timestamp DESC);

      CREATE TABLE IF NOT EXISTS nw_security_events (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES nw_projects(id) ON DELETE CASCADE,
        event_type TEXT NOT NULL,
        severity TEXT NOT NULL,
        actor TEXT,
        ip_hash TEXT,
        path TEXT,
        details_json TEXT,
        timestamp INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_nw_sec_proj_ts ON nw_security_events (project_id, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_nw_sec_proj_type_ts ON nw_security_events (project_id, event_type, timestamp DESC);
    `,
  },
  {
    version: 5,
    name: "005_v5_slow_query_route",
    upSql: `
      ALTER TABLE nw_db_slow_queries ADD COLUMN route TEXT;
      ALTER TABLE nw_db_slow_queries ADD COLUMN method TEXT;
      ALTER TABLE nw_db_slow_queries ADD COLUMN trace_id TEXT;
      CREATE INDEX IF NOT EXISTS idx_nw_dbsq_proj_trace ON nw_db_slow_queries (project_id, trace_id);
    `,
  },
];

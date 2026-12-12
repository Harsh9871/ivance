export function getPostgresSchemaSql(prefix = "nw_"): string {
  return `
CREATE TABLE IF NOT EXISTS ${prefix}migrations (
  version INTEGER PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  applied_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS ${prefix}projects (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(128) NOT NULL,
  environment VARCHAR(64) NOT NULL,
  server_id VARCHAR(128) NOT NULL,
  created_at BIGINT NOT NULL,
  last_seen_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_${prefix}projects_name_env ON ${prefix}projects (name, environment);

CREATE TABLE IF NOT EXISTS ${prefix}request_logs (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL REFERENCES ${prefix}projects(id) ON DELETE CASCADE,
  timestamp BIGINT NOT NULL,
  method VARCHAR(16) NOT NULL,
  path TEXT NOT NULL,
  route VARCHAR(255),
  status_code INTEGER NOT NULL,
  duration_ms DOUBLE PRECISION NOT NULL,
  is_slow BOOLEAN NOT NULL DEFAULT FALSE,
  bytes_out INTEGER,
  trace_id VARCHAR(64),
  ip_hash VARCHAR(64)
);
CREATE INDEX IF NOT EXISTS idx_${prefix}req_proj_ts ON ${prefix}request_logs (project_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_${prefix}req_proj_status_ts ON ${prefix}request_logs (project_id, status_code, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_${prefix}req_proj_slow_ts ON ${prefix}request_logs (project_id, is_slow, timestamp DESC);

CREATE TABLE IF NOT EXISTS ${prefix}app_logs (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL REFERENCES ${prefix}projects(id) ON DELETE CASCADE,
  timestamp BIGINT NOT NULL,
  level VARCHAR(16) NOT NULL,
  message TEXT NOT NULL,
  meta_json JSONB,
  trace_id VARCHAR(64)
);
CREATE INDEX IF NOT EXISTS idx_${prefix}logs_proj_ts ON ${prefix}app_logs (project_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_${prefix}logs_proj_level_ts ON ${prefix}app_logs (project_id, level, timestamp DESC);

CREATE TABLE IF NOT EXISTS ${prefix}error_groups (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL REFERENCES ${prefix}projects(id) ON DELETE CASCADE,
  fingerprint VARCHAR(128) NOT NULL,
  name VARCHAR(128) NOT NULL,
  message TEXT NOT NULL,
  occurrence_count INTEGER NOT NULL DEFAULT 1,
  first_seen_at BIGINT NOT NULL,
  last_seen_at BIGINT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'open',
  latest_stack_trace TEXT,
  latest_context_json JSONB
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_${prefix}errgrp_proj_fp ON ${prefix}error_groups (project_id, fingerprint);
CREATE INDEX IF NOT EXISTS idx_${prefix}errgrp_proj_last_seen ON ${prefix}error_groups (project_id, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS ${prefix}error_events (
  id VARCHAR(64) PRIMARY KEY,
  group_id VARCHAR(64) NOT NULL REFERENCES ${prefix}error_groups(id) ON DELETE CASCADE,
  project_id VARCHAR(64) NOT NULL REFERENCES ${prefix}projects(id) ON DELETE CASCADE,
  timestamp BIGINT NOT NULL,
  stack_trace TEXT,
  context_json JSONB,
  trace_id VARCHAR(64)
);
CREATE INDEX IF NOT EXISTS idx_${prefix}errevt_grp_ts ON ${prefix}error_events (group_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_${prefix}errevt_proj_ts ON ${prefix}error_events (project_id, timestamp DESC);

CREATE TABLE IF NOT EXISTS ${prefix}db_metrics (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL REFERENCES ${prefix}projects(id) ON DELETE CASCADE,
  connection_name VARCHAR(128) NOT NULL,
  db_type VARCHAR(32) NOT NULL,
  timestamp BIGINT NOT NULL,
  status VARCHAR(16) NOT NULL,
  latency_ms DOUBLE PRECISION NOT NULL,
  active_connections INTEGER,
  idle_connections INTEGER,
  max_connections INTEGER,
  db_size_bytes BIGINT,
  active_locks INTEGER,
  deadlocks INTEGER,
  error TEXT
);
CREATE INDEX IF NOT EXISTS idx_${prefix}dbm_proj_conn_ts ON ${prefix}db_metrics (project_id, connection_name, timestamp DESC);

CREATE TABLE IF NOT EXISTS ${prefix}db_slow_queries (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL REFERENCES ${prefix}projects(id) ON DELETE CASCADE,
  connection_name VARCHAR(128) NOT NULL,
  timestamp BIGINT NOT NULL,
  fingerprint TEXT NOT NULL,
  duration_ms DOUBLE PRECISION NOT NULL,
  route TEXT,
  method VARCHAR(16),
  trace_id VARCHAR(64)
);
ALTER TABLE ${prefix}db_slow_queries ADD COLUMN IF NOT EXISTS route TEXT;
ALTER TABLE ${prefix}db_slow_queries ADD COLUMN IF NOT EXISTS method VARCHAR(16);
ALTER TABLE ${prefix}db_slow_queries ADD COLUMN IF NOT EXISTS trace_id VARCHAR(64);
CREATE INDEX IF NOT EXISTS idx_${prefix}dbsq_proj_conn_ts ON ${prefix}db_slow_queries (project_id, connection_name, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_${prefix}dbsq_proj_trace ON ${prefix}db_slow_queries (project_id, trace_id);

CREATE TABLE IF NOT EXISTS ${prefix}health_snapshots (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL REFERENCES ${prefix}projects(id) ON DELETE CASCADE,
  timestamp BIGINT NOT NULL,
  uptime_sec BIGINT NOT NULL,
  rss_bytes BIGINT NOT NULL,
  heap_used_bytes BIGINT NOT NULL,
  event_loop_lag_ms DOUBLE PRECISION NOT NULL,
  cpu_user_us BIGINT NOT NULL,
  cpu_system_us BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_${prefix}health_proj_ts ON ${prefix}health_snapshots (project_id, timestamp DESC);

CREATE TABLE IF NOT EXISTS ${prefix}system_metrics (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL REFERENCES ${prefix}projects(id) ON DELETE CASCADE,
  server_id VARCHAR(128) NOT NULL,
  timestamp BIGINT NOT NULL,
  cpu_percent DOUBLE PRECISION NOT NULL,
  load_1m DOUBLE PRECISION NOT NULL,
  load_5m DOUBLE PRECISION NOT NULL,
  load_15m DOUBLE PRECISION NOT NULL,
  mem_total_bytes BIGINT NOT NULL,
  mem_used_bytes BIGINT NOT NULL,
  mem_percent DOUBLE PRECISION NOT NULL,
  disk_total_bytes BIGINT NOT NULL,
  disk_used_bytes BIGINT NOT NULL,
  disk_percent DOUBLE PRECISION NOT NULL,
  disk_read_bytes_sec DOUBLE PRECISION NOT NULL,
  disk_write_bytes_sec DOUBLE PRECISION NOT NULL,
  net_rx_bytes_sec DOUBLE PRECISION NOT NULL,
  net_tx_bytes_sec DOUBLE PRECISION NOT NULL,
  process_count INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_${prefix}sys_proj_srv_ts ON ${prefix}system_metrics (project_id, server_id, timestamp DESC);

CREATE TABLE IF NOT EXISTS ${prefix}job_events (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL REFERENCES ${prefix}projects(id) ON DELETE CASCADE,
  job_name VARCHAR(128) NOT NULL,
  job_id VARCHAR(128) NOT NULL,
  queue_name VARCHAR(128) NOT NULL,
  timestamp BIGINT NOT NULL,
  status VARCHAR(24) NOT NULL,
  duration_ms DOUBLE PRECISION,
  attempts INTEGER NOT NULL DEFAULT 1,
  error_message TEXT,
  meta_json JSONB
);
CREATE INDEX IF NOT EXISTS idx_${prefix}jobs_proj_ts ON ${prefix}job_events (project_id, timestamp DESC);

CREATE TABLE IF NOT EXISTS ${prefix}alerts (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL REFERENCES ${prefix}projects(id) ON DELETE CASCADE,
  rule_name VARCHAR(128) NOT NULL,
  severity VARCHAR(24) NOT NULL,
  metric VARCHAR(64) NOT NULL,
  value DOUBLE PRECISION NOT NULL,
  threshold DOUBLE PRECISION NOT NULL,
  message TEXT NOT NULL,
  channels_json JSONB NOT NULL,
  status VARCHAR(24) NOT NULL,
  fired_at BIGINT NOT NULL,
  resolved_at BIGINT
);
CREATE INDEX IF NOT EXISTS idx_${prefix}alerts_proj_fired ON ${prefix}alerts (project_id, fired_at DESC);

CREATE TABLE IF NOT EXISTS ${prefix}analytics_events (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL REFERENCES ${prefix}projects(id) ON DELETE CASCADE,
  visitor_id VARCHAR(128) NOT NULL,
  session_id VARCHAR(128) NOT NULL,
  event_type VARCHAR(32) NOT NULL,
  event_name VARCHAR(128) NOT NULL,
  path TEXT,
  referrer TEXT,
  value DOUBLE PRECISION,
  meta_json JSONB,
  timestamp BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_${prefix}an_proj_ts ON ${prefix}analytics_events (project_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_${prefix}an_proj_name_ts ON ${prefix}analytics_events (project_id, event_name, timestamp DESC);

CREATE TABLE IF NOT EXISTS ${prefix}custom_metrics (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL REFERENCES ${prefix}projects(id) ON DELETE CASCADE,
  name VARCHAR(128) NOT NULL,
  metric_type VARCHAR(24) NOT NULL,
  value DOUBLE PRECISION NOT NULL,
  tags_json JSONB,
  timestamp BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_${prefix}cm_proj_name_ts ON ${prefix}custom_metrics (project_id, name, timestamp DESC);

CREATE TABLE IF NOT EXISTS ${prefix}security_events (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL REFERENCES ${prefix}projects(id) ON DELETE CASCADE,
  event_type VARCHAR(32) NOT NULL,
  severity VARCHAR(16) NOT NULL,
  actor VARCHAR(255),
  ip_hash VARCHAR(64),
  path TEXT,
  details_json JSONB,
  timestamp BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_${prefix}sec_proj_ts ON ${prefix}security_events (project_id, timestamp DESC);
`.trim();
}

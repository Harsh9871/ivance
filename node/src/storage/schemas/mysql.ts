export function getMysqlSchemaSql(prefix = "nw_"): string {
  return `
CREATE TABLE IF NOT EXISTS ${prefix}migrations (
  version INT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  applied_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ${prefix}projects (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(128) NOT NULL,
  environment VARCHAR(64) NOT NULL,
  server_id VARCHAR(128) NOT NULL,
  created_at BIGINT NOT NULL,
  last_seen_at BIGINT NOT NULL,
  INDEX idx_${prefix}projects_name_env (name, environment)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ${prefix}request_logs (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL,
  timestamp BIGINT NOT NULL,
  method VARCHAR(16) NOT NULL,
  path VARCHAR(1024) NOT NULL,
  route VARCHAR(255),
  status_code INT NOT NULL,
  duration_ms DOUBLE NOT NULL,
  is_slow TINYINT(1) NOT NULL DEFAULT 0,
  bytes_out INT,
  trace_id VARCHAR(64),
  ip_hash VARCHAR(64),
  INDEX idx_${prefix}req_proj_ts (project_id, timestamp DESC),
  INDEX idx_${prefix}req_proj_status_ts (project_id, status_code, timestamp DESC),
  INDEX idx_${prefix}req_proj_slow_ts (project_id, is_slow, timestamp DESC),
  CONSTRAINT fk_${prefix}req_project FOREIGN KEY (project_id) REFERENCES ${prefix}projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ${prefix}app_logs (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL,
  timestamp BIGINT NOT NULL,
  level VARCHAR(16) NOT NULL,
  message TEXT NOT NULL,
  meta_json JSON,
  trace_id VARCHAR(64),
  INDEX idx_${prefix}logs_proj_ts (project_id, timestamp DESC),
  INDEX idx_${prefix}logs_proj_level_ts (project_id, level, timestamp DESC),
  CONSTRAINT fk_${prefix}logs_project FOREIGN KEY (project_id) REFERENCES ${prefix}projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ${prefix}error_groups (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL,
  fingerprint VARCHAR(128) NOT NULL,
  name VARCHAR(128) NOT NULL,
  message TEXT NOT NULL,
  occurrence_count INT NOT NULL DEFAULT 1,
  first_seen_at BIGINT NOT NULL,
  last_seen_at BIGINT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'open',
  latest_stack_trace MEDIUMTEXT,
  latest_context_json JSON,
  UNIQUE INDEX idx_${prefix}errgrp_proj_fp (project_id, fingerprint),
  INDEX idx_${prefix}errgrp_proj_last_seen (project_id, last_seen_at DESC),
  CONSTRAINT fk_${prefix}errgrp_project FOREIGN KEY (project_id) REFERENCES ${prefix}projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ${prefix}error_events (
  id VARCHAR(64) PRIMARY KEY,
  group_id VARCHAR(64) NOT NULL,
  project_id VARCHAR(64) NOT NULL,
  timestamp BIGINT NOT NULL,
  stack_trace MEDIUMTEXT,
  context_json JSON,
  trace_id VARCHAR(64),
  INDEX idx_${prefix}errevt_grp_ts (group_id, timestamp DESC),
  INDEX idx_${prefix}errevt_proj_ts (project_id, timestamp DESC),
  CONSTRAINT fk_${prefix}errevt_group FOREIGN KEY (group_id) REFERENCES ${prefix}error_groups(id) ON DELETE CASCADE,
  CONSTRAINT fk_${prefix}errevt_project FOREIGN KEY (project_id) REFERENCES ${prefix}projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ${prefix}db_metrics (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL,
  connection_name VARCHAR(128) NOT NULL,
  db_type VARCHAR(32) NOT NULL,
  timestamp BIGINT NOT NULL,
  status VARCHAR(16) NOT NULL,
  latency_ms DOUBLE NOT NULL,
  active_connections INT,
  idle_connections INT,
  max_connections INT,
  db_size_bytes BIGINT,
  active_locks INT,
  deadlocks INT,
  error TEXT,
  INDEX idx_${prefix}dbm_proj_conn_ts (project_id, connection_name, timestamp DESC),
  CONSTRAINT fk_${prefix}dbm_project FOREIGN KEY (project_id) REFERENCES ${prefix}projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ${prefix}db_slow_queries (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL,
  connection_name VARCHAR(128) NOT NULL,
  timestamp BIGINT NOT NULL,
  fingerprint TEXT NOT NULL,
  duration_ms DOUBLE NOT NULL,
  route TEXT,
  method VARCHAR(16),
  trace_id VARCHAR(64),
  INDEX idx_${prefix}dbsq_proj_conn_ts (project_id, connection_name, timestamp DESC),
  INDEX idx_${prefix}dbsq_proj_trace (project_id, trace_id),
  CONSTRAINT fk_${prefix}dbsq_project FOREIGN KEY (project_id) REFERENCES ${prefix}projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ${prefix}health_snapshots (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL,
  timestamp BIGINT NOT NULL,
  uptime_sec BIGINT NOT NULL,
  rss_bytes BIGINT NOT NULL,
  heap_used_bytes BIGINT NOT NULL,
  event_loop_lag_ms DOUBLE NOT NULL,
  cpu_user_us BIGINT NOT NULL,
  cpu_system_us BIGINT NOT NULL,
  INDEX idx_${prefix}health_proj_ts (project_id, timestamp DESC),
  CONSTRAINT fk_${prefix}health_project FOREIGN KEY (project_id) REFERENCES ${prefix}projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ${prefix}system_metrics (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL,
  server_id VARCHAR(128) NOT NULL,
  timestamp BIGINT NOT NULL,
  cpu_percent DOUBLE NOT NULL,
  load_1m DOUBLE NOT NULL,
  load_5m DOUBLE NOT NULL,
  load_15m DOUBLE NOT NULL,
  mem_total_bytes BIGINT NOT NULL,
  mem_used_bytes BIGINT NOT NULL,
  mem_percent DOUBLE NOT NULL,
  disk_total_bytes BIGINT NOT NULL,
  disk_used_bytes BIGINT NOT NULL,
  disk_percent DOUBLE NOT NULL,
  disk_read_bytes_sec DOUBLE NOT NULL,
  disk_write_bytes_sec DOUBLE NOT NULL,
  net_rx_bytes_sec DOUBLE NOT NULL,
  net_tx_bytes_sec DOUBLE NOT NULL,
  process_count INT NOT NULL,
  INDEX idx_${prefix}sys_proj_srv_ts (project_id, server_id, timestamp DESC),
  CONSTRAINT fk_${prefix}sys_project FOREIGN KEY (project_id) REFERENCES ${prefix}projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ${prefix}job_events (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL,
  job_name VARCHAR(128) NOT NULL,
  job_id VARCHAR(128) NOT NULL,
  queue_name VARCHAR(128) NOT NULL,
  timestamp BIGINT NOT NULL,
  status VARCHAR(24) NOT NULL,
  duration_ms DOUBLE,
  attempts INT NOT NULL DEFAULT 1,
  error_message TEXT,
  meta_json JSON,
  INDEX idx_${prefix}jobs_proj_ts (project_id, timestamp DESC),
  CONSTRAINT fk_${prefix}jobs_project FOREIGN KEY (project_id) REFERENCES ${prefix}projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ${prefix}alerts (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL,
  rule_name VARCHAR(128) NOT NULL,
  severity VARCHAR(24) NOT NULL,
  metric VARCHAR(64) NOT NULL,
  value DOUBLE NOT NULL,
  threshold DOUBLE NOT NULL,
  message TEXT NOT NULL,
  channels_json JSON NOT NULL,
  status VARCHAR(24) NOT NULL,
  fired_at BIGINT NOT NULL,
  resolved_at BIGINT,
  INDEX idx_${prefix}alerts_proj_fired (project_id, fired_at DESC),
  CONSTRAINT fk_${prefix}alerts_project FOREIGN KEY (project_id) REFERENCES ${prefix}projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ${prefix}analytics_events (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL,
  visitor_id VARCHAR(128) NOT NULL,
  session_id VARCHAR(128) NOT NULL,
  event_type VARCHAR(32) NOT NULL,
  event_name VARCHAR(128) NOT NULL,
  path VARCHAR(1024),
  referrer VARCHAR(1024),
  value DOUBLE,
  meta_json JSON,
  timestamp BIGINT NOT NULL,
  INDEX idx_${prefix}an_proj_ts (project_id, timestamp DESC),
  INDEX idx_${prefix}an_proj_name_ts (project_id, event_name, timestamp DESC),
  CONSTRAINT fk_${prefix}an_project FOREIGN KEY (project_id) REFERENCES ${prefix}projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ${prefix}custom_metrics (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL,
  name VARCHAR(128) NOT NULL,
  metric_type VARCHAR(24) NOT NULL,
  value DOUBLE NOT NULL,
  tags_json JSON,
  timestamp BIGINT NOT NULL,
  INDEX idx_${prefix}cm_proj_name_ts (project_id, name, timestamp DESC),
  CONSTRAINT fk_${prefix}cm_project FOREIGN KEY (project_id) REFERENCES ${prefix}projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ${prefix}security_events (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL,
  event_type VARCHAR(32) NOT NULL,
  severity VARCHAR(16) NOT NULL,
  actor VARCHAR(255),
  ip_hash VARCHAR(64),
  path VARCHAR(1024),
  details_json JSON,
  timestamp BIGINT NOT NULL,
  INDEX idx_${prefix}sec_proj_ts (project_id, timestamp DESC),
  CONSTRAINT fk_${prefix}sec_project FOREIGN KEY (project_id) REFERENCES ${prefix}projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`.trim();
}

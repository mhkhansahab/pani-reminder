CREATE TABLE IF NOT EXISTS app_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inbound_messages (
  id TEXT PRIMARY KEY,
  external_message_key TEXT NOT NULL,
  external_revision_key TEXT NOT NULL,
  source_timestamp TEXT NOT NULL,
  received_timestamp TEXT NOT NULL,
  sender_hash TEXT NOT NULL,
  original_text TEXT,
  normalized_text TEXT,
  forwarded INTEGER NOT NULL DEFAULT 0,
  is_edited INTEGER NOT NULL DEFAULT 0,
  is_forwarded INTEGER NOT NULL DEFAULT 0,
  is_deleted INTEGER NOT NULL DEFAULT 0,
  quoted_message_key TEXT,
  parser_version TEXT NOT NULL,
  classification TEXT NOT NULL,
  confidence REAL NOT NULL,
  processing_status TEXT NOT NULL,
  UNIQUE(external_message_key, external_revision_key)
);

CREATE TABLE IF NOT EXISTS schedule_occurrences (
  id TEXT PRIMARY KEY,
  inbound_message_id TEXT NOT NULL REFERENCES inbound_messages(id),
  event_kind TEXT NOT NULL,
  service_area_json TEXT NOT NULL,
  source_expression TEXT NOT NULL,
  local_date TEXT,
  local_start_time TEXT,
  local_end_time TEXT,
  timezone TEXT NOT NULL,
  utc_start TEXT,
  utc_end TEXT,
  precision TEXT NOT NULL,
  state TEXT NOT NULL,
  superseded_schedule_id TEXT REFERENCES schedule_occurrences(id),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_schedule_active
  ON schedule_occurrences(state, utc_start);

CREATE TABLE IF NOT EXISTS outgoing_deliveries (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  family_chat_id TEXT NOT NULL,
  inbound_message_id TEXT REFERENCES inbound_messages(id),
  schedule_id TEXT REFERENCES schedule_occurrences(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  rendered_body TEXT NOT NULL,
  eligible_at TEXT NOT NULL,
  first_attempt_deadline TEXT NOT NULL,
  retry_expires_at TEXT NOT NULL,
  next_attempt_at TEXT NOT NULL,
  state TEXT NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  claim_token TEXT,
  claim_expires_at TEXT,
  sent_at TEXT,
  last_failure_category TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_delivery_due
  ON outgoing_deliveries(state, next_attempt_at, eligible_at, id);

CREATE TABLE IF NOT EXISTS delivery_attempts (
  id TEXT PRIMARY KEY,
  delivery_id TEXT NOT NULL REFERENCES outgoing_deliveries(id),
  attempt_number INTEGER NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  outcome TEXT NOT NULL,
  error_code TEXT,
  failure_class TEXT,
  UNIQUE(delivery_id, attempt_number)
);

CREATE TABLE IF NOT EXISTS review_queue (
  id TEXT PRIMARY KEY,
  inbound_message_id TEXT NOT NULL UNIQUE REFERENCES inbound_messages(id),
  failure_category TEXT NOT NULL,
  safe_diagnostic_details TEXT NOT NULL,
  parser_version TEXT NOT NULL,
  review_state TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS message_relations (
  id TEXT PRIMARY KEY,
  from_message_id TEXT NOT NULL REFERENCES inbound_messages(id),
  to_message_id TEXT REFERENCES inbound_messages(id),
  external_target_key TEXT,
  relation_type TEXT NOT NULL,
  created_at TEXT NOT NULL
);

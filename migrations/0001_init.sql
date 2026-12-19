-- IntelVault TH — Cloudflare D1 (SQLite) Schema
-- Run with: npx wrangler d1 execute intelvault-db --file=./migrations/0001_init.sql

CREATE TABLE IF NOT EXISTS cases (
  id TEXT PRIMARY KEY,
  case_code TEXT NOT NULL UNIQUE,
  tracking_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'narcotics',
  description TEXT NOT NULL,
  incident_date TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  risk_level TEXT NOT NULL DEFAULT 'medium',
  location_lat REAL,
  location_lng REAL,
  location_address TEXT,
  location_landmark TEXT,
  ai_analysis_json TEXT,
  investigator_notes TEXT NOT NULL DEFAULT '',
  drive_folder TEXT NOT NULL DEFAULT '01_Anonymous_Tips',
  is_sample INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_cases_tracking_code ON cases(tracking_code);
CREATE INDEX IF NOT EXISTS idx_cases_category ON cases(category);
CREATE INDEX IF NOT EXISTS idx_cases_submitted_at ON cases(submitted_at DESC);

CREATE TABLE IF NOT EXISTS suspects (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT NOT NULL DEFAULT '',
  nickname TEXT NOT NULL DEFAULT '',
  distinguishing_marks TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_suspects_case_id ON suspects(case_id);
CREATE INDEX IF NOT EXISTS idx_suspects_nickname ON suspects(nickname);

CREATE TABLE IF NOT EXISTS vehicles (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  vehicle_type TEXT NOT NULL DEFAULT '',
  brand_model TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '',
  license_plate TEXT NOT NULL DEFAULT '',
  distinguishing_details TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_vehicles_case_id ON vehicles(case_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_plate ON vehicles(license_plate);

CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'evidence_photo',
  mime_type TEXT NOT NULL,
  r2_key TEXT,
  public_url TEXT,
  caption TEXT NOT NULL DEFAULT '',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  uploaded_at TEXT NOT NULL,
  metadata_stripped INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_attachments_case_id ON attachments(case_id);

CREATE TABLE IF NOT EXISTS follow_ups (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  sender TEXT NOT NULL CHECK (sender IN ('informant', 'investigator')),
  message TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_follow_ups_case_id ON follow_ups(case_id);

CREATE TABLE IF NOT EXISTS network_nodes (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  type TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  x INTEGER NOT NULL DEFAULT 450,
  y INTEGER NOT NULL DEFAULT 280,
  linked_case_ids_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS network_edges (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  relation TEXT NOT NULL,
  strength TEXT NOT NULL DEFAULT 'moderate',
  evidence_note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  report_code TEXT NOT NULL,
  title TEXT NOT NULL,
  case_ids_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  executive_summary TEXT NOT NULL DEFAULT '',
  facts_and_findings TEXT NOT NULL DEFAULT '',
  risk_assessment TEXT NOT NULL DEFAULT '',
  network_analysis TEXT NOT NULL DEFAULT '',
  location_brief TEXT NOT NULL DEFAULT '',
  recommendations TEXT NOT NULL DEFAULT '',
  prepared_by TEXT NOT NULL DEFAULT 'ฝ่ายวิเคราะห์ข่าวกรอง (IntelVault TH)',
  classification TEXT NOT NULL DEFAULT 'ลับ'
);

CREATE TABLE IF NOT EXISTS line_logs (
  id TEXT PRIMARY KEY,
  case_code TEXT NOT NULL,
  title TEXT NOT NULL,
  channel TEXT NOT NULL,
  status TEXT NOT NULL,
  lat REAL,
  lng REAL,
  message_preview TEXT NOT NULL DEFAULT '',
  error_message TEXT,
  dispatched_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO app_meta (key, value_json, updated_at)
VALUES (
  'drive_sync',
  '{"lastSyncedAt":null,"rootFolderId":null,"folderName":"IntelVault_TH_Database","syncedFileCount":0}',
  '2026-12-19T00:00:00.000Z'
);

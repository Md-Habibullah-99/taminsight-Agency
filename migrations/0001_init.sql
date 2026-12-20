-- Affiliate / partnership applications submitted from the site forms.
CREATE TABLE IF NOT EXISTS applications (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  program       TEXT    NOT NULL CHECK (program IN ('affiliate', 'partnership')),
  full_name     TEXT    NOT NULL,
  email         TEXT    NOT NULL,
  category      TEXT    NOT NULL,
  company_link  TEXT    NOT NULL DEFAULT '',
  job_title     TEXT    NOT NULL DEFAULT '',
  reason        TEXT    NOT NULL DEFAULT '',
  status        TEXT    NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'accepted', 'rejected')),
  notes         TEXT    NOT NULL DEFAULT '',
  ip_hash       TEXT    NOT NULL DEFAULT '',
  user_agent    TEXT    NOT NULL DEFAULT '',
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_applications_created ON applications (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_applications_program_status ON applications (program, status);
CREATE INDEX IF NOT EXISTS idx_applications_ip_created ON applications (ip_hash, created_at);

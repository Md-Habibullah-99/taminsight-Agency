-- Projects (stored in year / month folders), money receipts, and invoice -> project links.
CREATE TABLE IF NOT EXISTS projects (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  name              TEXT    NOT NULL,
  client            TEXT    NOT NULL DEFAULT '',
  year              INTEGER NOT NULL,
  month             INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  notes             TEXT    NOT NULL DEFAULT '',
  source_invoice_id INTEGER,               -- the invoice the project was first made from
  created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_projects_period ON projects (year DESC, month DESC, name);

ALTER TABLE invoices ADD COLUMN project_id INTEGER REFERENCES projects (id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_invoices_project ON invoices (project_id);

CREATE TABLE IF NOT EXISTS receipts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id   INTEGER REFERENCES projects (id) ON DELETE SET NULL,
  invoice_id   INTEGER REFERENCES invoices (id) ON DELETE SET NULL,
  brand        TEXT    NOT NULL CHECK (brand IN ('taminsight', 'interspace')),
  receipt_no   TEXT    NOT NULL,
  client       TEXT    NOT NULL DEFAULT '',
  amount       REAL    NOT NULL DEFAULT 0,
  receipt_date TEXT    NOT NULL DEFAULT '',
  invoice_no   TEXT    NOT NULL DEFAULT '',
  method       TEXT    NOT NULL DEFAULT '',
  data         TEXT    NOT NULL,
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_receipts_project ON receipts (project_id);
CREATE INDEX IF NOT EXISTS idx_receipts_date ON receipts (receipt_date DESC);

-- Every invoice saved before this migration gets its own project, named after the invoice
-- title and filed under the invoice's date.
INSERT INTO projects (name, client, year, month, source_invoice_id, created_at, updated_at)
SELECT
  COALESCE(NULLIF(TRIM(title), ''), NULLIF(TRIM(client), ''), bill_no),
  client,
  CAST(substr(COALESCE(NULLIF(json_extract(data, '$.date'), ''), created_at), 1, 4) AS INTEGER),
  CAST(substr(COALESCE(NULLIF(json_extract(data, '$.date'), ''), created_at), 6, 2) AS INTEGER),
  id, created_at, created_at
FROM invoices WHERE project_id IS NULL;

UPDATE invoices
SET project_id = (SELECT p.id FROM projects p WHERE p.source_invoice_id = invoices.id)
WHERE project_id IS NULL;

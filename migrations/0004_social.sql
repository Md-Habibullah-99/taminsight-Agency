-- Social media module: workspaces, team, channels, posts, collaboration, publishing, analytics.
-- All timestamps are UTC ISO-8601 text (e.g. 2026-01-31T09:00:00.000Z), like the other tables.

CREATE TABLE IF NOT EXISTS social_users (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  handle     TEXT    NOT NULL UNIQUE COLLATE NOCASE,      -- used for @mentions
  email      TEXT    NOT NULL DEFAULT '',
  key_hash   TEXT    UNIQUE,                              -- SHA-256 of the personal sign-in key
  is_owner   INTEGER NOT NULL DEFAULT 0,                  -- agency owner: OWNER of every workspace
  is_active  INTEGER NOT NULL DEFAULT 1,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
-- Whoever signs in with ADMIN_PASSWORD acts as this user.
INSERT INTO social_users (id, name, handle, is_owner) VALUES (1, 'Owner', 'owner', 1);

CREATE TABLE IF NOT EXISTS social_workspaces (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  client     TEXT    NOT NULL DEFAULT '',
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS social_members (
  workspace_id INTEGER NOT NULL REFERENCES social_workspaces (id) ON DELETE CASCADE,
  user_id      INTEGER NOT NULL REFERENCES social_users (id) ON DELETE CASCADE,
  role         TEXT    NOT NULL CHECK (role IN ('OWNER', 'ADMIN', 'EDITOR', 'REVIEWER', 'VIEWER')),
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_social_members_user ON social_members (user_id);

CREATE TABLE IF NOT EXISTS social_accounts (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id      INTEGER NOT NULL REFERENCES social_workspaces (id) ON DELETE CASCADE,
  platform          TEXT    NOT NULL CHECK (platform IN ('mock', 'linkedin', 'x', 'facebook', 'instagram')),
  external_id       TEXT    NOT NULL,
  account_name      TEXT    NOT NULL,
  profile_url       TEXT    NOT NULL DEFAULT '',
  publish_mode      TEXT    NOT NULL DEFAULT 'api' CHECK (publish_mode IN ('api', 'manual', 'browser')),
  access_token_enc  TEXT,
  refresh_token_enc TEXT,
  token_expires_at  TEXT,
  refresh_lock_until TEXT,
  status            TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'reauth', 'disconnected')),
  created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (workspace_id, platform, external_id)
);

CREATE TABLE IF NOT EXISTS social_oauth_states (
  state_hash    TEXT PRIMARY KEY,
  workspace_id  INTEGER NOT NULL REFERENCES social_workspaces (id) ON DELETE CASCADE,
  user_id       INTEGER NOT NULL REFERENCES social_users (id) ON DELETE CASCADE,
  platform      TEXT NOT NULL,
  code_verifier TEXT NOT NULL,
  expires_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS social_posting_slots (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  social_account_id INTEGER NOT NULL REFERENCES social_accounts (id) ON DELETE CASCADE,
  day_of_week       INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),  -- 0 = Sunday, UTC
  time_utc          TEXT    NOT NULL,                                      -- HH:MM
  UNIQUE (social_account_id, day_of_week, time_utc)
);

CREATE TABLE IF NOT EXISTS social_media (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL REFERENCES social_workspaces (id) ON DELETE CASCADE,
  uploaded_by  INTEGER REFERENCES social_users (id) ON DELETE SET NULL,
  object_key   TEXT    NOT NULL UNIQUE,      -- R2 key; random, so the public URL can't be guessed
  file_name    TEXT    NOT NULL DEFAULT '',
  mime         TEXT    NOT NULL,
  size         INTEGER NOT NULL,
  width        INTEGER NOT NULL,
  height       INTEGER NOT NULL,
  duration     REAL,                         -- seconds, videos only
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_social_media_ws ON social_media (workspace_id, id DESC);

CREATE TABLE IF NOT EXISTS social_posts (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id     INTEGER NOT NULL REFERENCES social_workspaces (id) ON DELETE CASCADE,
  author_id        INTEGER REFERENCES social_users (id) ON DELETE SET NULL,
  title            TEXT    NOT NULL DEFAULT '',
  caption          TEXT    NOT NULL DEFAULT '',
  media            TEXT    NOT NULL DEFAULT '[]',   -- JSON array of social_media ids
  tags             TEXT    NOT NULL DEFAULT '[]',   -- JSON array of strings
  category         TEXT    NOT NULL DEFAULT '',
  status           TEXT    NOT NULL DEFAULT 'DRAFT' CHECK (status IN
                     ('IDEA', 'DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'SCHEDULED', 'PUBLISHING', 'PUBLISHED', 'FAILED')),
  scheduled_at     TEXT,
  approved_by_id   INTEGER REFERENCES social_users (id) ON DELETE SET NULL,
  approved_by_name TEXT    NOT NULL DEFAULT '',      -- also filled for approvals through a client link
  approved_at      TEXT,
  published_at     TEXT,
  version          INTEGER NOT NULL DEFAULT 1,       -- goes up on every edit; stops overwrites and stale approvals
  created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_social_posts_ws_time ON social_posts (workspace_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_social_posts_ws_status ON social_posts (workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_social_posts_due ON social_posts (status, scheduled_at);

CREATE TABLE IF NOT EXISTS social_post_targets (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id           INTEGER NOT NULL REFERENCES social_posts (id) ON DELETE CASCADE,
  social_account_id INTEGER NOT NULL REFERENCES social_accounts (id) ON DELETE CASCADE,
  custom_caption    TEXT,                            -- NULL = use the post's caption
  media             TEXT,                            -- NULL = use the post's media
  publish_status    TEXT    NOT NULL DEFAULT 'PENDING' CHECK (publish_status IN
                      ('PENDING', 'QUEUED', 'PUBLISHING', 'AWAITING_MANUAL', 'PUBLISHED', 'FAILED')),
  attempts          INTEGER NOT NULL DEFAULT 0,
  next_attempt_at   TEXT,
  claimed_at        TEXT,
  platform_post_id  TEXT,
  platform_url      TEXT    NOT NULL DEFAULT '',
  error_message     TEXT    NOT NULL DEFAULT '',
  published_at      TEXT,
  synced_at         TEXT,                            -- last analytics fetch
  UNIQUE (post_id, social_account_id)
);
CREATE INDEX IF NOT EXISTS idx_social_targets_status ON social_post_targets (publish_status, claimed_at);
CREATE INDEX IF NOT EXISTS idx_social_targets_account ON social_post_targets (social_account_id);

CREATE TABLE IF NOT EXISTS social_post_comments (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id           INTEGER NOT NULL REFERENCES social_posts (id) ON DELETE CASCADE,
  parent_comment_id INTEGER REFERENCES social_post_comments (id) ON DELETE CASCADE,
  target_id         INTEGER REFERENCES social_post_targets (id) ON DELETE SET NULL,  -- pinned to one platform
  media_seconds     REAL,                                                            -- pinned to a video time
  author_id         INTEGER REFERENCES social_users (id) ON DELETE SET NULL,
  author_name       TEXT    NOT NULL,                 -- also names guests using a client link
  body              TEXT    NOT NULL,
  is_internal       INTEGER NOT NULL DEFAULT 0,
  is_resolved       INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_social_comments_post ON social_post_comments (post_id, id);

CREATE TABLE IF NOT EXISTS social_post_revisions (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id        INTEGER NOT NULL REFERENCES social_posts (id) ON DELETE CASCADE,
  editor_id      INTEGER REFERENCES social_users (id) ON DELETE SET NULL,
  editor_name    TEXT    NOT NULL,
  snapshot_json  TEXT    NOT NULL,
  change_summary TEXT    NOT NULL,
  created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_social_revisions_post ON social_post_revisions (post_id, id DESC);

CREATE TABLE IF NOT EXISTS social_review_links (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id     INTEGER NOT NULL REFERENCES social_posts (id) ON DELETE CASCADE,
  token_hash  TEXT    NOT NULL UNIQUE,
  label       TEXT    NOT NULL DEFAULT '',
  can_approve INTEGER NOT NULL DEFAULT 1,
  created_by  INTEGER REFERENCES social_users (id) ON DELETE SET NULL,
  expires_at  TEXT    NOT NULL,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_social_links_post ON social_review_links (post_id);

CREATE TABLE IF NOT EXISTS social_post_analytics (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  post_target_id INTEGER NOT NULL REFERENCES social_post_targets (id) ON DELETE CASCADE,
  likes          INTEGER,                              -- NULL = the platform doesn't report it
  comments       INTEGER,
  shares         INTEGER,
  impressions    INTEGER,
  clicks         INTEGER,
  fetched_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_social_analytics_target ON social_post_analytics (post_target_id, id DESC);

-- Caption templates and hashtag groups.
CREATE TABLE IF NOT EXISTS social_snippets (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL REFERENCES social_workspaces (id) ON DELETE CASCADE,
  kind         TEXT    NOT NULL CHECK (kind IN ('caption', 'hashtags')),
  name         TEXT    NOT NULL,
  content      TEXT    NOT NULL,
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_social_snippets_ws ON social_snippets (workspace_id, kind, name);

CREATE TABLE IF NOT EXISTS social_notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES social_users (id) ON DELETE CASCADE,
  type       TEXT    NOT NULL,
  post_id    INTEGER REFERENCES social_posts (id) ON DELETE CASCADE,
  message    TEXT    NOT NULL,
  is_read    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_social_notifications_user ON social_notifications (user_id, is_read, id DESC);

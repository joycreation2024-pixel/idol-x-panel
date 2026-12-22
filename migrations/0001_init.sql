-- Idol X Panel — Cloudflare D1 schema (22 Dec 2026, migration phase 1+2)
-- Apply once after creating the D1 database:
--   npx wrangler d1 execute idol-x-panel --remote --file=migrations/0001_init.sql
-- (or paste into Cloudflare dashboard -> D1 -> idol-x-panel -> Console)

-- Full public payload snapshot served by /api/public-data.
CREATE TABLE IF NOT EXISTS public_meta (
  key        TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- One row per panel/app (same JSON document as Firestore, links sealed).
CREATE TABLE IF NOT EXISTS public_items (
  id         TEXT PRIMARY KEY,
  type       TEXT NOT NULL DEFAULT 'panel',   -- 'panel' | 'app'
  name       TEXT NOT NULL DEFAULT '',
  category   TEXT NOT NULL DEFAULT '',
  data_json  TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_public_items_type ON public_items(type);

-- Phase 2 (auth mirror): Firebase stays the identity provider, so NO
-- password hashes ever land here. Profiles mirror Firestore users/{uid}
-- keyed by the same Firebase UID, so nothing about existing accounts
-- changes; D1 just becomes the fast, high-limit read store.
CREATE TABLE IF NOT EXISTS profiles (
  firebase_uid       TEXT PRIMARY KEY,
  email              TEXT NOT NULL DEFAULT '',
  name               TEXT NOT NULL DEFAULT '',
  photo_url          TEXT NOT NULL DEFAULT '',
  subscribe_verified INTEGER NOT NULL DEFAULT 0,
  data_json          TEXT NOT NULL DEFAULT '{}',
  joined_at          TEXT,
  updated_at         TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activity (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  firebase_uid TEXT NOT NULL,
  kind         TEXT NOT NULL,               -- download | review | comment | join | subscribe
  detail       TEXT NOT NULL DEFAULT '',
  data_json    TEXT NOT NULL DEFAULT '{}',
  created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_uid ON activity(firebase_uid, created_at DESC);

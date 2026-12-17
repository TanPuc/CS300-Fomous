# Staging tables (`db.py`)

The staging database has **two tables for posts** plus an error log. Enable WAL mode and `PRAGMA foreign_keys=ON`. `init_db` creates all three.

```sql
-- 1. Raw content scraped from the sites. Written by this task.
CREATE TABLE IF NOT EXISTS posts (
  url              TEXT PRIMARY KEY,
  source_site      TEXT NOT NULL,
  status           TEXT NOT NULL,          -- 'ok' | 'posnot_post'
  title            TEXT,
  published_raw    TEXT,
  published_at     TEXT,                   -- ISO 8601 with offset, NULL if unparsed
  body_text        TEXT,
  body_html        TEXT,
  image_urls       TEXT,                   -- JSON array
  outbound_links   TEXT,                   -- JSON array
  source_note      TEXT,                   -- the "Nguồn tin" field
  tags             TEXT,                   -- JSON array
  sitemap_lastmod  TEXT,
  content_hash     TEXT,                   -- sha256 of body_html
  fetched_at       TEXT NOT NULL
);

-- 2. Structured posts produced later by the LLM stage.
--    Created now, EMPTY and NOT written to in this task.
CREATE TABLE IF NOT EXISTS structured_posts (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  post_url              TEXT NOT NULL REFERENCES posts(url),
  content_hash          TEXT NOT NULL,     -- posts.content_hash this row was extracted from
  prompt_version        TEXT NOT NULL,
  is_event              INTEGER NOT NULL,  -- 1 = event, 0 = not an event (event fields stay NULL)
  title                 TEXT,
  description           TEXT,
  banner_url            TEXT,
  start_at              TEXT,
  end_at                TEXT,
  registration_deadline TEXT,
  location_name         TEXT,
  location_address      TEXT,
  meeting_url           TEXT,
  registration_url      TEXT,
  tags                  TEXT,              -- JSON array of tag names
  created_at            TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_structured_posts_post_url ON structured_posts(post_url);

-- Error log for failed fetches. Failed URLs are retried on the next run.
CREATE TABLE IF NOT EXISTS fetch_errors (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  url          TEXT NOT NULL,
  source_site  TEXT NOT NULL,
  error        TEXT NOT NULL,
  attempted_at TEXT NOT NULL
);
```

Notes on `posts`:

- `status='not_post'` is stored for sitemap URLs that lack the post container (home, contact pages, and so on), so they are not re-fetched on every run.
- Fetch failures go to `fetch_errors` only. They are **not** written to `posts`.
- Raw HTML is also saved to disk at `RAW_DIR/<site>/<sha1(url)>.html` so parsers can be fixed without re-crawling.

Notes on `structured_posts` (for the later LLM stage; do not implement):

- Column names deliberately match the main database's `events` columns, so the later step maps them one to one. The staging table leaves out what the main database owns: `id` (uuid), `slug`, `club_id`, `created_by`, `publication_status`, `published_at`, `cancelled_at`, `deleted_at`, `updated_at`.
- Moderation and publication are handled in the main database. The staging table has no review statuses.
- A post that is not an event gets one row with `is_event = 0`, which is how the LLM stage knows it has already processed it.
- Columns are nullable and carry no `CHECK` constraints. The main database requires `start_at` and `end_at` (with `end_at > start_at`) and `registration_deadline <= start_at`. Enforcing those is the LLM stage's validation job, not the staging DDL's.
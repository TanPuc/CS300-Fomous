import json
import sqlite3
from dataclasses import asdict
from pathlib import Path

from .models import Post, PostRef


SCHEMA = """
CREATE TABLE IF NOT EXISTS posts (
    url TEXT PRIMARY KEY,
    source_site TEXT NOT NULL,
    status TEXT NOT NULL,
    title TEXT,
    published_raw TEXT,
    published_at TEXT,
    body_text TEXT,
    body_html TEXT,
    image_urls TEXT,
    outbound_links TEXT,
    source_note TEXT,
    tags TEXT,
    sitemap_lastmod TEXT,
    content_hash TEXT,
    fetched_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS structured_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_url TEXT NOT NULL REFERENCES posts(url),
    content_hash TEXT NOT NULL,
    prompt_version TEXT NOT NULL,
    is_event INTEGER NOT NULL,
    title TEXT,
    description TEXT,
    banner_url TEXT,
    start_at TEXT,
    end_at TEXT,
    registration_deadline TEXT,
    location_name TEXT,
    location_address TEXT,
    meeting_url TEXT,
    registration_url TEXT,
    tags TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_structured_posts_post_url ON structured_posts(post_url);
CREATE UNIQUE INDEX IF NOT EXISTS uq_structured_posts_version
    ON structured_posts(post_url, content_hash, prompt_version);
CREATE TABLE IF NOT EXISTS fetch_errors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    url TEXT NOT NULL,
    source_site TEXT NOT NULL,
    error TEXT NOT NULL,
    attempted_at TEXT NOT NULL
);
"""

UPSERT_POST = """
INSERT INTO posts (
    url, source_site, status, title, published_raw, published_at, body_text,
    body_html, image_urls, outbound_links, source_note, tags, sitemap_lastmod,
    content_hash, fetched_at
) VALUES (
    :url, :source_site, :status, :title, :published_raw, :published_at,
    :body_text, :body_html, :image_urls, :outbound_links, :source_note, :tags,
    :sitemap_lastmod, :content_hash, :fetched_at
)
ON CONFLICT(url) DO UPDATE SET
    source_site = excluded.source_site,
    status = excluded.status,
    title = excluded.title,
    published_raw = excluded.published_raw,
    published_at = excluded.published_at,
    body_text = excluded.body_text,
    body_html = excluded.body_html,
    image_urls = excluded.image_urls,
    outbound_links = excluded.outbound_links,
    source_note = excluded.source_note,
    tags = excluded.tags,
    sitemap_lastmod = excluded.sitemap_lastmod,
    content_hash = excluded.content_hash,
    fetched_at = excluded.fetched_at
"""


def init_db(path: str) -> sqlite3.Connection:
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path)
    try:
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA journal_mode=WAL")
        connection.execute("PRAGMA foreign_keys=ON")
        connection.executescript(SCHEMA)
    except sqlite3.Error:
        connection.close()
        raise
    return connection


def open_read_only(path: Path) -> sqlite3.Connection:
    connection = sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    return connection


def parsed_posts(connection: sqlite3.Connection) -> list[sqlite3.Row]:
    return connection.execute("""
        SELECT url, source_site, title
        FROM posts
        WHERE status = 'ok'
        ORDER BY COALESCE(published_at, fetched_at) DESC, url
    """).fetchall()


def parsed_post(connection: sqlite3.Connection, url: str) -> sqlite3.Row | None:
    return connection.execute("""
        SELECT url, source_site, title, published_raw, published_at, fetched_at,
               body_text, source_note, tags, image_urls, outbound_links, sitemap_lastmod
        FROM posts
        WHERE url = ? AND status = 'ok'
    """, (url,)).fetchone()


def skipped_posts(connection: sqlite3.Connection) -> list[sqlite3.Row]:
    return connection.execute("""
        SELECT url, source_site, fetched_at
        FROM posts
        WHERE status = 'not_post'
        ORDER BY fetched_at DESC, url
    """).fetchall()


def fetch_errors(connection: sqlite3.Connection) -> list[sqlite3.Row]:
    return connection.execute("""
        SELECT url, source_site, error, attempted_at
        FROM fetch_errors
        ORDER BY attempted_at DESC, id DESC
    """).fetchall()


def structured_posts(connection: sqlite3.Connection) -> list[sqlite3.Row]:
    return connection.execute("""
        SELECT result.*, post.title AS source_title
        FROM structured_posts AS result
        JOIN posts AS post ON post.url = result.post_url
        ORDER BY result.created_at DESC, result.id DESC
    """).fetchall()


def upsert_post(connection: sqlite3.Connection, post: Post) -> None:
    values = asdict(post)
    values["status"] = "ok"
    for field in ("image_urls", "outbound_links", "tags"):
        values[field] = json.dumps(values[field], ensure_ascii=False)
    with connection:
        connection.execute(UPSERT_POST, values)


def upsert_not_post(
    connection: sqlite3.Connection, site: str, ref: PostRef, fetched_at: str
) -> None:
    with connection:
        connection.execute(UPSERT_POST, {
            "url": ref.url,
            "source_site": site,
            "status": "not_post",
            "title": None,
            "published_raw": None,
            "published_at": None,
            "body_text": None,
            "body_html": None,
            "image_urls": None,
            "outbound_links": None,
            "source_note": None,
            "tags": None,
            "sitemap_lastmod": ref.lastmod,
            "content_hash": None,
            "fetched_at": fetched_at,
        })


def known_posts(connection: sqlite3.Connection, site: str) -> dict[str, str | None]:
    return dict(connection.execute(
        "SELECT url, sitemap_lastmod FROM posts WHERE source_site = ?", (site,)
    ))


def log_error(
    connection: sqlite3.Connection, url: str, site: str, error: str, attempted_at: str
) -> None:
    with connection:
        connection.execute(
            "INSERT INTO fetch_errors (url, source_site, error, attempted_at) VALUES (?, ?, ?, ?)",
            (url, site, error, attempted_at),
        )


def site_posts(connection: sqlite3.Connection, site: str) -> list[sqlite3.Row]:
    return connection.execute(
        "SELECT * FROM posts WHERE source_site = ? ORDER BY rowid", (site,)
    ).fetchall()


def error_count(connection: sqlite3.Connection) -> int:
    return connection.execute("SELECT COUNT(*) FROM fetch_errors").fetchone()[0]


def structured_post_count(connection: sqlite3.Connection) -> int:
    return connection.execute("SELECT COUNT(*) FROM structured_posts").fetchone()[0]


def select_unprocessed_posts(
    connection: sqlite3.Connection, prompt_version: str, limit: int
) -> list[dict]:
    rows = connection.execute("""
        SELECT p.*
        FROM posts AS p
        WHERE p.status = 'ok' AND NOT EXISTS (
            SELECT 1 FROM structured_posts AS result
            WHERE result.post_url = p.url AND result.content_hash = p.content_hash
              AND result.prompt_version = ?
        )
        ORDER BY (p.published_at IS NULL), p.published_at DESC
        LIMIT ?
    """, (prompt_version, limit))
    posts = []
    for row in rows:
        post = dict(row)
        for field in ("image_urls", "outbound_links", "tags"):
            post[field] = json.loads(post[field] or "null") or []
        posts.append(post)
    return posts


def insert_structured_post(connection: sqlite3.Connection, row: dict) -> None:
    with connection:
        connection.execute("""
            INSERT INTO structured_posts (
                post_url, content_hash, prompt_version, is_event, title, description,
                banner_url, start_at, end_at, registration_deadline, location_name,
                location_address, meeting_url, registration_url, tags, created_at
            ) VALUES (
                :post_url, :content_hash, :prompt_version, :is_event, :title, :description,
                :banner_url, :start_at, :end_at, :registration_deadline, :location_name,
                :location_address, :meeting_url, :registration_url, :tags, :created_at
            )
            ON CONFLICT(post_url, content_hash, prompt_version) DO NOTHING
        """, row)

import json
import logging
import os
import sqlite3
from dataclasses import asdict
from pathlib import Path

from .models import Post, PostRef

logger = logging.getLogger(__name__)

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

PG_UPSERT_POST = """
INSERT INTO feed_posts (
    url, source_site, status, title, published_raw, published_at, body_text,
    body_html, image_urls, outbound_links, source_note, tags, sitemap_lastmod,
    content_hash, fetched_at
) VALUES (
    %(url)s, %(source_site)s, %(status)s, %(title)s, %(published_raw)s, %(published_at)s,
    %(body_text)s, %(body_html)s, %(image_urls)s::jsonb, %(outbound_links)s::jsonb,
    %(source_note)s, %(tags)s::jsonb, %(sitemap_lastmod)s, %(content_hash)s, %(fetched_at)s
)
ON CONFLICT(url) DO UPDATE SET
    source_site = EXCLUDED.source_site,
    status = EXCLUDED.status,
    title = EXCLUDED.title,
    published_raw = EXCLUDED.published_raw,
    published_at = EXCLUDED.published_at,
    body_text = EXCLUDED.body_text,
    body_html = EXCLUDED.body_html,
    image_urls = EXCLUDED.image_urls,
    outbound_links = EXCLUDED.outbound_links,
    source_note = EXCLUDED.source_note,
    tags = EXCLUDED.tags,
    sitemap_lastmod = EXCLUDED.sitemap_lastmod,
    content_hash = EXCLUDED.content_hash,
    fetched_at = EXCLUDED.fetched_at
"""


def is_postgres_url(target: str | None) -> bool:
    return bool(target and target.startswith(("postgres://", "postgresql://")))


def is_postgres(connection) -> bool:
    return not isinstance(connection, sqlite3.Connection)


def load_env() -> None:
    try:
        from dotenv import load_dotenv
    except ImportError:
        return
    repo_root = Path(__file__).resolve().parents[2]
    load_dotenv(repo_root / ".env.local")
    load_dotenv(repo_root / ".env")


def resolve_database_url(explicit: str | None = None) -> str | None:
    load_env()
    target = explicit or os.environ.get("DATABASE_URL", "").strip()
    return target or None


def _connect_postgres(url: str, *, autocommit: bool = False):
    import psycopg
    from psycopg.rows import dict_row

    return psycopg.connect(url, row_factory=dict_row, autocommit=autocommit)


def _decode_json_list(value) -> list[str]:
    if value is None:
        return []
    if isinstance(value, list):
        return [item for item in value if isinstance(item, str)]
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
        except json.JSONDecodeError:
            return []
        return [item for item in parsed if isinstance(item, str)] if isinstance(parsed, list) else []
    return []


def init_db(path: str):
    if is_postgres_url(path):
        return _connect_postgres(path, autocommit=True)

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


def open_read_only(path: Path | str):
    target = str(path)
    if is_postgres_url(target):
        return _connect_postgres(target, autocommit=True)
    connection = sqlite3.connect(f"{Path(target).resolve().as_uri()}?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    return connection


def parsed_posts(connection) -> list:
    if is_postgres(connection):
        with connection.cursor() as cur:
            cur.execute("""
                SELECT url, source_site, title, content_hash
                FROM feed_posts
                WHERE status = 'ok'
                ORDER BY COALESCE(published_at, fetched_at) DESC, url
            """)
            return cur.fetchall()
    return connection.execute("""
        SELECT url, source_site, title, content_hash
        FROM posts
        WHERE status = 'ok'
        ORDER BY COALESCE(published_at, fetched_at) DESC, url
    """).fetchall()


def parsed_post(connection, url: str):
    if is_postgres(connection):
        with connection.cursor() as cur:
            cur.execute("""
                SELECT url, source_site, title, published_raw, published_at, fetched_at,
                       body_text, source_note, tags, image_urls, outbound_links, sitemap_lastmod
                FROM feed_posts
                WHERE url = %s AND status = 'ok'
            """, (url,))
            return cur.fetchone()
    return connection.execute("""
        SELECT url, source_site, title, published_raw, published_at, fetched_at,
               body_text, source_note, tags, image_urls, outbound_links, sitemap_lastmod
        FROM posts
        WHERE url = ? AND status = 'ok'
    """, (url,)).fetchone()


def skipped_posts(connection) -> list:
    if is_postgres(connection):
        with connection.cursor() as cur:
            cur.execute("""
                SELECT url, source_site, fetched_at
                FROM feed_posts
                WHERE status = 'not_post'
                ORDER BY fetched_at DESC, url
            """)
            return cur.fetchall()
    return connection.execute("""
        SELECT url, source_site, fetched_at
        FROM posts
        WHERE status = 'not_post'
        ORDER BY fetched_at DESC, url
    """).fetchall()


def fetch_errors(connection) -> list:
    if is_postgres(connection):
        with connection.cursor() as cur:
            cur.execute("""
                SELECT url, source_site, error, attempted_at
                FROM feed_fetch_errors
                ORDER BY attempted_at DESC, id DESC
            """)
            return cur.fetchall()
    return connection.execute("""
        SELECT url, source_site, error, attempted_at
        FROM fetch_errors
        ORDER BY attempted_at DESC, id DESC
    """).fetchall()


def structured_posts(connection) -> list:
    if is_postgres(connection):
        with connection.cursor() as cur:
            cur.execute("""
                SELECT result.*, post.title AS source_title
                FROM feed_extracted_events AS result
                JOIN feed_posts AS post ON post.url = result.post_url
                ORDER BY result.created_at DESC, result.id DESC
            """)
            return cur.fetchall()
    return connection.execute("""
        SELECT result.*, post.title AS source_title
        FROM structured_posts AS result
        JOIN posts AS post ON post.url = result.post_url
        ORDER BY result.created_at DESC, result.id DESC
    """).fetchall()


def upsert_post(connection, post: Post) -> None:
    values = asdict(post)
    values["status"] = "ok"
    for field in ("image_urls", "outbound_links", "tags"):
        values[field] = json.dumps(values[field], ensure_ascii=False)
    if is_postgres(connection):
        with connection.transaction():
            with connection.cursor() as cur:
                cur.execute(PG_UPSERT_POST, values)
        return
    with connection:
        connection.execute(UPSERT_POST, values)


def upsert_not_post(
    connection, site: str, ref: PostRef, fetched_at: str
) -> None:
    payload = {
        "url": ref.url,
        "source_site": site,
        "status": "not_post",
        "title": None,
        "published_raw": None,
        "published_at": None,
        "body_text": None,
        "body_html": None,
        "image_urls": "[]" if is_postgres(connection) else None,
        "outbound_links": "[]" if is_postgres(connection) else None,
        "source_note": None,
        "tags": "[]" if is_postgres(connection) else None,
        "sitemap_lastmod": ref.lastmod,
        "content_hash": None,
        "fetched_at": fetched_at,
    }
    if is_postgres(connection):
        with connection.transaction():
            with connection.cursor() as cur:
                cur.execute(PG_UPSERT_POST, payload)
        return
    with connection:
        connection.execute(UPSERT_POST, payload)


def known_posts(connection, site: str) -> dict[str, str | None]:
    if is_postgres(connection):
        with connection.cursor() as cur:
            cur.execute(
                "SELECT url, sitemap_lastmod FROM feed_posts WHERE source_site = %s",
                (site,),
            )
            return {row["url"]: row["sitemap_lastmod"] for row in cur.fetchall()}
    return dict(connection.execute(
        "SELECT url, sitemap_lastmod FROM posts WHERE source_site = ?", (site,)
    ))


def log_error(
    connection,
    url: str,
    site: str,
    error: str,
    attempted_at: str,
    run_id: str | None = None,
) -> None:
    if is_postgres(connection):
        with connection.transaction():
            with connection.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO feed_fetch_errors (run_id, url, source_site, error, attempted_at)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (run_id, url, site, error, attempted_at),
                )
        return
    with connection:
        connection.execute(
            "INSERT INTO fetch_errors (url, source_site, error, attempted_at) VALUES (?, ?, ?, ?)",
            (url, site, error, attempted_at),
        )


def site_posts(connection, site: str) -> list:
    if is_postgres(connection):
        with connection.cursor() as cur:
            cur.execute(
                "SELECT * FROM feed_posts WHERE source_site = %s ORDER BY fetched_at ASC, url ASC",
                (site,),
            )
            return cur.fetchall()
    return connection.execute(
        "SELECT * FROM posts WHERE source_site = ? ORDER BY rowid", (site,)
    ).fetchall()


def error_count(connection) -> int:
    if is_postgres(connection):
        with connection.cursor() as cur:
            cur.execute("SELECT COUNT(*) AS count FROM feed_fetch_errors")
            return cur.fetchone()["count"]
    return connection.execute("SELECT COUNT(*) FROM fetch_errors").fetchone()[0]


def structured_post_count(connection) -> int:
    if is_postgres(connection):
        with connection.cursor() as cur:
            cur.execute("SELECT COUNT(*) AS count FROM feed_extracted_events")
            return cur.fetchone()["count"]
    return connection.execute("SELECT COUNT(*) FROM structured_posts").fetchone()[0]


def select_unprocessed_posts(
    connection, prompt_version: str, limit: int, site: str | None = None
) -> list[dict]:
    if is_postgres(connection):
        params: list = []
        site_filter = ""
        if site and site != "all":
            site_filter = "AND p.source_site = %s"
            params.append(site)
        params.append(prompt_version)
        params.append(limit)
        with connection.cursor() as cur:
            cur.execute(f"""
                SELECT p.*
                FROM feed_posts AS p
                WHERE p.status = 'ok'
                  AND p.content_hash IS NOT NULL
                  {site_filter}
                  AND NOT EXISTS (
                    SELECT 1 FROM feed_extracted_events AS result
                    WHERE result.post_url = p.url
                      AND result.content_hash = p.content_hash
                      AND result.prompt_version = %s
                  )
                ORDER BY (p.published_at IS NULL), p.published_at DESC, p.fetched_at DESC
                LIMIT %s
            """, tuple(params))
            rows = cur.fetchall()
    else:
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
        """, (prompt_version, limit)).fetchall()

    posts = []
    for row in rows:
        post = dict(row)
        for field in ("image_urls", "outbound_links", "tags"):
            post[field] = _decode_json_list(post.get(field))
        if post.get("published_at") is not None and not isinstance(post["published_at"], str):
            post["published_at"] = post["published_at"].isoformat()
        posts.append(post)
    return posts


def insert_structured_post(connection, row: dict) -> None:
    if is_postgres(connection):
        extracted_tags = row.get("tags")
        if isinstance(extracted_tags, str):
            try:
                extracted_tags = json.dumps(json.loads(extracted_tags), ensure_ascii=False)
            except json.JSONDecodeError:
                extracted_tags = "[]"
        elif isinstance(extracted_tags, list):
            extracted_tags = json.dumps(extracted_tags, ensure_ascii=False)
        else:
            extracted_tags = "[]"

        payload = {
            "post_url": row["post_url"],
            "content_hash": row["content_hash"],
            "prompt_version": row["prompt_version"],
            "is_event": bool(row["is_event"]),
            "llm_reason": row.get("llm_reason"),
            "event_type": row.get("event_type"),
            "title": row.get("title"),
            "description": row.get("description"),
            "banner_url": row.get("banner_url"),
            "start_at": row.get("start_at"),
            "end_at": row.get("end_at"),
            "registration_deadline": row.get("registration_deadline"),
            "location_name": row.get("location_name"),
            "location_address": row.get("location_address"),
            "meeting_url": row.get("meeting_url"),
            "registration_url": row.get("registration_url"),
            "extracted_tags": extracted_tags,
            "created_at": row["created_at"],
        }
        with connection.transaction():
            with connection.cursor() as cur:
                cur.execute("""
                    INSERT INTO feed_extracted_events (
                        post_url, content_hash, prompt_version, is_event, llm_reason,
                        event_type, title, description, banner_url, start_at, end_at,
                        registration_deadline, location_name, location_address,
                        meeting_url, registration_url, extracted_tags, created_at
                    ) VALUES (
                        %(post_url)s, %(content_hash)s, %(prompt_version)s, %(is_event)s, %(llm_reason)s,
                        %(event_type)s, %(title)s, %(description)s, %(banner_url)s, %(start_at)s, %(end_at)s,
                        %(registration_deadline)s, %(location_name)s, %(location_address)s,
                        %(meeting_url)s, %(registration_url)s, %(extracted_tags)s::jsonb, %(created_at)s
                    )
                    ON CONFLICT(post_url, content_hash, prompt_version) DO NOTHING
                """, payload)
        return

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

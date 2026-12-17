import argparse
import json
import logging
import sqlite3
import sys
from contextlib import closing
from pathlib import Path

from retrieval import config, db
from retrieval.models import Post, PostRef


logger = logging.getLogger(__name__)


def _decode_json_list(raw: str | None) -> list[str]:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        return []
    return [item for item in parsed if isinstance(item, str)] if isinstance(parsed, list) else []


def sync_sqlite_to_postgres(sqlite_path: Path, pg_connection, run_id: str | None = None) -> dict:
    if not sqlite_path.is_file():
        raise FileNotFoundError(f"SQLite database not found: {sqlite_path}")

    with closing(db.open_read_only(sqlite_path)) as sqlite_conn:
        posts = sqlite_conn.execute("SELECT * FROM posts").fetchall()
        structured = sqlite_conn.execute("""
            SELECT s.*, p.content_hash AS post_content_hash
            FROM structured_posts AS s
            JOIN posts AS p ON p.url = s.post_url
        """).fetchall()
        errors = sqlite_conn.execute("SELECT * FROM fetch_errors").fetchall()

    imported_posts = 0
    imported_events = 0
    imported_errors = 0

    for row in posts:
        if row["status"] == "not_post":
            db.upsert_not_post(
                pg_connection,
                row["source_site"],
                PostRef(url=row["url"], lastmod=row["sitemap_lastmod"]),
                row["fetched_at"],
            )
        else:
            post = Post(
                url=row["url"],
                source_site=row["source_site"],
                title=row["title"] or "",
                published_raw=row["published_raw"] or "",
                published_at=row["published_at"],
                body_text=row["body_text"] or "",
                body_html=row["body_html"] or "",
                image_urls=_decode_json_list(row["image_urls"]),
                outbound_links=_decode_json_list(row["outbound_links"]),
                source_note=row["source_note"] or "",
                tags=_decode_json_list(row["tags"]),
                sitemap_lastmod=row["sitemap_lastmod"],
                content_hash=row["content_hash"] or "",
                fetched_at=row["fetched_at"],
            )
            db.upsert_post(pg_connection, post)
        imported_posts += 1

    for row in structured:
        tags = _decode_json_list(row["tags"])
        event_type = tags[0] if tags else None
        db.insert_structured_post(
            pg_connection,
            {
                "post_url": row["post_url"],
                "content_hash": row["content_hash"],
                "prompt_version": row["prompt_version"],
                "is_event": bool(row["is_event"]),
                "llm_reason": None,
                "event_type": event_type,
                "title": row["title"],
                "description": row["description"],
                "banner_url": row["banner_url"],
                "start_at": row["start_at"],
                "end_at": row["end_at"],
                "registration_deadline": row["registration_deadline"],
                "location_name": row["location_name"],
                "location_address": row["location_address"],
                "meeting_url": row["meeting_url"],
                "registration_url": row["registration_url"],
                "tags": json.dumps(tags, ensure_ascii=False),
                "created_at": row["created_at"],
            },
        )
        if row["is_event"]:
            imported_events += 1

    for row in errors:
        db.log_error(
            pg_connection,
            row["url"],
            row["source_site"],
            row["error"],
            row["attempted_at"],
            run_id=run_id,
        )
        imported_errors += 1

    return {
        "posts_synced": imported_posts,
        "structured_rows": len(structured),
        "events_synced": imported_events,
        "errors_synced": imported_errors,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Import local SQLite staging database into PostgreSQL.")
    parser.add_argument("--sqlite", default=config.DB_PATH, help="Path to SQLite staging DB")
    parser.add_argument("--db-url", help="PostgreSQL connection string (defaults to DATABASE_URL)")
    parser.add_argument("--run-id", help="Optional feed_fetch_runs UUID to update")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    target = db.resolve_database_url(args.db_url)
    if not target or not db.is_postgres_url(target):
        logger.error("A PostgreSQL DATABASE_URL is required to import SQLite staging rows.")
        return 1

    sqlite_path = Path(args.sqlite)
    if not sqlite_path.is_absolute():
        sqlite_path = Path(__file__).resolve().parent / sqlite_path

    with closing(db.init_db(target)) as pg_conn:
        if args.run_id:
            with pg_conn.transaction():
                with pg_conn.cursor() as cur:
                    cur.execute(
                        "UPDATE feed_fetch_runs SET status = 'running' WHERE id = %s",
                        (args.run_id,),
                    )
        try:
            summary = sync_sqlite_to_postgres(sqlite_path, pg_conn, run_id=args.run_id)
            if args.run_id:
                with pg_conn.transaction():
                    with pg_conn.cursor() as cur:
                        cur.execute(
                            """
                            UPDATE feed_fetch_runs
                            SET status = 'succeeded',
                                items_fetched = %s,
                                events_extracted = %s,
                                summary = %s::jsonb,
                                finished_at = now()
                            WHERE id = %s
                            """,
                            (
                                summary["posts_synced"],
                                summary["events_synced"],
                                json.dumps(summary, ensure_ascii=False),
                                args.run_id,
                            ),
                        )
            print(json.dumps(summary, ensure_ascii=False))
            return 0
        except (OSError, sqlite3.Error, Exception) as error:
            logger.error("SQLite import failed: %s", error)
            if args.run_id:
                with pg_conn.transaction():
                    with pg_conn.cursor() as cur:
                        cur.execute(
                            """
                            UPDATE feed_fetch_runs
                            SET status = 'failed',
                                error_message = %s,
                                finished_at = now()
                            WHERE id = %s
                            """,
                            (str(error)[:1000], args.run_id),
                        )
            return 1


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    raise SystemExit(main())

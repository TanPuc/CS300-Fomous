from contextlib import closing
from unittest.mock import patch

from retrieval import db
from retrieval.models import Post, PostRef
import sync_sqlite
from sync_sqlite import sync_sqlite_to_postgres


def test_sync_sqlite_to_postgres_reads_and_forwards_rows(tmp_path):
    sqlite_path = tmp_path / "staging.db"
    post = Post(
        url="https://fbb.hcmus.edu.vn/sample-post",
        source_site="fbb",
        title="Sample Seminar",
        published_raw="16/12/2026",
        published_at="2026-12-16T08:00:00+07:00",
        body_text="Details here",
        body_html="<p>Details here</p>",
        image_urls=["https://fbb.hcmus.edu.vn/p.jpg"],
        outbound_links=["https://forms.gle/abc"],
        source_note="FBB",
        tags=["seminar"],
        sitemap_lastmod="2026-12-16",
        content_hash="abc123",
        fetched_at="2026-12-16T09:00:00+07:00",
    )

    with closing(db.init_db(str(sqlite_path))) as conn:
        db.upsert_post(conn, post)
        db.insert_structured_post(
            conn,
            {
                "post_url": post.url,
                "content_hash": post.content_hash,
                "prompt_version": "v1",
                "is_event": 1,
                "title": "Sample Seminar",
                "description": "Summary",
                "banner_url": "https://fbb.hcmus.edu.vn/p.jpg",
                "start_at": "2026-12-20T08:00:00+07:00",
                "end_at": "2026-12-20T10:00:00+07:00",
                "registration_deadline": None,
                "location_name": "Hall I",
                "location_address": None,
                "meeting_url": None,
                "registration_url": "https://forms.gle/abc",
                "tags": '["seminar"]',
                "created_at": "2026-12-16T09:05:00+07:00",
            },
        )
        db.log_error(conn, "https://fbb.hcmus.edu.vn/err", "fbb", "HTTP 500", "2026-12-16T09:00:00+07:00")

    fake_pg = object()
    with (
        patch("sync_sqlite.db.upsert_post") as mock_upsert_post,
        patch("sync_sqlite.db.insert_structured_post") as mock_insert_struct,
        patch("sync_sqlite.db.log_error") as mock_log_err,
    ):
        summary = sync_sqlite_to_postgres(sqlite_path, fake_pg, run_id="run-1")

    assert summary == {
        "posts_synced": 1,
        "structured_rows": 1,
        "events_synced": 1,
        "errors_synced": 1,
    }
    mock_upsert_post.assert_called_once()
    mock_insert_struct.assert_called_once()
    mock_log_err.assert_called_once()


def test_sync_legacy_staging_preserves_skipped_posts_and_ignores_invalid_tags(tmp_path):
    path = tmp_path / "staging.db"
    stamp = "2026-12-16T09:00:00+07:00"
    ref = PostRef("https://example.test/navigation", "2026-12-16")
    with closing(db.init_db(str(path))) as conn:
        db.upsert_not_post(conn, "fbb", ref, stamp)
        conn.execute(
            "INSERT INTO posts (url, source_site, status, tags, image_urls, fetched_at) VALUES (?, 'fbb', 'ok', ?, ?, ?)",
            ("https://example.test/legacy", '{"not":"a list"}', "[broken", stamp),
        )
        conn.commit()
        assert [row["url"] for row in db.skipped_posts(conn)] == [ref.url]
        assert [row["url"] for row in db.parsed_posts(conn)] == ["https://example.test/legacy"]
        assert db.parsed_post(conn, ref.url) is None
        assert db.error_count(conn) == 0
        assert db.fetch_errors(conn) == []
        assert db.structured_post_count(conn) == 0
        assert db.structured_posts(conn) == []

    pg = object()
    with patch("sync_sqlite.db.upsert_not_post") as skipped, patch("sync_sqlite.db.upsert_post") as imported:
        summary = sync_sqlite_to_postgres(path, pg)
    assert summary["posts_synced"] == 2
    skipped.assert_called_once_with(pg, "fbb", ref, stamp)
    post = imported.call_args.args[1]
    assert post.tags == []
    assert post.image_urls == []


def test_sync_command_records_failure_and_closes_the_connection(tmp_path, monkeypatch, caplog):
    monkeypatch.setattr(
        "sys.argv", ["sync_sqlite", "--sqlite", str(tmp_path / "missing.db"),
                     "--db-url", "postgresql://example.test/test", "--run-id", "queued-import"],
    )
    with patch("sync_sqlite.db.init_db") as connect:
        pg = connect.return_value
        cursor = pg.cursor.return_value.__enter__.return_value
        assert sync_sqlite.main() == 1
    connect.assert_called_once_with("postgresql://example.test/test")
    running, failed = cursor.execute.call_args_list
    assert "status = 'running'" in running.args[0]
    assert running.args[1] == ("queued-import",)
    assert "status = 'failed'" in failed.args[0]
    assert "SQLite database not found" in failed.args[1][0]
    assert failed.args[1][1] == "queued-import"
    assert "SQLite import failed" in caplog.text
    pg.close.assert_called_once()

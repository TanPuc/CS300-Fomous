"""System-level SX12 pipeline tests running real CLI entry points against a disposable PostgreSQL DB and local loopback stub HTTP servers."""

from __future__ import annotations

import json
import os
import sqlite3
import subprocess
import sys
import threading
import uuid
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import psycopg
import pytest
from psycopg.rows import dict_row

REPO_ROOT = Path(__file__).resolve().parents[2]
PIPELINE_DIR = REPO_ROOT / "pipeline"
DATABASE_URL = os.environ.get("FOMOUS_PIPELINE_TEST_DATABASE_URL") or os.environ.get("DATABASE_URL")

pytestmark = pytest.mark.skipif(
    not DATABASE_URL,
    reason="Run via `pnpm test:e2e:pipeline` to provision a disposable PostgreSQL database.",
)


def _fbb_post_html(title: str, body: str, published: str = "28/12/2026 09:00") -> bytes:
    return f"""<!doctype html>
<html><body>
<div class="hpdetailspg">
  <div class="vnttitledt">{title}</div>
  <div class="tpdateview"><div class="vdateall">{published}</div></div>
  <div class="vntcaptsdt vclall">Nguồn tin: FBB</div>
  <div class="tpcontents">
    <p>{body}</p>
    <p>Time: 09:00 - 11:00 on 15/01/2027 at Hall I.</p>
  </div>
  <div class="tptagslink"><a href="/tag/seminar">Seminar</a></div>
</div>
</body></html>""".encode("utf-8")


def _gemini_payload(is_event: bool, title: str | None = None, description: str | None = None) -> dict:
    payload = {
        "reason": "Controlled stub response for SX12 system test.",
        "is_event": is_event,
        "event_type": "seminar" if is_event else None,
        "title": title if is_event else None,
        "description": description if is_event else None,
        "banner_url": None,
        "start_at": "2027-01-15T09:00" if is_event else None,
        "end_at": "2027-01-15T11:00" if is_event else None,
        "registration_deadline": None,
        "location_name": "Hall I" if is_event else None,
        "location_address": None,
        "meeting_url": None,
        "registration_url": None,
    }
    return {
        "candidates": [
            {
                "content": {
                    "parts": [{"text": json.dumps(payload, ensure_ascii=False)}],
                }
            }
        ]
    }


def _start_stub_server(state: dict):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):  # noqa: A002
            return

        def do_GET(self):
            if self.path == "/robots.txt":
                self.send_response(200)
                self.send_header("Content-Type", "text/plain")
                self.end_headers()
                self.wfile.write(b"User-agent: *\nAllow: /\n")
                return
            if self.path == "/sitemap.xml":
                base = state["base_url"]
                entries = "".join(
                    f"<url><loc>{base}{path}</loc><lastmod>2026-12-28</lastmod></url>"
                    for path in state["sitemap_paths"]
                )
                xml = (
                    '<?xml version="1.0" encoding="UTF-8"?>'
                    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
                    f"{entries}</urlset>"
                ).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/xml")
                self.end_headers()
                self.wfile.write(xml)
                return
            if self.path in state["fail_paths"]:
                self.send_response(500)
                self.send_header("Content-Type", "text/plain")
                self.end_headers()
                self.wfile.write(b"upstream error")
                return
            page = state["pages"].get(self.path)
            if page is None:
                self.send_response(404)
                self.end_headers()
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(page)

        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length).decode("utf-8")
            body = json.loads(raw) if raw else {}
            state["llm_requests"].append(body)
            user_text = json.dumps(body.get("contents", []), ensure_ascii=False)
            if "MALFORMED_MARKER" in user_text:
                response = {
                    "candidates": [{"content": {"parts": [{"text": "not-valid-json"}]}}]
                }
            elif "NON_EVENT_MARKER" in user_text:
                response = _gemini_payload(False)
            else:
                marker = state.get("event_title", "Stub Campus Seminar")
                response = _gemini_payload(
                    True,
                    title=marker,
                    description="Self-contained description from controlled Gemini stub.",
                )
            data = json.dumps(response, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(data)

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    port = server.server_address[1]
    state["base_url"] = f"http://127.0.0.1:{port}"
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, thread


def _run_pipeline(args: list[str], base_url: str) -> subprocess.CompletedProcess[str]:
    env = {
        **os.environ,
        "PYTHONUTF8": "1",
        "DATABASE_URL": DATABASE_URL or "",
        "GEMINI_API_KEY": "sx12-stub-key",
        "GEMINI_BASE_URL": base_url,
        "GEMINI_DELAY_SECONDS": "0",
        "EXTRACTION_RETRY_BACKOFF_SECONDS": "0",
        "PIPELINE_FBB_BASE_URL": base_url,
        "PIPELINE_FBB_SITEMAP_URL": f"{base_url}/sitemap.xml",
        "PIPELINE_REQUEST_DELAY_SECONDS": "0",
        "PIPELINE_RETRY_BACKOFF_SECONDS": "0",
        "PIPELINE_RESPECT_ROBOTS_TXT": "false",
    }
    return subprocess.run(
        [sys.executable, "-m", *args],
        cwd=str(PIPELINE_DIR),
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
    )


def _pg_conn():
    return psycopg.connect(DATABASE_URL, row_factory=dict_row, autocommit=True)


def test_sx12_01_retrieve_extract_and_persist_pending_event():
    key = uuid.uuid4().hex[:8]
    post_path = f"/seminar-{key}"
    title = f"SX12 Seminar {key}"
    state = {
        "sitemap_paths": [post_path],
        "fail_paths": set(),
        "pages": {
            post_path: _fbb_post_html(
                title,
                "Join the Faculty of Biology seminar on applied bioinformatics and research methods.",
            )
        },
        "llm_requests": [],
        "event_title": title,
    }
    server, _ = _start_stub_server(state)
    try:
        res = _run_pipeline(["run_feed", "--site", "fbb", "--mode", "full", "--limit", "5"], state["base_url"])
        assert res.returncode == 0, res.stderr
        url = f"{state['base_url']}{post_path}"
        with closing(_pg_conn()) as conn, conn.cursor() as cur:
            cur.execute("SELECT url, status, title FROM feed_posts WHERE url = %s", (url,))
            post = cur.fetchone()
            assert post and post["status"] == "ok" and post["title"] == title

            cur.execute(
                "SELECT is_event, title, review_status FROM feed_extracted_events WHERE post_url = %s",
                (url,),
            )
            extracted = cur.fetchall()
            assert len(extracted) == 1, f"stdout={res.stdout!r} stderr={res.stderr!r}"
            assert extracted[0]["is_event"] is True
            assert extracted[0]["review_status"] == "pending"
            assert extracted[0]["title"] == title

            cur.execute(
                "SELECT status, items_fetched, events_extracted FROM feed_fetch_runs WHERE source_site = 'fbb' ORDER BY started_at DESC LIMIT 1"
            )
            run = cur.fetchone()
            assert run["status"] == "succeeded"
            assert run["items_fetched"] >= 1
            assert run["events_extracted"] >= 1
    finally:
        server.shutdown()
        server.server_close()


def test_sx12_02_non_event_and_idempotent_rerun():
    key = uuid.uuid4().hex[:8]
    event_path = f"/event-{key}"
    nonevent_path = f"/notice-{key}"
    state = {
        "sitemap_paths": [event_path, nonevent_path],
        "fail_paths": set(),
        "pages": {
            event_path: _fbb_post_html(f"SX12 Event {key}", "Official faculty workshop announcement for students."),
            nonevent_path: _fbb_post_html(f"SX12 Notice {key}", "NON_EVENT_MARKER general tuition schedule announcement."),
        },
        "llm_requests": [],
        "event_title": f"SX12 Event {key}",
    }
    server, _ = _start_stub_server(state)
    try:
        first = _run_pipeline(["run_feed", "--site", "fbb", "--mode", "full", "--limit", "10"], state["base_url"])
        assert first.returncode == 0, first.stderr
        second = _run_pipeline(["run_feed", "--site", "fbb", "--mode", "full", "--limit", "10"], state["base_url"])
        assert second.returncode == 0, second.stderr

        with closing(_pg_conn()) as conn, conn.cursor() as cur:
            cur.execute(
                "SELECT COUNT(*) AS cnt FROM feed_extracted_events WHERE post_url = %s",
                (f"{state['base_url']}{event_path}",),
            )
            assert cur.fetchone()["cnt"] == 1

            cur.execute(
                "SELECT is_event, review_status FROM feed_extracted_events WHERE post_url = %s",
                (f"{state['base_url']}{nonevent_path}",),
            )
            rows = cur.fetchall()
            assert len(rows) == 1
            assert rows[0]["is_event"] is False
    finally:
        server.shutdown()
        server.server_close()


def test_sx12_03_records_fetch_and_malformed_errors_while_processing_sibling():
    key = uuid.uuid4().hex[:8]
    ok_path = f"/valid-{key}"
    bad_fetch_path = f"/broken-{key}"
    malformed_path = f"/malformed-{key}"
    title = f"SX12 Valid Sibling {key}"
    state = {
        "sitemap_paths": [bad_fetch_path, malformed_path, ok_path],
        "fail_paths": {bad_fetch_path},
        "pages": {
            malformed_path: _fbb_post_html(
                f"SX12 Malformed {key}",
                "MALFORMED_MARKER this post triggers invalid JSON from Gemini stub.",
            ),
            ok_path: _fbb_post_html(title, "Valid campus seminar with complete details for students."),
        },
        "llm_requests": [],
        "event_title": title,
    }
    server, _ = _start_stub_server(state)
    try:
        res = _run_pipeline(["run_feed", "--site", "fbb", "--mode", "full", "--limit", "10"], state["base_url"])
        assert res.returncode == 0, res.stderr

        with closing(_pg_conn()) as conn, conn.cursor() as cur:
            cur.execute(
                "SELECT url, error FROM feed_fetch_errors WHERE url = %s",
                (f"{state['base_url']}{bad_fetch_path}",),
            )
            errors = cur.fetchall()
            assert len(errors) >= 1

            cur.execute(
                "SELECT title, is_event FROM feed_extracted_events WHERE post_url = %s",
                (f"{state['base_url']}{ok_path}",),
            )
            ok_rows = cur.fetchall()
            assert len(ok_rows) == 1 and ok_rows[0]["is_event"] is True and ok_rows[0]["title"] == title
    finally:
        server.shutdown()
        server.server_close()


def test_sx12_04_offline_sqlite_import_persists_and_is_idempotent(tmp_path: Path):
    key = uuid.uuid4().hex[:8]
    sqlite_path = tmp_path / f"staging-{key}.db"
    post_url = f"https://fbb.hcmus.edu.vn/sqlite-{key}"
    err_url = f"https://fbb.hcmus.edu.vn/sqlite-err-{key}"

    sys.path.insert(0, str(PIPELINE_DIR))
    from retrieval import db as ret_db
    from retrieval.models import Post

    with closing(ret_db.init_db(str(sqlite_path))) as sconn:
        ret_db.upsert_post(
            sconn,
            Post(
                url=post_url,
                source_site="fbb",
                title=f"SQLite Event {key}",
                published_raw="28/12/2026",
                published_at="2026-12-28T08:00:00+07:00",
                body_text="Imported from offline SQLite staging.",
                body_html="<p>Imported from offline SQLite staging.</p>",
                image_urls=[],
                outbound_links=[],
                source_note="FBB",
                tags=["seminar"],
                sitemap_lastmod="2026-12-28",
                content_hash=f"hash-{key}",
                fetched_at="2026-12-28T09:00:00+07:00",
            ),
        )
        ret_db.insert_structured_post(
            sconn,
            {
                "post_url": post_url,
                "content_hash": f"hash-{key}",
                "prompt_version": "v2",
                "is_event": 1,
                "title": f"SQLite Event {key}",
                "description": "Offline staging summary.",
                "banner_url": None,
                "start_at": "2027-01-20T09:00:00+07:00",
                "end_at": "2027-01-20T11:00:00+07:00",
                "registration_deadline": None,
                "location_name": "Hall B",
                "location_address": None,
                "meeting_url": None,
                "registration_url": None,
                "tags": '["seminar"]',
                "created_at": "2026-12-28T09:05:00+07:00",
            },
        )
        ret_db.log_error(sconn, err_url, "fbb", "HTTP 502", "2026-12-28T09:00:00+07:00")

    first = _run_pipeline(["sync_sqlite", "--sqlite", str(sqlite_path), "--db-url", DATABASE_URL or ""], "http://127.0.0.1:1")
    assert first.returncode == 0, first.stderr
    second = _run_pipeline(["sync_sqlite", "--sqlite", str(sqlite_path), "--db-url", DATABASE_URL or ""], "http://127.0.0.1:1")
    assert second.returncode == 0, second.stderr

    with closing(_pg_conn()) as conn, conn.cursor() as cur:
        cur.execute("SELECT COUNT(*) AS cnt FROM feed_posts WHERE url = %s", (post_url,))
        assert cur.fetchone()["cnt"] == 1
        cur.execute("SELECT COUNT(*) AS cnt FROM feed_extracted_events WHERE post_url = %s", (post_url,))
        assert cur.fetchone()["cnt"] == 1
        cur.execute("SELECT COUNT(*) AS cnt FROM feed_fetch_errors WHERE url = %s", (err_url,))
        assert cur.fetchone()["cnt"] >= 1


def test_sx12_05_split_retrieve_and_extract_runs_record_independently():
    key = uuid.uuid4().hex[:8]
    post_path = f"/split-{key}"
    title = f"SX12 Split Mode {key}"
    state = {
        "sitemap_paths": [post_path],
        "fail_paths": set(),
        "pages": {
            post_path: _fbb_post_html(title, "Verifying separate retrieve and extract pipeline run modes.")
        },
        "llm_requests": [],
        "event_title": title,
    }
    server, _ = _start_stub_server(state)
    try:
        ret_res = _run_pipeline(["run_feed", "--site", "fbb", "--mode", "retrieve", "--limit", "5"], state["base_url"])
        assert ret_res.returncode == 0, ret_res.stderr
        assert state["llm_requests"] == [], "retrieve mode must not invoke Gemini"

        url = f"{state['base_url']}{post_path}"
        with closing(_pg_conn()) as conn, conn.cursor() as cur:
            cur.execute("SELECT status, title FROM feed_posts WHERE url = %s", (url,))
            post = cur.fetchone()
            assert post and post["status"] == "ok" and post["title"] == title
            cur.execute("SELECT COUNT(*) AS cnt FROM feed_extracted_events WHERE post_url = %s", (url,))
            assert cur.fetchone()["cnt"] == 0

        ext_res = _run_pipeline(["run_feed", "--site", "fbb", "--mode", "extract", "--limit", "5"], state["base_url"])
        assert ext_res.returncode == 0, ext_res.stderr
        assert state["llm_requests"], "extract mode must invoke Gemini for staged posts"

        with closing(_pg_conn()) as conn, conn.cursor() as cur:
            cur.execute(
                "SELECT is_event, title, review_status FROM feed_extracted_events WHERE post_url = %s",
                (url,),
            )
            extracted = cur.fetchall()
            assert len(extracted) == 1
            assert extracted[0]["is_event"] is True
            assert extracted[0]["title"] == title
            assert extracted[0]["review_status"] == "pending"

            cur.execute(
                "SELECT run_type, status FROM feed_fetch_runs WHERE source_site = 'fbb' ORDER BY started_at DESC LIMIT 2"
            )
            runs = [(row["run_type"], row["status"]) for row in cur.fetchall()]
            assert ("extract", "succeeded") in runs
            assert ("retrieve", "succeeded") in runs
    finally:
        server.shutdown()
        server.server_close()

"""System-level SX12 pipeline tests running real CLI entry points against a disposable PostgreSQL DB and local loopback stub HTTP servers."""

from __future__ import annotations

from base64 import b64decode
import json
import os
import sqlite3
import ssl
import subprocess
import sys
import threading
import uuid
from contextlib import closing
from datetime import datetime, time, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import psycopg
import pytest
from PIL import Image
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


@pytest.fixture
def loopback_tls_context(tmp_path, monkeypatch):
    certificate = tmp_path / "loopback-cert.pem"
    private_key = tmp_path / "loopback-key.pem"
    subprocess.run(
        [
            "openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
            "-days", "1", "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1",
            "-keyout", str(private_key), "-out", str(certificate),
        ],
        check=True,
        capture_output=True,
    )
    monkeypatch.setenv("REQUESTS_CA_BUNDLE", str(certificate))
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(certificate, private_key)
    return context


def _start_stub_server(state: dict, *, tls_context: ssl.SSLContext | None = None):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):  # noqa: A002
            return

        def do_GET(self):
            request = urlsplit(self.path)
            if "get_requests" in state:
                state["get_requests"].append(self.path)
            if request.path == "/wp-json/wp/v2/posts" and "wordpress" in state:
                params = parse_qs(request.query)
                state["wordpress_requests"].append(params)
                page = int(params["page"][0])
                rows = [
                    {**post, "link": state["base_url"] + post["link"]}
                    for post in state["wordpress"][page - 1]
                ]
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("X-WP-TotalPages", str(len(state["wordpress"])))
                self.end_headers()
                self.wfile.write(json.dumps(rows).encode("utf-8"))
                return
            if request.path == "/wp-json/wp/v2/pages/5829" and "geology_listing" in state:
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps({"content": {"rendered": state["geology_listing"]}}).encode())
                return
            if self.path == "/robots.txt":
                self.send_response(200)
                self.send_header("Content-Type", "text/plain")
                self.end_headers()
                self.wfile.write(state.get("robots", b"User-agent: *\nAllow: /\n"))
                return
            if self.path == "/sitemap.xml":
                base = state["base_url"]
                # The source update predates the retrieval run, even across a second boundary.
                stamp = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat(timespec="seconds")
                entries = "".join(
                    f"<url><loc>{base}{path}</loc><lastmod>{stamp}</lastmod></url>"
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
            if state.get("transient_failures", {}).get(self.path, 0) > 0:
                state["transient_failures"][self.path] -= 1
                self.send_response(503)
                self.end_headers()
                return
            if self.path in state["fail_paths"]:
                self.send_response(500)
                self.send_header("Content-Type", "text/plain")
                self.end_headers()
                self.wfile.write(b"upstream error")
                return
            image = state.get("images", {}).get(self.path)
            if image is not None:
                self.send_response(200)
                self.send_header("Content-Type", "image/png")
                self.end_headers()
                self.wfile.write(image)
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
            if self.path in state.get("form_pages", {}):
                state["forms"].append(parse_qs(raw))
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.end_headers()
                self.wfile.write(state["form_pages"][self.path])
                return
            body = json.loads(raw) if raw else {}
            state["llm_requests"].append(body)
            statuses = state.get("llm_error_statuses")
            if statuses:
                self.send_response(statuses.pop(0))
                self.end_headers()
                return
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
            if self.path == "/api/chat":
                model_text = response["candidates"][0]["content"]["parts"][0]["text"]
                response = {"message": {"content": model_text}}
            data = json.dumps(response, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(data)

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    if tls_context is not None:
        server.socket = tls_context.wrap_socket(server.socket, server_side=True)
    port = server.server_address[1]
    scheme = "https" if tls_context is not None else "http"
    state["base_url"] = f"{scheme}://127.0.0.1:{port}"
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, thread


def _run_pipeline(
    args: list[str], base_url: str, *, respect_robots: bool = False,
) -> subprocess.CompletedProcess[str]:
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
        "PIPELINE_RESPECT_ROBOTS_TXT": str(respect_robots).lower(),
    }
    command = [sys.executable, "-m", *args]
    if os.environ.get("FOMOUS_PIPELINE_SYSTEM_COVERAGE") == "1":
        command = [sys.executable, "-m", "coverage", "run", "-m", *args]
    return subprocess.run(
        command,
        cwd=str(PIPELINE_DIR),
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
    )


def _pg_conn():
    return psycopg.connect(DATABASE_URL, row_factory=dict_row, autocommit=True)


def test_due_checkpoint_claims_and_processes_one_run_across_two_polls(tmp_path, monkeypatch):
    monkeypatch.syspath_prepend(str(PIPELINE_DIR))
    import run_feed
    from extraction import config as extraction_config
    from retrieval import config as retrieval_config

    path = f"/scheduled-{uuid.uuid4().hex[:8]}"
    title = "Scheduled Research Seminar"
    poster = BytesIO()
    Image.new("RGB", (250, 300), "navy").save(poster, format="PNG")
    state = {
        "sitemap_paths": [path],
        "fail_paths": set(),
        "pages": {
            path: _fbb_post_html(title, 'Join the campus seminar on survey methods. <img src="/poster.png">'),
        },
        "images": {"/poster.png": poster.getvalue()},
        "llm_requests": [],
        "event_title": title,
    }
    server, _ = _start_stub_server(state)
    base_url = state["base_url"]
    monkeypatch.setattr(retrieval_config, "SITES", {
        "fbb": {**retrieval_config.SITES["fbb"], "base_url": base_url,
                "sitemap_url": base_url + "/sitemap.xml", "delay_seconds": 0},
    })
    monkeypatch.setattr(retrieval_config, "RAW_DIR", tmp_path / "raw")
    monkeypatch.setattr(retrieval_config, "REQUEST_DELAY_SECONDS", 0)
    monkeypatch.setattr(extraction_config, "LLM_PROVIDER", "gemini")
    monkeypatch.setattr(extraction_config, "GEMINI_BASE_URL", base_url)
    monkeypatch.setattr(extraction_config, "GEMINI_DELAY_SECONDS", 0)
    monkeypatch.setattr(extraction_config, "IMAGE_DIR", tmp_path / "images")
    monkeypatch.setenv("GEMINI_API_KEY", "test-checkpoint-key")
    checkpoint_id = uuid.uuid4()
    scheduled_utc = datetime(2026, 12, 28, 7, 41, tzinfo=timezone.utc)
    try:
        with closing(_pg_conn()) as conn, conn.cursor() as cur:
            cur.execute("INSERT INTO feed_fetch_checkpoints (id, fetch_time) VALUES (%s, %s)", (checkpoint_id, time(14, 41)))
            assert run_feed.run_due_checkpoints(conn, limit=5, now=scheduled_utc) == 0
            assert run_feed.run_due_checkpoints(conn, limit=5, now=scheduled_utc) == 0
            cur.execute(
                """
                SELECT status, items_fetched, events_extracted
                FROM feed_fetch_runs WHERE scheduled_at = %s AND source_site = 'fbb'
                """,
                (scheduled_utc,),
            )
            assert cur.fetchall() == [{"status": "succeeded", "items_fetched": 1, "events_extracted": 1}]
            cur.execute("SELECT title FROM feed_extracted_events WHERE post_url = %s", (base_url + path,))
            assert cur.fetchall() == [{"title": title}]
            cur.execute("DELETE FROM feed_fetch_checkpoints WHERE id = %s", (checkpoint_id,))
        assert len(state["llm_requests"]) == 1
        parts = state["llm_requests"][0]["contents"][0]["parts"]
        inline_image = next(part["inline_data"] for part in parts if "inline_data" in part)
        assert inline_image["mime_type"] == "image/jpeg"
        with Image.open(BytesIO(b64decode(inline_image["data"]))) as sent_poster:
            assert sent_poster.size == (250, 300)
    finally:
        server.shutdown()
        server.server_close()


def test_retries_extraction_after_quota_exhaustion_without_fetching_post_again():
    key = uuid.uuid4().hex[:8]
    path = f"/quota-recovery-{key}"
    title = f"Campus Research Seminar {key}"
    statuses = [429] * 4
    state = {
        "sitemap_paths": [path],
        "fail_paths": set(),
        "pages": {path: _fbb_post_html(title, "Join the research seminar on experimental design and statistics.")},
        "llm_requests": [],
        "llm_error_statuses": statuses,
        "event_title": title,
    }
    server, _ = _start_stub_server(state)
    failed_run = uuid.uuid4()
    recovered_run = uuid.uuid4()
    try:
        with closing(_pg_conn()) as conn, conn.cursor() as cur:
            for run_id, mode in ((failed_run, "full"), (recovered_run, "extract")):
                cur.execute(
                    "INSERT INTO feed_fetch_runs (id, source_site, run_type, status) VALUES (%s, 'fbb', %s, 'queued')",
                    (run_id, mode),
                )
        base_url = state["base_url"]
        failed = _run_pipeline(["run_feed", "--site", "fbb", "--mode", "full", "--run-id", str(failed_run)], base_url)
        assert failed.returncode == 1, failed.stderr
        assert not statuses
        assert len(state["llm_requests"]) == 4
        with closing(_pg_conn()) as conn, conn.cursor() as cur:
            cur.execute("SELECT status, items_fetched, error_message FROM feed_fetch_runs WHERE id = %s", (failed_run,))
            row = cur.fetchone()
            assert row["status"] == "failed" and row["items_fetched"] == 1
            assert "quota exhausted" in row["error_message"]
            cur.execute("SELECT 1 FROM feed_extracted_events WHERE post_url = %s", (base_url + path,))
            assert cur.fetchone() is None

        recovered = _run_pipeline(["run_feed", "--site", "fbb", "--mode", "extract", "--run-id", str(recovered_run)], base_url)
        assert recovered.returncode == 0, recovered.stderr
        with closing(_pg_conn()) as conn, conn.cursor() as cur:
            cur.execute("SELECT status, items_fetched FROM feed_fetch_runs WHERE id = %s", (recovered_run,))
            assert cur.fetchone() == {"status": "succeeded", "items_fetched": 0}
            cur.execute("SELECT title, review_status FROM feed_extracted_events WHERE post_url = %s", (base_url + path,))
            assert cur.fetchall() == [{"title": title, "review_status": "pending"}]
    finally:
        server.shutdown()
        server.server_close()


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


def test_staging_dashboard_displays_a_retrieved_and_extracted_post(tmp_path, monkeypatch):
    from streamlit.testing.v1 import AppTest

    monkeypatch.syspath_prepend(str(PIPELINE_DIR))
    from retrieval import config

    staging = tmp_path / "staging.sqlite3"
    post_path = "/staging-workshop"
    title = "Staging robotics workshop"
    state = {
        "sitemap_paths": [post_path],
        "fail_paths": set(),
        "pages": {post_path: _fbb_post_html(title, "Join our campus robotics workshop and bring a laptop.")},
        "llm_requests": [],
        "event_title": title,
    }
    server, _ = _start_stub_server(state)
    try:
        retrieve = _run_pipeline(["retrieval.cli", "run", "--site", "fbb", "--db-url", str(staging)], state["base_url"])
        assert retrieve.returncode == 0, retrieve.stderr
        extract = _run_pipeline(["run_feed", "--site", "fbb", "--mode", "extract", "--db-url", str(staging)], state["base_url"])
        assert extract.returncode == 0, extract.stderr
        assert state["llm_requests"]
        monkeypatch.setattr(config, "DB_PATH", staging)

        view = AppTest.from_file(str(PIPELINE_DIR / "app.py")).run(timeout=20)
        assert not view.exception
        assert view.title[0].value == "Staging database"
        assert view.selectbox[0].options == ["All sites", "fbb"]
        view.selectbox[0].select("fbb").run()
        assert not view.exception
        assert view.selectbox[1].options == [f"Event · {title}"]
        assert any("bring a laptop" in item.value for item in view.text)
        assert any(item.value == "Event" for item in view.text)
        assert next(metric.value for metric in view.metric if metric.label == "Parsed posts") == "1"
    finally:
        server.shutdown()
        server.server_close()


def test_wordpress_source_merges_duplicate_posts_with_their_newest_content(tmp_path, monkeypatch):
    monkeypatch.syspath_prepend(str(PIPELINE_DIR))
    from retrieval import cli, config

    monkeypatch.setattr(config, "RAW_DIR", tmp_path / "raw")

    key = uuid.uuid4().hex[:8]
    post_path = f"/internship-{key}"
    stamp = datetime.now(timezone.utc).isoformat(timespec="seconds")
    post = {
        "id": 31, "date": stamp, "modified": stamp, "link": post_path, "categories": [59],
        "title": {"rendered": "Research &amp; Development"},
        "content": {"rendered": '<p>Campus internship</p><img src="/poster.jpg"><a href="/apply">Apply</a>'},
    }
    state = {
        "wordpress": [[post], [{**post, "categories": [60]}]],
        "wordpress_requests": [],
    }
    server, _ = _start_stub_server(state)
    try:
        monkeypatch.setitem(config.SITES, "fetel", {**config.SITES["fetel"], "base_url": state["base_url"], "delay_seconds": 0})
        monkeypatch.setattr(sys, "argv", ["retrieval", "run", "--site", "fetel", "--db-url", DATABASE_URL or "", "--limit", "5"])
        assert cli.main() == 0
        assert [params["page"] for params in state["wordpress_requests"]] == [["1"], ["2"]]
        assert all(params["categories"] == ["59,60"] for params in state["wordpress_requests"])
        url = state["base_url"] + post_path
        with closing(_pg_conn()) as conn, conn.cursor() as cur:
            cur.execute("SELECT title, tags, image_urls, outbound_links FROM feed_posts WHERE url = %s", (url,))
            rows = cur.fetchall()
        assert rows == [{
            "title": "Research & Development", "tags": ["Tuyển dụng, thực tập", "Học bổng"],
            "image_urls": [state["base_url"] + "/poster.jpg"], "outbound_links": [state["base_url"] + "/apply"],
        }]
    finally:
        server.shutdown()
        server.server_close()


def test_retrieval_respects_robots_and_recovers_from_a_transient_source_error():
    key = uuid.uuid4().hex[:8]
    allowed = f"/seminar-{key}"
    blocked = f"/private-draft-{key}"
    title = f"SX12 Robot Policy Seminar {key}"
    state = {
        "sitemap_paths": [allowed, blocked],
        "robots": f"User-agent: *\nAllow: /\nUser-agent: Fomous-retrieval\nDisallow: {blocked}$\n".encode(),
        "get_requests": [],
        "fail_paths": set(),
        "transient_failures": {allowed: 1},
        "pages": {
            allowed: _fbb_post_html(title, "Discuss responsible crawling in the campus seminar."),
            blocked: _fbb_post_html("Draft announcement", "The draft must not be downloaded."),
        },
    }
    server, _ = _start_stub_server(state)
    try:
        output = _run_pipeline(
            ["run_feed", "--site", "fbb", "--mode", "retrieve"],
            state["base_url"], respect_robots=True,
        )
        assert output.returncode == 0, output.stderr
        assert state["get_requests"].count("/robots.txt") == 1
        assert state["get_requests"].count(allowed) == 2
        assert blocked not in state["get_requests"]
        with closing(_pg_conn()) as conn, conn.cursor() as cur:
            cur.execute(
                "SELECT url, status, title FROM feed_posts WHERE url IN (%s, %s)",
                (state["base_url"] + allowed, state["base_url"] + blocked),
            )
            assert cur.fetchall() == [{"url": state["base_url"] + allowed, "status": "ok", "title": title}]
    finally:
        server.shutdown()
        server.server_close()


@pytest.mark.parametrize("site", ["math", "phys"])
def test_faculty_retrieval_preserves_links_and_recent_published_dates_over_https(
    site, tmp_path, monkeypatch, loopback_tls_context,
):
    monkeypatch.syspath_prepend(str(PIPELINE_DIR))
    from retrieval import cli, config

    monkeypatch.setattr(config, "REQUEST_DELAY_SECONDS", 0)
    monkeypatch.setattr(config, "RAW_DIR", tmp_path / "raw")
    yesterday = (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%d/%m/%Y")
    post_body = '<p>Bring a laptop for the demonstrations.</p><img src="/poster.png"><a href="/register">Register</a>'
    state = {"get_requests": [], "pages": {}, "sitemap_paths": [], "fail_paths": set()}
    sitemap = None
    if site == "math":
        section = "/tin-tuc/tin-nghien-cuu"
        first = section + "/101-seminar"
        second = section + "/102-seminar"
        empty = b'<table class="category"><tbody></tbody></table>'
        for path in ("/tin-tuc/tin-hoc-bong-viec-lam", "/tin-tuc/thong-tin-hoat-dong-khoa"):
            state["pages"][path] = empty

        def listing(post):
            return (
                f'<table class="category"><tbody><tr><td class="list-title"><a href="{post}">Seminar</a></td>'
                f'<td class="list-date">{yesterday}</td></tr></tbody></table>'
            )

        state["pages"][section] = (listing(first) + '<a rel="next" href="?start=15">Next</a>').encode()
        state["pages"][section + "?start=15"] = listing(second).encode()
        for index, url in enumerate((first, second), start=1):
            state["pages"][url] = (
                f'<div class="item-page"><h1 itemprop="headline">Math Seminar {index}</h1>'
                f'<div itemprop="articleBody">{post_body}</div></div>'
            ).encode()
        expected = {first: "Math Seminar 1", second: "Math Seminar 2"}
    else:
        first = "/vi/tin-tuc/physics-seminar"
        sitemap = "/sitemap.xml"
        state["sitemap_paths"] = ["/tin-tuc/physics-seminar"]
        state["pages"][first] = (
            f'<header><h1>Physics Seminar</h1><time>{yesterday}</time></header>'
            f'<article data-post-body="true">{post_body}</article>'
        ).encode()
        expected = {first: "Physics Seminar"}

    server, _ = _start_stub_server(state, tls_context=loopback_tls_context)
    base_url = state["base_url"]
    try:
        monkeypatch.setitem(config.SITES, site, {
            **config.SITES[site], "base_url": base_url, "delay_seconds": 0,
            "sitemap_url": base_url + sitemap if sitemap else None,
        })
        monkeypatch.setattr(sys, "argv", ["retrieval", "run", "--site", site, "--db-url", DATABASE_URL or ""])
        assert cli.main() == 0
        if site == "math":
            assert section + "?start=15" in state["get_requests"]
        with closing(_pg_conn()) as conn, conn.cursor() as cur:
            cur.execute(
                "SELECT url, title, image_urls, outbound_links, published_at FROM feed_posts WHERE url = ANY(%s)",
                ([base_url + url for url in expected],),
            )
            rows = cur.fetchall()
        assert {row["url"]: row["title"] for row in rows} == {base_url + url: title for url, title in expected.items()}
        assert all(row["image_urls"] == [base_url + "/poster.png"] for row in rows)
        assert all(row["outbound_links"] == [base_url + "/register"] for row in rows)
        assert all(row["published_at"] is not None for row in rows)
    finally:
        server.shutdown()
        server.server_close()


def test_mst_retrieval_keeps_form_state_and_fetches_the_second_listing_page(
    tmp_path, monkeypatch, loopback_tls_context,
):
    monkeypatch.syspath_prepend(str(PIPELINE_DIR))
    from retrieval import cli, config

    fixtures = PIPELINE_DIR / "tests" / "fixtures"
    jobs = "/hoc-bong-viec-lam/co-hoi-viec-lam"
    scholarships = "/hoc-bong-viec-lam/hoc-bong"
    date = (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%d/%m/%Y")
    first = (fixtures / "mst-list.html").read_text(encoding="utf-8").replace("10/12/2026", date)
    second = first.replace("/job1.html", "/job2.html").replace('<strong>1</strong>', '<strong>2</strong>')
    post = (fixtures / "mst-post.html").read_text(encoding="utf-8").replace("10/12/2026", date)
    state = {
        "sitemap_paths": [], "fail_paths": set(), "forms": [],
        "form_pages": {jobs: second.encode()},
        "pages": {
            jobs: first.encode(), scholarships: b'<div class="pull_left"><div class="news-list"></div></div>',
            "/job1.html": post.encode(), "/job2.html": post.replace("Thực tập", "Việc làm").encode(),
        },
    }
    server, _ = _start_stub_server(state, tls_context=loopback_tls_context)
    base_url = state["base_url"]
    try:
        monkeypatch.setattr(config, "RAW_DIR", tmp_path / "raw")
        monkeypatch.setattr(config, "REQUEST_DELAY_SECONDS", 0)
        monkeypatch.setitem(config.SITES, "mst", {**config.SITES["mst"], "base_url": base_url, "delay_seconds": 0})
        monkeypatch.setattr(sys, "argv", ["retrieval", "run", "--site", "mst", "--db-url", DATABASE_URL or ""])
        assert cli.main() == 0
        assert state["forms"] == [{
            "__VIEWSTATE": ["state1"], "__EVENTTARGET": ["ctl00$MainContent$PQTPager1"], "__EVENTARGUMENT": ["1"],
        }]
        with closing(_pg_conn()) as conn, conn.cursor() as cur:
            cur.execute("SELECT url, title, tags FROM feed_posts WHERE url IN (%s, %s)", (base_url + "/job1.html", base_url + "/job2.html"))
            rows = cur.fetchall()
        assert {row["url"]: row["title"] for row in rows} == {base_url + "/job1.html": "Thực tập", base_url + "/job2.html": "Việc làm"}
        assert all(row["tags"] == ["Cơ hội việc làm"] for row in rows)
    finally:
        server.shutdown()
        server.server_close()


def test_geology_retrieval_loads_only_ids_confirmed_by_the_faculty_listing(tmp_path, monkeypatch):
    monkeypatch.syspath_prepend(str(PIPELINE_DIR))
    from retrieval import cli, config

    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    listing = (PIPELINE_DIR / "tests" / "fixtures" / "geology-list.html").read_text(encoding="utf-8")
    valid = {
        "id": 901, "date": now, "modified": now, "link": "/archives/901", "categories": [],
        "title": {"rendered": "Geology Scholarship"}, "content": {"rendered": "<p>Apply on campus.</p>"},
    }
    state = {
        "geology_listing": listing, "wordpress": [[valid, {**valid, "id": 902, "link": "/archives/903"}]],
        "wordpress_requests": [],
    }
    server, _ = _start_stub_server(state)
    base_url = state["base_url"]
    try:
        monkeypatch.setattr(config, "RAW_DIR", tmp_path / "raw")
        monkeypatch.setattr(config, "REQUEST_DELAY_SECONDS", 0)
        monkeypatch.setitem(config.SITES, "geology", {**config.SITES["geology"], "base_url": base_url, "delay_seconds": 0})
        monkeypatch.setattr(sys, "argv", ["retrieval", "run", "--site", "geology", "--db-url", DATABASE_URL or ""])
        assert cli.main() == 0
        assert [query["include"] for query in state["wordpress_requests"]] == [["901"]]
        with closing(_pg_conn()) as conn, conn.cursor() as cur:
            cur.execute("SELECT url, title, tags FROM feed_posts WHERE url IN (%s, %s)", (base_url + "/archives/901", base_url + "/archives/903"))
            assert cur.fetchall() == [{"url": base_url + "/archives/901", "title": "Geology Scholarship", "tags": ["Tin tức"]}]
    finally:
        server.shutdown()
        server.server_close()


def test_local_extraction_recovers_from_a_provider_retry_and_saves_the_event(tmp_path, monkeypatch):
    monkeypatch.syspath_prepend(str(PIPELINE_DIR))
    import run_feed
    from extraction import config as extraction_config
    from retrieval import config as retrieval_config, db

    path = "/local-llm-workshop"
    title = "Local model workshop"
    state = {
        "sitemap_paths": [path], "fail_paths": set(), "llm_requests": [], "llm_error_statuses": [503],
        "pages": {path: _fbb_post_html(title, "Workshop on classroom activity planning and student projects.")},
        "event_title": title,
    }
    server, _ = _start_stub_server(state)
    base_url = state["base_url"]
    try:
        monkeypatch.setattr(retrieval_config, "RAW_DIR", tmp_path / "raw")
        monkeypatch.setattr(retrieval_config, "REQUEST_DELAY_SECONDS", 0)
        monkeypatch.setitem(retrieval_config.SITES, "fbb", {
            **retrieval_config.SITES["fbb"], "base_url": base_url, "sitemap_url": base_url + "/sitemap.xml",
        })
        monkeypatch.setattr(extraction_config, "LLM_PROVIDER", "local")
        monkeypatch.setattr(extraction_config, "LOCAL_DEVICE", "cpu")
        monkeypatch.setattr(extraction_config, "LOCAL_BASE_URL", base_url)
        monkeypatch.setattr(extraction_config, "RETRY_BACKOFF_SECONDS", 0)
        with closing(db.init_db(str(tmp_path / "staging.db"))) as conn:
            assert run_feed.execute_run(conn, site="fbb", mode="full", limit=1) == 0
            rows = conn.execute("SELECT post_url, title, is_event FROM structured_posts").fetchall()
        assert [tuple(row) for row in rows] == [(base_url + path, title, 1)]
        assert len(state["llm_requests"]) == 2
        assert all(payload["model"] == extraction_config.LOCAL_MODEL_CPU for payload in state["llm_requests"])
        assert state["llm_requests"][-1]["options"]["num_gpu"] == 0
    finally:
        server.shutdown()
        server.server_close()


def test_sqlite_import_records_completed_and_failed_runs(tmp_path, monkeypatch):
    monkeypatch.syspath_prepend(str(PIPELINE_DIR))
    from retrieval import db
    from retrieval.models import Post, PostRef

    stamp = datetime.now(timezone.utc).isoformat()
    site = "fbb"
    base = f"https://staging.example.test/{uuid.uuid4()}"
    staging = tmp_path / "staging.db"
    with closing(db.init_db(str(staging))) as conn:
        db.upsert_post(conn, Post(
            url=base + "/workshop", source_site=site, title="Imported Workshop",
            published_raw=stamp, published_at=stamp, body_text="Bring a laptop.",
            body_html="<p>Bring a laptop.</p>", image_urls=[], outbound_links=[],
            source_note="", tags=["workshop"], sitemap_lastmod=stamp,
            content_hash="workshop-revision", fetched_at=stamp,
        ))
        db.upsert_not_post(conn, site, PostRef(base + "/navigation", stamp), stamp)
        db.log_error(conn, base + "/unavailable", site, "HTTP 503", stamp)
        db.insert_structured_post(conn, {
            "post_url": base + "/workshop", "content_hash": "workshop-revision",
            "prompt_version": "import-test", "is_event": True, "title": "Imported Workshop",
            "description": "Bring a laptop.", "banner_url": None, "start_at": stamp,
            "end_at": None, "registration_deadline": None, "location_name": "Hall I",
            "location_address": None, "meeting_url": None, "registration_url": None,
            "tags": '["workshop"]', "created_at": stamp,
        })

    complete, failed = uuid.uuid4(), uuid.uuid4()
    with closing(_pg_conn()) as conn, conn.cursor() as cur:
        cur.executemany(
            "INSERT INTO feed_fetch_runs (id, source_site, run_type, status) VALUES (%s, %s, 'sqlite_import', 'queued')",
            [(complete, site), (failed, site)],
        )

    def import_staging(path, run_id):
        coverage = ["coverage", "run", "-m"] if os.environ.get("FOMOUS_PIPELINE_SYSTEM_COVERAGE") == "1" else []
        return subprocess.run(
            [sys.executable, "-m", *coverage, "sync_sqlite", "--sqlite", str(path), "--run-id", str(run_id)],
            cwd=PIPELINE_DIR, capture_output=True, text=True, encoding="utf-8", timeout=30,
        )

    result = import_staging(staging, complete)
    assert result.returncode == 0, result.stderr
    assert json.loads(result.stdout) == {
        "posts_synced": 2, "structured_rows": 1, "events_synced": 1, "errors_synced": 1,
    }
    result = import_staging(tmp_path / "missing.db", failed)
    assert result.returncode == 1
    assert "SQLite database not found" in result.stderr

    with closing(_pg_conn()) as conn, conn.cursor() as cur:
        cur.execute("SELECT url, status FROM feed_posts WHERE url LIKE %s ORDER BY url", (base + "/%",))
        assert cur.fetchall() == [
            {"url": base + "/navigation", "status": "not_post"},
            {"url": base + "/workshop", "status": "ok"},
        ]
        cur.execute("SELECT extracted_tags FROM feed_extracted_events WHERE post_url = %s", (base + "/workshop",))
        assert cur.fetchone() == {"extracted_tags": ["workshop"]}
        cur.execute("SELECT url, error FROM feed_fetch_errors WHERE run_id = %s", (complete,))
        assert cur.fetchone() == {"url": base + "/unavailable", "error": "HTTP 503"}
        cur.execute("SELECT status, items_fetched, events_extracted FROM feed_fetch_runs WHERE id = %s", (complete,))
        assert cur.fetchone() == {"status": "succeeded", "items_fetched": 2, "events_extracted": 1}
        cur.execute("SELECT status, error_message FROM feed_fetch_runs WHERE id = %s", (failed,))
        row = cur.fetchone()
        assert row["status"] == "failed"
        assert "SQLite database not found" in row["error_message"]


def test_standalone_extraction_previews_a_sqlite_record_without_saving_it(tmp_path, monkeypatch, capsys, caplog):
    monkeypatch.syspath_prepend(str(PIPELINE_DIR))
    from extraction import cli, config
    from retrieval import db
    from retrieval.models import Post

    title = "Preview workshop"
    state = {"event_title": title, "llm_requests": []}
    server, _ = _start_stub_server(state)
    staging = tmp_path / "preview.db"
    stamp = datetime.now(timezone.utc).isoformat()
    url = state["base_url"] + "/workshop"
    try:
        with closing(db.init_db(str(staging))) as conn:
            db.upsert_post(conn, Post(
                url=url, source_site="fbb", title=title, published_raw=stamp,
                published_at=stamp, body_text="A hands-on workshop for university students.",
                body_html="<p>Bring your laptop.</p>", image_urls=[], outbound_links=[],
                source_note="Campus news", tags=["workshop"], sitemap_lastmod=stamp,
                content_hash="preview-revision", fetched_at=stamp,
            ))
        monkeypatch.setattr(config, "LLM_PROVIDER", "gemini")
        monkeypatch.setenv("GEMINI_API_KEY", "sx12-stub-key")
        monkeypatch.setattr(config, "GEMINI_BASE_URL", state["base_url"])
        args = ["extraction.cli", "extract", "--db-url", str(staging), "--limit", "1"]
        monkeypatch.setattr(sys, "argv", [*args, "--dry-run"])
        assert cli.main() == 0
        record = json.loads(capsys.readouterr().out.splitlines()[0])
        assert record["url"] == url
        assert record["row"]["title"] == title
        with closing(db.open_read_only(staging)) as conn:
            assert db.structured_post_count(conn) == 0

        monkeypatch.setattr(sys, "argv", args)
        assert cli.main() == 0
        with closing(db.open_read_only(staging)) as conn:
            assert [row["title"] for row in db.structured_posts(conn)] == [title]
        assert len(state["llm_requests"]) == 2
        monkeypatch.setattr(sys, "argv", ["extraction.cli", "extract", "--db-url", str(tmp_path / "missing.db"), "--dry-run"])
        assert cli.main() == 1
        assert "unable to open database file" in caplog.text
    finally:
        server.shutdown()
        server.server_close()


def test_wordpress_repeated_page_is_logged_and_retrieval_recovers(tmp_path, monkeypatch):
    monkeypatch.syspath_prepend(str(PIPELINE_DIR))
    from retrieval import cli, config

    recent = (datetime.now(timezone.utc) - timedelta(minutes=10)).isoformat(timespec="seconds")
    base_post = {
        "id": 23, "date": recent, "modified": recent, "link": "/workshop",
        "categories": [3], "title": {"rendered": "Student Workshop"},
        "content": {"rendered": '<p>Bring a laptop. <a href="/signup">Register</a></p>'},
    }
    state = {"wordpress": [[base_post], [base_post]], "wordpress_requests": []}
    server, _ = _start_stub_server(state)
    origin = state["base_url"]
    try:
        monkeypatch.setattr(config, "RAW_DIR", tmp_path / "raw")
        monkeypatch.setattr(config, "REQUEST_DELAY_SECONDS", 0)
        monkeypatch.setitem(config.SITES, "hcmus_main", {
            **config.SITES["hcmus_main"], "base_url": origin, "delay_seconds": 0,
        })
        monkeypatch.setattr(sys, "argv", ["retrieval", "run", "--site", "hcmus_main", "--db-url", DATABASE_URL or ""])
        assert cli.main() == 1
        assert [query["page"] for query in state["wordpress_requests"]] == [["1"], ["2"]]
        assert all("after" in query and "modified_after" not in query for query in state["wordpress_requests"])
        with closing(_pg_conn()) as conn, conn.cursor() as cur:
            cur.execute("SELECT error FROM feed_fetch_errors WHERE url LIKE %s", (origin + "/wp-json/%",))
            assert "Repeated WordPress page 2" in cur.fetchone()["error"]
            cur.execute("SELECT url FROM feed_posts WHERE url = %s", (origin + "/workshop",))
            assert cur.fetchone() is None

        state["wordpress"] = [[base_post, {**base_post, "link": "/invalid-date", "date": None, "modified": "invalid"}]]
        assert cli.main() == 0
        with closing(_pg_conn()) as conn, conn.cursor() as cur:
            cur.execute("SELECT title, outbound_links FROM feed_posts WHERE url = %s", (origin + "/workshop",))
            assert cur.fetchone() == {"title": "Student Workshop", "outbound_links": [origin + "/signup"]}
            cur.execute("SELECT url FROM feed_posts WHERE url = %s", (origin + "/invalid-date",))
            assert cur.fetchone() is None
    finally:
        server.shutdown()
        server.server_close()


def test_offline_wordpress_retrieval_parses_saved_html_and_rejects_navigation_pages(tmp_path, monkeypatch, capsys):
    monkeypatch.syspath_prepend(str(PIPELINE_DIR))
    from retrieval import cli

    archive = tmp_path / "archive.html"
    archive.write_text(
        """<article><h1>Student &amp; Faculty Exchange</h1>
        <time datetime="2026-12-18T09:00:00"></time>
        <div class="entry-content">
          <p>Applications close next week.</p><img src="/poster.jpg">
          <a href="/apply">Apply</a><a href="#details">Details</a>
          <a href="mailto:office@example.test">Email</a>
        </div></article>""",
        encoding="utf-8",
    )
    url = "https://hcmus.edu.vn/student-exchange"
    args = ["retrieval", "parse-file", "--site", "hcmus_main", "--url", url]
    monkeypatch.setattr(sys, "argv", [*args, str(archive)])
    assert cli.main() == 0
    parsed = json.loads(capsys.readouterr().out)
    assert parsed["title"] == "Student & Faculty Exchange"
    assert parsed["published_at"] == "2026-12-18T09:00:00+07:00"
    assert parsed["outbound_links"] == ["https://hcmus.edu.vn/apply"]
    assert parsed["image_urls"] == ["https://hcmus.edu.vn/poster.jpg"]

    archive.write_text('<nav aria-label="Main"><a href="/about">About</a></nav>', encoding="utf-8")
    assert cli.main() == 0
    assert capsys.readouterr().out.strip() == "not a post"
    monkeypatch.setattr(sys, "argv", [*args, str(tmp_path / "missing.html")])
    with pytest.raises(SystemExit) as missing:
        cli.main()
    assert missing.value.code == 2
    assert "missing.html" in capsys.readouterr().err


def test_staging_dashboard_distinguishes_current_and_old_classifier_results(tmp_path, monkeypatch):
    from streamlit.testing.v1 import AppTest

    monkeypatch.syspath_prepend(str(PIPELINE_DIR))
    from retrieval import config, db
    from retrieval.models import Post, PostRef

    stamp = "2026-12-18T09:00:00+07:00"
    staging = tmp_path / "staging.db"
    source = "https://example.test/workshop"
    title = "Campus workshop"
    with closing(db.init_db(str(staging))) as conn:
        for url, revision in [(source, "current"), (source + "-copy", "copy")]:
            db.upsert_post(conn, Post(
                url=url, source_site="fbb", title=title, published_raw=stamp, published_at=stamp,
                body_text="Current student activity", body_html="<p>Student activity</p>",
                image_urls=[], outbound_links=[], source_note="", tags=[],
                sitemap_lastmod=None, content_hash=revision, fetched_at=stamp,
            ))
        for revision, classification in [("current", True), ("old", False)]:
            db.insert_structured_post(conn, {
                "post_url": source, "content_hash": revision, "prompt_version": revision,
                "is_event": classification, "title": title if classification else None,
                "description": None, "banner_url": None, "start_at": None, "end_at": None,
                "registration_deadline": None, "location_name": None, "location_address": None,
                "meeting_url": None, "registration_url": None, "tags": "[]", "created_at": stamp,
            })
        db.upsert_not_post(conn, "fbb", PostRef(source + "/archive", stamp), stamp)
        db.log_error(conn, source + "/unavailable", "fbb", "HTTP 503", stamp)

    monkeypatch.setattr(config, "DB_PATH", staging)
    view = AppTest.from_file(str(PIPELINE_DIR / "app.py")).run(timeout=20)
    assert not view.exception
    assert f"Pending · {title} · {source}-copy" in view.selectbox[1].options
    view.selectbox[1].select(source).run()
    older = next(label for label in view.selectbox[2].options if " · old · " in label)
    view.selectbox[2].select(int(older.split(" ", 1)[0][1:])).run()
    assert any("earlier version" in entry.value for entry in view.warning)
    assert any("Classified as a non-event." == entry.value for entry in view.info)
    assert {metric.label: metric.value for metric in view.metric} == {
        "Parsed posts": "2", "Skipped pages": "1", "Fetch errors": "1",
    }
    assert not view.exception

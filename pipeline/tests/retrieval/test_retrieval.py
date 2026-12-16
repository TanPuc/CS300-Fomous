from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import Mock

import pytest
import requests

from retrieval import config, db
from retrieval.adapters.fbb import FbbAdapter
from retrieval.http import Fetcher
from retrieval.models import PostRef, RawPage
from retrieval.pipeline import run, select_new


FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
URL = "https://fbb.hcmus.edu.vn/workshop.html"
NOW = datetime(2026, 12, 8, tzinfo=timezone.utc)


def test_discover_deduplicates_and_filters():
    fetcher = Fetcher("fbb")
    fetcher.get = Mock(return_value=RawPage(
        fetcher.sitemap_url, (FIXTURES / "fbb-sitemap.xml").read_text(), NOW.isoformat()
    ))
    adapter = FbbAdapter()
    assert adapter.discover(fetcher) == [PostRef(URL, "2026-12-07")]
    assert adapter.discovered_count == 4
    assert fetcher.sitemap_urls == {URL}


def test_parse_post_and_persist_json_fields():
    raw = RawPage(URL, (FIXTURES / "fbb-post.html").read_text(encoding="utf-8"), NOW.isoformat())
    post = FbbAdapter().parse(raw, PostRef(URL, "2026-12-07"))
    assert post.title == "Hội thảo sinh học"
    assert post.published_at == "2026-12-07T08:30:00+07:00"
    assert post.body_text == "Mời sinh viên tham dự.\n\nĐăng ký"
    assert post.image_urls == ["https://fbb.hcmus.edu.vn/poster.png"]
    assert post.outbound_links == ["https://example.org/register"]
    assert post.tags == ["Sinh học"]
    assert post.source_note == "FBB"
    assert FbbAdapter().parse(RawPage(URL, "<p>Listing</p>", raw.fetched_at), PostRef(URL)) is None
    connection = db.init_db(":memory:")
    try:
        db.upsert_post(connection, post)
        assert db.parsed_post(connection, URL)["image_urls"] == '["https://fbb.hcmus.edu.vn/poster.png"]'
        db.upsert_not_post(connection, "fbb", PostRef(URL), raw.fetched_at)
        assert db.parsed_post(connection, URL) is None
        assert db.skipped_posts(connection)[0]["url"] == URL
    finally:
        connection.close()


def test_select_new_respects_lookback_and_known_versions():
    refs = [
        PostRef("old", "2026-01-01"), PostRef("future", "2026-12-09"),
        PostRef("invalid", "yesterday"), PostRef("missing"),
        PostRef("new", "2026-12-06"), PostRef("same", "2026-12-05"),
        PostRef("edited", "2026-12-07T09:00:00+07:00"),
    ]
    assert select_new(refs, {"same": "2026-12-05", "edited": "2026-12-06"}, NOW) == [
        refs[-1], refs[4],
    ]


def make_response(status, content=b""):
    response = requests.Response()
    response.status_code = status
    response._content = content
    return response


def test_fetcher_enforces_sitemap_robots_and_request_settings(monkeypatch):
    robots = make_response(200, b"User-agent: *\nDisallow: /hidden\nCrawl-delay: 20")
    get = Mock(side_effect=[robots, make_response(503), make_response(200, b"hello")])
    sleep = Mock()
    monkeypatch.setattr("retrieval.http.requests.get", get)
    monkeypatch.setattr("retrieval.http.time.sleep", sleep)
    monkeypatch.setattr("retrieval.http.time.monotonic", lambda: 0)
    fetcher = Fetcher("fbb")
    hidden = "https://fbb.hcmus.edu.vn/hidden"
    with pytest.raises(ValueError, match="outside the sitemap"):
        fetcher.get(URL)
    fetcher.sitemap_urls.update([URL, hidden])
    with pytest.raises(ValueError, match="robots.txt"):
        fetcher.get(hidden)
    assert fetcher.get(URL).content == "hello"
    assert fetcher.requested_urls == [fetcher.robots_url, URL, URL]
    get.assert_called_with(URL, headers={"User-Agent": config.USER_AGENT},
                           timeout=config.REQUEST_TIMEOUT_SECONDS, allow_redirects=False)
    assert [call.args[0] for call in sleep.call_args_list] == [
        max(20, config.REQUEST_DELAY_SECONDS), config.RETRY_BACKOFF_SECONDS,
        max(20, config.REQUEST_DELAY_SECONDS),
    ]


def test_run_records_post_errors_and_continues(tmp_path, capsys):
    adapter = FbbAdapter()
    adapter.discovered_count = 2
    stamp = datetime.now(timezone.utc).isoformat()
    skipped_url = URL.replace("workshop", "listing")
    adapter.discover = Mock(return_value=[PostRef(URL, stamp), PostRef(skipped_url, stamp)])
    adapter.load = Mock(side_effect=[OSError("timeout"), RawPage(skipped_url, "<p>List</p>", stamp)])
    fetcher = Mock()
    connection = db.init_db(":memory:")
    try:
        assert run(adapter, fetcher, connection, str(tmp_path)) == 1
        assert db.fetch_errors(connection)[0]["url"] == URL
        assert db.skipped_posts(connection)[0]["url"] == skipped_url
        assert len(list((tmp_path / "fbb").glob("*.html"))) == 1
        assert "errors=1" in capsys.readouterr().out
    finally:
        connection.close()

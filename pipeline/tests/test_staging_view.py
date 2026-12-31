import importlib
import sqlite3
import sys
from contextlib import nullcontext
from unittest.mock import Mock, patch

import pytest

with patch.dict(sys.modules, {"streamlit": Mock()}):
    app = importlib.import_module("app")


@pytest.fixture
def widgets(monkeypatch):
    ui = Mock()
    ui.container.side_effect = lambda **_: nullcontext()
    ui.expander.side_effect = lambda _: nullcontext()
    ui.columns.side_effect = lambda count, **_: [nullcontext() for _ in range(count)] if count != 3 else [Mock() for _ in range(3)]
    ui.tabs.side_effect = lambda labels: [nullcontext() for _ in labels]
    monkeypatch.setattr(app, "st", ui)
    return ui


def test_missing_or_unreadable_staging_database_is_reported(tmp_path, monkeypatch, widgets):
    path = tmp_path / "staging.sqlite"
    monkeypatch.setattr(app.config, "DB_PATH", path)
    open_db = Mock(side_effect=sqlite3.OperationalError("unreadable header"))
    monkeypatch.setattr(app.db, "open_read_only", open_db)

    app.main()

    widgets.info.assert_called_once_with("No staging database found. Run retrieval first to populate it.")
    open_db.assert_not_called()

    path.touch()
    app.main()

    widgets.error.assert_called_once_with("The staging database could not be read.")
    widgets.text.assert_called_with("unreadable header")


def test_source_filter_matches_extractions_to_displayed_post(tmp_path, monkeypatch, widgets):
    path = tmp_path / "staging.sqlite"
    path.touch()
    monkeypatch.setattr(app.config, "DB_PATH", path)
    db = Mock()
    url = "https://example.test/workshop"
    post = {
        "url": url, "source_site": "fbb", "content_hash": "new", "title": "Robotics workshop",
        "fetched_at": "2026-12-21", "published_at": None, "published_raw": "December 20",
        "sitemap_lastmod": None, "source_note": "Campus site", "tags": '["Robotics", 123]',
        "body_text": "Bring a laptop", "image_urls": '["https://example.test/poster.png"]',
        "outbound_links": '["https://example.test/register"]',
    }
    event = dict.fromkeys(("description", "banner_url", "end_at", "registration_deadline", "location_address", "meeting_url", "registration_url"))
    event.update({
        "id": 1, "post_url": url, "content_hash": "new", "is_event": True,
        "title": "Structured workshop", "source_title": post["title"], "start_at": "2027-01-05",
        "location_name": "Lab A", "tags": '["Robotics"]', "prompt_version": "v2", "created_at": "2026-12-21",
    })
    old = {**event, "id": 2, "content_hash": "old", "is_event": False}
    other = {**post, "url": "https://example.test/other", "source_site": "math"}
    db.parsed_posts.return_value = [post, other]
    db.parsed_post.return_value = post
    db.skipped_posts.return_value = [other]
    db.fetch_errors.return_value = [{**post, "error": "Timed out"}]
    db.structured_posts.return_value = [old, event, {**event, "id": 3, "post_url": other["url"]}]
    monkeypatch.setattr(app, "db", db)

    def select(label, options, **kwargs):
        if label == "Source site":
            assert options == ["All sites", "fbb", "math"]
            return "fbb"
        if label == "Post":
            assert options == [url]
            assert kwargs["format_func"](url) == "Event · Robotics workshop"
            return url
        assert options[kwargs["index"]] == 1
        assert "v2" in kwargs["format_func"](1)
        return 1

    widgets.selectbox.side_effect = select
    app.main()

    db.parsed_post.assert_called_once_with(db.open_read_only.return_value, url)
    db.open_read_only.return_value.close.assert_called_once()
    widgets.link_button.assert_called_once_with("Open original post", url, key="parsed_post_link")
    widgets.text.assert_any_call("Structured workshop")
    widgets.text.assert_any_call("Bring a laptop")
    widgets.text.assert_any_call("Robotics")
    results, errors = [entry.args[0] for entry in widgets.dataframe.call_args_list]
    assert [row["Classification"] for row in results] == ["Non-event", "Event"]
    assert [row["error"] for row in errors] == ["Timed out"]


def test_older_non_event_result_and_empty_view_are_explained(widgets):
    app._show_posts(None, [], [])
    app._show_structured([], "new")
    app._show_structured([{
        "content_hash": "old", "is_event": False, "prompt_version": "v1", "created_at": "2026-12-20",
    }], "new")
    app._show_diagnostics(0, [], [])
    widgets.info.assert_any_call("No parsed posts are available yet.")
    widgets.info.assert_any_call("This post has no extraction results yet.")
    widgets.info.assert_any_call("Classified as a non-event.")
    widgets.info.assert_any_call("No fetch errors have been recorded.")
    widgets.warning.assert_called_once_with("This extraction used an earlier version of the post.")


@pytest.mark.parametrize("url", ["javascript:alert(1)", "https://[invalid"])
def test_invalid_post_link_is_plain_text(url, widgets):
    app._post_link(url, "post")
    widgets.link_button.assert_not_called()
    widgets.text.assert_called_once_with(url)


@pytest.mark.parametrize("payload", [None, "not JSON", '{"tag":"robotics"}'])
def test_non_list_json_is_ignored(payload):
    assert app._list_items(payload) == []

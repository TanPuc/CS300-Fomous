import json
from datetime import datetime, timezone
from unittest.mock import Mock

import pytest
import requests

from retrieval.adapters import ADAPTERS
from retrieval.adapters.wordpress import WordPressAdapter
from retrieval.http import Fetcher
from retrieval.pipeline import select_new


@pytest.mark.parametrize("site", ["hcmus_main", "fetel", "environment", "fis", "geology"])
def test_shared_wordpress_adapter(site):
    assert ADAPTERS[site].__bases__ == (WordPressAdapter,)


def test_date_window_and_duplicate_merging(faculty_fetcher, wp_response, sample, caplog):
    adapter = ADAPTERS["fis"]()
    item = json.loads(sample("fis-post.json"))
    rows = [
        dict(item, modified="2026-12-01T19:00:00", categories=[89]),
        dict(item, modified="2026-12-01T19:01:00", categories=[216]),
        dict(item, link=item["link"] + "/boundary", modified=None, date="2026-12-01T19:00:00"),
        dict(item, link=item["link"] + "/old", modified=None),
        dict(item, link=item["link"] + "/future", modified="2026-12-20T00:00:00"),
        dict(item, link=item["link"] + "/missing", modified=None, date=None),
    ]
    faculty_fetcher.get_response.return_value = wp_response(rows)
    refs = adapter.discover(faculty_fetcher)
    assert "modified_after=2026-12-01T19:00:00" in faculty_fetcher.get_response.call_args.args[0]
    selected = select_new(refs, {}, datetime(2026, 12, 15, 12, tzinfo=timezone.utc))
    assert [ref.url for ref in selected] == [item["link"], item["link"] + "/boundary"]
    assert selected[0].payload["categories"] == [89, 216]
    assert "missing" in caplog.text


@pytest.mark.parametrize("failure", ["repeat", "invalid", "empty", "timeout"])
def test_later_page_failure_is_reported(faculty_fetcher, wp_response, sample, failure):
    item = json.loads(sample("fis-post.json"))
    first = wp_response([item], 2)
    second = {
        "repeat": first, "invalid": wp_response({"error": "bad response"}),
        "empty": wp_response([]), "timeout": requests.Timeout(),
    }[failure]
    faculty_fetcher.get_response.side_effect = [first, second]
    with pytest.raises((ValueError, requests.Timeout)):
        ADAPTERS["fis"]().discover(faculty_fetcher)
    assert faculty_fetcher.get_response.call_count == 2


def test_rest_discovery_obeys_robots(monkeypatch):
    fetcher = Fetcher("fis")
    request = Mock(return_value=Mock(status_code=200, content=b"User-agent: *\nDisallow: /wp-json/"))
    monkeypatch.setattr(fetcher, "_request", request)
    with pytest.raises(ValueError, match="robots"):
        ADAPTERS["fis"]().discover(fetcher)
    request.assert_called_once_with(fetcher.robots_url)

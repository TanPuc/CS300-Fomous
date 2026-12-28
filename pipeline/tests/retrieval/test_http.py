from unittest.mock import Mock

import pytest
import requests

from retrieval import config
from retrieval.http import Fetcher


def test_mst_post_obeys_robots_and_retries(monkeypatch):
    fetcher = Fetcher("mst")
    url = "https://mst.hcmus.edu.vn/hoc-bong-viec-lam/hoc-bong"
    blocked = "https://mst.hcmus.edu.vn/login"
    fetcher.sitemap_urls.update([url, blocked])
    session = Mock()
    session.get.return_value = Mock(status_code=200, content=b"User-agent: *\nDisallow: /login")
    session.post.side_effect = [requests.Timeout(), Mock(status_code=200, headers={}, text="page two")]
    monkeypatch.setattr(fetcher, "_session", session)
    delay = Mock()
    monkeypatch.setattr("retrieval.http.time.sleep", delay)
    monkeypatch.setattr("retrieval.http.time.monotonic", lambda: 0)
    data = {"__EVENTARGUMENT": "1"}
    with pytest.raises(ValueError, match="robots.txt"):
        fetcher.get(blocked, form=data)
    session.post.assert_not_called()
    assert fetcher.get(url, form=data).content == "page two"
    assert session.post.call_count == 2
    session.post.assert_called_with(url, data=data, headers={"User-Agent": config.USER_AGENT},
                                    timeout=config.REQUEST_TIMEOUT_SECONDS, allow_redirects=False)
    assert [call.args[0] for call in delay.call_args_list] == [
        config.REQUEST_DELAY_SECONDS, config.RETRY_BACKOFF_SECONDS, config.REQUEST_DELAY_SECONDS,
    ]

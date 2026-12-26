from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import Mock

import pytest

from retrieval import pipeline
from retrieval.adapters import faculty, wordpress
from retrieval.models import RawPage


class FrozenDateTime(datetime):
    @classmethod
    def now(cls, tz=None):
        return cls(2026, 12, 15, 12, tzinfo=timezone.utc).astimezone(tz)


@pytest.fixture
def faculty_fetcher(monkeypatch):
    for module in (faculty, wordpress, pipeline):
        monkeypatch.setattr(module, "datetime", FrozenDateTime)
    return Mock(sitemap_urls=set(), requested_urls=[], can_fetch=Mock(return_value=True))


@pytest.fixture
def sample():
    def read(name):
        return (Path(__file__).resolve().parents[1] / "fixtures" / name).read_text(encoding="utf-8")
    return read


@pytest.fixture
def raw():
    def make(url, content):
        return RawPage(url, content, FrozenDateTime.now(timezone.utc).isoformat())
    return make


@pytest.fixture
def wp_response():
    def response(data, pages=1):
        return Mock(headers={"X-WP-TotalPages": str(pages)}, json=Mock(return_value=data))
    return response

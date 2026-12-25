import json
from unittest.mock import Mock

from retrieval.adapters.fetel import FetelAdapter
from retrieval.models import PostRef


def response(items, pages=1):
    return Mock(headers={"X-WP-TotalPages": str(pages)}, json=Mock(return_value=items))


def test_fetel_paging_dates_categories_and_replay(faculty_fetcher, sample):
    item = json.loads(sample("fetel-post.json"))
    second = dict(item, link=item["link"] + "second/", modified=None, date="2026-12-11T12:00:00")
    faculty_fetcher.get_response.side_effect = [
        response([dict(item, categories=[59]), dict(item, categories=[1])], 2),
        response([dict(item, categories=[60]), second, dict(item, date=None, modified=None)], 2),
    ]
    adapter = FetelAdapter()
    first, other = adapter.discover(faculty_fetcher)
    assert first.lastmod == "2026-12-10T11:00:00+07:00"
    assert other.lastmod == "2026-12-11T12:00:00+07:00"
    endpoint = faculty_fetcher.get_response.call_args.args[0]
    assert "categories=59,60" in endpoint and "modified_after=" in endpoint and "page=2" in endpoint
    raw = adapter.load(faculty_fetcher, first)
    faculty_fetcher.get.assert_not_called()
    post = adapter.parse(raw, first)
    assert post.source_site == "fetel"
    assert post.title == "Research & Development"
    assert post.published_at.startswith("2026-10-01")
    assert post.tags == ["Tuyển dụng, thực tập", "Học bổng"]
    assert post.image_urls == ["https://fetel.hcmus.edu.vn/poster.jpg"]
    assert adapter.parse(raw, PostRef(first.url, first.lastmod)) == post


def test_quiet_section(faculty_fetcher):
    faculty_fetcher.get_response.return_value = response([])
    assert FetelAdapter().discover(faculty_fetcher) == []

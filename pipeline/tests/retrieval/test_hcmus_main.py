from unittest.mock import Mock

from retrieval.adapters.hcmus_main import HcmusMainAdapter
from retrieval.models import PostRef


def test_hcmus_main_discover_and_parse():
    wp_items = [
        {
            "id": 101,
            "date": "2026-12-10T09:00:00",
            "modified": "2026-12-11T10:00:00",
            "link": "https://hcmus.edu.vn/hoi-thao-khoa-hoc-2026/",
            "title": {"rendered": "Hội thảo Khoa học <b>2026</b>"},
            "content": {
                "rendered": (
                    "<p>Thời gian: 08:30 ngày 20/12/2026.</p>"
                    '<p><img src="/wp-content/uploads/poster.png" /></p>'
                    '<p><a href="https://forms.gle/register">Đăng ký</a></p>'
                )
            },
            "categories": [3],
        }
    ]
    resp = Mock(
        status_code=200,
        headers={"X-WP-TotalPages": "1"},
        json=Mock(return_value=wp_items),
    )
    fetcher = Mock()
    fetcher.sitemap_urls = set()
    fetcher._request = Mock(return_value=resp)

    adapter = HcmusMainAdapter()
    refs = adapter.discover(fetcher)
    assert len(refs) == 1
    assert refs[0].url == "https://hcmus.edu.vn/hoi-thao-khoa-hoc-2026/"
    assert refs[0].lastmod == "2026-12-11T10:00:00+07:00"

    raw = adapter.load(fetcher, refs[0])
    post = adapter.parse(raw, refs[0])
    assert post is not None
    assert post.title == "Hội thảo Khoa học 2026"
    assert post.published_at == "2026-12-10T09:00:00+07:00"
    assert post.image_urls == ["https://hcmus.edu.vn/wp-content/uploads/poster.png"]
    assert post.outbound_links == ["https://forms.gle/register"]
    assert not adapter.is_candidate("https://other.example/post")

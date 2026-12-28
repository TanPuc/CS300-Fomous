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
    fetcher.get_response = Mock(return_value=resp)

    adapter = HcmusMainAdapter()
    refs = adapter.discover(fetcher)
    url = fetcher.get_response.call_args.args[0]
    assert "categories=3" in url and "&after=" in url and "modified_after" not in url
    assert len(refs) == 1
    assert refs[0].url == "https://hcmus.edu.vn/hoi-thao-khoa-hoc-2026/"
    assert refs[0].lastmod == "2026-12-11T10:00:00+07:00"

    raw = adapter.load(fetcher, refs[0])
    post = adapter.parse(raw, refs[0])
    assert post is not None
    assert post.tags == ["Thông tin sinh viên"]
    assert post.source_note == "HCMUS (hcmus.edu.vn)"
    assert adapter.parse(raw, PostRef(refs[0].url, refs[0].lastmod)) == post
    assert post.title == "Hội thảo Khoa học 2026"
    assert post.published_at == "2026-12-10T09:00:00+07:00"
    assert post.image_urls == ["https://hcmus.edu.vn/wp-content/uploads/poster.png"]
    assert post.outbound_links == ["https://forms.gle/register"]
    assert not adapter.is_candidate("https://other.example/post")


def test_hcmus_main_html_fallback(raw):
    url = "https://hcmus.edu.vn/student-news/"
    html = """<article><h1>Student news</h1><time datetime="2026-12-05T09:00:00"></time>
        <div class="entry-content"><img src="/poster.jpg"></div></article>"""
    post = HcmusMainAdapter().parse(raw(url, html), PostRef(url))
    assert post.published_at == "2026-12-05T09:00:00+07:00"
    assert post.image_urls == ["https://hcmus.edu.vn/poster.jpg"]
    assert post.tags == ["Thông tin sinh viên"]

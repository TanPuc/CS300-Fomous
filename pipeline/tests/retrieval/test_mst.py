import pytest

from retrieval.adapters.mst import MstAdapter
from retrieval.models import PostRef


def test_pagination_rotates_state_and_stops_at_cutoff(faculty_fetcher, sample, raw):
    adapter = MstAdapter()
    first, second = adapter.sections
    html = sample("mst-list.html")
    page2 = (html.replace("job1", "job2").replace("state1", "state2")
             .replace(">1</strong>", ">2</strong>").replace(">2</a>", ">3</a>")
             .replace("','1'", "','2'"))
    page3 = page2.replace("job2", "job3").replace("10/12", "01/11")
    faculty_fetcher.get.side_effect = [
        raw(adapter.base + first, page) for page in (html, page2, page3)
    ] + [raw(adapter.base + second, html.split("<ul")[0])]
    refs = adapter.discover(faculty_fetcher)
    assert len(refs) == 3
    assert refs[0].payload["tags"] == list(adapter.sections.values())
    assert refs[1].url == adapter.base + "/job2.html"
    assert refs[0].lastmod == "2026-12-10T00:00:00+07:00"
    calls = faculty_fetcher.get.call_args_list
    assert calls[1].kwargs["form"]["__EVENTARGUMENT"] == "1"
    assert calls[2].kwargs["form"] == {
        "__VIEWSTATE": "state2", "__EVENTTARGET": "ctl00$MainContent$PQTPager1",
        "__EVENTARGUMENT": "2",
    }
    assert calls[3].args == (adapter.base + second,)


@pytest.mark.parametrize("change, message", [
    ("", "Repeated results"), ("https://other.example", "Invalid MST pagination"),
])
def test_stalled_or_unsafe_form(faculty_fetcher, sample, raw, change, message):
    html = sample("mst-list.html").replace('action="/', f'action="{change}/')
    faculty_fetcher.get.return_value = raw("listing", html)
    with pytest.raises(ValueError, match=message):
        MstAdapter().discover(faculty_fetcher)
    assert faculty_fetcher.get.call_count == (1 if change else 2)


def test_mst_article_excludes_sidebar(sample, raw):
    url = "https://mst.hcmus.edu.vn/job.html"
    post = MstAdapter().parse(raw(url, sample("mst-post.html")), PostRef(url))
    assert post.title == "Thực tập"
    assert post.published_at == "2026-12-10T00:00:00+07:00"
    assert post.outbound_links == ["https://mst.hcmus.edu.vn/apply"]
    assert "Related" not in post.body_text

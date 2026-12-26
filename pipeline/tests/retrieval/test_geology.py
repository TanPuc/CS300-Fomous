import json
from urllib.parse import parse_qs, urlsplit

import pytest

from retrieval.adapters.geology import GeologyAdapter


def test_only_matching_listing_ids(faculty_fetcher, sample, wp_response):
    item = json.loads(sample("geology-post.json"))
    faculty_fetcher.get_response.side_effect = [
        wp_response({"content": {"rendered": sample("geology-list.html")}}),
        wp_response([item, dict(item, id=902), dict(item, link=item["link"] + "9")]),
    ]
    adapter = GeologyAdapter()
    ref, = adapter.discover(faculty_fetcher)
    listing, posts = faculty_fetcher.get_response.call_args_list
    assert "/pages/5829?" in listing.args[0]
    query = parse_qs(urlsplit(posts.args[0]).query)
    assert query["include"] == ["901"] and "categories" not in query
    assert ref.url == item["link"]
    post = adapter.parse(adapter.load(faculty_fetcher, ref), ref)
    assert post.title == "Học bổng"
    assert post.tags == ["Tin tức"]


def test_listing_batches(faculty_fetcher, wp_response):
    html = "".join(
        f'<h6 class="entry-title"><a class="tpg-post-link" data-id="{i}" href="/archives/{i}">Title</a></h6>'
        for i in range(1, 52)
    )
    faculty_fetcher.get_response.side_effect = [
        wp_response({"content": {"rendered": html}}), wp_response([]), wp_response([]),
    ]
    assert GeologyAdapter().discover(faculty_fetcher) == []
    _, first, second = faculty_fetcher.get_response.call_args_list
    assert len(parse_qs(urlsplit(first.args[0]).query)["include"][0].split(",")) == 50
    assert parse_qs(urlsplit(second.args[0]).query)["include"] == ["51"]


@pytest.mark.parametrize("html", ["<div>Changed layout</div>", '<a class="page-numbers next">Next</a>'])
def test_unrecognized_listing_is_reported(faculty_fetcher, wp_response, html):
    faculty_fetcher.get_response.return_value = wp_response({"content": {"rendered": html}})
    with pytest.raises(ValueError, match="Geology"):
        GeologyAdapter().discover(faculty_fetcher)
    faculty_fetcher.get_response.assert_called_once()


def test_empty_listing_issues_no_posts_query(faculty_fetcher, wp_response):
    faculty_fetcher.get_response.return_value = wp_response({"content": {"rendered": ""}})
    assert GeologyAdapter().discover(faculty_fetcher) == []
    faculty_fetcher.get_response.assert_called_once()

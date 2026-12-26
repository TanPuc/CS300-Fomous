import json

from retrieval.adapters.environment import EnvironmentAdapter


def test_general_announcements_only(faculty_fetcher, sample, wp_response):
    adapter = EnvironmentAdapter()
    item = json.loads(sample("environment-post.json"))
    faculty_fetcher.get_response.return_value = wp_response([
        item, dict(item, categories=[178], link=adapter.base_url + "/parent/"),
        dict(item, categories=[189], link=adapter.base_url + "/sibling/"),
        dict(item, link="https://other.example/post"),
    ])
    ref, = adapter.discover(faculty_fetcher)
    assert "categories=188" in faculty_fetcher.get_response.call_args.args[0]
    post = adapter.parse(adapter.load(faculty_fetcher, ref), ref)
    assert post.tags == ["Thông báo chung"]
    assert post.source_site == "environment"

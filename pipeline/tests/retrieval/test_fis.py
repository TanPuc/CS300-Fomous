import json

from retrieval.adapters.fis import FisAdapter


def test_child_only_posts_and_multiple_labels(faculty_fetcher, sample, wp_response):
    adapter = FisAdapter()
    item = json.loads(sample("fis-post.json"))
    faculty_fetcher.get_response.return_value = wp_response([
        dict(item, categories=[category], link=f"{adapter.base_url}/{category}/")
        for category in (89, 216, 241, 229, 777)
    ] + [item])
    refs = adapter.discover(faculty_fetcher)
    assert "categories=231,89,216,241,229" in faculty_fetcher.get_response.call_args.args[0]
    assert len(refs) == 5
    assert adapter.parse(adapter.load(faculty_fetcher, refs[-1]), refs[-1]).tags == [
        "Học bổng", "Tuyển dụng",
    ]

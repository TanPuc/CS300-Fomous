import json
from contextlib import closing

import pytest

from retrieval import db, pipeline
from retrieval.adapters import ADAPTERS


@pytest.mark.parametrize("site", ["math", "mst", "phys", "fetel", "environment", "fis", "geology"])
def test_enabled_adapter_stages_eligible_posts_once(site, tmp_path, faculty_fetcher, sample, raw, wp_response):
    adapter = ADAPTERS[site]()
    fetcher = faculty_fetcher
    settings = pipeline.config.SITES[site]
    assert settings["enabled"]
    fetcher.sitemap_url = settings["sitemap_url"]

    if site in ("fetel", "environment", "fis", "geology"):
        item = json.loads(sample(f"{site}-post.json"))

        def respond(url):
            if "/pages/" in url:
                return wp_response({"content": {"rendered": sample("geology-list.html")}})
            return wp_response([item.copy(), dict(item, link=item["link"] + "/old/", modified=None)])

        fetcher.get_response.side_effect = respond
    else:
        def get(url, **kwargs):
            if url == fetcher.sitemap_url:
                return raw(url, sample("phys-sitemap.xml"))
            if site in ("mst", "math") and url in {adapter.base + path for path in adapter.sections}:
                html = sample(f"{site}-list.html")
                if site == "mst":
                    html = html.split("<ul")[0]
                else:
                    html = html.split('<div class="pagination">')[0]
                return raw(url, html)
            return raw(url, sample(f"{site}-post.html"))

        fetcher.get.side_effect = get

    with closing(db.init_db(str(tmp_path / "stage.db"))) as connection:
        first = pipeline.run_with_stats(adapter, fetcher, connection, str(tmp_path))
        assert first["parsed"] == 1 and first["errors"] == 0
        row, = db.site_posts(connection, site)
        assert row["source_site"] == site
        assert row["content_hash"]
        again = pipeline.run_with_stats(adapter, fetcher, connection, str(tmp_path))
        assert again["fetched"] == again["errors"] == 0
        assert len(db.site_posts(connection, site)) == 1
        if site == "fis":
            item["modified"] = "2026-12-14T08:00:00"
            item["content"] = {"rendered": "<p>Updated</p>"}
            assert pipeline.run_with_stats(adapter, fetcher, connection, str(tmp_path))["parsed"] == 1
            updated, = db.site_posts(connection, site)
            assert updated["body_text"] == "Updated"
            assert updated["content_hash"] != row["content_hash"]
            assert json.loads(updated["tags"]) == ["Học bổng", "Tuyển dụng"]

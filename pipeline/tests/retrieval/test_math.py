from contextlib import closing

from retrieval import db, pipeline
from retrieval.adapters.math import MathAdapter


def test_math_sections_and_pagination(faculty_fetcher, raw, sample, caplog):
    adapter = MathAdapter()
    research, jobs, activity = adapter.sections
    html = sample("math-list.html")
    old = html.replace("101-seminar", "100-old").replace("10/12", "10/10")
    jobs_page = html.replace(research, jobs).replace("Ngày tạo", "Ngày chỉnh sửa").split('<div')[0]
    pages = [html, old, jobs_page, old.replace(research, activity)]
    faculty_fetcher.get.side_effect = [raw("listing", page) for page in pages]
    refs = adapter.discover(faculty_fetcher)
    assert len(refs) == 4
    assert "invalid listing date" in caplog.text
    assert faculty_fetcher.get.call_args_list[1].args == (adapter.base + research + "?start=15",)
    assert refs[3].url.startswith(adapter.base + activity)
    post = adapter.parse(raw(refs[0].url, sample("math-post.html")), refs[0])
    assert post.title == "Hội thảo"
    assert post.published_at == "2026-12-10T00:00:00+07:00"
    assert post.image_urls == [adapter.base + "/poster.png"]
    assert post.outbound_links == [adapter.base + "/tin-tuc/apply"]
    assert not post.body_text
    edited = adapter.parse(raw(refs[2].url, sample("math-post.html")), refs[2])
    assert edited.published_at is None
    assert edited.sitemap_lastmod == post.published_at


def test_store_retry_and_incremental_selection(faculty_fetcher, raw, sample, tmp_path):
    adapter = MathAdapter()
    listing = sample("math-list.html").split("<div")[0]
    failed = True

    def get(url):
        if url.endswith("101-seminar"):
            if failed:
                raise OSError("network unavailable")
            return raw(url, sample("math-post.html"))
        return raw(url, listing)

    faculty_fetcher.get.side_effect = get
    with closing(db.init_db(str(tmp_path / "stage.db"))) as connection:
        def run():
            return pipeline.run_with_stats(adapter, faculty_fetcher, connection, str(tmp_path))

        assert run()["errors"] == 1
        failed = False
        assert run()["parsed"] == 1
        assert run()["fetched"] == 0
        listing = listing.replace("10/12", "11/12")
        assert run()["parsed"] == 1
        rows = db.site_posts(connection, "math")
        assert len(rows) == 1
        assert rows[0]["sitemap_lastmod"].startswith("2026-12-11")
        assert len(list((tmp_path / "math").glob("*.html"))) == 1

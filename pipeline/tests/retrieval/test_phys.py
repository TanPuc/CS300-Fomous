from retrieval.adapters.phys import PhysAdapter


def test_physics_only_vietnamese_articles(faculty_fetcher, raw, sample):
    adapter = PhysAdapter()
    faculty_fetcher.get.return_value = raw("sitemap", sample("phys-sitemap.xml"))
    ref, = adapter.discover(faculty_fetcher)
    assert ref.url == adapter.base + "/vi/tin-tuc/seminar"
    assert ref.lastmod == "2026-12-10T00:00:00+00:00"
    assert faculty_fetcher.sitemap_urls == {ref.url}
    assert faculty_fetcher.get.call_count == 1
    post = adapter.parse(raw(ref.url, sample("phys-post.html")), ref)
    assert post.title == "Seminar"
    assert post.published_at == "2026-12-09T03:16:00+00:00"
    assert post.body_text == "Physics"
    assert post.image_urls == [adapter.base + "/poster.jpg"]
    assert adapter.parse(raw(ref.url, "<header><h1>Missing</h1></header>"), ref) is None


def test_physics_publication_fallback_and_missing_dates(faculty_fetcher, raw, caplog):
    xml = """<urlset xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
      <url><loc>https://phys.hcmus.edu.vn/tin-tuc/dated</loc>
        <news:news><news:publication_date>2026-12-12</news:publication_date></news:news>
      </url>
      <url><loc>https://phys.hcmus.edu.vn/tin-tuc/undated</loc></url>
    </urlset>"""
    faculty_fetcher.get.return_value = raw("sitemap", xml)
    ref, = PhysAdapter().discover(faculty_fetcher)
    assert ref.lastmod == "2026-12-12T00:00:00+07:00"
    assert "undated" in caplog.text

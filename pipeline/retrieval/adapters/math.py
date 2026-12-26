import re
from urllib.parse import urljoin, urlsplit

from bs4 import BeautifulSoup

from ..http import Fetcher
from ..models import Post, PostRef, RawPage
from .faculty import ListingAdapter, article, same_site


class MathAdapter(ListingAdapter):
    name = "math"
    sections = {
        "/tin-tuc/tin-nghien-cuu": "Tin nghiên cứu và học thuật",
        "/tin-tuc/tin-hoc-bong-viec-lam": "Tin học bổng, thực tập và việc làm",
        "/tin-tuc/thong-tin-hoat-dong-khoa": "Tin hoạt động của Khoa",
    }
    container = "table.category"
    rows = "tbody tr"
    link_selector = ".list-title a[href]"
    date_selector = ".list-date"

    def is_candidate(self, url: str) -> bool:
        if not same_site(url, self.base):
            return False
        section, _, slug = urlsplit(url).path.rpartition("/")
        return section in self.sections and bool(re.match(r"\d+-", slug))

    def pages(self, fetcher: Fetcher, url: str):
        section = urlsplit(url).path
        while True:
            fetcher.sitemap_urls.add(url)
            page = BeautifulSoup(fetcher.get(url).content, "lxml")
            yield page
            next_link = page.select_one('.pagination a[title="Trang sau"][href], a[rel=next][href]')
            if not next_link:
                return
            url = urljoin(url, next_link["href"])
            if not same_site(url, self.base) or urlsplit(url).path != section:
                raise ValueError(f"Unexpected Math pagination URL: {url}")

    def parse(self, raw: RawPage, ref: PostRef) -> Post | None:
        page = BeautifulSoup(raw.content, "lxml")
        metadata = ref.payload or {}
        published = page.select_one('.item-page [itemprop="datePublished"]')
        date = metadata.get("published", "")
        if published:
            date = published.get("datetime") or published.get("content") or date
        return article(raw, ref, self.name, page.select_one(".item-page [itemprop=headline]"),
                       page.select_one(".item-page [itemprop=articleBody]"), date,
                       metadata.get("tags", []))

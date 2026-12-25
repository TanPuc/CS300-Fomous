import re
from urllib.parse import urljoin, urlsplit

from bs4 import BeautifulSoup

from ..http import Fetcher
from ..models import Post, PostRef, RawPage
from .faculty import ListingAdapter, article, same_site
from .fbb import _text


class MstAdapter(ListingAdapter):
    name = "mst"
    sections = {
        "/hoc-bong-viec-lam/co-hoi-viec-lam": "Cơ hội việc làm",
        "/hoc-bong-viec-lam/hoc-bong": "Học bổng",
    }
    container = ".pull_left .news-list"
    rows = ".news-item"
    link_selector = "a[href]"
    date_selector = ".b02_main_date"

    def is_candidate(self, url: str) -> bool:
        return same_site(url, self.base) and bool(re.fullmatch(r"/[^/]+\.html", urlsplit(url).path))

    def pages(self, fetcher: Fetcher, url: str):
        if url not in {urljoin(self.base, path) for path in self.sections}:
            raise ValueError("Unexpected MST listing")
        fetcher.sitemap_urls.add(url)
        data = None
        number = 1
        while True:
            raw = fetcher.get(url, form=data)
            page = BeautifulSoup(raw.content, "lxml")
            yield page
            pager = page.select_one(".pager")
            if not pager:
                return
            if _text(pager.select_one("strong")) != str(number):
                raise ValueError(f"Unexpected MST page number on {url}")
            links = {_text(a): a["href"] for a in pager.select("a[href]")}
            action = links.get(str(number + 1)) or links.get("›")
            if not action:
                return
            event = re.fullmatch(r"javascript:__doPostBack\('([^']+PQTPager\d+)','(\d+)'\);?", action)
            form = pager.find_parent("form")
            if not event or not form or urljoin(url, form.get("action", "")) != url:
                raise ValueError(f"Invalid MST pagination form on {url}")
            data = {i["name"]: i.get("value", "") for i in form.select("input[type=hidden][name]")}
            data.update(__EVENTTARGET=event[1], __EVENTARGUMENT=event[2])
            number += 1

    def parse(self, raw: RawPage, ref: PostRef) -> Post | None:
        page = BeautifulSoup(raw.content, "lxml")
        metadata = ref.payload or {}
        date = _text(page.select_one(".detail-date span")) or metadata.get("published", "")
        return article(raw, ref, self.name, page.select_one(".content-left .detail-ttl"),
                       page.select_one(".content-left .nm-content"), date, metadata.get("tags", []))

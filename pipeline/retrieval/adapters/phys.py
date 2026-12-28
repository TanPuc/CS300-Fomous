import logging
import re
from datetime import datetime
from urllib.parse import urlsplit
from xml.etree import ElementTree

from bs4 import BeautifulSoup

from .. import config
from ..http import Fetcher
from ..models import Post, PostRef, RawPage
from .base import SiteAdapter
from .faculty import article, same_site, timestamp


logger = logging.getLogger(__name__)


class PhysAdapter(SiteAdapter):
    name = "phys"

    def __init__(self):
        self.base = config.SITES[self.name]["base_url"]
        self.discovered_count = 0

    def is_candidate(self, url: str) -> bool:
        return same_site(url, self.base) and bool(re.fullmatch(r"/vi/tin-tuc/[^/]+", urlsplit(url).path))

    def discover(self, fetcher: Fetcher) -> list[PostRef]:
        root = ElementTree.fromstring(fetcher.get(fetcher.sitemap_url).content)
        if root.tag.split("}")[-1] != "urlset":
            raise ValueError("Expected Physics sitemap urlset")
        self.discovered_count = 0
        refs = {}
        for entry in root.findall("{*}url"):
            loc = (entry.findtext("{*}loc") or "").strip()
            if not same_site(loc, self.base):
                continue
            path = urlsplit(loc).path.rstrip("/")
            if path.startswith("/tin-tuc/"):
                path = "/vi" + path
            url = self.base + path
            if not self.is_candidate(url):
                continue
            self.discovered_count += 1
            stamp = timestamp(entry.findtext("{*}lastmod") or "")
            if not stamp:
                stamp = timestamp(entry.findtext(".//{*}publication_date") or "")
            if not stamp:
                logger.warning("Missing or invalid sitemap date for %s", url)
                continue
            if url not in refs or datetime.fromisoformat(stamp) > datetime.fromisoformat(refs[url].lastmod):
                refs[url] = PostRef(url, stamp)
        fetcher.sitemap_urls.update(refs)
        return list(refs.values())

    def parse(self, raw: RawPage, ref: PostRef) -> Post | None:
        page = BeautifulSoup(raw.content, "lxml")
        published = page.select_one("header time")
        date = (published.get("datetime") or published.get_text(strip=True)) if published else ""
        return article(raw, ref, self.name, page.select_one("header h1"),
                       page.select_one('article[data-post-body="true"]'), date, ["Tin tức"])

import logging
import re
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from urllib.parse import urljoin, urlsplit
from zoneinfo import ZoneInfo

from bs4 import Tag

from .. import config
from ..http import Fetcher
from ..models import Post, PostRef, RawPage
from .base import SiteAdapter
from .fbb import _body_text, _text
from .hcmus_main import _extract_wp_urls, _normalize_wp_datetime


logger = logging.getLogger(__name__)


def timestamp(value: str) -> str | None:
    value = value.strip()
    if "/" not in value:
        return _normalize_wp_datetime(value)
    value = re.sub(r" GMT([+-])(\d{1,2})$", lambda m: f" {m[1]}{int(m[2]):02}00", value)
    for pattern in ("%d/%m/%Y", "%d/%m/%Y %H:%M %z", "%d/%m/%Y %H:%M"):
        try:
            parsed = datetime.strptime(value, pattern)
        except ValueError:
            continue
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=ZoneInfo(config.TIMEZONE))
        return parsed.isoformat()
    return None


def same_site(url: str, base: str) -> bool:
    if "\\" in url or any(c.isspace() for c in url):
        return False
    try:
        parsed = urlsplit(url)
    except ValueError:
        return False
    return parsed.scheme == "https" and parsed.netloc.lower() == urlsplit(base).netloc


def article(raw: RawPage, ref: PostRef, site: str, heading: Tag | None,
            body: Tag | None, published: str, tags: list[str]) -> Post | None:
    title = _text(heading)
    if not title or body is None:
        return None
    html = body.decode_contents()
    images, links = _extract_wp_urls(body, raw.url)
    return Post(
        url=raw.url, source_site=site, title=title, published_raw=published,
        published_at=timestamp(published), body_text=_body_text(body), body_html=html,
        image_urls=images, outbound_links=links, source_note=urlsplit(raw.url).hostname,
        tags=tags, sitemap_lastmod=ref.lastmod,
        content_hash=sha256(html.encode("utf-8")).hexdigest(), fetched_at=raw.fetched_at,
    )


class ListingAdapter(SiteAdapter):
    sections: dict[str, str]
    container: str
    rows: str
    link_selector: str
    date_selector: str

    def __init__(self):
        self.base = config.SITES[self.name]["base_url"]
        self.discovered_count = 0

    def pages(self, fetcher: Fetcher, url: str):
        raise NotImplementedError

    def _entries(self, listing: Tag, url: str):
        for row in listing.select(self.rows):
            link = row.select_one(self.link_selector)
            if not link:
                continue
            try:
                target = urljoin(url, link["href"].strip()).split("#")[0]
            except ValueError:
                continue
            if self.is_candidate(target):
                yield target, _text(row.select_one(self.date_selector))

    def discover(self, fetcher: Fetcher) -> list[PostRef]:
        cutoff = datetime.now(timezone.utc) - timedelta(days=config.LOOKBACK_DAYS)
        self.discovered_count = 0
        refs = {}
        for path, label in self.sections.items():
            url = urljoin(self.base, path)
            seen = set()
            ordered = True
            previous = None
            for page in self.pages(fetcher, url):
                listing = page.select_one(self.container)
                if listing is None:
                    raise ValueError(f"Missing results on {url}")
                entries = list(self._entries(listing, url))
                signature = tuple(target for target, _ in entries)
                if signature in seen:
                    raise ValueError(f"Repeated results on {url}")
                seen.add(signature)
                modified = "chỉnh sửa" in _text(listing.select_one("thead")).lower()
                for target, date in entries:
                    self.discovered_count += 1
                    stamp = timestamp(date)
                    if not stamp:
                        logger.warning("Missing or invalid listing date for %s", target)
                        continue
                    current = datetime.fromisoformat(stamp)
                    if previous and current > previous:
                        ordered = False
                    previous = current
                    if target not in refs:
                        refs[target] = PostRef(target, payload={"tags": []})
                    ref = refs[target]
                    if label not in ref.payload["tags"]:
                        ref.payload["tags"].append(label)
                    if modified:
                        ref.payload["modified"] = max(stamp, ref.payload.get("modified", ""))
                    elif stamp > ref.payload.get("created", ""):
                        ref.payload.update(created=stamp, published=date)
                    ref.lastmod = ref.payload.get("modified") or ref.payload["created"]
                if ordered and previous and previous < cutoff:
                    break
        fetcher.sitemap_urls.update(refs)
        return list(refs.values())

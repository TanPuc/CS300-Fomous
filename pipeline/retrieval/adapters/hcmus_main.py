import json
import logging
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from urllib.parse import urljoin, urlsplit
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup

from .. import config
from ..http import Fetcher
from ..models import Post, PostRef, RawPage
from .base import SiteAdapter
from .fbb import _body_text


logger = logging.getLogger(__name__)

WP_POSTS_PATH = "/wp-json/wp/v2/posts"
STUDENT_NEWS_CATEGORY_ID = 3
PER_PAGE = 50


def _normalize_wp_datetime(raw: str | None) -> str | None:
    if not raw:
        return None
    value = raw.strip()
    if not value:
        return None
    if value.endswith("Z"):
        value = value[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=ZoneInfo(config.TIMEZONE))
    return parsed.isoformat()


def _extract_wp_urls(soup: BeautifulSoup, page_url: str) -> tuple[list[str], list[str]]:
    images: dict[str, None] = {}
    links: dict[str, None] = {}
    for img in soup.select("img[src]"):
        src = (img.get("src") or "").strip()
        if src:
            try:
                images[urljoin(page_url, src)] = None
            except ValueError:
                pass
    for anchor in soup.select("a[href]"):
        href = (anchor.get("href") or "").strip()
        if not href or href.lower().startswith(("javascript:", "mailto:", "#")):
            continue
        try:
            links[urljoin(page_url, href)] = None
        except ValueError:
            pass
    return list(images), list(links)


class HcmusMainAdapter(SiteAdapter):
    """WordPress REST API adapter for the main HCMUS site (hcmus.edu.vn)."""

    name = "hcmus_main"

    def __init__(self) -> None:
        self.discovered_count = 0

    def is_candidate(self, url: str) -> bool:
        try:
            parsed = urlsplit(url)
        except ValueError:
            return False
        base = urlsplit(config.SITES[self.name]["base_url"])
        return (parsed.scheme, parsed.netloc.lower()) == (base.scheme, base.netloc.lower())

    def discover(self, fetcher: Fetcher) -> list[PostRef]:
        base_url = config.SITES[self.name]["base_url"].rstrip("/")
        cutoff = (datetime.now(timezone.utc) - timedelta(days=config.LOOKBACK_DAYS)).strftime("%Y-%m-%dT%H:%M:%SZ")
        refs: dict[str, PostRef] = {}
        self.discovered_count = 0
        page = 1
        total_pages = 1

        while page <= total_pages and len(refs) < config.RUN_LIMIT:
            endpoint = (
                f"{base_url}{WP_POSTS_PATH}?categories={STUDENT_NEWS_CATEGORY_ID}"
                f"&per_page={PER_PAGE}&page={page}"
                f"&_fields=id,date,modified,link,title,content,categories"
                f"&after={cutoff}"
            )
            fetcher.sitemap_urls.add(endpoint)
            response = fetcher._request(endpoint)
            fetcher._check_response(response)
            items = response.json()
            if not isinstance(items, list) or not items:
                break

            try:
                total_pages = max(1, int(response.headers.get("X-WP-TotalPages", "1")))
            except ValueError:
                total_pages = 1

            for item in items:
                if not isinstance(item, dict):
                    continue
                url = (item.get("link") or "").strip()
                if not url:
                    continue
                self.discovered_count += 1
                if self.is_candidate(url) and url not in refs:
                    lastmod = _normalize_wp_datetime(item.get("modified") or item.get("date"))
                    refs[url] = PostRef(url=url, lastmod=lastmod, payload=item)
            page += 1

        fetcher.sitemap_urls.update(refs)
        return list(refs.values())

    def load(self, fetcher: Fetcher, ref: PostRef) -> RawPage:
        if ref.payload is not None:
            return RawPage(
                url=ref.url,
                content=json.dumps(ref.payload, ensure_ascii=False),
                fetched_at=datetime.now(timezone.utc).isoformat(),
            )
        return fetcher.get(ref.url)

    def parse(self, raw: RawPage, ref: PostRef) -> Post | None:
        payload = ref.payload
        if payload is None:
            try:
                parsed_json = json.loads(raw.content)
                if isinstance(parsed_json, dict) and "content" in parsed_json:
                    payload = parsed_json
            except json.JSONDecodeError:
                payload = None

        if payload is not None:
            raw_title = (payload.get("title") or {}).get("rendered") or ""
            title = BeautifulSoup(raw_title, "lxml").get_text(" ", strip=True)
            body_html = (payload.get("content") or {}).get("rendered") or ""
            published_raw = payload.get("date") or ""
        else:
            soup = BeautifulSoup(raw.content, "lxml")
            heading = soup.select_one("h1.entry-title, article h1, .post-title")
            content_el = soup.select_one("div.entry-content, article .post-content")
            if heading is None or content_el is None:
                return None
            title = heading.get_text(" ", strip=True)
            body_html = content_el.decode_contents()
            time_el = soup.select_one("time[datetime]")
            published_raw = (time_el.get("datetime") or time_el.get_text(strip=True)) if time_el else ""

        if not title:
            logger.warning("Missing post title at %s", raw.url)
            return None

        soup_body = BeautifulSoup(body_html, "lxml")
        body_text = _body_text(soup_body)
        image_urls, outbound_links = _extract_wp_urls(soup_body, raw.url)

        return Post(
            url=raw.url,
            source_site=self.name,
            title=title,
            published_raw=published_raw,
            published_at=_normalize_wp_datetime(published_raw),
            body_text=body_text,
            body_html=body_html,
            image_urls=image_urls,
            outbound_links=outbound_links,
            source_note="HCMUS (hcmus.edu.vn)",
            tags=["Thông tin sinh viên"],
            sitemap_lastmod=ref.lastmod,
            content_hash=sha256(body_html.encode("utf-8")).hexdigest(),
            fetched_at=raw.fetched_at,
        )

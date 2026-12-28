import json
import logging
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from urllib.parse import urlencode, urljoin, urlsplit
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup

from .. import config
from ..http import Fetcher
from ..models import Post, PostRef, RawPage
from .base import SiteAdapter
from .fbb import _body_text


logger = logging.getLogger(__name__)

WP_POSTS_PATH = "/wp-json/wp/v2/posts"
PER_PAGE = 50


def _normalize_wp_datetime(raw: str | None) -> str | None:
    if not isinstance(raw, str):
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


class WordPressAdapter(SiteAdapter):
    categories: dict[int, str] = {}
    source_note: str
    cutoff_field = "modified_after"
    default_tags: tuple[str, ...] = ()

    def __init__(self) -> None:
        self.discovered_count = 0
        self.base_url = config.SITES[self.name]["base_url"].rstrip("/")

    def is_candidate(self, url: str) -> bool:
        try:
            parsed = urlsplit(url)
        except ValueError:
            return False
        base = urlsplit(self.base_url)
        return (parsed.scheme, parsed.netloc.lower()) == (base.scheme, base.netloc.lower())

    def _get(self, fetcher: Fetcher, path: str, params: dict):
        url = f"{self.base_url}{path}?{urlencode(params, safe=',:')}"
        fetcher.sitemap_urls.add(url)
        return fetcher.get_response(url)

    def _post_batches(self, fetcher: Fetcher):
        # Category archives need one query. Composite listings supply batches of IDs.
        yield None

    def _posts(self, fetcher: Fetcher, ids: list[int] | None):
        cutoff = datetime.now(timezone.utc) - timedelta(days=config.LOOKBACK_DAYS)
        params = {
            "per_page": PER_PAGE,
            "_fields": "id,date,modified,link,title,content,categories",
        }
        if ids is None:
            params["categories"] = ",".join(map(str, self.categories))
        else:
            params["include"] = ",".join(map(str, ids))
        if self.cutoff_field == "after":
            params["after"] = cutoff.strftime("%Y-%m-%dT%H:%M:%SZ")
        else:
            local = cutoff.astimezone(ZoneInfo(config.TIMEZONE))
            params.update(
                modified_after=local.strftime("%Y-%m-%dT%H:%M:%S"),
                orderby="modified",
                order="desc",
            )

        seen = set()
        page = total = 1
        while page <= total:
            response = self._get(fetcher, WP_POSTS_PATH, {**params, "page": page})
            items = response.json()
            if not isinstance(items, list):
                raise ValueError(f"Expected a WordPress post list from {self.name}")
            if not items:
                if page > 1:
                    raise ValueError(f"Unexpected empty page {page} from {self.name}")
                return
            total = int(response.headers.get("X-WP-TotalPages", 1))
            # The same URL can reappear with different labels or a more recent edit.
            signature = tuple(
                (item.get("link"), item.get("modified"), tuple(item.get("categories") or []))
                for item in items if isinstance(item, dict)
            )
            if signature in seen:
                raise ValueError(f"Repeated WordPress page {page} from {self.name}")
            seen.add(signature)
            for item in items:
                if not isinstance(item, dict):
                    logger.warning("Invalid WordPress post from %s", self.name)
                    continue
                link = item.get("link")
                if not isinstance(link, str) or not self.is_candidate(link.strip()):
                    continue
                if not self._matches_listing(item, ids):
                    continue
                yield item
            page += 1

    def _matches_listing(self, item: dict, ids: list[int] | None) -> bool:
        return bool(self.categories.keys() & set(item.get("categories") or []))

    def discover(self, fetcher: Fetcher) -> list[PostRef]:
        refs = {}
        self.discovered_count = 0
        for ids in self._post_batches(fetcher):
            for item in self._posts(fetcher, ids):
                url = item["link"].strip()
                self.discovered_count += 1
                stamp = _normalize_wp_datetime(item.get("modified")) or _normalize_wp_datetime(
                    item.get("date")
                )
                if not stamp:
                    logger.warning("Missing or invalid date for %s", url)
                    continue
                previous = refs.get(url)
                if previous:
                    categories = set(previous.payload.get("categories") or [])
                    categories.update(item.get("categories") or [])
                    if datetime.fromisoformat(previous.lastmod) >= datetime.fromisoformat(stamp):
                        previous.payload["categories"] = sorted(categories)
                        continue
                    item["categories"] = sorted(categories)
                refs[url] = PostRef(url, stamp, item)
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

        categories = (payload or {}).get("categories") or []
        tags = [label for key, label in self.categories.items() if key in categories]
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
            source_note=self.source_note,
            tags=tags or list(self.default_tags),
            sitemap_lastmod=ref.lastmod,
            content_hash=sha256(body_html.encode("utf-8")).hexdigest(),
            fetched_at=raw.fetched_at,
        )

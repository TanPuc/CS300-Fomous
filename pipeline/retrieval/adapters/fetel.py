import json
import logging
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from .. import config
from ..http import Fetcher
from ..models import Post, PostRef, RawPage
from .hcmus_main import HcmusMainAdapter, PER_PAGE, WP_POSTS_PATH, _normalize_wp_datetime


logger = logging.getLogger(__name__)
CATEGORIES = {59: "Tuyển dụng, thực tập", 60: "Học bổng"}


class FetelAdapter(HcmusMainAdapter):
    name = "fetel"

    def discover(self, fetcher: Fetcher) -> list[PostRef]:
        base = config.SITES[self.name]["base_url"]
        cutoff = datetime.now(ZoneInfo(config.TIMEZONE)) - timedelta(days=config.LOOKBACK_DAYS)
        endpoint = (
            f"{base}{WP_POSTS_PATH}?categories=59,60&orderby=modified&order=desc"
            f"&modified_after={cutoff.strftime('%Y-%m-%dT%H:%M:%S')}"
            f"&per_page={PER_PAGE}&_fields=id,date,modified,link,title,content,categories"
        )
        refs = {}
        self.discovered_count = 0
        page = total = 1
        while page <= total:
            url = f"{endpoint}&page={page}"
            fetcher.sitemap_urls.add(url)
            response = fetcher.get_response(url)
            items = response.json()
            if not isinstance(items, list):
                raise ValueError("Expected a WordPress post list")
            if not items:
                break
            total = int(response.headers.get("X-WP-TotalPages", 1))
            for item in items:
                if not isinstance(item, dict):
                    continue
                link = item.get("link") or ""
                if not self.is_candidate(link) or not CATEGORIES.keys() & set(item.get("categories") or []):
                    continue
                self.discovered_count += 1
                stamp = _normalize_wp_datetime(item.get("modified")) or _normalize_wp_datetime(item.get("date"))
                if not stamp:
                    logger.warning("Missing date for %s", link)
                    continue
                if link in refs:
                    previous = refs[link]
                    categories = set(previous.payload["categories"]) | set(item["categories"])
                    if datetime.fromisoformat(previous.lastmod) >= datetime.fromisoformat(stamp):
                        previous.payload["categories"] = sorted(categories)
                        continue
                    item["categories"] = sorted(categories)
                refs[link] = PostRef(link, stamp, item)
            page += 1
        fetcher.sitemap_urls.update(refs)
        return list(refs.values())

    def parse(self, raw: RawPage, ref: PostRef) -> Post | None:
        if ref.payload is None and raw.content.lstrip().startswith("{"):
            ref = PostRef(ref.url, ref.lastmod, json.loads(raw.content))
        post = super().parse(raw, ref)
        if post:
            categories = (ref.payload or {}).get("categories", [])
            post.tags = [label for key, label in CATEGORIES.items() if key in categories]
            post.source_note = "FETEL (fetel.hcmus.edu.vn)"
        return post

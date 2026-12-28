from urllib.parse import urljoin, urlsplit

from bs4 import BeautifulSoup

from ..http import Fetcher
from .wordpress import PER_PAGE, WordPressAdapter


class GeologyAdapter(WordPressAdapter):
    name = "geology"
    source_note = "Geology (geology.hcmus.edu.vn)"
    default_tags = ("Tin tức",)

    def _matches_id(self, link: str, post_id: int) -> bool:
        return urlsplit(link).path.rstrip("/") == f"/archives/{post_id}"

    def _matches_listing(self, item: dict, ids: list[int] | None) -> bool:
        return ids is not None and item.get("id") in ids and self._matches_id(item["link"], item["id"])

    def _post_batches(self, fetcher: Fetcher):
        response = self._get(fetcher, "/wp-json/wp/v2/pages/5829", {"_fields": "id,content"})
        html = response.json()["content"]["rendered"]
        soup = BeautifulSoup(html, "lxml")
        if soup.select_one(".tpg-pagination, .rt-pagination, .page-numbers.next, .rt-loadmore-btn"):
            raise ValueError("Geology listing now has pagination. Check the listing before continuing.")

        ids = {}
        for anchor in soup.select(".entry-title a.tpg-post-link[data-id][href]"):
            value = anchor["data-id"]
            if not value.isdecimal() or int(value) <= 0:
                continue
            try:
                link = urljoin(self.base_url, anchor["href"])
            except ValueError:
                continue
            post_id = int(value)
            if self.is_candidate(link) and self._matches_id(link, post_id):
                ids[post_id] = None

        if not ids and html.strip() and not soup.select_one(".rt-no-post-found"):
            raise ValueError("No valid article links found in the Geology listing")
        ordered = list(ids)
        for start in range(0, len(ordered), PER_PAGE):
            yield ordered[start:start + PER_PAGE]

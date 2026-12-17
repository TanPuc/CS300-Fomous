from ..http import Fetcher
from ..models import Post, PostRef, RawPage
from .base import SiteAdapter


class HcmusMainAdapter(SiteAdapter):
    """Future WordPress adapter for the main HCMUS site.

    GET https://hcmus.edu.vn/wp-json/wp/v2/posts?categories=<ids>&per_page=100&page=<n>&_fields=id,date,modified,link,title,content,categories
    Pagination totals are in X-WP-Total and X-WP-TotalPages. Use modified_after=<iso>
    for incremental runs and a recent after= date to avoid a full backfill.
    Category 3 ("Thông tin dành cho sinh viên", about 2,226 posts) is the core.
    Carry JSON in PostRef.payload so load needs no extra request. Parse content.rendered
    as HTML and keep poster image URLs. Honor the site's 10-second Crawl-delay.
    """

    name = "hcmus_main"

    def discover(self, fetcher: Fetcher) -> list[PostRef]:
        raise NotImplementedError("Main HCMUS retrieval is disabled")

    def parse(self, raw: RawPage, ref: PostRef) -> Post | None:
        raise NotImplementedError("Main HCMUS retrieval is disabled")

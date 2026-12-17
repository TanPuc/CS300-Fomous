from ..http import Fetcher
from ..models import Post, PostRef, RawPage
from .base import SiteAdapter


class ChemistryAdapter(SiteAdapter):
    """Placeholder for chemistry.hcmus.edu.vn, a JHipster/Angular single-page app."""

    name = "chemistry"

    def discover(self, fetcher: Fetcher) -> list[PostRef]:
        raise NotImplementedError("Chemistry retrieval is disabled")

    def parse(self, raw: RawPage, ref: PostRef) -> Post | None:
        raise NotImplementedError("Chemistry retrieval is disabled")

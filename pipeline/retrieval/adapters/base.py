from abc import ABC, abstractmethod

from ..http import Fetcher
from ..models import Post, PostRef, RawPage


class SiteAdapter(ABC):
    name: str
    discovered_count: int

    @abstractmethod
    def discover(self, fetcher: Fetcher) -> list[PostRef]:
        """Return candidate posts."""

    def load(self, fetcher: Fetcher, ref: PostRef) -> RawPage:
        return fetcher.get(ref.url)

    @abstractmethod
    def parse(self, raw: RawPage, ref: PostRef) -> Post | None:
        """Return None when the page is not a post."""

    def is_candidate(self, url: str) -> bool:
        return True

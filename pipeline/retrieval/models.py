from dataclasses import dataclass


@dataclass
class PostRef:
    url: str
    lastmod: str | None = None
    payload: dict | None = None


@dataclass
class RawPage:
    url: str
    content: str
    fetched_at: str


@dataclass
class Post:
    url: str
    source_site: str
    title: str
    published_raw: str
    published_at: str | None
    body_text: str
    body_html: str
    image_urls: list[str]
    outbound_links: list[str]
    source_note: str
    tags: list[str]
    sitemap_lastmod: str | None
    content_hash: str
    fetched_at: str

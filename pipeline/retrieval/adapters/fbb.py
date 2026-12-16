import logging
import re
from datetime import datetime
from hashlib import sha256
from posixpath import normpath
from urllib.parse import unquote, urljoin, urlsplit
from xml.etree import ElementTree
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup, NavigableString, Tag

from .. import config
from ..http import Fetcher
from ..models import Post, PostRef, RawPage
from .base import SiteAdapter


SELECTORS = {
    "container": "div.hpdetailspg, div.hpdetailpg",
    "source": "div.vntcaptsdt.vclall",
    "title": "div.vnttitledt",
    "date": "div.tpdateview",
    "date_value": "div.vdateall",
    "content": "div.tpcontents",
    "tags": "div.tptagslink",
    "tag_links": "a",
    "tag_image": "img[alt]",
    "images": "img[src]",
    "links": "a[href]",
}

DISALLOWED_PREFIXES = (
    "/admin/", "/blocks/", "/cache/", "/db_backup/", "/libraries/", "/plugins/",
    "/includes/", "/language/", "/rss/", "/vnt_firewall/", "/popup/", "/ajax/",
)

BLOCK_TAGS = {
    "article", "blockquote", "br", "dd", "div", "dl", "dt", "figcaption", "figure",
    "h1", "h2", "h3", "h4", "h5", "h6", "hr", "li", "ol", "p", "pre", "section",
    "table", "tr", "ul",
}

DATE_FORMATS = (
    "%H:%M %d/%m/%Y",
    "%H:%M:%S %d/%m/%Y",
    "%d/%m/%Y %H:%M",
    "%d/%m/%Y %H:%M:%S",
)

logger = logging.getLogger(__name__)


def _text(element: Tag | None) -> str:
    return element.get_text(" ", strip=True) if element is not None else ""


def _body_text(element: Tag) -> str:
    parts = []

    def visit(node: Tag) -> None:
        for child in node.children:
            if isinstance(child, Tag):
                if child.name in {"script", "style", "template"}:
                    continue
                if child.name in BLOCK_TAGS:
                    parts.append("\n")
                visit(child)
                if child.name in BLOCK_TAGS:
                    parts.append("\n")
                elif child.name in {"td", "th"}:
                    parts.append(" ")
            elif type(child) is NavigableString:
                parts.append(str(child).replace("\n", " ").replace("\r", " "))

    visit(element)
    paragraphs = [" ".join(line.split()) for line in "".join(parts).splitlines()]
    return "\n\n".join(paragraph for paragraph in paragraphs if paragraph)


def _absolute_urls(
    body: Tag, selector: str, attribute: str, page_url: str, skip_schemes: tuple[str, ...] = ()
) -> list[str]:
    urls = {}
    for element in body.select(SELECTORS[selector]):
        value = element[attribute].strip()
        if not value or value.lower().startswith(skip_schemes):
            continue
        try:
            urls[urljoin(page_url, value)] = None
        except ValueError:
            continue
    return list(urls)


def _published_at(raw: str) -> str | None:
    site_date = re.fullmatch(
        r"(?:Thứ [2-7]|Chủ nhật),\s*(\d{1,2}/\d{1,2}/\d{4}),\s*(\d{1,2}:\d{2})\s+GMT\+7",
        raw,
        re.IGNORECASE,
    )
    if site_date:
        raw = " ".join(site_date.groups())
    date = re.sub(r"(?<=\d)\s*[-–|,]\s*(?=\d)", " ", raw)
    date = " ".join(date.split())
    for date_format in DATE_FORMATS:
        try:
            parsed = datetime.strptime(date, date_format)
        except ValueError:
            continue
        return parsed.replace(tzinfo=ZoneInfo(config.TIMEZONE)).isoformat()
    return None


def _tags(container: Tag) -> list[str]:
    labels = []
    for link in container.select(SELECTORS["tag_links"]):
        image = link.select_one(SELECTORS["tag_image"])
        label = _text(link) or (image["alt"].strip() if image is not None else "")
        if label:
            labels.append(label)
    return labels


class FbbAdapter(SiteAdapter):
    name = "fbb"

    def is_candidate(self, url: str) -> bool:
        if "?" in url or "#" in url or "\\" in url or any(char.isspace() for char in url):
            return False
        try:
            parsed = urlsplit(url)
        except ValueError:
            return False
        base = urlsplit(config.SITES[self.name]["base_url"])
        if (parsed.scheme, parsed.netloc.lower()) != (base.scheme, base.netloc.lower()):
            return False
        path = unquote(parsed.path).replace("\\", "/")
        normalized = normpath("/" + path.lstrip("/"))
        return not any(
            path.startswith(prefix) or (normalized + "/").startswith(prefix)
            for prefix in DISALLOWED_PREFIXES
        )

    def discover(self, fetcher: Fetcher) -> list[PostRef]:
        sitemap = fetcher.get(fetcher.sitemap_url)
        root = ElementTree.fromstring(sitemap.content)
        if root.tag.split("}")[-1] != "urlset":
            raise ValueError("Expected a sitemap urlset")

        refs = {}
        self.discovered_count = 0
        for entry in root.findall("{*}url"):
            url = (entry.findtext("{*}loc") or "").strip()
            if not url:
                continue
            self.discovered_count += 1
            if self.is_candidate(url) and url not in refs:
                lastmod = (entry.findtext("{*}lastmod") or "").strip() or None
                refs[url] = PostRef(url, lastmod)
        fetcher.sitemap_urls.update(refs)
        return list(refs.values())

    def parse(self, raw: RawPage, ref: PostRef) -> Post | None:
        soup = BeautifulSoup(raw.content, "lxml")
        container = soup.select_one(SELECTORS["container"])
        if container is None:
            return None

        title = _text(container.select_one(SELECTORS["title"]))
        if not title:
            logger.warning("Missing post title at %s", raw.url)
            return None

        body = container.select_one(SELECTORS["content"])
        body_html = body.decode_contents() if body is not None else ""
        date = container.select_one(SELECTORS["date"])
        date_value = date.select_one(SELECTORS["date_value"]) if date is not None else None
        published_raw = _text(date_value if date_value is not None else date)
        source = _text(container.select_one(SELECTORS["source"]))
        tags = container.select_one(SELECTORS["tags"])
        return Post(
            url=raw.url,
            source_site=self.name,
            title=title,
            published_raw=published_raw,
            published_at=_published_at(published_raw),
            body_text=_body_text(body) if body is not None else "",
            body_html=body_html,
            image_urls=_absolute_urls(body, "images", "src", raw.url) if body is not None else [],
            outbound_links=_absolute_urls(
                body, "links", "href", raw.url, ("javascript:", "mailto:")
            ) if body is not None else [],
            source_note=re.sub(r"^Nguồn tin\b\s*:?\s*", "", source, flags=re.IGNORECASE),
            tags=_tags(tags) if tags is not None else [],
            sitemap_lastmod=ref.lastmod,
            content_hash=sha256(body_html.encode("utf-8")).hexdigest(),
            fetched_at=raw.fetched_at,
        )

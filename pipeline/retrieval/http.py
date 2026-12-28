import math
import re
import time
from datetime import datetime, timezone
from urllib.parse import urljoin

import requests

from . import config
from .models import RawPage


class Fetcher:
    def __init__(self, site: str):
        settings = config.SITES[site]
        self.robots_url = urljoin(settings["base_url"], "/robots.txt")
        self.sitemap_url = settings["sitemap_url"]
        self._session = requests.Session() if site == "mst" else None
        self.requested_urls: list[str] = []
        self.sitemap_urls: set[str] = set()
        self._delay = max(config.REQUEST_DELAY_SECONDS, settings["delay_seconds"] or 0)
        self._last_request: float | None = None
        self._rules: list[tuple[int, bool, re.Pattern]] = []
        self._robots_loaded = not config.RESPECT_ROBOTS_TXT

    def _request(
        self, url: str, *, stream: bool = False, form: dict | None = None
    ) -> requests.Response:
        options = {"stream": True} if stream else {}
        request = self._session.get if self._session else requests.get
        if form is not None:
            if self._session is None:
                raise ValueError("Form pagination is only available for MST")
            request = self._session.post
            options["data"] = form
        for attempt in range(config.MAX_RETRIES + 1):
            if self._last_request is not None:
                wait = self._delay - (time.monotonic() - self._last_request)
                if wait > 0:
                    time.sleep(wait)
            self._last_request = time.monotonic()
            self.requested_urls.append(url)
            try:
                response = request(
                    url,
                    headers={"User-Agent": config.USER_AGENT},
                    timeout=config.REQUEST_TIMEOUT_SECONDS,
                    allow_redirects=False,
                    **options,
                )
            except (requests.ConnectionError, requests.Timeout):
                if attempt == config.MAX_RETRIES:
                    raise
            else:
                transient = response.status_code in (408, 429) or response.status_code >= 500
                if not transient or attempt == config.MAX_RETRIES:
                    return response
                if stream:
                    response.close()
            time.sleep(config.RETRY_BACKOFF_SECONDS * (attempt + 1))
        raise RuntimeError("Request retry loop ended unexpectedly")

    @staticmethod
    def _check_response(response: requests.Response) -> None:
        response.raise_for_status()
        if not 200 <= response.status_code < 300:
            raise requests.HTTPError(
                f"Unexpected HTTP {response.status_code} for {response.url}",
                response=response,
            )

    def _load_robots(self) -> None:
        response = self._request(self.robots_url)
        if response.status_code not in (404, 410):
            self._check_response(response)
            self._parse_robots(response.content.decode("utf-8-sig"))
        self._robots_loaded = True

    def _parse_robots(self, content: str) -> None:
        groups = []
        agents = []
        directives = []
        for line in content.splitlines():
            field, _, value = line.partition("#")[0].partition(":")
            field, value = field.strip().lower(), value.strip()
            if field == "user-agent":
                if directives:
                    groups.append((agents, directives))
                    agents, directives = [], []
                agents.append(value.lower())
            elif agents and field in ("allow", "disallow", "crawl-delay"):
                directives.append((field, value))
        groups.append((agents, directives))

        product = config.USER_AGENT.split("/", 1)[0].lower()
        selected = [rules for agents, rules in groups if product in agents]
        if not selected:
            selected = [rules for agents, rules in groups if "*" in agents]

        for group in selected:
            for field, value in group:
                if field == "crawl-delay":
                    try:
                        delay = float(value)
                    except ValueError:
                        continue
                    if math.isfinite(delay):
                        self._delay = max(self._delay, delay)
                elif value.startswith("/"):
                    path = requests.utils.requote_uri(value.removesuffix("$"))
                    pattern = re.escape(path).replace(r"\*", ".*")
                    if value.endswith("$"):
                        pattern += "$"
                    specificity = len(path.replace("*", "").encode("utf-8"))
                    self._rules.append((specificity, field == "allow", re.compile(pattern)))

    def can_fetch(self, url: str) -> bool:
        if not self._robots_loaded:
            self._load_robots()
        try:
            path = requests.Request("GET", url).prepare().path_url
        except requests.RequestException:
            return False
        matches = [(length, allow) for length, allow, rule in self._rules if rule.match(path)]
        return max(matches, default=(0, True))[1]

    def get_response(self, url: str, *, form: dict | None = None) -> requests.Response:
        if url != self.sitemap_url and url not in self.sitemap_urls:
            raise ValueError(f"URL is outside the sitemap: {url}")
        if not self.can_fetch(url):
            raise ValueError(f"robots.txt disallows {url}")
        response = self._request(url) if form is None else self._request(url, form=form)
        self._check_response(response)
        return response

    def get(self, url: str, *, form: dict | None = None) -> RawPage:
        response = self.get_response(url, form=form)
        if "charset" not in response.headers.get("Content-Type", "").lower():
            response.encoding = "utf-8"
        return RawPage(url, response.text, datetime.now(timezone.utc).isoformat())

    def fetch_bytes(self, url: str, max_bytes: int) -> bytes:
        if not self.can_fetch(url):
            raise ValueError(f"robots.txt disallows {url}")
        with self._request(url, stream=True) as response:
            self._check_response(response)
            content = bytearray()
            for chunk in response.iter_content(chunk_size=64 * 1024):
                if len(content) + len(chunk) > max_bytes:
                    raise ValueError("Image exceeds download size limit")
                content.extend(chunk)
            return bytes(content)

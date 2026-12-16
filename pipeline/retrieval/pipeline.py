import logging
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from hashlib import sha1
from pathlib import Path

from . import config, db
from .adapters.base import SiteAdapter
from .http import Fetcher
from .models import PostRef


logger = logging.getLogger(__name__)


def _lastmod(value: str | None) -> datetime | None:
    if not value:
        return None
    if value.endswith("Z"):
        value = value[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    return parsed if parsed.tzinfo is not None else parsed.replace(tzinfo=timezone.utc)


def select_new(
    refs: list[PostRef], known: dict[str, str | None], now: datetime
) -> list[PostRef]:
    cutoff = now - timedelta(days=config.LOOKBACK_DAYS)
    selected: list[tuple[datetime, PostRef]] = []
    for ref in refs:
        current = _lastmod(ref.lastmod)
        if current is None or not cutoff <= current <= now:
            continue
        previous = _lastmod(known.get(ref.url))
        if previous is None or current > previous:
            selected.append((current, ref))
    selected.sort(key=lambda item: item[0], reverse=True)
    return [ref for _, ref in selected]


def run(
    adapter: SiteAdapter,
    fetcher: Fetcher,
    connection: sqlite3.Connection,
    raw_dir: str,
    limit: int | None = None,
) -> int:
    start = time.monotonic()
    now = datetime.now(timezone.utc)
    discovered = 0
    candidates: list[PostRef] = []
    new: list[PostRef] = []
    fetched = parsed = not_post = errors = 0

    try:
        refs = adapter.discover(fetcher)
        discovered = adapter.discovered_count
        candidates = [
            ref for ref in refs if adapter.is_candidate(ref.url) and fetcher.can_fetch(ref.url)
        ]
    except Exception as error:
        url = fetcher.requested_urls[-1] if fetcher.requested_urls else fetcher.sitemap_url
        db.log_error(connection, url, adapter.name, str(error), datetime.now(timezone.utc).isoformat())
        logger.error("Discovery failed at %s: %s", url, error)
        errors += 1
    else:
        known = db.known_posts(connection, adapter.name)
        new = select_new(candidates, known, now)
        logger.info(f"Found {len(new)} new posts.")
        if limit is None:
            limit = config.RUN_LIMIT

        directory = Path(raw_dir) / adapter.name
        for idx, ref in enumerate(new[:limit]):
            logger.info(f"Processing {idx+1}/{len(new[:limit])}: {ref.url}")
            try:
                raw = adapter.load(fetcher, ref)
                fetched += 1
                directory.mkdir(parents=True, exist_ok=True)
                filename = sha1(ref.url.encode("utf-8")).hexdigest() + ".html"
                (directory / filename).write_text(raw.content, encoding="utf-8", newline="")
                post = adapter.parse(raw, ref)
                if post is None:
                    db.upsert_not_post(connection, adapter.name, ref, raw.fetched_at)
                    not_post += 1
                else:
                    db.upsert_post(connection, post)
                    parsed += 1
            except Exception as error:
                db.log_error(
                    connection, ref.url, adapter.name, str(error),
                    datetime.now(timezone.utc).isoformat(),
                )
                logger.error("Failed at %s: %s", ref.url, error)
                errors += 1

    print(
        f"discovered={discovered} candidates={len(candidates)} new={len(new)} "
        f"fetched={fetched} parsed ok={parsed} not_post={not_post} errors={errors} "
        f"seconds={time.monotonic() - start:.1f}"
    )
    return errors

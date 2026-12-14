import argparse
import json
import logging
import shutil
import sqlite3
import sys
from contextlib import closing
from dataclasses import asdict
from datetime import datetime, timezone
from pathlib import Path

from . import config, db
from .adapters import ADAPTERS
from .adapters.base import SiteAdapter
from .http import Fetcher
from .models import PostRef, RawPage
from .pipeline import run, select_new


def _limit(value: str) -> int:
    limit = int(value)
    if limit < 0:
        raise argparse.ArgumentTypeError("limit must be nonnegative")
    return limit


def _smoke(adapter: SiteAdapter, fetcher: Fetcher) -> int:
    suffixes = ("", "-wal", "-shm", "-journal")
    smoke_files = [Path(config.SMOKE_DB_PATH + suffix) for suffix in suffixes]
    protected = [Path(config.DB_PATH + suffix).resolve() for suffix in suffixes]
    protected.append(Path(config.RAW_DIR).resolve())
    smoke_raw = Path(config.SMOKE_RAW_DIR)
    for path in [*smoke_files, smoke_raw]:
        resolved = path.resolve()
        if any(
            resolved == target or resolved in target.parents or target in resolved.parents
            for target in protected
        ):
            raise ValueError(f"Smoke path overlaps normal storage: {path}")
    for path in smoke_files:
        path.unlink(missing_ok=True)
    if smoke_raw.exists():
        shutil.rmtree(smoke_raw)

    with closing(db.init_db(config.SMOKE_DB_PATH)) as connection:
        discovered, candidates, _ = run(
            adapter, fetcher, connection, config.SMOKE_RAW_DIR, config.SMOKE_LIMIT
        )
        rows = db.site_posts(connection, adapter.name)
        ok_posts = [row for row in rows if row["status"] == "ok"]
        for post in rows:
            print(
                f"\nURL: {post['url']}\n"
                f"Title: {post['title'] or ''}\n"
                f"Published raw: {post['published_raw'] or ''}\n"
                f"Published at: {post['published_at'] or ''}\n"
                f"Body length: {len(post['body_text'] or '')}\n"
                f"Images: {len(json.loads(post['image_urls'] or '[]'))}\n"
                f"Links: {len(json.loads(post['outbound_links'] or '[]'))}"
            )

        allowed_urls = {fetcher.robots_url, fetcher.sitemap_url}
        allowed_urls.update(ref.url for ref in candidates)
        known = db.known_posts(connection, adapter.name)
        pending = select_new(candidates, known)
        try:
            structured_empty = db.structured_post_count(connection) == 0
        except sqlite3.OperationalError:
            structured_empty = False

        checks = [
            (discovered > 0, "sitemap returned URLs", "sitemap returned no URLs"),
            (
                all(adapter.is_candidate(ref.url) and fetcher.can_fetch(ref.url) for ref in candidates),
                "all candidate URLs comply with site rules",
                "candidate URL violates site rules",
            ),
            (
                set(fetcher.requested_urls) <= allowed_urls,
                "all requests were for authorized URLs",
                "a request URL was outside the candidate and metadata URLs",
            ),
            (bool(ok_posts), "at least one post parsed", "no post parsed"),
            (
                all(
                    all(post[field] for field in ("title", "body_text", "source_site", "url"))
                    for post in ok_posts
                ),
                "parsed posts have the required fields",
                "a parsed post is missing a required field",
            ),
            (db.error_count(connection) == 0, "no fetch errors", "fetch_errors contains rows"),
            (
                not any(ref.url in known for ref in pending),
                "stored URLs are skipped on rerun",
                "a stored URL would be fetched again",
            ),
            (
                structured_empty,
                "structured_posts exists and is empty",
                "structured_posts is missing or has rows",
            ),
        ]
        print()
        for passed, label, reason in checks:
            print(f"PASS: {label}" if passed else f"FAIL: {reason}")
        return int(not all(passed for passed, _, _ in checks))


def main() -> int:
    parser = argparse.ArgumentParser(description="Retrieve posts into a local staging database.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("list-sites", help="List configured sites")
    run_parser = commands.add_parser("run", help="Fetch, parse, and store posts")
    run_parser.add_argument("--site", required=True, choices=config.SITES)
    run_mode = run_parser.add_mutually_exclusive_group()
    run_mode.add_argument("--limit", type=_limit)
    run_mode.add_argument("--smoke", action="store_true", help="Run against isolated smoke storage")
    parse_parser = commands.add_parser("parse-file", help="Parse saved HTML offline")
    parse_parser.add_argument("--site", required=True, choices=config.SITES)
    parse_parser.add_argument("--url", required=True)
    parse_parser.add_argument("path", type=Path)
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    if args.command == "list-sites":
        for name, settings in config.SITES.items():
            status = "enabled" if settings["enabled"] else "disabled"
            print(f"{name}\t{status}")
        return 0
    if not config.SITES[args.site]["enabled"]:
        parser.error(f"site {args.site!r} is disabled")

    adapter = ADAPTERS[args.site]()
    if args.command == "parse-file":
        try:
            content = args.path.read_text(encoding="utf-8-sig")
        except (OSError, UnicodeError) as error:
            parser.error(str(error))
        raw = RawPage(args.url, content, datetime.now(timezone.utc).isoformat())
        post = adapter.parse(raw, PostRef(args.url))
        print(json.dumps(asdict(post), ensure_ascii=False, indent=2) if post else "not a post")
        return 0

    fetcher = Fetcher(args.site)
    if args.smoke:
        try:
            return _smoke(adapter, fetcher)
        except (OSError, sqlite3.Error, ValueError) as error:
            logging.error("Smoke run failed: %s", error)
            return 1

    with closing(db.init_db(config.DB_PATH)) as connection:
        _, _, errors = run(adapter, fetcher, connection, config.RAW_DIR, args.limit)
    return int(errors > 0)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    raise SystemExit(main())

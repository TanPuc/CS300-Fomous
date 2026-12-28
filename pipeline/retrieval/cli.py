import argparse
import json
import logging
import sys
from contextlib import closing
from dataclasses import asdict
from datetime import datetime, timezone
from pathlib import Path

from . import config, db
from .adapters import ADAPTERS
from .http import Fetcher
from .models import PostRef, RawPage
from .pipeline import run


def _limit(value: str) -> int:
    limit = int(value)
    if limit < 0:
        raise argparse.ArgumentTypeError("limit must be nonnegative")
    return limit


def main() -> int:
    parser = argparse.ArgumentParser(description="Retrieve posts into a local staging database.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("list-sites", help="List configured sites")
    run_parser = commands.add_parser("run", help="Fetch, parse, and store posts")
    run_parser.add_argument(
        "--site", required=True, choices=[*config.SITES, "all"],
        help="Choose one site or 'all' to run every enabled adapter",
    )
    run_parser.add_argument("--limit", type=_limit, help="Maximum posts to fetch per site")
    run_parser.add_argument("--db-url", help="PostgreSQL connection string or SQLite path")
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
    if args.site == "all":
        sites = [
            name for name, settings in config.SITES.items()
            if settings["enabled"] and name in ADAPTERS
        ]
    else:
        if not config.SITES[args.site]["enabled"]:
            parser.error(f"site {args.site!r} is disabled")
        sites = [args.site]

    if args.command == "parse-file":
        adapter = ADAPTERS[args.site]()
        try:
            content = args.path.read_text(encoding="utf-8-sig")
        except (OSError, UnicodeError) as error:
            parser.error(str(error))
        raw = RawPage(args.url, content, datetime.now(timezone.utc).isoformat())
        post = adapter.parse(raw, PostRef(args.url))
        print(json.dumps(asdict(post), ensure_ascii=False, indent=2) if post else "not a post")
        return 0

    target_db = args.db_url or config.DB_PATH
    errors = 0
    with closing(db.init_db(target_db)) as connection:
        for site in sites:
            if args.site == "all":
                print(f"Site: {site}", flush=True)
            errors += run(ADAPTERS[site](), Fetcher(site), connection, config.RAW_DIR, args.limit)
    return int(errors > 0)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    raise SystemExit(main())

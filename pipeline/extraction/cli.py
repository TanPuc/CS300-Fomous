import argparse
import logging
import sqlite3
import sys
from contextlib import closing
from pathlib import Path

from retrieval import db

from . import config
from .pipeline import run


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract events from posts in the staging database.")
    commands = parser.add_subparsers(dest="command", required=True)
    extract = commands.add_parser("extract", help="Classify posts and extract event fields")
    extract.add_argument("--limit", type=int, default=config.EXTRACT_LIMIT)
    extract.add_argument("--dry-run", action="store_true")
    extract.add_argument("--db-url", help="PostgreSQL connection string or SQLite path")
    args = parser.parse_args()
    if args.limit < 0:
        extract.error("--limit must be nonnegative")

    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    target_db = args.db_url or config.DB_PATH
    try:
        connection = db.open_read_only(target_db) if args.dry_run else db.init_db(target_db)
        with closing(connection):
            return run(connection, args.limit, args.dry_run)
    except (OSError, sqlite3.Error) as error:
        logging.error("Staging database %s: %s", target_db, error)
        return 1


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    raise SystemExit(main())

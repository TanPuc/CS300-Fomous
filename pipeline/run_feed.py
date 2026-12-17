import argparse
import json
import logging
import sys
from contextlib import closing
from datetime import datetime, time as dt_time, timedelta
from zoneinfo import ZoneInfo

from extraction import config as ext_config
from extraction import pipeline as extraction_pipeline
from retrieval import config as ret_config
from retrieval import db
from retrieval.adapters import ADAPTERS
from retrieval.http import Fetcher
from retrieval.pipeline import run_with_stats as run_retrieval_with_stats


logger = logging.getLogger(__name__)
CHECKPOINT_WINDOW_MINUTES = 15


def _enabled_sites(site_arg: str) -> list[str]:
    if site_arg == "all":
        return [
            name
            for name, settings in ret_config.SITES.items()
            if settings.get("enabled") and name in ADAPTERS
        ]
    settings = ret_config.SITES.get(site_arg)
    if not settings or not settings.get("enabled"):
        raise ValueError(f"Site {site_arg!r} is disabled or unsupported")
    return [site_arg]


def _update_run_row(
    connection,
    run_id: str | None,
    *,
    status: str | None = None,
    items_fetched: int | None = None,
    events_extracted: int | None = None,
    error_message: str | None = None,
    summary: dict | None = None,
    finished: bool = False,
) -> None:
    if not run_id or not db.is_postgres(connection):
        return
    assignments: list[str] = []
    params: list = []
    if status is not None:
        assignments.append("status = %s")
        params.append(status)
    if items_fetched is not None:
        assignments.append("items_fetched = %s")
        params.append(items_fetched)
    if events_extracted is not None:
        assignments.append("events_extracted = %s")
        params.append(events_extracted)
    if error_message is not None:
        assignments.append("error_message = %s")
        params.append(error_message)
    if summary is not None:
        assignments.append("summary = %s::jsonb")
        params.append(json.dumps(summary, ensure_ascii=False))
    if finished:
        assignments.append("finished_at = now()")
    if not assignments:
        return
    params.append(run_id)
    with connection.transaction():
        with connection.cursor() as cur:
            cur.execute(
                f"UPDATE feed_fetch_runs SET {', '.join(assignments)} WHERE id = %s",
                tuple(params),
            )


def _create_run_row(connection, source_site: str, run_type: str) -> str | None:
    if not db.is_postgres(connection):
        return None
    with connection.transaction():
        with connection.cursor() as cur:
            cur.execute(
                """
                INSERT INTO feed_fetch_runs (source_site, run_type, status)
                VALUES (%s, %s, 'running')
                RETURNING id
                """,
                (source_site, run_type),
            )
            row = cur.fetchone()
            return str(row["id"]) if row else None


def execute_run(
    connection,
    *,
    site: str,
    mode: str,
    limit: int,
    run_id: str | None = None,
) -> int:
    if run_id is None:
        run_id = _create_run_row(connection, site, mode)
    else:
        _update_run_row(connection, run_id, status="running")

    sites = _enabled_sites(site)
    total_fetched = 0
    total_extracted_events = 0
    retrieval_summary: dict[str, dict] = {}
    extraction_summary: dict | None = None

    try:
        if mode in ("full", "retrieve"):
            for site_name in sites:
                adapter = ADAPTERS[site_name]()
                fetcher = Fetcher(site_name)
                stats = run_retrieval_with_stats(
                    adapter,
                    fetcher,
                    connection,
                    ret_config.RAW_DIR,
                    limit=limit,
                    run_id=run_id,
                )
                retrieval_summary[site_name] = stats
                total_fetched += stats["parsed"]
                _update_run_row(connection, run_id, items_fetched=total_fetched)

        if mode in ("full", "extract"):
            extract_site = None if site == "all" else site
            ext_stats = extraction_pipeline.run_with_stats(
                connection,
                limit=limit,
                dry_run=False,
                site=extract_site,
            )
            extraction_summary = ext_stats
            total_extracted_events = ext_stats["events"]
            if ext_stats["aborted"]:
                raise RuntimeError(ext_stats["abort_reason"] or "Extraction aborted")

        _update_run_row(
            connection,
            run_id,
            status="succeeded",
            items_fetched=total_fetched,
            events_extracted=total_extracted_events,
            summary={
                "sites": sites,
                "mode": mode,
                "retrieval": retrieval_summary,
                "extraction": extraction_summary,
            },
            finished=True,
        )
        return 0
    except Exception as error:
        logger.exception("Feed run failed: %s", error)
        _update_run_row(
            connection,
            run_id,
            status="failed",
            items_fetched=total_fetched,
            events_extracted=total_extracted_events,
            error_message=str(error)[:1000],
            summary={
                "sites": sites,
                "mode": mode,
                "retrieval": retrieval_summary,
                "extraction": extraction_summary,
            },
            finished=True,
        )
        return 1


def run_due_checkpoints(connection, limit: int) -> int:
    if not db.is_postgres(connection):
        raise RuntimeError("--run-due-checkpoints requires a PostgreSQL DATABASE_URL")

    zone = ZoneInfo(ret_config.TIMEZONE)
    now_local = datetime.now(zone)
    today = now_local.date()

    with connection.cursor() as cur:
        cur.execute(
            "SELECT id, fetch_time FROM feed_fetch_checkpoints WHERE is_active = true ORDER BY fetch_time"
        )
        checkpoints = cur.fetchall()

    due = []
    for cp in checkpoints:
        raw_time = cp["fetch_time"]
        cp_time = raw_time if isinstance(raw_time, dt_time) else dt_time.fromisoformat(str(raw_time))
        scheduled_dt = datetime.combine(today, cp_time, zone)
        delta = now_local - scheduled_dt
        if timedelta(0) <= delta <= timedelta(minutes=CHECKPOINT_WINDOW_MINUTES):
            due.append((cp["id"], scheduled_dt))

    if not due:
        logger.info("No active checkpoints due in current %d-minute window.", CHECKPOINT_WINDOW_MINUTES)
        return 0

    exit_code = 0
    for site_name in _enabled_sites("all"):
        window_start = due[-1][1]
        with connection.cursor() as cur:
            cur.execute(
                """
                SELECT 1 FROM feed_fetch_runs
                WHERE source_site = %s AND started_at >= %s
                LIMIT 1
                """,
                (site_name, window_start),
            )
            if cur.fetchone():
                logger.info("Checkpoint run already recorded for %s since %s.", site_name, window_start)
                continue
        result = execute_run(connection, site=site_name, mode="full", limit=limit)
        if result != 0:
            exit_code = result
    return exit_code


def main() -> int:
    parser = argparse.ArgumentParser(description="Run retrieval and LLM extraction into PostgreSQL.")
    parser.add_argument("--site", default="all", choices=[*ret_config.SITES.keys(), "all"])
    parser.add_argument("--mode", default="full", choices=["full", "retrieve", "extract"])
    parser.add_argument("--limit", type=int, default=ext_config.EXTRACT_LIMIT)
    parser.add_argument("--run-id", help="Existing feed_fetch_runs UUID to update")
    parser.add_argument("--db-url", help="PostgreSQL connection string (defaults to DATABASE_URL)")
    parser.add_argument("--run-due-checkpoints", action="store_true")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    target = db.resolve_database_url(args.db_url)
    if not target:
        logger.error("Missing DATABASE_URL. Configure .env.local or pass --db-url.")
        return 1

    with closing(db.init_db(target)) as connection:
        if args.run_due_checkpoints:
            return run_due_checkpoints(connection, max(1, args.limit))
        return execute_run(
            connection,
            site=args.site,
            mode=args.mode,
            limit=max(1, args.limit),
            run_id=args.run_id,
        )


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    raise SystemExit(main())

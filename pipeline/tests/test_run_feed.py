from datetime import datetime, time, timedelta
from unittest.mock import MagicMock, call, patch
from zoneinfo import ZoneInfo

import pytest

import run_feed as feed


NOW = datetime(2026, 12, 26, 0, 5, tzinfo=ZoneInfo("Asia/Ho_Chi_Minh"))


def checkpoints(*times):
    connection = MagicMock()
    cursor = connection.cursor.return_value.__enter__.return_value
    cursor.fetchall.return_value = [{"fetch_time": t} for t in times]
    return connection


def test_midnight_window_and_conflicting_claim():
    connection = checkpoints(time(0, 5), time(0, 6), time(23, 49), time(23, 50))
    cursor = connection.cursor.return_value.__enter__.return_value
    cursor.fetchone.side_effect = [{"id": "a"}, None, {"id": "b"}, {"id": "c"}]
    with (
        patch.object(feed, "_enabled_sites", return_value=["math", "phys"]),
        patch.object(feed, "execute_run", side_effect=[1, 0, 0]) as execute,
    ):
        assert feed.run_due_checkpoints(connection, 4, now=NOW) == 1

    query, *claims = cursor.execute.call_args_list
    assert "WHERE is_active" in query.args[0]
    assert all("ON CONFLICT (source_site, scheduled_at) DO NOTHING" in c.args[0] for c in claims)
    assert [c.args[1] for c in claims] == [
        (site, "full", when)
        for when in (NOW - timedelta(minutes=15), NOW)
        for site in ("math", "phys")
    ]
    assert execute.call_args_list == [
        call(connection, site="math", mode="full", limit=4, run_id="a"),
        call(connection, site="math", mode="full", limit=4, run_id="b"),
        call(connection, site="phys", mode="full", limit=4, run_id="c"),
    ]


def test_long_batch_and_schedule_changes():
    connection = checkpoints(time(23, 25))
    with (
        patch.object(feed, "_enabled_sites", return_value=["math"]),
        patch.object(feed, "_create_run_row", return_value="id") as claim,
        patch.object(feed, "execute_run", return_value=0),
    ):
        feed.run_due_checkpoints(connection, 5, now=NOW)
        claim.assert_not_called()
        feed.run_due_checkpoints(connection, 5, now=NOW, since=NOW - timedelta(hours=1))
        feed.run_due_checkpoints(checkpoints(), 5, now=NOW, since=NOW - timedelta(hours=1))
        claim.assert_called_once_with(connection, "math", "full", NOW - timedelta(minutes=40))


def test_scheduler_reconnects_after_failure():
    connection = MagicMock()
    with (
        patch.object(feed.db, "init_db", side_effect=[OSError(), connection]) as connect,
        patch.object(feed, "run_due_checkpoints") as poll,
        patch.object(feed.time, "sleep", side_effect=[None, KeyboardInterrupt]) as sleep,
        pytest.raises(KeyboardInterrupt),
    ):
        feed.run_scheduler("postgresql://test", 3)
    assert connect.call_count == 2
    poll.assert_called_once()
    connection.close.assert_called_once()
    assert sleep.call_args_list == [call(60), call(60)]


def test_full_run_records_site_totals_and_returns_success():
    connection = MagicMock()
    retrieve_stats = {"parsed": 4, "errors": 1}
    extraction_stats = {"events": 2, "aborted": False}
    with (
        patch.object(feed, "_enabled_sites", return_value=["math", "phys"]),
        patch.object(feed, "_create_run_row", return_value="new-run") as create,
        patch.object(feed, "_update_run_row") as update,
        patch.object(feed, "Fetcher") as fetcher,
        patch.object(feed, "run_retrieval_with_stats", return_value=retrieve_stats),
        patch.object(feed.extraction_pipeline, "run_with_stats", return_value=extraction_stats) as extract,
    ):
        assert feed.execute_run(connection, site="all", mode="full", limit=5) == 0

    create.assert_called_once_with(connection, "all", "full")
    assert fetcher.call_args_list == [call("math"), call("phys")]
    extract.assert_called_once_with(connection, limit=5, dry_run=False, site=None)
    assert update.call_args_list == [
        call(connection, "new-run", items_fetched=4),
        call(connection, "new-run", items_fetched=8),
        call(connection, "new-run", status="succeeded", items_fetched=8, events_extracted=2,
             summary={"sites": ["math", "phys"], "mode": "full", "retrieval": {"math": retrieve_stats, "phys": retrieve_stats}, "extraction": extraction_stats},
             finished=True),
    ]


def test_aborted_extraction_finishes_failed_and_preserves_provider_reason():
    connection = MagicMock()
    stats = {"events": 1, "aborted": True, "abort_reason": "Provider unavailable"}
    with (
        patch.object(feed, "_update_run_row") as update,
        patch.object(feed, "run_retrieval_with_stats") as retrieve,
        patch.object(feed.extraction_pipeline, "run_with_stats", return_value=stats) as extract,
    ):
        assert feed.execute_run(connection, site="fbb", mode="extract", limit=1, run_id="queued") == 1

    retrieve.assert_not_called()
    extract.assert_called_once_with(connection, limit=1, dry_run=False, site="fbb")
    assert update.call_args_list[0] == call(connection, "queued", status="running")
    assert update.call_args.kwargs == {
        "status": "failed", "items_fetched": 0, "events_extracted": 1,
        "error_message": "Provider unavailable", "finished": True,
        "summary": {"sites": ["fbb"], "mode": "extract", "retrieval": {}, "extraction": stats},
    }


@pytest.mark.parametrize("args, expected", [
    (["--run-due-checkpoints", "--limit", "0"], "checkpoints"),
    (["--site", "fbb", "--mode", "extract", "--run-id", "queued", "--limit", "0"], "extract"),
])
def test_cli_routes_commands_and_closes_connection(monkeypatch, args, expected):
    target = "postgresql://example.test/staging"
    connection = MagicMock()
    monkeypatch.setattr("sys.argv", ["run_feed", "--db-url", target, *args])
    with (
        patch.object(feed.db, "init_db", return_value=connection),
        patch.object(feed, "run_due_checkpoints", return_value=1) as checkpoints,
        patch.object(feed, "execute_run", return_value=1) as execute,
    ):
        assert feed.main() == 1
    connection.close.assert_called_once()
    if expected == "checkpoints":
        checkpoints.assert_called_once_with(connection, 1)
        execute.assert_not_called()
    else:
        execute.assert_called_once_with(connection, site="fbb", mode="extract", limit=1, run_id="queued")
        checkpoints.assert_not_called()


def test_run_update_binds_counters_and_summary_inside_a_transaction():
    connection = MagicMock()
    cursor = connection.cursor.return_value.__enter__.return_value
    feed._update_run_row(connection, "run-1", status="failed", items_fetched=3, events_extracted=1,
                         error_message="timeout", summary={"sites": ["fbb"]}, finished=True)
    sql, params = cursor.execute.call_args.args
    assert "UPDATE feed_fetch_runs SET" in sql and "finished_at = now()" in sql
    assert params == ("failed", 3, 1, "timeout", '{"sites": ["fbb"]}', "run-1")
    connection.transaction.assert_called_once()

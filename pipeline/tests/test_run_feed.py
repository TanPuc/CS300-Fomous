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

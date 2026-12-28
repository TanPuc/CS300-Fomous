import json
import sys
from contextlib import closing
from dataclasses import replace
from unittest.mock import Mock

import pytest

from extraction import cli, config, llm, pipeline
from retrieval import db


@pytest.fixture(autouse=True)
def use_fake_provider(monkeypatch):
    monkeypatch.setattr(config, "LLM_PROVIDER", "local")
    monkeypatch.setattr(config, "LOCAL_DELAY_SECONDS", 0.0)
    monkeypatch.setattr(config, "USE_IMAGES", False)


def test_process_once_and_keep_non_events(connection, post, model_output, model_reply, monkeypatch, capsys):
    db.upsert_post(connection, post)
    db.upsert_post(connection, replace(post, url=post.url + "/older", published_at=None))
    complete = Mock(side_effect=[model_reply, json.dumps(dict(model_output, is_event=False))])
    monkeypatch.setattr(llm, "complete", complete)
    assert pipeline.run(connection, 20) == 0
    assert complete.call_count == 2
    assert "events=1 non_events=1" in capsys.readouterr().out
    assert sorted(row["is_event"] for row in db.structured_posts(connection)) == [0, 1]
    assert pipeline.run(connection, 20) == 0
    assert complete.call_count == 2
    assert "selected=0" in capsys.readouterr().out


def test_new_prompt_reprocesses_once_and_preserves_description_sections(
    connection, post, model_output, monkeypatch,
):
    db.upsert_post(connection, post)
    description = "Hội thảo dành cho sinh viên.\n\nĐăng ký đến hết ngày 28/12/2026."
    complete = Mock(side_effect=[
        json.dumps(dict(model_output, description="Old summary")),
        json.dumps(dict(model_output, description=description)),
    ])
    monkeypatch.setattr(llm, "complete", complete)
    with monkeypatch.context() as old:
        old.setattr(config, "PROMPT_VERSION", "v1")
        assert pipeline.run(connection, 1) == 0

    assert pipeline.run(connection, 1) == 0
    assert pipeline.run(connection, 1) == 0
    assert complete.call_count == 2
    assert {
        row["prompt_version"]: row["description"] for row in db.structured_posts(connection)
    } == {"v1": "Old summary", config.PROMPT_VERSION: description}


def test_format_retry_exhaustion_continues_and_paces_posts(
    connection, post, model_reply, monkeypatch, capsys,
):
    second = replace(post, url=post.url + "/second", published_at=None)
    for item in (post, second):
        db.upsert_post(connection, item)
    complete = Mock(side_effect=["not json", "{}", model_reply])
    delay = Mock()
    monkeypatch.setattr(llm, "complete", complete)
    monkeypatch.setattr(pipeline.time, "monotonic", lambda: 0)
    monkeypatch.setattr(pipeline.time, "sleep", delay)
    monkeypatch.setattr(config, "LOCAL_DELAY_SECONDS", 5.0)
    assert pipeline.run(connection, 20) == 0
    assert "every required schema key" in complete.call_args_list[1].args[1]
    delay.assert_called_once_with(5.0)
    assert [row["post_url"] for row in db.structured_posts(connection)] == [second.url]
    assert f"error_url={post.url}" in capsys.readouterr().out
    assert [row["url"] for row in db.select_unprocessed_posts(connection, config.PROMPT_VERSION, 20)] == [post.url]


def test_skipped_post_is_retryable_but_title_only_calls_provider(
    connection, post, model_reply, monkeypatch, capsys,
):
    monkeypatch.setattr(config, "USE_IMAGES", True)
    db.upsert_post(connection, replace(post, body_text=""))
    db.upsert_post(connection, replace(post, url=post.url + "/title", published_at=None,
                                        body_text="", image_urls=[]))
    fetcher = Mock()
    prepare = Mock(return_value=[])
    complete = Mock(return_value=model_reply)
    monkeypatch.setattr(pipeline, "Fetcher", fetcher)
    monkeypatch.setattr(pipeline, "prepare_images", prepare)
    monkeypatch.setattr(llm, "complete", complete)
    assert pipeline.run(connection, 20) == 0
    complete.assert_called_once()
    fetcher.assert_called_once_with(post.source_site)
    prepare.assert_called_once()
    assert "skipped_no_content=1" in capsys.readouterr().out
    assert [row["url"] for row in db.select_unprocessed_posts(connection, config.PROMPT_VERSION, 20)] == [post.url]

    prepare.return_value = [("image/jpeg", b"poster")]
    complete.reset_mock()
    assert pipeline.run(connection, 20) == 0
    assert "attached images are posters" in complete.call_args.args[1]
    assert complete.call_args.args[2] == prepare.return_value
    assert "images_used=1 events=1" in capsys.readouterr().out


@pytest.mark.parametrize("failure", [llm.QuotaExceeded, llm.ProviderUnavailable])
def test_abort_preserves_completed_rows_and_reports_summary(
    connection, post, model_reply, monkeypatch, capsys, caplog, failure,
):
    second = replace(post, url=post.url + "/second", published_at="2026-12-06T00:00:00+07:00")
    third = replace(post, url=post.url + "/third", published_at=None)
    for item in (post, second, third):
        db.upsert_post(connection, item)
    complete = Mock(side_effect=[model_reply, failure("provider failure")])
    monkeypatch.setattr(llm, "complete", complete)
    assert pipeline.run(connection, 20) == 1
    assert complete.call_count == 2
    assert [row["post_url"] for row in db.structured_posts(connection)] == [post.url]
    output = capsys.readouterr().out
    assert "selected=3" in output
    assert f"error_url={second.url}" in output
    assert "Extraction aborted: provider failure" in caplog.text


def test_cli_dry_run_uses_read_only_db_and_honors_limit(
    post, tmp_path, model_reply, monkeypatch, capsys,
):
    path = tmp_path / "staging.db"
    with closing(db.init_db(str(path))) as conn:
        db.upsert_post(conn, post)
        db.upsert_post(conn, replace(post, url=post.url + "/second", published_at=None))
    original = path.read_bytes()
    monkeypatch.setattr(config, "DB_PATH", str(path))
    monkeypatch.setattr(sys, "argv", ["extraction", "extract", "--dry-run", "--limit", "1"])
    complete = Mock(return_value=model_reply)
    monkeypatch.setattr(llm, "complete", complete)
    assert cli.main() == 0
    complete.assert_called_once()
    row_json, summary = capsys.readouterr().out.splitlines()
    result = json.loads(row_json)
    assert result["url"] == post.url
    assert result["reason"] == "It announces a seminar."
    assert result["row"]["is_event"] == 1
    assert "selected=1" in summary
    assert path.read_bytes() == original
    with closing(db.open_read_only(path)) as conn:
        assert db.structured_post_count(conn) == 0


def test_cli_dry_run_missing_database_creates_nothing(tmp_path, monkeypatch):
    path = tmp_path / "missing" / "staging.db"
    monkeypatch.setattr(config, "DB_PATH", str(path))
    monkeypatch.setattr(sys, "argv", ["extraction", "extract", "--dry-run"])
    assert cli.main() == 1
    assert not path.parent.exists()

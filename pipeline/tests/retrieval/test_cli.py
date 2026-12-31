import json
from pathlib import Path
from unittest.mock import Mock

import pytest

from retrieval import cli


def test_lists_enabled_and_disabled_sources(monkeypatch, capsys):
    monkeypatch.setattr(cli.config, "SITES", {"math": {"enabled": True}, "fbb": {"enabled": False}})
    monkeypatch.setattr("sys.argv", ["retrieval", "list-sites"])
    assert cli.main() == 0
    assert capsys.readouterr().out.splitlines() == ["math\tenabled", "fbb\tdisabled"]


def test_parses_local_html_without_opening_a_database(monkeypatch, capsys):
    fixture = Path(__file__).resolve().parents[1] / "fixtures" / "fbb-post.html"
    monkeypatch.setattr("sys.argv", ["retrieval", "parse-file", "--site", "fbb", "--url", "https://fbb.hcmus.edu.vn/workshop.html", str(fixture)])
    open_db = Mock()
    monkeypatch.setattr(cli.db, "init_db", open_db)
    assert cli.main() == 0
    result = json.loads(capsys.readouterr().out)
    assert result["title"] == "Hội thảo sinh học"
    assert result["tags"] == ["Sinh học"]
    open_db.assert_not_called()


def test_run_all_ignores_disabled_sites_and_propagates_retrieval_failure(monkeypatch, capsys):
    monkeypatch.setattr(cli.config, "SITES", {"math": {"enabled": True}, "fbb": {"enabled": False}})
    monkeypatch.setattr("sys.argv", ["retrieval", "run", "--site", "all", "--db-url", ":memory:", "--limit", "0"])
    fetcher = Mock()
    runner = Mock(return_value=1)
    connection = Mock()
    monkeypatch.setattr(cli, "Fetcher", fetcher)
    monkeypatch.setattr(cli, "ADAPTERS", {"math": Mock(), "fbb": Mock()})
    monkeypatch.setattr(cli, "run", runner)
    monkeypatch.setattr(cli.db, "init_db", Mock(return_value=connection))
    assert cli.main() == 1
    fetcher.assert_called_once_with("math")
    assert runner.call_args.args[-3:] == (connection, cli.config.RAW_DIR, 0)
    connection.close.assert_called_once()
    assert capsys.readouterr().out.splitlines() == ["Site: math"]


@pytest.mark.parametrize("args, message", [
    (["run", "--site", "math", "--limit", "-1"], "limit must be nonnegative"),
    (["run", "--site", "fbb"], "site 'fbb' is disabled"),
    (["parse-file", "--site", "math", "--url", "https://example.test/a", "missing.html"], "missing.html"),
])
def test_argument_and_input_errors(monkeypatch, capsys, args, message):
    monkeypatch.setattr(cli.config, "SITES", {"math": {"enabled": True}, "fbb": {"enabled": False}})
    monkeypatch.setattr(cli, "ADAPTERS", {"math": Mock()})
    monkeypatch.setattr("sys.argv", ["retrieval", *args])
    with pytest.raises(SystemExit) as failure:
        cli.main()
    assert failure.value.code == 2
    assert message in capsys.readouterr().err

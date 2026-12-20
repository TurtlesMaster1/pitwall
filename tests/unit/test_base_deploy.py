"""Use a temporary installation. Never contact GitHub or the host service manager."""
import shutil
import subprocess
import sys
from pathlib import Path
from unittest.mock import Mock

import pytest

from deploy import base


@pytest.fixture
def installation(monkeypatch, tmp_path):
    def stage(revision, dest):
        dest.mkdir()
        (dest / ".revision").write_text(revision)

    monkeypatch.setattr(base, "ROOT", tmp_path)
    monkeypatch.setattr(base, "service", Mock())
    monkeypatch.setattr(base, "stage", stage)
    monkeypatch.setattr(base, "healthy", Mock())
    monkeypatch.setattr(base, "snapshot", lambda prefix: {"race": {"phase": "race"}, "cars": [{}]})
    stage("old", tmp_path / "app")
    return tmp_path


def test_deploy_once(installation):
    base.deploy("new")
    base.deploy("new")
    assert (installation / "app/.revision").read_text() == "new"
    assert (installation / "app.previous/.revision").read_text() == "old"
    assert [c.args[0] for c in base.service.call_args_list] == ["stop", "start"]


def test_failed_release_is_reverted_and_skipped(installation):
    base.healthy.side_effect = [RuntimeError("bad feed"), None, None]
    with pytest.raises(RuntimeError, match="bad feed"):
        base.deploy("broken")
    assert (installation / "app/.revision").read_text() == "old"
    assert [c.args[0] for c in base.service.call_args_list] == ["stop", "start", "stop", "start"]
    base.deploy("broken")
    assert base.service.call_count == 4
    base.deploy("fixed")
    assert (installation / "app/.revision").read_text() == "fixed"
    assert not (installation / "failed-revision").exists()


def test_grid_check_loads_candidate_and_processes_prior_results(tmp_path):
    script = Path(base.__file__).resolve()
    command = [sys.executable, "-I", script, "--check-divisions"]
    subprocess.run(command, cwd=script.parents[1], check=True)

    # A release can compile and seed a grid but fail on its first promotion.
    race = shutil.copytree(script.parents[1] / "race", tmp_path / "race")
    with (race / "divisions.py").open("a") as f:
        f.write("\ndef advance(*args, **kw): raise TypeError('failed promotion')\n")
    result = subprocess.run(command, cwd=tmp_path, capture_output=True, text=True)
    assert result.returncode != 0 and "failed promotion" in result.stderr


@pytest.mark.parametrize("phase", ["grid", "quali"])
def test_support_phase_changes_while_staging(installation, monkeypatch, phase):
    race = {"race": {"phase": "race"}, "cars": [{}]}
    monkeypatch.setattr(base, "snapshot", Mock(side_effect=[race] * 5 + [{"race": {"phase": phase}}]))
    base.deploy("new")
    base.service.assert_not_called()
    assert (installation / "app/.revision").read_text() == "old"


def test_health_requires_all_feeds_and_a_moving_clock(monkeypatch):
    snapshot = Mock(side_effect=[{"cars": [{}], "phase": "race", "t": t}
                                 for t in (1, 1, 2) for _ in range(4)])
    monkeypatch.setattr(base, "snapshot", snapshot)
    monkeypatch.setattr(base.time, "sleep", lambda seconds: None)
    base.healthy()
    assert [c.args[0] for c in snapshot.call_args_list] == ["", "/race-b", "/f3", "/practice"] * 3


def test_moving_clock_alone_cannot_confirm_an_empty_race(monkeypatch):
    ticks = []

    def snapshot(prefix):
        if not prefix:
            ticks.append(len(ticks) + 1)
        empty = prefix == "/practice" or (not prefix and ticks[-1] == 2)
        return {"cars": [] if empty else [{}], "phase": "race", "t": ticks[-1]}

    monkeypatch.setattr(base, "snapshot", snapshot)
    monkeypatch.setattr(base.time, "sleep", lambda seconds: None)
    base.healthy()
    assert ticks == [1, 2, 3, 4]  # two good samples after F1 regained its cars


@pytest.mark.parametrize("phase", ["break", "overnight", "results"])
def test_idle_clock_does_not_trigger_rollback(monkeypatch, phase):
    snapshot = Mock(side_effect=[{"cars": [], "phase": phase, "t": 0}] * 8)
    monkeypatch.setattr(base, "snapshot", snapshot)
    monkeypatch.setattr(base.time, "sleep", lambda seconds: None)
    base.healthy()
    assert snapshot.call_count == 8

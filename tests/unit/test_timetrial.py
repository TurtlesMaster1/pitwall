"""Time trial: weekly tracks per type, a solo run per team, the fastest valid lap ranked (race/timetrial.py)."""
import datetime as dt
import os

import pytest

import server as S
from race import timetrial as TT
from race.schedule import TZ

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def pacific(*a):
    return dt.datetime(*a, tzinfo=TZ).timestamp()


def test_week_turns_over_at_monday_midnight_pacific():
    sun = pacific(2026, 12, 20, 23, 59)
    mon = pacific(2026, 12, 21, 0, 1)
    assert TT.week_of(sun) == "2026-W51" and TT.week_of(mon) == "2026-W52"
    assert TT.resets_at(sun) == pacific(2026, 12, 21) and TT.resets_at(mon) == pacific(2026, 12, 28)


def test_board_keeps_each_teams_best_lap_fastest_first(tmp_path):
    d = str(tmp_path)
    assert TT.record(d, "2026-W51", "power", "alice", 62.5, at=1)
    assert TT.record(d, "2026-W51", "power", "bob", 61.9, at=2)
    assert not TT.record(d, "2026-W51", "power", "alice", 63.0, at=3)   # slower: the old time stays
    assert not TT.record(d, "2026-W51", "power", "alice", 62.5, at=4)   # matching it isn't an improvement
    rows = TT.ranked(TT.load_board(d, "2026-W51"), "power")
    assert [(r["pos"], r["team"], r["time"], r["gap"]) for r in rows] == [(1, "bob", 61.9, 0.0), (2, "alice", 62.5, 0.6)]
    assert TT.record(d, "2026-W51", "power", "alice", 61.9, at=5)
    assert [r["team"] for r in TT.ranked(TT.load_board(d, "2026-W51"), "power")] == ["bob", "alice"]   # tie: set first wins
    assert TT.ranked(TT.load_board(d, "2026-W52"), "power") == []      # a new week starts empty


def test_one_queued_run_per_team(tmp_path, monkeypatch):
    monkeypatch.setattr(S, "TT_DIR", str(tmp_path))
    monkeypatch.setattr(S, "TT_JOBS", type(S.TT_JOBS)())
    monkeypatch.setattr(S, "TT_STATE", {"running": None})
    monkeypatch.setattr(S, "TT_QUEUE_MAX", 2)
    assert S.tt_submit("alice", "power", "def drive(s):\n    return {}\n") is None
    assert "already" in S.tt_submit("alice", "flowing", "x = 1\n")
    assert S.tt_submit("bob", "flowing", "x = 1\n") is None
    assert "full" in S.tt_submit("carol", "flowing", "x = 1\n")
    v = S.tt_view("bob")
    assert v["queue"] == 2 and v["me"]["queued"] == 2 and [t["type"] for t in v["tracks"]] == list(TT.TYPES)
    with open(os.path.join(str(tmp_path), "bots", "alice.py")) as f:
        assert "def drive" in f.read()


@pytest.mark.process
def test_a_run_drives_the_weeks_track_alone_and_times_valid_laps(tmp_path, monkeypatch):
    monkeypatch.setattr(S, "TT_DIR", str(tmp_path))
    res = S.tt_child("run", "2026-W51", "flowing", "tester", os.path.join(ROOT, "examples", "template.py"))
    assert res.get("error") is None, res
    assert len(res["laps"]) == TT.LAPS and res["time"] == min(t for t in res["laps"] if t is not None)
    assert 40 < res["time"] < 120
    info = TT.track_info(str(tmp_path), "2026-W51", "flowing")
    assert info["name"] == res["track"] and len(info["outline"]) > 50

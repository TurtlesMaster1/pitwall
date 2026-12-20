"""F1, F2 and F3 qualify separately: who runs where, when the session may start, and how the times come back."""
import json
import tempfile
import types

import server as S
from race.director import DIVISION_CALL_S, DIVISION_QUALI_WAIT_S, DIVISION_RACE_WAIT_S, QUALI_RUNOFF_S, Director
from race.store import Store
from race.support import SupportDirector
from tests.sim.test_race_weekend import FakeClock, build_teams

TEAMS = ("ace", "bee", "cat", "dog")


def weekend(tmp, levels=None, hooks=True):
    """A director in the break before its first session, with one team per name. Returns (director, clock, calls)."""
    S.set_world()
    S.SIM.__init__()
    S.EVENTS.clear()
    clock = S.SIM.clock = FakeClock(1_000_000.0)
    if levels:
        with open(tmp + "/divisions.json", "w") as f:
            json.dump({"race_id": "r0", "teams": levels, "pending": [{"id": "r0", "tiers": sorted(set(levels.values()))}],
                       "changes": {}}, f)
    d = Director(S, tmp, laps_total=3, quali_s=60.0, grid_s=10.0)
    d.divisions, d.division = True, "F1"
    calls = {"quali": [], "grid": [], "times": {}, "racing": False}
    if hooks:
        d.on_quali = lambda out, cars: calls["quali"].append((out, sorted(c.name for c in cars)))
        d.on_dnq = lambda out, cars: calls["grid"].append(out)
        d.on_division_times = lambda: calls["times"]
        d.on_divisions_racing = lambda: calls["racing"]
    S.SIM.director = d
    build_teams([("v2_template", name) for name in TEAMS])
    d.phase = "break"
    d.boot_park_at = 0.0
    d.slot = {"race_id": "r1", "type": "classic", "classic": True, "quali_at": clock.t, "reveal_at": clock.t}
    d.revealed = d.announced = "r1"
    d.schedule = type("Once", (), {"next_slot": lambda self, now: None, "is_overnight": lambda self, now: False})()
    return d, clock, calls


def results(tmp, tier, owners):
    rows = [dict(owner=o, car=o + "#1", pos=i + 1, classified=True) for i, o in enumerate(owners)]
    Store(tmp + ("", "/support", "/f3")[tier - 1]).save_race("r0", "results", {"rows": rows})


def test_each_division_qualifies_alone():
    tmp = tempfile.mkdtemp()
    d, clock, calls = weekend(tmp, dict(ace=1, bee=1, cat=2, dog=3))
    d.update()
    assert d.phase == "quali" and d.split_quali
    assert set(S.SIM.cars) == {"ace#1", "bee#1"}                 # only F1's #1 cars share this track
    out, cars = calls["quali"][0]
    assert out == ["cat", "dog"] and {"cat#1", "cat#2", "dog#1"} <= set(cars)
    assert not calls["grid"]                                     # the race job comes later, with the grid


def test_last_race_moves_teams_before_qualifying(monkeypatch):
    monkeypatch.setattr("race.director.RACE_TEAMS", 1)
    tmp = tempfile.mkdtemp()
    for tier, owners in ((1, ["ace"]), (2, ["cat"]), (3, [])):
        results(tmp, tier, owners)
    d, clock, calls = weekend(tmp, dict(ace=1, cat=2, bee=3, dog=3))
    d.update()
    assert d.levels["cat"] == 1 and d.levels["ace"] == 2         # cat's podium takes the seat in this very session
    assert set(S.SIM.cars) == {"cat#1"}
    moves = [e["text"] for e in S.EVENTS if " moves to F" in e["text"]]
    assert sorted(moves) == ["ace moves to F2", "cat moves to F1"]


def test_grids_use_every_divisions_times():
    tmp = tempfile.mkdtemp()
    d, clock, calls = weekend(tmp, dict(ace=1, bee=1, cat=2, dog=2))
    d.update()
    d.quali = {"ace#1": 61.0, "bee#1": 60.0}
    calls["times"] = None                                        # F2 is still on its last laps
    clock.t += 61.0
    d.update()
    assert d.phase == "quali" and d.quali_end is not None
    calls["times"] = {"dog#1": 62.0, "cat#1": 63.0}
    d.update()
    assert d.phase == "grid"
    assert calls["grid"] == [["dog", "cat"]]                     # in F2's own qualifying order
    q = d.store.load_race("r1", "quali")
    assert [g["owner"] for g in q["grid"]] == ["bee"] * 3 + ["ace"] * 3
    assert q["times"]["dog#1"] == 62.0 and q["dnq"] == ["dog", "cat"]


def test_a_silent_division_does_not_block_the_grid():
    tmp = tempfile.mkdtemp()
    d, clock, calls = weekend(tmp, dict(ace=1, bee=1, cat=2, dog=3))
    d.update()
    calls["times"] = None
    clock.t += 61.0
    d.update()
    S.SIM.t += QUALI_RUNOFF_S + DIVISION_QUALI_WAIT_S - 1.0
    d.update()
    assert d.phase == "quali"
    S.SIM.t += 2.0
    d.update()
    assert d.phase == "grid" and calls["grid"] == [["cat", "dog"]]


def test_qualifying_waits_for_the_other_races():
    tmp = tempfile.mkdtemp()
    d, clock, calls = weekend(tmp, dict(ace=1, bee=1, cat=2, dog=3))
    calls["racing"] = True
    d.update()
    assert d.phase == "break"
    clock.t += DIVISION_RACE_WAIT_S - 1.0
    d.update()
    assert d.phase == "break"
    clock.t += 2.0                                               # ...but not forever
    d.update()
    assert d.phase == "quali"


def test_a_late_race_is_called_and_still_promotes(monkeypatch):
    """F3 outlasts the wait: it is called, and qualifying starts on its result, so F2's podium isn't held back a round."""
    monkeypatch.setattr("race.director.RACE_TEAMS", 1)
    tmp = tempfile.mkdtemp()
    results(tmp, 1, ["ace"])
    results(tmp, 2, ["cat"])
    d, clock, calls = weekend(tmp, dict(ace=1, cat=2, bee=3, dog=3))
    called = []
    d.on_call_divisions = lambda: called.append(clock.t)
    calls["racing"] = True
    clock.t += DIVISION_RACE_WAIT_S - 1.0
    d.update()
    assert not called
    clock.t += 2.0
    d.update()
    d.update()
    assert len(called) == 1 and d.phase == "break"               # called once; its result isn't in yet
    results(tmp, 3, ["bee", "dog"])
    calls["racing"] = False
    d.update()
    assert d.phase == "quali"
    assert d.levels["cat"] == 1 and d.levels["ace"] == 2


def test_a_race_that_ignores_the_call_does_not_block_qualifying():
    tmp = tempfile.mkdtemp()
    d, clock, calls = weekend(tmp, dict(ace=1, bee=1, cat=2, dog=3))
    d.on_call_divisions = lambda: None
    calls["racing"] = True
    clock.t += DIVISION_RACE_WAIT_S + DIVISION_CALL_S - 1.0
    d.update()
    assert d.phase == "break"
    clock.t += 2.0
    d.update()
    assert d.phase == "quali"


def test_only_races_still_running_are_called(monkeypatch, tmp_path):
    for name, tier in (("SUPPORT_DIR", "f2"), ("F3_DIR", "f3")):
        (tmp_path / tier).mkdir()
        monkeypatch.setattr(S, name, str(tmp_path / tier))
    monkeypatch.setattr(S, "RB_LIVE", dict(phase="results", job="r0-grid-1"))
    monkeypatch.setattr(S, "F3_LIVE", dict(phase="race", job="r0-grid-2"))
    S.call_divisions()
    assert not (tmp_path / "f2" / "call.json").exists()
    assert json.loads((tmp_path / "f3" / "call.json").read_text()) == {"job": "r0-grid-2"}


def test_first_session_is_shared_and_seeds_the_divisions(monkeypatch):
    monkeypatch.setattr("race.director.RACE_TEAMS", 1)
    tmp = tempfile.mkdtemp()
    d, clock, calls = weekend(tmp)
    d.update()
    assert d.phase == "quali" and not d.split_quali and not calls["quali"]
    assert set(S.SIM.cars) == {name + "#1" for name in TEAMS}
    d.quali = {"dog#1": 60.0, "cat#1": 61.0, "bee#1": 62.0, "ace#1": 63.0}
    clock.t += 61.0
    d.update()
    assert d.phase == "grid" and d.levels == dict(dog=1, cat=2, bee=3, ace=3)


def test_uploads_reach_a_division_that_is_qualifying():
    live = dict(phase="quali", lineup=["cat"])
    assert S.rb_teams(live) == {"cat"}


def test_division_times_wait_for_this_job(monkeypatch):
    monkeypatch.setattr(S, "QUALI_JOBS", {2: "r1-quali-5", 3: "r1-quali-6"})
    f2, f3 = dict(job="r1-quali-5", quali_done=True, quali={"cat#1": 62.0}), dict(job="r0-grid-1", quali_done=False)
    monkeypatch.setattr(S, "RB_LIVE", f2)
    monkeypatch.setattr(S, "F3_LIVE", f3)
    assert S.division_times() is None                            # F3's server hasn't picked its job up yet
    f3.update(job="r1-quali-6", quali_done=True, quali={"dog#1": 64.0})
    assert S.division_times() == {"cat#1": 62.0, "dog#1": 64.0}


def test_new_team_gets_its_setup_in_its_division():
    """The race server sends setups with the job. A team whose bot wasn't up yet has none: its bot answers here."""
    tmp = tempfile.mkdtemp()
    weekend(tmp)
    d = S.SIM.director = SupportDirector(S, tmp, tmp, laps_total=3)
    sent = dict(downforce=6, drag=4, battery=4, tyres=5, weight=5)
    answer = dict(downforce=4, drag=6, battery=4, tyres=5, weight=5)
    d.job, d.phase, d.lineup = {"setups": {"cat#1": sent}}, "quali", ["cat", "dog"]
    d.no_setup = {"dog#1"}
    d.quali_s, d.t_phase = 60.0, S.SIM.clock()
    cat, dog = S.SIM.cars["cat#1"], S.SIM.cars["dog#1"]
    for c in (cat, dog):
        c.worker = types.SimpleNamespace(api=c.api, host=types.SimpleNamespace(setups={}), stop=lambda: None)
        d.apply_setup(c)
    assert cat.setup == sent and dog.setup != answer
    assert d.setup_open("dog") and not d.setup_open("cat")
    dog.worker.host.setups["dog#1"] = answer
    d.update()
    assert dog.setup == answer and cat.setup == sent
    dog.worker.host.setups["dog#1"] = sent                       # locked from here on
    d.update()
    assert dog.setup == answer and not d.setup_open("dog")

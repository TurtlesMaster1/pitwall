"""The support sim can tick before the script scanner restores the cars."""
from types import SimpleNamespace
from unittest.mock import Mock

from race.support import SupportDirector


def restored_race(tmp_path):
    sim = SimpleNamespace(t=0, clock=lambda: 3100, cars={})
    server = SimpleNamespace(SIM=sim, set_world=Mock(), Timing=Mock(), L=4000, event=Mock())
    director = SupportDirector(server, str(tmp_path), str(tmp_path))
    director.make_track = Mock()
    director.results = Mock()
    director.checkpoint = Mock()
    director.restore({
        "job_id": "job", "phase": "race", "slot": {"race_id": "2026-12-16-2100", "quali_at": 50},
        "t_phase": 100, "race_elapsed": 2998, "saved_at": 3098,
        "order": [{"owner": "alpha"}, {"owner": "bravo"}],
    }, {"id": "job", "lineup": ["alpha", "bravo"]})
    return director


def test_rejoin_preserves_checkpoint_until_teams_return(tmp_path):
    d = restored_race(tmp_path)
    d.update()
    d.results.assert_not_called()
    d.checkpoint.assert_not_called()
    d.S.SIM.cars["alpha#1"] = SimpleNamespace(owner="alpha", ers_cap=1)
    d.update()
    d.checkpoint.assert_not_called()
    d.S.SIM.cars["bravo#1"] = SimpleNamespace(owner="bravo", ers_cap=1)
    d.update()
    d.checkpoint.assert_called_once()
    d.results.assert_not_called()
    assert d.t_phase == 100


def test_missing_scripts_still_end_empty_race(tmp_path):
    d = restored_race(tmp_path)
    d.S.SIM.clock = lambda: 3161
    d.update()
    d.results.assert_called_once()


def test_only_a_call_for_this_race_ends_it(tmp_path):
    d = restored_race(tmp_path)
    d.check_call(None)
    d.check_call({"job": "older"})
    d.results.assert_not_called()
    d.check_call({"job": "job"})
    d.results.assert_called_once()

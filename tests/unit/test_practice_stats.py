"""Practice: a new track wipes every saved lap time, also those of players who weren't on track at the switch."""
import json
import os

import server as S


def test_track_switch_forgets_absent_players_times(tmp_path, monkeypatch):
    monkeypatch.setattr(S, "DATA_DIR", str(tmp_path))
    monkeypatch.setattr(S, "STATS_FILE", str(tmp_path / "stats.json"))
    monkeypatch.setattr(S, "PRACTICE_ON_TRACK", {})
    S.set_world()
    S.STATS.clear()
    S.STATS["away#1"] = {"laps": 30, "best": 48.167, "last": 48.9, "stops": 0, "collisions": 0, "dist": 1.0}
    from trackgen import generate
    t = generate(1234)
    with open(os.path.join(str(tmp_path), S.PRACTICE_TRACK), "w") as f:
        json.dump({"race_id": "2026-12-14-0900", "id": t.id, "name": "Test Ring", "pts": t.pts, "meta": t.meta}, f)
    try:
        S.practice_load_track()
        assert S.PRACTICE_ON_TRACK.get("name") == "Test Ring"
        assert "away#1" not in S.STATS
        with open(S.STATS_FILE) as f:
            assert json.load(f) == {}
    finally:
        S.STATS.clear()
        S.set_world()

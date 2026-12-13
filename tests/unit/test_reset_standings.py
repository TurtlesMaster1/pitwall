from race.reset_standings import reset
from race.store import Store


def test_reset_both_series_preserves_history_and_scores_next_race(tmp_path):
    stores = [Store(tmp_path), Store(tmp_path / "support")]
    rows = [{"owner": "a", "car": "a#1", "points": 25, "pos": 1}]
    for store in stores:
        for rid in ("2026-11-30-1200", "2026-12-01-1200"):
            store.save_race(rid, "results", {"race_id": rid, "rows": rows})
            store.rebuild(rid[:7])
    reset(tmp_path)
    for store in stores:
        assert len(store.results()) == 2
        assert store.alltime()["drivers"] == []
        assert store.season("2026-11")["constructors"] == []
        assert store.season("2026-12")["drivers"] == []
        rid = "2026-12-02-1200"
        store.save_race(rid, "results", {"race_id": rid, "rows": rows})
        assert store.rebuild("2026-12")["races"] == [rid]
        assert store.alltime()["constructors"][0]["points"] == 25

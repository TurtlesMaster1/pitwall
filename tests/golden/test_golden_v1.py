"""v1 must not move: every example bot's trajectory is bit-for-bit what the pre-v2 sim produced."""
import json

import pytest

from tests.golden.scenarios import SCENARIOS, run, path_for


@pytest.mark.golden
@pytest.mark.parametrize("name", sorted(SCENARIOS))
def test_trajectory_matches_baseline(name, monkeypatch):
    if name == "pit_once":
        # The original v1 recording predates the inner waiting lane (d74ef2d).
        # Zero extra metres restores that exact approach curve for this replay.
        import track
        monkeypatch.setattr(track, "BOX_QUEUE_M", 0.0)
    check_trajectory(name)


def check_trajectory(name, expected_hash=None):
    want = json.load(open(path_for(name)))
    got = run(name)
    assert got["geom_sha256"] == want["geom_sha256"], "Classic track geometry changed"
    assert got["cars"] == want["cars"]
    assert got["trajectory_sha256"] == (expected_hash or want["trajectory_sha256"])


@pytest.mark.golden
def test_current_service_lane_trajectory():
    # Stock geometry. Only the pit approach changed. Keep all original lap,
    # finish, collision, pit count and geometry assertions for both versions.
    check_trajectory("pit_once", "95569abe48fb69bc33c0e6a087a2b67342f71235e58d6497893ecbe28b562432")

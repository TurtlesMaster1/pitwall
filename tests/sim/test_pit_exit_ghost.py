"""A car rejoining from the pit lane stays a ghost for a moment, even with nobody around."""
import server as S
from tests.sim.race_tools import grid, run_until


def test_pit_exit_ghost_window():
    try:
        (c,) = grid(S, [("v2_template", "rookie")])
        assert run_until(S, lambda: c.status == "track", 60)
        out = S.SIM.t
        assert c.ghost and c.exit_ghost > 0
        assert run_until(S, lambda: not c.ghost, out + 10)
        assert S.SIM.t - out >= S.PIT_EXIT_GHOST_S - 1e-6
    finally:
        S.SIM.__init__()

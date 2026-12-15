"""Double-stacked cars leave the fast lane open."""
import pytest
import server as S
from tests.sim.test_quali_cut_team_box import fresh, team_cars


def _setup_double_stack(api):
    fresh(api)
    team_cars(3, api)
    S.SIM.rules, S.SIM.phase = "race", "race"
    S.SIM.start_at = 0.0
    for c in S.SIM.cars.values():
        c.status = "track"
    a1, a2 = S.SIM.cars["t00#1"], S.SIM.cars["t00#2"]
    b1 = S.SIM.cars["t01#1"]
    c1 = S.SIM.cars["t02#1"]
    bu = S.track.box_u(a1.slot)
    a1.status, a1.pit_u, a1.pit_v, a1.box_timer, a1.service_left = "boxed", bu, 0.0, 4.0, 4.0
    a1.release = "auto"
    a2.status, a2.pit_u, a2.pit_v = "pit_in", bu - 45.0, 15.0
    b1.status, b1.pit_u, b1.pit_v = "pit_in", bu - 65.0, 15.0
    c1.status, c1.pit_u, c1.pit_v = "pit_out", bu - 25.0, 15.0
    return bu, a1, a2, b1, c1


def test_single_boxed_car_does_not_block_lane():
    fresh(1)
    team_cars(2, 1)
    S.SIM.rules, S.SIM.phase = "race", "race"
    S.SIM.start_at = 0.0
    for c in S.SIM.cars.values():
        c.status = "track"
    a1, b1 = S.SIM.cars["t00#1"], S.SIM.cars["t01#1"]
    bu = S.track.box_u(a1.slot)
    a1.status, a1.pit_u, a1.pit_v = "boxed", bu, 0.0
    b1.status, b1.pit_u, b1.pit_v = "pit_out", bu - 20.0, 15.0
    assert S.SIM.lane_ahead(b1) is None


@pytest.mark.parametrize("api", [1, 2, 3])
def test_double_stack_leaves_fast_lane_open(api):
    bu, first, second, following, passing = _setup_double_stack(api)
    assert S.SIM.lane_ahead(following) == second.pit_u
    second.pit_u = bu - S.BOX_QUEUE_M
    second.pit_v = 0.0
    passing.pit_u = bu - 35
    assert S.SIM.lane_ahead(following) == passing.pit_u
    assert S.SIM.lane_ahead(passing) is None
    assert S.track.pit_offset(second.pit_u, bu) == S.track.pit_offset(bu, bu)
    assert S.track.pit_offset(second.pit_u, bu) != S.track.pit_offset(second.pit_u)
    for _ in range(3 * S.PHYS_HZ):
        for car in (first, second, passing):
            car.throttle, car.brake = 0.6, 0.0
            car.step_pit(1.0 / S.PHYS_HZ)
    assert first.status == "boxed"
    assert second.pit_u == bu - S.BOX_QUEUE_M
    assert passing.pit_u > bu


@pytest.mark.parametrize("api", [1, 2, 3])
def test_following_car_passes_once_teammate_pulls_in(api):
    bu, first, second, following, passing = _setup_double_stack(api)
    passing.status = "track"
    first.box_timer = first.service_left = 12.0
    for _ in range(7 * S.PHYS_HZ):
        for car in (first, second, following):
            car.throttle, car.brake = 0.6, 0.0
            car.step_pit(1.0 / S.PHYS_HZ)
    assert first.status == "boxed"
    assert second.pit_u == pytest.approx(bu - S.BOX_QUEUE_M)
    assert following.pit_u > bu

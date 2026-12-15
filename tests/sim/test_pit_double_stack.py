"""When 2+ cars of the same team pit at the same time (pit_in / boxed), all other cars behind them
in the pit lane cannot get past and must queue single-file until the double-stack clears."""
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


def test_double_stack_blocks_cars_behind_v1():
    bu, a1, a2, b1, c1 = _setup_double_stack(1)
    cars = (a1, a2, b1, c1)
    gap = S.V2["pit_queue_gap"]
    dt = 1.0 / S.PHYS_HZ
    for _ in range(int(3.5 / dt)):
        for c in cars:
            c.step_pit(dt)
        assert a1.status == "boxed"
        assert c1.pit_u <= bu - gap + 0.5, (c1.pit_u, bu)
        assert a2.pit_u <= c1.pit_u - gap + 0.5, (a2.pit_u, c1.pit_u)
        assert b1.pit_u <= a2.pit_u - gap + 0.5, (b1.pit_u, a2.pit_u)

    for _ in range(int(70.0 / dt)):
        for c in cars:
            if c.status != "track":
                c.step_pit(dt)
    assert all(c.status == "track" for c in cars), [(c.name, c.status, c.pit_u) for c in cars]


def test_double_stack_blocks_cars_behind_v2():
    bu, a1, a2, b1, c1 = _setup_double_stack(2)
    cars = (a1, a2, b1, c1)
    gap = S.V2["pit_queue_gap"]
    dt = 1.0 / S.PHYS_HZ
    for _ in range(int(3.5 / dt)):
        for c in (a2, b1, c1):
            c.throttle, c.brake = 0.6, 0.0
        for c in cars:
            c.step_pit(dt)
        assert a1.status == "boxed"
        assert c1.pit_u <= bu - gap + 0.5, (c1.pit_u, bu)
        assert a2.pit_u <= c1.pit_u - gap + 0.5, (a2.pit_u, c1.pit_u)
        assert b1.pit_u <= a2.pit_u - gap + 0.5, (b1.pit_u, a2.pit_u)


def test_v1_car_at_speed_cannot_cross_a_new_double_stack():
    for status in ("pit_in", "pit_out"):
        bu, _, _, _, car = _setup_double_stack(1)
        stop = bu - S.V2["pit_queue_gap"]
        car.status, car.pit_u, car.pit_v = status, stop - 0.1, 22.0
        for _ in range(S.PHYS_HZ):
            car.step_pit(1.0 / S.PHYS_HZ)
            assert car.pit_u <= stop + 1e-6
        assert car.pit_v == 0.0

"""Track limits in a race: all four wheels past the white line = +5 s, once per excursion."""
import math

import pytest

import server as S
from tests.sim.race_tools import grid, run_until


def _car_on_track(rules="race"):
    cars = grid(S, [("template", "a")], rules=rules)
    car = cars[0]
    assert run_until(S, lambda: car.status == "track" and car.speed > 10, 60)
    S.SIM.phase = "race"
    return car


def _place(car, lat, yaw=0.0):
    """Put the car at this lateral offset on the current track point, yawed relative to the track."""
    x, y, hd = S.track.point_at(car.s, lat)
    car.x, car.y, car.h = x, y, hd + yaw
    car.idx, car.s, car.lat = S.track.project(x, y, car.idx, 25)


def _tick(car, n=1):
    for _ in range(n):
        S.SIM.track_limits([car], 1.0 / S.PHYS_HZ)


def test_wheel_positions_follow_heading():
    car = _car_on_track()
    _place(car, 0.0)
    w = sorted(car.wheels_lat())
    assert math.isclose(w[0], -S.TL_WHEEL_Y, abs_tol=0.05) and math.isclose(w[-1], S.TL_WHEEL_Y, abs_tol=0.05)
    _place(car, 0.0, yaw=math.pi / 2)    # sideways: the axles now sit across the track
    w = sorted(car.wheels_lat())
    assert math.isclose(w[0], -S.TL_WHEEL_X, abs_tol=0.1) and math.isclose(w[-1], S.TL_WHEEL_X, abs_tol=0.1)


def test_kerb_with_two_wheels_is_fine_four_wheels_off_is_five_seconds():
    car = _car_on_track()
    _place(car, 8.0)                     # inner wheels still on the asphalt side of the line
    _tick(car, 5)
    assert not car.off_track and car.penalty == 0.0
    _place(car, -9.2)
    _tick(car)
    assert car.off_track and car.track_limits == 1 and car.penalty == 5.0
    assert any(e.get("kind") == "penalty" and "track limits" in e.get("text", "") for e in S.EVENTS)


@pytest.mark.parametrize("segment,offset,yaw,off", [
    (819, -8.574, 4, False),  # front left still overlaps the road by 8.6 cm
    (820,  8.674, -4, True),  # front right clears the line by 6.9 cm
])
def test_classic_corner_uses_the_edge_at_each_wheel(segment, offset, yaw, off):
    car = _car_on_track()
    car.idx = segment
    car.s = S.track.s[segment] + 0.75 * S.track.ds[segment]
    _place(car, offset, math.radians(yaw))
    _tick(car)
    assert car.off_track is off
    assert car.penalty == (5.0 if off else 0.0)


@pytest.mark.parametrize("yaw,limit", [(0, 8.5), (math.pi / 2, 9.3)])
def test_last_tyre_touching_either_line_is_legal(yaw, limit):
    car = _car_on_track()
    # Sideways, the tread runs parallel to the line so adds no lateral reach.
    for side in (-1, 1):
        for delta, off in [(-0.001, False), (0, False), (0.001, True)]:
            car.s = S.track.length - 100
            car.idx = S.track.idx_at(car.s)
            _place(car, side * (limit + delta), yaw)
            assert car.four_wheels_off() is off


def test_contact_across_finish_line_seam():
    t = S.track
    for side, edge in ((1, t.left), (-1, t.right)):
        # A wheel just behind the finish while the car's centre is past it.
        x, y = ((a + b) / 2 for a, b in zip(edge[-1], edge[0]))
        assert t.touches_road(x, y, x, y + side * 0.4, 0)
        assert not t.touches_road(x, y + side * 0.001, x, y + side * 0.401, 0)


def test_one_penalty_per_excursion():
    car = _car_on_track()
    _place(car, 9.5)
    _tick(car, 100)                      # 5 s sitting on the grass: still one penalty
    assert car.track_limits == 1 and car.penalty == 5.0
    _place(car, 6.0)
    _tick(car, int(0.5 * S.PHYS_HZ))     # back for half a second only
    _place(car, 9.5)
    _tick(car)
    assert car.track_limits == 1
    _place(car, 6.0)
    _tick(car, int(1.2 * S.PHYS_HZ))     # properly back on track
    _place(car, 9.5)
    _tick(car)
    assert car.track_limits == 2 and car.penalty == 10.0


def test_no_penalty_outside_a_race():
    car = _car_on_track(rules="practice")
    S.SIM.phase = "race"
    _place(car, 9.5)
    _tick(car)
    assert car.off_track and car.penalty == 0.0 and car.track_limits == 0


def test_bot_state_shows_track_limits():
    car = _car_on_track()
    _place(car, 9.5)
    _tick(car)
    x2 = S.SIM.v2_extras([car])
    me = x2["cars"][str(car.id)] if "cars" in x2 else x2[str(car.id)]
    assert me["track_limits"] == 1 and me["off_track"] is True and me["penalty_s"] == 5.0
    assert S.V2["track_limits_penalty_s"] == 5.0          # v2 bots see the number in state["rules"]


def test_telemetry_records_where_the_penalty_was_and_the_laps():
    car = _car_on_track()
    car.lap_log, car.viol_log = [], []
    _place(car, -9.2)
    _tick(car)
    (v,) = car.viol_log
    assert v["kind"] == "track limits" and v["pen"] == 5.0 and v["lap"] == car.laps + 1
    assert math.isclose(v["x"], car.x, abs_tol=0.1) and math.isclose(v["y"], car.y, abs_tol=0.1)
    car.cp, car.lap_start, car.s = [True] * 3, S.SIM.t - 80.0, 0.9 * S.L
    car.after_move(0.95 * S.L)           # across the line: a timed lap
    car.s = 0.05 * S.L
    car.after_move(0.95 * S.L)
    assert car.lap_log and car.lap_log[-1]["time"] is not None
    t = S.telemetry(car.owner)
    mine = [c for c in t["cars"] if c["name"] == car.name][0]
    assert mine["laps"] == car.lap_log and mine["violations"] == car.viol_log
    assert len(t["centerline"]) > 2 and "fastest" in t
    S.SIM._reset_car(car)                # the next race starts clean
    assert car.lap_log == [] and car.viol_log == []


def test_wheels_follow_the_curve_in_a_corner():
    """Each wheel is measured where it really is: on the inside of a corner the wheels ahead and behind sit
    nearer the line than a straight-track shortcut says, on the outside further out."""
    car = _car_on_track()
    i = max(range(S.track.n), key=lambda i: abs(S.track.k[i]))     # tightest corner
    out = -1.0 if S.track.k[i] > 0 else 1.0                            # left turn: the outside is on the right
    car.idx, car.s = i, S.track.s[i]
    for side, lat, off in ((-out, 8.55, False), (out, 8.46, True)):
        _place(car, side * lat)
        for lx, ly, w in zip((1, 1, -1, -1), (1, -1, 1, -1), car.wheels_lat()):
            c, s = math.cos(car.h), math.sin(car.h)
            wx = car.x + c * lx * S.TL_WHEEL_X - s * ly * S.TL_WHEEL_Y
            wy = car.y + s * lx * S.TL_WHEEL_X + c * ly * S.TL_WHEEL_Y
            assert math.isclose(w, S.track.global_project(wx, wy)[2], abs_tol=0.01)
        _tick(car)
        assert car.off_track is off, (side, lat)

"""PITWALL Rally: the car build under a cost cap (rally/build.py + its hooks in rally/car.py and rally/sim.py)."""
import json
import math
import os

import pytest

from rally import build as B
from rally.bots import Drivers
from rally.car import RallyCar, SETUP_DEFAULT, setup_effects
from rally.sim import RallySim
from rally.stage import Stage

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DRIVER = os.path.join(ROOT, "examples", "rally_driver.py")
TECH = os.path.join(ROOT, "examples", "rally_technician.py")


def lv(**kw):
    return dict(B.NEUTRAL, **kw)


def car_with(levels=None, setup=None):
    c = RallyCar(1, "t", 1)
    if setup:
        c.apply_setup(dict(SETUP_DEFAULT, **setup))
    if levels:
        c.apply_build(levels)
    return c


class Flat:
    """a flat, endless gravel plain with the bits of the Stage interface the car needs (no trees, no road edges)"""
    n = 5000
    DS = 2.0

    def __init__(self, surface="gravel"):
        from rally.stage import SURF_NAMES
        self.sf, self.name = SURF_NAMES.index(surface), surface
        self.length = self.stage_length = self.n * self.DS
        self.Z, self.TX, self.TY, self.HW = [0.0] * self.n, [1.0] * self.n, [0.0] * self.n, [1e3] * self.n

    def project(self, x, y, hint=None, win=6):
        return int(x / self.DS) % self.n, (x / self.DS) % 1.0, x, y

    def local(self, x, y, s0, lat0, cx, cy, tx, ty):
        return 0.0, self.sf, 0.0, 0.0

    def ground_at(self, x, y, hint=None):
        return 0.0, self.name, int(x / self.DS) % self.n

    def pose_at(self, s, lat=0.0):
        return s, lat, 0.0

    def trees_near(self, x, y):
        return ()


# ---------------------------------------------------------------- the cost cap
def test_neutral_costs_less_than_the_cap_with_a_little_room():
    assert B.cost(B.NEUTRAL) == 45.0
    assert 45.0 < B.CAP <= 50.0
    assert B.validate({})[0] == B.NEUTRAL                       # missing stats default to 5
    assert B.validate({"handling": 6})[0] == lv(handling=6)     # +3.75 pts: still inside the cap (49)
    # a specialist pays for its stat with the others: 8 / 4 / 4 / 4 is exactly the cap
    assert B.cost(dict(zip(B.STATS, (8, 4, 4, 4)))) == 48.0


def test_validation_never_raises_and_says_why():
    bad = [
        ("a dict", [5, 5, 5, 5]), ("a dict", None), ("a dict", "neutral"),
        ("unknown", {"downforce": 5}), ("whole", {"handling": 5.5}), ("whole", {"handling": "5"}), ("whole", {"handling": True}),
        ("whole", {"handling": float("nan")}), ("whole", {"handling": None}), ("whole", {"handling": -1}), ("whole", {"handling": 11}),
        ("cap", {"handling": 10}), ("cap", dict.fromkeys(B.STATS, 6)), ("whole", {"handling": float("inf")}),
    ]
    for word, b in bad:
        got, err = B.validate(b)
        assert got is None and err and isinstance(err, str), b
    assert B.validate({"handling": 10, "engine_power": 0, "suspension_height": 0})[0] is not None
    assert B.validate({"handling": 10})[1].startswith("build costs 68.75")
    assert B.validate({"handling": 11})[1].startswith("handling must be a whole number 0..10")


def test_choose_locked_page_build_script_build_and_the_fallback():
    page = lv(engine_power=7, handling=3)
    assert B.choose(page, True, lv(handling=8))[0] == page                  # locked: the page wins, the script is ignored
    assert B.choose(page, False, lv(suspension_strength=6))[0] == lv(suspension_strength=6)
    assert B.choose(page, False, None)[0] == page                           # nothing from the script: the saved build
    assert B.choose(None, False, None) == (B.NEUTRAL, None)
    got, note = B.choose(None, False, {"handling": 10})                     # over the cap: neutral, with the reason
    assert got == B.NEUTRAL and "cap" in note and "neutral" in note
    got, note = B.choose(None, False, {"nonsense": 1})
    assert got == B.NEUTRAL and "unknown" in note
    got, note = B.choose(None, False, "fast")
    assert got == B.NEUTRAL and note


def test_build_file_round_trips_atomically_and_a_bad_file_does_not_raise(tmp_path):
    p = str(tmp_path / "sub" / "u.build.json")
    assert B.load_file(p) == (None, False, None)
    B.save_file(p, lv(handling=7, engine_power=3), False)
    assert not os.path.exists(p + ".tmp")
    assert B.load_file(p) == (lv(handling=7, engine_power=3), False, None)
    for text in ("{not json", "[]", json.dumps({"levels": {"handling": 10}}), json.dumps({"levels": {"x": 1}})):
        with open(p, "w") as f:
            f.write(text)
        got, locked, err = B.load_file(p)
        assert got is None and err


# ---------------------------------------------------------------- level 5 is today's car, bit for bit
def test_neutral_build_is_bit_identical_to_no_build():
    st = Stage(99, theme="mountain", length=1500)

    def run(use_build):
        c = RallyCar(1, "t", 1)
        if use_build:
            c.apply_build(dict(B.NEUTRAL))
        c.place(st, st.start_s, 0.0, 12.0)
        trace = []
        for k in range(240 * 14):
            c.throttle, c.steer_cmd, c.brake = (1.0, 0.25 * math.sin(k / 200.0), 0.0) if k % 1200 < 900 else (0.0, -0.3, 0.6)
            c.step(1 / 240, st)
            if k % 60 == 0:
                trace.append((c.px, c.py, c.pz, c.vx, c.vy, c.vz, c.rpm, c.wear, c.damage) + tuple(c.R))
        return trace, c.fx
    a, fa = run(False)
    b, fb = run(True)
    assert a == b                                           # exact, not approx
    assert fa == fb == dict(setup_effects(SETUP_DEFAULT), **{})    # the same numbers the car always had


def test_a_build_is_the_hardware_and_the_tuning_setup_trims_within_it():
    base = car_with(setup={"ride_height": 7})
    tall = car_with(lv(suspension_height=8), {"ride_height": 7})
    assert base.fx["travel"] == pytest.approx(0.17 + 0.010 * 7)
    assert tall.fx["travel"] == pytest.approx(0.17 + 0.010 * 7 + B.K_TRAVEL * 3)
    assert tall.fx["cg_up"] == pytest.approx(-0.03 + 0.008 * 7 + B.K_CG * 3)
    # re-applying a tuning setup afterwards keeps the build; re-applying the build keeps the tuning
    tall.apply_setup(dict(SETUP_DEFAULT, ride_height=2))
    assert tall.fx["travel"] == pytest.approx(0.17 + 0.010 * 2 + B.K_TRAVEL * 3) and tall.build["suspension_height"] == 8
    tall.apply_build(lv())
    assert tall.fx["travel"] == pytest.approx(0.17 + 0.010 * 2)


# ---------------------------------------------------------------- each stat does what it claims
def _straight(c, secs, st=None, steer=0.0):
    st = st or Stage(3, "forest")
    c.place(st, 300.0, 0.0, 0.0)
    c.throttle, c.steer_cmd = 1.0, steer
    top = 0.0
    for _ in range(int(secs * 240)):
        c.step(1.0 / 240.0, st)
        top = max(top, c.speed)
    return top


def test_engine_power_accelerates_harder_and_raises_the_top_speed_on_a_straight():
    res = []
    for p in (0, 5, 10):
        c, st = car_with(lv(engine_power=p)), Flat()
        c.place(st, 100.0, 0.0, 0.0)
        c.throttle = 1.0
        t10 = top = 0.0
        for k in range(240 * 60):
            c.step(1 / 240, st)
            top = max(top, c.speed)
            if k == 240 * 5:
                t10 = c.speed
        res.append((t10, top))
    assert res[0][0] < res[1][0] < res[2][0]                # the same five seconds from standing: more power, more speed
    assert res[0][1] < res[1][1] < res[2][1]                # and a higher top speed
    assert res[2][1] / res[1][1] > 1.02 and res[1][1] / res[0][1] > 1.02    # a few percent, not cosmetic


def test_engine_power_top_speed_is_a_taller_top_gear_and_the_other_gears_are_untouched():
    from rally.car import RP

    def _pull(levels):
        c = car_with(levels)
        c.throttle, c.gear, c.rpm = 1.0, 3, 5000.0
        return c._drive(1 / 240, 20.0, False)
    tops, pulls = [], []
    for p in (2, 5, 8):
        c = car_with(lv(engine_power=p))
        top = RP["redline"] * RP["wheel_radius"] / (RP["gears"][-1] / c.bfx["top"] * c.fx["final_drive"] * 9.549)   # top gear at the limiter
        c.throttle, c.gear, c.rpm = 1.0, 6, 6500.0
        assert c._drive(1 / 240, top * 0.98, False) > 0.0                   # still pulling just under it
        assert c._drive(1 / 240, top * 1.02, False) == 0.0                  # the limiter just over it
        tops.append(top)
        pulls.append(_pull(lv(engine_power=p)))
    assert pulls[0] == pulls[1] == pulls[2] == _pull(None)                  # the lower gears are the standard car's, bit for bit
    assert tops[0] < tops[1] < tops[2]
    assert tops[1] / tops[0] > 1.05 and tops[2] / tops[1] > 1.05            # several percent a step, not cosmetic


def test_engine_power_keeps_more_grip_while_the_wheels_spin():
    def standing(p, surface):
        c, st = car_with(lv(engine_power=p)), Flat(surface)
        c.place(st, 100.0, 0.0, 0.0)
        c.throttle = 1.0
        for _ in range(240 * 6):
            c.step(1 / 240, st)
        return c.px
    for surface in ("tarmac", "gravel"):
        a, b, c_ = standing(0, surface), standing(5, surface), standing(10, surface)
        assert a < b < c_, surface                                          # the same six seconds from standing: further with more power
    assert standing(0, "snow") == standing(5, "snow") == standing(10, "snow")      # on snow and mud the tyres are the limit
    assert B.effects(lv(engine_power=10))["kin"] > 0.0 > B.effects(lv(engine_power=0))["kin"]


def _landing_damage(c, height=3.5, speed=30.0):
    st = Flat()
    c.place(st, 100.0, 0.0, speed)
    c.pz += height
    for _ in range(240 * 2):
        c.step(1 / 240, st)
    p = c.parts
    return sum(p[k] for k in p if k.startswith(("susp_", "wheel_")))


def test_suspension_strength_takes_less_damage_from_the_same_landing():
    soft, mid, tough = (_landing_damage(car_with(lv(suspension_strength=s))) for s in (0, 5, 10))
    assert soft > mid > tough >= 0.0
    assert soft > 0.0
    # and the hit itself is scaled the same way
    a, b = car_with(lv(suspension_strength=0)), car_with(lv(suspension_strength=10))
    for c in (a, b):
        c.hurt(0.0, 0.0, -0.42, 0.02, "land")
    assert a.parts["susp_fl"] > car_with().parts["susp_fl"] + 1e-12 and a.parts["susp_fl"] > b.parts["susp_fl"]
    assert a.parts["engine"] == b.parts["engine"]           # only the suspension and wheels are protected
    # a landing that hurts a standard car is shrugged off by a tough one (the threshold moves with the stat)
    assert B.effects(lv(suspension_strength=10))["land"] > 1.0 > B.effects(lv(suspension_strength=0))["land"]


def test_suspension_height_gives_travel_and_clearance_and_costs_a_higher_centre_of_mass():
    lo, mid, hi = (car_with(lv(suspension_height=h)) for h in (0, 5, 10))
    assert lo.fx["travel"] < mid.fx["travel"] < hi.fx["travel"]
    assert lo.fx["cg_up"] < mid.fx["cg_up"] < hi.fx["cg_up"]
    clear = lambda c: min(p[2] for p in c.body_pts) - (-c.ride)     # underside above the ground when standing
    assert clear(lo) < clear(mid) < clear(hi)
    assert hi.ride > mid.ride > lo.ride                              # the centre of mass sits higher

    def roll(c, steer=0.15, v=16.0):
        st = Flat()
        c.place(st, 100.0, 0.0, v)
        sd = []
        for k in range(240 * 5):
            c.throttle, c.brake, c.steer_cmd = min(1.0, max(0.0, (v - c.speed) * 0.3)), 0.0, steer
            c.step(1 / 240, st)
            if k > 480:
                sd.append(abs(c.euler()[2]))
        return sum(sd) / len(sd)
    assert roll(lo) < roll(mid) < roll(hi)                           # more roll up there
    assert roll(hi, 0.3) > 1.0 > roll(lo, 0.3)                       # and at a hard turn the tall car goes over where the low one does not


def test_suspension_height_survives_a_hard_landing_better_by_bottoming_out_less():
    def bottomed(h):
        c, st = car_with(lv(suspension_height=h)), Flat()
        c.place(st, 100.0, 0.0, 25.0)
        c.pz += 2.5
        worst = 0.0
        for _ in range(240 * 2):
            c.step(1 / 240, st)
            worst = max(worst, c.landing)
        return worst
    assert bottomed(10) < bottomed(5) < bottomed(0)                  # more travel before the bump stop: a gentler stop


def test_handling_gives_more_lateral_grip_and_quicker_steering_at_the_price_of_tyre_wear():
    def turn(h):
        c, st = car_with(lv(handling=h)), Flat()
        c.place(st, 100.0, 0.0, 20.0)
        peak = 0.0
        for _ in range(240 * 4):
            c.throttle, c.steer_cmd = 0.3, 0.45
            c.step(1 / 240, st)
            peak = max(peak, abs(c.a_lat))
        return peak, c.wear
    (g0, _), (g5, _), (g10, _) = turn(0), turn(5), turn(10)
    assert g0 < g5 < g10

    def gentle(h):                                                   # the same easy cornering: the grippier compound wears faster
        c, st = car_with(lv(handling=h)), Flat()
        c.place(st, 100.0, 0.0, 16.0)
        for _ in range(240 * 4):
            c.throttle, c.brake, c.steer_cmd = min(1.0, max(0.0, (16.0 - c.speed) * 0.3)), 0.0, 0.1
            c.step(1 / 240, st)
        return c.wear
    assert gentle(0) < gentle(5) < gentle(10)
    assert B.effects(lv(handling=10))["steer_rate"] > 1.0 > B.effects(lv(handling=0))["steer_rate"]
    assert car_with(lv(handling=10)).grip_factor("gravel") > car_with().grip_factor("gravel") > car_with(lv(handling=0)).grip_factor("gravel")


def test_no_single_stat_is_free_at_the_top():
    """each stat's top level costs more than everything it could be paid for with"""
    for k in B.STATS:
        assert B.validate(lv(**{k: 10}))[0] is None                  # a 10 needs the others lowered
    assert B.validate({k: 4 if k != "engine_power" else 8 for k in B.STATS})[0] is not None


# ---------------------------------------------------------------- the sim: files, scripts, notes, state
def _sim(tmp_path, tech_src=None, build=None, theme="forest"):
    tp = TECH
    if tech_src is not None:
        tp = str(tmp_path / "tech.py")
        with open(tp, "w") as f:
            f.write(tech_src)
    bp = str(tmp_path / "u.build.json")
    if build is not None:
        B.save_file(bp, *build)
    sim = RallySim(None, demo=True, seed=3, field=0, save=False)
    sim.rules.update(stages_per_event=1, laps=2, countdown_s=1.0, service_s=0.1, tyre_zone_s=0.1, stage_results_s=0.1)
    drv = Drivers()
    sim.drivers = drv
    sim.add_team("p0")
    drv.set_team(sim, "p0", DRIVER, house=True, tech=tp, build=bp)
    sim.new_event()
    for sp in sim.event["stages"]:
        sp["length"], sp["theme"] = 1100, theme
    sim.begin_service()
    return sim, drv, bp


def _until_stage(sim):
    for _ in range(400):
        if sim.phase == "stage":
            return
        sim.tick()
    raise AssertionError("never reached the stage")


def _car(sim):
    return next(iter(sim.entries.values())).car


def test_the_saved_build_applies_at_the_service_and_shows_in_state_and_snapshot(tmp_path):
    want = lv(engine_power=7, handling=4, suspension_height=3)
    sim, drv, _ = _sim(tmp_path, build=(want, True))
    assert _car(sim).build == B.NEUTRAL                      # nothing changes mid-service until the service ends
    _until_stage(sim)
    c = _car(sim)
    assert c.build == want
    assert c.bfx["top"] > 1.0                                  # engine power: a higher rev limit, the gearing is still the technician's
    snap = sim.snapshot()["cars"][0]
    assert snap["build"] == want
    assert sim.car_record(next(iter(sim.entries.values())))["build"] == want       # what the bots' state is made from
    assert any("[build]" in ln for ln in drv.teams["p0"].logs)


def test_a_technician_can_choose_the_build_unless_the_page_locked_one(tmp_path):
    src = ("def call(state):\n    return {'calls': []}\n"
           "def setup(ctx):\n    assert ctx['build']['cap'] == %r and 'handling' in ctx['build']['stats']\n"
           "    return {'tyre': 'gravel', 'build': {'handling': 8, 'engine_power': 4, 'suspension_strength': 4, 'suspension_height': 4}}\n" % B.CAP)
    sim, drv, bp = _sim(tmp_path, tech_src=src)
    _until_stage(sim)
    assert _car(sim).build == dict(zip(B.STATS, (4, 4, 4, 8)))
    sim, drv, bp = _sim(tmp_path, tech_src=src, build=(lv(engine_power=6), True))     # locked in the page: the script's is ignored
    _until_stage(sim)
    assert _car(sim).build == lv(engine_power=6)
    sim, drv, bp = _sim(tmp_path, tech_src=src, build=(lv(engine_power=6), False))    # unlocked: the script's wins
    _until_stage(sim)
    assert _car(sim).build["handling"] == 8


def test_a_bad_script_build_runs_the_neutral_car_with_a_note_and_never_raises(tmp_path):
    for bad in ("{'handling': 10}", "{'speed': 11}", "{'handling': 'lots'}", "'fast'", "{'handling': float('nan')}", "[1, 2]"):
        src = "def call(state):\n    return {'calls': []}\ndef setup(ctx):\n    return {'build': %s}\n" % bad
        sim, drv, bp = _sim(tmp_path, tech_src=src)
        _until_stage(sim)
        assert _car(sim).build == B.NEUTRAL, bad
        assert any("[build]" in ln and "neutral" in ln for ln in drv.teams["p0"].logs), bad
        assert sim.phase == "stage"


def test_the_setup_context_tells_scripts_the_stats_cap_and_cost(tmp_path):
    sim, drv, _ = _sim(tmp_path)
    ctx = sim.setup_ctx()["build"]
    assert ctx["stats"] == list(B.STATS) and ctx["cap"] == B.CAP and "L*L/4" in ctx["cost"] and ctx["neutral"] == B.NEUTRAL
    assert all(v == B.NEUTRAL for v in ctx["levels"].values()) and ctx["levels"]
    json.dumps(ctx)


def test_server_route_and_my_endpoint_use_the_module():
    with open(os.path.join(ROOT, "rally", "server.py"), encoding="utf-8") as f:
        src = f.read()
    assert '"/api/build"' in src and 'RBUILD.validate(data.get("levels")' in src and ".build.json" in src
    assert '"build": build' in src and "build=os.path.join(BOTS" in src      # /api/my returns it; teams get the path


def test_the_build_is_in_the_bot_state(tmp_path):
    from rally.botview import DRIVER_ME
    want = lv(engine_power=6, handling=4)
    sim, drv, _ = _sim(tmp_path, build=(want, True))
    _until_stage(sim)
    for _ in range(40):
        sim.tick()
    world = sim.world()
    cid = next(iter(sim.entries))
    assert "build" in DRIVER_ME                              # the driver's state["me"]; the technician's me is the whole car record
    assert [c for c in world["cars"] if c["id"] == cid][0]["build"] == want

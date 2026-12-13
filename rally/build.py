"""Rally car build under a cost cap: the counterpart of the Grand Prix car setup (race/setup.py). Self-contained, stdlib only.

Four stats, integer levels 0..10, level 5 is today's car exactly (every effect is written as 1 + k (L - 5) or + k (L - 5),
so at level 5 it is x * 1.0 / + 0.0 and the physics is bit-identical). Unlike the technician's free tuning knobs (rally/car.py
SETUP_KEYS, trade-offs with no budget) these are investments: more is better, but each level costs L^2/4 + L and the total
must stay <= CAP (49: all fives = 45, so there is room for exactly one +1 on one stat, as in the Grand Prix; beyond that
you take points from another stat).

    suspension_strength  the suspension and wheels take less punishment, and a harder landing is survived unhurt
                         damage to susp_* / wheel_* x (1 - K_DMG (L-5)); a landing starts to hurt at 4.5 x (1 + K_LAND (L-5)) m/s
    suspension_height    long-travel, high-riding suspension: spring travel (and so ground clearance, rocks it clears) + K_TRAVEL (L-5) m,
                         centre of mass + K_CG (L-5) m (more roll, easier to tip), deep snow ploughs x (1 - K_SNOW (L-5)).
                         The hardware: the technician's ride_height knob still trims within it
                         (travel 0.17 + 0.010 K + build, centre of mass -0.03 + 0.008 K + build)
    engine_power         a spinning wheel keeps + K_KIN (L-5) of its grip (kinetic grip, capped at 1: quicker out of corners on tarmac, gravel and dirt, not snow or mud),
                         and the top gear is x (1 + K_TOP (L-5)) taller (a higher top speed; gears 1-5 are untouched)
    handling             tyre grip x (1 + K_GRIP (L-5)), steering rate x (1 + K_STEER (L-5)), but tyres wear x (1 + K_WEAR (L-5))

The module only does arithmetic on plain dicts; rally/car.py applies the effects (RallyCar.apply_build) and rally/sim.py
decides which build a team gets (choose()).
"""
import json
import math
import os

STATS = ("suspension_strength", "suspension_height", "engine_power", "handling")
CAP = 49.0
NEUTRAL = {k: 5 for k in STATS}
INFO = {
    "suspension_strength": "tougher suspension and wheels: less damage from landings, kerbs and rocks; survives harder landings",
    "suspension_height": "long-travel, high-riding suspension: more travel and clearance, but a higher centre of mass (rolls and tips easier)",
    "engine_power": "more power and a higher top speed",
    "handling": "grippier tyres and a quicker steering response, but the tyres wear faster",
}
COST_TEXT = "each stat costs L*L/4 + L (L = its level 0..10); the total must be <= %g (all fives = 45)" % CAP


# effect per level away from 5 (every effect is 1 + k (L - 5) or + k (L - 5): exactly neutral at level 5)
K_DMG, K_LAND = 0.10, 0.08                  # suspension strength
K_TRAVEL, K_CG, K_SNOW = 0.015, 0.006, 0.06   # suspension height
K_KIN, K_TOP = 0.02, 0.04                   # engine power
K_GRIP, K_STEER, K_WEAR = 0.03, 0.03, 0.08  # handling


def cost(levels):
    return sum(L * L / 4.0 + L for L in levels.values())


def validate(build):
    """-> (levels dict, error or None). Missing stats default to 5. Never raises."""
    if not isinstance(build, dict):
        return None, "build must be a dict of {stat: level}"
    out = dict(NEUTRAL)
    for k, v in build.items():
        if k not in STATS:
            return None, "unknown build stat %r (use %s)" % (k, ", ".join(STATS))
        if isinstance(v, bool) or not isinstance(v, int) or not 0 <= v <= 10:
            return None, "%s must be a whole number 0..10, got %r" % (k, v)
        out[k] = v
    c = cost(out)
    if not c <= CAP + 1e-9:
        return None, "build costs %.2f; the cap is %g" % (c, CAP)
    return out, None


def effects(levels):
    """physics multipliers / offsets for a validated build (all neutral at level 5)"""
    s, h, p, g = (levels[k] - 5 for k in STATS)
    top = 1.0 + K_TOP * p
    return {
        "damage": 1.0 - K_DMG * s,            # x the damage the suspension and wheels take
        "land": 1.0 + K_LAND * s,             # x the landing speed (cdot, m/s) that starts to hurt
        "travel": K_TRAVEL * h,               # + m of spring travel (ground clearance)
        "cg_up": K_CG * h,                    # + m of centre of mass height
        "snow": 1.0 - K_SNOW * h,             # x the drag of deep snow (clearance: the belly ploughs less)
        "kin": K_KIN * p,                     # + the share of grip kept while the wheels spin (kinetic grip, capped at 1)
        "top": top,                           # x the speed at the rev limit (a taller top gear)
        "grip": 1.0 + K_GRIP * g,
        "steer_rate": 1.0 + K_STEER * g,
        "wear": 1.0 + K_WEAR * g,
    }


def describe():
    """what a script / the page needs to know (also the context a technician gets)"""
    return {"stats": list(STATS), "cap": CAP, "cost": "L*L/4 + L per stat", "neutral": dict(NEUTRAL), "info": dict(INFO),
            "max_level": 10}


def load_file(path):
    """<user>.build.json -> (levels, locked, error). A missing file is (None, False, None); a bad one never raises."""
    try:
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
    except FileNotFoundError:
        return None, False, None
    except (OSError, ValueError) as e:
        return None, False, "build file unreadable: %s" % e
    if not isinstance(d, dict):
        return None, False, "build file is not an object"
    lv, err = validate(d.get("levels"))
    return lv, bool(d.get("locked", True)), err


def save_file(path, levels, locked):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path + ".tmp", "w", encoding="utf-8") as f:
        json.dump({"levels": levels, "locked": bool(locked)}, f)
    os.replace(path + ".tmp", path)


def choose(file_levels, locked, script_build):
    """which build a team runs: -> (levels, note or None).
    the page's saved build wins when locked; otherwise the technician's build() / setup()["build"] if it returned one,
    otherwise the saved page build, otherwise neutral. A bad script build falls back to neutral (with the reason)."""
    if file_levels is not None and locked:
        return file_levels, "build locked in the page: %s" % _fmt(file_levels)
    if script_build is not None:
        lv, err = validate(script_build)
        if err:
            return dict(NEUTRAL), "build rejected (%s): running the neutral build" % err
        return lv, "technician's build: %s" % _fmt(lv)
    if file_levels is not None:
        return file_levels, "build from the page: %s" % _fmt(file_levels)
    return dict(NEUTRAL), None


def _fmt(lv):
    return ", ".join("%s %d" % (k, lv[k]) for k in STATS) + " (cost %.2f/%g)" % (cost(lv), CAP)

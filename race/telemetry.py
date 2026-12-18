"""Private race history. Only lap crossings and awarded penalties need samples."""
import hashlib
import os
import time

from race.store import _read, _write


def team_dir(root, owner):
    return os.path.join(root, "telemetry", hashlib.sha256(owner.encode()).hexdigest())


def car_data(teams, car):
    team = teams.setdefault(car.owner, {})
    return team.setdefault(str(car.num), {"laps": {}, "incidents": []})


def penalty(teams, car, seconds):
    car_data(teams, car)["incidents"].append({
        "lap": car.laps + 1, "x": round(car.x, 2), "y": round(car.y, 2),
        "metres": round(car.s), "kmh": round(car.speed * 3.6), "seconds": seconds,
    })


def publish(d):
    """Called at lights out, race checkpoints and classification, including F2/F3."""
    rid = d.slot["race_id"]
    root = d.store.dir
    track = os.path.join(root, "telemetry", "tracks", rid + ".json")
    if not os.path.exists(track):
        points = d.S.GEOM["centerline"]
        _write(track, {"name": (getattr(d, "meta", None) or {}).get("name"),
                       "line": points[::max(1, len(points) // 600)]})
    for car in d.S.SIM.cars.values():
        car_data(d.telemetry, car)
    for owner, cars in d.telemetry.items():
        _write(os.path.join(team_dir(root, owner), rid + ".json"),
               {"cars": cars, "total": d.laps_total, "finished": d.phase == "results",
                "updated": time.time()})


def view(roots, owner, selected):
    # Resolve the selection against this session's files, never a client-supplied path.
    races = {}
    for tier, root in roots.items():
        folder = team_dir(root, owner)
        if not os.path.isdir(folder):
            continue
        for filename in os.listdir(folder):
            if filename.endswith(".json"):
                races[filename[:-5] + " " + tier] = (os.path.join(folder, filename),
                                                     os.path.join(root, "telemetry", "tracks", filename))
    keys = sorted(races, reverse=True)
    if not keys:
        return {"races": []}
    key = selected or keys[0]
    if key not in races:
        return None
    path, track = races[key]
    data = _read(path)
    if not data:
        return None
    return {"races": keys, "selected": key, "track": _read(track, {}),
            "live": not data["finished"] and time.time() - data["updated"] < 60, **data}

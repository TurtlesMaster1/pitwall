"""Record the first-drive examples offline with python3 -m tools_web.bake_demo."""

import json
import math
import os
from pathlib import Path
import subprocess
import tempfile

from race.setup import validate
from tests.support.inproc import InProcWorker

STATIC = Path(__file__).resolve().parents[1] / "static"
FINISH = 600
HZ = 10
FIELDS = "x y h s v thr brk str bat ers wake temps battery_temp glat glong".split()
RIVAL = """API = 3
def setup(ctx):
    return {"downforce": 5, "drag": 3}
def drive(state):
    return {"line": 0.0}
"""


def starters():
    source = (
        (STATIC / "js/ui/starter.js").read_text()
        + """
    for (const setup of ['balanced','grip','speed'])
        for (const pass of ['normal','early','late'])
            console.log(JSON.stringify([setup,pass,starterCode(setup,pass)]))
    """
    )
    lines = subprocess.check_output(
        ["node", "--input-type=module"], input=source, text=True
    )
    return map(json.loads, lines.splitlines())


def record(server, root, code):
    sim = server.SIM
    sim.__init__()
    sim.adaptive = True
    for n, (owner, script, pos, speed) in enumerate(
        [("You", code, 0, 63), ("Rival", RIVAL, 44, 50)]
    ):
        path = root / (owner + ".py")
        path.write_text(script)
        car = server.Car(n + 1, owner, 1, str(path), n, ("#28baff", "#ff6733")[n])
        car.worker = InProcWorker(str(path), server, car_id=car.id, name=car.name)
        levels, error = validate(
            car.worker.run_setup({"track": server.GEOM, "params": server.P})
        )
        if error:
            raise ValueError(error)
        car.apply_setup(levels)
        car.status, car.ghost = "track", False
        car.x, car.y, car.h = server.track.point_at(pos)
        car.vx, car.vy = speed * math.cos(car.h), speed * math.sin(car.h)
        car.idx = server.track.idx_at(pos)
        car.update_track_info()
        sim.cars[car.name] = car

    cars = list(sim.cars.values())
    sim.update_conditions(cars)
    times = {}
    frames = []
    for tick in range(20 * server.PHYS_HZ):
        if tick % (server.PHYS_HZ // HZ) == 0:
            state = sorted(sim._snapshot(0)["cars"], key=lambda car: car["id"])
            if not tick:
                keys = "id name owner color slot tyre api setup st".split()
                drivers = [{k: car[k] for k in keys} for car in state]
            frames.append([[car[k] for k in FIELDS] for car in state])
            if len(times) == len(cars):
                return {"drivers": drivers, "frames": frames, "times": [times[c.name] for c in cars]}
        previous = [c.s for c in cars]
        sim.step(1 / server.PHYS_HZ)
        for car, start in zip(cars, previous):
            if car.worker.error:
                raise RuntimeError(car.worker.error)
            if car.sliding or car.damage or car.surface != "asphalt":
                raise RuntimeError(f"{car.name} lost grip, took damage or left the track at {car.s:.1f} m")
            if start < FINISH <= car.s:
                frac = (FINISH - start) / (car.s - start)
                times[car.name] = round((tick + frac) / server.PHYS_HZ, 3)
    raise RuntimeError("Sprint did not finish")


def main():
    with tempfile.TemporaryDirectory() as root:
        os.environ["PITWALL_DATA"] = root
        import server

        track = json.loads((STATIC / "fixtures/track.json").read_text())
        assert track["centerline"] == json.loads(json.dumps(server.GEOM["centerline"]))
        runs = {
            f"{setup}-{gap}": record(server, Path(root), code)
            for setup, gap, code in starters()
        }
        data = {"hz": HZ, "distance": FINISH, "fields": FIELDS, "runs": runs}
        (STATIC / "fixtures/first-drive.json").write_text(
            json.dumps(data, separators=(",", ":")) + "\n"
        )


if __name__ == "__main__":
    main()

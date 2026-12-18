"""Classic rolling starts. Only run untrusted drivers in the disposable browser sandbox."""
import json
import math

import server as S
from runner_core import BotSpaces

# Start, sector boundaries, house corner targets. The first two are independent time trials.
COURSES = {
    'bend': (260, [420, 540, 660], [35]),
    'sector': (320, [640, 900, 1220], [40]),
    'sprint': (180, [540, 860, 1220], [36, 39, 43]),
}


class Driver(S.Worker):
    def __init__(self, car, source):
        super().__init__(car)
        tyres = {k: dict(grip=v[0], wear_rate=v[1]) for k, v in S.TYRES.items()}
        self.bot = BotSpaces(source, 'driver.py', [dict(car_id=car.id, name=car.name)],
                             S.GEOM, S.P, tyres)
        self.api = self.bot.api
        if self.api >= 2:
            levels = self.bot.run_setup(dict(track=S.GEOM, params=S.P, budget=60)).get(str(car.id), {})
            if 'error' in levels:
                raise ValueError(levels['error'])
            setup, error = S.SETUP.validate(levels)
            if error:
                raise ValueError(error)
            car.apply_setup(setup)

    def ready(self):
        return True

    def send(self, line):
        result = self.bot.tick(json.loads(line))[str(self.car.id)]
        if result.get('error'):
            raise ValueError(result['error'])
        self.latest = result.get('controls', {})
        if result.get('log'):
            self.log = (self.log + result['log'].splitlines())[-8:]


def race(start, gates, scripts):
    sim = S.SIM
    sim.__init__()
    sim.adaptive = True
    sim.rng.seed(7)
    cars, rows = [], []
    for i, (name, source) in enumerate(scripts):
        car = S.Car(i+1, name, 1, __file__, i, '#fff')
        car.worker = Driver(car, source)
        cars.append(car)
        sim.cars[car.name] = car
        rows.append(dict(name=name, splits=[], trace=[]))
    sim.form_grid(cars, order=cars)
    sim.start_at = 0
    for i, car in enumerate(cars):
        distance = start - i * 8
        offset = 0 if len(cars) == 1 else (-3 if i % 2 else 3)
        car.x, car.y, car.h = S.track.point_at(distance, offset)
        car.vx, car.vy = 55 * math.cos(car.h), 55 * math.sin(car.h)
        car.idx, car.s, car.lat = S.track.global_project(car.x, car.y)
        car.dist = car.s
        car.update_track_info()
    sim.update_conditions(cars)
    dt = 1 / S.PHYS_HZ
    for tick in range(S.PHYS_HZ * (20 if gates[-1] == 660 else 45)):
        for c, r in zip(cars, rows):
            if len(r['splits']) == len(gates):
                continue
            if c.status != 'track' or c.s > gates[-1] + 50:
                raise ValueError(f'{c.owner} left the test sector. Check steering, speed and pit requests.')
            if c.s >= gates[len(r['splits'])]:
                r['splits'].append(round(sim.t, 4))
            if tick % 12 == 0 or len(r['splits']) == len(gates):
                r['trace'].append([round(v, 3) for v in (sim.t, c.s, c.x, c.y, c.h, c.speed * 3.6,
                                                         c.brake, c.throttle, c.ers_now/1000, c.sliding)])
        if all(len(r['splits']) == len(gates) for r in rows):
            break
        sim.step(dt)
    for c, r in zip(cars, rows):
        r['log'] = '\n'.join(c.worker.log)[-2048:]
        r['collisions'] = c.collisions
    return rows


def run(course, source):
    start, gates, targets = COURSES[course]
    houses = [(name, f'''API = 3
def drive(state):
    bend = any(abs(p["curvature"]) > .007 for p in state["ahead"] if p["d"] <= 120)
    return {{"target_speed": {target} if bend else 70, "line": {line}, "ers": .4}}
''') for name, target, line in zip(('Apex', 'Volt', 'Orbit'), targets, (0, -3, 3))]
    player = ('You', source)
    if course == 'sprint':
        rows = race(start, gates, [houses[0], player, *houses[1:]])
    else:
        rows = race(start, gates, houses) + race(start, gates, [player])
    road = [S.track.point_at(s) for s in range(start-25, gates[-1]+26, 4)]
    return json.dumps(dict(rows=rows, road=road, gates=gates, start=start), allow_nan=False)

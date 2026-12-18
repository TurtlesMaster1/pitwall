import json
import urllib.error
import urllib.request
from types import SimpleNamespace

import pytest

import server as S
from race.director import Director
from race.telemetry import publish, view
from tests.api.test_http import server, post  # noqa: F401


def test_race_history(server):
    base, root = server
    url = base + "/api/telemetry"
    with pytest.raises(urllib.error.HTTPError) as error:
        urllib.request.urlopen(url)
    assert error.value.code == 401
    _, account = post(base, "/api/signup", {"user": "lapper", "password": "correct horse 44"})
    headers = {"Authorization": "Bearer " + account["token"]}

    def get(query=""):
        with urllib.request.urlopen(urllib.request.Request(url + query, headers=headers)) as response:
            return json.load(response)

    assert get() == {"races": []}
    d = Director(S, root + "/support")
    d.slot = {"race_id": "2026-12-17-0800"}
    d.phase = "race"
    d.race_t0 = 0
    car = SimpleNamespace(id=1, owner="lapper", name="lapper#1", num=1, laps=0, status="track",
                          x=2, y=5, s=123, speed=50, tl_armed=True, track_limits=0, penalty=0,
                          four_wheels_off=lambda: True, owed_note=lambda: "")
    sim = SimpleNamespace(director=d, rules="race", phase="race")
    for _ in range(10):
        S.Sim.track_limits(sim, [car], 0.05)
    for n in range(1, 51):
        car.laps, car.last_lap = n, 80 + n / 100
        d.lap_done(car)
    d.telemetry["rival"] = {"2": {"laps": {}, "incidents": []}}
    publish(d)
    assert get()["live"]
    d.phase = "results"
    publish(d)
    data = get("?owner=rival&race=2026-12-17-0800%20F2")
    assert data["finished"] and not data["live"] and data["track"]["line"]
    assert list(data["cars"]) == ["1"]
    assert len(data["cars"]["1"]["laps"]) == 50
    assert data["cars"]["1"]["incidents"] == [
        {"lap": 1, "x": 2, "y": 5, "metres": 123, "kmh": 180, "seconds": 5}]
    assert view({"F2": root + "/support"}, "rival", "")["cars"] == d.telemetry["rival"]
    with pytest.raises(urllib.error.HTTPError) as error:
        get("?race=../director")
    assert error.value.code == 404

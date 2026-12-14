"""Exercise the main server and both live support processes with a one-team grid cap."""
import json
import os
import subprocess
import sys
import time
import urllib.request

import pytest

from tests.api.test_http import ROOT, free_port, get, post, server


def test_three_grids(tmp_path):
    (tmp_path / "bots").mkdir()
    names = ("alpha", "bravo", "charlie")
    (tmp_path / "accounts.json").write_text(json.dumps({k: {"color": "#777777"} for k in names}))
    for name in names:
        (tmp_path / "bots" / (name + ".py")).write_text("API=3\ndef drive(s): return {'line':0}\n")
    port = free_port()
    env = dict(os.environ, PITWALL_DATA=str(tmp_path), PORT=str(port), PITWALL_CARS="2",
               PITWALL_NO_PREGEN="1", PITWALL_PRACTICE="0", PITWALL_RACE_TEAMS="1",
               PITWALL_LAUNCH_AT=str(time.time()+6), PITWALL_BREAKS="1", PITWALL_QUALI_S="2",
               PITWALL_SUPPORT_PORT=str(free_port()), PITWALL_F3_PORT=str(free_port()))
    base = "http://127.0.0.1:%d" % port
    proc = subprocess.Popen([sys.executable, "server.py"], cwd=ROOT, env=env)
    try:
        for _ in range(100):
            time.sleep(.2)
            if not (tmp_path / "divisions.json").exists():
                continue
            levels = get(base, "/api/divisions")["teams"]
            assert sorted(levels.values()) == [1, 2, 3]
            grids = [get(base, path + "/api/snapshot") for path in ("", "/race-b", "/f3")]
            if all(g["phase"] == "grid" and len(g["cars"]) == 2 and
                   all(c["api"] == 3 and c["bat"] is not None for c in g["cars"]) for g in grids):
                for i, g in enumerate(grids, 1):
                    assert all(levels[c["owner"]] == i for c in g["cars"])
                assert len({g["race"]["race_id"] for g in grids}) == 1
                return
        raise AssertionError("Not all three grids loaded")
    finally:
        proc.terminate()
        proc.wait(timeout=12)


def test_v3_history_private(server):
    base, _ = server
    src = get(base, "/api/template")["code"]
    assert "API = 3" in src
    def signup(name):
        return post(base, "/api/signup", {"user": name, "password": "correct horse 42"})[1]["token"]
    token = signup("historyowner")
    other = signup("otherperson")
    assert post(base, "/api/my/bot", {"code": src}, token)[0] == 200
    def history(token, suffix=""):
        req = urllib.request.Request(base + "/api/my/versions" + suffix, headers={"Authorization": "Bearer " + token})
        with urllib.request.urlopen(req) as resp:
            return json.load(resp)
    version = history(token)["versions"][0]
    assert history(token, "?id=" + version)["code"] == src
    assert not history(other)["versions"]
    with pytest.raises(urllib.error.HTTPError) as exc:
        history(other, "?id=" + version)
    assert exc.value.code == 404

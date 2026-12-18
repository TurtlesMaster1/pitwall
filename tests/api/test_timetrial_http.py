"""Time trial endpoints on a real server process (its own, so sign-ups aren't rate-limited by other tests)."""
from tests.api.test_http import server, get, post  # noqa: F401  (server: the module's own server process)


def test_timetrial_api(server):
    base, tmp = server
    old = get(base, "/api/timetrial?week=2026-W01")        # a past week: nothing to build, nothing on the board
    assert old["week"] == "2026-W01" and [t["type"] for t in old["tracks"]] == ["power", "technical", "flowing"]
    assert all(t["board"] == [] for t in old["tracks"]) and "me" not in old
    assert post(base, "/api/timetrial/run", {"type": "power"})[0] == 401
    code, r = post(base, "/api/signup", {"user": "timer", "password": "correct horse 44"})
    assert code == 200, r
    tok = r["token"]
    assert post(base, "/api/timetrial/run", {"type": "street"}, tok)[0] == 400
    code, r = post(base, "/api/timetrial/run", {"type": "power"}, tok)
    assert code == 400 and "race script" in r["error"]          # no race script yet, none pasted
    assert post(base, "/api/timetrial/run", {"type": "power", "code": "def drive(:"}, tok)[0] == 400
    code, view = post(base, "/api/timetrial/run", {"type": "power", "code": "def drive(state): return {}"}, tok)
    assert code == 200, view
    assert view["me"]["queued"] == 1 or view["me"]["running"]

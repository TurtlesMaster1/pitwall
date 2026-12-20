"""Privacy endpoints: sign-up consent, a player's data export, account deletion, GPC on analytics, security headers."""
import json
import os
import urllib.request

from tests.api.test_http import ROOT, get, post, server


def authed_get(base, path, token):
    req = urllib.request.Request(base + path, headers={"Authorization": "Bearer " + token})
    with urllib.request.urlopen(req, timeout=5) as r:
        return r.status, json.loads(r.read()), r.headers


def test_signup_needs_consent_and_records_it(server):
    base, tmp = server
    code, r = post(base, "/api/signup", {"user": "noconsent", "password": "correct horse 42"})
    assert code == 400 and "13" in r["error"]
    code, r = post(base, "/api/signup", {"agree": "yes", "user": "noconsent", "password": "correct horse 42"})
    assert code == 400
    code, r = post(base, "/api/signup", {"agree": True, "user": "consenter", "password": "correct horse 42"})
    assert code == 200, r
    with open(os.path.join(tmp, "accounts.json")) as f:
        acc = json.load(f)["consenter"]
    assert acc["terms"] and isinstance(acc["terms_at"], int)


def test_export_then_delete(server):
    base, tmp = server
    assert post(base, "/api/my/delete", {"confirm": "x"})[0] == 401
    code, r = post(base, "/api/signup", {"agree": True, "user": "leaver", "password": "correct horse 42"})
    assert code == 200, r
    tok = r["token"]
    src = open(os.path.join(ROOT, "examples", "v2_template.py")).read()
    assert post(base, "/api/my/bot", {"code": src, "create_only": True}, tok)[0] == 200
    assert post(base, "/api/my/profile", {"headline": "bye soon"}, tok)[0] == 200

    code, data, headers = authed_get(base, "/api/my/data", tok)
    assert code == 200 and data["user"] == "leaver"
    assert data["account"]["profile"] == {"headline": "bye soon"}
    for secret in ("salt", "hash", "ip", "google"):
        assert secret not in data["account"]
    assert src in list(data["files"].values()) + list(data["script_versions"].values())
    assert headers["X-Content-Type-Options"] == "nosniff"
    assert headers["Referrer-Policy"] == "strict-origin-when-cross-origin"

    assert post(base, "/api/my/delete", {"confirm": "someone"}, tok)[0] == 400
    code, r = post(base, "/api/my/delete", {"confirm": "Leaver "}, tok)
    assert code == 200 and r["deleted"] == "leaver"
    with open(os.path.join(tmp, "accounts.json")) as f:
        assert "leaver" not in json.load(f)
    assert not os.path.exists(os.path.join(tmp, "bots", "leaver.py"))
    assert not os.path.exists(os.path.join(tmp, "queued", "leaver.py"))
    assert not os.path.exists(os.path.join(tmp, "scripts", "leaver"))
    assert post(base, "/api/my/profile", {"headline": "still here?"}, tok)[0] == 401   # the session is gone
    assert get(base, "/api/me")["user"] is None
    code, r = post(base, "/api/signup", {"agree": True, "user": "leaver", "password": "correct horse 42"})
    assert code == 403   # the name stays retired with its race history


def test_analytics_honours_gpc(server):
    base, _ = server
    body = json.dumps({"sid": "abcdefgh", "vid": "abcdefgh", "ev": [{"k": "start", "t": 1}]}).encode()
    for gpc, kept in (("1", 0), (None, 1)):
        headers = {"Content-Type": "text/plain", **({"Sec-GPC": gpc} if gpc else {})}
        req = urllib.request.Request(base + "/api/t", data=body, method="POST", headers=headers)
        with urllib.request.urlopen(req, timeout=5) as r:
            assert json.loads(r.read())["ok"] == kept

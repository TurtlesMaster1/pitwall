"""GP livery designs: livery_design.py (validation, storage) and the /api/my/livery/design routes of a real server process."""
import base64
import json
import os
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import zlib

import pytest

import livery_design as LD

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def _chunk(t, b):
    return struct.pack(">I", len(b)) + t + b + struct.pack(">I", zlib.crc32(t + b) & 0xFFFFFFFF)


def png_bytes(w=1024, h=1024):
    rows = b"".join(b"\x00" + bytes((200, 30, 30, 255)) * w for _ in range(h))
    return (b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) + _chunk(b"IDAT", zlib.compress(rows, 9)) + _chunk(b"IEND", b""))


def data_url(raw=None, kind="png"):
    raw = raw or png_bytes(4, 4)
    return "data:image/%s;base64,%s" % (kind, base64.b64encode(raw).decode())


def decal(**kw):
    d = {"k": "rect", "view": "R", "u": 0.5, "v": 0.5, "w": 0.4, "h": 0.2, "r": 10, "o": 1, "c": "#ff0000", "m": 0, "f": 0}
    d.update(kw)
    return d


def design(**kw):
    d = {"v": 1, "base": {"mode": "solid", "c": "#112233"}, "pat": {"k": "stripe", "c": "#ffffff", "c2": "#000000", "a": 0.4}, "decals": [decal()]}
    d.update(kw)
    return d


# ---------------------------------------------------------------- validation
def test_validate_roundtrip_and_clamp():
    out = LD.validate(design(decals=[decal(u=99, w=100, r=500, o=7, c="#ABCDEF", junk=1), decal(k="text", s="  PIT\x00WALL ", fo="mono")]))
    a, b = out["decals"]
    assert a["u"] == 4.0 and a["w"] == 6.0 and a["r"] == 180.0 and a["o"] == 1.0 and a["c"] == "#abcdef" and "junk" not in a
    assert b["s"] == "  PITWALL " and b["fo"] == "mono"
    assert LD.validate(out) == out                                       # a clean design is a fixed point
    assert LD.validate({})["base"]["mode"] == "team" and LD.validate({})["decals"] == []


@pytest.mark.parametrize("bad", [
    [],                                                                  # not an object
    design(base={"mode": "neon"}),
    design(base={"mode": "solid", "c": "red"}),
    design(pat={"k": "zigzag"}),
    design(decals="x"),
    design(decals=[decal(k="skull")]),
    design(decals=[decal(view="Q")]),
    design(decals=[decal(u="3")]),
    design(decals=[decal(u=float("nan"))]),
    design(decals=[decal(u=True)]),
    design(decals=[decal(k="text", s="   ")]),
    design(decals=[decal(k="text", s="ok", fo="comic")]),
    design(decals=[decal(k="img", d="http://x/y.png")]),
    design(decals=[decal(k="img", d="data:image/svg+xml;base64,AAAA")]),
    design(decals=[decal(k="img", d=data_url(b"not a png at all"))]),
    design(decals=[decal(k="img", d="data:image/png;base64,%%%")]),
    design(decals=[decal(k="img", d=data_url(b"\x89PNG\r\n\x1a\n" + b"\0" * 60000))]),   # too long
    design(decals=[decal()] * (LD.MAX_DECALS + 1)),
    design(decals=[decal(k="img", d=data_url())] * (LD.MAX_IMGS + 1)),
])
def test_validate_rejects(bad):
    with pytest.raises(LD.DesignError):
        LD.validate(bad)


def test_validate_accepts_images():
    for kind, raw in (("png", png_bytes(4, 4)), ("webp", b"RIFF\0\0\0\0WEBPVP8 "), ("jpeg", b"\xff\xd8\xff\xe0JFIF")):
        assert LD.validate(design(decals=[decal(k="img", d=data_url(raw, kind))]))["decals"][0]["d"].startswith("data:image/" + kind)


def test_storage_and_rate(tmp_path):
    root = str(tmp_path)
    assert LD.load(root, "ann") is None and not LD.clear(root, "ann")
    r1 = LD.save(root, "ann", LD.validate(design()), "abc")
    r2 = LD.save(root, "ann", LD.validate(design()), "abc")
    assert r2 > r1 and LD.load(root, "ann")["liv"] == "abc"
    assert LD.clear(root, "ann") and LD.load(root, "ann") is None
    st = {}
    assert LD.rate_ok(st, "u", 100.0) and not LD.rate_ok(st, "u", 101.0) and LD.rate_ok(st, "u", 104.0)
    for i in range(LD.MAX_PER_HOUR):
        LD.rate_ok(st, "w", 1000.0 + i * 4)
    assert not LD.rate_ok(st, "w", 1000.0 + LD.MAX_PER_HOUR * 4)


# ---------------------------------------------------------------- the routes
def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


@pytest.fixture(scope="module")
def server():
    tmp = tempfile.mkdtemp()
    port = free_port()
    env = dict(os.environ, PITWALL_DATA=tmp, PORT=str(port), PITWALL_CARS="3", PITWALL_NO_PREGEN="1", PITWALL_SAME_ORIGIN="1",
               PITWALL_PRACTICE="1", PITWALL_PRACTICE_PORT=str(free_port()), PITWALL_SUPPORT_PORT=str(free_port()), PITWALL_RALLY_PORT=str(free_port()))
    p = subprocess.Popen([sys.executable, "server.py"], cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    base = "http://127.0.0.1:%d" % port
    for _ in range(150):
        try:
            urllib.request.urlopen(base + "/api/track", timeout=1)
            break
        except Exception:
            time.sleep(0.1)
    yield base, tmp
    p.terminate()
    try:
        out = p.communicate(timeout=5)[0]
    except Exception:
        p.kill()
        out = ""
    assert "Traceback" not in out, out[-3000:]
    shutil.rmtree(tmp, ignore_errors=True)


def call(base, method, path, body=None, token=None, raw=None, ctype="application/json"):
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    req = urllib.request.Request(base + path, data=data, method=method,
                                 headers={"Content-Type": ctype, **({"Authorization": "Bearer " + token} if token else {})})
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def test_design_routes(server):
    base, tmp = server
    D = "/api/my/livery/design"
    code, r = call(base, "POST", "/api/signup", {"user": "designer", "password": "correct horse 51"})
    assert code == 200, r
    tok = r["token"]
    code, other = call(base, "POST", "/api/signup", {"user": "bystander", "password": "correct horse 52"})
    tok2 = other["token"]

    assert call(base, "GET", D)[0] == 401 and call(base, "POST", D, {"design": design()})[0] == 401   # logged out
    assert call(base, "GET", D, token=tok)[0] == 404                                                   # nothing saved yet
    assert call(base, "POST", D, {"design": design(decals=[decal(k="nope")])}, tok)[0] == 400
    assert call(base, "POST", D, raw=b"{not json", token=tok)[0] == 400
    try:
        assert call(base, "POST", D, raw=b"x" * (LD.MAX_BODY + 1), token=tok)[0] == 413
    except (ConnectionError, urllib.error.URLError):        # the server answers 413 and hangs up without reading the body
        pass

    code, r = call(base, "POST", "/api/my/livery", raw=png_bytes(), token=tok, ctype="image/png")
    assert code == 200, r
    ver = r["livery"]
    code, r = call(base, "POST", D, {"design": design()}, tok)
    assert code == 200 and r["rev"] > 0, r
    assert call(base, "POST", D, {"design": design()}, tok)[0] == 429                                   # one save every few seconds
    code, r = call(base, "GET", D, token=tok)
    assert code == 200 and r["stale"] is False and r["design"]["decals"][0]["c"] == "#ff0000" and "rev" not in r["design"], r
    assert call(base, "GET", D, token=tok2)[0] == 404                                                   # private to its owner

    time.sleep(3.1)                                                                                     # a raw PNG upload makes it stale
    assert call(base, "POST", "/api/my/livery", raw=png_bytes(512, 512), token=tok, ctype="image/png")[0] == 200
    code, r = call(base, "GET", D, token=tok)
    assert code == 200 and r["stale"] is True

    code, r = call(base, "POST", "/api/my/livery/remove", {}, tok)                                      # removing the livery removes the design
    assert code == 200
    assert call(base, "GET", D, token=tok)[0] == 404
    assert not os.path.exists(os.path.join(tmp, "liveries", "designer.design.json"))

    time.sleep(3.1)
    assert call(base, "POST", "/api/my/livery", raw=png_bytes(), token=tok, ctype="image/png")[0] == 200
    assert call(base, "POST", D, {"design": design()}, tok)[0] == 200
    assert os.path.exists(os.path.join(tmp, "liveries", "designer.design.json"))
    code, r = call(base, "POST", D, {"clear": True}, tok)
    assert code == 200 and r["cleared"] is True and call(base, "GET", D, token=tok)[0] == 404

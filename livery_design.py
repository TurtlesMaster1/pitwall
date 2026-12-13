"""PITWALL Grand Prix livery designs: the editable source of a baked livery PNG.

The livery designer (static/js/ui/pages/livery.js) paints the car in the browser and uploads the result as the usual
1024 x 1024 PNG (POST /api/my/livery, see server.py clean_png). So that a player can reopen and keep editing, the design
that made the PNG is stored beside it as one small JSON file, validated here (stdlib only; the routes call nothing else).

    design = {"v": 1,
              "base":   {"mode": "team" | "solid", "c": "#rrggbb"}            body paint (team = leave the team colours showing)
              "pat":    {"k": PATTERNS, "c": "#rrggbb", "c2": "#rrggbb", "a": 0.1..1}      one big pattern over the paint
              "decals": [decal, ...]                                            at most MAX_DECALS, drawn in order, last on top}
    decal  = {"k": SHAPES | "text" | "img",
              "view": "R" | "L" | "T"   which sheet view it sits on: right side, left side, top (js/three/livery.js LIV)
              "u": x, "v": y            centre on that view, metres in the livery sheet frame (x along the car, v up for the
                                        sides / to the car's right for the top)
              "w": width, "h": height   metres;  "r": rotation, degrees, as seen from outside;  "o": opacity 0..1
              "c": "#rrggbb"            colour (shapes and text);  "m": 0|1 also paint the mirror image on the other side;
              "f": 0|1 flip left-right
              "s": text (k == "text", up to MAX_TEXT chars);  "fo": FONTS key
              "d": data URL of a small PNG / WebP / JPEG (k == "img", up to MAX_IMG_CHARS characters, at most MAX_IMGS of them)}

Stored as <root>/<user>.design.json = the design plus {"rev": ms timestamp that only grows, "liv": version tag of the livery PNG
it was saved with}. If the player later uploads a raw PNG the tags differ and the designer says the design is out of date.
"""
import base64
import json
import math
import os
import re
import time

MAX_DECALS = 30
MAX_IMGS = 4
MAX_TEXT = 24
MAX_IMG_CHARS = 60_000
MAX_BODY = 330_000                  # a whole POST body
MIN_GAP = 3.0                       # seconds between two saves by one user
MAX_PER_HOUR = 60

SHAPES = ("rect", "round", "circle", "ring", "tri", "chevron", "diamond", "star", "bolt", "cross", "wave")
PATTERNS = ("none", "stripe", "twin", "band", "fade", "nose", "diag")
FONTS = ("display", "sans", "condensed", "mono", "serif", "script")
VIEWS = ("R", "L", "T")
COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
IMG_RE = re.compile(r"^data:image/(png|webp|jpeg);base64,([A-Za-z0-9+/]+={0,2})$")
LIMITS = {"u": (-4.0, 4.0), "v": (-2.0, 2.0), "w": (0.01, 6.0), "h": (0.01, 6.0), "r": (-180.0, 180.0), "o": (0.0, 1.0)}


class DesignError(ValueError):
    """Not a valid design; str(e) is safe to show to the player."""


def _num(v, what):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        raise DesignError("%s must be a number" % what)
    return float(v)


def _clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


def _color(v, what, default=None):
    if v is None and default is not None:
        return default
    if not isinstance(v, str) or not COLOR_RE.match(v):
        raise DesignError("%s must be a colour like #c8102e" % what)
    return v.lower()


def _flag(v):
    return 1 if v in (1, True) else 0


def _image(d):
    m = IMG_RE.match(d) if isinstance(d, str) and len(d) <= MAX_IMG_CHARS else None
    if not m:
        raise DesignError("an image decal must be a small PNG, WebP or JPEG (up to %d KB)" % (MAX_IMG_CHARS // 1024))
    try:
        raw = base64.b64decode(m.group(2), validate=True)
    except ValueError:
        raise DesignError("image decal is not valid base64")
    kind = m.group(1)
    ok = (raw[:8] == b"\x89PNG\r\n\x1a\n" if kind == "png" else raw[:4] == b"RIFF" and raw[8:12] == b"WEBP" if kind == "webp" else raw[:2] == b"\xff\xd8")
    if not ok:
        raise DesignError("image decal does not look like a %s" % kind.upper())
    return d


def validate(doc):
    """-> a clean design (numbers clamped and rounded, unknown keys dropped); raises DesignError."""
    if not isinstance(doc, dict):
        raise DesignError("a design is a JSON object")
    base = doc.get("base") if isinstance(doc.get("base"), dict) else {}
    mode = base.get("mode", "team")
    if mode not in ("team", "solid"):
        raise DesignError("base.mode must be team or solid")
    out = {"v": 1, "base": {"mode": mode, "c": _color(base.get("c"), "base colour", "#c8ccd2")}}
    pat = doc.get("pat") if isinstance(doc.get("pat"), dict) else {}
    k = pat.get("k", "none")
    if k not in PATTERNS:
        raise DesignError("unknown pattern")
    out["pat"] = {"k": k, "c": _color(pat.get("c"), "pattern colour", "#ffffff"), "c2": _color(pat.get("c2"), "pattern colour", "#111111"),
                  "a": round(_clamp(_num(pat.get("a", 0.5), "pattern size"), 0.1, 1.0), 3)}
    decals = doc.get("decals", [])
    if not isinstance(decals, list):
        raise DesignError("decals must be a list")
    if len(decals) > MAX_DECALS:
        raise DesignError("at most %d decals" % MAX_DECALS)
    imgs, items = 0, []
    for i, d in enumerate(decals):
        if not isinstance(d, dict):
            raise DesignError("decal %d is not an object" % (i + 1))
        kind = d.get("k")
        if kind not in SHAPES + ("text", "img"):
            raise DesignError("decal %d: unknown kind" % (i + 1))
        if d.get("view") not in VIEWS:
            raise DesignError("decal %d: view must be R, L or T" % (i + 1))
        c = {"k": kind, "view": d["view"]}
        for key in ("u", "v", "w", "h", "r", "o"):
            c[key] = round(_clamp(_num(d.get(key, 1.0 if key == "o" else 0.0), key), *LIMITS[key]), 4)
        c["c"] = _color(d.get("c"), "decal colour", "#ffffff")
        c["m"], c["f"] = _flag(d.get("m")), _flag(d.get("f"))
        if kind == "text":
            s = d.get("s")
            if not isinstance(s, str):
                raise DesignError("decal %d: text is missing" % (i + 1))
            s = "".join(ch for ch in s if ch.isprintable())[:MAX_TEXT]
            if not s.strip():
                raise DesignError("decal %d: text is empty" % (i + 1))
            fo = d.get("fo", "display")
            if fo not in FONTS:
                raise DesignError("decal %d: unknown font" % (i + 1))
            c["s"], c["fo"] = s, fo
        elif kind == "img":
            imgs += 1
            if imgs > MAX_IMGS:
                raise DesignError("at most %d image decals" % MAX_IMGS)
            c["d"] = _image(d.get("d"))
        items.append(c)
    out["decals"] = items
    return out


# ---------------------------------------------------------------- storage
def path(root, user):
    return os.path.join(root, user + ".design.json")


def save(root, user, design, liv_ver):
    """Write the (already validated) design; -> its revision."""
    os.makedirs(root, exist_ok=True)
    fp = path(root, user)
    rev = int(time.time() * 1000)
    try:
        with open(fp, "r", encoding="utf-8") as f:
            rev = max(rev, int(json.load(f).get("rev", 0)) + 1)
    except (OSError, ValueError, TypeError):
        pass
    with open(fp + ".tmp", "w", encoding="utf-8") as f:
        json.dump(dict(design, rev=rev, liv=liv_ver), f, separators=(",", ":"))
    os.replace(fp + ".tmp", fp)
    return rev


def load(root, user):
    """-> the stored record ({"v", "base", "pat", "decals", "rev", "liv"}) or None."""
    try:
        with open(path(root, user), "r", encoding="utf-8") as f:
            rec = json.load(f)
        return rec if isinstance(rec, dict) else None
    except (OSError, ValueError):
        return None


def clear(root, user):
    """-> True if there was a design."""
    try:
        os.remove(path(root, user))
        return True
    except OSError:
        return False


def rate_ok(state, user, now=None):
    """state: a dict the caller keeps. True if this user may save now (and records the save)."""
    now = time.time() if now is None else now
    hist = [t for t in state.get(user, []) if now - t < 3600]
    if (hist and now - hist[-1] < MIN_GAP) or len(hist) >= MAX_PER_HOUR:
        state[user] = hist
        return False
    hist.append(now)
    state[user] = hist
    return True

"""The Quality slider selects separate rendering modes and saves its settings."""
import json
from pathlib import Path
import shutil
import struct
import subprocess

import pytest


@pytest.mark.skipif(not shutil.which("node"), reason="requires Node")
def test_hyper_quality_slider(tmp_path):
    js = Path(__file__).resolve().parents[2] / "static/js"
    for module in ("graphics", "store", "pace", "fmt"):
        shutil.copy(js / (module + ".js"), tmp_path)
    (tmp_path / "package.json").write_text('{"type":"module"}')
    subprocess.run(["node", "--input-type=module", "-e", """
import assert from "node:assert/strict";
const data = new Map();
globalThis.localStorage = {
  getItem: k => data.get(k), setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k)
};
const gfx = await import("./graphics.js");
const params = new URLSearchParams();
assert.equal(gfx.preset().key, "medium");
assert.deepEqual(gfx.PRESETS.slice(-3).map(p => p.key), ["photo", "hyper", "broadcast"]);
data.set("pw_gfx", JSON.stringify({ preset: "hyper", resolution: 1.2, shadows: true, ao: true, bloom: true }));
const upgraded = await import("./graphics.js?upgrade");
assert.equal(upgraded.prefs.resolution, 1.5);
assert.equal(JSON.parse(data.get("pw_gfx")).resolution, 1.5);
data.set("pw_gfx", JSON.stringify({ preset: "hyper", resolution: 1.2, shadows: true, ao: true, bloom: false }));
const customized = await import("./graphics.js?customized");
assert.equal(customized.prefs.resolution, 1.2);
assert.equal(customized.prefs.bloom, false);
assert.deepEqual(gfx.uhdSize(1280, 720), [3840, 2160]);
assert.deepEqual(gfx.uhdSize(720, 1280), [2160, 3840]);
assert.deepEqual(gfx.uhdSize(1200, 900), [2880, 2160]);
assert.deepEqual(gfx.uhdSize(1920, 1080, 2048), [2048, 1152]);
assert.equal(gfx.prefs.uhd, false);
gfx.setGraphicsPref("uhd", true);
assert.equal(gfx.customised(), true);
assert.equal((await import("./graphics.js?uhd")).prefs.uhd, true);
gfx.setPreset("medium");
assert.equal(gfx.prefs.uhd, false);
const modes = [];
gfx.onGraphics(() => modes.push(gfx.sceneMode(params)));
gfx.setPreset("photo");
gfx.setPreset("hyper");
assert.equal(gfx.customised(), false);
assert.equal(gfx.prefs.resolution, 1.5);
assert.equal(gfx.preset().shadowRes, 8192);
gfx.setGraphicsPref("bloom", false);
assert.equal(gfx.customised(), true);
const restored = await import("./graphics.js?reload");
assert.equal(restored.sceneMode(params), "hyper");
assert.equal(restored.prefs.bloom, false);
assert.equal(restored.sceneMode(new URLSearchParams("photo=0")), "standard");
assert.equal(restored.sceneMode(new URLSearchParams("photo=1")), "photo");
gfx.setPreset("photo");
gfx.resetGraphics();
assert.deepEqual(modes, ["photo", "hyper", "hyper", "photo", "standard"]);
assert.equal(gfx.preset().key, "medium");
assert.equal(gfx.customised(), false);
gfx.setPreset("broadcast");
assert.equal(gfx.prefs.broadcastWeather, "rain");
assert.equal(gfx.prefs.broadcastDay, false);
assert.equal(gfx.prefs.uhd, false);
assert.equal(gfx.sceneMode(params), "broadcast");
gfx.setGraphicsPref("broadcastWeather", "clear");
gfx.setGraphicsPref("broadcastDay", true);
assert.equal(gfx.prefs.shadows, true);
assert.equal(gfx.customised(), false);
gfx.setGraphicsPref("shadows", false);
gfx.setGraphicsPref("broadcastDay", false);
gfx.setGraphicsPref("broadcastDay", true);
assert.equal(gfx.prefs.shadows, false);
assert.equal(gfx.customised(), true);
const night = await import("./graphics.js?night");
assert.equal(night.sceneMode(params), "broadcast");
assert.equal(night.prefs.broadcastWeather, "clear");
assert.equal(night.prefs.broadcastDay, true);
data.set("pw_gfx", JSON.stringify({ preset:"broadcast", broadcastRain:false }));
const legacy = await import("./graphics.js?legacy");
assert.equal(legacy.prefs.broadcastWeather, "race");
assert.equal(legacy.prefs.broadcastDay, false);
assert.equal(legacy.prefs.shadows, false);
data.set("pw_gfx", JSON.stringify({preset:"broadcast",broadcastDay:true,broadcastWeather:"unexpected"}));
const fallback = await import("./graphics.js?fallback");
assert.equal(fallback.prefs.broadcastWeather, "rain");
assert.equal(fallback.prefs.shadows, true);
assert.equal(gfx.sceneMode(params), "broadcast");
gfx.setPreset("medium");
assert.equal(gfx.sceneMode(params), "standard");
const saved = data.get("pw_gfx");
for (const mode of ["day","night"]) {
  globalThis.location = new URL("https://example.test/?fixtures&phase=race&broadcast="+mode);
  const preview = await import("./graphics.js?demo="+mode);
  assert.equal(preview.sceneMode(location.searchParams),"broadcast");
  assert.equal(preview.prefs.broadcastDay,mode==="day");
  assert.equal(preview.prefs.shadows,mode==="day");
  assert.equal(preview.prefs.broadcastWeather,mode==="day"?"clear":"rain");
  assert.equal(data.get("pw_gfx"),saved);
}
for (const mode of ["live","pit"]) {
  globalThis.location = new URL("https://example.test/?broadcast="+mode);
  const preview = await import("./graphics.js?game="+mode);
  assert.equal(preview.preset().key,"broadcast");
  assert.equal(preview.prefs.broadcastWeather,"race");
  assert.equal(data.get("pw_gfx"),saved);
}
globalThis.location = new URL("https://example.test/?broadcast=day");
assert.equal((await import("./graphics.js?live")).preset().key,"medium");
"""], cwd=tmp_path, check=True)


@pytest.mark.skipif(not shutil.which("node"), reason="requires Node")
def test_broadcast(tmp_path):
    static = Path(__file__).resolve().parents[2] / "static"
    rendering = tmp_path / "three"
    rendering.mkdir()
    (tmp_path / "sound").mkdir()
    shutil.copy(static / "js/sound/model.js", tmp_path / "sound")
    for module in ("pit-replay", "store", "pace", "fmt"):
        shutil.copy(static / "js" / (module + ".js"), tmp_path)
    shutil.copy(static / "fixtures/pit-replay.json", tmp_path)
    for module in ("broadcast", "frame-budget", "pit-crew", "visor", "volume", "audience", "grandstand",
                   "wear", "paddock", "starting-grid", "rollhoop", "cockpit"):
        shutil.copy(static / "js/three" / (module + ".js"), rendering)
    # Use the same module as the browser's import map, without npm.
    shutil.copy(static / "vendor/three/build/three.module.min.js", tmp_path)
    shutil.copy(static / "vendor/three/examples/jsm/utils/BufferGeometryUtils.js", tmp_path)
    (tmp_path / "package.json").write_text(json.dumps({
        "type": "module", "name": "three",
        "exports": {".": "./three.module.min.js", "./addons/utils/*": "./*"},
    }))
    shutil.copy(static.parent / "tests/broadcast.mjs", rendering)
    subprocess.run(["node", "broadcast.mjs"], cwd=rendering, check=True)


def test_car_visibility_matches_render_meshes():
    """Re-exporting a mesh can invalidate the baked per-vertex attributes."""
    assets = Path(__file__).resolve().parents[2] / "static/assets"
    data = (assets / "car_nova_visibility.bin").read_bytes()
    cursor = 0
    for level in range(3):
        glb = (assets / f"car_nova_l{level}.glb").read_bytes()
        size, = struct.unpack_from("<I", glb, 12)
        model = json.loads(glb[20:20 + size])

        def vertices(index):
            node = model["nodes"][index]
            if "mesh" in node:
                for part in model["meshes"][node["mesh"]]["primitives"]:
                    yield model["accessors"][part["attributes"]["POSITION"]]["count"]
            for child in node.get("children", []):
                yield from vertices(child)

        roots = model["scenes"][model.get("scene", 0)]["nodes"]
        counts = [n for root in roots for n in vertices(root)]
        header = struct.Struct(f"<{1 + len(counts)}I")
        assert header.unpack_from(data, cursor) == (len(counts), *counts)
        cursor += header.size
        sky = data[cursor:cursor + sum(counts)]
        assert min(sky) < 16 and max(sky) > 200
        cursor += sum(counts)
    assert cursor == len(data)

"""Speeds and temperatures show in metric by default; viewers can switch to imperial and it sticks."""
from pathlib import Path
import shutil
import subprocess

import pytest

CHECK = """
import assert from "node:assert/strict";
const store = {};
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
const f = await import("./fmt.js?a");
assert.equal(f.speed(50), 180); assert.equal(f.speedUnit(), "km/h");
assert.equal(f.temp(100), 100); assert.equal(f.tempUnit(), "°C");
f.toggleUnits();
assert.equal(f.speed(50), 112); assert.equal(f.speedUnit(), "mph");
assert.equal(f.temp(100), 212); assert.equal(f.temp(-40), -40); assert.equal(f.tempUnit(), "°F");
assert.equal(f.kmh(50), 180);   // gear and physics maths stay metric
assert.equal(store["pw.units"], "imperial");
const again = await import("./fmt.js?b");   // a fresh page load remembers the choice
assert.ok(again.isImperial());
"""


@pytest.mark.skipif(not shutil.which("node"), reason="requires Node")
def test_unit_toggle(tmp_path):
    shutil.copy(Path(__file__).resolve().parents[2] / "static" / "js" / "fmt.js", tmp_path)
    (tmp_path / "package.json").write_text('{"type":"module"}')
    subprocess.run(["node", "--input-type=module", "-e", CHECK], cwd=tmp_path, check=True)

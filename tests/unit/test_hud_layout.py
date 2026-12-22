"""HUD dragging uses screen coordinates even when the panel is zoomed."""
from pathlib import Path
import shutil
import subprocess

import pytest


@pytest.mark.skipif(not shutil.which("node"), reason="requires Node")
def test_panel_drag_and_resize(tmp_path):
    source = Path(__file__).resolve().parents[2] / "static/js/ui/hud-geometry.js"
    shutil.copy(source, tmp_path / "geometry.mjs")
    subprocess.run(["node", "--input-type=module", "-e", """
import assert from "node:assert/strict";
import { dragPanel, GRID } from "./geometry.mjs";

const viewport = { width: 1440, height: 850 };
const rect = { left: 128, top: 160, width: 320, height: 300 };
const start = { rect, scale: 0.8, panel: { width: [340, 580], height: true } };
const near = (a, b) => assert(Math.abs(a - b) < 0.001, a + " != " + b);
const left = (p, w) => 24 + p.x / 100 * (viewport.width - 48 - w);
const top = (p, h) => 72 + p.y / 100 * (viewport.height - 100 - h);

const snapped = dragPanel(start, 11, -6, true, viewport);
near(left(snapped, rect.width), rect.left + GRID);
near(top(snapped, rect.height), rect.top - GRID);
const free = dragPanel(start, 11, -6, false, viewport);
near(left(free, rect.width), rect.left + 11);
near(top(free, rect.height), rect.top - 6);
assert.deepEqual(dragPanel(start, -9999, 9999, true, viewport), { x: 0, y: 100 });

for (const corner of ["nw", "ne", "sw", "se"]) {
  const p = dragPanel({ ...start, corner }, 32, 24, true, viewport);
  const west = corner.includes("w"), north = corner.includes("n");
  const w = p.width * start.scale, h = p.height / 100 * (viewport.height - 100);
  near(w, rect.width + (west ? -32 : 32));
  near(h, rect.height + (north ? -24 : 24));
  near(left(p, w), rect.left + (west ? 32 : 0));
  near(top(p, h), rect.top + (north ? 24 : 0));
}

const battle = { ...start, panel: { bottom: 80 }, corner: "se", scale: 1 };
near(dragPanel(battle, 320, 300, false, viewport).scale, 130);
near(dragPanel(battle, -320, -300, false, viewport).scale, 75);
"""], cwd=tmp_path, check=True)


@pytest.mark.skipif(not shutil.which("node"), reason="requires Node")
def test_compact_standings_follow_selected_car(tmp_path):
    source = Path(__file__).resolve().parents[2] / "static/js/ui/hud-geometry.js"
    shutil.copy(source, tmp_path / "geometry.mjs")
    subprocess.run(["node", "--input-type=module", "-e", """
import assert from "node:assert/strict";
import { insetBattle, timingPitch, timingRows } from "./geometry.mjs";

for (const [height, cars, pitch, inset] of [
  [650, 22, 17, true], [768, 22, 22, true], [917, 22, 24, false],
  [917, 24, 24, true], [1080, 24, 24, false],
]) {
  assert.equal(timingPitch(height, cars), pitch);
  assert.equal(insetBattle(height, cars, pitch), inset);
  assert.equal(insetBattle(height, 6, pitch), false);
}

assert.deepEqual(timingRows(0, -1, true), []);
assert.deepEqual(timingRows(4, 2, true), [0, 1, 2, 3]);
assert.deepEqual(timingRows(22, -1, true), [0, 1, 2, 3, 4, 5]);
assert.deepEqual(timingRows(22, 10, true), [0, 8, 9, 10, 11, 12]);
assert.deepEqual(timingRows(22, 21, true), [0, 17, 18, 19, 20, 21]);
assert.deepEqual(timingRows(22, 10, false), Array.from({ length: 22 }, (_, i) => i));
for (let i = 0; i < 22; i++) {
  const rows = timingRows(22, i, true);
  assert.equal(rows.length, 6);
  assert.equal(rows[0], 0);
  assert(rows.includes(i));
  if (i > 0) assert(rows.includes(i - 1));
  if (i < 21) assert(rows.includes(i + 1));
}
"""], cwd=tmp_path, check=True)

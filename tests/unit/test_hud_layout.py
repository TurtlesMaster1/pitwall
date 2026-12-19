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

"""Run all nine no-code starters from the browser generator against the actual setup budget."""
import json
from pathlib import Path
import shutil
import subprocess

import pytest

from race.setup import validate


def test_first_drive_presets():
    if not shutil.which("node"):
        pytest.skip("node is required to run the browser starter generator")
    source = Path(__file__).parents[2] / "static/js/ui/starter.js"
    script = source.read_text() + """
        for (const setup of ["balanced", "grip", "speed"])
            for (const gap of ["early", "normal", "late"])
                console.log(JSON.stringify([setup, gap, starterCode(setup, gap)]));
    """
    result = subprocess.run(["node", "--input-type=module"], input=script, check=True,
                            capture_output=True, text=True, timeout=15)
    assert len(result.stdout.splitlines()) == 9
    for row in result.stdout.splitlines():
        setup, timing, code = json.loads(row)
        bot = {}
        exec(code, bot)
        assert bot["API"] == 3
        levels, error = validate(bot["setup"]({}))
        assert error is None
        assert levels["downforce"] == {"grip": 7, "balanced": 5, "speed": 3}[setup]
        gap = {"early": 44, "normal": 32, "late": 22}[timing]
        # A rival across a bend can project just ahead of the nose but be far away on track.
        ahead = {"in_pit": False, "rel_x": 10, "track_gap": -500, "lateral_offset": 1}
        state = {"me": {"lateral_offset": 0}, "cars": [ahead]}
        assert bot["drive"](state)["line"] == 0
        ahead["track_gap"] = gap + 1
        assert bot["drive"](state)["line"] == 0
        ahead["track_gap"] = gap - 1
        assert bot["drive"](state)["line"] < 0
        ahead["lateral_offset"] = -1
        assert bot["drive"](state)["line"] > 0
        state["me"]["lateral_offset"] = 3
        ahead.update(track_gap=-2, lateral_offset=1)
        assert bot["drive"](state)["line"] > 0  # no cutting across a car alongside
        ahead["track_gap"] = -8
        assert bot["drive"](state)["line"] == 0


@pytest.mark.skipif(not shutil.which("node"), reason="requires Node")
def test_guest_practice_guide(tmp_path):
    js = Path(__file__).resolve().parents[2] / "static/js"
    (tmp_path / "ui").mkdir()
    for module in ("fmt.js", "ui/starter.js", "ui/practice-guide.js"):
        shutil.copy(js / module, tmp_path / module)
    (tmp_path / "package.json").write_text('{"type":"module"}')
    subprocess.run(["node", "--input-type=module", "-e", """
import assert from "node:assert/strict";
import { practiceGuide } from "./ui/practice-guide.js";
const guide = practiceGuide();
const car = { id: 1, v: 60, setup: { downforce: 5 } };
const guest = { setup: "balanced", pass: "normal" };
const panel = () => guide.panel(guest, car, true);
const reading = () => guide.observe(car, "classic", guest);
assert.match(panel(), /data-act="speed"/);
assert.match(reading(), /Balanced 216/);
guest.setup = "speed";
car.v = 100;
assert.match(reading(), /Waiting/); // old snapshot after submitting a change
car.setup.downforce = 3;
car.inPit = true;
assert.match(reading(), /Pit lane/);
car.inPit = false;
car.v = 70;
assert.match(reading(), /Balanced 216.*Speed 252/);
car.v = 40;
assert.match(reading(), /Speed 252/);
assert.match(guide.panel(guest, car, true, false, true), /data-act="next"/);
assert.match(panel(), /data-act="passing"/);
guest.pass = "early";
assert.match(panel(), /44 m/);
assert.match(panel(), /data-act="login"/);
assert.match(guide.panel(guest, car, false), /data-act="follow"/);
guest.hideGuide = true;
assert.doesNotMatch(panel(), /bc__guide/);
assert.match(panel(), /data-act="tune"/);
assert.doesNotMatch(guide.observe(car, "new-track", guest), /Balanced|252/);
"""], cwd=tmp_path, check=True, timeout=15)

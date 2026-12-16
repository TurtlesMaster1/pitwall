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
        ahead = {"in_pit": False, "rel_x": gap + 1, "lateral_offset": 1}
        assert bot["drive"]({"cars": [ahead]})["line"] == 0
        ahead["rel_x"] = gap - 1
        assert bot["drive"]({"cars": [ahead]})["line"] < 0
        ahead["lateral_offset"] = -1
        assert bot["drive"]({"cars": [ahead]})["line"] > 0

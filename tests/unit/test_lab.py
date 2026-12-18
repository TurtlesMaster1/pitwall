"""Static-site bundle must match the shipping game, including physics changes."""
import json
import shutil
import subprocess
import sys
import zipfile

import pytest

from tools_web.build_lab import ROOT, OUTPUT, sources


def test_browser_physics_matches_checkout():
    with zipfile.ZipFile(OUTPUT) as archive:
        files = {name: archive.read(name).decode() for name in archive.namelist()}
        assert files == dict(sources()), "Rebuild with python tools_web/build_lab.py"


def test_first_victory_and_preserve_edits(tmp_path):
    if not shutil.which("node"):
        pytest.skip("requires Node")
    driver = (ROOT / 'static/js/lab/driver.js').read_text()
    scripts = subprocess.check_output(['node', '--input-type=module'], text=True, input=driver + """
        const custom = driver() + '# my note';
        if (settings(custom) || settings(driver().replace('28','99'))) throw Error('unsafe roundtrip');
        const values = settings(driver());
        values[0] = 41;
        console.log(JSON.stringify([driver(), driver(values)]));
    """)
    with zipfile.ZipFile(OUTPUT) as archive:
        archive.extractall(tmp_path)
    subprocess.run([sys.executable, '-c', """
import json, sys, trial
starter, faster = json.load(sys.stdin)
def times(source):
    rows = json.loads(trial.run('bend', source))['rows']
    return [r['splits'][-1] for r in rows]
house, first = times(starter)
assert times(starter) == [house, first]
other, improved = times(faster)
assert other == house and improved < house < first
"""], input=scripts, text=True, cwd=tmp_path, check=True)

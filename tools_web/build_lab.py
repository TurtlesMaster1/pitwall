"""Bundle only public simulation sources for offline computation on the static site."""
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'static/assets/classic.zip'


def sources():
    for name in ('runner_core', 'track', 'botview', 'botapi/__init__', 'botapi/controls',
                 'botapi/autodrive', 'botapi/v2', 'botapi/v3', 'race/__init__', 'race/setup',
                 'race/timing', 'race/weather', 'race/dynamics'):
        yield name + '.py', (ROOT / (name + '.py')).read_text()
    server = (ROOT / 'server.py').read_text()
    # No HTTP stack, account storage, bot subprocesses or deployment configuration.
    engine = """import collections, json, math, os, random, threading, time
PRACTICE, SUPPORT = True, False
def spawn_dirty_hosts(): pass
def restore_live(car): pass
"""
    for start, end in [('import numpy as np', 'ROOT = '), ('PHYS_HZ = ', '# ---------------- bot processes'),
                       ('class Worker:', 'def bot_command('), ('class Car:', '# ---------------- persistence')]:
        i = server.index(start)
        engine += server[i:server.index(end, i)]
    yield 'server.py', engine
    yield 'trial.py', (ROOT / 'tools_web/trial.py').read_text()


if __name__ == '__main__':
    with zipfile.ZipFile(OUTPUT, 'w') as archive:
        for name, text in sources():
            archive.writestr(zipfile.ZipInfo(name), text, compress_type=zipfile.ZIP_DEFLATED)

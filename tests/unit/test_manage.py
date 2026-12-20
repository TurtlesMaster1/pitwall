import json
import os
import subprocess
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def manage(data, *args):
    return subprocess.run([sys.executable, "manage.py", *args], cwd=ROOT, capture_output=True, text=True, timeout=60,
                          env=dict(os.environ, PITWALL_DATA=str(data), PITWALL_ACCOUNTS_FILE=str(data / "accounts.json")))


@pytest.mark.parametrize("name", ["sid", "Sid"])
def test_add_refuses_to_replace_an_existing_account(tmp_path, name):
    accounts = tmp_path / "accounts.json"
    accounts.write_text(json.dumps({"sid": {"admin": True, "color": "#ff2d55", "salt": "aa", "hash": "bb",
                                            "gid": "linked", "profile": {"headline": "Full throttle"}}}))
    before = accounts.read_bytes()
    r = manage(tmp_path, "add", name)
    assert r.returncode != 0
    assert "already exists" in r.stderr and "passwd sid" in r.stderr
    assert accounts.read_bytes() == before
    assert not (tmp_path / "ACCOUNTS.local.txt").exists()


def test_add_creates_a_new_account(tmp_path):
    r = manage(tmp_path, "add", "newbie")
    assert r.returncode == 0, r.stderr
    acc = json.loads((tmp_path / "accounts.json").read_text())["newbie"]
    assert acc["admin"] is False and acc["salt"] and acc["hash"]

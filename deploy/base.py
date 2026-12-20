"""Deploy the public main branch on the Debian host running pitwall.service."""
import json
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
from pathlib import Path
from urllib.request import urlopen

ROOT = Path("/opt/pitwall")
REPO = "https://github.com/siddharthahiremath/pitwall.git"
DIVISIONS = ("", "/race-b", "/f3")


def git(*args):
    return subprocess.check_output(
        ["git", "--git-dir", ROOT / "main.git", *args], timeout=90
    )


def fetch():
    if not (ROOT / "main.git").exists():
        git("init", "--bare", "--quiet")
    git("fetch", "--quiet", "--no-tags", "--depth=1", REPO, "+refs/heads/main:refs/heads/main")
    return git("rev-parse", "refs/heads/main").decode().strip()


def check_divisions():
    """Run in a fresh interpreter in the candidate checkout, with disposable race data."""
    sys.path.insert(0, str(Path.cwd()))
    from race.divisions import allocate
    from race.store import Store

    # The first grid only seeds divisions. The next one has results to process.
    with tempfile.TemporaryDirectory() as data:
        teams = [f"team{i}" for i in range(27)]
        first = allocate(data, "one", teams, 11, {})
        for tier, directory in enumerate(("", "support", "f3"), 1):
            owners = [name for name in teams if first["teams"][name] == tier]
            rows = [dict(owner=name, pos=i, classified=True, laps=10, time=600 + i)
                    for i, name in enumerate(owners, 1)]
            Store(Path(data) / directory).save_race("one", "results", {"rows": rows})
        second = allocate(data, "two", teams, 11, first)
        if sorted(second["teams"].values()) != [1] * 11 + [2] * 11 + [3] * 5:
            raise RuntimeError("Expected 11, 11 and 5 teams on the second grid")


def stage(revision, dest):
    # Export only committed files. Never mix an old release's modules into the new one.
    with tempfile.TemporaryFile(dir=ROOT) as archive:
        subprocess.run(["git", "--git-dir", ROOT / "main.git", "archive", revision],
                       stdout=archive, check=True, timeout=60)
        archive.seek(0)
        with tarfile.open(fileobj=archive) as files:
            files.extractall(dest, filter="data")
    dest.chmod(0o755)  # sandboxed drivers need to reach runner.py
    if not (dest / "server.py").is_file():
        raise RuntimeError("Missing server.py")
    subprocess.run([ROOT / "venv/bin/python", "-I", "-m", "compileall", "-q", "server.py",
                    "runner.py", "runner_core.py", "botapi", "markets", "race", "trackgen"],
                   cwd=dest, check=True, timeout=60)
    subprocess.run([ROOT / "venv/bin/python", "-I", Path(__file__).resolve(), "--check-divisions"],
                   cwd=dest, check=True, timeout=15)
    (dest / ".revision").write_text(revision + "\n")


def snapshot(prefix):
    with urlopen(f"http://127.0.0.1:8765{prefix}/api/snapshot", timeout=3) as response:
        return json.load(response)


def can_restart():
    for prefix in DIVISIONS:
        state = snapshot(prefix)
        race = state["race"]
        # A quick reboot restores a running race, but discards qualifying and the grid.
        if race["phase"] in ("quali", "grid") or race.get("flag"):
            return False
        if race["phase"] == "race" and not state["cars"]:
            return False
    return True


def healthy():
    deadline = time.monotonic() + 60
    first_tick = None
    while time.monotonic() < deadline:
        try:
            for prefix in (*DIVISIONS, "/practice"):
                state = snapshot(prefix)
                if not isinstance(state.get("cars"), list) or not state.get("phase"):
                    raise ValueError("Incomplete snapshot")
                if prefix in DIVISIONS and state["phase"] == "race" and not state["cars"]:
                    raise ValueError(f"Waiting for cars in {prefix or 'F1'}")
                if not prefix:
                    tick = state["t"]
                    # Director.idle() stops physics without setting the manual pause flag.
                    idle = state["phase"] in ("overnight", "break", "results")
                    paused = state.get("paused")
            if first_tick is not None and (idle or paused or tick > first_tick):
                return
            first_tick = tick
        except (OSError, ValueError, KeyError) as error:
            first_tick = None
            print(f"Waiting for feeds: {error}", flush=True)
        time.sleep(2)
    raise RuntimeError("Pitwall feeds did not recover")


def service(action):
    subprocess.run(["systemctl", action, "pitwall.service"], check=True)


def deploy(revision):
    app = ROOT / "app"
    previous = ROOT / "app.previous"
    failed = ROOT / "failed-revision"
    for marker in (app / ".revision", failed):
        if marker.exists() and marker.read_text().strip() == revision:
            return
    if not can_restart():
        print(f"Deferring {revision} until the grids are clear")
        return

    with tempfile.TemporaryDirectory(dir=ROOT) as temp:
        candidate = Path(temp) / "app"
        stage(revision, candidate)
        if not can_restart():
            return
        if previous.exists():
            shutil.rmtree(previous)
        print(f"Installing {revision}", flush=True)
        service("stop")
        try:
            app.rename(previous)
            candidate.rename(app)
            service("start")
            healthy()
        except Exception:
            print(f"Rolling back {revision}", flush=True)
            if previous.exists():
                if app.exists():
                    service("stop")
                    app.rename(candidate)
                previous.rename(app)
            service("start")
            failed.write_text(revision + "\n")
            healthy()
            raise
        failed.unlink(missing_ok=True)
        print(f"Serving {revision}")


if __name__ == "__main__":
    if sys.argv[1:] == ["--check-divisions"]:
        check_divisions()
    elif len(sys.argv) == 1:
        deploy(fetch())
    else:
        raise SystemExit("usage: pitwall-deploy.py [--check-divisions]")

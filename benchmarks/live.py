"""Measure the live page and a full local F1 field. See README.md for setup."""
import argparse
import json
import math
import os
from pathlib import Path
import platform
import shutil
import socket
import statistics
import subprocess
import sys
import tempfile
import time
import urllib.request
from contextlib import contextmanager

import psutil
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
TEAMS = 11


def snapshot(url):
    with urllib.request.urlopen(url + "/api/snapshot", timeout=3) as response:
        return json.load(response)


@contextmanager
def race(data):
    (data / "bots").mkdir()
    accounts = {f"bench{i:02}": {"color": f"#{(i + 1) * 1234567:06x}"} for i in range(TEAMS)}
    (data / "accounts.json").write_text(json.dumps(accounts))
    for name in accounts:
        shutil.copyfile(ROOT / "examples/v3_template.py", data / "bots" / f"{name}.py")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    url = f"http://127.0.0.1:{port}"
    env = {k: v for k, v in os.environ.items() if not k.startswith("PITWALL_")}
    env.update(HOST="127.0.0.1", PORT=str(port), PITWALL_DATA=str(data), PITWALL_CARS="2",
               PITWALL_SUPPORT="0", PITWALL_PRACTICE="0", PITWALL_NO_PREGEN="1",
               PITWALL_BREAKS="1", PITWALL_LAUNCH_AT=str(time.time() + 5), PITWALL_QUALI_S="2")
    start = time.monotonic()
    proc = subprocess.Popen([sys.executable, "server.py"], cwd=ROOT, env=env, stdout=sys.stderr)
    try:
        while proc.poll() is None and time.monotonic() - start < 20:
            try:
                snapshot(url)
                break
            except OSError:
                time.sleep(.02)
        else:
            raise RuntimeError("Server failed to start")
        startup = 1000 * (time.monotonic() - start)
        print(f"First snapshot in {startup:.0f} ms. Waiting for lights out at {url}", file=sys.stderr)
        while time.monotonic() - start < 120:
            state = snapshot(url)
            if state["race"] and state["race"]["phase"] == "race":
                break
            time.sleep(.5)
        else:
            raise RuntimeError(f"Race stuck in {state['phase']}")
        time.sleep(10)
        yield url, psutil.Process(proc.pid), startup
    finally:
        proc.terminate()
        try:
            proc.wait(10)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()


# Start the clock in the page so driver round trips and the load event don't gate readiness.
OBSERVE = """
({quality, count}) => {
  localStorage.setItem("pw_quality", quality);
  const map = quality === "low";
  const marks = window.bench = {};
  function check() {
    const v = window.v3;
    const canvas = document.getElementById(map ? "map2d" : "world3d");
    if (!marks.live && canvas && !canvas.hidden && canvas.width > 300 &&
        document.querySelectorAll("#twl .trow").length === count &&
        (map || (v?.on && v.cars.size === count))) marks.live = performance.now();
    if (marks.live && (map || [...v.cars.values()].every(
        car => car.lodMeshes?.every(meshes => meshes.length)))) {
      marks.ready = performance.now();
      return;
    }
    requestAnimationFrame(check);
  }
  requestAnimationFrame(check);
}
"""


def chrome_cpu(chrome):
    processes = chrome.send("SystemInfo.getProcessInfo")["processInfo"]
    return {p["id"]: p["cpuTime"] for p in processes}


def chrome_delta(before, after):
    return sum(t - before.get(pid, 0) for pid, t in after.items())


def navigate(page, url, chrome):
    start = chrome_cpu(chrome)
    page.goto(url)
    page.wait_for_function("window.bench.ready")
    cpu = chrome_delta(start, chrome_cpu(chrome))
    metrics = page.evaluate("""() => {
      const nav = performance.getEntriesByType("navigation")[0];
      const resources = performance.getEntriesByType("resource");
      const track = resources.find(r => r.name.endsWith("/api/track"));
      return {ttfb_ms: nav.responseStart, fcp_ms: performance.getEntriesByName("first-contentful-paint")[0]?.startTime,
              load_ms: nav.loadEventEnd, track_ms: track.responseEnd, live_ms: bench.live,
              ready_ms: bench.ready,
              three_end_ms: Math.max(0, ...resources.filter(r => r.name.includes("/three@") &&
                r.name.endsWith(".js") && !r.name.includes("/draco/")).map(r => r.responseEnd)),
              requests: resources.length,
              local_KiB: resources.filter(r => r.name.startsWith(location.origin + "/"))
                .reduce((n, r) => n + r.transferSize, 0) / 1024};
    }""")
    metrics["chrome_cpu_ms"] = cpu * 1000
    return metrics


def cpu_seconds(proc):
    cpu = proc.cpu_times()
    return cpu.user + cpu.system


def counters(server, chrome):
    bots = server.children()
    if len(bots) != TEAMS:
        raise RuntimeError(f"Expected {TEAMS} bot hosts, got {len(bots)}")
    return (time.monotonic(), cpu_seconds(server), {p.pid: cpu_seconds(p) for p in bots},
            chrome_cpu(chrome))


def sample(url, server, chrome, seconds, page=None):
    before = snapshot(url)
    if page:
        page.evaluate("""() => {
          window.framesMs = [];
          const frame = t => { framesMs.push(t); window.raf = requestAnimationFrame(frame); };
          window.raf = requestAnimationFrame(frame);
        }""")
    start, host, bots, browser = counters(server, chrome)
    time.sleep(seconds)
    end, host2, bots2, browser2 = counters(server, chrome)
    after = snapshot(url)
    for state in (before, after):
        cars = state["cars"]
        if (state["phase"] != "race" or len(cars) != 2 * TEAMS or
                not all(c["alive"] and not c["err"] and c["api"] == 3 for c in cars)):
            raise RuntimeError("Expected a live race with healthy API v3 bots")
    if bots.keys() != bots2.keys():
        raise RuntimeError("Bot restarted during measurement")
    dt = end - start
    row = dict(server_pct=100 * (host2 - host) / dt,
               bots_pct=100 * (sum(bots2.values()) - sum(bots.values())) / dt,
               chrome_pct=100 * chrome_delta(browser, browser2) / dt,
               sim_rate=(after["t"] - before["t"]) / dt)
    if page:
        frames = page.evaluate("""async () => {
          cancelAnimationFrame(raf);
          const {S} = await import("/js/store.js");
          if (S.conn !== "live" || S.sample) throw Error("Expected live WebSocket");
          return framesMs;
        }""")
        intervals = sorted(b - a for a, b in zip(frames, frames[1:]))
        row.update(raf_hz=1000 / statistics.mean(intervals),
                   frame_p95_ms=intervals[math.ceil(.95 * len(intervals)) - 1])
    return row


def viewer(browser, chrome, url, server, mode, seconds):
    with browser.new_context(viewport={"width": 1440, "height": 900}) as context:
        quality = "high" if mode == "3d" else "low"
        config = json.dumps(dict(quality=quality, count=2 * TEAMS))
        context.add_init_script(f"({OBSERVE})({config})")
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("requestfailed", lambda req: print(req.url, req.failure, file=sys.stderr))
        cold = navigate(page, url, chrome)
        repeat = navigate(page, url, chrome)
        page.wait_for_timeout(2000)
        compute = sample(url, server, chrome, seconds, page)
        if errors:
            raise RuntimeError(errors)
        return {"cold": cold, "repeat": repeat, "compute": compute}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rounds", type=int, default=6)
    parser.add_argument("--seconds", type=int, default=5, help="CPU sampling window")
    parser.add_argument("--channel", default="chrome", help="Playwright browser channel")
    args = parser.parse_args()
    if min(args.rounds, args.seconds) < 1:
        parser.error("rounds and seconds must be positive")
    rows = {}
    with tempfile.TemporaryDirectory() as tmp, race(Path(tmp)) as (url, server, startup):
        with sync_playwright() as pw, pw.chromium.launch(channel=args.channel) as browser:
            chrome = browser.new_browser_cdp_session()
            gpu = chrome.send("SystemInfo.getInfo")["gpu"]["auxAttributes"]["glRenderer"]
            meta = dict(vars(args), python=platform.python_version(), os=platform.platform(),
                        browser=browser.version, renderer=gpu, server_start_ms=startup)
            print(meta, file=sys.stderr)
            for i in range(args.rounds):
                modes = ["none", "3d", "map"]
                for mode in modes[i % 3:] + modes[:i % 3]:
                    if mode == "none":
                        time.sleep(2)
                        values = {"compute": sample(url, server, chrome, args.seconds)}
                    else:
                        values = viewer(browser, chrome, url, server, mode, args.seconds)
                    for key, row in values.items():
                        rows.setdefault(f"{mode}_{key}", []).append(row)
                    print(f"Round {i+1} {mode}", values, file=sys.stderr, flush=True)
    medians = {name: {k: statistics.median(r[k] for r in runs) for k in runs[0]}
               for name, runs in rows.items()}
    print(json.dumps(dict(meta=meta, medians=medians, samples=rows), indent=2))


if __name__ == "__main__":
    main()

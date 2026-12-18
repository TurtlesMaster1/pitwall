"""Opt-in acceptance run: disposable local server, Chromium and the pinned Pyodide CDN."""
import argparse
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def exercise(browser, base, output):
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.set_default_timeout(30000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    find = page.locator

    def shot(name):
        if output:
            output.mkdir(parents=True, exist_ok=True)
            page.evaluate("scrollTo(0,0)")
            page.wait_for_timeout(420)
            page.screenshot(path=output / (name + ".png"), full_page=True)

    def wait_run():
        expect(find("[data-run]")).not_to_have_text("Cancel", timeout=45000)
        assert find(".report").is_visible(), find(".feedback").inner_text()

    page.goto(base + "/?fixtures")
    expect(find(".grid-invite")).to_be_visible()
    find('[data-cam="chase"]').click()
    page.wait_for_timeout(1800)
    shot("broadcast")
    page.set_viewport_size({"width":390,"height":844})
    shot("mobile-broadcast")
    page.set_viewport_size({"width":1440,"height":900})
    start = time.monotonic()
    find(".grid-invite .launch").click()
    wait_run()
    print("First test %.2fs" % (time.monotonic()-start))
    expect(find(".finish strong")).to_have_text("P2")
    expect(find(".finding")).to_contain_text("Corner speed")
    shot("first-bend")
    find('[aria-label="Corner speed"]').fill("41")
    find("[data-run]").click()
    wait_run()
    expect(find(".finish strong")).to_have_text("Victory")
    expect(find(".finish")).to_contain_text("Personal best")
    find('[data-seek="2"]').click()
    shot("victory")
    find("[data-next]").click()
    wait_run()
    find("[data-next]").click()
    wait_run()
    expect(find(".classification span")).to_have_count(4)
    shot("sprint")
    page.set_viewport_size({"width":390,"height":844})
    assert page.evaluate("document.body.scrollWidth <= innerWidth")
    shot("mobile-sprint")
    find("[data-car]").click()
    find(".identity summary").click()
    find('[name=team]').fill("Scuderia Nova")
    find('[name=number]').fill("17")
    find('[name=color]').fill("#2088ff")
    shot("mobile-garage")
    page.set_viewport_size({"width":1440,"height":900})
    shot("garage")
    find("[data-deploy]").click()
    find(".auth-form [name=user]").fill("rookie")
    for field in ("pass","pass2"):
        find(".auth-form [name="+field+"]").fill("test-only-password")
    find(".auth-form [type=submit]").click()
    expect(find("[data-deploy]")).to_have_text("Deploy to race")
    expect(find('[aria-label="Corner speed"]')).to_have_value("41")
    expect(find('[name=team]')).to_have_value("Scuderia Nova")
    with page.expect_response(lambda r: r.url.endswith("/api/my/bot") and r.request.method=="POST") as deploy:
        find("[data-deploy]").click()
    assert deploy.value.ok, deploy.value.text()
    assert "CORNER = 41" in deploy.value.request.post_data_json["code"]
    # Exercise a returning account with a controlled pair of division records.
    ids = ["2026-12-01-0800","2026-12-01-0930"]
    history = [dict(race_id=rid, points=18) for rid in ids]
    table = {"drivers":[dict(pos=2,name="rookie#1",history=history,finishes=[1,2]),
                        dict(pos=1,name="apex#1",history=history,finishes=[2,1])]}
    page.route("**/api/divisions", lambda r:r.fulfill(json={"teams":{"rookie":3}}))
    page.route("**/api/f3/standings?era=v3", lambda r:r.fulfill(json=table))
    page.evaluate("localStorage.setItem('pw_last_gp_rookie3','2026-12-01-0800')")
    page.goto(base+"/")
    expect(find(".recap")).to_contain_text("Since your last visit")
    expect(find(".recap")).to_contain_text("1–1")
    shot("returning")
    def result(route):
        rows = [dict(owner=u, car=u+"#1", pos=i+1, time=90+i, best=44+i, laps=2, classified=True,
                     points=25-i*7, stops=0) for i,u in enumerate(["apex","rookie"])]
        route.fulfill(json={"results":{"type":"classic","rows":[dict(rows[0], owner="nova",car="nova#1")],"laps":2},
                            "f3":{"rows":rows,"laps":2}})
    page.route("**/api/results?race=*", result)
    find(".recap [data-summary] a").click()
    expect(find(".gp-review")).to_contain_text("F3 / P2")
    expect(find(".gp-review")).to_contain_text("+1.000 s vs apex#1")
    shot("race-review")
    page.go_back()
    find('.recap a[href="/schedule"]').click()
    expect(find(".page")).to_be_visible()
    page.goto(base+"/garage")
    expect(find('[aria-label="Corner speed"]')).to_have_value("41")
    find('[data-a="menu"]').click()
    find('[data-a="logout"]').click()
    expect(find("[data-deploy]")).to_have_text("Create team")
    assert page.evaluate("sessionStorage.getItem('pw_lab_rookie')") is None
    page.goto(base+"/?fixtures")
    find(".expert").click()
    expect(find(".source")).to_be_visible()
    expect(find(".tabs-lab a")).to_have_attribute("href", "/docs/api/v3")
    find(".trial-bar select").select_option("bend")
    shot("python")
    def type_code(code):
        find(".CodeMirror").click()
        page.keyboard.press("ControlOrMeta+a")
        page.keyboard.insert_text(code)
    type_code("def drive(:")
    find("[data-run]").click()
    expect(find(".feedback")).to_contain_text("SyntaxError", timeout=30000)
    find("[data-tune]").click()
    expect(find(".ranges")).to_contain_text("custom Python")
    find("[data-python]").click()
    expect(find(".CodeMirror")).to_contain_text("drive(:")
    type_code('API = 3\ndef drive(state):\n    print("custom driver")\n    return {"line": 1}')
    page.keyboard.press("Control+Enter")
    wait_run()
    expect(find(".report pre")).to_contain_text("custom driver")
    type_code("import js\nassert js.self.origin == 'null'\nassert not hasattr(js, 'localStorage')\n"
              "API = 3\ndef drive(state): return {'line': 0}")
    find("[data-run]").click()
    wait_run()
    type_code("while True: pass")
    find("[data-run]").click()
    expect(find(".feedback")).to_contain_text("Simulating", timeout=30000)
    find("[data-run]").click()
    expect(find(".feedback")).to_have_text("Test cancelled.")
    find("[data-best]").click()
    find("[data-run]").click()
    wait_run()
    page.reload()
    expect(find(".lab")).to_contain_text("Restore best")
    assert not errors, errors
    print("Guest, rematch, sprint, signup, deployment, return, logout and Python passed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--shots", type=Path)
    parser.add_argument("--channel")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as data, socket.socket() as sock, sync_playwright() as p:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        sock.close()
        env = {k:v for k,v in os.environ.items() if not k.startswith("PITWALL_")}
        env.update(PORT=str(port), HOST="127.0.0.1", PITWALL_DATA=data, PITWALL_DEMO="1",
                   PITWALL_SUPPORT="0", PITWALL_PRACTICE="0", PITWALL_GOOGLE_SIGNUP_ONLY="0")
        base = "http://127.0.0.1:%d" % port
        server = subprocess.Popen([sys.executable, "server.py"], cwd=ROOT, env=env)
        try:
            for _ in range(100):
                if server.poll() is not None:
                    raise RuntimeError("Local server failed")
                try:
                    urllib.request.urlopen(base,timeout=1).close()
                    break
                except OSError:
                    time.sleep(.1)
            browser = p.chromium.launch(channel=args.channel)
            exercise(browser, base, args.shots)
        finally:
            server.terminate()
            server.wait(15)

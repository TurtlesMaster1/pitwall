"""Compare Three.js frame work at 1440x900 on a fixed 24-car grid.

Run a local Pitwall server and install Playwright with Chrome available.
    python benchmarks/frames.py http://127.0.0.1:8765
Measures the composer only. JS submission and GPU execution can overlap.
"""
import argparse
import json
import statistics

from playwright.sync_api import sync_playwright


# Keep the same effects enabled across builds. Read GPU queries asynchronously
# so measuring a frame never forces the CPU to wait for it to finish.
PROBE = """async ({cam, count}) => {
  const {renderer, composer} = v3.gfx;
  const gl = renderer.getContext();
  const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const next = () => new Promise(requestAnimationFrame);
  v3.gov.at = Infinity;
  v3.ao.enabled = true;
  v3.setCam(cam);
  for (let i = 0; i < 90; ++i) await next();

  const render = composer.render, info = renderer.info;
  const samples = [], pending = [], gpu = [];
  if (ext) gl.getParameter(ext.GPU_DISJOINT_EXT);   // clear any warm-up event
  function collect() {
    if (!ext) return;
    while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = pending.shift();
      gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(q);
    }
  }
  info.autoReset = false;
  composer.render = function(...args) {
    collect();
    if (ext) {
      const q = gl.createQuery();
      pending.push(q);
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    }
    info.reset();
    const start = performance.now();
    render.apply(this, args);
    samples.push([performance.now() - start, info.render.calls, info.render.triangles]);
    if (ext) gl.endQuery(ext.TIME_ELAPSED_EXT);
  };
  const deadline = performance.now() + 30000;
  while (samples.length < count && performance.now() < deadline) await next();
  composer.render = render;
  info.autoReset = true;
  for (let i = 0; pending.length && i < 30; ++i) { await next(); collect(); }
  for (const q of pending) gl.deleteQuery(q);
  if (samples.length < count || gl.getError() || !v3.ao.enabled || v3.cars.size !== 24) throw Error("Invalid frame run");
  const disjoint = ext && gl.getParameter(ext.GPU_DISJOINT_EXT);
  return {samples, gpu: disjoint || pending.length ? [] : gpu};
}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", help="Local server origin")
    args = parser.parse_args()
    with sync_playwright() as pw, pw.chromium.launch(channel="chrome") as browser:
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(args.url.rstrip("/") + "/?fixtures&phase=grid")
        page.wait_for_function("""window.v3?.on && v3.cars.size === 24 &&
          [...v3.cars.values()].every(m => m.lodMeshes?.every(a => a.length))""")
        result = {"chrome": browser.version}
        for cam in ("chase", "tv", "heli"):
            data = page.evaluate(PROBE, dict(cam=cam, count=180))
            if errors:
                raise RuntimeError(errors)
            js, draws, triangles = zip(*data["samples"])
            result[cam] = dict(frames=len(js), mean_submit_ms=statistics.mean(js),
                               mean_calls=statistics.mean(draws), mean_triangles=statistics.mean(triangles),
                               median_gpu_ms=statistics.median(data["gpu"]) if data["gpu"] else None)
        print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()

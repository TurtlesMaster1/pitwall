# Live race benchmark

## Baseline on d928543

Measured December 17, 2026 on an Apple M4 Max with macOS 26.2, Chrome 159.0.8154.108 using Metal, Python 3.13.5 and NumPy 2.2.5. [Individual samples and medians](live-d928543.json) cover 24 navigations and 18 compute windows. Values below are medians of six trials per case. Ranges show the smallest and largest observations.

### Loading the race

| View | First contentful paint | Document load | Live field (range) | All car detail levels | Chrome CPU during load |
| --- | ---: | ---: | ---: | ---: | ---: |
| 3D, first visit | 266 ms | 855 ms | 848 ms (773–949) | 997 ms | 1,269 ms |
| 3D, repeat | 52 ms | 39 ms | 377 ms (361–425) | 518 ms | 1,021 ms |
| Map, first visit | 262 ms | 572 ms | 283 ms (270–292) | — | 323 ms |
| Map, repeat | 32 ms | 21 ms | 543 ms (532–547) | — | 210 ms |

3D transferred 2,573 KiB of local subresources per visit versus 176 KiB for the map. The last Three.js module response finished at 497 ms on first visits and 56 ms on repeats. Even on repeats, another 321 ms elapsed between that response and the live field (median of paired differences). A browser trace of scene construction, shader compilation and the first draw would help separate those costs.

The local server answered its first snapshot request in 196 ms on this single start. Median document time to first byte was about 1 ms in all cases. Production network latency, mobile hardware and deployed caching policies can change these timings.

### Why the map looks slower on repeat visits

A separate check timed the first [store](../static/js/store.js) `snap` event and the first animation callback with 22 timing rows. In three repeat visits the pairs were 32 → 548 ms, 34 → 545 ms and 36 → 538 ms. First visits took just 7–10 ms from snapshot to rows. Map motion can start before the timing rows appear.

The [broadcast tick](../static/js/ui/broadcast.js) initializes its last paint time to zero, skips updates less than 120 ms apart and retries on a 500 ms timer. On those fast repeat visits even the first snapshot arrived inside the initial 120 ms. The first paint guard is worth testing independently of network changes.

### CPU during the race

| Viewer | Server | 11 bot hosts | Combined server and bots (range) | Chrome (range) |
| --- | ---: | ---: | ---: | ---: |
| None | 10.9% | 23.5% | 34.4% (23.4–63.0) | 0.2% (0.0–0.2) |
| 3D | 10.4% | 21.0% | 31.1% (29.0–32.3) | 73.2% (68.7–86.7) |
| Map | 10.2% | 21.5% | 32.8% (27.9–35.7) | 30.2% (27.1–33.7) |

Chrome used **2.42× as much CPU in 3D** as on the map. Both views had a median callback rate of 60 Hz. The slowest five-second window averaged 54.4 Hz in 3D. The median p95 interval was about 16.8 ms in both views.

Simulation speed stayed within 1% of real time in every window. Combined CPU is the median of each window's server and bot sum. Variation without a viewer exceeded the differences between cases, so these samples cannot isolate the server cost of one extra viewer. Test concurrent viewers separately before estimating hosting capacity.

## Reproduce the run

Run from the repository root with Python 3.13 and Google Chrome installed. The page needs network access for Google Fonts and the Three.js modules and Draco decoder on jsDelivr. For Playwright's Chromium, install it with `python -m playwright install chromium` and pass `--channel chromium`. Check the renderer in the output before comparing results across machines.

```sh
python3.13 -m venv /tmp/pitwall-bench
source /tmp/pitwall-bench/bin/activate
python -m pip install numpy==2.2.5 playwright==1.65.0 psutil==7.2.2
python benchmarks/live.py > /tmp/pitwall-live.json
```

Allow about four minutes. The script starts a loopback server with temporary data, strips inherited Pitwall settings and copies the public v3 starter into 11 teams. It runs shortened qualifying and the normal grid countdown on Classic, then waits ten seconds after lights out. Practice, support divisions and track pregeneration are off. The race runs continuously at 1× with adaptive physics.

Each of six rounds rotates the order of three cases to spread changes in race conditions across them.

- **No viewer** keeps Chrome open without a page.
- **3D** opens `/` at High stream quality with default Medium graphics and the automatic camera.
- **Map** opens `/` at Low stream quality, which skips loading the 3D scene.

Both views use a 1440 × 900 headless window at device scale 1 with sound off. Each gets a fresh browser context and then a second navigation in that context. The local server sets `Cache-Control: no-store`, so the second visit can reuse external assets but still downloads the local ones. Browser process startup, OS caches and CDN caches are outside the cold-visit definition.

## Reading the JSON

Standard output contains environment details, medians and individual samples. Progress goes to standard error. Use `--rounds 1 --seconds 2` for a smoke test. Keep the same settings for comparisons.

- All page times start at navigation. `track_ms` and `three_end_ms` mark completion of the track response and the last Three.js module response, excluding Draco. Zero means there were no Three.js requests. Neither is a request duration.
- `live_ms` is the first animation callback that sees a sized, active canvas and 22 timing rows. 3D also requires all 22 cars in the scene. `ready_ms` additionally requires all three NOVA detail levels on every 3D car. These are application readiness estimates, with no check for physical screen presentation.
- `local_KiB` sums Resource Timing transfer sizes for completed same-origin subresources, excluding the HTML document, external assets and WebSocket traffic. `requests` counts completed resource entries across origins.
- `chrome_cpu_ms` estimates CPU through the later of load and readiness, including driver observation latency. Chrome counters cover its processes, including GPU process CPU time. Processes that exit between reads can be missed. GPU hardware utilization is unmeasured.
- Compute samples start two seconds after the second navigation is ready or two seconds into the no-viewer case. Each spans five seconds. CPU percentages are relative to **one logical core**. Server and combined bot CPU use user plus system time. `sim_rate` compares simulation time with elapsed wall time using snapshots. `raf_hz` and `frame_p95_ms` measure callback cadence and the 95th percentile callback interval within a window.

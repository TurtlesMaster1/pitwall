# Garage development and validation

## What changed

The original sign-up flow put the starter and editor behind authentication. The local test CLI runs trusted files directly. Sharing that process with anonymous visitors would expose the host and consume race capacity. The new flow starts from the existing live broadcast, keeps the server-side practice and race routes, and adds a private client-side test session. The broadcast also handles missing battery temperatures and the router offers recovery if a view fails to load.

The V4 branch found during the audit was the merged rally work in #39. The Garage uses the live project's NOVA wind tunnel, shared API v3 and starter generator. No unpublished prototype or private driver was copied. The existing account menu retains My script, setup, practice, livery and server-side archives.

## Player loop

- **Watch** opens the live feed. More includes the individual divisions, shared practice, standings, markets, rules and API docs. Dismiss the invite to see full telemetry.
- **Garage** opens the current draft. Tune edits exact constants in the adjustable Python starter. Any other Python, including an added comment, stays in the editor until an explicit replacement. Use Load version to restore an automatic test snapshot, a template, or the current race script. Save .py exports the working copy. Ctrl or Cmd + S makes a snapshot. Ctrl + Space suggests API vocabulary. Ctrl or Cmd + Enter tests.
- **Test** starts a run. The first bend covers Classic 260–660 m. Try changing Corner speed from 28 to 41 m/s. Linked turns adds a reason to experiment with the conditional at curvature 0.012 per metre. Both run against an independent house ghost. Rookie sprint starts the player second in live traffic against three house drivers, with normal contact physics. Share links specify a course only.
- **Compete** opens the schedule. Deploy to race explicitly sends Python to the existing authenticated bot endpoint. New entries join through normal qualifying and division rules. A draft, PB or local time never enters standings.
- **My Team** opens the team page or local identity for a guest. Returning players see car #1's last result, new starts and points since the previous home visit on this browser, and a season record against the adjacent ranked car where history is available. The GP review compares a player's result against a neighbour in the same classification. Race URLs remain shareable.

## Execution and privacy

The first local test loads pinned Pyodide 0.27.7 and NumPy 2.0.2 from jsDelivr, about 16 MiB before HTTP compression. The page verifies SHA-384 integrity and reuses the blobs across tests. Each test starts a new blob worker inside a sandboxed frame with an opaque origin. CSP denies external connections. The worker receives public runtime assets, the chosen source and course. No account token, race memory, other player code or server data is passed in. Output is untrusted. Only bounded numeric traces, fixed labels and escaped logs reach the page. The parent can tear down a worker even if Python stops yielding. There is a 12 second execution timeout after startup. As with any local WebAssembly program, resource exhaustion can still affect the tab.

The committed Classic bundle is generated from public modules, selected server source sections, and tools_web/trial.py. It runs the actual adaptive Sim.step at 120 Hz, BotSpaces at 20 Hz, fresh memory and rolling starts at 55 m/s. Practice rules, dry conditions and short distances differ from a GP. No scheduling, director or persistence code runs. Replays interpolate 10 Hz recorded poses. Splits use physics ticks, shown to milliseconds. The speed advice compares recorded minima and slides. The user can write non-deterministic scripts. Package availability and floating point behaviour can differ from native Linux.

Guest drafts, identity, eight snapshots and best scripts use local storage on this device. Guest work is copied into an empty team's tab when joining. The guest copy stays on this browser. Signed-in working copies use per-team session storage and clear on explicit logout in the tab. Deploy or export before closing a tab. Traces for the previous runs live in memory only. Use the existing account editor for server version history. Neither the guest identity nor local paint changes the competition profile.

## Maintenance

After a physics, API or trial change run the following from the repository root. Review the public module allowlist and extraction boundaries if server.py changes. Never run uploaded scripts through trial.py on the server.

```sh
python tools_web/build_lab.py
python -m pytest -n 4
# Optional browser requirements in the development environment
python -m pip install playwright
python -m playwright install chromium
python tools_web/check_lab.py --shots /tmp/pitwall-screens
```

The optional runner creates an isolated temporary server and data directory. Use --channel chrome for a locally installed Chrome. It covers desktop and 390 px layouts, guest practice, the first victory, traffic, local signup, deployment, session reload, logout, diagnostics, custom Python, opaque origin, cancellation and recovery. Broadcast screenshots use the project's sample feed. Two mocked F3 results exercise the returning-player and race views. Password signup is enabled only for this disposable server. Live Google credentials, production accounts and production deployment are outside these checks.

The v1 pit recording predates d74ef2d's inner waiting lane. The historical test sets only the track's extra approach length to zero to recover the original trajectory checksum. A second test asserts the stock six-metre approach checksum and the same finish, laps and car data. The practice test now checks the actual final sample distance because practice can follow a revealed circuit shorter than Classic.

CodeMirror 5.65.18 is bundled locally under its MIT license. To reproduce, use the npm codemirror package with esbuild 0.25.10, bundle an ESM entry importing lib/codemirror.js, mode/python/python.js and addon/hint/show-hint.js, and default-export CodeMirror. Concatenate lib/codemirror.css and addon/hint/show-hint.css. Minify both with esbuild and keep the license beside them.

## Remaining work

- Private challenges are Classic-only. Add comparable current-GP sectors, recorded race replay seeking and multi-run telemetry persistence before claiming exact race reproduction.
- Rookie sprint is local. Ranked competition still uses scheduled F1–F3. Dedicated rookie events, player-selected rivals, historical records across promotions and cross-device summaries remain open.
- The Garage uses local snapshots and vocabulary completion. Server archives remain in My script. Cloud draft sync, semantic Python diagnostics, full race-livery editing inside the Garage and advanced energy plots remain open.
- Validate cold CDN loading and memory on real low-end phones, Safari, Firefox and constrained networks, exercise Google signup on staging, and review worker isolation before rollout. Deploy static assets and the matching simulation revision together.

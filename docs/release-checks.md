# Pitwall release checks

Use a local checkout with Python 3.13 and NumPy 2.2.5 to match the Dockerfile. Install the test dependencies from `requirements-dev.txt` and use Node 22 for the client tests. Run the full suite with `python -m pytest -n 4` or use the focused checks below.

## Race continuity

The division tests use temporary data. They check that F2 and F3 keep the qualifying grid, preserve the last checkpoint while teams reconnect, and finish an empty race after the 60-second grace period. The reset test checks that F1, F2 and F3 retain race history, clear the points tables and score the next race.

```sh
python -m pytest tests/unit/test_support_restart.py tests/unit/test_reset_standings.py \
  tests/api/test_divisions.py tests/sim/test_division_quali.py
```

## Upload errors

Check that oversized artwork returns HTTP 413 with a readable error and that the client modules load on Windows and macOS.

```sh
python -m pytest tests/api/test_http.py tests/api/test_lean_feed.py tests/api/test_livery_design.py
```

## Browser simulator

When a simulation source changes, rebuild the Classic archive and check the trajectory baselines. Review the archive diff alongside the source changes. The bundle comparison catches changes to extracted server code even when the site preview builds successfully.

```sh
python tools_web/build_lab.py
python -m pytest tests/unit/test_lab.py tests/golden/test_golden_v1.py
git diff --stat -- static/assets/classic.zip
```

See the [Garage guide](../GARAGE.md) for browser dependencies and the local signup, deployment and recovery tests. Verify Google signup separately in staging.

## Mobile broadcast

Use the [Broadcast evaluation guide](broadcast-evaluation.md) to compare the same race on two builds and measure real-time frame pacing before testing the live HUD.

Open `/?fixtures` and dismiss the guest invitation. Open the Car tab before selecting a driver, then select a standings row and check the driver card. Rotate the display and verify that the timing panel, camera controls and navigation remain reachable. Repeat with `/?fixtures&phase=quali` to check qualifying order.

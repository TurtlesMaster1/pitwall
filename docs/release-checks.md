# Pitwall release checks

Review race continuity first. A restored division can finish before its cars return, and a standings reset can leave F3 on the previous points table. Both cases reproduced in local fixtures on [820dbc0](https://github.com/siddharthahiremath/pitwall/commit/820dbc0045f61a7a9ca85f95921a67fdb22dff73) on 18 December 2026.

Run these commands from a local checkout with the corresponding changes applied. The division tests use temporary data. The reset test exercises the command through its Python function and needs no live data.

## Race continuity

| Change | What to verify |
| --- | --- |
| [#65 · Support race recovery](https://github.com/siddharthahiremath/pitwall/pull/65) | Keep the qualifying-to-grid logic from #97 in `SupportDirector.load_job` and clear the rejoin deadline when loading a new job. After restoring a race, the first tick with no cars must preserve the checkpoint. Check again with one team missing, with both back, and after the 60-second timeout. |
| [#54 · Standings reset](https://github.com/siddharthahiremath/pitwall/pull/54) | Check the root, `support`, and `f3` stores. Each should keep historical results, clear season and all-time points, then score only the next race. |

With the tests from both changes in place, run the following before a restart or standings maintenance.

```sh
python -m pytest tests/unit/test_support_restart.py tests/unit/test_reset_standings.py \
  tests/api/test_divisions.py tests/sim/test_division_quali.py
```

## Upload errors

For [#98](https://github.com/siddharthahiremath/pitwall/pull/98), verify that oversized artwork returns HTTP 413 with a readable error and that the client modules load on Windows and macOS. Use Node 22 for the JavaScript tests. Node 18 failed to import the ES modules in this checkout. A Vercel preview permission failure gives no result for these tests.

```sh
python -m pytest tests/api/test_http.py tests/api/test_lean_feed.py tests/api/test_livery_design.py
```

## Browser simulator

For [#96](https://github.com/siddharthahiremath/pitwall/pull/96), rebuild the Classic archive after syncing the server sources. The division qualifying change in #97 added a phase to the bundled server snapshot. The archive comparison caught this difference even though the preview checks passed.

Use the Dockerfile's Python 3.13 and NumPy 2.2.5 versions for the trajectory comparison. Review the regenerated archive alongside the source changes.

```sh
python tools_web/build_lab.py
python -m pytest tests/unit/test_lab.py tests/golden/test_golden_v1.py
git diff --stat -- static/assets/classic.zip
```

Before rollout, check cold loading on a physical phone, exercise Safari and Firefox, verify Google signup in staging, and review the browser worker's isolation. For [#90](https://github.com/siddharthahiremath/pitwall/pull/90), retest the mobile car panel with and without a selection after resolving the conflict in `broadcast.js`.

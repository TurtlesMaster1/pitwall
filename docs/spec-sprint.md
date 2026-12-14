# Pitwall Spec Sprint

Tonight's proposed experiment is one unranked race on an isolated server with fresh entries. Keep the regular championship running. Test whether players can point to a decision they wrote that changed their result.

Players report feeling forced to adopt Bitter. Changing tyre wear alone leaves the same incentive if Bitter still drives the fastest lap. For this event everyone gets the same low-level driver. Players write the race plan, including the racing line and braking points. This deliberately gives up custom steering for one evening. Keep the open class for players who love that work.

## What players build

Start from a working Python file. Every half second, choose a lateral offset in metres, a target speed in m/s, ERS and DRS. The common driver follows those targets at the usual control rate. Existing pit, service and release commands stay available. Use neutral v2 setups for both cars. Publish the track and allow a practice window before the start.

Offer three independent example edits, with no model downloads or training.

- Brake early for a hairpin, take a wider entry and deploy on exit. Compare speed at the end of the next straight.
- Move off the preferred line when a slower car blocks it. Return when clear. Compare time spent in traffic against the extra distance.
- Give the two cars different risk margins. Compare clean laps and damage over the whole run.

A model can still propose targets. Locking each decision for half a second makes rapidly alternating extreme targets a poor substitute for direct steering and pedals. Shared solutions may emerge again. This trial measures how quickly players find distinct useful approaches.

## Build order for tonight

1. **Prove the driving is fun first (45 min budget).** Run the existing driver in botapi/autodrive.py on the selected dry track with centreline defaults, then try a faster corner profile and an offset line. Check starts, traffic and recovery. If it repeatedly crashes or the edits make no observable difference, use tonight for a private playtest only.
2. **Enforce the rules (90 min budget).** Use an explicit event flag, off by default, on a separate instance with its own storage and no production credentials or notifications. Require v2. In runner_core.py return raw plans before autodrive.apply removes the targets. In server.py at control ingestion, allow only event fields. Validate finite numbers, clamp line to the usable road width with car clearance and speed to 0–120 m/s. Hold plans per car on simulation time across redeploys. Recompute steering and pedals from trusted current state each control tick via autodrive.apply. Default to centreline and safe_speed. Preserve pit autopilot and normal timeout handling. Force neutral setup at setup selection. Never trust controls computed inside a player's process.
3. **Make it playable (45 min budget).** Ship a starter file with the three editable examples, a short rules post and clear warnings for ignored controls. Use existing qualifying for practice and existing timing for results. Reuse normal race distance if shortening it would require schedule changes. Skip new UI, account migration and season resets.
4. **Release check (45 min budget).** Test direct pedal and steering overrides, malformed targets, two independent cars, redeploy mid-interval, pit entry and exit, and normal v1/v2 behavior with the flag off. Run a group rehearsal with fresh scripts. Verify no writes to championship data. If isolation or enforcement fails, postpone the public event. Stop the event instance afterwards.

These estimates exclude provisioning and player onboarding. If time is short, ship the starter and run the first step with volunteers. Do not change ranked rules mid-race.

## Decide tomorrow

Ask each entrant privately what they changed, where it helped, and whether they would enter again. Count distinct approaches from voluntary descriptions, not private source inspection. With six or more entrants, try a second circuit if at least half can name a useful change of their own and at least two different approaches finish in the top three teams. With fewer entrants, collect qualitative feedback before expanding. If everyone converges on one script again, hold off on API v3 and investigate which decision dominates.

"""Persistent team divisions. Only the main director writes this file, once per grid."""
import os

from race.store import Store, _write


def advance(teams, results, capacity, promote=(2, 3)):
    """Apply all three results simultaneously. Team order uses its best placed car.
    Only the podiums of the `promote` tiers move up; the other results only order relegations."""
    updated = teams.copy()
    finish = {}
    for tier, result in results.items():
        rows = result.get("rows", [])
        finish[tier] = list(dict.fromkeys(row["owner"] for row in rows))
        if tier > 1 and tier in promote:
            for row in rows:
                owner = row["owner"]
                if row["classified"] and row["pos"] <= 3 and teams.get(owner) == tier:
                    updated[owner] = tier - 1
    for tier in (1, 2):
        excess = sum(level == tier for level in updated.values()) - capacity
        for owner in reversed(finish.get(tier, [])):
            if excess <= 0:
                break
            if teams.get(owner) == updated.get(owner) == tier:
                updated[owner] += 1
                excess -= 1
    return updated


def allocate(directory, rid, ranked, capacity, previous):
    """Seed once. Late results stay pending until available, never processed twice."""
    if previous.get("race_id") == rid:
        return previous
    teams = previous.get("teams", {})
    pending = []
    stores = [Store(os.path.join(directory, sub)) for sub in ("", "support", "f3")]
    for job in previous.get("pending", []):
        results = {tier: stores[tier-1].load_race(job["id"], "results") for tier in job["tiers"]}
        done = list(job.get("done", []))
        # A division moves once its own result and the one above it are in: a long F3 race doesn't hold up F2
        for tier in job["tiers"]:
            if tier not in done and results[tier] and results.get(tier - 1, True):
                teams = advance(teams, {t: results[t] for t in (tier - 1, tier) if t in results}, capacity, (tier,))
                done.append(tier)
        if len(done) < len(job["tiers"]):
            pending.append(dict(job, done=done))
    before = previous.get("teams", {})
    if not teams:
        teams = {name: min(3, 1 + i // capacity) for i, name in enumerate(ranked)}
    else:
        teams = {name: teams.get(name, 3) for name in ranked}
    changes = {name: tier for name, tier in teams.items() if name in before and before[name] != tier}
    if teams:
        pending.append({"id": rid, "tiers": sorted(set(teams.values()))})
    state = dict(race_id=rid, teams=teams, pending=pending[-12:], changes=changes)
    _write(os.path.join(directory, "divisions.json"), state)
    return state

"""Extract comparable, full-field clips from the game's replay archive.

The default refreshes the checked-in pit sequence. For the dry benchmark
use python3 tools_web/bake_pit_replay.py --dry --output /tmp/dry.json.
"""
import argparse
import gzip
import json
from pathlib import Path
import re
from urllib.request import urlopen

STATIC = Path(__file__).resolve().parents[1] / "static"
RACE = "2026-12-25-1030"
CHUNK = 18
DRY_RACE = "2026-12-25-1630"
DRY_CHUNK = 17


def extract(track, events, chunk, *, dry=False):
    if chunk.startswith(b"\x1f\x8b"):
        chunk = gzip.decompress(chunk)
    header, *frames = map(json.loads, chunk.splitlines())
    if dry:
        frames = [f for f in frames if f["t"] <= frames[0]["t"] + 26]
        assert frames[-1]["t"] - frames[0]["t"] >= 25.5
        assert all(f["ph"] == "race" and f["wx"] == [0, 0] and len(f["c"]) == 22 for f in frames)
        incident = {"pit", "contact", "overtake", "start", "flag", "off", "penalty"}
        relevant = [e for e in events if e["kind"] in incident and frames[0]["t"] <= e["t"] <= frames[-1]["t"]]
        return dict(race=DRY_RACE, chunk=DRY_CHUNK, track=track, events=relevant, **header,
                    frames=[dict(t=f["t"], wx=f["wx"], c=f["c"]) for f in frames])
    frames = [f for f in frames if 13290 <= f["t"] <= 13316]
    stops = [e for e in events if e["kind"] == "pit" and "pit stop:" in e["text"]
             and frames[0]["t"] <= e["t"] <= frames[-1]["t"]]
    assert all(f["ph"] == "race" and f["wx"] and len(f["c"]) == 22 for f in frames)
    assert 6452 in {e["id"] for e in stops}
    return dict(race=RACE, chunk=CHUNK, track=track, stops=stops, **header,
                frames=[dict(t=f["t"], wx=f["wx"], c=f["c"]) for f in frames])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry", action="store_true")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.dry and not args.output:
        parser.error("use --output for the local dry replay")
    race, number = (DRY_RACE, DRY_CHUNK) if args.dry else (RACE, CHUNK)
    output = args.output or STATIC / "fixtures/pit-replay.json"
    api = re.search(r'window.PITWALL_API\s*=\s*"([^"]+)"', (STATIC / "config.js").read_text())[1]

    def read(key):
        with urlopen(f"{api}/api/replay/{race}/{key}", timeout=30) as response:
            return response.read()

    data = extract(json.loads(read("track")), json.loads(read("events"))["events"], read(number), dry=args.dry)
    output.write_text(json.dumps(data, separators=(",", ":")) + "\n")

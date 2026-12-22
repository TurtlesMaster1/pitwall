"""Extract the wet pit sequence from the game archive served to pitwalls.vercel.app."""
import gzip
import json
from pathlib import Path
import re
from urllib.request import urlopen

STATIC = Path(__file__).resolve().parents[1] / "static"
RACE = "2026-12-25-1030"
CHUNK = 18


def extract(track, events, chunk):
    header, *frames = map(json.loads, gzip.decompress(chunk).splitlines())
    frames = [f for f in frames if 13290 <= f["t"] <= 13316]
    stops = [e for e in events if e["kind"] == "pit" and "pit stop:" in e["text"]
             and frames[0]["t"] <= e["t"] <= frames[-1]["t"]]
    assert all(f["ph"] == "race" and f["wx"] and len(f["c"]) == 22 for f in frames)
    assert 6452 in {e["id"] for e in stops}
    return dict(race=RACE, chunk=CHUNK, track=track, stops=stops, **header,
                frames=[dict(t=f["t"], wx=f["wx"], c=f["c"]) for f in frames])


if __name__ == "__main__":
    api = re.search(r'window.PITWALL_API\s*=\s*"([^"]+)"', (STATIC / "config.js").read_text())[1]

    def read(key):
        with urlopen(f"{api}/api/replay/{RACE}/{key}", timeout=30) as response:
            return response.read()

    data = extract(json.loads(read("track")), json.loads(read("events"))["events"], read(CHUNK))
    (STATIC / "fixtures/pit-replay.json").write_text(json.dumps(data, separators=(",", ":")) + "\n")

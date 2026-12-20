"""Run python3 -m race.reset_standings DATA_DIR between races on the updated server."""
import argparse
from pathlib import Path

from race.store import Store


def reset(root):
    if not (root / "races").is_dir():
        raise ValueError("Expected the main server data directory containing races/")
    for path in (root, root / "support", root / "f3"):
        if (path / "races").is_dir():
            store = Store(path)
            store.reset_standings()
            print(path, "remaining scored races:", store.alltime()["races"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data_dir", type=Path)
    reset(parser.parse_args().data_dir)

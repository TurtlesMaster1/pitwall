"""Pitwall API v3. Try changing your line or deciding when to spend ERS.
Omit line and supply steer, throttle and brake to take full control.
Keep your script and model private. Share ideas, not files.
"""
API = 3


def drive(state):
    # Metres from centre, positive left. The driver handles speed and steering.
    line = 0.0
    for car in state["cars"]:
        if car["in_pit"] or not -7 < car["track_gap"] < 32:
            continue
        # Stay on our side of the other car until we are clear.
        offset = car["lateral_offset"]
        if abs(offset) < 5:
            line = -3.5 if offset >= state["me"]["lateral_offset"] else 3.5
            break
    return {"line": line}  # Try adding "ers": 0 to save energy.

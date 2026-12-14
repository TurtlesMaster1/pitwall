"""Pitwall API v3. Try changing your line or deciding when to spend ERS.
Omit line and supply steer, throttle and brake to take full control.
Keep your script and model private. Share ideas, not files.
"""
API = 3


def drive(state):
    # Metres from centre, positive left. The driver handles speed and steering.
    line = 0.0
    for car in state["cars"]:
        if not car["in_pit"] and 0 < car["rel_x"] < 32 and abs(car["lateral_offset"]) < 2:
            line = -3.5 if car["lateral_offset"] >= 0 else 3.5
            break
    return {"line": line}  # Try adding "ers": 0 to save energy.

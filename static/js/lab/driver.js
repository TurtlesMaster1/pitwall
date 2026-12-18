// Tune only owns an exact round-trip of this template. Even comments are user edits.
export const controls = [
  ["CORNER", "Corner speed", "m/s", 20, 56, 28, "Target through a bend. Too fast and the tyres can slide."],
  ["BRAKE", "Braking distance", "m", 50, 180, 120, "Start slowing this far before a bend."],
  ["LINE", "Racing line", "m", -4, 4, 0, "Negative moves right, positive moves left."],
  ["POWER", "ERS boost", "%", 0, 100, 40, "Use battery power under acceleration."],
];
export const defaults = controls.map(c => c[5]);

export function driver([corner, brake, line, power] = defaults) {
  return `API = 3

CORNER = ${corner}
BRAKE = ${brake}
LINE = ${line}
POWER = ${power}


def drive(state):
    bend = any(abs(p["curvature"]) > 0.007
               for p in state["ahead"] if p["d"] <= BRAKE)
    speed = CORNER if bend else 70
    return {"target_speed": speed, "line": LINE,
            "ers": POWER / 100}
`;
}

export function settings(code) {
  const values = controls.map(([key]) => Number(code.match(new RegExp("^" + key + " = (-?\\d+)$", "m"))?.[1]));
  return values.every((v,i) => v >= controls[i][3] && v <= controls[i][4]) && code === driver(values) ? values : null;
}

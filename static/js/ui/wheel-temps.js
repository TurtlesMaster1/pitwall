// Same operating window as thermal_grip in race/dynamics.py. The simulation
// sends temperatures in front-left, front-right, rear-left, rear-right order.
const optimum = { soft: 86, medium: 94, hard: 101, inter: 75, wet: 65 };
const wheels = ["Front left", "Front right", "Rear left", "Rear right"];

// Wheel centers in the 240 × 44 viewBox of car_nova_top.png, rendered once
// from car_nova_l1.glb so the detailed diagram also works without WebGL.
const wheelCenters = [[154.02, 5.82], [154.02, 38.18], [81.21, 6.23], [81.21, 37.77]];

// Degrees from the compound's optimum. Interpolate between stops so even
// small changes within the same temperature band are visible.
const ramp = [
  [-28, [100, 157, 255]], [-10, [83, 219, 255]], [0, [100, 236, 173]],
  [8, [192, 235, 105]], [14, [255, 193, 81]], [26, [255, 102, 94]],
];
const coldEnd = ramp[0][0], hotEnd = ramp.at(-1)[0];
const heatScale = ramp.map(([delta, rgb]) =>
  `rgb(${rgb.join(", ")}) ${100 * (delta - coldEnd) / (hotEnd - coldEnd)}%`
).join(", ");

export function wheelColor(delta) {
  const t = Math.max(coldEnd, Math.min(delta, hotEnd));
  const i = ramp.findIndex(([stop], index) => index > 0 && stop >= t);
  const [low, from] = ramp[i - 1], [high, to] = ramp[i];
  const u = (t - low) / (high - low);
  return `rgb(${from.map((v, j) => Math.round(v + (to[j] - v) * u)).join(", ")})`;
}

export function wheelTemperatures(car, host) {
  if (!Array.isArray(car.temps) || car.temps.length !== 4 || !car.temps.every(Number.isFinite)) return "";
  const target = optimum[car.tyre];
  const temps = car.temps.map(Math.round);
  const states = temps.map(t => !target ? "" : t < target - 8 ? "Cold" : t > target + 8 ? "Hot" : "Optimal");
  // The card markup is replaced every tick. Animate on its persistent parent
  // so the diagram and readouts stay in sync across desktop and mobile.
  const key = car.id + "/" + car.tyre;
  host.classList.toggle("blend-tyres", host.dataset.tyres === key);
  host.dataset.tyres = key;
  temps.forEach((temp, i) => host.style.setProperty(`--tyre-${i}`, target ? wheelColor(temp - target) : "white"));
  const description = temps.map((t,i) => `${wheels[i]} ${t} °C ${states[i]}`).join(", ");
  const readings = temps.map((t,i) => `
    <div class="cc__reading" data-heat="${states[i]}" style="--heat:var(--tyre-${i})">
      <span>${wheels[i]}</span><b>${t}°</b><small>${states[i]}</small>
    </div>`).join("");
  // The NOVA projection points to the right. Rotate the car and its wheels
  // together so the driver's left appears on the left of the display.
  const tyres = wheelCenters.map(([x, y], i) =>
    `<rect data-heat="${states[i]}" style="--heat:var(--tyre-${i})" x="${x - 7}" y="${y - 4}" width="14" height="8" rx="2"/>`).join("");
  return `<div class="cc__wheels" role="img" aria-label="Tyre temperatures. ${description}">
    <div class="cc__wheel-heading"><span class="label">Tyre temperatures</span>
      ${target ? `<span class="cc__heat-scale" aria-hidden="true" title="Cold → Optimal → Hot" style="background:linear-gradient(to right, ${heatScale})"></span>` : ""}
      <span>${target ? `Target ${target - 8}–${target + 8} °C` : "°C"}</span></div>
    <div class="cc__wheel-map" aria-hidden="true">
      <div class="cc__car-model"></div>
      <svg viewBox="0 0 240 44">${tyres}</svg>
    </div>${readings}
  </div>`;
}

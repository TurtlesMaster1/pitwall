// Visual suspension only. Travel is in metres. Blend surface changes in
// time, so crossing the boundary for one sample cannot kick the chassis.
export function applyRide(m, car, dt) {
  const speed = Math.max(0, car.v || 0);
  const roughness = car.surf === "grass" ? 1 : car.surf === "kerb" ? 0.74 : 0;
  const before = m.rideRoughness || 0;
  m.rideRoughness = before + (roughness - before) * -Math.expm1(-dt / 0.105);

  // Keep the short wavelength below 7 Hz even at racing speed. The tyres
  // absorb the faster movement. Never wrap the distance mid-oscillation.
  const travel = m.rideTravel = (m.rideTravel || 0) + dt * Math.min(speed, 100);
  const amplitude = Math.min(1, speed / 72) * (0.00045 + 0.00255 * m.rideRoughness);
  const lift = amplitude * (Math.sin(travel * 0.21) + 0.32 * Math.sin(travel * 0.43));
  m.body.position.y = m.heave + lift;
  m.body.rotation.z += amplitude * 0.29 * Math.sin(travel * 0.21 + 1.2);
  m.body.rotation.x += amplitude * 0.42 * Math.sin(travel * 0.31);
}

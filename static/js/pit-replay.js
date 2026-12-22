// A short, local excerpt from the game's public replay archive. Preserve
// original simulation timestamps, including irregular frame spacing. The
// store resets interpolation on a clock rewind at the end of each loop.
import { ingest, setTrack } from "./store.js";

export function decodeReplay(data) {
  // Cut on recorded arrivals. Stay onboard until the box enters the shot.
  const first = data.stops.find(e => e.car === 1);
  const second = data.stops.find(e => e.car === 15);
  let event = 0;
  return data.frames.map(({ t, wx, c }) => {
    const events = [];
    while (data.stops[event]?.t <= t) events.push(data.stops[event++]);
    const cars = c.map(row => {
      const car = { ...data.cars[row[0]] };
      data.fields.forEach((key,i) => { car[key] = row[i]; });
      return car;
    });
    const stop = t < first.t + 3.5 ? first : second;
    const elapsed = t - stop.t;
    const shot = elapsed < -1.5 ? "tcam" : elapsed > 4.7 ? "rear" : stop === first ? "pitcam" : "pitwide";
    return { t, cars, events, pitReplay: {id:stop.car, shot}, track_id: data.track.id,
      track_name:data.track.name, race: { phase:"race", race_id:data.race, type:data.track.type }, cars_per_player:2,
      weather:{rain:wx[0], wetness:wx[1]}, _full:Math.floor(t*2) };
  });
}

export async function playPitReplay() {
  const response = await fetch("/fixtures/pit-replay.json");
  if (!response.ok) throw new Error("Pitwall replay unavailable");
  const data = await response.json();
  const frames = decodeReplay(data);
  setTrack(data.track);
  let index = 0, start = performance.now();
  function tick() {
    if (index === frames.length) {
      start = performance.now();
      index = 0;
    }
    const time = frames[0].t + (performance.now()-start)/1000;
    while (index < frames.length && frames[index].t <= time) ingest(frames[index++]);
    const wait = index < frames.length ? 1000*(frames[index].t-time) : 100;
    setTimeout(tick, Math.max(1, wait));
  }
  tick();
}

// The same snapshots as a broadcast, recorded offline by tools_web/bake_demo.py.
// Start the clock only once the viewer has a camera, and pause in background tabs.
import { ingest, select, setTrack } from "./store.js";
import { cap, kmh } from "./fmt.js";
import { passDistance } from "./ui/starter.js";

export async function loadDemo() {
  const [track, data] = await Promise.all(["track", "first-drive"].map(async name => {
    const response = await fetch("/fixtures/" + name + ".json");
    if (!response.ok) throw Error("Recording unavailable");
    return response.json();
  }));
  setTrack(track);
  return data;
}

export function startDemo(demo, { fields, hz, distance, runs }) {
  let timer, sequence = 0;
  demo.distance = distance;
  demo.play = (setup = demo.setup, pass = demo.pass) => {
    clearInterval(timer);
    const clip = runs[setup + "-" + pass];
    if (demo.finished && (setup !== demo.setup || pass !== demo.pass)) demo.previous = demo.time;
    Object.assign(demo, { setup, pass, finished: false, peak: 0, time: clip.times[0], rival: clip.times[1] });
    let frame = 0;
    function show() {
      const cars = clip.frames[frame].map((values, i) => {
        const car = { ...clip.drivers[i] };
        fields.forEach((key, j) => { car[key] = values[j]; });
        return car;
      });
      const ahead = cars[0].s > cars[1].s;
      cars[0].pos = ahead ? 1 : 2;
      cars[1].pos = ahead ? 2 : 1;
      demo.peak = Math.max(demo.peak, kmh(cars[0].v));
      demo.finished = frame === clip.frames.length - 1;
      if (demo.finished) clearInterval(timer);
      if (frame % hz === 0 || demo.finished) sequence++;
      ingest({ cars, t: frame / hz, track_id: "classic", phase: "demo", paused: demo.finished, _full: sequence });
      if (frame === 0) select(cars[0].id, "user");
      frame++;
    }
    show();
    timer = setInterval(() => { if (!document.hidden) show(); }, 1000 / hz);
  };
  demo.play();
  return () => clearInterval(timer);
}

export function demoGuide(demo, busy, signedIn) {
  const { setup, pass, finished, distance, time, rival, previous } = demo;
  const button = (act, text, primary = false) =>
    `<button class="btn btn--sm${primary ? " btn--primary" : ""}" data-act="${act}"${busy ? " disabled" : ""}>${text}</button>`;
  const gap = passDistance[pass];
  const first = setup === "balanced" && pass === "normal";
  let title = first ? "Can your Python bot catch the rival?" : `Watch the blue car try to pass at ${gap} m`;
  let hint = first ? `The blue car starts 44 m behind. Watch it try to pass before the ${distance} m mark.`
    : setup === "speed" && pass === "normal" ? "Less drag helps on the straight. Watch what happens when the cars reach the bend."
    : `Your bot stays behind the rival until the gap closes to ${gap} m. Can it beat your last time?`;
  let actions = "";
  if (finished) {
    const delta = time - (previous ?? rival);
    const reference = previous ? "your last run" : "the rival";
    title = delta === 0 ? `Same time as ${reference}`
      : `${Math.abs(delta).toFixed(3)} s ${delta < 0 ? "faster" : "slower"} than ${reference}`;
    hint = first ? "Try Speed. Less downforce cuts drag on the straight. Can you beat this time?"
      : pass === "normal" ? `You pulled out at ${gap} m. Try Early for more room or Late to stay behind the rival longer.`
      : `Your bot pulls out at ${gap} m. Try another setting or take this Python driver into live practice.`;
    actions = first ? button("speed", "Try Speed", true)
      : pass === "normal" ? button("passing", "Time your pass", true) : button("tune", "Tune bot");
    actions += button("join", busy ? "Joining…" : signedIn ? "Open practice" : "Join live practice", pass !== "normal");
  }
  return `<section class="bc__panel bc__next glass bc__guide" aria-label="Recorded demo">
    <div class="row"><span class="chip">${cap(setup)}</span><span class="label">Recorded · ${distance} m</span>
      ${finished ? button("replay", "Replay") : ""}</div>
    <b aria-live="polite">${title}</b><span>${hint}</span>
    <span class="muted" data-speeds></span>
    ${actions ? `<div class="row">${actions}</div>` : ""}
  </section>`;
}

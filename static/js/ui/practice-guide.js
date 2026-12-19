// A short lesson in the broadcast's existing status slot. Use the practice feed for
// observations so a pending script reload can't credit the old car to a new setup.
import { cap, kmh, lap } from "../fmt.js";
import { wings, passDistance } from "./starter.js";

export function practiceGuide() {
  let run, peaks = {};
  function observe(car, trackId, guest) {
    const id = trackId + "/" + car.id;
    if (id !== run) { run = id; peaks = {}; }
    const setup = guest.setup;
    if (car.setup?.downforce !== wings[setup]) return "Waiting for " + cap(setup) + "…";
    if (car.inPit || car.st?.startsWith("pit")) return `Pit lane · ${kmh(car.v)} km/h · Top speed starts on track`;
    peaks[setup] = Math.max(peaks[setup] || 0, kmh(car.v));
    return "Top speed · " + Object.entries(peaks).map(([k, v]) => cap(k) + " " + v).join(" / ") + " km/h";
  }

  function panel(guest, car, following, busy, reviewing) {
    const { setup, pass } = guest;
    const step = reviewing || (!guest.triedSetup && setup === "balanced") ? 1
      : !guest.triedPass && pass === "normal" ? 2 : 3;
    const button = (act, text, primary = false) =>
      `<button class="btn btn--sm${primary ? " btn--primary" : ""}" data-act="${act}"${busy ? " disabled" : ""}>${text}</button>`;
    const save = button("login", "Save &amp; compete", true);
    if (guest.hideGuide) return `<div class="bc__pill glass">${button("guide", "Guide")}${button("tune", "Tune bot")}${save}</div>`;

    let title, hint, actions;
    if (!following) {
      title = "Your bot is still driving";
      hint = "Return to your car to see how your changes work on track.";
      actions = button("follow", "Follow my bot", true);
    } else if (reviewing) {
      title = car.setup?.downforce === wings.speed ? "Speed is on" : "Switching to Speed…";
      hint = `Downforce drops from ${wings.balanced} to ${wings.speed}. Watch your speed on the next straight, then see how the car handles the bend.`;
      actions = button("next", guest.triedPass || pass !== "normal" ? "Compare laps" : "Next · Overtaking", true);
    } else if (step === 1) {
      title = "Can you beat your top speed?";
      hint = "Your Python bot starts on Balanced. Try Speed to go faster on straights at the cost of some grip in turns.";
      actions = button("speed", busy ? "Applying…" : "Try Speed", true) + button("tune", "Tune bot");
    } else if (step === 2) {
      title = "When should you pull out to pass?";
      hint = `Your bot moves out ${passDistance.normal} m behind a rival. Try Early for more room or Late to stay behind the other car longer.`;
      actions = button("passing", "Choose when to pass", true);
    } else {
      title = car.best ? "Beat " + lap(car.best) : "Set your first lap time";
      hint = `Your bot looks for a pass at ${passDistance[pass]} m. Try ${setup === "grip" ? "Speed on the straights" : "Grip in the corners"} and compare laps, or save this driver for qualifying.`;
      actions = button("tune", "Tune bot") + save;
    }
    return `<section class="bc__panel bc__next glass bc__guide" aria-label="Practice guide">
      <div class="row"><span class="chip chip--live">${cap(setup)}</span><span class="label">Guide ${step} / 3</span>
        <button class="btn btn--sm btn--ghost" data-act="guide">Hide guide</button></div>
      <b aria-live="polite">${title}</b><span>${hint}</span>
      <span class="muted" data-speeds></span>
      <div class="row">${actions}</div>
    </section>`;
  }
  return { panel, observe };
}

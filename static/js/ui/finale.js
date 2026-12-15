import { S, victoryCar } from "../store.js";
import { carLabel, esc, youtubeEmbed } from "../fmt.js";
import { teamStyle } from "./components.js";
import { getProfile, youtubeFrame } from "./pages/profile.js";
import { soundState, prefs, onSound, graph } from "../sound/index.js";

// The live score plays automatically. A team-hosted track only connects on request.
export function finale(root) {
  const panel = root.querySelector(".bc__finish");
  let current, audio, frame;
  function mix() {
    const audible = soundState().playing && prefs.master > 0 && prefs.music > 0 && !document.hidden;
    if (frame) {
      const a = graph();
      if (!audible) stopFrame();
      else if (a) a.score.out.gain.setTargetAtTime(0, a.ctx.currentTime, 0.2);
      return;
    }
    if (!audio) return;
    audio.volume = audible ? prefs.master * prefs.music : 0;
    if (!audible) audio.pause();
    const a = graph();
    if (a) a.score.out.gain.setTargetAtTime(audio.paused || audio.readyState < 3 ? 1 : 0, a.ctx.currentTime, 0.2);
  }
  // A YouTube player can't be volume-mixed, so the score ducks while it is open and it closes when music is off.
  function stopFrame() {
    if (!frame) return;
    frame.remove();
    frame = null;
    const a = graph(), button = panel.querySelector("button");
    if (a) a.score.out.gain.setTargetAtTime(1, a.ctx.currentTime, 0.2);
    if (button) button.textContent = "Play anthem";
  }
  function clear() {
    current = null;
    stopFrame();
    if (audio) {
      audio.pause();
      mix();
      audio.onplaying = audio.onpause = audio.onwaiting = audio.onerror = null;
      audio.removeAttribute("src");
      audio.load();
      audio = null;
    }
    panel.replaceChildren();
    root.classList.remove("is-finish");
  }
  async function anthem(key, name, button) {
    const { anthem } = await getProfile(name);
    if (!anthem || current !== key || !anthem.startsWith("https://")) return;
    button.hidden = false;
    const embed = youtubeEmbed(anthem, true);
    button.onclick = async () => {
      if (audio && !audio.paused) { audio.pause(); return; }
      if (frame) { stopFrame(); return; }
      if (!soundState().on || !prefs.master || !prefs.music) {
        button.textContent = "Enable music in Sound";
        return;
      }
      if (embed) {
        frame = youtubeFrame(embed, "Team anthem");
        panel.append(frame);
        button.textContent = "Stop anthem";
        mix();
        return;
      }
      if (!audio) {
        audio = new Audio();
        audio.src = anthem;
        audio.onplaying = () => { button.textContent = "Pause anthem"; mix(); };
        audio.onpause = () => { button.textContent = "Play anthem"; mix(); };
        audio.onwaiting = mix;
        audio.onerror = () => { audio.pause(); mix(); button.textContent = "Anthem unavailable"; };
      }
      mix();
      try { await audio.play(); }
      catch { if (current === key) { audio.pause(); mix(); button.textContent = "Retry anthem"; } }
    };
  }
  const off = onSound(mix);
  document.addEventListener("visibilitychange", mix);
  function paint() {
    const car = victoryCar();
    if (!car) {
      if (current) {
        clear();
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
          document.getElementById("stage").animate([{ opacity: 0 }, { opacity: 1 }], { duration: 750, easing: "ease-out" });
        }
      }
      return false;
    }
    const result = S.latest.race.results, key = result.race_id + "/" + car.name;
    if (current === key) return true;
    clear();
    current = key;
    root.classList.add("is-finish");
    panel.style.cssText = teamStyle(car.color);
    panel.innerHTML = `<div><span class="label">Race winner · Victory lap</span>
      <strong>${esc(carLabel(car.name))}</strong></div>
      <div class="row"><button hidden class="btn btn--sm">Play anthem</button>
      <a class="btn btn--team btn--sm" href="/race/${encodeURIComponent(result.race_id)}">Results ›</a></div>`;
    if (!S.sample) anthem(key, car.owner, panel.querySelector("button")).catch(() => {});
    return true;
  }
  return { paint, dispose() { off(); document.removeEventListener("visibilitychange", mix); clear(); } };
}

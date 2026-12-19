// A starter is ordinary API v3 Python. Only constants from these presets enter the script.
import { S, guestMode, local } from "../store.js";
import { api } from "../net.js";
import { act } from "../track.js";
import { modal, toast } from "./components.js";
import { hushSound } from "../sound/index.js";
import { garage } from "./garage.js";
import { starterCode } from "./starter.js";

// Only preset names leave the guest browser. Practice runs the server's copy of the starter.
export async function runGuest(setup = S.guest?.setup || "balanced", pass = S.guest?.pass || "normal") {
  if (!guestMode || S.sample || S.auth.user) return;
  const key = S.guest?.key || crypto.randomUUID().replaceAll("-", "");
  const { owner } = await api("/api/practice/guest", { key, setup, pass });
  if (!owner) throw Error("Practice is unavailable. Try again in a moment.");
  S.guest = { key, owner, setup, pass };
  local.set("pw_guest", JSON.stringify(S.guest));
}

export function openFirstDrive(openScript, { guest = false, claim = false } = {}) {
  const user = S.auth.user;
  if (!user && !(guest && S.guest)) return;
  const preset = (guest || claim) && S.guest;
  act("first_drive_open");
  hushSound(true);
  let cleanup;
  const m = modal(`<form class="first-drive">
    <button type="button" class="drive-close" data-close aria-label="Close">✕</button>
    <section data-demo class="drive-demo">
      <video muted playsinline poster="/assets/first-lap.webp" aria-label="Two Python drivers racing wheel to wheel in Pitwall"></video>
      <div class="drive-demo__copy">
        <div class="drive-kicker">Pitwall &nbsp; / &nbsp; Race replay</div>
        <h2>Every car runs on code.</h2>
        <p>Pick your tactics and we’ll write your first driver.</p>
        <button type="button" class="btn btn--primary" data-skip>Skip to setup &nbsp; →</button>
      </div>
      <a href="https://sketchfab.com/3d-models/f1-2022-freedownload-e3b0f2bfb00d42c98945385a5506141b" target="_blank" rel="noopener">Car adapted from F1 – 2022 by timo74</a>
      <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>
    </section>
    <section data-garage hidden>
      <div class="wind">
        <canvas tabindex="0" role="img" aria-label="NOVA race car. Drag or use arrow keys to orbit. Home resets the view."></canvas>
        <div class="wind__label"><span class="drive-kicker">NOVA &nbsp; / &nbsp; 01</span><strong data-team></strong></div>
        <div class="wind__controls"><span data-status aria-live="polite">Loading car…</span>
          <button type="button" data-air aria-pressed="true" aria-label="Illustrative airflow">Airflow</button>
          <button type="button" data-reset aria-label="Reset camera">↺</button>
        </div>
      </div>
      <div class="drive-settings">
        <div class="drive-kicker">First practice</div>
        <h2>Set your strategy</h2>
        <fieldset><legend>Car setup</legend>
          <div class="first-drive__choices">
            <label><input type="radio" name="setup" value="grip"><span>Grip</span></label>
            <label><input type="radio" name="setup" value="balanced" checked><span>Balanced</span></label>
            <label><input type="radio" name="setup" value="speed"><span>Speed</span></label>
          </div>
          <p class="muted" data-setup aria-live="polite"></p>
        </fieldset>
        <fieldset><legend>Overtaking</legend>
          <div class="first-drive__choices">
            <label><input type="radio" name="pass" value="early"><span>Early</span></label>
            <label><input type="radio" name="pass" value="normal" checked><span>Standard</span></label>
            <label><input type="radio" name="pass" value="late"><span>Late</span></label>
          </div>
          <p class="muted" data-pass aria-live="polite"></p>
        </fieldset>
        <p role="alert" class="err" hidden></p>
        <button class="btn btn--primary" type="submit">Send it</button>
        <p class="muted drive-note">Watch your car in practice now. Your team enters qualifying automatically.</p>
        <button class="btn btn--ghost" type="button" data-code>Write my own script</button>
      </div>
    </section>
  </form>`, { label: "Your first lap", onClose: () => { cleanup?.(); hushSound(false); } });
  m.el.classList.add("drive-modal");
  const f = m.el.querySelector("form");
  f.querySelector("[data-team]").textContent = user || preset.owner;
  if (preset) {
    f.setup.value = preset.setup;
    f.pass.value = preset.pass;
  }
  if (guest) {
    f.querySelector(".drive-settings .drive-kicker").textContent = "Guest practice";
    f.querySelector(".drive-note").textContent = "Your bot keeps driving. Compare speed and lap times after each change.";
    f.querySelector('[type="submit"]').textContent = "Apply to my car";
    f.querySelector("[data-code]").hidden = true;
  }
  const showChoices = () => {
    f.querySelector("[data-setup]").textContent = {
      grip: "More downforce to carry speed through corners.",
      balanced: "A mix of corner grip and straight-line speed.",
      speed: "Less drag to go faster on the straights.",
    }[f.setup.value];
    f.querySelector("[data-pass]").textContent = {
      early: "Move out 44 m back for more space.",
      normal: "Move out 32 m behind the car ahead.",
      late: "Stay in the slipstream until 22 m back.",
    }[f.pass.value];
  };
  showChoices();
  cleanup = garage(f, !!preset);
  f.addEventListener("change", showChoices);
  f.querySelector("[data-close]").onclick = m.close;
  f.querySelector("[data-code]").onclick = () => { m.close(); openScript(); };
  const button = f.querySelector('[type="submit"]');
  const error = f.querySelector(".err");
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (f.querySelector("[data-garage]").hidden || button.disabled || user !== S.auth.user) return;
    const setup = f.setup.value, pass = f.pass.value;
    const code = starterCode(setup, pass);
    act("first_drive_start", { setup, pass });
    f.querySelectorAll("button, fieldset").forEach((b) => { b.disabled = true; });
    error.hidden = true;
    let saved = false;
    try {
      if (guest) {
        button.textContent = "Updating your bot…";
        await runGuest(setup, pass);
        m.close();
        toast(`${setup[0].toUpperCase() + setup.slice(1)} setup · ${pass === "normal" ? "standard" : pass} passes. Watch your speed through the next corner.`, false, 5000);
        return;
      }
      button.textContent = "Entering your team…";
      // Check both slots even on older race servers without create_only support.
      const [race, practice] = await Promise.all([
        api("/api/my/bot"),
        api("/api/practice/me").catch((x) => { if (x.status !== 404) throw x; return null; }),
      ]);
      if (!f.isConnected || user !== S.auth.user) return;
      if (race.code != null && race.code !== code) {
        f.querySelector("[data-code]").textContent = "Open My script";
        throw new Error("You already have a race script. Open My script to edit it.");
      }
      if (race.code == null) {
        const result = await api("/api/my/bot", { code, create_only: true });
        act("first_race_saved", { queued: !!result.queued });
      }
      saved = true;
      if (!f.isConnected || user !== S.auth.user) return;
      if (!practice) { m.close(); toast("Team entered for qualifying. Practice is closed."); return; }
      if (practice.code != null && practice.code !== code) throw new Error("Your existing practice script is unchanged.");
      button.textContent = "Starting practice…";
      if (practice.code == null) {
        await api("/api/practice/bot", { code, create_only: true });
        act("first_practice_saved");
      }
      if (claim && preset) {
        await api("/api/practice/guest", { key: preset.key, stop: true }).catch(() => {});
        S.guest = null;
        local.set("pw_guest", null);
      }
      if (f.isConnected && user === S.auth.user) location.assign("/practice?first");
    } catch (x) {
      act("first_drive_error", { saved, status: x.status || 0 });
      error.hidden = false;
      error.textContent = (saved ? "Team entered for qualifying. " : "") + x.message;
      button.textContent = saved ? "Retry practice" : "Try again";
      f.querySelectorAll("button, fieldset").forEach((b) => { b.disabled = saved && b.tagName === "FIELDSET"; });
      if (saved || x.status === 409) f.querySelector("[data-code]").textContent = "Open My script";
    }
  });
  if (claim && preset) f.requestSubmit();
}

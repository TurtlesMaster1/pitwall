// A starter is ordinary API v3 Python. Only constants from these presets enter the script.
import { S } from "../store.js";
import { api } from "../net.js";
import { act } from "../track.js";
import { modal, toast } from "./components.js";
import { starterCode } from "./starter.js";

export function openFirstDrive(openScript) {
  const user = S.auth.user;
  if (!user) return;
  act("first_drive_open");
  const m = modal(`<form class="first-drive">
    <div class="modal__h"><h2>Set up your first lap</h2>
      <button type="button" class="btn btn--ghost btn--sm" data-close aria-label="Close">✕</button></div>
    <p class="muted">Pick a strategy and we’ll build your Python bot. You can edit it later in <b>My script</b>.</p>
    <fieldset><legend>Car setup</legend>
      <div class="first-drive__choices">
        <label><input type="radio" name="setup" value="grip"><span>Grip</span></label>
        <label><input type="radio" name="setup" value="balanced" checked><span>Balanced</span></label>
        <label><input type="radio" name="setup" value="speed"><span>Speed</span></label>
      </div>
      <p class="muted" data-setup aria-live="polite"></p>
    </fieldset>
    <fieldset><legend>When to pull out for a pass</legend>
      <div class="first-drive__choices">
        <label><input type="radio" name="pass" value="early"><span>Early</span></label>
        <label><input type="radio" name="pass" value="normal" checked><span>Standard</span></label>
        <label><input type="radio" name="pass" value="late"><span>Late</span></label>
      </div>
      <p class="muted" data-pass aria-live="polite"></p>
    </fieldset>
    <div class="first-drive__plan">
      <strong>Now</strong><span>Watch one car in live practice.</span>
      <strong>Next</strong><span>Your team joins qualifying.</span>
    </div>
    <p role="alert" class="err" hidden></p>
    <button class="btn btn--primary" type="submit">Start my team &amp; watch</button>
    <button class="btn btn--ghost" type="button" data-code>Write my own script</button>
  </form>`, { label: "Set up your first lap" });
  const f = m.el.querySelector("form");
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
  f.querySelector("input:checked").focus();
  f.addEventListener("change", showChoices);
  f.querySelector("[data-close]").onclick = m.close;
  f.querySelector("[data-code]").onclick = () => { m.close(); openScript(); };
  const button = f.querySelector('[type="submit"]');
  const error = f.querySelector(".err");
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (button.disabled || user !== S.auth.user) return;
    const setup = f.setup.value, pass = f.pass.value;
    const code = starterCode(setup, pass);
    act("first_drive_start", { setup, pass });
    f.querySelectorAll("button, fieldset").forEach((b) => { b.disabled = true; });
    error.hidden = true;
    let saved = false;
    try {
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
}

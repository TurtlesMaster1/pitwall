// Privacy choices: the optional things this browser allows. Kept in localStorage "pw_consent" (no cookies anywhere).
//   analytics: first-party site analytics (track.js -> /api/t, analytics.py)
//   media:     playing team anthems on the live broadcast, which loads them from YouTube or the team's own host
// Everything else the site stores (login, sound, graphics and layout settings) is needed for the feature you used.
//
// Where consent is required before any optional storage (EU/EEA, UK, Switzerland: GDPR + ePrivacy) nothing optional
// runs until the visitor picks. Elsewhere analytics is on by default with a notice and a one-click opt-out, and a
// Global Privacy Control (or Do Not Track) signal turns it off. The region comes from the browser's time zone: no
// lookup, no IP. If in doubt, make OPT_IN_ZONE match everything to require opt-in for everyone.
import { local } from "./store.js";
import { modal } from "./ui/components.js";

const KEY = "pw_consent";
const VERSION = 1;   // bump when a new optional purpose is added, so everyone is asked again
const OPT_IN_ZONE = /^(Europe\/|Atlantic\/(Reykjavik|Canary|Madeira|Azores|Faroe|Faeroe)|Arctic\/Longyearbyen)/;

let tz = "";
try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch {}
export const optInRegion = OPT_IN_ZONE.test(tz);
export const gpc = navigator.globalPrivacyControl === true || navigator.doNotTrack === "1" || window.doNotTrack === "1";

function stored() {
  try {
    const c = JSON.parse(local.get(KEY));
    return c && c.v === VERSION && typeof c.analytics === "boolean" && typeof c.media === "boolean" ? c : null;
  } catch { return null; }
}

/** The current choices. analytics is null while an opt-in visitor hasn't answered yet (track.js holds its queue). */
export const consent = { analytics: null, media: false, decided: false };
function apply(c) {
  if (c) Object.assign(consent, { analytics: c.analytics && !gpc, media: c.media, decided: true });
  else Object.assign(consent, { analytics: optInRegion ? (gpc ? false : null) : !gpc, media: !optInRegion, decided: false });
}
apply(stored());

const subs = new Set();
/** fn(consent) after every change. */
export function onConsent(fn) { subs.add(fn); return () => subs.delete(fn); }

export function saveConsent({ analytics, media }) {
  local.set(KEY, JSON.stringify({ v: VERSION, analytics: !!analytics, media: !!media, at: new Date().toISOString() }));
  apply(stored());
  banner?.remove(); banner = null;
  subs.forEach((fn) => { try { fn(consent); } catch (e) { console.error(e); } });
}

// ---------------------------------------------------------------- the banner (first visit) and the choices dialog
let banner = null;
function showBanner() {
  if (consent.decided || banner) return;
  banner = document.createElement("div");
  banner.className = "consent glass";
  banner.setAttribute("role", "region");
  banner.setAttribute("aria-label", "Privacy choices");
  const gpcNote = gpc ? " Your browser’s Global Privacy Control signal is on, so analytics stay off." : "";
  banner.innerHTML = optInRegion
    ? `<p>PITWALL keeps your login and settings in your browser. With your OK we also count visits and clicks with our own analytics (nothing goes to ad or tracking companies), and play team anthems on the broadcast from YouTube or the team’s own site.${gpcNote} <a href="/privacy">Privacy Policy</a></p>
       <div class="consent__btns"><button class="btn btn--sm" data-c="none">Necessary only</button><button class="btn btn--sm" data-c="choose">Choose</button><button class="btn btn--sm btn--primary" data-c="all">Accept all</button></div>`
    : `<p>PITWALL keeps your login and settings in your browser and counts visits and clicks with its own first-party analytics. No ads, no selling or sharing your data.${gpcNote} <a href="/privacy">Privacy Policy</a></p>
       <div class="consent__btns"><button class="btn btn--sm" data-c="choose">Privacy choices</button><button class="btn btn--sm btn--primary" data-c="ok">OK</button></div>`;
  banner.addEventListener("click", (e) => {
    const b = e.target.closest("[data-c]"); if (!b) return;
    if (b.dataset.c === "all") saveConsent({ analytics: true, media: true });
    else if (b.dataset.c === "none") saveConsent({ analytics: false, media: false });
    else if (b.dataset.c === "ok") saveConsent({ analytics: consent.analytics !== false, media: consent.media });
    else openPrivacyChoices();
  });
  document.body.append(banner);
}

/** The dialog behind every "Privacy choices" link. */
export function openPrivacyChoices() {
  const row = (name, title, text, on, locked = false) => `<label class="consent__row">
    <input type="checkbox" name="${name}"${on ? " checked" : ""}${locked ? " disabled" : ""}>
    <span><b>${title}</b><small class="muted">${text}</small></span></label>`;
  const m = modal(`<form class="auth-form consent-form">
    <div class="modal__h"><h2>Privacy choices</h2><button type="button" class="btn btn--ghost btn--sm" data-close aria-label="Close">✕</button></div>
    ${row("need", "Necessary", "Your login, the settings you pick (sound, graphics, units, layout) and drafts. Kept in this browser only.", true, true)}
    ${row("analytics", "Analytics", "Pages, clicks, time watched, device type and errors, sent to PITWALL’s own server under a random ID and kept 90 days. Never sold or shared." + (gpc ? " Off while your browser sends Global Privacy Control." : ""), consent.analytics !== false && !gpc && (consent.decided || !optInRegion), gpc)}
    ${row("media", "Team anthems", "Lets the live broadcast play the race winner’s anthem from YouTube or the team’s own site. Those sites see your IP address and may set their own storage.", consent.media && (consent.decided || !optInRegion))}
    <p class="muted" style="margin:0;font-size:13px">Change these any time from the footer or the More menu. <a href="/privacy">Privacy Policy</a> · <a href="/cookies">Cookies &amp; storage</a></p>
    <div class="modal__actions"><button type="button" class="btn btn--ghost" data-none>Necessary only</button><button type="submit" class="btn btn--primary">Save</button></div></form>`, { label: "Privacy choices" });
  const f = m.el.querySelector("form");
  f.querySelector("[data-close]").addEventListener("click", m.close);
  f.querySelector("[data-none]").addEventListener("click", () => { saveConsent({ analytics: false, media: false }); m.close(); });
  f.addEventListener("submit", (e) => { e.preventDefault(); saveConsent({ analytics: f.analytics.checked, media: f.media.checked }); m.close(); });
}

document.addEventListener("click", (e) => {
  const a = e.target instanceof Element && e.target.closest("[data-privacy-choices]");
  if (!a) return;
  e.preventDefault();
  openPrivacyChoices();
});
if (document.body) showBanner(); else addEventListener("DOMContentLoaded", showBanner);

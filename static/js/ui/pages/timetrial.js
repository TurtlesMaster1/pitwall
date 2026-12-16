// /timetrial : one track per type (power, technical, flowing) for the week. A team's script drives it alone and
// its fastest valid lap is ranked; tracks and boards change every Monday 00:00 Pacific (race/timetrial.py).
import { S, on } from "../../store.js";
import { api } from "../../net.js";
import * as C from "../components.js";
import { esc, lap, cap, until } from "../../fmt.js";
import { page, teamColor, loading, errorBox } from "./common.js";
import { openLogin } from "../account.js";

export async function mount(el, _p, q) {
  const main = page(el, loading());
  let d = null, week = q.get("week") || "";
  async function load() {
    try { d = await api("/api/timetrial" + (week ? "?week=" + encodeURIComponent(week) : "")); }
    catch (e) { if (!d) main.innerHTML = errorBox(e); return; }   // a failed refresh keeps the board on screen
    render();
  }
  function render() {
    const me = S.auth.user, mine = d.me || {}, cur = d.week === d.current, last = mine.last;
    const busy = mine.running || mine.queued;
    const status = !me ? "" : mine.running ? `Your car is on track (${esc(cap(d.running.type))})…`
      : mine.queued ? `Your run is waiting: ${mine.queued} in the queue`
      : last ? (last.time != null ? `Last run (${esc(cap(last.type))}): ${lap(last.time)}${last.pb ? ", a new personal best" : ""} · laps ${last.laps.map((t) => t == null ? "deleted" : lap(t)).join(", ")}`
        : `Last run (${esc(cap(last.type))}): ${esc(last.error || "no valid lap")}`) : "";
    const card = (t) => `<section class="card"><h2 class="card__h">${esc(cap(t.type))}<small>${t.name ? esc(t.name) + " · " + t.length_km + " km · " + (t.turns || "?") + " corners" : "Track built with the week's first run"}</small></h2>
      ${t.outline ? `<div style="padding:0 var(--s-4)">${C.trackMap(t.outline, t.name)}</div>` : ""}
      <div class="table-wrap"><table class="tbl tbl--compact"><thead><tr><th class="c">POS</th><th class="l">TEAM</th><th>LAP</th><th>GAP</th></tr></thead><tbody>
      ${t.board.map((r) => `<tr class="${r.team === me ? "own" : ""}" style="${C.teamStyle(teamColor(r.team))}"><td class="pos">${r.pos}</td><td class="l"><div class="team"><i class="tick"></i><b>${esc(r.team)}</b></div></td><td><b>${lap(r.time)}</b></td><td class="muted">${r.pos === 1 ? "" : "+" + r.gap.toFixed(3)}</td></tr>`).join("")
        || `<tr><td colspan="4" class="c muted">No times yet this week.</td></tr>`}
      </tbody></table></div>
      ${cur ? `<div class="card__foot">${me ? `<button class="btn btn--primary btn--sm" data-run="${t.type}" ${busy ? "disabled" : ""}>Run my race script</button>` : `<button class="btn btn--sm" data-a="login">Log in to set a time</button>`}</div>` : ""}</section>`;
    main.innerHTML = `<div class="title"><h1>Time trial · ${esc(d.week)}</h1>
        <span class="muted">${cur ? `Your race script alone on each track: an out lap, then ${d.laps} timed laps. Leaving the track deletes the lap. New tracks and a fresh board in ${until(d.resets_at - Date.now() / 1000)}.` : `A past week. <a href="/timetrial">This week</a>`}</span></div>
      ${status ? `<section class="card card--pad" aria-live="polite">${status}</section>` : ""}
      <div class="cars3">${d.tracks.map(card).join("")}</div>`;
  }
  main.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-a=login]"); if (a) return openLogin(false);
    const b = e.target.closest("[data-run]"); if (!b) return;
    b.disabled = true;
    try { d = await api("/api/timetrial/run", { type: b.dataset.run }); C.toast(`${cap(b.dataset.run)} run queued`); render(); }
    catch (x) { C.toastErr(x); b.disabled = false; }
  });
  const off = on("auth", () => load());
  let lastLoad = performance.now();
  const iv = setInterval(() => {   // while my run is queued or on track: check every 3 s, else every 30 s
    const every = d && d.me && (d.me.running || d.me.queued) ? 3000 : 30000;
    if (document.hidden || performance.now() - lastLoad < every) return;
    lastLoad = performance.now();
    load();
  }, 1000);
  await load();
  return () => { off(); clearInterval(iv); };
}

// /team/:name/telemetry : this race's penalties on the track map (red dots) and every lap time, fastest lap in purple.
import { api, want } from "../../net.js";
import * as C from "../components.js";
import { esc, lap, carParts, clock } from "../../fmt.js";
import { page, teamColor, loading, errorBox } from "./common.js";

export async function mount(el, { name }) {
  const main = page(el, loading());
  const release = want();
  const top = document.createElement("div"), body = document.createElement("div");
  top.innerHTML = `<div class="teamhead" style="${C.teamStyle(teamColor(name))}"><i class="tick" style="width:6px;height:48px"></i><div><h1>${esc(name)}</h1><div class="muted">Telemetry</div></div></div>${C.teamTabs(name, "telemetry")}`;
  let pinned = null;   // "car#index" of the dot a click pinned
  const render = (d) => {
    const dots = d.cars.flatMap((c) => c.violations.map((v, i) => ({ ...v, car: c.name, key: c.name + ":" + i })));
    const fit = d.centerline.length > 2 ? C.trackFit(d.centerline, 640, 400, 16) : null;
    const tip = (v) => `<b>${esc(carParts(v.car).join(" "))}</b> · lap ${v.lap}<br>${clock(v.t)} into the race · ${esc(v.kind)}<br>+${v.pen} s penalty`;
    const best = (c) => Math.min(...c.laps.map((l) => l.time ?? Infinity));
    const fast = d.fastest && d.fastest.time;
    const rows = Math.max(0, ...d.cars.map((c) => c.laps.length));
    body.innerHTML = !d.cars.length ? `<div class="empty">${esc(name)} has no cars in this race.</div>` : `
      <div class="grid2"><div class="stack">
        <section class="card card--pad"><div class="row-between"><span class="label">Violations</span><span class="muted">${dots.length} ${dots.length === 1 ? "penalty" : "penalties"}${d.race_id ? " · " + esc(d.race_id) : ""}</span></div>
          <div class="telemap">${fit ? `<svg viewBox="0 0 640 400" role="img" aria-label="Track map with the penalties as red dots"><path d="${fit.path}"/>${dots.map((v) => { const [x, y] = fit.pt(v.x, v.y);
            return `<circle class="telemap__dot${pinned === v.key ? " on" : ""}" data-key="${esc(v.key)}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7" tabindex="0"><title>${esc(v.car + " lap " + v.lap + ": " + v.kind)}</title></circle>`; }).join("")}</svg>` : ""}
            <div class="telemap__tip glass" hidden></div></div>
          ${dots.length ? "" : `<div class="muted">No penalties yet. Hover or click a dot for the details.</div>`}</section></div>
      <div class="stack"><section class="card"><h2 class="card__h">Lap times<small>${d.laps_total ? "of " + d.laps_total + " laps" : ""}</small></h2><div class="table-wrap"><table class="tbl tbl--compact">
        <thead><tr><th class="c">LAP</th>${d.cars.map((c) => `<th>${esc(carParts(c.name).join(" "))}</th>`).join("")}</tr></thead><tbody>
        ${Array.from({ length: rows }, (_, i) => `<tr><td class="pos">${i + 1}</td>${d.cars.map((c) => { const l = c.laps[i];
          const cls = !l || l.time == null ? "" : fast != null && Math.abs(l.time - fast) < 0.001 ? "lt lt--fastest" : l.time === best(c) ? "lt lt--pb" : "";
          return `<td class="${cls}">${l ? lap(l.time) : ""}</td>`; }).join("")}</tr>`).join("") || `<tr><td class="c" colspan="${d.cars.length + 1}"><span class="faint">No laps yet</span></td></tr>`}
        </tbody></table></div><div class="card__foot"><span><i class="lt lt--fastest">Purple</i> fastest lap of the race · <i class="lt lt--pb">green</i> your car's best</span></div></section></div></div>`;
    const tipEl = body.querySelector(".telemap__tip");
    const show = (c, sticky) => {
      const v = dots.find((x) => x.key === c.dataset.key);
      if (!v || !tipEl) return;
      tipEl.innerHTML = tip(v); tipEl.hidden = false;
      const box = tipEl.parentNode.getBoundingClientRect(), r = c.getBoundingClientRect();
      tipEl.style.left = Math.min(r.left - box.left + 12, box.width - 220) + "px"; tipEl.style.top = Math.min(r.top - box.top + 14, box.height - 90) + "px";
      if (sticky) { pinned = c.dataset.key; body.querySelectorAll(".telemap__dot").forEach((o) => o.classList.toggle("on", o === c)); }
    };
    const hide = () => { if (tipEl && pinned) { const c = body.querySelector(`.telemap__dot[data-key="${CSS.escape(pinned)}"]`); if (c) return show(c, false); } if (tipEl) tipEl.hidden = true; };
    body.querySelectorAll(".telemap__dot").forEach((c) => {
      c.addEventListener("mouseenter", () => show(c)); c.addEventListener("focus", () => show(c));
      c.addEventListener("mouseleave", hide); c.addEventListener("blur", hide);
      c.addEventListener("click", () => show(c, true));
      c.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(c, true); } });
    });
    if (pinned) hide();
  };
  const load = async () => { try { render(await api("/api/telemetry/" + encodeURIComponent(name))); } catch (e) { body.innerHTML = errorBox(e); } };
  main.replaceChildren(top, body);
  await load();
  const iv = setInterval(load, 3000);
  return () => { clearInterval(iv); release(); };
}

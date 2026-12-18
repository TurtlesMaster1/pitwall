import { S, on } from "../../store.js";
import { api } from "../../net.js";
import { esc, lap } from "../../fmt.js";
import { page, loading, errorBox } from "./common.js";
import { openLogin } from "../account.js";

const label = (e) => `Car ${e.car} · Lap ${e.lap} · ${e.metres} m · ${e.kmh} km/h · +${e.seconds}s`;

function circuit(line, events, focus) {
  if (!line?.length) return '<div class="empty">Track map unavailable</div>';
  const xs = line.map(p => p[0]), ys = line.map(p => p[1]);
  const left = Math.min(...xs), top = Math.max(...ys);
  const w = Math.max(...xs) - left, h = top - Math.min(...ys);
  const scale = Math.min(548 / (w || 1), 298 / (h || 1));
  const x = v => ((v - left - w / 2) * scale + 300).toFixed(2);
  const y = v => ((top - v - h / 2) * scale + 175).toFixed(2);
  const path = line.map(([a,b]) => x(a) + "," + y(b)).join(" ");
  return `<svg viewBox="0 0 600 350" aria-label="Track limits map">
    <polygon points="${path}" fill="none" stroke="var(--line-3)" stroke-width="12" stroke-linejoin="round"/>
    <polygon points="${path}" fill="none" stroke="var(--text-2)" stroke-width="2"/>
    <rect x="${x(xs[0]) - 5}" y="${y(ys[0]) - 5}" width="10" height="10" fill="white"><title>Start / finish</title></rect>
    ${events.map(e => `<circle data-event="${e.id}" cx="${x(e.x)}" cy="${y(e.y)}" r="7" stroke="var(--ink-0)" stroke-width="2" fill="var(--alert)"><title>${label(e)}</title></circle>`).join("")}
    ${focus ? `<circle cx="${x(focus.x)}" cy="${y(focus.y)}" r="12" fill="none" pointer-events="none" stroke="white" stroke-width="2"/>` : ""}
  </svg>`;
}

export function mount(el) {
  const main = page(el, loading());
  main.classList.add("telemetry");
  let data, race = "", car = "", number = "", active = "", version = 0;
  function render() {
    if (!data.races.length) {
      main.innerHTML = '<div class="title"><h1>Team telemetry</h1></div><section class="card card--pad">Your first race will appear here after lights out. Recording starts with races run since telemetry was enabled.</section>';
      return;
    }
    const { cars, total, track } = data;
    const ids = Object.keys(cars).filter(id => !car || car === id);
    const events = ids.flatMap(id => cars[id].incidents.map((e,i) => ({...e, car:id, id:id+"-"+i})))
      .filter(e => !number || e.lap === +number).sort((a,b) => a.lap - b.lap);
    const focus = events.find(e => e.id === active);
    const options = (values, selected, prefix = "") => values.map(v =>
      `<option value="${esc(v)}" ${v === selected ? "selected" : ""}>${prefix}${esc(v)}</option>`).join("");
    const laps = Array.from({length:total}, (_,i) => String(i+1));
    main.innerHTML = `<div class="title"><h1>Team telemetry</h1><span class="muted">${esc(S.auth.user)} · ${data.live ? "Live · updates every 15s" : data.finished ? "Final results" : "Last recorded data"}</span></div>
      <div class="tel-controls">
        <label>Race<select name="race">${options(data.races, data.selected)}</select></label>
        <label>Car<select name="car"><option value="">All cars</option>${options(Object.keys(cars), car, "Car ")}</select></label>
        <label>Lap<select name="lap"><option value="">All laps</option>${options(laps, number, "Lap ")}</select></label>
      </div>
      <div class="tel-grid">
        <section class="card"><h2 class="card__h">${esc(track.name || "Circuit")}<small>■ Start / finish</small></h2>
          ${circuit(track.line, events, focus)}
          <div class="card__foot" aria-live="polite">${focus ? label(focus) : "Select a red dot or a violation to inspect it."}</div>
        </section>
        <section class="card"><h2 class="card__h">Track limits <small>${events.length} · +${events.reduce((sum,e) => sum + e.seconds, 0)}s</small></h2>
          <div class="tel-list">${events.map(e => `<button data-event="${e.id}" aria-pressed="${active === e.id}"><b>Lap ${e.lap} · Car ${e.car}</b><span>${e.metres} m · ${e.kmh} km/h</span><strong>+${e.seconds}s</strong></button>`).join("") || '<div class="empty">No violations recorded for this selection.</div>'}</div>
        </section>
      </div>
      <section class="card"><h2 class="card__h">Lap times <small>Red dot · penalty &nbsp; / &nbsp; Purple · personal best</small></h2>
        ${ids.map(id => {
          const {laps: times, incidents} = cars[id];
          const best = Math.min(...Object.values(times));
          const penalties = new Set(incidents.map(e => e.lap));
          return `<div class="card--pad"><b>Car ${id}</b><div class="tel-laps">${laps.map(n =>
            `<button data-lap="${n}" aria-pressed="${number === n}" class="${penalties.has(+n) ? "penalized" : ""} ${times[n] === best ? "best" : ""}"><small>Lap ${n}</small>${times[n] ? lap(times[n]) : "—"}</button>`).join("")}</div></div>`;
        }).join("")}
      </section>`;
  }
  function redraw() {
    const list = main.querySelector(".tel-list");
    const scroll = list?.scrollTop || 0;
    render();
    const next = main.querySelector(".tel-list");
    if (next) next.scrollTop = scroll;
  }
  async function load() {
    const request = ++version;
    if (!S.auth.user) {
      main.innerHTML = '<div class="title"><h1>Team telemetry</h1></div><button class="btn btn--primary" data-login>Log in to view your races</button>';
      return;
    }
    try {
      const result = await api("/api/telemetry" + (race ? "?race=" + encodeURIComponent(race) : ""));
      if (request !== version) return;
      if (data?.selected !== result.selected) car = number = active = "";
      if (data && result.selected === data.selected && result.updated === data.updated && result.live === data.live && result.races.length === data.races.length) return;
      data = result;
      redraw();
    } catch (e) {
      if (request === version) { data = null; main.innerHTML = errorBox(e); }
    }
  }
  main.addEventListener("change", ({target}) => {
    active = "";
    if (target.name === "race") {
      race = target.value;
      main.innerHTML = loading();
      data = null;
      load();
      return;
    }
    if (target.name === "car") car = target.value;
    if (target.name === "lap") number = target.value;
    redraw();
  });
  main.addEventListener("click", ({target}) => {
    if (target.closest("[data-login]")) return openLogin(false);
    const item = target.closest("[data-event],[data-lap]");
    if (!item) return;
    if (item.dataset.lap) {
      number = number === item.dataset.lap ? "" : item.dataset.lap;
      active = "";
      redraw();
      main.querySelector(".tel-grid").scrollIntoView({block:"nearest"});
    } else {
      active = item.dataset.event;
      redraw();
      const row = main.querySelector('.tel-list [aria-pressed="true"]');
      row.scrollIntoView({block:"nearest"});
      if (item.tagName === "BUTTON") row.focus({preventScroll:true});
    }
  });
  const off = on("auth", () => {
    data = null;
    race = car = number = active = "";
    main.innerHTML = loading();
    load();
  });
  const timer = setInterval(() => { if (!document.hidden && S.auth.user) load(); }, 15000);
  load();
  return () => { version++; clearInterval(timer); off(); };
}

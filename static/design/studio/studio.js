import { FixtureRace } from '../../js/fixture-race.js';
import { S, ingest, setTrack, select, selectedCar, on } from '../../js/store.js';
import { v3ready } from '../../js/three/boot.js';
import { icon, helmet, car } from './artwork.js';
import { circuit } from './circuit.js';
import { setupPages } from './pages.js';

const $ = (s) => document.querySelector(s);
const fixture = async (name) => (await fetch('/fixtures/' + name + '.json')).json();
const [track, state, standings, allTime, schedule] = await Promise.all(
  ['track', 'state', 'standings', 'standings-alltime', 'schedule'].map(fixture),
);
const colors = {
  sid: '#ff4057',
  will: '#efad00',
  nathan: '#13b67b',
  logan: '#2993ff',
  riaan: '#ff7025',
  sshd: '#e94bac',
  ohhorizon: '#a7bd13',
  pyzerest: '#9359fc',
};
const teams = Object.keys(colors);
const button = (action, label, symbol) =>
  `<button data-action="${action}" aria-label="${label}" title="${label}">${icon(symbol || action)}</button>`;
const time = (s) =>
  s == null ? '—' : (s >= 60 ? Math.floor(s / 60) + ':' : '') + (s % 60).toFixed(3).padStart(6, '0');
const pct = (v) => Math.round(v * 100) + '%';
const name = (c) => `${c.owner} <small>#${c.num}</small>`;
const tyre = (c) => `<b title="${c.tyre}" class="tyre ${c.tyre}">${c.tyre[0].toUpperCase()}</b>`;
const dialog = $('dialog');
function sheet(title, html) {
  $('#sheet').innerHTML = `<div class="sheetTitle"><h2>${title}</h2>${button('close', 'Close')}</div>${html}`;
  if (!dialog.open) dialog.showModal();
}
dialog.onclick = (e) => {
  if (e.target === dialog) dialog.close();
};
let noticeTimer;
function notify(message) {
  clearTimeout(noticeTimer);
  $('#notice').textContent = message;
  $('#notice').hidden = false;
  noticeTimer = setTimeout(() => ($('#notice').hidden = true), 2700);
}
function theme(dark) {
  document.body.classList.toggle('dark', dark);
  $('[data-action="theme"]').innerHTML = icon(dark ? 'sun' : 'moon');
}
theme(localStorage.getItem('studio-theme') === 'dark');
$('nav').innerHTML = Object.entries({
  race: 'Race room',
  schedule: 'Schedule',
  standings: 'Standings',
  markets: 'Markets',
})
  .map(([id, label]) => `<a href="#${id}">${icon(id)}${label}</a>`)
  .join('');
$('.primary').innerHTML = icon('garage') + '<span>My garage</span>';
$('.avatar').innerHTML = helmet(colors.sid);

S.sample = true;
S.conn = 'fixtures';
setTrack(track);
const divisions = ['F1', 'F2', 'F3', 'Practice'];
const cameras = { map: 'Circuit', chase: 'Chase', cockpit: 'Onboard', tv: 'TV', heli: 'Heli' };
let division,
  sim,
  paused = matchMedia('(prefers-reduced-motion: reduce)').matches,
  camera = 'map',
  view,
  requested = 'map',
  gap = 'lead',
  rail = 'Timing';
const traces = new Map();
const rows = new Map();
const events = [];
const cars = state.cars.filter((c) => c.num !== 3).map((c) => ({ ...c, color: colors[c.owner] }));
const map = circuit($('#map'), track, cars, (id) => select(id));
// Use a common pace profile so a car braking for a corner doesn't make
// the estimated gap to the leader spike or exceed the next car's gap.
const split = [0];
function elapsed(c) {
  const i = (c.s / track.length) * sim.v.length,
    k = Math.floor(i);
  return c.laps * split.at(-1) + split[k] + (split[k + 1] - split[k]) * (i - k);
}
function frame(dt) {
  const s = sim.step(dt);
  let ahead;
  const first = elapsed(s.cars[0]);
  for (const c of s.cars) {
    const t = elapsed(c);
    c.int = ahead == null ? null : ahead - t;
    c.lead = ahead == null ? null : first - t;
    ahead = t;
  }
  s.paused = paused;
  return s;
}
function start(index) {
  division = index;
  // Spread two cars per team around one lap instead of the fixture's tight grid.
  const grid = cars.slice(index * 3).concat(cars.slice(0, index * 3));
  sim = new FixtureRace(track, { ...state, cars: grid }, []);
  if (split.length === 1) {
    for (const speed of sim.v) split.push(split.at(-1) + track.length / sim.v.length / speed);
  }
  traces.clear();
  events.length = 0;
  sim.cars.forEach((c, i) => {
    c.s = track.length * (0.92 - i * 0.053 - 0.009 * Math.sin(2 * i));
    c.k = 1 - i * 0.00065;
    c.laps = 22;
    traces.set(
      c.id,
      Array.from({ length: 96 }, (_, j) => sim.at(c.s - (96 - j) * 10).v),
    );
  });
  $('.context button').innerHTML =
    `<i class="pulse"></i>${divisions[index]}${index === 3 ? '' : ' Race'} ${icon('down')}`;
  $('#weather').innerHTML = icon('sun') + 'Dry';
  ingest(frame(0));
  select(grid[0].id);
  const sorted = cars.slice().sort((a, b) => a.best - b.best);
  addEvent('race', 'Green flag', index === 3 ? 'Practice started' : 'Race started', 1);
  addEvent('timer', 'Personal best', sorted[1].name + ' · ' + time(sorted[1].best), 20);
  addEvent('bolt', 'Fastest lap', sorted[0].name + ' · ' + time(sorted[0].best), 22);
  paint();
  $('#field').scrollTop = 0;
}
function addEvent(type, title, text, lap) {
  events.unshift(
    `<article>${icon(type)}<div><strong>${title}</strong><p>${text}</p></div><small>L${lap}</small></article>`,
  );
  events.length = Math.min(30, events.length);
  $('#events').innerHTML = events.join('');
}
function tabs() {
  $('#railTabs').innerHTML = ['Timing', 'Race control']
    .map((t) => `<button data-rail="${t}" aria-pressed="${t === rail}">${t}</button>`)
    .join('');
  $('#timing').hidden = rail !== 'Timing';
  $('#events').hidden = rail === 'Timing';
}
tabs();
function field() {
  const toggle = $('.columns button');
  if (toggle.dataset.mode !== gap) {
    toggle.dataset.mode = gap;
    toggle.innerHTML = { lead: 'Gap', int: 'Interval', best: 'Best' }[gap] + icon('swap');
  }
  for (const c of S.latest.cars) {
    let row = rows.get(c.id);
    if (!row) {
      row = document.createElement('button');
      row.className = 'driver';
      row.style.setProperty('--team', c.color);
      row.innerHTML = `<span></span><strong>${helmet(c.color)}${name(c)}</strong><span></span>${tyre(c)}`;
      row.onclick = () => select(c.id);
      $('#field').append(row);
      rows.set(c.id, row);
    }
    row.style.order = c.pos;
    row.firstChild.textContent = c.pos;
    row.children[2].textContent = gap === 'best' ? time(c.best) : c.pos === 1 ? 'Leader' : '+' + c[gap].toFixed(3);
    row.setAttribute('aria-pressed', String(S.selected === c.id));
  }
}
function dock() {
  $('.screen').classList.toggle('paused', paused);
  $('.dock').innerHTML =
    button('pause', paused ? 'Resume' : 'Pause', paused ? 'play' : 'pause') +
    '<i></i>' +
    Object.entries(cameras)
      .map(
        ([id, label]) =>
          `<button data-cam="${id}" aria-pressed="${camera === id}" aria-label="${label}" title="${label}">${icon(id)}<span>${label}</span></button>`,
      )
      .join('');
  $('.maptools').innerHTML =
    button('expand', 'Toggle focus mode', document.body.classList.contains('focus') ? 'shrink' : 'expand') +
    (camera === 'map'
      ? '<div>' +
        button('plus', 'Zoom in') +
        button('minus', 'Zoom out') +
        '</div>' +
        button('center', 'Reset view')
      : '');
}
async function switchCamera(id) {
  requested = id;
  if (id !== 'map' && !view) {
    $('.screen').classList.add('loading');
    view = await v3ready();
    if (requested !== id || $('#race').hidden) {
      $('.screen').classList.remove('loading');
      return;
    }
  }
  $('.screen').classList.remove('loading');
  try {
    if (id !== 'map' && !view) throw Error('No WebGL');
    view?.set3d(id !== 'map');
    if (id !== 'map') view.setCam(id);
  } catch (error) {
    console.warn(error);
    view?.set3d(false);
    id = 'map';
    notify('3D unavailable. Check WebGL and your connection.');
  }
  camera = id;
  $('.screen').classList.toggle('broadcast', id !== 'map');
  $('#map').hidden = id !== 'map';
  if (id === 'map') map.draw(S.latest.cars, S.selected);
  dock();
}
function telemetry() {
  const c = selectedCar();
  if (!c) return;
  const panel = $('#telemetry');
  if (panel.dataset.id !== String(c.id)) {
    panel.dataset.id = c.id;
    panel.style.setProperty('--team', c.color);
    panel.innerHTML = `
      <button class="identity" data-action="driver" aria-label="Driver details">
        ${car(c.color, c.num)}
        <div><label>Following</label><h2>${name(c)}${icon('down')}</h2></div>
      </button>
      <div class="speed"><div><label>Speed</label><strong><b></b> <small>km/h</small></strong></div>
        <svg viewBox="0 0 190 55" preserveAspectRatio="none" aria-label="Recent speed">
          <defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".22"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
          <path fill="url(#fade)"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
        </svg>
      </div>
      <div class="inputs"><label>Throttle <span></span></label><meter min="0" max="1"></meter>
        <label>Brake <span></span></label><meter min="0" max="1"></meter></div>
      <div class="battery"><label>Battery</label><strong>${icon('bolt')}<b></b></strong></div>
      <div class="best"><label>Best lap</label><strong>${time(c.best)}</strong></div>`;
  }
  $('.speed b').textContent = Math.round(c.v * 3.6);
  const line = traces
    .get(c.id)
    .map((v, i) => [i * 2, Math.round(54 - v * 0.56)])
    .join('L');
  $('.speed path').setAttribute('d', 'M' + line + 'V55H0Z');
  $('.speed path:last-child').setAttribute('d', 'M' + line);
  $('.battery b').textContent = c.bat == null ? '—' : pct(c.bat);
  panel.querySelectorAll('meter').forEach((m, i) => {
    m.value = i ? c.brk : c.thr;
    m.previousElementSibling.firstElementChild.textContent = pct(m.value);
  });
}
function paintLap() {
  $('#lap').innerHTML = division === 3 ? 'Practice' : `Lap <b>${S.latest.race.lap}</b> / 50`;
}
function paint() {
  paintLap();
  map.draw(S.latest.cars, S.selected);
  field();
  telemetry();
}
on('select', () => {
  field();
  telemetry();
  if (paused) map.draw(S.latest.cars, S.selected);
  const row = rows.get(S.selected),
    fieldEl = $('#field');
  if (fieldEl.scrollHeight > fieldEl.clientHeight) {
    const top = row.getBoundingClientRect().top - fieldEl.getBoundingClientRect().top;
    if (top < 0 || top + row.offsetHeight > fieldEl.clientHeight)
      fieldEl.scrollTop += top - fieldEl.clientHeight / 2;
  }
});
start(0);
dock();
let previous = performance.now(),
  lastStats = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, (now - previous) / 1000);
  previous = now;
  if (document.hidden || paused || dt < 0.001) return;
  const next = frame(dt);
  if (next.cars[0].laps >= 50) {
    start(division);
    return;
  }
  const stats = now - lastStats >= 125;
  if (stats) {
    for (const c of next.cars) {
      const line = traces.get(c.id);
      line.shift();
      line.push(c.v);
    }
    lastStats = now;
  }
  if (next.race.lap !== S.latest.race.lap)
    addEvent('race', 'New lap', next.cars[0].name + ' leads the field', next.race.lap);
  if (!stats && (camera !== 'map' || $('#race').hidden)) return;
  ingest(next);
  if ($('#race').hidden) return;
  if (camera === 'map') map.draw(next.cars, S.selected);
  if (stats) {
    telemetry();
    field();
    paintLap();
  }
}
requestAnimationFrame(tick);
function focusMode() {
  document.body.classList.toggle('focus');
  dock();
}
const pages = setupPages({ fixture, standings, allTime, schedule, colors, teams, sheet, notify, time });
function route() {
  const link = [...document.querySelectorAll('nav a')].find((a) => a.hash === location.hash) || $('nav a');
  const race = link.hash === '#race';
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('active', a === link));
  if (document.body.classList.contains('focus')) focusMode();
  dialog.close();
  $('#race').hidden = !race;
  $('#page').hidden = race;
  document.title = 'Pitwall — ' + link.textContent;
  if (camera !== 'map') view?.set3d(race);
  if (race) paint();
  else pages.show(link.hash.slice(1));
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
route();
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !dialog.open && document.body.classList.contains('focus')) focusMode();
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.cam) return switchCamera(d.cam);
  if (d.rail) {
    rail = d.rail;
    tabs();
    return;
  }
  if (d.division) {
    start(Number(d.division));
    dialog.close();
    return;
  }
  switch (d.action) {
    case 'close':
      return dialog.close();
    case 'theme':
      theme(!document.body.classList.contains('dark'));
      localStorage.setItem('studio-theme', document.body.classList.contains('dark') ? 'dark' : 'light');
      break;
    case 'plus':
      return map.magnify(1.32);
    case 'minus':
      return map.magnify(1 / 1.32);
    case 'center':
      return map.magnify(0);
    case 'expand':
      return focusMode();
    case 'pause':
      paused = !paused;
      ingest(frame(0));
      dock();
      break;
    case 'gap':
      gap = { lead: 'int', int: 'best', best: 'lead' }[gap];
      field();
      break;
    case 'division':
      sheet(
        'Choose a session',
        divisions
          .map(
            (v, i) =>
              `<button class="option" data-division="${i}">${v} ${division === i ? icon('check') : ''}</button>`,
          )
          .join('') + '<p>Each session runs a local simulation on the Classic circuit.</p>',
      );
      break;
    case 'driver': {
      const c = selectedCar();
      sheet(
        c.name,
        car(c.color, c.num) +
          `<div class="facts"><label>Position<b>P${c.pos}</b></label><label>Last lap<b>${time(c.last)}</b></label><label>Best lap<b>${time(c.best)}</b></label><label>Tyres<b>${c.tyre}</b></label><label>Wear<b>${pct(c.wear)}</b></label><label>Pit stops<b>${c.stops}</b></label></div>`,
      );
      break;
    }
    default:
      pages.handle(b);
  }
});

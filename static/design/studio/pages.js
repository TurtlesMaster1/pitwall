import { S } from '../../js/store.js';
import { esc } from '../../js/fmt.js';
import { timetable, trace } from './schedule.js';
import { prices } from './prices.js';
import { icon } from './artwork.js';

// All edits in this design preview stay in the browser.
export function setupPages({ fixture, standings, allTime, schedule, colors, teams, sheet, notify, time }) {
  const page = document.querySelector('#page');
  const store = S.auth.user ? 'studio-' + S.auth.user + '-' : 'studio-';
  function read(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(store + key)) ?? fallback;
    } catch {
      return fallback;
    }
  }
  const save = (key, value) => localStorage.setItem(store + key, JSON.stringify(value));
  const tabs = (options, current, key) =>
    `<div class="tabs">${options.map((label) => `<button data-${key}="${label}" aria-pressed="${label === current}">${label}</button>`).join('')}</div>`;
  const heading = (title, controls) => `<div class="pageTitle"><h1>${title}</h1>${controls}</div>`;
  const team = (name) => `<strong class="team" style="--team:${colors[name.split('#')[0]]}">${name}</strong>`;
  let period = 'Season',
    group = 'Teams',
    market = 'Current race';
  const calendar = timetable(schedule, fixture, team);
  page.addEventListener('click', (e) => {
    if (e.target.closest('[data-next]')) calendar.upcoming();
  });
  const graph = prices(teams, colors);
  const nextMarket = () => market === 'Next race';
  const odds = (t) => (nextMarket() ? +(2.6 + teams.indexOf(t) * 0.8).toFixed(1) : graph.quote(t));
  const saved = read('wallet', {});
  const wallet = {
    coins: Number.isInteger(saved.coins) ? saved.coins : 1000,
    bets: Array.isArray(saved.bets)
      ? saved.bets.filter((b) => teams.includes(b?.team) && Number.isInteger(b.coins))
      : [],
  };
  function rankings() {
    const table = period === 'Season' ? standings : allTime;
    const list = group === 'Teams' ? table.constructors : table.drivers;
    page.innerHTML =
      heading('Standings', '') +
      '<div class="marketBar standingsBar">' +
      tabs(['Teams', 'Drivers'], group, 'group') +
      tabs(['Season', 'All time'], period, 'period') +
      '</div>' +
      `<div class="ranking heading"><span>Pos</span><span>${group}</span><span>Starts</span><span>Wins</span><span>Podiums</span><span>Points</span></div>
      ${list.map((r) => `<button class="ranking" data-profile="${r.name}"><span>${r.pos}</span>${team(r.name)}<span>${r.starts}</span><span>${r.wins}</span><span>${r.podiums}</span><b>${r.points}</b></button>`).join('')}`;
  }
  function profile(name) {
    const r = [...standings.constructors, ...standings.drivers].find((v) => v.name === name);
    sheet(
      name,
      `<div class="facts"><label>Position<b>P${r.pos}</b></label><label>Wins<b>${r.wins}</b></label><label>Points<b>${r.points}</b></label></div>
      <h3>Race history</h3>${r.history.map((item) => `<button class="option" data-results="${item.race_id}">${clock(item.race_id)} PST <b>+${item.points} pts</b>${icon('arrow')}</button>`).join('')}`,
    );
  }
  function clock(id) {
    return id.slice(-4, -2) + ':' + id.slice(-2);
  }
  async function results(id) {
    const { results } = await calendar.get(id);
    sheet(
      clock(id) + ' PST · Results',
      `${trace(id)}<p>${results.laps} laps · ${results.type} circuit</p>` +
        results.rows
          .map(
            (r) =>
              `<div class="result"><span>${r.pos}</span>${team(r.car)}<span>${time(r.best)}</span><b>${r.points} pts</b></div>`,
          )
          .join(''),
    );
  }
  function markets() {
    if (!nextMarket()) graph.sample();
    page.innerHTML =
      heading('Markets', `<div class="balance">${wallet.coins} demo coins</div>`) +
      `<div class="marketBar">${tabs(['Current race', 'Next race'], market, 'market')}<span>${nextMarket() ? 'Skarholm · Round 6' : 'Classic · Round 5'}</span></div>
      <div class="marketBody">
        ${
          nextMarket()
            ? `<div><div class="chartTop"><h2>Skarholm</h2><small>Next race</small></div>
         <a class="trackArt" href="#schedule" data-next="true" aria-label="Preview Skarholm">${trace(schedule.races[5].race_id, true)}</a>
         <p>Mixed circuit · Qualifying at 15:30 PST</p></div>`
            : '<div class="chart"></div>'
        }
        <div><div class="chartTop"><h2>Race winner</h2><small>Demo odds</small></div>
        <div class="odds">${teams
          .map(
            (t) => `<button data-pick="${t}">${team(t)}
        ${nextMarket() ? '' : `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path stroke="${colors[t]}"/></svg><small></small>`}
        <b>${odds(t)}×</b><span>Predict ${icon('arrow')}</span></button>`,
          )
          .join('')}</div></div>
      </div>
      <h3>My predictions</h3>${
        wallet.bets.length
          ? wallet.bets
              .map(
                (b) =>
                  `<div class="option">${team(b.team)} <small>Round ${b.round === 5 ? 5 : 6} · ${Number(b.price) || (2.6 + teams.indexOf(b.team) * 0.8).toFixed(1)}×</small> ${b.coins} coins</div>`,
              )
              .join('') + '<button class="quiet" data-action="reset">Reset demo balance</button>'
          : '<p>Choose a team to place a prediction.</p>'
      }`;
    if (!nextMarket()) graph.render(page.querySelector('.chart'));
  }
  function bet(t) {
    const price = odds(t);
    if (!wallet.coins) return notify('Reset your demo balance to try another prediction.');
    sheet(
      t + ' to win',
      `<p>${price.toFixed(2)}× · ${wallet.coins} demo coins available</p>
      <form><label>Coins<input type="number" min="1" max="${wallet.coins}" value="${Math.min(wallet.coins, 50)}" required></label>
      <p id="return"></p><button class="primary">Place prediction</button></form>`,
    );
    const form = document.querySelector('dialog form'),
      amount = form.querySelector('input');
    form.oninput = () => {
      document.querySelector('#return').textContent =
        'Potential return · ' + Math.round(price * amount.value) + ' coins';
    };
    form.oninput();
    form.onsubmit = (e) => {
      e.preventDefault();
      wallet.coins -= Number(amount.value);
      wallet.bets.unshift({ team: t, coins: Number(amount.value), round: nextMarket() ? 6 : 5, price });
      save('wallet', wallet);
      document.querySelector('dialog').close();
      markets();
      notify('Prediction saved locally');
    };
  }

  const draft = {
    script: 'API = 3\n\ndef drive(state):\n    return {"line": 1.0}\n',
    downforce: 4,
    drag: 6,
    battery: 2,
    tyres: 6,
    weight: 3,
  };
  const stored = read('garage', {});
  for (const key of Object.keys(draft)) {
    if (typeof stored[key] === typeof draft[key]) draft[key] = stored[key];
  }
  function garage(tab = 'My script') {
    sheet(
      'My garage',
      tabs(['My script', 'Car setup'], tab, 'garage') +
        (tab === 'My script'
          ? `<p>${esc(S.auth.user || 'driver')}.py · API v3</p><textarea spellcheck="false" aria-label="Python script"></textarea>`
          : Object.keys(draft)
              .slice(1)
              .map(
                (k) =>
                  `<label class="slider">${k}<input type="range" min="0" max="10" data-key="${k}" value="${draft[k]}"><b>${draft[k]}</b></label>`,
              )
              .join('')) +
        '<p>Preview only. Drafts stay in this browser and do not change the simulation.</p><button class="primary" data-action="save">Save draft</button>',
    );
    const area = document.querySelector('dialog textarea');
    if (area) {
      area.value = draft.script;
      area.oninput = () => (draft.script = area.value);
      area.onkeydown = (e) => {
        if (e.key === 'Tab' && !e.shiftKey) {
          e.preventDefault();
          area.setRangeText('    ', area.selectionStart, area.selectionEnd, 'end');
          draft.script = area.value;
        }
      };
    }
    document.querySelectorAll('.slider input').forEach(
      (input) =>
        (input.oninput = () => {
          input.nextElementSibling.textContent = input.value;
          draft[input.dataset.key] = Number(input.value);
        }),
    );
  }
  return {
    update() {
      if (location.hash === '#schedule') calendar.update();
      if (location.hash === '#markets' && !nextMarket()) {
        const chart = page.querySelector('.chart');
        if (
          !chart ||
          chart.matches(':hover,:focus-within') ||
          document.querySelector('dialog[open],.odds:hover,.odds:focus-within')
        )
          return;
        graph.sample();
        graph.render(chart);
      }
    },
    show(key) {
      ({ standings: rankings, schedule: () => calendar.show(), markets })[key]();
    },
    handle(b) {
      const d = b.dataset;
      if (d.period) {
        period = d.period;
        rankings();
      }
      if (d.group) {
        group = d.group;
        rankings();
      }
      if (d.market) {
        market = d.market;
        markets();
      }
      calendar.handle(d);
      if (d.profile) profile(d.profile);
      if (d.garage || d.action === 'garage') garage(d.garage);
      if (d.results) results(d.results).catch(() => notify('Results unavailable'));
      if (d.pick) bet(d.pick);
      if (d.action === 'reset') {
        wallet.coins = 1000;
        wallet.bets = [];
        save('wallet', wallet);
        markets();
      }
      if (d.action === 'save') {
        save('garage', draft);
        notify('Draft saved locally');
        document.querySelector('dialog').close();
      }
    },
  };
}

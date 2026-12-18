import { icon, helmet, car } from './artwork.js';

// All edits in this design preview stay in the browser.
export function setupPages({ fixture, standings, allTime, schedule, colors, teams, sheet, notify, time }) {
  const page = document.querySelector('#page');
  const store = 'studio-';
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
  const heading = (title, controls) =>
    `<div class="pageTitle"><div><label>Season 01 · Simulation</label><h1>${title}</h1></div>${controls}</div>`;
  const team = (name) => `<strong>${helmet(colors[name.split('#')[0]])}${name}</strong>`;
  let period = 'Season',
    group = 'Teams',
    filter = 'All races';
  const saved = read('wallet', {});
  const wallet = {
    coins: Number.isInteger(saved.coins) ? saved.coins : 1000,
    bets: Array.isArray(saved.bets) ? saved.bets.filter(b => teams.includes(b?.team) && Number.isInteger(b.coins)) : [],
  };
  function rankings() {
    const table = period === 'Season' ? standings : allTime;
    const list = group === 'Teams' ? table.constructors : table.drivers;
    page.innerHTML =
      heading('Standings', tabs(['Season', 'All time'], period, 'period')) +
      tabs(['Teams', 'Drivers'], group, 'group') +
      `<div class="podium">${list
        .slice(0, 3)
        .map(
          (r) => `<button data-profile="${r.name}"><label>P0${r.pos}</label>
        ${car(colors[r.name.split('#')[0]], r.name.split('#')[1] || r.pos)}<div>${team(r.name)} <b>${r.points} pts</b></div></button>`,
        )
        .join('')}</div>
      <div class="ranking heading"><span>Pos</span><span>${group}</span><span>Starts</span><span>Wins</span><span>Podiums</span><span>Points</span></div>
      ${list.map((r) => `<button class="ranking" data-profile="${r.name}"><span>${r.pos}</span>${team(r.name)}<span>${r.starts}</span><span>${r.wins}</span><span>${r.podiums}</span><b>${r.points}</b></button>`).join('')}`;
  }
  function profile(name) {
    const r = [...standings.constructors, ...standings.drivers].find((v) => v.name === name);
    sheet(
      name,
      car(colors[name.split('#')[0]], name.split('#')[1] || 1) +
        `<div class="facts"><label>Position<b>P${r.pos}</b></label><label>Wins<b>${r.wins}</b></label><label>Points<b>${r.points}</b></label></div>
      <h3>Race history</h3>${r.history.map((item) => `<button class="option" data-results="${item.race_id}">${clock(item.race_id)} UTC <b>+${item.points} pts</b>${icon('arrow')}</button>`).join('')}`,
    );
  }
  function clock(id) {
    return id.slice(-4, -2) + ':' + id.slice(-2);
  }
  function calendar() {
    page.innerHTML =
      heading('Schedule', tabs(['All races', 'Upcoming', 'Results'], filter, 'filter')) +
      '<h3>Tuesday, December 1 · UTC</h3>' +
      schedule.races
        .map((r, i) => {
          const live = r.race_id === schedule.revealed,
            past = r.race_id < schedule.revealed;
          if ((filter === 'Results' && !past) || (filter === 'Upcoming' && (past || live))) return '';
          return `<div class="session ${live ? 'current' : ''}"><b>${clock(r.race_id)}</b><span>Round ${i + 1}</span>
          <strong>${r.type} Circuit</strong>${
            live
              ? '<a class="primary" href="#race">Watch ' + icon('arrow') + '</a>'
              : past
                ? `<button data-results="${r.race_id}">Results ${icon('arrow')}</button>`
                : `<button data-session="${i}">Details ${icon('arrow')}</button>`
          }</div>`;
        })
        .join('');
  }
  async function results(id) {
    const { results } = await fixture('results/' + id);
    sheet(
      clock(id) + ' · Results',
      `<p>${results.laps} laps · ${results.type} circuit</p>` +
        results.rows
          .map(
            (r) =>
              `<div class="result"><span>${r.pos}</span>${team(r.car)}<span>${time(r.best)}</span><b>${r.points} pts</b></div>`,
          )
          .join(''),
    );
  }
  function markets() {
    page.innerHTML =
      heading('Markets', `<div class="balance">${wallet.coins} demo coins</div>`) +
      '<h2>Which team will win the next race?</h2><p>Mixed Circuit · Round 6 · Local predictions only</p>' +
      `<div class="odds">${teams.map((t, i) => `<button data-pick="${t}">${team(t)}<b>${(2.6 + i * 0.8).toFixed(1)}×</b></button>`).join('')}</div>
      <h3>My predictions</h3>${
        wallet.bets.length
          ? wallet.bets.map((b) => `<div class="option">${team(b.team)}${b.coins} coins</div>`).join('') +
            '<button class="quiet" data-action="reset">Reset demo balance</button>'
          : '<p>Choose a team to place a prediction.</p>'
      }`;
  }
  function bet(t) {
    const odds = 2.6 + teams.indexOf(t) * 0.8;
    if (!wallet.coins) return notify('Reset your demo balance to try another prediction.');
    sheet(
      t + ' to win',
      `<p>${odds.toFixed(1)}× · ${wallet.coins} demo coins available</p>
      <form><label>Coins<input type="number" min="1" max="${wallet.coins}" value="${Math.min(wallet.coins, 50)}" required></label>
      <p id="return"></p><button class="primary">Place prediction</button></form>`,
    );
    const form = document.querySelector('dialog form'),
      amount = form.querySelector('input');
    form.oninput = () => {
      document.querySelector('#return').textContent =
        'Potential return · ' + Math.round(odds * amount.value) + ' coins';
    };
    form.oninput();
    form.onsubmit = (e) => {
      e.preventDefault();
      wallet.coins -= Number(amount.value);
      wallet.bets.unshift({ team: t, coins: Number(amount.value) });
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
          ? '<p>sid.py · API v3</p><textarea spellcheck="false" aria-label="Python script"></textarea>'
          : car(colors.sid, 1) +
            Object.keys(draft)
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
    show(key) {
      ({ standings: rankings, schedule: calendar, markets })[key]();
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
      if (d.filter) {
        filter = d.filter;
        calendar();
      }
      if (d.profile || d.action === 'profile') profile(d.profile || 'sid');
      if (d.garage || d.action === 'garage') garage(d.garage);
      if (d.results) results(d.results).catch(() => notify('Results unavailable'));
      if (d.session) {
        const r = schedule.races[d.session];
        sheet(
          'Round ' + (Number(d.session) + 1),
          `<h3>${r.type} circuit</h3><p>Track reveal · ${new Date(r.reveal_at * 1000).toISOString().slice(11, 16)} UTC</p><p>Qualifying · ${clock(r.race_id)} UTC</p>`,
        );
      }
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

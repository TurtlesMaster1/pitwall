import { S, local, on } from "../store.js";
import { api } from "../net.js";
import { esc } from "../fmt.js";

export function welcome(root) {
  const box = document.createElement("aside");
  box.className = "grid-invite";
  root.append(box);
  let hidden = false;
  const paint = async () => {
    const user = S.auth.user;
    box.hidden = hidden || (!user && !!S.auth.token);
    if (box.hidden) return;
    const close = '<button aria-label="Dismiss" class="dismiss">×</button>';
    const draft = !!local.get("pw_guest_lab");
    box.classList.toggle("recap", !!user);
    if (!user) {
      box.innerHTML = `${close}<h2>Every car runs <br>on code<span>.</span></h2>
        <p>Program a Python driver and race other teams around the clock.</p>
        <a class="launch" href="/garage?build">${draft ? "Resume your driver" : "Build your first driver"} <b>↗</b></a>
        <small>Get racing in 60 seconds. No coding experience required.</small>
        <a class="expert" href="/garage?python">&lt;/&gt; &nbsp; Open Python editor</a>`;
      return;
    }
    box.innerHTML = `${close}<h2>${esc(user)}</h2><div data-summary>Ready for the next qualifying?</div>
      <div class="lab-row"><a href="/garage">Garage →</a><a href="/schedule">Next race →</a></div>`;
    if (S.sample) return;
    try {
      const {teams} = await api("/api/divisions");
      const tier = teams?.[user];
      if (![1, 2, 3].includes(tier)) return;
      const path = ["", "", "/race-b", "/f3"][tier];
      const d = await api("/api" + path + "/standings?era=v3");
      if (user !== S.auth.user || !box.isConnected || hidden) return;
      const drivers = d.drivers || [];
      const mine = drivers.find(c => c.name === user + "#1");
      const last = mine?.history.at(-1);
      if (!last) return;
      const key = "pw_last_gp_" + user + tier;
      const previous = mine.history.findIndex(r => r.race_id === local.get(key));
      const recent = previous < 0 ? [] : mine.history.slice(previous + 1);
      const rival = drivers.find(c => c.pos === (mine.pos === 1 ? 2 : mine.pos - 1) && !c.name.startsWith(user+"#"));
      const results = new Map(mine.history.map((r,i) => [r.race_id, mine.finishes[i]]));
      const common = rival?.history.flatMap((r,i) => results.has(r.race_id) ? [results.get(r.race_id) < rival.finishes[i]] : []);
      box.querySelector("[data-summary]").innerHTML = `<a href="/race/${encodeURIComponent(last.race_id)}">F${tier} · Last finish P${mine.finishes.at(-1)} · ${last.points} pts</a>
        ${recent.length ? `<p>Since your last visit · ${recent.length} ${recent.length===1?"start":"starts"}, ${recent.reduce((s,x) => s+x.points,0)} pts</p>` : ""}
        ${common?.length ? `<p>Season vs ${esc(rival.name)} &nbsp; ${common.filter(Boolean).length}–${common.filter(x=>!x).length}</p>` : ""}`;
      local.set(key, last.race_id);
    } catch { /* Keep the Garage and schedule accessible during outages. */ }
  };
  box.onclick = e => { if (e.target.closest(".dismiss")) hidden = box.hidden = true; };
  paint();
  return on("auth", paint);
}

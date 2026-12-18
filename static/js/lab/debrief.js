import { esc, lap } from "../fmt.js";

// Results are authoritative. Do not infer braking or incidents from gaps.
export function debrief(user, divisions) {
  if (!user) return "";
  const division = divisions.findIndex(([r])=>r?.rows?.some(x=>x.owner===user));
  if (division < 0) return "";
  const [result, qualifying] = divisions[division];
  const rows = result.rows;
  const me = rows.find(x=>x.owner===user);
  const start = qualifying?.grid?.find(g=>g.car===me.car)?.pos;
  const rival = rows.find(x=>x.pos===me.pos-1) || rows.find(x=>x.pos===me.pos+1);
  const comparisons = [];
  if (start) comparisons.push(`Grid P${start} · ${Math.abs(start-me.pos)} places ${start>=me.pos?"gained":"lost"}`);
  if (me.best) comparisons.push("Best lap " + lap(me.best));
  if (me.penalty) comparisons.push(me.penalty+" s in penalties");
  let next = "Try a new line against three cars in the Classic sprint.";
  if (rival && me.best && rival.best) {
    const diff = me.best - rival.best;
    comparisons.push(`Best lap ${diff>0?"+":""}${diff.toFixed(3)} s vs ${esc(rival.car)}`);
    if (diff>0) next="Test corner speed through linked turns on Classic.";
    if (diff<0 && me.pos>rival.pos) next="Your best lap was faster. Compare stops and penalties before changing pace.";
  }
  if (me.penalty) next="Check the race control log and review your track limits and pit logic.";
  return `<section class="gp-review"><div class="finish ${me.pos===1?"win":""}">
    <strong>F${division+1} / ${me.classified?"P"+me.pos:"Unclassified"}</strong>
    <b>${esc(me.car)} · ${me.points} pts</b><span>${comparisons.join(" · ")}</span></div>
    <div class="lab-row">${next}<a href="/garage">Edit driver</a>
    <a href="/test?course=${me.best>rival?.best?"sector":"sprint"}">Private test →</a></div></section>`;
}

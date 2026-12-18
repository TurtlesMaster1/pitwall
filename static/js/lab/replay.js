import { esc } from "../fmt.js";

export const time = row => row?.splits.length === 3 ? row.splits[2] : Infinity;
const fmt = t => Number.isFinite(t) ? t.toFixed(3) : "DNF";
const delta = d => (d > 0 ? "+" : "") + d.toFixed(3);
const split = (r,i) => r.splits[i] - (r.splits[i-1] || 0);
const colors = { Apex:"#ffcd58", Volt:"#61e9e1", Orbit:"#c992ff", Ghost:"#d3dfed" };

function advice(me, ref, tune) {
  if (!Number.isFinite(time(me))) return "Time limit reached. Check drive() for throttle, steering and brake commands.";
  if (!isFinite(time(ref))) return "Your driver finished. Compare the next run against this time.";
  const diff = me.splits.map((_,i) => split(me,i) - split(ref,i));
  const i = diff.indexOf(Math.max(...diff));
  const best = diff.indexOf(Math.min(...diff));
  if (diff.every(x => !x)) return "All three splits matched. Change one setting, then compare again.";
  const sample = row => row.trace.filter(t => t[0] <= row.splits[i] && t[0] >= (row.splits[i-1] || 0));
  const low = row => Math.round(Math.min(...sample(row).map(t => t[5])));
  const gain = diff[best] < 0 ? `S${best+1} gained ${fmt(-diff[best])} s. ` : "";
  if (diff[i] <= 0) return gain + "No slower splits. Try braking 10 m later and watch for slides.";
  const tip = sample(me).some(t=>t[9]) ? "Try a lower corner speed or earlier braking." :
    low(me) < low(ref) ? (tune ? "Try raising Corner speed." : "Check target_speed through the bend.") :
    "Compare the line and throttle trace.";
  return gain + `S${i+1} lost ${fmt(diff[i])} s. Minimum speed ${low(me)} vs ${low(ref)} km/h. ${tip}`;
}

// Interpolate the recorded 10 Hz poses. No physics runs during playback.
function pose(trace, t) {
  const i = Math.min(trace.length - 1, Math.floor(t * 10));
  const a = trace[i], b = trace[i+1];
  if (!b) return a;
  const u = Math.min(1, (t - a[0]) / (b[0] - a[0]));
  return a.map((x,j) => x + (b[j]-x) * u);
}

export function replay(host, result, previous, pb, color, tune, signal) {
  const {rows, road, gates, start} = result;
  const me = rows.find(r => r.name === "You");
  const order = [...rows].sort((a,b) => time(a) - time(b));
  const rival = order.find(r => r !== me);
  const ref = previous && isFinite(time(previous)) ? previous : rival;
  const refName = ref === previous ? "Last run" : ref.name;
  const rank = order.filter(r=>time(r)<time(me)).length+1;
  const won = time(me) < time(rival);
  const finished = isFinite(time(me));
  const cars = [...rows.filter(r=>r!==me), ...(previous ? [{...previous,name:"Ghost"}] : []), me];
  const duration = Math.max(...rows.map(r=>r.trace.at(-1)[0]));
  const refColor = ref === previous ? colors.Ghost : colors[ref.name];
  host.innerHTML = `<div class="finish ${won ? "win":""}">
    <strong>${!finished ? "DNF" : won ? "Victory" : "P"+rank}</strong>
    <b>${fmt(time(me))}${finished ? " s":""}</b>
    <span>${pb ? "Personal best" : ""} ${finished && isFinite(time(ref)) ? delta(time(me)-time(ref))+" vs "+refName : ""}</span></div>
    <div class="film"><canvas aria-label="Overhead replay of recorded positions"></canvas>
      <div class="speed"></div><div class="clock"></div></div>
    <div class="transport"><button class="btn btn--sm" data-play>Pause</button>
      <input aria-label="Replay position" type="range" min="0" max="${duration}" step=".01" value="0">
      <select aria-label="Replay speed"><option>1</option><option selected>2</option><option>4</option></select>×</div>
    <div class="classification">${order.map(r=>`<span style="--paint:${r===me ? color : colors[r.name]}">${r.name} ${fmt(time(r))}</span>`).join("")}${previous ? '<span style="--paint:#d3dfed">Last run · ghost</span>':""}</div>
    ${rows.length===4 ? `<div class="moves">Start P2 · Finish ${finished?"P"+rank:"DNF"} · ${me.collisions} contacts</div>` : ""}
    <p class="finding">${advice(me, ref, tune)}</p>
    <table class="splits"><thead><tr><th>Split</th><th>You</th><th>${refName}</th><th>Delta (s)</th></tr></thead>
      <tbody>${gates.map((g,i)=>{
        const d = split(me,i)-split(ref,i);
        return `<tr><th><button data-seek="${i}">▶ S${i+1} · ${g} m</button></th><td>${fmt(split(me,i))}</td><td>${fmt(split(ref,i))}</td><td class="${d<0?"ahead":d>0?"behind":""}">${isFinite(d)?delta(d):"—"}</td></tr>`;
      }).join("")}</tbody></table>
    <details ${me.log ? "open":""}><summary>Speed trace &amp; Python output</summary>
    <div class="lab-row">Speed by distance · You / ${refName} · ${me.collisions} contacts</div>
    <div>First brake · ${[me,ref].map(r=>{const f=r.trace.find(t=>t[6]>.05);return f?Math.round(f[1])+" m":"—";}).join(" / ")}</div>
    <svg viewBox="0 0 600 90" role="img" aria-label="Speed by distance in km/h">${[ref,me].map(r=>`<polyline stroke="${r===me?color:refColor}" stroke-width="2" fill="none" points="${r.trace.map(t=>[(t[1]-start)*600/(gates[2]-start),89-t[5]*.28].join(",")).join(" ")}"/>`).join("")}</svg>
    <pre>${esc(me.log || "No print() output.")}</pre></details>`;
  const $ = s => host.querySelector(s);
  const canvas = $("canvas"), ctx = canvas.getContext("2d");
  const slider = $("input"), play = $("[data-play]");
  const track = new Path2D();
  road.forEach(([x,y])=>track.lineTo(x,-y));
  const car = new Image();
  car.src = "/assets/car_nova_top.png";
  let t = 0, frame, last, playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  function draw() {
    const main = pose(me.trace,t);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const scale = Math.min(w/98,h/47);
    const ratio = Math.min(devicePixelRatio,2);
    if (canvas.width !== Math.floor(w*ratio) || canvas.height !== Math.floor(h*ratio)) {
      canvas.width = w*ratio; canvas.height = h*ratio;
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.save();
    ctx.translate(w*.36,h*.53);
    ctx.scale(scale,scale);
    ctx.rotate(main[4]);
    ctx.translate(-main[2],main[3]);
    for (const [width,ink,dash] of [[37,"#1e322f"],[23,"#273836"],[18,"#cfd5cd"],[18,"#ca3644",[4,4]],[15,"#393c43"],[14.6,"#ddd"],[14.3,"#34373d"],[.08,"#a5a8af",[2,3]]]) {
      ctx.setLineDash(dash||[]); ctx.strokeStyle=ink; ctx.lineWidth=width; ctx.stroke(track);
    }
    for (const gate of gates) {
      const [x,y,a] = road[Math.round((gate-start+25)/4)];
      ctx.save(); ctx.translate(x,-y); ctx.rotate(-a);
      for(let k=0;k<24;k++) {
        ctx.fillStyle = k%2 ? "#ddd" : "#151619";
        ctx.fillRect(0,-7.5+k*.625,.625,.625);
      }
      ctx.restore();
    }
    const labels = [];
    for (const r of cars) {
      const p = pose(r.trace,t);
      ctx.save(); ctx.translate(p[2],-p[3]);
      const paint = r===me ? color : colors[r.name];
      ctx.fillStyle = paint;
      if (r.name === "Ghost") ctx.globalAlpha=.55;
      ctx.rotate(-p[4]);
      if (car.naturalWidth) ctx.drawImage(car,-5,-.92,10,1.84);
      ctx.fillRect(-2,-.38,3.6,.76);
      ctx.fillRect(-2.65,-.92,.38,1.84);
      ctx.rotate(p[4]-main[4]);
      ctx.font = "bold "+(12/scale)+"px system-ui";
      ctx.textAlign="center";
      const dx = (p[2]-main[2])*Math.cos(main[4])+(p[3]-main[3])*Math.sin(main[4]);
      const dy = (p[2]-main[2])*Math.sin(main[4])-(p[3]-main[3])*Math.cos(main[4]);
      let y = r===me ? -4 : 4.5;
      while (labels.some(([x,h]) => Math.abs(dx-x)*scale<42 && Math.abs(dy+y-h)*scale<14)) y += (r===me?-16:16)/scale;
      labels.push([dx,y+dy]);
      ctx.fillText(r.name,0,y);
      ctx.restore();
    }
    ctx.restore();
    $(".speed").textContent = Math.round(main[5])+" km/h  ·  "+(main[6]>.05 ? "Brake "+Math.round(main[6]*100) : "Throttle "+Math.round(main[7]*100))+"%  ·  "+Math.round(main[8])+" kW";
    $(".clock").textContent = fmt(t)+" s";
    slider.value = t;
    play.textContent = playing ? "Pause" : t>=duration ? "Replay" : "Play";
  }
  function step(now) {
    if (last) t = Math.min(duration,t+(now-last)/1000*Number($("select").value));
    last = now;
    if (t>=duration) playing=false;
    draw();
    if (playing) frame=requestAnimationFrame(step);
  }
  function seek(pos, run) {
    cancelAnimationFrame(frame);
    t=pos; playing=run; last=0;
    step(0);
  }
  slider.oninput=()=>seek(Number(slider.value),false);
  play.onclick=()=>seek(t>=duration?0:t,!playing);
  host.querySelectorAll("[data-seek]").forEach(b=>b.onclick=()=>seek(me.splits[b.dataset.seek-1]||0,true));
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  signal.addEventListener("abort",()=>{cancelAnimationFrame(frame);observer.disconnect();},{once:true});
  step(0);
}

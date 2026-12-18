import { S, local, on } from "../store.js";
import { api } from "../net.js";
import { navigate } from "../router.js";
import { openLogin } from "../ui/account.js";
import { toast } from "../ui/components.js";
import { driver, settings } from "./driver.js";
import { runTest } from "./sandbox.js";
import { editor } from "./editor.js";
import { replay, time } from "./replay.js";

const courses = {
  bend: ["First bend", "Beat Apex’s ghost over 400 m. Change Corner speed and run again."],
  sector: ["Linked turns", "900 m against Apex. Use Tight bends to slow down only when curvature exceeds 0.012."],
  sprint: ["Rookie sprint", "Start P2 in a four-car race. Try a different line to pass on the straight."],
};
const guestKey = "pw_guest_lab";
let memory, traces = {};
on("auth", () => { traces = {}; });
const key = user => "pw_lab_" + user;
function read(user) {
  try { return JSON.parse(user ? sessionStorage.getItem(key(user)) : local.get(guestKey)); }
  catch { return null; }
}

export function mount(el, params, query) {
  const root = document.createElement("main");
  root.className = "lab";
  el.append(root);
  root.innerHTML = '<p role="status">Opening Garage…</p>';
  const life = new AbortController();
  let clean, owner;
  const off = on("auth", () => {
    if (owner === undefined || owner === S.auth.user) return;
    if (!S.auth.user) navigate("/garage",{replace:true});
  });
  async function open() {
    await S.accountReady;
    if (life.signal.aborted) return;
    owner=S.auth.user;
    if (!owner && S.auth.token) throw Error("Couldn’t verify your session. Reconnect and retry.");
    const guest = read(null) || memory;
    let draft = owner ? read(owner) : guest;
    let live = null;
    if (owner) {
      try { live = (await api("/api/my/bot")).code; }
      catch (error) {
        if (!draft) throw error;
        live = undefined; // A local draft can still run. Deployment rechecks the server.
      }
      if (life.signal.aborted || owner!==S.auth.user) return;
      if (!draft && !live && guest) draft=structuredClone(guest);
    }
    draft ??= {code:live ?? driver(), mode:"tune", history:[], best:{}, team:owner||"Nova Racing", name:"Rookie", number:"01", color:"#fc203e"};
    clean = workspace(root, query, draft, guest, owner, live, life.signal);
  }
  open().catch(error=>{
    root.innerHTML='<p role="alert"></p><button class="btn">Retry</button>';
    root.querySelector("p").textContent=error.message;
    root.querySelector("button").onclick=()=>navigate(location.pathname+location.search,{replace:true});
  });
  return ()=>{life.abort();off();clean?.();};
}

function workspace(root, query, draft, guest, owner, live, signal) {
  const $ = s=>root.querySelector(s);
  root.innerHTML = `<header class="lab-row"><h1>Garage</h1><span data-saved></span>
    <button class="btn" data-deploy>${owner?"Deploy to race":"Create team"}</button></header>
    <div class="benches"><section class="workbench"></section>
    <section class="pit">
      <div class="lab-row trial-bar"><select aria-label="Scenario">${Object.entries(courses).map(([k,[name]])=>`<option value="${k}">${name}</option>`).join("")}</select>
      <button class="launch" data-run>Run test ▸</button></div>
      <p class="brief"></p><div class="lab-row conditions"><span>Classic · Private test · House bots</span><button data-share>Copy challenge</button></div>
      <div class="wind"><canvas tabindex="0" aria-label="NOVA preview. Drag to orbit."></canvas>
        <div class="wind__label"><strong></strong><span></span></div>
        <div class="wind__controls"><span>Loading NOVA…</span><button data-air aria-pressed="true">Airflow</button><button data-reset aria-label="Reset view">↺</button></div></div>
      <div role="status" class="feedback"></div>
      <div class="report" hidden></div>
      <div class="lab-row report-actions"><button data-car hidden>View car</button><button data-best hidden></button><button data-next hidden></button></div>
      <details class="identity"><summary>Team &amp; paint</summary>
        <div class="lab-row">${[["team","Team",24],["name","Driver",18],["number","Number",3],["color","Paint",7]].map(([k,n,max])=>`<label>${n}<input class="input" name="${k}" type="${k==="color"?"color":"text"}" maxlength="${max}"></label>`).join("")}</div>
        <p>Local identity for tests. ${owner?'<a href="/livery.html">Edit race livery ↗</a>':"Race numbers and names follow your account."}</p>
      </details>
      <div class="lab-row links"><a href="/practice">Shared practice ↗</a><a href="/schedule">Competition schedule →</a></div>
    </section></div>`;
  const course=$(".trial-bar select"), run=$("[data-run]"), status=$(".feedback"), report=$(".report"), wind=$(".wind");
  const best=$("[data-best]"), next=$("[data-next]"), car=$("[data-car]");
  const previous = traces, reports = {};
  let preview, playback, test, ed;
  const selected = query.get("course") || draft.course;
  course.value = Object.hasOwn(courses,selected) ? selected : "bend";
  function save() {
    try {
      const json=JSON.stringify(draft);
      if (owner) sessionStorage.setItem(key(owner),json);
      else { memory=draft; localStorage.setItem(guestKey,json); }
      $("[data-saved]").textContent=owner ? "Draft saved in this tab" : "Guest · Saved on this device";
    } catch { $("[data-saved]").textContent="Storage full or blocked · Save .py before leaving"; }
    if (!report.hidden && !test) status.textContent = draft.code!==reports[course.value]?.code ? "Driver changed. Run again to compare." : "";
  }
  function versions() {
    ed?.versions([...(live!=null?[["Current race script",live]]:[]), ...(owner && guest?[["Guest driver",guest.code]]:[])]);
  }
  function snapshot(label="Snapshot", code=draft.code) {
    draft.history=[{label:label+" · "+new Date().toLocaleTimeString(),code},...draft.history.filter(h=>h.code!==code)].slice(0,8);
    versions();save();
  }
  ed=editor($(".workbench"),draft,save,()=>{if(!test) start();},()=>{snapshot();toast("Snapshot saved");},query.has("python"));
  versions();
  if (query.has("team")) {
    $(".identity").open=true;
    $(".identity").scrollIntoView({block:"center"});
  }
  const identity=()=>{
    $(".wind__label strong").textContent=draft.team;
    $(".wind__label span").textContent="#"+draft.number+"  /  "+draft.name;
    preview?.update();
  };
  for (const input of root.querySelectorAll(".identity input")) {
    input.value=draft[input.name];
    input.oninput=()=>{draft[input.name]=input.value;identity();save();};
  }
  identity();
  import("../three/tunnel.js").then(m=>m.tunnel($(".wind canvas"),signal,true,()=>"balanced",()=>draft.color)).then(view=>{
    if (!view) return;
    if (signal.aborted) return view.dispose();
    preview=view;
    wind.classList.add("ready");
    $(".wind__controls span").textContent="Drag to orbit";
  }).catch(()=>{$(".wind__controls span").textContent="NOVA · Preview unavailable";});
  function showCar() {
    playback?.abort();
    wind.hidden=false;
    report.hidden=car.hidden=next.hidden=true;
  }
  function scenario() {
    showCar();
    const id=course.value;
    draft.course=id;
    $(".brief").textContent=courses[id][1];
    const pb=draft.best[id];
    best.hidden=!pb;
    if (pb) best.textContent="Restore best · "+pb.time.toFixed(3)+" s";
    status.textContent="";
    run.textContent=previous[id]?"Rematch ▸":"Run test ▸";
    save();
  }
  course.onchange=scenario;
  scenario();
  best.onclick=()=>ed.replace(draft.best[course.value].code);
  car.onclick=showCar;
  next.onclick=()=>{course.value=course.value==="bend"?"sector":"sprint";scenario();start();};
  $("[data-share]").onclick=async()=>{
    const url=location.origin+"/test?course="+course.value;
    try { await navigator.clipboard.writeText(url); toast("Challenge link copied · no code shared"); }
    catch { prompt("Copy challenge link",url); }
  };
  async function start() {
    if (test) return test.abort();
    const id=course.value, code=draft.code;
    test=new AbortController();
    run.textContent="Cancel";
    course.disabled=next.disabled=true;
    status.classList.remove("error");
    try {
      const result=await runTest(id, code, test.signal, text=>status.textContent=text);
      if (signal.aborted || test.signal.aborted) return;
      const me=result.rows.find(r=>r.name==="You");
      const record=time(me)<(draft.best[id]?.time??Infinity);
      const improved=record && !!draft.best[id];
      if (record) draft.best[id]={time:time(me),code};
      reports[id]={code};
      scenario();
      report.hidden=car.hidden=false;
      wind.hidden=true;
      playback=new AbortController();
      replay(report,result,previous[id],improved,draft.color,settings(code),playback.signal);
      previous[id]=me;
      status.textContent=code===draft.code ? "" : "Driver changed. Run again to compare.";
      snapshot(courses[id][0]+(isFinite(time(me))?" · "+time(me).toFixed(3)+" s":" · DNF"),code);
      if (id!=="sprint") {
        next.hidden=false;
        next.textContent=id==="bend"?"Linked turns →":"Race 3 bots →";
      }
      if (matchMedia("(max-width:800px)").matches) $(".pit").scrollIntoView({block:"start"});
    } catch (error) {
      status.classList.add("error");
      if (!test.signal.aborted) showCar();
      status.textContent=test.signal.aborted ? "Test cancelled." :
        error.message.includes("fetch") ? "Python download failed. Check your connection and run again." : error.message;
    } finally {
      test=null;
      course.disabled=next.disabled=false;
      run.textContent=previous[id]?"Rematch ▸":"Run test ▸";
    }
  }
  run.onclick=start;
  const mobile = document.createElement("button");
  mobile.className="launch pocket-run";
  mobile.textContent="Test changes ▸";
  mobile.onclick=()=>{ if (!test) start(); $(".pit").scrollIntoView({block:"start"}); };
  $(".workbench").append(mobile);
  $("[data-deploy]").onclick=async e=>{
    if (!owner) return openLogin(true);
    if (S.auth.user!==owner) return;
    const button=e.currentTarget;
    const code=draft.code;
    button.disabled=true;
    try {
      const current=(await api("/api/my/bot")).code;
      if (signal.aborted || S.auth.user!==owner) return;
      if (current!==live) { live=current;versions();throw Error("Race script changed. Review Current race script under Load version before deploying."); }
      if (!confirm(current==null?"Enter this driver for the next qualifying?":"Replace your race script? Running cars can switch immediately.")) return;
      const result=await api("/api/my/bot",{code,create_only:current==null});
      if (signal.aborted) return;
      live=code;snapshot("Race entry",code);
      toast(result.queued?"Entered for next qualifying":"Race driver deployed");
    } catch (error) { status.textContent=error.message;status.classList.add("error"); }
    finally { button.disabled=false; }
  };
  if (query.has("build") || location.pathname==="/test") start();
  return ()=>{test?.abort();playback?.abort();preview?.dispose();ed.dispose();};
}

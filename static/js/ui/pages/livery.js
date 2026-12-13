// /livery : the livery designer. Put paint, patterns, shapes, text and your own images on a 3-D PITWALL car, then Save:
// the design is baked into the usual 1024 x 1024 livery PNG (js/three/livery.js layout, uploaded through POST /api/my/livery)
// and kept as editable JSON next to it (/api/my/livery/design), so you can come back and carry on.
// The race and every viewer just use the PNG: this page is the only place that does any work for it.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { S, on, myCars } from "../../store.js";
import { api } from "../../net.js";
import { toast, toastErr } from "../components.js";
import { esc } from "../../fmt.js";
import { LIV, prepTexture, carModel, buildTemplate } from "../../three/livery.js";
import { novaPreviewMats, liveryFit } from "../../three/nova.js";
import * as D from "../../three/livery_design.js";

const CSS_ID = "lvg-css";
const isPaintable = (n) => n === "F1_Livery" || n.startsWith("LIVW_");
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const SWATCHES = ["#ffffff", "#111111", "#e10600", "#ff8700", "#ffd60a", "#1fbf6a", "#00b7ff", "#1d4ed8", "#8b5cf6", "#ff4fa3"];

export async function mount(el) {
  if (!document.getElementById(CSS_ID)) document.head.append(Object.assign(document.createElement("link"), { id: CSS_ID, rel: "stylesheet", href: "/css/livery.css" }));
  document.title = "PITWALL · livery designer";
  const root = document.createElement("div"); root.className = "lvg"; el.append(root);
  let teardown = null, dead = false;
  const start = () => {
    teardown?.(); teardown = null; root.innerHTML = "";
    if (!S.auth.user) {
      root.innerHTML = `<div class="lvg__gate glass"><h1>Livery designer</h1><p class="muted">Log in to paint your car. Your design is saved to your team and shows on your cars in every race.</p><button class="btn btn--primary" data-login>Log in or sign up</button></div>`;
      root.querySelector("[data-login]").addEventListener("click", async () => (await import("../account.js")).openLogin(true));
      return;
    }
    designer(root).then((t) => { if (dead) t(); else teardown = t; }).catch((e) => { root.innerHTML = `<div class="lvg__gate glass"><h1>Livery designer</h1><p class="err">${esc(e.message || e)}</p></div>`; });
  };
  const off = on("auth", () => { if (!dead && !!root.querySelector(".lvg__gate") === !!S.auth.user) start(); });
  start();
  return () => { dead = true; if (typeof off === "function") off(); teardown?.(); root.remove(); document.title = "PITWALL · bot racing"; };
}

async function designer(root) {
  const color0 = myCars()[0]?.color || S.teamColors?.[S.auth.user] || "#c8ccd2";
  root.innerHTML = `
  <div class="lvg__stage"><canvas class="lvg__gl" aria-label="Your car in 3-D: drag to turn, drag a decal to move it, scroll to zoom"></canvas>
    <div class="lvg__load muted">Loading the car…</div>
    <div class="lvg__views glass pills" role="group" aria-label="View">
      <button data-v="front">Front</button><button data-v="left">Left</button><button data-v="right">Right</button><button data-v="rear">Rear</button><button data-v="top">Top</button>
      <label class="lvg__team" title="Preview team colour: the colour your car shows wherever the livery is left clear"><input type="color" data-team value="${esc(color0)}"><span>Team</span></label>
    </div>
    <div class="lvg__bar glass">
      <span class="lvg__status" data-status></span>
      <button class="btn btn--sm" data-undo title="Undo (Ctrl+Z)">Undo</button><button class="btn btn--sm" data-redo title="Redo (Ctrl+Y)">Redo</button>
      <button class="btn btn--ghost btn--sm" data-revert title="Go back to what is saved">Revert</button>
      <button class="btn btn--primary btn--sm" data-save>Save livery</button>
    </div>
  </div>
  <aside class="lvg__panel glass" aria-label="Livery tools">
    <div class="lvg__h"><h2>Livery</h2><span class="chip chip--ghost" data-count>0 / ${D.MAX_DECALS}</span></div>
    <p class="lvg__note" data-note hidden></p>
    <div class="lvg__tabs" role="tablist"><button role="tab" data-t="paint" aria-selected="true">Paint</button><button role="tab" data-t="decals" aria-selected="false">Decals</button></div>
    <div class="lvg__tab" data-tab="paint">
      <div class="lvg__grp"><b>Body</b>
        <div class="lvg__opts"><button class="lvg__opt" data-base="team">Team colour</button><button class="lvg__opt" data-base="solid">Solid colour</button></div>
        <div class="lvg__sw" data-sw="base"></div>
      </div>
      <div class="lvg__grp"><b>Pattern</b>
        <div class="lvg__opts" data-pats></div>
        <div data-patcfg>
          <div class="lvg__two"><label>Colour<input type="color" data-pc></label><label data-pc2w>Second colour<input type="color" data-pc2></label></div>
          <label class="lvg__f">Size <output data-o-pa></output><input type="range" data-pa min="10" max="100" step="1"></label>
        </div>
      </div>
      <p class="lvg__tip">Sides, engine cover, nose and wings are all painted: what you see on the car is what gets saved.</p>
    </div>
    <div class="lvg__tab" data-tab="decals" hidden>
      <div class="lvg__grp"><b>Add</b>
        <div class="lvg__shapes" data-shapes></div>
        <div class="lvg__row2"><button class="btn btn--sm" data-add-text>Add text</button><button class="btn btn--sm" data-add-img>Add image</button></div>
        <input type="file" data-file accept="image/png,image/jpeg,image/webp" hidden>
      </div>
      <div class="lvg__list" data-list role="listbox" aria-label="Decals, top one first"></div>
      <div class="lvg__props" data-props hidden>
        <div data-p-color class="lvg__colorrow"><span>Colour</span><div class="lvg__sw" data-sw="decal"></div></div>
        <label class="lvg__f" data-p-textw>Text<input class="input" data-text maxlength="${D.MAX_TEXT}" spellcheck="false"></label>
        <label class="lvg__f" data-p-fontw>Font<select class="input" data-font>${D.FONTS.map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select></label>
        <label class="lvg__f" data-p-w>Width <output data-o-w></output><input type="range" data-w min="3" max="250"></label>
        <label class="lvg__f" data-p-h>Height <output data-o-h></output><input type="range" data-h min="2" max="250"></label>
        <label class="lvg__f">Rotation <output data-o-r></output><input type="range" data-r min="-180" max="180"></label>
        <label class="lvg__f">Opacity <output data-o-o></output><input type="range" data-o min="5" max="100"></label>
        <div class="lvg__chk"><label><input type="checkbox" data-m> Also on the other side of the car</label><label data-p-flipw><input type="checkbox" data-f> Flip</label></div>
        <div class="lvg__row2"><button class="btn btn--sm" data-fwd title="Bring forward ( ] )">Forward</button><button class="btn btn--sm" data-back title="Send back ( [ )">Back</button><button class="btn btn--sm" data-dup title="Duplicate (Ctrl+D)">Duplicate</button><button class="btn btn--sm" data-del title="Delete (Del)">Delete</button></div>
      </div>
      <p class="lvg__tip">Drag a decal on the car to move it, anywhere: it follows the bodywork. Shift + scroll resizes it, Q / E turn it, arrow keys nudge it.</p>
    </div>
    <details class="lvg__adv"><summary>Advanced: paint it yourself</summary>
      <p class="lvg__tip">Prefer an image editor? Download the template, paint inside the outlines and upload the PNG. An uploaded PNG replaces this design's result.</p>
      <div class="lvg__row2"><button class="btn btn--sm" data-tpl>Download template</button><button class="btn btn--sm" data-upload>Upload a PNG…</button></div>
      <div class="lvg__row2"><button class="btn btn--ghost btn--sm" data-clear>Clear design</button><button class="btn btn--ghost btn--sm" data-remove hidden>Remove livery</button></div>
    </details>
  </aside>`;
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)];
  const canvas = $(".lvg__gl");

  // ------------------------------------------------------------ state
  let design = D.defaultDesign(), sel = -1, dirty = false, saving = false, alive = true, hasLivery = false;
  const imgs = new Map();
  let undo = [], redo = [], lastKey = "", lastT = 0, dragSeq = 0;
  const snap = () => JSON.stringify({ design, sel });
  const status = (msg, cls = "") => { const s = $("[data-status]"); s.textContent = msg; s.className = "lvg__status " + cls; };
  const note = (html) => { const n = $("[data-note]"); n.hidden = !html; n.innerHTML = html || ""; };

  // ------------------------------------------------------------ the 3-D view
  const [parts] = await Promise.all([carModel(), document.fonts?.load('italic 900 20px "Titillium Web"').catch(() => {})]);
  if (!alive) return () => {};
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  R.setPixelRatio(Math.min(2, devicePixelRatio || 1)); R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
  R.setClearColor(0x0d1118, 1);
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(R), env = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); scene.environment = env;
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(4, 8, 5); scene.add(sun);
  const cam = new THREE.PerspectiveCamera(28, 2, 0.1, 100);
  const sheet = Object.assign(document.createElement("canvas"), { width: LIV.size, height: LIV.size });
  const sctx = sheet.getContext("2d");
  const tex = prepTexture(new THREE.CanvasTexture(sheet));
  let teamColor = color0, matOf = novaPreviewMats(teamColor, tex);
  const car = new THREE.Group(); scene.add(car);
  const meshes = parts.map((p) => { const m = new THREE.Mesh(p.g, matOf(p)); m.userData.p = p; m.userData.paintable = isPaintable(p.name); car.add(m); return m; });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }));
  ground.rotation.x = -Math.PI / 2; ground.scale.set(3.1, 1.35, 1); ground.position.set(-0.1, 0.002, 0); car.add(ground);
  const retint = () => { matOf = novaPreviewMats(teamColor, tex); for (const m of meshes) m.material = matOf(m.userData.p); need(); };

  let view = { yaw: 0.9, pitch: 0.3, dist: 8.4 }, goal = null, needRender = true, needPaint = true, raf = 0;
  const need = () => { needRender = true; if (!raf) raf = requestAnimationFrame(frame); };
  const repaint = () => { needPaint = true; need(); };
  const fitDist = () => Math.max(5.6, 3.3 / (Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect));
  const TARGET = new THREE.Vector3(-0.1, 0.45, 0);
  function frame() {
    raf = 0; if (!alive) return;
    if (needPaint) { needPaint = false; D.drawDesign(sctx, design, { imgs, sel: sel >= 0 ? sel : null }); tex.needsUpdate = true; }
    if (goal) {
      const k = 0.2; let dy = goal.yaw - view.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      view.yaw += dy * k; view.pitch += (goal.pitch - view.pitch) * k; view.dist += (goal.dist - view.dist) * k;
      if (Math.abs(dy) < 0.003 && Math.abs(goal.pitch - view.pitch) < 0.003 && Math.abs(goal.dist - view.dist) < 0.01) { Object.assign(view, goal); goal = null; } else needRender = true;
    }
    if (needRender) {
      needRender = false;
      const cp = Math.cos(view.pitch);
      cam.position.set(TARGET.x + Math.cos(view.yaw) * cp * view.dist, TARGET.y + Math.sin(view.pitch) * view.dist, Math.sin(view.yaw) * cp * view.dist);
      cam.lookAt(TARGET); cam.updateMatrixWorld();
      R.render(scene, cam);
    }
    if (needRender || goal || needPaint) raf = requestAnimationFrame(frame);
  }
  const size = () => {
    const w = canvas.clientWidth || 600, h = canvas.clientHeight || 400;
    R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    if (!size.done) { view.dist = fitDist(); size.done = true; } else view.dist = Math.max(view.dist, fitDist() * 0.6);
    need();
  };
  const ro = new ResizeObserver(size); ro.observe(canvas); size();
  const VIEWS = { front: [0, 0.18], right: [Math.PI / 2, 0.12], left: [-Math.PI / 2, 0.12], rear: [Math.PI, 0.18], top: [Math.PI / 2, 1.45] };
  $$("[data-v]").forEach((b) => b.addEventListener("click", () => { const [yaw, pitch] = VIEWS[b.dataset.v]; goal = { yaw, pitch, dist: b.dataset.v === "top" ? fitDist() * 0.95 : fitDist() }; need(); }));
  $(".lvg__load").remove();

  // ------------------------------------------------------------ picking: pointer -> surface of the car -> sheet view + metres
  const rc = new THREE.Raycaster(), ndc = new THREE.Vector2(), tmp = new THREE.Vector3();
  function surfaceAt(cx, cy) {
    const r = canvas.getBoundingClientRect();
    ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height * 2 - 1));
    rc.setFromCamera(ndc, cam);
    const h = rc.intersectObjects(meshes, false)[0];
    if (!h || !h.object.userData.paintable) return null;
    liveryFit(tmp.copy(h.point));
    return D.viewOf(tmp, h.face.normal);
  }

  // ------------------------------------------------------------ undo
  function mutate(fn, key = "") {
    const now = performance.now();
    if (!key || key !== lastKey || now - lastT > 900) { undo.push(snap()); if (undo.length > 80) undo.shift(); redo = []; }
    lastKey = key; lastT = now;
    fn(); markDirty(); repaint(); syncUI();
  }
  const restore = (s) => { const o = JSON.parse(s); design = D.normalise(o.design); sel = o.sel; lastKey = ""; markDirty(); D.loadImages(design, imgs).then(repaint); repaint(); syncUI(); };
  const doUndo = () => { if (!undo.length) return; redo.push(snap()); restore(undo.pop()); };
  const doRedo = () => { if (!redo.length) return; undo.push(snap()); restore(redo.pop()); };
  function markDirty() { dirty = true; if (!saving) status("Unsaved changes", "warn"); }

  // ------------------------------------------------------------ decals
  const decal = () => design.decals[sel];
  const label = (d) => d.k === "text" ? `“${d.s}”` : d.k === "img" ? "Image" : (D.SHAPES.find(([k]) => k === d.k) || [0, d.k])[1];
  let lastColor = "#ffffff";
  function addDecal(base) {
    if (design.decals.length >= D.MAX_DECALS) return toast(`At most ${D.MAX_DECALS} decals`, true);
    const rect = canvas.getBoundingClientRect(), hit = surfaceAt(rect.left + rect.width / 2, rect.top + rect.height * 0.55) || { view: "R", u: 0.3, v: 0.5 };
    const d = { k: "rect", view: "R", u: hit.u, v: hit.v, w: 0.4, h: 0.22, r: 0, o: 1, c: lastColor, m: 0, f: 0, ...base };
    D.changeView(d, hit.view);
    mutate(() => { design.decals.push(d); sel = design.decals.length - 1; });
    if ($("[data-tab=decals]").hidden) tab("decals");
  }
  const SQUARE = new Set(["circle", "ring", "star", "diamond", "cross"]);
  $("[data-shapes]").innerHTML = D.SHAPES.map(([k, n]) => `<button class="lvg__shape" data-shape="${k}" title="${n}" aria-label="${n}"><svg viewBox="-12 -12 24 24" width="24" height="24" aria-hidden="true">${shapeSvg(k)}</svg></button>`).join("");
  $("[data-shapes]").addEventListener("click", (e) => {
    const b = e.target.closest("[data-shape]"); if (!b) return; const k = b.dataset.shape;
    addDecal({ k, w: SQUARE.has(k) ? 0.28 : k === "bolt" ? 0.3 : 0.45, h: SQUARE.has(k) ? 0.28 : k === "bolt" ? 0.3 : 0.2 });
  });
  $("[data-add-text]").addEventListener("click", () => addDecal({ k: "text", s: "PITWALL", fo: "display", h: 0.14, w: 0.6 }));
  $("[data-add-img]").addEventListener("click", () => {
    if (design.decals.filter((d) => d.k === "img").length >= D.MAX_IMGS) return toast(`At most ${D.MAX_IMGS} image decals`, true);
    $("[data-file]").click();
  });
  $("[data-file]").addEventListener("change", async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try {
      const { d, aspect } = await D.imageDecalFrom(f);
      await D.loadImages({ decals: [{ k: "img", d }] }, imgs);
      const w = aspect >= 1 ? 0.5 : 0.5 * aspect;
      addDecal({ k: "img", d, w, h: w / aspect });
    } catch (x) { toastErr(x); }
  });

  function renderList() {
    const l = $("[data-list]");
    l.innerHTML = design.decals.map((d, i) => `<button class="lvg__item" role="option" data-i="${i}" aria-selected="${i === sel}"><i style="background:${d.k === "img" ? "linear-gradient(135deg,#888,#ccc)" : esc(d.c)}"></i><b>${esc(label(d))}</b><small>${{ R: "right", L: "left", T: "top" }[d.view]}${d.m ? " + mirror" : ""}</small></button>`).reverse().join("");
    $("[data-count]").textContent = `${design.decals.length} / ${D.MAX_DECALS}`;
  }
  $("[data-list]").addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (b) select(+b.dataset.i); });
  function select(i) { sel = i; lastKey = ""; syncUI(); repaint(); }

  // swatches (shared by the base colour and a decal's colour)
  function swatches(host, get, set) {
    host.innerHTML = SWATCHES.map((c) => `<button class="lvg__swb" data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join("") + `<input type="color" aria-label="Pick a colour">`;
    host.addEventListener("click", (e) => { const b = e.target.closest("[data-c]"); if (b) set(b.dataset.c, "sw" + Math.random()); });
    host.querySelector("input").addEventListener("input", (e) => set(e.target.value, "col"));
    host._sync = () => { const c = get(); host.querySelector("input").value = /^#[0-9a-f]{6}$/i.test(c) ? c : "#ffffff"; host.querySelectorAll("[data-c]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.c === c))); };
  }
  swatches($('[data-sw="base"]'), () => design.base.c, (c, k) => mutate(() => { design.base.c = c; design.base.mode = "solid"; }, k));
  swatches($('[data-sw="decal"]'), () => decal()?.c, (c, k) => { lastColor = c; mutate(() => { if (decal()) decal().c = c; }, k); });
  $("[data-pats]").innerHTML = D.PATTERNS.map(([k, n]) => `<button class="lvg__opt" data-pat="${k}">${n}</button>`).join("");
  $("[data-pats]").addEventListener("click", (e) => { const b = e.target.closest("[data-pat]"); if (b) mutate(() => { design.pat.k = b.dataset.pat; }); });
  $$("[data-base]").forEach((b) => b.addEventListener("click", () => mutate(() => { design.base.mode = b.dataset.base; })));
  $("[data-pc]").addEventListener("input", (e) => mutate(() => { design.pat.c = e.target.value; }, "pc"));
  $("[data-pc2]").addEventListener("input", (e) => mutate(() => { design.pat.c2 = e.target.value; }, "pc2"));
  $("[data-pa]").addEventListener("input", (e) => mutate(() => { design.pat.a = e.target.value / 100; }, "pa"));

  // properties of the selected decal
  const slider = (q, get, set, fmt) => {
    const inp = $(q), out = root.querySelector(q.replace("[data-", "[data-o-")); // [data-w] -> [data-o-w]
    inp.addEventListener("input", () => mutate(() => set(+inp.value), q));
    return () => { inp.value = get(); out.textContent = fmt(+inp.value); inp.style.setProperty("--fill", ((inp.value - inp.min) / (inp.max - inp.min) * 100) + "%"); };
  };
  const syncers = [
    slider("[data-w]", () => Math.round(decal().w * 100), (v) => { const d = decal(); const k = v / 100 / d.w; if (d.k === "img") d.h = clamp(d.h * k, 0.01, 6); d.w = v / 100; }, (v) => v + " cm"),
    slider("[data-h]", () => Math.round(decal().h * 100), (v) => { decal().h = v / 100; }, (v) => v + " cm"),
    slider("[data-r]", () => Math.round(decal().r), (v) => { decal().r = v; }, (v) => v + "°"),
    slider("[data-o]", () => Math.round(decal().o * 100), (v) => { decal().o = v / 100; }, (v) => v + "%"),
  ];
  $("[data-text]").addEventListener("input", (e) => mutate(() => { if (decal()) decal().s = e.target.value || " "; }, "text"));
  $("[data-font]").addEventListener("change", (e) => mutate(() => { decal().fo = e.target.value; }));
  $("[data-m]").addEventListener("change", (e) => mutate(() => { decal().m = e.target.checked ? 1 : 0; }));
  $("[data-f]").addEventListener("change", (e) => mutate(() => { decal().f = e.target.checked ? 1 : 0; }));
  const move = (dir) => { const j = sel + dir; if (!decal() || j < 0 || j >= design.decals.length) return; mutate(() => { [design.decals[sel], design.decals[j]] = [design.decals[j], design.decals[sel]]; sel = j; }); };
  const dup = () => { if (!decal() || design.decals.length >= D.MAX_DECALS) return; mutate(() => { design.decals.push({ ...decal(), u: decal().u + 0.1, v: decal().v - 0.06 }); sel = design.decals.length - 1; }); };
  const del = () => { if (!decal()) return; mutate(() => { design.decals.splice(sel, 1); sel = Math.min(sel, design.decals.length - 1); }); };
  $("[data-fwd]").addEventListener("click", () => move(1)); $("[data-back]").addEventListener("click", () => move(-1));
  $("[data-dup]").addEventListener("click", dup); $("[data-del]").addEventListener("click", del);

  function syncUI() {
    renderList();
    $$("[data-base]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.base === design.base.mode)));
    $$("[data-pat]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pat === design.pat.k)));
    $('[data-sw="base"]')._sync();
    const pk = design.pat.k; $("[data-patcfg]").hidden = pk === "none"; $("[data-pc2w]").hidden = !["fade"].includes(pk);
    $("[data-pc]").value = design.pat.c; $("[data-pc2]").value = design.pat.c2;
    $("[data-pa]").value = Math.round(design.pat.a * 100); $("[data-o-pa]").textContent = Math.round(design.pat.a * 100) + "%"; $("[data-pa]").style.setProperty("--fill", design.pat.a * 100 + "%");
    const d = decal(), pr = $("[data-props]"); pr.hidden = !d;
    $("[data-undo]").disabled = !undo.length; $("[data-redo]").disabled = !redo.length;
    $("[data-remove]").hidden = !hasLivery;
    if (!d) return;
    $("[data-p-color]").hidden = d.k === "img"; $("[data-p-textw]").hidden = $("[data-p-fontw]").hidden = d.k !== "text";
    $("[data-p-w]").hidden = d.k === "text"; $("[data-p-h]").hidden = d.k === "img";
    $("[data-p-h]").firstChild.textContent = d.k === "text" ? "Size " : "Height ";
    $("[data-h]").min = d.k === "text" ? 3 : 2; $("[data-h]").max = d.k === "text" ? 80 : 250;
    $("[data-p-flipw]").hidden = d.k === "text";
    if (d.k === "text" && document.activeElement !== $("[data-text]")) $("[data-text]").value = d.s;
    $("[data-font]").value = d.fo || "display"; $("[data-m]").checked = !!d.m; $("[data-f]").checked = !!d.f;
    $('[data-sw="decal"]')._sync();
    syncers.forEach((f) => f());
  }

  // ------------------------------------------------------------ pointer: move a decal, or turn the car
  const ptrs = new Map();
  let drag = null, hover = null, pinch = 0;
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) { drag = null; const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); return; }
    goal = null;
    const hit = surfaceAt(e.clientX, e.clientY), pk = hit && D.pick(design, hit.view, hit.u, hit.v);
    if (pk) {
      if (sel !== pk.i) select(pk.i);
      const d = decal(), seat = pk.copy ? D.mirrorOf(d) : d;
      drag = { kind: "decal", key: "drag" + ++dragSeq, copy: pk.copy, view: hit.view, off: [seat.u - hit.u, seat.v - hit.v], moved: false };
    } else drag = { kind: "orbit", x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch, moved: false };
  });
  canvas.addEventListener("pointermove", (e) => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], dd = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) { view.dist = clamp(view.dist * pinch / dd, 3, 16); need(); } pinch = dd; return; }
    if (!drag) { hover = { x: e.clientX, y: e.clientY }; if (!hoverRaf) hoverRaf = requestAnimationFrame(doHover); return; }
    if (drag.kind === "orbit") {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      view.yaw = drag.yaw - dx * 0.008; view.pitch = clamp(drag.pitch + dy * 0.006, 0.02, 1.45); need(); return;
    }
    const hit = surfaceAt(e.clientX, e.clientY); if (!hit) return;
    let h = hit;
    if (drag.copy) h = { view: hit.view, u: hit.u, v: hit.view === "T" ? -hit.v : hit.v };   // dragging the mirror copy: the original goes where its mirror image is
    const same = hit.view === drag.view, o = same ? drag.off : [0, 0];
    drag.moved = true;
    mutate(() => { const d = decal(); if (!d) return; D.changeView(d, h.view); d.u = clamp(h.u + o[0], -4, 4); d.v = clamp(h.v + (drag.copy && h.view === "T" ? -o[1] : o[1]), -2, 2); }, drag.key);
  });
  let hoverRaf = 0;
  function doHover() { hoverRaf = 0; if (!hover || drag) return; const h = surfaceAt(hover.x, hover.y); canvas.style.cursor = h && D.pick(design, h.view, h.u, h.v) ? "move" : "grab"; }
  const end = (e) => {
    ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = 0;
    if (drag && drag.kind === "orbit" && !drag.moved && ptrs.size === 0) select(-1);
    if (ptrs.size === 0) drag = null; canvas.style.cursor = "grab";
  };
  canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    if ((e.shiftKey || e.altKey) && decal()) { const k = Math.exp(-e.deltaY * 0.0015); mutate(() => { const d = decal(); d.w = clamp(d.w * k, 0.03, 2.5); d.h = clamp(d.h * k, 0.02, 2.5); }, "wheel"); return; }
    view.dist = clamp(view.dist * Math.exp(e.deltaY * 0.0012), 3, 16); goal = null; need();
  }, { passive: false });
  const onKey = (e) => {
    if (document.querySelector(".scrim") || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== "range" && e.target.type !== "checkbox") return;
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (ctrl && k === "z") { e.preventDefault(); return e.shiftKey ? doRedo() : doUndo(); }
    if (ctrl && k === "y") { e.preventDefault(); return doRedo(); }
    if (ctrl && k === "s") { e.preventDefault(); return save(); }
    if (ctrl && k === "d") { e.preventDefault(); return dup(); }
    const d = decal(); if (!d) return;
    const nudge = e.shiftKey ? 0.05 : 0.01;
    if (k === "delete" || k === "backspace") { e.preventDefault(); del(); }
    else if (k === "]") move(1); else if (k === "[") move(-1);
    else if (k === "q" || k === "e") mutate(() => { d.r = clamp(d.r + (k === "q" ? -5 : 5), -180, 180); }, "rotkey");
    else if (k === "+" || k === "=" || k === "-") { const s = k === "-" ? 0.93 : 1.07; mutate(() => { d.w = clamp(d.w * s, 0.03, 2.5); d.h = clamp(d.h * s, 0.02, 2.5); }, "sizekey"); }
    else if (k.startsWith("arrow")) {
      e.preventDefault(); const dx = k === "arrowright" ? 1 : k === "arrowleft" ? -1 : 0, dy = k === "arrowup" ? 1 : k === "arrowdown" ? -1 : 0;
      mutate(() => { if (d.view === "L") d.u -= dx * nudge; else d.u += dx * nudge; d.v += d.view === "T" ? -dy * nudge : dy * nudge; }, "nudge");
    } else if (k === "escape") select(-1);
  };
  window.addEventListener("keydown", onKey);
  const onUnload = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
  window.addEventListener("beforeunload", onUnload);

  // ------------------------------------------------------------ tabs, team colour, advanced
  function tab(t) { $$("[data-t]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.t === t))); $$("[data-tab]").forEach((x) => { x.hidden = x.dataset.tab !== t; }); }
  $$("[data-t]").forEach((b) => b.addEventListener("click", () => tab(b.dataset.t)));
  $("[data-team]").addEventListener("input", (e) => { teamColor = e.target.value; retint(); });
  $("[data-undo]").addEventListener("click", doUndo); $("[data-redo]").addEventListener("click", doRedo);
  $("[data-clear]").addEventListener("click", () => mutate(() => { design = D.defaultDesign(); sel = -1; }));
  $("[data-tpl]").addEventListener("click", async () => {
    try { const c = await buildTemplate(); const a = Object.assign(document.createElement("a"), { href: c.toDataURL("image/png"), download: "pitwall-livery-template.png" }); document.body.append(a); a.click(); a.remove(); } catch (x) { toastErr(x); }
  });
  $("[data-upload]").addEventListener("click", async () => (await import("../account.js")).openLivery());
  $("[data-remove]").addEventListener("click", async () => {
    if (!confirm("Remove your livery? Your cars go back to the plain team colour and the saved design is deleted.")) return;
    try { await api("/api/my/livery/remove", {}); hasLivery = false; dirty = false; undo = []; redo = []; design = D.defaultDesign(); sel = -1; note(""); status("Livery removed", "ok"); repaint(); syncUI(); toast("Livery removed"); } catch (x) { toastErr(x); }
  });

  // ------------------------------------------------------------ save / load
  async function save() {
    if (saving) return; saving = true; $("[data-save]").disabled = true; status("Baking…");
    try {
      const { blob, size } = await D.bakePNG(design, imgs);
      status("Uploading…");
      const r = await fetch(S.api + "/api/my/livery", { method: "POST", headers: { "Content-Type": "image/png", Authorization: "Bearer " + S.auth.token }, body: blob });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(r.status === 429 ? "Give it a few seconds between saves." : j.error || r.statusText);
      hasLivery = true;
      try { await api("/api/my/livery/design", { design }); } catch (x) { toast("Livery saved, but the editable design couldn't be stored: " + x.message, true); }
      dirty = false; note(""); status(`Saved · ${Math.round(blob.size / 1024)} KB${size < LIV.size ? " at " + size + " px" : ""} · your cars repaint within a second`, "ok"); syncUI();
      toast("Livery saved: your cars repaint within a second");
    } catch (x) { status(x.message, "bad"); toastErr(x); }
    saving = false; setTimeout(() => { if (alive) $("[data-save]").disabled = false; }, 3000);
  }
  $("[data-save]").addEventListener("click", save);
  async function load(quiet) {
    try {
      const [me, got] = await Promise.all([api("/api/me"), api("/api/my/livery/design").catch((x) => (x.status === 404 ? null : Promise.reject(x)))]);
      hasLivery = !!me.livery;
      design = D.normalise(got?.design); sel = -1; undo = []; redo = []; dirty = false;
      await D.loadImages(design, imgs);
      if (got?.stale) note("You uploaded a PNG after this design was saved, so the car shows the PNG. Saving here replaces it.");
      else if (!got && hasLivery) note("Your current livery is an uploaded PNG. Anything you save here replaces it.");
      else note("");
      status(got ? "Loaded your saved design" : hasLivery ? "Plain start" : "New livery");
    } catch (x) { if (!quiet) status("Couldn't load your design: " + (x.message || x), "bad"); }
    repaint(); syncUI();
  }
  $("[data-revert]").addEventListener("click", () => { if (!dirty || confirm("Discard your changes since the last save?")) load(); });

  tab("paint"); syncUI(); await load(true); size();
  return () => {
    alive = false; cancelAnimationFrame(raf); cancelAnimationFrame(hoverRaf); ro.disconnect();
    window.removeEventListener("keydown", onKey); window.removeEventListener("beforeunload", onUnload);
    tex.dispose(); env.dispose(); R.dispose(); R.forceContextLoss();
  };
}

function shapeSvg(k) {
  const f = 'fill="currentColor"', p = (d) => `<path ${f} d="${d}"/>`;
  switch (k) {
    case "round": return `<rect ${f} x="-10" y="-5" width="20" height="10" rx="5"/>`;
    case "circle": return `<circle ${f} r="9"/>`;
    case "ring": return `<circle r="7.5" fill="none" stroke="currentColor" stroke-width="4"/>`;
    case "tri": return p("M10 0-9-8v16z");
    case "chevron": return p("M-10-8h8l8 8-8 8h-8l5-8z");
    case "diamond": return p("M10 0 0-9-10 0 0 9z");
    case "star": return p("M0-10 3-3.2l7 .7-5.3 4.6L6.2 9 0 5.2-6.2 9l1.5-6.9-5.3-4.6 7-.7z");
    case "bolt": return p("M2-10-8 1h6l-3 9 11-12H0z");
    case "cross": return p("M-3.5-10h7v6.5H10v7H3.5V10h-7V3.5H-10v-7h6.5z");
    case "wave": return `<path d="M-10 0q2.5-7 5 0t5 0 5 0 5 0" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/>`;
    default: return `<rect ${f} x="-10" y="-6" width="20" height="12"/>`;
  }
}

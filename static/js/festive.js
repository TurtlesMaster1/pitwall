// The holiday look: on by itself from December 1 to January 6, or forced with ?festive=1 / ?festive=0, and the
// "Festive" switch in the graphics panel remembers a visitor's own pick (localStorage pw_festive).
// The site side lives here: a string of lights under the top bar, a Santa hat on the wordmark and gentle snow over
// the pages. The 3D side (snow, lights on the catch fences, lit-up trees) is js/three/christmas.js.
import { local } from "./store.js";

const KEY = "pw_festive";
const inSeason = (d = new Date()) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);
const forced = (() => { try { const v = new URLSearchParams(location.search).get("festive"); return v == null ? null : v !== "0"; } catch { return null; } })();
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

let on = forced ?? (local.get(KEY) ? local.get(KEY) === "on" : inSeason());
const subs = new Set();
export const festive = () => on;
/** fn(on) whenever the switch flips. -> unsubscribe */
export function onFestive(fn) { subs.add(fn); return () => subs.delete(fn); }
export function setFestive(v) {
  on = !!v;
  local.set(KEY, on === inSeason() ? null : on ? "on" : "off");   // only remember a pick that differs from the calendar
  paint();
  subs.forEach((fn) => { try { fn(on); } catch (e) { console.error(e); } });
}

// ---------------------------------------------------------------- lights under the top bar
const COLORS = ["#ff3b3b", "#ffd23f", "#2bd96b", "#3fa9ff", "#ff7ad9", "#ff9a2e"];
let strand = null;
function paintStrand() {
  const bar = document.getElementById("topbar");
  if (!bar) return;
  if (!on) { strand?.remove(); strand = null; return; }
  const n = Math.max(8, Math.round(innerWidth / 46));
  if (strand && strand.childElementCount === n) return;
  strand?.remove();
  strand = document.createElement("div");
  strand.className = "xmas-lights";
  strand.setAttribute("aria-hidden", "true");
  for (let i = 0; i < n; i++) {
    const b = document.createElement("i");
    b.style.setProperty("--c", COLORS[i % COLORS.length]);
    b.style.setProperty("--d", (i * 0.37 % 1.6).toFixed(2) + "s");
    b.style.setProperty("--y", (Math.sin((i + 0.5) / n * Math.PI * Math.ceil(n / 6)) ** 2 * 7).toFixed(1) + "px");   // swags
    strand.append(b);
  }
  bar.append(strand);
}

// ---------------------------------------------------------------- snow over the pages (the live 3D view has its own)
let snow = null;
function startSnow() {
  if (snow || reduceMotion.matches) return;
  const c = document.createElement("canvas");
  c.className = "xmas-snow"; c.setAttribute("aria-hidden", "true");
  document.body.append(c);
  const ctx = c.getContext("2d");
  let w = 0, h = 0, dpr = 1, flakes = [], raf = 0, last = performance.now();
  const size = () => {
    dpr = Math.min(2, devicePixelRatio || 1); w = innerWidth; h = innerHeight;
    c.width = w * dpr; c.height = h * dpr;
    const n = Math.round(Math.min(160, w * h / 9000));
    while (flakes.length < n) flakes.push({ x: Math.random() * w, y: Math.random() * h, r: 0.8 + Math.random() * 2.2, s: 0.3 + Math.random(), p: Math.random() * 6.28 });
    flakes.length = n;
  };
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const live = document.body.dataset.route === "live";
    c.hidden = live;
    if (live || document.hidden) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.beginPath();
    for (const f of flakes) {
      f.y += (14 + 26 * f.s) * f.r * 0.45 * dt; f.p += dt * (0.6 + f.s);
      f.x += Math.sin(f.p) * 12 * dt;
      if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
      if (f.x < -4) f.x = w + 4; else if (f.x > w + 4) f.x = -4;
      ctx.moveTo(f.x + f.r, f.y); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    }
    ctx.fill();
  };
  size();
  addEventListener("resize", size);
  raf = requestAnimationFrame(frame);
  snow = { stop() { cancelAnimationFrame(raf); removeEventListener("resize", size); c.remove(); snow = null; } };
}

function paint() {
  document.documentElement.classList.toggle("festive", on);
  paintStrand();
  if (on) startSnow(); else snow?.stop();
}
addEventListener("resize", () => { if (on) paintStrand(); });
reduceMotion.addEventListener?.("change", () => { snow?.stop(); paint(); });
if (document.readyState === "loading") addEventListener("DOMContentLoaded", paint); else queueMicrotask(paint);

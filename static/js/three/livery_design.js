// The livery designer's engine: a design (see livery_design.py for the JSON) painted onto the 1024 x 1024 livery sheet
// (js/three/livery.js LIV: right side, left side and top views at 180 px per metre). No three.js in here, only canvas 2-D,
// so the same code makes the live preview texture and the PNG that is uploaded; the race renderer just uses that PNG.
import { LIV } from "./livery.js";

export const SHAPES = [["rect", "Block"], ["round", "Pill"], ["circle", "Circle"], ["ring", "Ring"], ["tri", "Arrow"], ["chevron", "Chevron"], ["diamond", "Diamond"], ["star", "Star"], ["bolt", "Bolt"], ["cross", "Cross"], ["wave", "Wave"]];
export const PATTERNS = [["none", "None"], ["stripe", "Centre stripe"], ["twin", "Twin stripes"], ["band", "Side band"], ["fade", "Fade"], ["nose", "Nose"], ["diag", "Slash"]];
export const FONTS = [["display", "Display"], ["sans", "Sans"], ["condensed", "Condensed"], ["mono", "Mono"], ["serif", "Serif"], ["script", "Script"]];
const FONT_CSS = {
  display: (px) => `italic 900 ${px}px "Titillium Web", system-ui, sans-serif`,
  sans: (px) => `700 ${px}px system-ui, "Segoe UI", Arial, sans-serif`,
  condensed: (px) => `700 ${px}px "Arial Narrow", Impact, "Titillium Web", sans-serif`,
  mono: (px) => `700 ${px}px ui-monospace, Consolas, "Courier New", monospace`,
  serif: (px) => `700 ${px}px Georgia, "Times New Roman", serif`,
  script: (px) => `italic 700 ${px}px "Brush Script MT", "Segoe Script", cursive`,
};
export const MAX_DECALS = 30, MAX_IMGS = 4, MAX_TEXT = 24, MAX_IMG_CHARS = 60000;

const W = (LIV.x1 - LIV.x0) * LIV.sc, HS = (LIV.y1 - LIV.y0) * LIV.sc, HT = (LIV.z1 - LIV.z0) * LIV.sc;
/** The three painted regions of the sheet, in sheet pixels. */
export const REGION = { R: { x: LIV.ox, y: LIV.right, w: W, h: HS }, L: { x: LIV.ox, y: LIV.left, w: W, h: HS }, T: { x: LIV.ox, y: LIV.top, w: W, h: HT } };

export const defaultDesign = () => ({ v: 1, base: { mode: "team", c: "#c8ccd2" }, pat: { k: "none", c: "#ffffff", c2: "#111111", a: 0.5 }, decals: [] });

/** Sheet pixel of a point on a view (u: metres along the car, v: metres up / to the car's right). */
export function toSheet(view, u, v) {
  if (view === "R") return [LIV.ox + (u - LIV.x0) * LIV.sc, LIV.right + (LIV.y1 - v) * LIV.sc];
  if (view === "L") return [LIV.ox + (LIV.x1 - u) * LIV.sc, LIV.left + (LIV.y1 - v) * LIV.sc];
  return [LIV.ox + (u - LIV.x0) * LIV.sc, LIV.top + (v - LIV.z0) * LIV.sc];
}

/** Which view a surface point (in the livery frame, i.e. after liveryFit) with this normal reads, and where. Same rule as liveryGLSL. */
export function viewOf(p, n) {
  const ws = Math.abs(n.z) ** 3, wt = Math.abs(n.y) ** 3;
  if (ws >= wt) return { view: n.z >= 0 ? "R" : "L", u: p.x, v: p.y };
  return { view: "T", u: p.x, v: p.z };
}

const clampN = (v, a, b) => Math.min(b, Math.max(a, v));
const wrap180 = (r) => { r = ((r + 180) % 360 + 360) % 360 - 180; return r; };
export const isDirectional = (d) => d.k !== "text";

/** What happens to a decal that is carried from one view to another (shapes keep pointing the same way relative to the car). */
export function changeView(d, view) {
  if (d.view === view) return;
  if (isDirectional(d) && (d.view === "L") !== (view === "L")) { d.f = d.f ? 0 : 1; d.r = wrap180(-d.r); }
  d.view = view;
}
/** The decal's copy on the other side of the car (m = 1), as a plain decal object. */
export function mirrorOf(d) {
  const o = { ...d };
  if (d.view === "T") { o.v = -d.v; if (isDirectional(d)) { o.f = d.f ? 0 : 1; o.r = wrap180(180 - d.r); } }
  else { o.view = d.view === "R" ? "L" : "R"; if (isDirectional(d)) { o.f = d.f ? 0 : 1; o.r = wrap180(-d.r); } }
  return o;
}

// ---------------------------------------------------------------- shapes
const scratch = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
/** Width of a text decal in metres at its height. */
export function textWidth(d) {
  const px = 100; scratch.font = (FONT_CSS[d.fo] || FONT_CSS.display)(px);
  return scratch.measureText(d.s || " ").width / px * d.h;
}
/** Half extents (metres) of the box a decal occupies before rotation. */
export const halfSize = (d) => (d.k === "text" ? [textWidth(d) / 2, d.h / 2] : [d.w / 2, d.h / 2]);

function shapePath(c, k, hw, hh) {
  const m = Math.min(hw, hh);
  c.beginPath();
  switch (k) {
    case "round": c.roundRect(-hw, -hh, hw * 2, hh * 2, m); break;
    case "circle": c.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2); break;
    case "ring": c.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2); c.ellipse(0, 0, Math.max(0.5, hw - m * 0.42), Math.max(0.5, hh - m * 0.42), 0, 0, Math.PI * 2, true); break;
    case "tri": c.moveTo(hw, 0); c.lineTo(-hw, -hh); c.lineTo(-hw, hh); c.closePath(); break;
    case "chevron": c.moveTo(-hw, -hh); c.lineTo(hw * 0.35, -hh); c.lineTo(hw, 0); c.lineTo(hw * 0.35, hh); c.lineTo(-hw, hh); c.lineTo(-hw * 0.35, 0); c.closePath(); break;
    case "diamond": c.moveTo(hw, 0); c.lineTo(0, -hh); c.lineTo(-hw, 0); c.lineTo(0, hh); c.closePath(); break;
    case "star": for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.42 : 1; c[i ? "lineTo" : "moveTo"](Math.cos(a) * hw * r, Math.sin(a) * hh * r); } c.closePath(); break;
    case "bolt": c.moveTo(hw * 0.2, -hh); c.lineTo(-hw * 0.75, hh * 0.1); c.lineTo(-hw * 0.05, hh * 0.1); c.lineTo(-hw * 0.3, hh); c.lineTo(hw * 0.75, -hh * 0.15); c.lineTo(hw * 0.05, -hh * 0.15); c.closePath(); break;
    case "cross": { const t = 0.34; c.rect(-hw, -hh * t, hw * 2, hh * t * 2); c.rect(-hw * t, -hh, hw * t * 2, hh * 2); break; }
    case "wave": { const n = 24, th = hh * 0.55; for (let i = 0; i <= n; i++) { const x = -hw + (i / n) * hw * 2; c[i ? "lineTo" : "moveTo"](x, Math.sin(i / n * Math.PI * 4) * (hh - th / 2) - th / 2); } for (let i = n; i >= 0; i--) { const x = -hw + (i / n) * hw * 2; c.lineTo(x, Math.sin(i / n * Math.PI * 4) * (hh - th / 2) + th / 2); } c.closePath(); break; }
    default: c.rect(-hw, -hh, hw * 2, hh * 2);
  }
}

/** Draws one decal in its own view region (clipped to it). ctx is already in sheet pixels. */
function drawDecal(c, d, imgs) {
  const r = REGION[d.view]; if (!r) return;
  const [px, py] = toSheet(d.view, d.u, d.v);
  c.save();
  c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip();
  c.translate(px, py); c.rotate(d.r * Math.PI / 180);
  if (d.f && d.k !== "text") c.scale(-1, 1);
  c.globalAlpha = clampN(d.o, 0, 1);
  const hw = (d.k === "text" ? textWidth(d) : d.w) / 2 * LIV.sc, hh = d.h / 2 * LIV.sc;
  if (d.k === "img") {
    const im = imgs && imgs.get(d.d);
    if (im) c.drawImage(im, -hw, -hh, hw * 2, hh * 2);
  } else if (d.k === "text") {
    c.fillStyle = d.c; c.font = (FONT_CSS[d.fo] || FONT_CSS.display)(d.h * LIV.sc); c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText(d.s, 0, hh * 0.08);
  } else {
    c.fillStyle = d.c; shapePath(c, d.k, hw, hh); c.fill(d.k === "ring" ? "evenodd" : "nonzero");
  }
  c.restore();
}

// ---------------------------------------------------------------- paint and patterns
const MARGIN = 4;   // paint a few pixels past each region so filtering at its edge never shows the transparent gap
function eachRegion(c, fn) {
  for (const k of ["R", "L", "T"]) {
    const r = REGION[k]; c.save(); c.beginPath(); c.rect(r.x - MARGIN, r.y - MARGIN, r.w + MARGIN * 2, r.h + MARGIN * 2); c.clip();
    c.translate(r.x, r.y); fn(k, r.w, r.h); c.restore();
  }
}
// s = 0 tail .. 1 nose along the car, in each view's own pixels
const sx = (view, s, w) => (view === "L" ? (1 - s) * w : s * w);

function paintPattern(c, p) {
  const a = p.a;
  eachRegion(c, (view, w, h) => {
    c.fillStyle = p.c;
    const side = view !== "T";
    if (p.k === "stripe") {
      if (!side) { const hw = (0.04 + a * 0.2) * LIV.sc; c.fillRect(-MARGIN, h / 2 - hw, w + MARGIN * 2, hw * 2); }
    } else if (p.k === "twin") {
      if (!side) { const hw = (0.012 + a * 0.05) * LIV.sc, off = (0.07 + a * 0.06) * LIV.sc; for (const sgn of [-1, 1]) c.fillRect(-MARGIN, h / 2 + sgn * off - hw, w + MARGIN * 2, hw * 2); }
    } else if (p.k === "band") {
      if (side) { const hh = (0.02 + a * 0.12) * LIV.sc, cy = h * 0.52; c.fillRect(-MARGIN, cy - hh, w + MARGIN * 2, hh * 2); }
    } else if (p.k === "fade") {
      const g = c.createLinearGradient(sx(view, 1, w), 0, sx(view, 0, w), 0), t = 1 - 0.1 - a * 0.9;
      g.addColorStop(0, p.c); g.addColorStop(Math.max(0.001, Math.min(0.999, 1 - t)), p.c2); g.addColorStop(1, p.c2);
      c.fillStyle = g; c.fillRect(-MARGIN, -MARGIN, w + MARGIN * 2, h + MARGIN * 2);
    } else if (p.k === "nose") {
      const len = (0.15 + a * 0.45) * w, x0 = view === "L" ? 0 : w - len;
      c.beginPath(); c.moveTo(x0 + (view === "L" ? -MARGIN : 0), -MARGIN); c.lineTo(x0 + len + MARGIN, -MARGIN); c.lineTo(x0 + len + MARGIN, h + MARGIN); c.lineTo(x0 + (view === "L" ? -MARGIN : 0), h + MARGIN); c.closePath(); c.fill();
    } else if (p.k === "diag") {
      const bw = (0.05 + a * 0.3) * w, cx = w * 0.5, sl = h * 0.5;
      const dir = view === "L" ? -1 : 1;
      c.beginPath(); c.moveTo(cx - bw / 2 - dir * sl, h + MARGIN); c.lineTo(cx + bw / 2 - dir * sl, h + MARGIN); c.lineTo(cx + bw / 2 + dir * sl, -MARGIN); c.lineTo(cx - bw / 2 + dir * sl, -MARGIN); c.closePath(); c.fill();
    }
  });
}

/**
 * Paint the whole design onto ctx (a 2-D context of a size x size canvas; 1024 for the real sheet).
 * opts.imgs: Map(data URL -> drawable) for image decals; opts.sel: index of the selected decal (outlined, editor only).
 */
export function drawDesign(ctx, design, opts = {}) {
  const size = opts.size || LIV.size, k = size / LIV.size;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, size, size);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  if (design.base.mode === "solid") { ctx.fillStyle = design.base.c; eachRegion(ctx, (v, w, h) => ctx.fillRect(-MARGIN, -MARGIN, w + MARGIN * 2, h + MARGIN * 2)); }
  if (design.pat.k !== "none") paintPattern(ctx, design.pat);
  for (const d of design.decals) {
    drawDecal(ctx, d, opts.imgs);
    if (d.m) drawDecal(ctx, mirrorOf(d), opts.imgs);
  }
  if (opts.sel != null && design.decals[opts.sel]) outline(ctx, design.decals[opts.sel]);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

function outline(c, d) {
  for (const copy of d.m ? [d, mirrorOf(d)] : [d]) {
    const r = REGION[copy.view], [px, py] = toSheet(copy.view, copy.u, copy.v), [hw, hh] = halfSize(copy).map((x) => x * LIV.sc);
    c.save(); c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip();
    c.translate(px, py); c.rotate(copy.r * Math.PI / 180);
    c.lineWidth = 3; c.strokeStyle = "rgba(0,0,0,.75)"; c.strokeRect(-hw - 2, -hh - 2, hw * 2 + 4, hh * 2 + 4);
    c.lineWidth = 1.5; c.strokeStyle = copy === d ? "#fff" : "rgba(255,255,255,.55)"; c.setLineDash([6, 4]); c.strokeRect(-hw - 2, -hh - 2, hw * 2 + 4, hh * 2 + 4);
    c.restore();
  }
}

/** Index of the topmost decal under a point of a view (u, v in metres), or -1. Mirror copies count and report { i, copy: true }. */
export function pick(design, view, u, v) {
  for (let i = design.decals.length - 1; i >= 0; i--) {
    const d = design.decals[i];
    for (const [copy, isCopy] of d.m ? [[d, false], [mirrorOf(d), true]] : [[d, false]]) {
      if (copy.view !== view) continue;
      const [hw, hh] = halfSize(copy), [px, py] = toSheet(view, u, v), [cx, cy] = toSheet(view, copy.u, copy.v);
      const a = -copy.r * Math.PI / 180, dx = (px - cx) / LIV.sc, dy = (py - cy) / LIV.sc;
      const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a), pad = 0.015;
      if (Math.abs(lx) <= hw + pad && Math.abs(ly) <= hh + pad) return { i, copy: isCopy };
    }
  }
  return null;
}

/** The PNG to upload: the design at full size, or at 512 if the 1024 one doesn't fit; { blob, size } or throws. */
export async function bakePNG(design, imgs, limit = 256 * 1024) {
  const toBlob = (c) => new Promise((res) => c.toBlob(res, "image/png"));
  for (const size of [1024, 512]) {
    const c = document.createElement("canvas"); c.width = c.height = size;
    drawDesign(c.getContext("2d"), design, { size, imgs });
    const blob = await toBlob(c);
    if (blob && blob.size <= limit) return { blob, size, canvas: c };
    if (size === 512) throw new Error(`This design is too detailed to fit in 256 KB as a PNG (${Math.round((blob?.size || 0) / 1024)} KB at 512 x 512). Use fewer or simpler image decals.`);
  }
}

/** Load an image file as a small data URL for an image decal: <= 160 px, <= MAX_IMG_CHARS characters. -> { d, aspect } */
export async function imageDecalFrom(file) {
  const bmp = await createImageBitmap(file);
  const hasAlpha = file.type !== "image/jpeg";
  for (const side of [160, 128, 96, 64, 48]) {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(bmp, 0, 0, w, h);
    const tries = hasAlpha ? [c.toDataURL("image/webp", 0.85), c.toDataURL("image/png")] : [c.toDataURL("image/jpeg", 0.85), c.toDataURL("image/webp", 0.8)];
    const ok = tries.find((u) => /^data:image\/(png|webp|jpeg);base64,/.test(u) && u.length <= MAX_IMG_CHARS);
    if (ok) return { d: ok, aspect: bmp.width / bmp.height };
  }
  throw new Error("That image is too detailed for a decal; try a simpler one.");
}

/** Decode every image decal of a design into drawables: Map(data URL -> ImageBitmap-like). */
export async function loadImages(design, into = new Map()) {
  await Promise.all(design.decals.filter((d) => d.k === "img" && !into.has(d.d)).map(async (d) => {
    try { const blob = await (await fetch(d.d)).blob(); into.set(d.d, await createImageBitmap(blob)); } catch { /* skip it: the decal just doesn't draw */ }
  }));
  return into;
}

/** Make a design from stored JSON safe to edit (fills defaults; the server already validated it). */
export function normalise(doc) {
  const d = defaultDesign();
  if (doc && typeof doc === "object") {
    Object.assign(d.base, doc.base || {}); Object.assign(d.pat, doc.pat || {});
    d.decals = (Array.isArray(doc.decals) ? doc.decals : []).slice(0, MAX_DECALS).map((x) => ({ o: 1, c: "#ffffff", m: 0, f: 0, r: 0, u: 0, v: 0, w: 0.3, h: 0.2, ...x }));
  }
  return d;
}

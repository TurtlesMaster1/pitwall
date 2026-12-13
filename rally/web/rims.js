// PITWALL Rally: rim styles, rim colour and tyre sidewall bands for the rally car. A custom rim replaces the GLB's rim and hub meshes
// of a wheel's spinning group with ONE mesh (so a wheel never costs more draw calls than the stock one); geometry is built once per
// style and side and shared by every car. Wheel frame: the axle is local Y, the outside of the left wheels is +Y, the tyre is 0.32 m
// in radius and 0.28 m wide, the GLB's rim face sits at y 0.042..0.09 and its disc is 0.2 m in radius.
import * as THREE from "three";
import { soup, quad, loft, cyl, rbox, toGeometry } from "./partgeo.js";

export const RIM_STYLES = [["stock", "Stock"], ["multi", "Multi-spoke"], ["five", "5-spoke"], ["split", "Split-spoke"], ["rally", "Gravel dish"], ["turbo", "Turbofan"]];
export const SIDEWALLS = [["stock", "Black"], ["red", "Red band"], ["yellow", "Yellow band"], ["white", "White band"]];
export const RIM_SWATCHES = ["#7c7d7e", "#c9ced6", "#1b1c1f", "#e6b422", "#d9d9d9", "#cf2d2d", "#2f6fe0", "#3aa655"];
const RIM_DEFAULT = { multi: "#c9ced6", five: "#d9b44a", split: "#a8793a", rally: "#e6e6e6", turbo: "#8f959e" };
const BAND = { red: 0xd8221c, yellow: 0xf2c200, white: 0xe9e9e9 };
const ROTOR = new THREE.Color(0.5, 0.49, 0.48), SLOT = new THREE.Color(0.07, 0.07, 0.07);
const HEX = /^#[0-9a-fA-F]{6}$/;

export function cleanRims(p) {
  const o = { rim: "stock", rimc: "", tyre: "stock" };
  if (p && typeof p === "object") {
    if (RIM_STYLES.some(([id]) => id === p.rim)) o.rim = p.rim;
    if (typeof p.rimc === "string" && HEX.test(p.rimc)) o.rimc = p.rimc.toLowerCase();
    if (SIDEWALLS.some(([id]) => id === p.tyre)) o.tyre = p.tyre;
  }
  return o;
}
export const rimKey = (p) => { const r = cleanRims(p); return r.rim === "stock" && !r.rimc && r.tyre === "stock" ? "" : r.rim + "/" + r.rimc + "/" + r.tyre; };

// ---------------------------------------------------------------- polar helpers (axis = Y, angle from +X towards +Z)
const pt = (r, a, y) => [r * Math.cos(a), y, r * Math.sin(a)];
const TAU = Math.PI * 2, SEG = 36;

/** revolve a profile [[r, y], ...] about the axis. The winding is the lathe's own: a profile that runs outwards along a face that looks
 *  up (+Y), or down along a wall that looks away from the axis, comes out facing the right way. */
function lathe(S, prof, seg = SEG) {
  for (let i = 0; i + 1 < prof.length; i++) {
    for (let j = 0; j < seg; j++) {
      const a0 = (j / seg) * TAU, a1 = ((j + 1) / seg) * TAU;
      quad(S, pt(prof[i][0], a0, prof[i][1]), pt(prof[i][0], a1, prof[i][1]), pt(prof[i + 1][0], a1, prof[i + 1][1]), pt(prof[i + 1][0], a0, prof[i + 1][1]));
    }
  }
}
/** a spoke / blade: from (r0, a0) to (r1, a1) (more points = a curve), half width w, between the axial heights yb and yt */
function spoke(S, stops, yb, yt) {
  const rings = stops.map(([r, a, w]) => {
    const c = pt(r, a, 0), tx = -Math.sin(a), tz = Math.cos(a);
    const P = (s, y) => [c[0] + tx * w * s, y, c[2] + tz * w * s];
    return [P(-1, yb), P(1, yb), P(1, yt), P(-1, yt)];
  });
  loft(S, rings);
}
const lip = (S, R, y) => lathe(S, [[R - 0.024, y], [R, y], [R, y - 0.022]]);
const hubcap = (S, y, r) => lathe(S, [[0, y + 0.014], [r * 0.55, y + 0.014], [r, y], [r, y - 0.02]], 14);
/** a raised rib along a spoke's crown: gives the flat spoke a bevelled, two-step section */
const rib = (S, stops, yt, h) => spoke(S, stops.map(([r, a, w]) => [r, a, w * 0.5]), yt - 0.001, yt + h);
/** a hex centre-lock nut with a collar and a ring of tiny cap bolts */
function centreLock(S, y, r) {
  lathe(S, [[0, y + 0.03], [r * 0.7, y + 0.03], [r * 0.7, y + 0.026]], 6);
  cyl(S, [0, y, 0], [0, y + 0.03, 0], r, r, 6);
  lathe(S, [[r * 1.45, y], [r * 1.45, y + 0.012], [r * 1.05, y + 0.012]], 24);
}
const nuts = (S, n, r, a0, y) => { for (let i = 0; i < n; i++) { const a = a0 + (i / n) * TAU, p = pt(r, a, y); cyl(S, p, [p[0], y + 0.016, p[2]], 0.011, 0.011, 6); } };

const STYLES = {
  multi(S) {
    lip(S, 0.212, 0.105); hubcap(S, 0.1, 0.05);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, st = [[0.045, a, 0.016], [0.19, a + 0.02, 0.009]]; spoke(S, st, 0.07, 0.1); rib(S, st, 0.1, 0.008); }
    lathe(S, [[0.19, 0.078], [0.2, 0.078], [0.2, 0.1], [0.19, 0.1]]);                              // the inner bead seat
    lathe(S, [[0.1, 0.1], [0.115, 0.1], [0.115, 0.085]]);
    nuts(S, 5, 0.07, 0.3, 0.1);
  },
  five(S) {
    lip(S, 0.216, 0.108); hubcap(S, 0.104, 0.05);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU, st = [[0.04, a, 0.038], [0.12, a + 0.01, 0.03], [0.195, a + 0.02, 0.026]]; spoke(S, st, 0.065, 0.106); rib(S, st, 0.106, 0.009); }
    nuts(S, 5, 0.072, 0.31, 0.106);
    lathe(S, [[0.196, 0.07], [0.2, 0.07], [0.2, 0.105]]);
  },
  split(S) {
    lip(S, 0.216, 0.106); hubcap(S, 0.1, 0.045);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const s1 = [[0.04, a + 0.05, 0.013], [0.19, a + 0.2, 0.011]], s2 = [[0.04, a - 0.05, 0.013], [0.19, a - 0.2, 0.011]];
      spoke(S, s1, 0.07, 0.1); spoke(S, s2, 0.07, 0.1); rib(S, s1, 0.1, 0.007); rib(S, s2, 0.1, 0.007);
    }
    nuts(S, 5, 0.062, 0.3, 0.1);
  },
  rally(S) {
    lathe(S, [[0.168, 0.12], [0.222, 0.12], [0.222, 0.09]]);                                       // the wide beadlock ring ...
    lathe(S, [[0.168, 0.07], [0.168, 0.12]]);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; spoke(S, [[0.04, a, 0.036], [0.11, a, 0.04], [0.172, a, 0.03]], 0.066, 0.112); }   // ... chunky dished spokes
    centreLock(S, 0.108, 0.03);
    for (let i = 0; i < 20; i++) { const p = pt(0.195, (i / 20) * TAU, 0.12); cyl(S, p, [p[0], 0.133, p[2]], 0.0095, 0.0095, 6); }
  },
  turbo(S) {
    lathe(S, [[0, 0.07], [0.216, 0.07], [0.216, 0.05]]);
    lathe(S, [[0.2, 0.116], [0.216, 0.116], [0.216, 0.07]]);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; spoke(S, [[0.045, a, 0.022], [0.12, a + 0.25, 0.028], [0.205, a + 0.5, 0.024]], 0.068, 0.125); }
    centreLock(S, 0.1, 0.026);
    lathe(S, [[0.2, 0.125], [0.205, 0.125], [0.205, 0.116]]);
  },
};

function flipped(S) {
  const o = soup(), n = S.p.length;
  for (let i = 0; i < n; i += 9) {
    const q = S.p, k = S.n;
    o.p.push(q[i], -q[i + 1], q[i + 2], q[i + 6], -q[i + 7], q[i + 8], q[i + 3], -q[i + 4], q[i + 5]);
    for (let t = 0; t < 3; t++) o.n.push(k[i], -k[i + 1], k[i + 2]);
  }
  return o;
}
// ---------------------------------------------------------------- the brake caliper: it does NOT spin with the wheel, so it is its own small mesh
// (a child of the wheel group, beside the spinning one: it steers with the wheel). One cached geometry per side and one shared material per colour.
const calGeos = new Map(), calMats = new Map();
const CAL = { stock: 0xc4161c, red: 0xc4161c, yellow: 0xf0b800, white: 0xdcdcdc };
function caliper(side, tyre) {
  let g = calGeos.get(side);
  if (!g) {
    const S = soup(), a = 1.15, at = (r, y) => pt(r, a, y), rot = [0, -a, 0];
    rbox(S, at(0.137, 0.0375), [0.082, 0.009, 0.072], 0.004, rot);                                  // inner plate
    rbox(S, at(0.137, 0.0585), [0.082, 0.009, 0.072], 0.004, rot);                                  // outer plate
    rbox(S, at(0.172, 0.048), [0.02, 0.04, 0.072], 0.006, rot);                                      // the bridge over the rotor
    for (const dz of [-0.02, 0.02]) { const p = pt(0.12, a, 0.0585 + 0.0045); cyl(S, [p[0] - Math.sin(a) * dz, p[1], p[2] + Math.cos(a) * dz], [p[0] - Math.sin(a) * dz, p[1] + 0.006, p[2] + Math.cos(a) * dz], 0.008, 0.008, 8); }   // piston covers
    { const p = pt(0.18, a, 0.048); cyl(S, [p[0] * 1.02, p[1], p[2] * 1.02], [p[0] * 1.02 + Math.cos(a) * 0.012, p[1], p[2] * 1.02 + Math.sin(a) * 0.012], 0.005, 0.004, 6); }   // bleed nipple
    g = toGeometry(side > 0 ? S : flipped(S));
    calGeos.set(side, g);
  }
  const ck = CAL[tyre] || CAL.stock;
  let mat = calMats.get(ck);
  if (!mat) { mat = new THREE.MeshStandardMaterial({ color: ck, roughness: 0.42, metalness: 0.2 }); calMats.set(ck, mat); }
  const m = new THREE.Mesh(g, mat);
  m.name = "caliper"; m.castShadow = true; m.receiveShadow = false;
  return m;
}

// ---------------------------------------------------------------- the tyre: the GLB's tyre mesh also holds the stock wheel's 15 dark spokes and hub,
// so a custom rim needs them cut out (and a dark backing disc where they were); a sidewall band is a thin ring added on top.
// Both are one cached geometry per (original tyre, band, custom rim, side) with vertex colours, shared by every car.
const tyreGeos = new WeakMap();      // original tyre geometry -> Map(key -> geometry)
function tyreGeo(orig, band, custom, side, base, style, rimc) {
  let m = tyreGeos.get(orig);
  if (!m) tyreGeos.set(orig, (m = new Map()));
  const key = band + custom + side + style + rimc;
  let g = m.get(key);
  if (g) return g;
  const S = soup();
  if (band !== "stock") lathe(S, [[0.232, 0.118], [0.243, 0.148], [0.283, 0.148], [0.294, 0.118]], 48);
  const nBand = S.p.length / 9;
  const nDisc0 = S.p.length / 9; let nSlot0 = 1e9;
  if (custom) {                                                         // the brake rotor (hat + vented face + rim) in front of the dark backing disc
    lathe(S, [[0, 0.062], [0.09, 0.062], [0.09, 0.052], [0.17, 0.052], [0.17, 0.044], [0.09, 0.044]], 32);
    nSlot0 = S.p.length / 9;
    for (let i = 0; i < 24; i++) spoke(S, [[0.108, (i / 24) * TAU, 0.006], [0.162, (i / 24) * TAU + 0.15, 0.006]], 0.0517, 0.0527);   // the cooling slots
  }
  const nDisc = S.p.length / 9 - nDisc0;
  if (custom) lathe(S, [[0, 0.03], [0.205, 0.03]], 24);                // the backing disc, in the tyre's own dark
  const nRim0 = S.p.length / 9;
  if (custom) STYLES[style](S);                                         // the rim itself rides in the tyre's mesh (vertex colour), so a wheel is one spinning mesh
  const B = side > 0 ? S : flipped(S);
  const p = orig.attributes.position, nrm = orig.attributes.normal, ix = orig.index, nv = p.count, nb = B.p.length / 3;
  const pos = new Float32Array((nv + nb) * 3), nor = new Float32Array((nv + nb) * 3), col = new Float32Array((nv + nb) * 3);
  for (let i = 0; i < nv; i++) {
    pos[3 * i] = p.getX(i); pos[3 * i + 1] = p.getY(i); pos[3 * i + 2] = p.getZ(i);
    nor[3 * i] = nrm.getX(i); nor[3 * i + 1] = nrm.getY(i); nor[3 * i + 2] = nrm.getZ(i);
    col[3 * i] = base.r; col[3 * i + 1] = base.g; col[3 * i + 2] = base.b;
  }
  const bc = new THREE.Color(BAND[band] || 0), rc = new THREE.Color(rimc || 0xffffff);
  pos.set(B.p, nv * 3); nor.set(B.n, nv * 3);
  for (let i = 0; i < nb; i++) {
    const t = i / 3;                                                    // the triangle this vertex belongs to
    const c = t < nBand ? bc : t < nBand + nDisc ? (t >= nSlot0 ? SLOT : ROTOR) : t >= nRim0 ? rc : base;
    col[3 * (nv + i)] = c.r; col[3 * (nv + i) + 1] = c.g; col[3 * (nv + i) + 2] = c.b;
  }
  const ni = ix ? ix.count : nv, idx = [];
  for (let i = 0; i < ni; i += 3) {
    const a = ix ? ix.getX(i) : i, b = ix ? ix.getX(i + 1) : i + 1, c = ix ? ix.getX(i + 2) : i + 2;
    if (custom) {                                                       // the stock spokes and hub: inside the rim's disc, on the outer side
      const cy = side * (p.getY(a) + p.getY(b) + p.getY(c)) / 3, cx = (p.getX(a) + p.getX(b) + p.getX(c)) / 3, cz = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
      if (cy > 0.04 && Math.hypot(cx, cz) < 0.2) continue;
    }
    idx.push(a, b, c);
  }
  for (let i = 0; i < nb; i++) idx.push(nv + i);
  g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  m.set(key, g);
  return g;
}

/** Dress one wheel's spinning group (its materials already cloned for the car). side: +1 left wheels, -1 right wheels.
 *  Returns the (static) brake caliper mesh for the caller to add beside the spin group, or null. */
export function applyRims(spin, side, rims) {
  const r = cleanRims(rims);
  if (!rimKey(r)) return null;
  let tyre = null, rim = null; const metal = [];
  spin.traverse((o) => {
    if (!o.isMesh) return;
    const n = o.material.name;
    if (n === "tyre") tyre = o; else if (n === "rim") rim = o; else if (n === "metal") metal.push(o);
  });
  if (rim) {
    if (r.rim !== "stock") for (const o of [rim, ...metal]) o.parent.remove(o);
    else if (r.rimc) rim.material.color.set(r.rimc);
  }
  const custom = r.rim !== "stock";
  if (tyre && (custom || r.tyre !== "stock")) {
    const mat = tyre.material, base = mat.color.clone();
    mat.color.set(0xffffff); mat.vertexColors = true;
    tyre.geometry = tyreGeo(tyre.geometry, r.tyre, custom, side, base, r.rim, custom ? (r.rimc || RIM_DEFAULT[r.rim]) : "");
  }
  return custom ? caliper(side, r.tyre) : null;
}

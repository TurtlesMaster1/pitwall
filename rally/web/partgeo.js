// PITWALL Rally: low-poly geometry kit for the customisable parts (parts.js, rims.js).
// A "soup" is a flat triangle list ({p: positions, n: normals, c: vertex colours}); every primitive pushes flat-shaded
// triangles into one, and a soup becomes ONE BufferGeometry, so a whole kit is one draw call per material. Convex pieces
// are wound outwards automatically (a reference point inside the piece decides), so the code never thinks about winding.
// Surface finish rides in the vertex colour (see kitfx.js): TRIM = plain dark plastic, CHROME = brushed metal, LENS = a lit lamp lens.
import * as THREE from "three";

export const TRIM = [1, 1, 1], CHROME = [24, 24, 24], LENS = [0, 24, 0];
export const soup = () => ({ p: [], n: [], c: [], col: TRIM, M: null, colored: false });

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3();
/** one triangle; `o` = a point inside the piece: the triangle is flipped if it faces towards it */
export function tri(S, a, b, c, o) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  if (o) {
    const dx = (a[0] + b[0] + c[0]) / 3 - o[0], dy = (a[1] + b[1] + c[1]) / 3 - o[1], dz = (a[2] + b[2] + c[2]) / 3 - o[2];
    if (nx * dx + ny * dy + nz * dz < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; }
  }
  const l = Math.hypot(nx, ny, nz) || 1;
  nx /= l; ny /= l; nz /= l;
  const M = S.M;
  if (M) {
    for (const q of [a, b, c]) { _a.set(q[0], q[1], q[2]).applyMatrix4(M); S.p.push(_a.x, _a.y, _a.z); }
    _n.set(nx, ny, nz).transformDirection(M); nx = _n.x; ny = _n.y; nz = _n.z;
  } else S.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  const k = S.col;
  for (let i = 0; i < 3; i++) { S.n.push(nx, ny, nz); S.c.push(k[0], k[1], k[2]); }
  if (k !== TRIM) S.colored = true;
}
export function quad(S, a, b, c, d, o) { tri(S, a, b, c, o); tri(S, a, c, d, o); }

/** draw fn() with a finish (CHROME, LENS, ...) */
export function finish(S, col, fn) { const o = S.col; S.col = col; fn(); S.col = o; }
/** draw fn() in a local frame: everything is moved by `m` (a Matrix4, or {p: [x,y,z], r: [rx,ry,rz], s}) */
export function frame(S, m, fn) {
  if (!m.isMatrix4) m = new THREE.Matrix4().compose(new THREE.Vector3(...(m.p || [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(m.r || [0, 0, 0]))), new THREE.Vector3().setScalar(m.s || 1));
  const o = S.M;
  S.M = o ? new THREE.Matrix4().multiplyMatrices(o, m) : m;
  fn();
  S.M = o;
}

const cen = (r) => { const c = [0, 0, 0]; for (const p of r) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; } return c.map((v) => v / r.length); };

/** rings: [[p, p, ...], ...] each a closed convex ring with the same point count; a tube with flat caps (outwards by itself) */
export function loft(S, rings, caps = true) {
  const n = rings[0].length, cs = rings.map(cen);
  for (let i = 0; i + 1 < rings.length; i++) {
    const o = [(cs[i][0] + cs[i + 1][0]) / 2, (cs[i][1] + cs[i + 1][1]) / 2, (cs[i][2] + cs[i + 1][2]) / 2];
    for (let j = 0; j < n; j++) quad(S, rings[i][j], rings[i][(j + 1) % n], rings[i + 1][(j + 1) % n], rings[i + 1][j], o);
  }
  if (caps) {
    const L = rings.length - 1;
    for (let j = 0; j < n; j++) {
      tri(S, cs[0], rings[0][j], rings[0][(j + 1) % n], cs[Math.min(1, L)]);
      tri(S, cs[L], rings[L][j], rings[L][(j + 1) % n], cs[Math.max(0, L - 1)]);
    }
  }
}

const _e = new THREE.Euler(), _m = new THREE.Matrix4(), _v = new THREE.Vector3();
/** a box (centre c, size s), optionally rotated about its own centre by Euler angles rot = [rx, ry, rz] */
export function box(S, c, s, rot) {
  if (rot) _m.makeRotationFromEuler(_e.set(rot[0], rot[1], rot[2]));
  const P = (x, y, z) => {
    _v.set(x * s[0] / 2, y * s[1] / 2, z * s[2] / 2);
    if (rot) _v.applyMatrix4(_m);
    return [c[0] + _v.x, c[1] + _v.y, c[2] + _v.z];
  };
  loft(S, [[P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1)], [P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)]]);
}

/** a rounded rectangle outline (w x h, corner radius r, n segments per corner), counter-clockwise */
export function rrect(w, h, r, n = 2) {
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4);
  const out = [];
  for (const [cx, cy, a0] of [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 90], [-w / 2 + r, -h / 2 + r, 180], [w / 2 - r, -h / 2 + r, 270]])
    for (let i = 0; i <= n; i++) { const a = ((a0 + (90 * i) / n) * Math.PI) / 180; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return out;
}
export function circle(r, seg = 10) { return Array.from({ length: seg }, (_, i) => [r * Math.cos((i / seg) * Math.PI * 2), r * Math.sin((i / seg) * Math.PI * 2)]); }

/** a rounded box: centre c, size s (x, y, z), edge radius r; optional rot about the centre */
export function rbox(S, c, s, r, rot) {
  const sec = rrect(s[1], s[2], r, r > 0.012 ? 2 : 1), x = s[0] / 2;
  frame(S, { p: c, r: rot || [0, 0, 0] }, () => loft(S, [sec.map(([u, v]) => [-x, u, v]), sec.map(([u, v]) => [x, u, v])]));
}

// ---------------------------------------------------------------- sweeps along a path
export function smooth(pts, sub = 3) {
  if (pts.length < 3) return pts;
  const out = [], P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i + 1 < pts.length; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let k = 0; k < sub; k++) {
      const t = k / sub, t2 = t * t, t3 = t2 * t;
      out.push([0, 1, 2].map((d) => 0.5 * (2 * p1[d] + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3)));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
/** sweep a closed 2-D section [[u, v], ...] along a path; scale: optional [[su, sv], ...] per path point (taper) */
export function sweep(S, path, sec, scale, ref = [0, 0, 1]) {
  const n = path.length, rings = [];
  let U = new THREE.Vector3(...ref);
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)];
    const T = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    U = U.sub(T.clone().multiplyScalar(U.dot(T)));
    if (U.lengthSq() < 1e-6) U.set(0, 1, 0).sub(T.clone().multiplyScalar(T.y));
    U.normalize();
    const V = new THREE.Vector3().crossVectors(T, U), s = scale ? scale[i] : [1, 1], P = path[i];
    rings.push(sec.map(([u, v]) => [P[0] + U.x * u * s[0] + V.x * v * s[1], P[1] + U.y * u * s[0] + V.y * v * s[1], P[2] + U.z * u * s[0] + V.z * v * s[1]]));
  }
  loft(S, rings);
}
/** a round tube of radius r along a smoothed path through pts */
export function tube(S, pts, r, seg = 8, sub = 3) { sweep(S, smooth(pts, sub), circle(r, seg)); }
/** a rounded bar (w x h section) along a smoothed path */
export function bar(S, pts, w, h, r = 0.006, sub = 3) { sweep(S, smooth(pts, sub), rrect(w, h, r, 1)); }

/** a (tapered) cylinder from p0 to p1 */
export function cyl(S, p0, p1, r0, r1 = r0, seg = 8) {
  const ax = new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize();
  const u = new THREE.Vector3(0, 0, 1);
  if (Math.abs(ax.z) > 0.9) u.set(1, 0, 0);
  const v = new THREE.Vector3().crossVectors(ax, u).normalize(); u.crossVectors(v, ax);
  const ring = (p, r) => Array.from({ length: seg }, (_, j) => {
    const a = (j / seg) * Math.PI * 2, ca = Math.cos(a) * r, sa = Math.sin(a) * r;
    return [p[0] + u.x * ca + v.x * sa, p[1] + u.y * ca + v.y * sa, p[2] + u.z * ca + v.z * sa];
  });
  loft(S, [ring(p0, r0), ring(p1, r1)]);
}

/** revolve a profile [[h, r], ...] (height along the axis, radius) about the axis from o along direction a; the winding is the lathe's own:
 *  a profile that runs outwards along a face that looks along +a, or along a wall that looks away from the axis, comes out facing the right way */
export function revolve(S, prof, o, a, seg = 12) {
  const A = new THREE.Vector3(...a).normalize(), U = new THREE.Vector3(0, 0, 1);
  if (Math.abs(A.z) > 0.9) U.set(1, 0, 0);
  U.sub(A.clone().multiplyScalar(U.dot(A))).normalize();
  const V = new THREE.Vector3().crossVectors(U, A);          // (U, A, V) right-handed
  const pt = (h, r, ang) => [o[0] + A.x * h + (U.x * Math.cos(ang) + V.x * Math.sin(ang)) * r, o[1] + A.y * h + (U.y * Math.cos(ang) + V.y * Math.sin(ang)) * r, o[2] + A.z * h + (U.z * Math.cos(ang) + V.z * Math.sin(ang)) * r];
  for (let i = 0; i + 1 < prof.length; i++)
    for (let j = 0; j < seg; j++) {
      const a0 = (j / seg) * Math.PI * 2, a1 = ((j + 1) / seg) * Math.PI * 2;
      quad(S, pt(prof[i][0], prof[i][1], a0), pt(prof[i][0], prof[i][1], a1), pt(prof[i + 1][0], prof[i + 1][1], a1), pt(prof[i + 1][0], prof[i + 1][1], a0));
    }
}

/** a hex bolt head (chrome) at p, looking along dir */
export function bolt(S, p, dir, r = 0.012, h = 0.008) {
  const q = [p[0] + dir[0] * h, p[1] + dir[1] * h, p[2] + dir[2] * h];
  finish(S, CHROME, () => cyl(S, p, q, r, r * 0.92, 6));
}

/** a prism: the convex profile pts [[x, z], ...] extruded along Y from y0 to y1 */
export function prismY(S, pts, y0, y1) { loft(S, [pts.map(([x, z]) => [x, y0, z]), pts.map(([x, z]) => [x, y1, z])]); }
/** a prism: the convex profile pts [[y, z], ...] extruded along X from x0 to x1 */
export function prismX(S, pts, x0, x1) { loft(S, [pts.map(([y, z]) => [x0, y, z]), pts.map(([y, z]) => [x1, y, z])]); }
/** a prism: the convex profile pts [[x, y], ...] extruded along Z from z0 to z1 */
export function prismZ(S, pts, z0, z1) { loft(S, [pts.map(([x, y]) => [x, y, z0]), pts.map(([x, y]) => [x, y, z1])]); }

/** an aerofoil outline in (x, z): leading edge at (x0, z0) facing +X, chord (m), thickness (fraction), camber (fraction), n points per side */
export function foil(x0, z0, chord, thick, camber = 0, n = 7) {
  const up = [], lo = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = 1 - Math.cos((t * Math.PI) / 2);                       // denser near the nose
    const yt = 5 * thick * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4), yc = 4 * camber * x * (1 - x);
    up.push([x0 - x * chord, z0 + (yc + yt) * chord]); lo.push([x0 - x * chord, z0 + (yc - yt) * chord]);
  }
  return up.concat(lo.reverse().slice(1, -1));
}

/** a curved band around the axis (cx, cz) (Y axis): the convex cross-section sec = [[dr, y], ...] swept from angle a0 to a1 (radians,
 *  measured in the X-Z plane from +X towards +Z) at base radius R */
export function arc(S, cx, cz, R, a0, a1, steps, sec, taper) {
  const rings = [], y0 = Math.min(...sec.map((q) => q[1]));
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps, ca = Math.cos(a), sa = Math.sin(a), k = taper ? taper(i / steps) : 1;   // taper: how far the band stands out of the body (0..1) along the arc
    rings.push(sec.map(([dr, y]) => [cx + (R + dr * (0.55 + 0.45 * k)) * ca, y0 + (y - y0) * k, cz + (R + dr * (0.55 + 0.45 * k)) * sa]));
  }
  loft(S, rings);
}

/** copy the triangles added since index `from` (a soup length in floats) to the other side of the car (y -> -y) */
export function mirror(S, from = 0) {
  const n = S.p.length;
  for (let i = from; i < n; i += 9) {
    const q = S.p, k = S.n, c = S.c;
    S.p.push(q[i], -q[i + 1], q[i + 2], q[i + 6], -q[i + 7], q[i + 8], q[i + 3], -q[i + 4], q[i + 5]);
    S.n.push(k[i], -k[i + 1], k[i + 2], k[i], -k[i + 1], k[i + 2], k[i], -k[i + 1], k[i + 2]);
    S.c.push(c[i], c[i + 1], c[i + 2], c[i + 6], c[i + 7], c[i + 8], c[i + 3], c[i + 4], c[i + 5]);
  }
}

/** soup -> BufferGeometry (non-indexed, flat normals; with a colour attribute when withColor); null when empty */
export function toGeometry(S, withColor = false) {
  if (!S.p.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(S.p), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(S.n), 3));
  if (withColor) g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(S.c), 3));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

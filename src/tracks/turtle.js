// Laying a track out as a list of straights and corners with real radii (like a circuit drawing),
// instead of a curve through points. Each piece says how high the road is at its end, how wide it is,
// and what is along its edges. The loop is closed by spreading the small leftover gap over the lap.
//
// A piece: { s: length } or { r: radius, a: degrees (+ right, - left) }, plus any of
//   y: road height at the end (metres), hw: half width, wall: [left, right] wall heights (0 = none),
//   drop: [left, right] (true = off this edge is a fall), tag: name, shoulder, bridge: true, bank: multiplier.
// Anything left out carries over from the piece before (except bridge and tag, which default off/the last tag).
import { clamp, lerp } from '../noise.js';

// Two straights marked fit: true get their lengths worked out so the loop closes exactly.
export function fitPieces(pieces, start = { x: 0, z: 0, heading: 0 }) {
  const fit = pieces.map((p, k) => (p.fit ? k : -1)).filter((k) => k >= 0);
  if (fit.length !== 2) return pieces;
  const trial = pieces.map((p) => (p.fit ? { ...p, s: 0 } : p));
  let x = start.x, z = start.z, th = start.heading;
  const dirs = {};
  trial.forEach((p, k) => {
    if (p.fit) dirs[k] = [Math.cos(th), Math.sin(th)];
    if (p.s !== undefined) { x += Math.cos(th) * p.s; z += Math.sin(th) * p.s; }
    else { const a = p.a * Math.PI / 180, sg = Math.sign(a), r = p.r; const cx = x - Math.sin(th) * r * sg, cz = z + Math.cos(th) * r * sg; th += a; x = cx + Math.sin(th) * r * sg; z = cz - Math.cos(th) * r * sg; }
  });
  const [a, b] = fit, [ax, az] = dirs[a], [bx, bz] = dirs[b], rx = start.x - x, rz = start.z - z;
  const det = ax * bz - az * bx;
  const L1 = (rx * bz - rz * bx) / det, L2 = (ax * rz - az * rx) / det;
  const out = pieces.map((p) => ({ ...p }));
  out[a].s = L1; out[b].s = L2;
  if (L1 < 5 || L2 < 5) console.warn('fit lengths too short', L1.toFixed(1), L2.toFixed(1));
  return out;
}

export function layout(pieces, start = { x: 0, z: 0, heading: 0 }) {
  const pts = [];          // [x, z, pieceIndex + fraction]
  let x = start.x, z = start.z, th = start.heading;
  const STEP = 0.5;
  const ends = [0];
  pieces.forEach((p, k) => {
    const len = p.s !== undefined ? p.s : Math.abs(p.r * p.a * Math.PI / 180);
    const n = Math.max(1, Math.round(len / STEP));
    for (let j = 0; j < n; j++) {
      pts.push([x, z, k + j / n]);
      if (p.s !== undefined) { x += Math.cos(th) * (len / n); z += Math.sin(th) * (len / n); }
      else {
        const dth = (p.a * Math.PI / 180) / n, mid = th + dth / 2;
        const chord = 2 * p.r * Math.sin(Math.abs(dth) / 2);
        x += Math.cos(mid) * chord; z += Math.sin(mid) * chord; th += dth;
      }
    }
    ends.push(ends[ends.length - 1] + len);
  });
  // close the loop: spread the leftover gap over the lap, by distance
  const ex = x - start.x, ez = z - start.z, total = ends[ends.length - 1];
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  for (let i = 0; i < pts.length; i++) { const f = acc[i] / total; pts[i][0] -= ex * f; pts[i][1] -= ez * f; }
  return { pts, gap: Math.hypot(ex, ez), turn: (th - start.heading) * 180 / Math.PI, length: total, ends };
}

// fill the track's arrays from the pieces. T.cpAt holds piece index + fraction for every sample.
export function applyPieces(T, pieces, opts = {}) {
  const { N, cpAt } = T;
  // carry values forward
  const P = [];
  let last = { y: 0, hw: 8, wall: [0, 0], drop: [false, false], tag: '', shoulder: 30, bank: 1, style: [0, 0], roam: 22 };
  for (const p of pieces) {
    const q = { ...last, ...p };
    if (p.bridge === undefined) q.bridge = false;
    P.push(q); last = q;
  }
  const yStart = P[P.length - 1].y;          // the lap starts where the last piece ends
  const raw = new Float32Array(N);
  const TRANS = opts.widthEase ?? 10;        // metres over which the width changes at the start of a piece
  for (let i = 0; i < N; i++) {
    const k = Math.min(P.length - 1, Math.floor(cpAt[i])), f = cpAt[i] - k, p = P[k];
    const prev = k > 0 ? P[k - 1] : P[P.length - 1];
    raw[i] = lerp(prev.y, p.y, f);
    const len = p.s !== undefined ? p.s : Math.abs(p.r * p.a * Math.PI / 180);
    const into = f * len;
    T.hw[i] = lerp(prev.hw, p.hw, clamp(into / TRANS, 0, 1));
    T.wallL[i] = p.wall[0]; T.wallR[i] = p.wall[1];
    if (T.rockL) { T.rockL[i] = p.wall[0] === opts.rock || p.style[0] === 1 ? 1 : 0; T.rockR[i] = p.wall[1] === opts.rock || p.style[1] === 1 ? 1 : 0; }
    T.drop[i] = p.drop[0] || p.drop[1] ? 1 : 0;
    if (T.dropL) { T.dropL[i] = p.drop[0] ? 1 : 0; T.dropR[i] = p.drop[1] ? 1 : 0; }
    if (T.styleL && p.style) { T.styleL[i] = p.style[0]; T.styleR[i] = p.style[1]; }
    if (T.roam && p.roam !== undefined) T.roam[i] = p.roam;
    T.shoulder[i] = p.shoulder; T.bankMul[i] = p.bank;
    T.bridge[i] = p.bridge ? 1 : 0;
    T.tag[i] = Math.max(0, (opts.tags || []).indexOf(p.tag));
  }
  // soften the grade changes a little
  const W = opts.smooth ?? 4;
  for (let i = 0; i < N; i++) { let s = 0; for (let k = -W; k <= W; k++) s += raw[(i + k + N) % N]; T.py[i] = s / (2 * W + 1); }
  void yStart;
  return P;
}

// Land that holds the road up: every piece of road above minTop pushes the ground up under it, falling away at
// `slope` (metres down per metre out). Returns a function (x, z) -> height of that pushed-up land (or -1e9).
import { fbm as _fbm } from '../noise.js';
export function roadLand(T, { org, orgz, size, cell = 3, minTop = 5, slope = 1.25, rough = 2.5, lift = -0.4 }) {
  const C = cell, GN = Math.ceil(size / C) + 1, land = new Float32Array(GN * GN).fill(-1e9);
  for (let i = 0; i < T.N; i++) {
    const top = T.py[i] + lift, hwi = T.hw[i];
    if (top < minTop || (cell > 4 && i % 3)) continue;
    const reach = Math.min(420, hwi + 1 + rough + (top + 20) / slope);
    const gx0 = Math.max(0, Math.floor((T.px[i] - reach - org) / C)), gx1 = Math.min(GN - 1, Math.ceil((T.px[i] + reach - org) / C));
    const gz0 = Math.max(0, Math.floor((T.pz[i] - reach - orgz) / C)), gz1 = Math.min(GN - 1, Math.ceil((T.pz[i] + reach - orgz) / C));
    for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
      const x = org + gx * C, z = orgz + gz * C, d = Math.hypot(x - T.px[i], z - T.pz[i]);
      const h = top - slope * Math.max(0, d - hwi - 1 - _fbm(x * (0.2 / (rough + 0.01)), z * (0.2 / (rough + 0.01))) * rough);
      const k = gz * GN + gx; if (h > land[k]) land[k] = h;
    }
  }
  return (x, z) => {
    const fx = clamp((x - org) / C, 0, GN - 1.001), fz = clamp((z - orgz) / C, 0, GN - 1.001), ix = Math.floor(fx), iz = Math.floor(fz), ux = fx - ix, uz = fz - iz;
    const a = land[iz * GN + ix], b = land[iz * GN + ix + 1], c = land[(iz + 1) * GN + ix], d = land[(iz + 1) * GN + ix + 1];
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  };
}

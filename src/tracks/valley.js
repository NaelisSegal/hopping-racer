// The first track: a mountain valley with a lake, a river under a bridge, a forest climb and a ford.
// Everything that is only true of this valley lives here; world.js, scene.js and scenery.js are shared.
import { fbm, clamp, lerp, smoothstep, distToPolyline } from '../noise.js';

const HALF = 8;
export const LAKE = { x: 0, z: 20, rx: 120, rz: 85 };
// the road's centre line, seen from above (x, z), starting at the start line and heading east
const CP = [[-40, 195], [70, 190], [160, 165], [215, 100], [223, 22], [197, -38], [223, -100], [190, -165],
  [110, -185], [40, -165], [-40, -175], [-120, -150], [-185, -90], [-170, -20], [-215, 50], [-225, 130], [-200, 180], [-140, 192]];
// the river comes over the north cliff, under the bridge and into the lake; the lake drains south-west
export const RIVER = [[80, -330], [66, -262], [60, -236], [50, -172], [36, -110], [24, -58]];
export const OUTFLOW = [[-78, 82], [-125, 138], [-168, 190], [-212, 255], [-262, 340]];

function lakeDist(x, z) {           // rough metres from the lake shore, positive on land
  const dx = (x - LAKE.x) / LAKE.rx, dz = (z - LAKE.z) / LAKE.rz;
  const q = Math.hypot(dx, dz), a = Math.atan2(dz, dx);
  const wobble = 1 + 0.1 * Math.sin(a * 3 + 1.3) + 0.06 * Math.sin(a * 7 + 0.4);
  return (q / wobble - 1) * 100;
}

// ground with no river channels and no road: used to lay the road out
function baseHeight(x, z) {
  const dl = lakeDist(x, z);
  let h = 2.2 + Math.max(0, dl) * 0.05 + Math.max(0, -z) * 0.06;
  h += (fbm(x * 0.011, z * 0.011) - 0.5) * 9 * smoothstep(0, 60, dl);
  const r = Math.hypot(x / 1.1, z);
  const ring = smoothstep(285, 600, r);
  const m = fbm(x * 0.0045 + 3, z * 0.0045 + 7, 5);
  const ridge = 1 - Math.abs(2 * fbm(x * 0.013 + 40, z * 0.013, 4) - 1);
  h += Math.pow(ring, 1.25) * (120 + 260 * m) + ring * ridge * 45;
  // a cliff along the north rim, for the waterfall
  h += 58 * smoothstep(225, 262, -z - 0.0009 * (x - 60) * (x - 60));
  if (dl < 14) h = lerp(h, -7, smoothstep(14, -30, dl));
  return h;
}

// river bed heights along the river, always running downhill
const RIVER_N = 160;
const riverBed = new Float32Array(RIVER_N + 1);
export function riverPoint(t) {
  const i = Math.min(RIVER.length - 2, Math.floor(t)), f = t - i;
  return [lerp(RIVER[i][0], RIVER[i + 1][0], f), lerp(RIVER[i][1], RIVER[i + 1][1], f)];
}
{
  let low = 1e9;
  for (let k = 0; k <= RIVER_N; k++) {
    const t = (k / RIVER_N) * (RIVER.length - 1);
    const [x, z] = riverPoint(t);
    const depth = 3 + 6 * Math.exp(-Math.pow((t - 3) / 0.7, 2));      // deepest at the bridge: a small gorge
    low = Math.min(low, Math.max(baseHeight(x, z) - depth, -1.5));
    riverBed[k] = low;
  }
}
export function riverBedAt(t) {
  const u = clamp(t / (RIVER.length - 1), 0, 1) * RIVER_N, i = Math.min(RIVER_N - 1, Math.floor(u));
  return lerp(riverBed[i], riverBed[i + 1], u - i);
}

// ground with the river and the outflow cut in, still without the road
function naturalHeight(x, z) {
  let h = baseHeight(x, z);
  const [dr, tr] = distToPolyline(x, z, RIVER);
  if (dr < 26) { const bed = riverBedAt(tr); if (bed < h) h = lerp(h, bed, smoothstep(24, 6, dr)); }
  const [dout, tout] = distToPolyline(x, z, OUTFLOW);
  const wOut = 18 + 34 * Math.max(0, tout - 2.2);          // the outlet opens into a V-shaped valley through the mountains
  if (dout < wOut + 2) { const bed = -0.9 - 0.5 * tout; if (bed < h) h = lerp(h, bed, smoothstep(wOut, 4, dout)); }
  return h;
}

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export default {
  id: 'valley', name: 'Valley Loop', blurb: 'Village, forest climb, the bridge by the waterfall, rock steps and the ford.',
  loading: 'Loading the valley…',
  SIZE: 1320, G: 330, waterY: 0, halfWidth: HALF, shoulder: 30, rails: 3.5, bankScale: 9, bankMax: 0.2,
  // a dense closed line through the control points; u = which control point it is near (for placing set pieces)
  centreLine() {
    const dense = [], n = CP.length;
    for (let i = 0; i < n; i++) {
      const a = CP[(i + n - 1) % n], b = CP[i], c = CP[(i + 1) % n], d = CP[(i + 2) % n];
      for (let k = 0; k < 40; k++) dense.push([catmull(a[0], b[0], c[0], d[0], k / 40), catmull(a[1], b[1], c[1], d[1], k / 40), i + k / 40]);
    }
    return dense;
  },
  natural: naturalHeight,
  // heights and set pieces along the lap
  shape(T) {
    const { N, px, pz } = T;
    let py = T.py, tmp = new Float32Array(N);
    // height: follow the land, smoothed into gentle grades
    for (let i = 0; i < N; i++) py[i] = baseHeight(px[i], pz[i]) + 0.4;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < N; i++) {
        let sum = 0;
        for (let k = -10; k <= 10; k++) sum += py[(i + k + N) % N];
        tmp[i] = sum / 21;
      }
      [py, tmp] = [tmp, py];
    }
    T.py.set(py); py = T.py;
    for (let i = 0; i < N; i++) {
      const [dr] = distToPolyline(px[i], pz[i], RIVER);
      if (dr < 21) T.bridge[i] = 1;
      const [dout] = distToPolyline(px[i], pz[i], OUTFLOW);
      if (dout < 75) { py[i] = lerp(py[i], -0.32, smoothstep(75, 8, dout)); if (py[i] < 0.25) T.ford[i] = 1; }
    }
    // the bridge deck runs straight from bank to bank
    let b0 = -1, b1 = -1;
    for (let i = 0; i < N; i++) if (T.bridge[i]) { if (b0 < 0) b0 = i; b1 = i; }
    for (let i = b0; i <= b1; i++) py[i] = lerp(py[b0 - 1], py[b1 + 1], (i - b0 + 1) / (b1 - b0 + 2)) + 0.25 * Math.sin(Math.PI * (i - b0) / (b1 - b0));
    T.b0 = b0; T.b1 = b1;
    // rock steps on the west descent: the same drop, taken as ledges
    const s0 = T.idxOfCp(11.15), s1 = T.idxOfCp(12.25);
    const top = py[s0], bot = py[s1], drops = Math.max(3, Math.round((top - bot) / 1.3));
    for (let i = s0; i <= s1; i++) {
      const f = (i - s0) / (s1 - s0), q = Math.floor(f * drops) / drops, inTread = f * drops - Math.floor(f * drops);
      py[i] = lerp(top, bot, q + (1 / drops) * 0.18 * inTread);
      if (i > s0 && Math.floor(f * drops) !== Math.floor(((i - 1 - s0) / (s1 - s0)) * drops)) T.steps.push(i);
    }
    for (let k = 0; k < 6; k++) py[s1 + k] = lerp(py[s1], py[s1 + 6], smoothstep(0, 6, k));
    // logs lying across part of the road on the forest climb: steer round or hop over
    T.logs.push({ i: T.idxOfCp(3.45), lat0: -HALF, lat1: 0.5 }, { i: T.idxOfCp(4.1), lat0: -0.5, lat1: HALF }, { i: T.idxOfCp(4.75), lat0: -HALF, lat1: 0.5 },
      { i: T.idxOfCp(9.9), lat0: -1.5, lat1: HALF }, { i: T.idxOfCp(10.7), lat0: -HALF, lat1: 1.5 });
  },
  // A few gentle extras (26 Nov), all of them kind to a beginner: nothing here puts a machine back.
  furnish(T) {
    const { N } = T;
    // springboards before the last log pile of the lap (the road is nearly straight there): on the blocked side, so the
    // boards carry you over it
    const lg = T.logs[4];
    if (lg) T.patches.push({ i0: lg.i - 13, i1: lg.i - 5, lat0: -7, lat1: -2.4, kind: 'spring', h: 3.4 });
    // one more log pile on the home straight after the ford, with boards before it: a flourish before the line
    let f1 = -1; for (let i = 0; i < N; i++) if (T.ford[i]) f1 = i;
    if (f1 > 0 && f1 + 20 < N - 30) {
      T.logs.push({ i: f1 + 16, lat0: -0.5, lat1: HALF });
      T.patches.push({ i0: f1 + 3, i1: f1 + 11, lat0: 2.4, lat1: 7, kind: 'spring', h: 3.4 });
    }
    // three sheep wander across the road on the longest gentle stretch outside the village; a bump only costs a little speed
    let best = [0, 0], s0 = -1;
    for (let i = 90; i <= 630; i++) { const ok = i < 630 && Math.abs(T.curv[i]) < 0.0075 && !T.bridge[i] && !T.ford[i] && !T.logs.some((l) => Math.abs(l.i - i) < 22) && !T.steps.some((st) => Math.abs(st - i) < 14); if (ok && s0 < 0) s0 = i; if (!ok && s0 >= 0) { if (i - s0 > best[1] - best[0]) best = [s0, i]; s0 = -1; } }
    if (best[1] - best[0] > 16) {
      const mid = Math.round((best[0] + best[1]) / 2);
      [-4, 0, 5].forEach((off, k) => T.movers.push({ cross: true, kind: 'sheep', i0: mid + off, i1: mid + off, lat0: -HALF - 6, lat1: HALF + 6, speed: 1.3, wait: 7, phase: k * 5.5, r: 0.8, soft: 0.78 }));
      T.sheepAt = mid;
    }
  },
  // in the village the grid is the village street: the first 62 and last 22 samples
  isVillage: (T, i) => i < 62 || i > T.N - 22,
};

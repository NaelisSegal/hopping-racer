// Switchback Pass: from a village in the valley up a ladder of six hairpins on a steep face, along the ridge
// with a drop on one side, then a long fast run down the far side and back along the valley floor.
import { fbm, clamp, lerp, smoothstep } from '../noise.js';
import { layout, applyPieces, fitPieces, roadLand } from './turtle.js';

const TAGS = ['', 'village', 'valley', 'ladder', 'hairpin', 'summit', 'ridge', 'descent', 'floor', 'gallery', 'open', 'slide', 'beck', 'farm', 'corduroy', 'pond', 'home'];
const GUARD = 1.0, CUT = 3;
const CORD_H = 0.38, CORD_L = 14;      // the corduroy road's rise and the distance from one rise to the next
// wall styles (see scene.js): 1 = cut rock, 2 = dry-stone
const LEG = 60, RISE = 7.5, HP = 1.2, TIP = 14;
// The ladder: seven legs, six hairpins. On every leg the drop side has a low dry-stone wall and the uphill side is cut rock.
// Legs 3 and 5 have a rock slide across the uphill half; leg 4 runs through the avalanche gallery.
const ladder = [];
{
  let y = 16;
  for (let k = 0; k < 7; k++) {
    const north = k % 2 === 0;                 // legs alternate north and south; uphill is east, the drop is west
    const openEnd = false, openStart = false;      // (open hairpin insides were tried on 26 Nov: hopping the inside gained nothing, so every hairpin is walled)
    const w = (down, up) => (north ? [down, up] : [up, down]);
    const leg = (len, tag, down, up, more = {}) => {
      y += (RISE * len) / LEG;
      ladder.push({ s: len, y, hw: 5.5, tag, wall: w(down, up), style: w(2, 1), drop: w(down > 0, false), shoulder: 5, ...more });
    };
    const mid = LEG - (openStart ? TIP : 0) - (openEnd ? TIP : 0);
    if (openStart) leg(TIP, 'open', 0, CUT);
    if (k === 3) { leg(8, 'ladder', GUARD, CUT); leg(mid - 16, 'gallery', GUARD, CUT); leg(8, 'ladder', GUARD, CUT); }
    else if (k === 2 || k === 4) { leg(mid / 2 - 4, 'ladder', GUARD, CUT); leg(8, 'slide', GUARD, CUT); leg(mid / 2 - 4, 'ladder', GUARD, CUT); }
    else leg(mid, 'ladder', GUARD, CUT);
    if (openEnd) leg(TIP, 'open', GUARD, 0);
    if (k < 6) {
      y += HP;
      // the hairpin: guard wall round the outside; the inside is rock, or nothing on an open one
      ladder.push({ r: 10, a: north ? 180 : -180, y, tag: 'hairpin', wall: w(GUARD, openEnd ? 0 : 2.6), style: w(2, 1), drop: w(true, false) });
    }
  }
}
export const PIECES = [
  { s: 50, y: 10, hw: 7, tag: 'village', shoulder: 30, wall: [0, 0], style: [0, 0], drop: [false, false] },
  { r: 50, a: 60, y: 11, tag: 'valley' },
  { s: 18, y: 11.6 },
  { s: 22, y: 12.3, hw: 4.6, tag: 'beck', bridge: true },          // the stone bridge over the beck
  { s: 20, y: 13, hw: 7, tag: 'valley' },
  { r: 40, a: -60, y: 15 },
  { r: 22, a: -90, y: 16, hw: 6, shoulder: 12 },
  ...ladder,
  { r: 25, a: 90, y: 72, hw: 6, tag: 'summit', wall: [0, 0], style: [2, 2], drop: [false, false], shoulder: 10 },
  { s: 25, y: 73 },
  // the ridge: S-bends on packed snow with the valley far below on the right, and a wind across it
  { r: 30, a: -35, y: 72, tag: 'ridge', drop: [false, true], wall: [0, GUARD], shoulder: 6 },
  { r: 28, a: 70, y: 70 },
  { r: 30, a: -35, y: 68 },
  // down the far side, fast: long sweepers with the drop on the outside
  { r: 60, a: 90, y: 62, tag: 'descent', drop: [false, true], wall: [0, GUARD] },
  { r: 70, a: 45, y: 55, wall: [0, 0], drop: [false, false], shoulder: 16 },
  { r: 45, a: -45, y: 48 },
  { s: 50, y: 40 },
  { r: 55, a: 60, y: 34 },
  { r: 40, a: 30, y: 28 },
  // the valley floor: esses through the meadows and back to the village
  // the valley floor. First the farm, where the cows cross to the far meadow and back
  { s: 80, fit: true, y: 23.4, hw: 7, tag: 'floor', shoulder: 30 },
  { s: 60, y: 22, tag: 'farm' },
  { r: 32, a: 45, y: 21, tag: 'floor' },
  { r: 28, a: -90, y: 19 },
  { r: 32, a: 45, y: 17 },
  // the corduroy road: logs laid across a bog. It rises and falls like a washboard
  { s: 70, y: 16, tag: 'corduroy', shoulder: 14 },
  { r: 35, a: -40, y: 14, tag: 'floor', shoulder: 30 },
  { r: 30, a: 80, y: 13 },
  { r: 35, a: -40, y: 12 },
  { s: 40, y: 11 },
  { r: 40, a: 90, y: 10 },
  { s: 60, fit: true, y: 10 },
  // the mill pond, just before home: the road swings left round it. Springboards on the right throw a machine that keeps
  // straight right over the water. Too slow and you are in the pond.
  { r: 10, a: -60, y: 10, hw: 6, tag: 'pond', wall: [0, 0.8], style: [2, 2], shoulder: 2.5 },
  { r: 10, a: 120, y: 10 },
  { r: 10, a: -60, y: 10 },
  { s: 44, y: 10, hw: 7, tag: 'home', wall: [0, 0], shoulder: 30 },
  { r: 40, a: 90, y: 10, tag: 'village' },
  { s: 60, y: 10 },
];
const FITTED = fitPieces(PIECES, { x: 0, z: 0, heading: 0 });
const ORG = -700, ORGZ = -700, SIZE = 1400;
// the beck: comes down from the high northern range, under the stone bridge on the valley road, into the tarn
export const BECK = [[178, -340], [150, -210], [141, -115], [128, -35], [113, 28], [107.5, 50], [99, 76], [84, 104], [66, 128]];
export const TARN = { x: 52, z: 142, rx: 46, rz: 30, y: 6.2 };
export const POND_Y = 9.3;      // the mill pond's surface (its bed is dug below the tarn's level, so the game knows it as water)
function beckDist(x, z) {
  let best = 1e9, bt = 0;
  for (let k = 0; k < BECK.length - 1; k++) {
    const [ax, az] = BECK[k], [bx, bz] = BECK[k + 1], dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) { best = d; bt = k + t; }
  }
  return [best, bt];
}
export function beckPoint(t) { const i = Math.min(BECK.length - 2, Math.floor(t)), f = t - i; return [lerp(BECK[i][0], BECK[i + 1][0], f), lerp(BECK[i][1], BECK[i + 1][1], f)]; }
function base(x, z) {
  // a broad valley floor, mountains all round, high peaks to the north
  let h = 8 + (fbm(x * 0.01 + 4, z * 0.01) - 0.5) * 5;
  const m = fbm(x * 0.004 + 1, z * 0.004 + 6, 5), ridge = 1 - Math.abs(2 * fbm(x * 0.009 + 30, z * 0.009, 4) - 1);
  const r = Math.hypot(x - 150, (z + 60) * 1.2);
  // (the southern wall starts further out and climbs more gently than the others, so it carries forest, not a grey face)
  const south = smoothstep(120, 260, z);
  const ring = smoothstep(lerp(260, 330, south), lerp(520, 700, south), r);
  h += Math.pow(ring, 1.3) * (90 + 260 * m) * lerp(1, 0.75, south) + ring * ridge * 50;
  h += smoothstep(-40, -300, z) * (70 + 150 * m) + smoothstep(-20, -140, z) * ridge * 30;          // the high range to the north
  return h;
}
export default {
  id: 'pass', name: 'Switchback Pass', blurb: 'Six hairpins up a mountain past rock slides, a windy snow ridge, and a long fast way down.',
  loading: 'Loading the pass…',
  laps: 2, ORG, ORGZ, SIZE, G: 480, waterY: TARN.y, tarn: TARN, halfWidth: 7, shoulder: 12, bankScale: 8, bankMax: 0.14, tags: TAGS, rails: 1.1,
  centreLine() { return layout(FITTED).pts; },
  shape(T) {
    applyPieces(T, FITTED, { tags: TAGS });
    for (let i = 0; i < T.N; i++) if (T.bridge[i]) { if (T.b0 < 0) T.b0 = i; T.b1 = i; }
    // the corduroy road: a washboard, one rise every 14 m, easing in and out at its ends
    { const co = []; for (let i = 0; i < T.N; i++) if (TAGS[T.tag[i]] === 'corduroy') co.push(i);
      co.forEach((i, k) => { const d = k * T.STEP, len = co.length * T.STEP, ease = Math.min(1, d / 8, (len - d) / 8); T.py[i] += CORD_H * ease * Math.sin((d / CORD_L) * 2 * Math.PI); }); }
    // rock slides: boulders across the uphill half of two ladder legs
    const runs = []; let cur = null;
    for (let i = 0; i < T.N; i++) { if (TAGS[T.tag[i]] === 'slide') { if (!cur) { cur = [i, i]; runs.push(cur); } else cur[1] = i; } else cur = null; }
    T.LOG_H = 1.35;
    runs.forEach(([a, b], k) => {
      const i = Math.round((a + b) / 2), up = T.wallL[i] >= 2 ? -1 : 1, h = T.hw[i];      // the uphill side is the one with the rock wall
      T.logs.push(up < 0 ? { i, lat0: -h, lat1: 0.2 + k * 0.6 } : { i, lat0: -0.2 - k * 0.6, lat1: h });
    });
  },
  furnish(T) {
    // packed snow on the summit and the ridge: the foot cannot push sideways much
    const idx = (tag) => { const out = []; for (let i = 0; i < T.N; i++) if (TAGS[T.tag[i]] === tag) out.push(i); return out; };
    const snow = [...idx('summit'), ...idx('ridge')];
    if (snow.length) T.patches.push({ i0: snow[0] + 6, i1: snow[snow.length - 1] - 4, lat0: -20, lat1: 20, kind: 'ice' });
    T.windRun = [idx('ridge')[0] - 6, idx('ridge').pop() + 10];
    for (const i of idx('gallery')) T.roof[i] = 7.6;
    // three cows at the farm: they walk across in a loose file, stand in the far meadow, and come back
    const fa = idx('farm');
    if (fa.length) [0.35, 0.5, 0.65].forEach((f, k) => { const i = fa[Math.round(f * (fa.length - 1))], h = T.hw[i]; T.movers.push({ cross: true, kind: 'cow', i0: i, i1: i, lat0: -h - 7, lat1: h + 7, speed: 1.9, wait: 6, phase: 4 - k * 2.2, r: 1.05 }); });
    T.farm = fa;
    // the springboards before the mill pond: right of the middle, from 16 m before the bend to 2 m into it (long enough that a
    // machine at full speed always comes down on them once)
    const po = idx('pond');
    if (po.length) { T.patches.push({ i0: po[0] - 8, i1: po[0] + 1, lat0: 0.2, lat1: 3.8, kind: 'spring', h: 7 }); T.pondRun = po; }
  },
  // a cross wind on the ridge, in gusts, towards the drop. It only pushes machines that are in the air.
  gust(time) { const g = Math.sin(time * 0.62) + 0.55 * Math.sin(time * 1.7 + 1); return Math.max(0, g - 0.25) * 0.8; },
  wind(T, i, time) {
    if (!T.windRun || i < T.windRun[0] || i > T.windRun[1]) return 0;
    const edge = Math.min(1, (i - T.windRun[0]) / 8, (T.windRun[1] - i) / 8);
    return 6.5 * edge * this.gust(time);
  },
  prepareNatural(T) {
    // the mountain: the land is held up under the road, steep for the first few metres and then falling away gently,
    // so the ladder climbs a real mountainside and not a bank
    const near = roadLand(T, { org: ORG, orgz: ORGZ, size: SIZE, minTop: 12, slope: 0.9, rough: 4 });
    const far = roadLand(T, { org: ORG, orgz: ORGZ, size: SIZE, cell: 8, minTop: 20, slope: 0.34, rough: 26, lift: -5 });
    // the beck's bed runs downhill all the way
    const BN = 200, bed = new Float32Array(BN + 1), tMax = BECK.length - 1;
    // ...but never standing over a lower piece of road: it starts 3 m under every road and may rise a quarter of a metre per metre away
    const CC = 5, CN = Math.ceil(SIZE / CC) + 1, ceil = new Float32Array(CN * CN).fill(1e9);
    for (let i = 0; i < T.N; i += 2) {
      const reach = 220, y0 = T.py[i] - 3;
      const gx0 = Math.max(0, Math.floor((T.px[i] - reach - ORG) / CC)), gx1 = Math.min(CN - 1, Math.ceil((T.px[i] + reach - ORG) / CC));
      const gz0 = Math.max(0, Math.floor((T.pz[i] - reach - ORGZ) / CC)), gz1 = Math.min(CN - 1, Math.ceil((T.pz[i] + reach - ORGZ) / CC));
      for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
        const d = Math.hypot(ORG + gx * CC - T.px[i], ORGZ + gz * CC - T.pz[i]), c = y0 + 0.24 * Math.max(0, d - T.hw[i] - 3);
        const k = gz * CN + gx; if (c < ceil[k]) ceil[k] = c;
      }
    }
    const ceilAt = (x, z) => {
      const fx = clamp((x - ORG) / CC, 0, CN - 1.001), fz = clamp((z - ORGZ) / CC, 0, CN - 1.001), ix = Math.floor(fx), iz = Math.floor(fz), ux = fx - ix, uz = fz - iz;
      const a = ceil[iz * CN + ix], b = ceil[iz * CN + ix + 1], c = ceil[(iz + 1) * CN + ix], d = ceil[(iz + 1) * CN + ix + 1];
      return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
    };
    const raw = (x, z) => Math.max(base(x, z), near(x, z), Math.min(far(x, z), ceilAt(x, z)));
    { let low = 1e9; for (let k = 0; k <= BN; k++) { const [x, z] = beckPoint((k / BN) * tMax); low = Math.min(low, Math.max(raw(x, z) - 3.4, TARN.y - 0.9)); bed[k] = low; } }
    const bedAt = (t) => { const u = clamp(t / tMax, 0, 1) * BN, i = Math.min(BN - 1, Math.floor(u)); return lerp(bed[i], bed[i + 1], u - i); };
    this.beckBedAt = bedAt;
    // the pond lies in the bend of the road, across the straight line the road would have taken
    const po = []; for (let i = 0; i < T.N; i++) if (TAGS[T.tag[i]] === 'pond') po.push(i);
    const pa = po[0], pb = po[po.length - 1], mx = (T.px[pa] + T.px[pb]) / 2, mz = (T.pz[pa] + T.pz[pb]) / 2;
    const pond = this.pond = { x: mx - T.tz[pa] * 2.6, z: mz + T.tx[pa] * 2.6, rx: 7.6, rz: 10.8 };
    return (x, z) => {
      let h = raw(x, z);
      const [d, t] = beckDist(x, z);
      if (d < 20) { const b = bedAt(t); if (b < h) h = lerp(h, b, smoothstep(18, 3.5, d)); }
      const q = Math.hypot((x - TARN.x) / TARN.rx, (z - TARN.z) / TARN.rz) * (1 + 0.12 * Math.sin(Math.atan2(z - TARN.z, x - TARN.x) * 3 + 1));
      if (q < 1.5) h = lerp(h, TARN.y - 2.6, smoothstep(1.5, 0.75, q));
      // the mill pond: level banks round it, then steep down
      const pd = Math.hypot((x - pond.x) / pond.rx, (z - pond.z) / pond.rz);
      const pr = Math.hypot(x - pond.x, z - pond.z);
      if (pr < 70) h = lerp(h, POND_Y + 0.6 + (fbm(x * 0.03, z * 0.03) - 0.5) * 1.2, smoothstep(70, 30, pr));      // a level green round the mill
      if (pd < 1.3) h = lerp(h, TARN.y - 1.6, smoothstep(1.12, 0.86, pd));
      return h;
    };
  },
};

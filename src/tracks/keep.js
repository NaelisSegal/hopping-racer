// Crag Keep: a castle on a rock. Courtyard start, through the gatehouse, round the ramparts, down the cliff road
// in hairpins, over the moat, through the siege field and back up round the great tower.
import { fbm, clamp, lerp, smoothstep } from '../noise.js';
import { layout, applyPieces, fitPieces } from './turtle.js';

const TAGS = ['', 'court', 'gate', 'rampart', 'tower', 'ramp', 'cliff', 'hairpin', 'moat', 'field', 'climb', 'spiral', 'inner', 'bastion', 'barricade', 'sunk', 'ledge', 'under'];
const LOW = 0.9, PAR = 1.3, TIP = 1.2, STONE = 3.4, ROCK = 5, GATE = 3.4;      // (the gatehouses are drawn over the gate walls)
// wall styles (see scene.js): 0 castle stone, 1 cut rock, 3 nothing drawn, 4 parapet with battlements, 5 stone that holds a bank up
// Where the walls are low you can see out, and a high hop clears them. What is on the other side decides if that helps:
// road is road, anything else puts you back.
export const PIECES = [
  // the courtyard: the start line is in the middle of it (the last piece is the other half). Low walls, the keep in view.
  { s: 60, y: 28, hw: 9, wall: [LOW, LOW], style: [0, 0], drop: [false, false], tag: 'court', shoulder: 6, bank: 0 },
  { s: 34, hw: 5.5, wall: [GATE, GATE], tag: 'gate' },
  // the ramparts: battlements on the outside (the land far below), a low wall on the yard side, tall walls at the tower corners
  { r: 18, a: 90, y: 30, hw: 6, wall: [STONE, LOW], style: [4, 0], drop: [true, true], tag: 'rampart', bank: 1 },
  { s: 90, y: 31, wall: [PAR, LOW] },
  { r: 12, a: -90, tag: 'tower', wall: [PAR, STONE] },
  { s: 30, tag: 'rampart', wall: [PAR, LOW] },
  { r: 12, a: 90, tag: 'tower', wall: [STONE, LOW] },
  { s: 40, tag: 'rampart', wall: [PAR, LOW] },
  { r: 16, a: 90, tag: 'tower', wall: [STONE, LOW] },
  // down along the south wall
  { s: 120, fit: true, y: 27, tag: 'ramp', wall: [PAR, LOW] },
  // the bastion: the wall road swings out round a walled garden and back. Springboards on the right of the way in
  // throw a machine that keeps straight right over the garden and onto the road beyond.
  { r: 10, a: -75, y: 26.7, hw: 5.5, tag: 'bastion', wall: [PAR, PAR], style: [4, 4], drop: [true, false] },
  { r: 10, a: 150, y: 26.3 },
  { r: 10, a: -75, y: 26 },
  // the sunken ramp out through the postern
  { s: 50, y: 24, hw: 6, tag: 'sunk', wall: [3, 3], style: [5, 5] },
  { r: 14, a: -90, y: 22, wall: [3, PAR], style: [5, 4], drop: [false, true] },
  // the cliff road: three hairpins, each leg lower than the last. Towards each hairpin the inside wall stops and a paved
  // terrace begins: from it you can drop straight onto the leg below.
  { s: 16, y: 20.8, hw: 6.5, tag: 'cliff', wall: [ROCK, PAR], style: [1, 4], drop: [false, true] },
  { s: 24, y: 19, tag: 'ledge', wall: [ROCK, 0], style: [1, 3] },
  { r: 11, a: 180, y: 17, tag: 'hairpin', wall: [PAR, TIP], style: [4, 0], drop: [true, false] },
  { s: 24, y: 14.12, tag: 'under', wall: [PAR, ROCK], style: [4, 3], drop: [true, false] },
  { s: 26, y: 11, tag: 'ledge', wall: [0, ROCK], style: [3, 1] },
  { r: 11, a: -180, y: 9, tag: 'hairpin', wall: [TIP, PAR], style: [0, 4], drop: [false, true] },
  { s: 26, y: 6.66, tag: 'under', wall: [ROCK, PAR], style: [3, 4], drop: [false, true] },
  { s: 24, y: 4.5, tag: 'ledge', wall: [ROCK, 0], style: [1, 3] },
  { r: 11, a: 180, y: 3.5, tag: 'hairpin', wall: [PAR, TIP], style: [4, 0], drop: [true, false] },
  { s: 24, y: 3.3, tag: 'under', wall: [0, 3.6], style: [0, 3], drop: [false, false] },
  // the low ground: the drowned causeway through the mere, the siege field
  { s: 60, fit: true, y: 3, hw: 7, wall: [0, 0], style: [0, 0], tag: 'field', shoulder: 30 },
  { r: 40, a: -90, y: 1.5 },
  { s: 46, y: 1.3, hw: 6.2, tag: 'moat', shoulder: 2.5 },
  { r: 55, a: 90, y: 3, hw: 7, tag: 'field', shoulder: 30 },
  { s: 70, tag: 'barricade' },
  { r: 45, a: 90, tag: 'field' },
  // the climb back up the north side (barrels roll down it), and in through the inner gate
  { s: 90, y: 14, tag: 'climb', wall: [PAR, 4], style: [4, 1], drop: [true, false], shoulder: 10 },
  { r: 28, a: 90, y: 20, wall: [STONE, 4], style: [0, 1] },
  { r: 20, a: -90, y: 26, tag: 'spiral', wall: [PAR, STONE], style: [4, 0], drop: [true, false] },
  { s: 30, y: 28, hw: 6, wall: [GATE, GATE], style: [0, 0], drop: [false, false], tag: 'inner' },
  { s: 60, hw: 9, wall: [LOW, LOW], tag: 'court', shoulder: 6, bank: 0 },
];

const FITTED = fitPieces(PIECES);

// the castle's footprint on top of the rock (seen from above), and the mere the bridge crosses
const PLATEAU = [[-104, -14], [104, -14], [124, 96], [178, 112], [182, 204], [60, 214], [-48, 216], [-104, 150]];
const MERE = { x: -195, z: 122, rx: 21, rz: 60 };
function inPoly(x, z, P) {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i], [xj, zj] = P[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
function polyDist(x, z, P) {
  let best = 1e9;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, az] = P[j], [bx, bz] = P[i], dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}
const ORG = -500, ORGZ = -380, SIZE = 1000;
function base(x, z) {
  let h = 1.8 + (fbm(x * 0.012 + 5, z * 0.012) - 0.5) * 3.5;
  // hills and far mountains all round, so the castle sits in a wide bowl
  const cx = x + 30, cz = z - 95, r = Math.hypot(cx, cz);
  const ring = smoothstep(300, 470, r), m = fbm(x * 0.006 + 2, z * 0.006 + 8, 5);
  h += Math.pow(ring, 1.4) * (40 + 120 * m) + smoothstep(220, 330, r) * 10 * fbm(x * 0.02, z * 0.02);
  // the mere
  const q = Math.hypot((x - MERE.x) / MERE.rx, (z - MERE.z) / MERE.rz);
  if (q < 1.6) h = lerp(h, -2.2, smoothstep(1.6, 0.9, q));
  return h;
}

export default {
  id: 'keep', name: 'Crag Keep', blurb: 'A castle on a rock: the ramparts, hairpin ledges to drop off, the drowned causeway, and barrels on the climb home.',
  loading: 'Loading the keep…',
  G: 400, waterY: 0.4, halfWidth: 8, shoulder: 6, bankScale: 6, bankMax: 0.12,
  tags: TAGS,
  centreLine() { return layout(FITTED).pts; },
  ORG, ORGZ, SIZE, plateau: PLATEAU, mere: MERE,
  shape(T) {
    applyPieces(T, FITTED, { tags: TAGS, rock: -1 });
    const run = (tag) => { const out = []; for (let i = 0; i < T.N; i++) if (TAGS[T.tag[i]] === tag) out.push(i); return out; };
    // the siege field: a stake barricade across the right half, a palisade with a gap in the middle, another across the right half.
    // The left lane is the springboard's: over the palisade in one go.
    const bi = run('barricade');
    if (bi.length) {
      const at = (f) => bi[Math.round(f * (bi.length - 1))], h = 7;
      T.LOG_H = 1.7;
      T.logs.push({ i: at(0.12), lat0: -0.6, lat1: h }, { i: at(0.55), lat0: -h, lat1: -3.2 }, { i: at(0.55), lat0: 3.2, lat1: h }, { i: at(0.92), lat0: -0.6, lat1: h });
      T.palisade = at(0.55);
    }
  },
  furnish(T) {
    const run = (tag) => { const out = [[]]; for (let i = 0; i < T.N; i++) { if (TAGS[T.tag[i]] === tag) out[out.length - 1].push(i); else if (out[out.length - 1].length) out.push([]); } return out.filter((r) => r.length); };
    // the three terraces: one in the inside of each cliff hairpin, level with the upper leg, as long as the open stretch of wall
    const ledges = run('ledge');
    T.terraces = ledges.map((r, k) => {
      const a = r[0], b = r[r.length - 1], side = T.wallL[a] > 0 ? 1 : -1;        // the terrace is on the side with no wall
      const len = (b - a + 1) * T.STEP, s = ((a + b) / 2) * T.STEP;
      return T.addDeck({ s, lat: side * (T.hw[a] + 4.5), len: len + 2.1, wid: 9.3, y0: T.py[a], y1: T.py[b], joins: side, look: 'terrace', side, k });      // (its ends meet the walls' ends)
    });
    // springboards: a long plank ramp on the left of the siege field, before the palisade. Land on it and it throws you over.
    const bi = run('barricade')[0];
    if (bi) T.patches.push({ i0: bi[Math.round(bi.length * 0.2)], i1: bi[Math.round(bi.length * 0.42)], lat0: -6.4, lat1: -2.6, kind: 'spring', h: 4.2 });
    // and the boards before the bastion: right of the middle, from 14 m before the road swings out to 4 m into the bend
    const ba = run('bastion')[0];
    if (ba) { T.patches.push({ i0: ba[0] - 7, i1: ba[0] + 2, lat0: 0.2, lat1: 3.6, kind: 'spring', h: 7 }); T.bastion = ba; }
    // the drowned causeway: three places where the slabs have gone and the water stands over the road. Each landing in it is slow.
    const mo = run('moat')[0];
    if (mo) {
      const at = (f) => mo[Math.round(f * (mo.length - 1))];
      T.patches.push({ i0: at(0.1), i1: at(0.26), lat0: -6.3, lat1: 0.4, kind: 'water' }, { i0: at(0.42), i1: at(0.58), lat0: -0.4, lat1: 6.3, kind: 'water' }, { i0: at(0.74), i1: at(0.9), lat0: -6.3, lat1: 0.4, kind: 'water' });
    }
    // barrels roll down the climb, one lane after another
    const cl = run('climb')[0];
    if (cl) {
      const top = cl[cl.length - 1] - 2, bottom = cl[0] + 8;
      [-3.4, 2.6, -0.4, 3.6, -2.4].forEach((lat, k) => T.movers.push({ i0: top, i1: bottom, lat, period: 11.5, phase: k * 2.3, speed: 12, r: 0.75 }));
    }
  },
  // the rock: the land is pushed up under every high piece of road and falls away steeply, the castle's yard is flat on top
  prepareNatural(T) {
    const C = 3, GN = Math.ceil(SIZE / C) + 1, crag = new Float32Array(GN * GN).fill(-1e9);
    for (let i = 0; i < T.N; i++) {
      const top = T.py[i] - 0.4, hwi = T.hw[i];
      if (top < 5) continue;
      const reach = hwi + 1 + (top - 2) / 1.25;
      const gx0 = Math.max(0, Math.floor((T.px[i] - reach - ORG) / C)), gx1 = Math.min(GN - 1, Math.ceil((T.px[i] + reach - ORG) / C));
      const gz0 = Math.max(0, Math.floor((T.pz[i] - reach - ORGZ) / C)), gz1 = Math.min(GN - 1, Math.ceil((T.pz[i] + reach - ORGZ) / C));
      for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
        const x = ORG + gx * C, z = ORGZ + gz * C, d = Math.hypot(x - T.px[i], z - T.pz[i]);
        const n = fbm(x * 0.08, z * 0.08) * 2.5;
        const h = top - 1.25 * Math.max(0, d - hwi - 1 - n);
        const k = gz * GN + gx; if (h > crag[k]) crag[k] = h;
      }
    }
    const cragAt = (x, z) => {
      const fx = clamp((x - ORG) / C, 0, GN - 1.001), fz = clamp((z - ORGZ) / C, 0, GN - 1.001), ix = Math.floor(fx), iz = Math.floor(fz), ux = fx - ix, uz = fz - iz;
      const a = crag[iz * GN + ix], b = crag[iz * GN + ix + 1], c = crag[(iz + 1) * GN + ix], d = crag[(iz + 1) * GN + ix + 1];
      return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
    };
    return (x, z) => {
      let h = base(x, z);
      h = Math.max(h, cragAt(x, z));
      if (inPoly(x, z, PLATEAU)) h = Math.max(h, 27.4 + (fbm(x * 0.05, z * 0.05) - 0.5) * 0.6);
      else { const d = polyDist(x, z, PLATEAU); if (d < 30) h = Math.max(h, 27.4 - 1.3 * d - fbm(x * 0.07, z * 0.07) * 3); }
      return h;
    };
  },
};

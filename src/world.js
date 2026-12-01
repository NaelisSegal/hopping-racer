// A track and its land as numbers: where the road runs, how high the ground is anywhere,
// and what a hopper is standing on. No drawing here. Each track's own shape lives in src/tracks/.
import { clamp, lerp, smoothstep } from './noise.js';
import { TRACKS, DEFAULT_TRACK } from './tracks/index.js';

// the valley's road width; tracks may vary it along the lap (T.hw)
export const ROAD_W = 16, HALF = ROAD_W / 2;
export const LEG = 2.3;        // hip above the foot when the leg is at rest (TUNE.LEG_REST)

// ---------------------------------------------------------------- the track
export function buildTrack(def) {
  // 1. the track's own centre line (closed, dense), re-spaced to one point every STEP metres
  const dense = def.centreLine();
  const acc = [0];
  for (let i = 1; i <= dense.length; i++) {
    const p = dense[i % dense.length], q = dense[i - 1];
    acc.push(acc[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1]));
  }
  const length = acc[dense.length];
  const N = Math.round(length / 2), STEP = length / N;
  const px = new Float32Array(N), pz = new Float32Array(N), cpAt = new Float32Array(N);
  let j = 0;
  for (let i = 0; i < N; i++) {
    const s = i * STEP;
    while (acc[j + 1] < s) j++;
    const f = (s - acc[j]) / (acc[j + 1] - acc[j]);
    const p = dense[j], q = dense[(j + 1) % dense.length];
    px[i] = lerp(p[0], q[0], f); pz[i] = lerp(p[1], q[1], f); cpAt[i] = p[2];
  }
  // 2. direction, the side vector, and how sharply it turns (positive = turning right)
  const tx = new Float32Array(N), tz = new Float32Array(N), curv = new Float32Array(N), bank = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i + N - 1) % N, b = (i + 1) % N;
    const dx = px[b] - px[a], dz = pz[b] - pz[a], l = Math.hypot(dx, dz);
    tx[i] = dx / l; tz[i] = dz / l;
  }
  const raw = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i + N - 1) % N, b = (i + 1) % N;
    const cross = tx[a] * tz[b] - tz[a] * tx[b];       // sin of the turn over 2 steps; + = clockwise seen from above = right
    raw[i] = Math.asin(clamp(cross, -1, 1)) / (2 * STEP);
  }
  for (let i = 0; i < N; i++) {
    let sum = 0;
    for (let k = -5; k <= 5; k++) sum += raw[(i + k + N) % N];
    curv[i] = sum / 11;
  }
  const filled = (v, Type = Float32Array) => { const a = new Type(N); a.fill(v); return a; };
  const T = {
    N, STEP, length, px, pz, tx, tz, curv, bank, cpAt, def,
    py: new Float32Array(N),
    hw: filled(def.halfWidth ?? HALF),            // half the road width
    wallL: filled(0), wallR: filled(0),           // wall height above the road edge on the left / right (0 = none)
    rockL: new Uint8Array(N), rockR: new Uint8Array(N),   // that wall is a cut rock face, not built stone
    shoulder: filled(def.shoulder ?? 30),         // how far out the land is eased to the road's height
    bankMul: filled(1),
    bridge: new Uint8Array(N), ford: new Uint8Array(N),
    drop: new Uint8Array(N),                      // off the edge here is a fall: back on the road
    dropL: new Uint8Array(N), dropR: new Uint8Array(N),   // which edge that is (drop = either)
    styleL: new Uint8Array(N), styleR: new Uint8Array(N), // how a wall is built: 0 castle stone, 1 cut rock, 2 dry-stone, 3 open ledge (no wall drawn)
    roam: filled(22),
    roof: filled(0),                              // a roof over the road here, this many metres above it (the camera stays under it)                             // how far past the road edge a machine may wander before it is eased back
    decks: [],                                    // extra flat things to land on beside the road: slabs, steps, stages (see addDeck)
    patches: [],                                  // parts of the road with a different surface: { i0, i1, lat0, lat1, kind, h }
    movers: [],                                   // things that roll along the road: { i0, i1, lat, period, phase, speed, r }
    tag: new Uint8Array(N),                       // which part of the lap (the track's own list of names)
    gap: { i0: 0, i1: 0, lat0: -HALF, lat1: -HALF }, steps: [], logs: [], LOG_H: 1.5, b0: -1, b1: -1,
  };
  // a deck: a rectangle to land on, set out from a place on the lap. s: metres along, lat: across (+ right),
  // turn: degrees off the road's direction, len and wid in metres, y0/y1: its height at the near and far end.
  T.addDeck = (d) => {
    const p = T.pos(d.s, d.lat || 0), th = Math.atan2(p.dz, p.dx) + ((d.turn || 0) * Math.PI) / 180;
    const deck = { ...d, x: p.x, z: p.z, ux: Math.cos(th), uz: Math.sin(th), hl: d.len / 2, hwid: d.wid / 2, y0: d.y0, y1: d.y1 ?? d.y0, i: p.i };
    // its height a metres along from its middle: straight from y0 to y1, or (joins: a side of the road) level with
    // that edge of the road all the way, so there is no step up where the road tilts into a bend
    deck.yAt = (a) => lerp(deck.y0, deck.y1, (a + deck.hl) / (2 * deck.hl));
    if (d.joins) {
      const n = Math.max(2, Math.round(d.len)), ys = [], b = -d.joins * deck.hwid;
      for (let k = 0; k <= n; k++) {
        const a = -deck.hl + (2 * deck.hl * k) / n, q = T.nearest(deck.x + a * deck.ux - b * deck.uz, deck.z + a * deck.uz + b * deck.ux, deck.i);
        ys.push(T.surface(q.i, q.f, d.joins * T.halfAt(q.i, q.f)) + 0.02);
      }
      deck.y0 = ys[0]; deck.y1 = ys[n];
      deck.yAt = (a) => { const u = clamp(((a + deck.hl) / (2 * deck.hl)) * n, 0, n - 0.0001), k = Math.floor(u); return lerp(ys[k], ys[k + 1], u - k); };
    }
    T.decks.push(deck); return deck;
  };
  T.deckAt = (x, z) => {
    for (const d of T.decks) {
      const ex = x - d.x, ez = z - d.z, a = ex * d.ux + ez * d.uz, b = -ex * d.uz + ez * d.ux;
      if (Math.abs(a) <= d.hl && Math.abs(b) <= d.hwid) return { d, y: d.yAt(a) };
    }
    return null;
  };
  T.idxOfCp = (c) => { let best = 0, bd = 1e9; for (let i = 0; i < N; i++) { const d = Math.abs(cpAt[i] - c); if (d < bd) { bd = d; best = i; } } return best; };
  // 3. heights and set pieces: the track's own
  def.shape(T);
  for (let i = 0; i < N; i++) if (T.drop[i] && !T.dropL[i] && !T.dropR[i]) { T.dropL[i] = 1; T.dropR[i] = 1; }
  // 4. banking through the corners, then the bridge rails as walls
  const bs = def.bankScale ?? 9, bm = def.bankMax ?? 0.2;
  for (let i = 0; i < N; i++) bank[i] = clamp(curv[i] * bs, -bm, bm) * T.bankMul[i];
  if (def.rails) for (let i = 0; i < N; i++) if (T.bridge[i]) { T.wallL[i] = Math.max(T.wallL[i], def.rails); T.wallR[i] = Math.max(T.wallR[i], def.rails); }
  const { py, hw } = T;
  const LOG_HALF_LEN = 0.9;

  // nearest place on the centre line. hint = a sample index near the answer (or -1 to search everywhere).
  // y (optional): the hip height, so a search everywhere prefers road at about the right level (tracks that pass above themselves)
  T.nearest = (x, z, hint, y) => {
    let best = 0, bd = 1e18;
    if (hint < 0) {
      for (let i = 0; i < N; i++) {
        let d = (px[i] - x) ** 2 + (pz[i] - z) ** 2;
        if (y !== undefined) { const dy = Math.max(0, Math.abs(y - LEG - py[i]) - 2); d += 9 * dy * dy; }
        if (d < bd) { bd = d; best = i; }
      }
    } else {
      for (let k = -14; k <= 14; k++) {
        const i = (hint + k + N) % N, d = (px[i] - x) ** 2 + (pz[i] - z) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      if (bd > 60 * 60) return T.nearest(x, z, -1, y);
    }
    // which side of the sample is the point on: project on the direction
    let along = (x - px[best]) * tx[best] + (z - pz[best]) * tz[best];
    let i = best;
    if (along < 0) { i = (best + N - 1) % N; along += STEP; }
    const f = clamp(along / STEP, 0, 1), i2 = (i + 1) % N;
    const cx = lerp(px[i], px[i2], f), cz = lerp(pz[i], pz[i2], f);
    const dirx = lerp(tx[i], tx[i2], f), dirz = lerp(tz[i], tz[i2], f);
    const lat = (x - cx) * -dirz + (z - cz) * dirx;      // + = right of the direction of travel
    return { i, f, lat, near: best };
  };
  T.halfAt = (i, f) => lerp(hw[i], hw[(i + 1) % N], f);
  // height of the road surface at a place across it; null where the deck is missing
  const gap = T.gap, logs = T.logs;
  T.surface = (i, f, lat) => {
    const i2 = (i + 1) % N;
    if (i >= gap.i0 && i < gap.i1 && lat > gap.lat0 - 2 && lat < gap.lat1) return null;
    let y = lerp(py[i], py[i2], f) - lat * lerp(bank[i], bank[i2], f);
    for (const lg of logs) {
      const ds = ((i - lg.i + N + N / 2) % N - N / 2 + f) * STEP;
      if (Math.abs(ds) < LOG_HALF_LEN && lat > lg.lat0 && lat < lg.lat1) y += T.LOG_H * Math.sqrt(1 - (ds / LOG_HALF_LEN) ** 2);
    }
    return y;
  };
  T.pos = (s, lat = 0) => {          // world position for a distance along the lap and a place across the road
    const u = (((s / STEP) % N) + N) % N, i = Math.floor(u), f = u - i, i2 = (i + 1) % N;
    const dx = lerp(tx[i], tx[i2], f), dz = lerp(tz[i], tz[i2], f);
    return { x: lerp(px[i], px[i2], f) - dz * lat, z: lerp(pz[i], pz[i2], f) + dx * lat, y: lerp(py[i], py[i2], f) - lat * lerp(bank[i], bank[i2], f), dx, dz, i };
  };
  T.heading = (i) => Math.atan2(tx[i], -tz[i]);
  // which surface patch (ice, mud, springboard...) is at this place on the road, if any
  T.patchAt = (i, lat) => {
    for (const p of T.patches) {
      const inRun = p.i0 <= p.i1 ? i >= p.i0 && i <= p.i1 : i >= p.i0 || i <= p.i1;
      if (inRun && lat >= p.lat0 && lat <= p.lat1) return p;
    }
    return null;
  };
  // decks and anything else that needs T.pos: the track's own, after the road is complete
  if (def.furnish) def.furnish(T);
  return T;
}

// ---------------------------------------------------------------- everything together
export function buildWorld(id = DEFAULT_TRACK) {
  const def = typeof id === 'string' ? (TRACKS[id] || TRACKS[DEFAULT_TRACK]) : id;
  const track = buildTrack(def);
  const { N, px, pz, py, hw, shoulder } = track;
  const natural = def.prepareNatural ? def.prepareNatural(track) : def.natural;
  // samples sorted into squares, so "which bit of track is near here" stays cheap
  const HC = 16, hash = new Map();
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (let i = 0; i < N; i++) {
    const key = Math.floor(px[i] / HC) + ',' + Math.floor(pz[i] / HC);
    if (!hash.has(key)) hash.set(key, []);
    hash.get(key).push(i);
    minX = Math.min(minX, px[i]); maxX = Math.max(maxX, px[i]); minZ = Math.min(minZ, pz[i]); maxZ = Math.max(maxZ, pz[i]);
  }
  const RINGS = 14;
  function nearestSample(x, z) {
    const cx = Math.floor(x / HC), cz = Math.floor(z / HC);
    let best = -1, bd = 1e18;
    for (let r = 0; r <= RINGS; r++) {
      if (best >= 0 && (r - 1) * HC > Math.sqrt(bd)) break;
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
        if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
        const list = hash.get((cx + a) + ',' + (cz + b)); if (!list) continue;
        for (const i of list) { const d = (px[i] - x) ** 2 + (pz[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
      }
    }
    return best;
  }
  // the land on a grid, with the road pressed into it
  const SIZE = def.SIZE, G = def.G, CELL = SIZE / G, ORG = def.ORG ?? -SIZE / 2, ORGZ = def.ORGZ ?? ORG;
  const hgt = new Float32Array((G + 1) * (G + 1));
  const roadDist = new Float32Array((G + 1) * (G + 1));
  const near = new Int32Array((G + 1) * (G + 1));
  for (let gz = 0; gz <= G; gz++) {
    for (let gx = 0; gx <= G; gx++) {
      const x = ORG + gx * CELL, z = ORGZ + gz * CELL, k = gz * (G + 1) + gx;
      let h = natural(x, z), d = 1e9, ni = -1;
      if (x > minX - 230 && x < maxX + 230 && z > minZ - 230 && z < maxZ + 230) {
        const s = nearestSample(x, z);
        if (s >= 0) {
          const q = track.nearest(x, z, s);
          ni = q.near;
          d = Math.abs(q.lat);
          // off the ends of a segment the sideways distance lies; use the true distance to the sample too
          d = Math.max(d, Math.hypot(px[q.near] - x, pz[q.near] - z) - track.STEP);
          const hwi = hw[q.near], sh = shoulder[q.near];
          if (d < hwi + sh && !track.bridge[q.near]) {
            const ry = py[q.i] + (py[(q.i + 1) % N] - py[q.i]) * q.f - clamp(q.lat, -hwi - 2, hwi + 2) * track.bank[q.i];
            const under = 0.35 * (1 - smoothstep(hwi + 0.5, hwi + 4, d));
            h = lerp(ry - under, h, smoothstep(hwi + Math.min(2, sh * 0.5), hwi + sh, d));
          }
        }
      }
      hgt[k] = h; roadDist[k] = d; near[k] = ni;
    }
  }
  function grid(arr, x, z) {
    const fx = clamp((x - ORG) / CELL, 0, G - 0.001), fz = clamp((z - ORGZ) / CELL, 0, G - 0.001);
    const ix = Math.floor(fx), iz = Math.floor(fz), ux = fx - ix, uz = fz - iz, w = G + 1;
    const a = arr[iz * w + ix], b = arr[iz * w + ix + 1], c = arr[(iz + 1) * w + ix], d = arr[(iz + 1) * w + ix + 1];
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  }
  const terrainHeight = (x, z) => grid(hgt, x, z);
  const distToRoad = (x, z) => grid(roadDist, x, z);
  const waterY = def.waterY ?? null;

  // What is under this point? Returns height, what kind of ground, and where on the lap it is.
  // q (optional) is a track.nearest() result to reuse.
  // yHip (optional): the height of whatever is asking. A deck only counts for something that is above it.
  function ground(x, z, hint, q, yHip) {
    q = q || track.nearest(x, z, hint);
    const a = Math.abs(q.lat), h = track.halfAt(q.i, q.f);
    let y, kind, patch = null;
    if (a <= h) {
      const sy = track.surface(q.i, q.f, q.lat);
      if (sy === null) { y = terrainHeight(x, z); kind = 'gap'; }
      else {
        y = sy; kind = waterY !== null && sy < waterY - 0.05 ? 'water' : 'road';
        if (kind === 'road' && track.patches.length) { patch = track.patchAt(q.near, q.lat); if (patch) kind = patch.kind; }
      }
    } else if (track.bridge[q.near]) {
      y = terrainHeight(x, z); kind = 'gap';
    } else {
      const edge = track.surface(q.i, q.f, Math.sign(q.lat) * h);
      const t = terrainHeight(x, z);
      y = a < h + 3 && edge !== null && !track.drop[q.near] ? lerp(edge, t, (a - h) / 3) : t;
      kind = waterY !== null && y < waterY - 0.15 ? 'water' : 'grass';
    }
    if (track.decks.length) {
      const dk = track.deckAt(x, z);
      if (dk && dk.y > y && (yHip === undefined || yHip > dk.y + 0.4)) return { y: dk.y, kind: dk.d.kind || 'road', q, deck: dk.d, patch: dk.d.kind ? dk.d : null };
    }
    return { y, kind, q, patch };
  }
  // wind across the road (m/s^2 on a machine in the air, + = pushed to the right of travel); the track says where and when
  const world = { def, track, terrainHeight, distToRoad, ground, SIZE, G, CELL, ORG, ORGZ, hgt, roadDist, near, waterY, natural, time: 0 };
  world.windAt = def.wind ? (i) => def.wind(track, i, world.time) : null;
  // things rolling along the road (barrels) at a moment in the race: null for one that is not out just now
  world.moversAt = (time) => track.movers.map((m) => {
    if (m.cross) {
      // an animal that walks across the road, stands a while in the grass, and walks back
      const walk = (m.lat1 - m.lat0) / m.speed, cyc = 2 * (walk + m.wait), t = (((time + m.phase) % cyc) + cyc) % cyc;
      let lat, dir = 0;
      if (t < walk) { lat = m.lat0 + m.speed * t; dir = 1; } else if (t < walk + m.wait) lat = m.lat1;
      else if (t < 2 * walk + m.wait) { lat = m.lat1 - m.speed * (t - walk - m.wait); dir = -1; } else lat = m.lat0;
      const p = track.pos(m.i0 * track.STEP, lat), y = Math.abs(lat) > track.hw[m.i0] ? terrainHeight(p.x, p.z) : p.y;
      return { x: p.x, y: y + m.r, z: p.z, s: m.i0 * track.STEP, lat, vlat: dir * m.speed, dir, r: m.r, dx: p.dx, dz: p.dz, m, cycle: 0, age: 9, left: 9, cross: true, step: t };
    }
    const run = ((m.i0 - m.i1 + N) % N) * track.STEP, life = run / m.speed;
    const cycle = Math.floor((time - m.phase) / m.period), t = time - m.phase - cycle * m.period;
    if (time < m.phase || t > life || m.hit === cycle) return null;
    const s = m.i0 * track.STEP - t * m.speed, p = track.pos(s, m.lat);
    return { x: p.x, y: p.y + m.r, z: p.z, s, lat: m.lat, r: m.r, roll: (t * m.speed) / m.r, dx: p.dx, dz: p.dz, m, cycle, age: t, left: life - t };
  });
  world.barrels = [];
  return world;
}

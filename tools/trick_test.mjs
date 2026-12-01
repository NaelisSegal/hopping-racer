// The hop tricks, tried by a scripted machine: a rival's driver holds a lane, and the script overrides it where the trick is.
// node tools/trick_test.mjs [keep|pass] [trace]
import { buildWorld } from '../src/world.js';
import { Hopper, TUNE, STANCE } from '../src/hopper.js';
import { Race, Driver } from '../src/race.js';
function one(world, { i, lat = 0, lane = lat, speed = 20, over = null, secs = 4, trace = false, aLat = 18, time = 20, still = false }) {
  const T = world.track, h = new Hopper(world), r = { name: 'x', hopper: h, isPlayer: true, slot: 0, driver: null, baseTop: 1 };
  const race = new Race(world, [r]); race.state = 'racing'; h.frozen = false; race.time = time;
  const d = new Driver(h, world, { lane, skill: 1, seed: 0 }); d.aLat = aLat; d.laneNow = lat; d.phase = 0;
  const p = T.pos(i * T.STEP, lat), head = T.heading(i);
  h.place(p.x, p.y + TUNE.LEG_REST - 0.3, p.z, head); h.hint = i; h.vx = Math.sin(head) * speed; h.vz = -Math.cos(head) * speed;
  r.lastS = i * T.STEP; r.lap = 0; r.total = r.lastS; r.goodS = r.lastS; r.goodLat = lat;
  const s0 = r.total; let maxUp = -1e9, landed = null, minSp = 1e9;
  for (let k = 0; k < secs * 120; k++) {
    const t = k / 120;
    if (still) { h.throttle = 0; h.brake = 1; h.steer = 0; } else { d.lane = typeof lane === 'function' ? lane(t, h) : lane; d.update(1 / 120, 0); }
    if (over) over(t, h, d);
    const lp = r.leaps || 0;
    race.step(1 / 120);
    maxUp = Math.max(maxUp, h.y - TUNE.LEG_REST - T.py[Math.max(0, h.hint)]); minSp = Math.min(minSp, h.speed);
    if ((r.leaps || 0) > lp && !landed) landed = `at ${t.toFixed(1)} s, ${r.leapGain.toFixed(0)} m along`;
    if (trace && k % 12 === 0) console.log(t.toFixed(1), 'i', h.hint, 'lat', h.lat.toFixed(1), 'y', h.y.toFixed(1), h.kind, h.onDeck ? 'deck' : '', h.phase === STANCE ? 'down' : 'air', 'sp', h.speed.toFixed(0));
  }
  const out = { gained: Math.round(r.total - s0), back: r.respawns, leap: landed, hard: h.hardLandings || 0, springs: h.springs || 0, knocks: h.knocks || 0, barrel: r.barrelHits || 0, footUp: +maxUp.toFixed(1), minSpeed: Math.round(minSp), endLat: +h.lat.toFixed(1), at: T.def.tags[T.tag[Math.max(0, h.hint)]] };
  return JSON.stringify(out);
}
const which = process.argv[2] || 'all', trace = process.argv.includes('trace');
const first = (T, tag, from = 0) => { for (let i = from; i < T.N; i++) if (T.def.tags[T.tag[i]] === tag) return i; return -1; };
if (which === 'all' || which === 'keep') {
  const world = buildWorld('keep'), T = world.track;
  console.log('--- keep: terraces. Steer off the upper leg over the terrace and drop to the lower leg.');
  for (const d of T.terraces) {
    const i0 = d.i - 22;      // on the leg above, before the open stretch
    for (const [name, when] of [['early', 0.25], ['late', 0.75]]) {
      const start = d.i - Math.round(d.hl / T.STEP), turnAt = start + Math.round((2 * d.hl * when) / T.STEP) - 3;
      const go = (t, h) => {
        if (T.def.tags[T.tag[h.hint]] === 'under' || h.hint > d.i + 16 || h.hint < start - 12) return;      // only on the way in and over the terrace
        if (h.speed > 15 && h.hint < turnAt) { h.throttle = 0; h.brake = 1; }
        if (h.hint >= turnAt || h.onDeck) { h.steer = d.side; h.throttle = 0.7; h.brake = 0; }
      };
      console.log('terrace', d.k + 1, name, one(world, { i: i0, lat: d.side * 2, speed: 16, over: go, secs: 5, trace: trace && name === 'early' }));
    }
    console.log('   staying on the road:', one(world, { i: i0, lat: d.side * 2, speed: 16, secs: 5 }));
  }
  console.log('--- keep: springboard before the palisade (left lane), against the gap in the middle and the right side');
  const sp = T.patches.find((p) => p.kind === 'spring'), b0 = first(T, 'barricade') + 1;
  for (const lat of [-4.5, 0, 5]) console.log('lane', lat, one(world, { i: b0, lat, speed: 28, secs: 2.6 }));
  console.log('--- keep: over the rampart battlements with a high hop (should be put back)');
  const ri = (() => { for (let i = 0; i < T.N; i++) if (T.def.tags[T.tag[i]] === 'rampart' && T.wallL[i] < 2 && T.wallL[i + 30] < 2) return i + 4; })();
  { const h0 = (t, h) => { if (t < 0.02) { const a = T.heading(ri) - 0.45; h.heading = a; h.vx = Math.sin(a) * 20; h.vz = -Math.cos(a) * 20; h.jumpPending = true; } if (t < 1.5) h.steer = 0; };
    console.log(one(world, { i: ri, lat: 2, speed: 20, over: h0, secs: 4 })); }
  console.log('--- keep: barrels. Braked in a barrel lane on the climb for 12 s, then driving up the middle with the driver dodging');
  const m = T.movers[0];
  { const bs = world.moversAt(30).filter(Boolean); const b = bs.find((x) => x.left > 3 && x.age > 1); const bi = Math.round(b.s / T.STEP) - 12;
    console.log('in its lane', one(world, { i: bi, lat: b.lat, speed: 20, time: 30, over: (t, h) => { h.steer = 0; }, secs: 1.5 }));
    console.log('high hop   ', one(world, { i: bi - 6, lat: b.lat, speed: 20, time: 30, over: (t, h) => { h.steer = 0; h.jump = t > 0.02 && t < 0.1; }, secs: 1.5 })); }
  console.log(one(world, { i: first(T, 'climb') - 20, lat: 0, speed: 28, secs: 6 }));
  console.log('--- keep: flooded causeway. Weaving past the water against straight through it');
  const mo = first(T, 'moat'), wp = T.patches.filter((p) => p.kind === 'water');
  console.log('weave   ', one(world, { i: mo - 2, lat: 3.5, lane: (t, h) => (h.hint < wp[0].i1 + 1 ? 3.5 : h.hint < wp[1].i1 + 1 ? -3.5 : 3.5), speed: 28, secs: 2.2 }));
  console.log('straight', one(world, { i: mo - 2, lat: -3.5, speed: 28, secs: 2.2 }));
}
if (which === 'all' || which === 'pass') {
  const world = buildWorld('pass'), T = world.track, tags = T.def.tags;
  console.log('--- pass: open hairpins. From the lower leg, steer across the inside to the upper leg: with a high hop, and without.');
  let n = 0;
  for (let i = 1; i < T.N; i++) {
    if (!(tags[T.tag[i]] === 'open' && tags[T.tag[i - 1]] !== 'open' && tags[T.tag[i + 8]] === 'hairpin')) continue;
    const up = T.wallL[i - 2] >= 2 ? -1 : 1; n++;
    for (const hop of [true, false]) {
      const go = (t, h) => { if (h.hint >= i - 1 && h.hint < i + 26 && tags[T.tag[h.hint]] !== 'ladder') { if (h.hint < i + 8 || Math.abs(h.lat) > 4) { h.steer = up; h.throttle = 1; h.brake = 0; } if (hop && h.hint >= i) h.jump = h.hint < i + 3; } };
      console.log('hairpin', n, hop ? 'high hop' : 'no hop  ', one(world, { i: i - 12, lat: up * 2, speed: 17, over: go, secs: 5, trace: trace && hop && n === 1 }));
    }
    console.log('   round on the road:', one(world, { i: i - 12, lat: up * 2, speed: 17, secs: 5 }));
  }
  console.log('--- pass: rock slide. In the blocked lane with no hop, then with a high hop, then in the clear lane');
  const lg = T.logs[0], blocked = (lg.lat0 + lg.lat1) / 2, clear = -Math.sign(blocked) * 3;
  console.log('blocked ', one(world, { i: lg.i - 14, lat: blocked * 0.8, speed: 20, over: (t, h, d) => { h.steer = 0; }, secs: 2.5 }));
  console.log('high hop', one(world, { i: lg.i - 14, lat: blocked * 0.8, speed: 20, over: (t, h) => { h.steer = 0; h.jump = t > 0.02 && t < 0.1; }, secs: 2.5 }));
  console.log('clear   ', one(world, { i: lg.i - 14, lat: clear, speed: 20, secs: 2.5 }));
  console.log('--- pass: the ridge. Driving it in a gust and in a lull, and with a high hop in a gust');
  const wi = T.windRun[0] - 10;
  let gustT = 0, lullT = 0; for (let t = 0; t < 40; t += 0.1) { let g = 0; for (let u = 0; u < 3; u += 0.5) g += world.def.gust(t + u); if (g > 5 && !gustT) gustT = t; if (g < 0.05 && !lullT) lullT = t; }
  console.log('lull    ', one(world, { i: wi, lat: 0, speed: 24, secs: 4, time: lullT }));
  console.log('gust    ', one(world, { i: wi, lat: 0, speed: 24, secs: 4, time: gustT }));
  console.log('gust+hop', one(world, { i: wi, lat: 0, speed: 24, secs: 4, time: gustT, over: (t, h) => { h.jump = (t > 0.6 && t < 0.7) || (t > 2 && t < 2.1); } }));
  console.log('--- a fall from 14 m is a crash');
  { const h = new Hopper(world), p = T.pos(40, 0); h.place(p.x, p.y + 16.3, p.z, 0); h.frozen = false; let c = false; for (let k = 0; k < 400; k++) { h.step(1 / 120); c = c || h.crashed; } console.log('crashed', c); }
}

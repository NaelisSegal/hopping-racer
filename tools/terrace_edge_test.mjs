// Drop off each Crag Keep terrace from every place along it (ends included), at several speeds and angles:
// does the machine get down onto the leg below?   node tools/terrace_edge_test.mjs [detail]
import { buildWorld } from '../src/world.js';
import { Hopper, TUNE, STANCE } from '../src/hopper.js';
import { Race } from '../src/race.js';
const world = buildWorld('keep'), T = world.track, detail = process.argv.includes('detail');
const tagOf = (i) => T.def.tags[T.tag[i]];
function run(d, along, ang, v) {
  const h = new Hopper(world), r = { name: 'x', hopper: h, isPlayer: true, slot: 0, driver: null, baseTop: 1 };
  const race = new Race(world, [r]); race.state = 'racing'; h.frozen = false; race.time = 20;
  const i = d.i + Math.round(along / T.STEP), p = T.pos(i * T.STEP, d.side * (T.hw[i] - 2)), head = T.heading(i) + d.side * ang;
  h.place(p.x, p.y + TUNE.LEG_REST - 0.3, p.z, head); h.hint = i; h.vx = Math.sin(head) * v; h.vz = -Math.cos(head) * v;
  r.lastS = i * T.STEP; r.lap = 0; r.total = r.lastS; r.goodS = r.lastS; r.goodLat = 0;
  // a try ends at the first landing on road after leaving the upper road, so what the driver does afterwards does not count
  let slow = 0, left = false, yTop = p.y;
  for (let k = 0; k < 120 * 5; k++) {
    const was = { x: h.x, z: h.z, hint: h.hint };
    h.throttle = 1; h.steer = 0; race.step(1 / 120);
    const on = ((h.hint - d.i + T.N + T.N / 2) % T.N) - T.N / 2, at = { k, on, lat: +h.lat.toFixed(1), y: +(h.y - yTop).toFixed(1), kind: h.kind, deck: h.onDeck };
    if (h.onDeck || h.outside) left = true;
    if (r.respawns) {
      const ex = was.x - d.x, ez = was.z - d.z;      // where it was: metres along and across the terrace from its middle
      return { res: 'put back', k, on: ((was.hint - d.i + T.N + T.N / 2) % T.N) - T.N / 2, a: +(ex * d.ux + ez * d.uz).toFixed(1), b: +(d.side * (-ex * d.uz + ez * d.ux)).toFixed(1) };
    }
    const onroad = !h.onDeck && Math.abs(h.lat) < T.hw[h.hint];
    if (left && h.phase === STANCE && onroad && on > 8) return { res: 'down', ...at };
    if (!left && on > 16) return { res: 'went round', ...at };
    if (h.speed < 1.5) { if (++slow > 60) return { res: left ? 'wedged' : 'blocked', ...at }; } else slow = 0;
  }
  return { res: 'other', on: h.hint - d.i, lat: h.lat, deck: h.onDeck, kind: h.kind };
}
const sum = {};
for (const d of T.terraces) {
  console.log(`terrace ${d.k + 1}: ${(2 * d.hl).toFixed(0)} m long, ${(T.py[d.i]).toFixed(1)} high; rows = metres from its middle`);
  for (let along = -Math.ceil(d.hl) - 4; along <= d.hl + 6; along += 2) {
    const c = {};
    for (const ang of [0.5, 0.8, 1.1, 1.57]) for (const v of [4, 10, 16, 22]) {
      const o = run(d, along, ang, v); c[o.res] = (c[o.res] || 0) + 1;
      if (detail && o.res !== 'down' && o.res !== 'went round') console.log('     ', along, ang, v, JSON.stringify(o));
    }
    for (const [k, n] of Object.entries(c)) sum[k] = (sum[k] || 0) + n;
    console.log('  ', String(along).padStart(4), Math.abs(along) <= d.hl ? 'terrace' : 'beyond ', JSON.stringify(c));
  }
}
console.log('all', JSON.stringify(sum));

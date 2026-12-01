// Crag Keep, the tower jog on the east rampart: time through it by the road, and by leaping the corner (a high hop over the battlements,
// across the pocket of yard inside the first corner, onto the next stretch of rampart).
import { buildWorld } from '../src/world.js';
import { Hopper, TUNE, STANCE } from '../src/hopper.js';
import { Race, Driver } from '../src/race.js';
const world = buildWorld('keep'), T = world.track, tags = T.def.tags, trace = process.argv.includes('trace');
const c1 = (() => { for (let i = 0; i < T.N; i++) if (tags[T.tag[i]] === 'tower') return i; })();      // first sample of the first tower corner
function run(mode, back, angle, vIn) {
  const h = new Hopper(world), r = { name: 'x', hopper: h, isPlayer: true, slot: 0, driver: null, baseTop: 1 };
  const race = new Race(world, [r]); race.state = 'racing'; h.frozen = false; race.time = 20;
  const dr = new Driver(h, world, { lane: 3, skill: 1, seed: 0 }); dr.aLat = 20; dr.phase = 0;
  const i0 = c1 - 40, end = c1 + 60, p = T.pos(i0 * T.STEP, 3), head = T.heading(i0);
  h.place(p.x, p.y + TUNE.LEG_REST - 0.3, p.z, head); h.hint = i0; h.vx = Math.sin(head) * 28; h.vz = -Math.cos(head) * 28; dr.laneNow = 3;
  r.lastS = i0 * T.STEP; r.lap = 0; r.total = r.lastS; r.goodS = r.lastS; r.goodLat = 0;
  let done = false, base = T.heading(c1 - 20);
  for (let k = 0; k < 120 * 12; k++) {
    dr.update(1 / 120, 0);
    if (mode === 'leap' && !done) {
      const turnAt = c1 - back;
      if (h.hint < turnAt && h.speed > vIn) { h.throttle = 0; h.brake = 1; }
      if (h.hint >= turnAt) {
        let off = h.heading - base; while (off > Math.PI) off -= 2 * Math.PI; while (off < -Math.PI) off += 2 * Math.PI;
        h.steer = off > -angle ? -1 : 0; h.throttle = 1; h.brake = 0;
        if (off < -angle * 0.5) h.jump = true;
      }
      if ((r.leaps || 0) > 0 || h.hint > c1 + 14) done = true;
    }
    race.step(1 / 120);
    if (trace && k % 10 === 0) console.log((k / 120).toFixed(2), h.hint, tags[T.tag[h.hint]], 'lat', h.lat.toFixed(1), 'up', (h.y - TUNE.LEG_REST - T.py[h.hint]).toFixed(1), h.kind, h.phase === STANCE ? 'down' : 'air', 'sp', h.speed.toFixed(0));
    if (r.respawns) return 'put back';
    if (h.hint >= end && h.hint < end + 30) return (k / 120).toFixed(2) + ' s' + ((r.leaps || 0) ? ' (leapt)' : '');
  }
  return 'never';
}
console.log('by the road:', run('road'));
if (trace) run('leap', 8, 0.7, 24);
else for (const back of [6, 9, 12]) for (const angle of [0.5, 0.75]) for (const v of [20, 26]) console.log('turn in', back * 2, 'm before, angle', angle, 'speed', v, '->', run('leap', back, angle, v));

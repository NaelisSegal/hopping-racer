// A springboard leap straight across a bend, against a rival's driver going round.
// node tools/leap_test.mjs            Crag Keep, the bastion
// node tools/leap_test.mjs pass pond  Switchback Pass, the mill pond
import { buildWorld } from '../src/world.js';
import { Hopper, TUNE, STANCE } from '../src/hopper.js';
import { Race, Driver } from '../src/race.js';
const ids = process.argv.slice(2).filter((a) => a !== 'trace' && isNaN(+a)), trackId = ids[0] || 'keep', tag = ids[1] || 'bastion';
const world = buildWorld(trackId), T = world.track, tags = T.def.tags, trace = process.argv.includes('trace');
const run0 = []; for (let i = 0; i < T.N; i++) if (tags[T.tag[i]] === tag) run0.push(i);
const b0 = run0[0], b1 = run0[run0.length - 1];
function run(lat, speed, straight) {
  const h = new Hopper(world), r = { name: 'x', hopper: h, isPlayer: true, slot: 0, driver: null, baseTop: 1 };
  const race = new Race(world, [r]); race.state = 'racing'; h.frozen = false; race.time = 20;
  const dr = new Driver(h, world, { lane: lat, skill: 1, seed: 0 }); dr.aLat = 20; dr.phase = 0; dr.laneNow = lat;
  const i0 = b0 - 25, end = b1 + 20, p = T.pos(i0 * T.STEP, lat), head = T.heading(i0);
  h.place(p.x, p.y + TUNE.LEG_REST - 0.3, p.z, head); h.hint = i0; h.vx = Math.sin(head) * speed; h.vz = -Math.cos(head) * speed;
  r.lastS = i0 * T.STEP; r.lap = 0; r.total = r.lastS; r.goodS = r.lastS; r.goodLat = 0;
  let landed = false, up = 0;
  for (let k = 0; k < 120 * 10; k++) {
    if (!straight || landed) dr.update(1 / 120, 0); else { h.steer = 0; h.throttle = h.speed < speed ? 1 : 0; h.brake = 0; }
    race.step(1 / 120);
    up = Math.max(up, h.y - TUNE.LEG_REST - T.py[h.hint]);
    if (straight && !landed && h.hint > b0 + 4 && h.phase === STANCE) { landed = true; dr.laneNow = h.lat; dr.lane = h.lat; }
    if (trace && k % 10 === 0) console.log((k / 120).toFixed(2), h.hint, tags[T.tag[h.hint]], 'lat', h.lat.toFixed(1), 'up', (h.y - TUNE.LEG_REST - T.py[h.hint]).toFixed(1), h.kind, h.phase === STANCE ? 'down' : 'air', 'sp', h.speed.toFixed(0));
    if (r.respawns) return 'put back';
    if (h.hint >= end && h.hint < end + 30) return `${(k / 120).toFixed(2)} s${r.leaps ? ', leapt' : ''}${h.springs ? ', boards' : ''}${h.hardLandings ? ', hard landing' : ''}, foot up ${up.toFixed(1)} m, speed at the end ${h.speed.toFixed(0)}`;
  }
  return 'never';
}
console.log('round the bend (driver, left lane):', run(-2, 28, false));
if (trace) run(2, +process.argv.find((a) => !isNaN(+a) && a !== '') || 26, true);
else for (const sp of [20, 23, 26, 29, 32]) for (const lat of [0.8, 1.9, 3.0]) console.log('straight on at', sp, 'm/s, lane', lat, '->', run(lat, sp, true));

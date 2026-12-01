// Springboards on any track: time over a fixed stretch in the boards' lane and in another lane. node tools/board_test.mjs valley
import { buildWorld } from '../src/world.js';
import { Hopper, TUNE } from '../src/hopper.js';
import { Race, Driver } from '../src/race.js';
const world = buildWorld(process.argv[2] || 'valley'), T = world.track;
function run(i0, end, lat, speed) {
  const h = new Hopper(world), r = { name: 'x', hopper: h, isPlayer: true, slot: 0, driver: null, baseTop: 1 };
  const race = new Race(world, [r]); race.state = 'racing'; h.frozen = false; race.time = 20; T.movers.length = 0;
  const dr = new Driver(h, world, { lane: lat, skill: 1, seed: 0 }); dr.aLat = 20; dr.phase = 0; dr.laneNow = lat;
  const p = T.pos(i0 * T.STEP, lat), head = T.heading(i0);
  h.place(p.x, p.y + TUNE.LEG_REST - 0.3, p.z, head); h.hint = i0; h.vx = Math.sin(head) * speed; h.vz = -Math.cos(head) * speed;
  r.lastS = i0 * T.STEP; r.lap = 0; r.total = r.lastS; r.goodS = r.lastS; r.goodLat = 0;
  let up = 0, minSp = 99;
  for (let k = 0; k < 120 * 15; k++) {
    // hold the lane by hand: the driver would steer off the boards
    dr.update(1 / 120, 0);
    const want = lat, err = want - h.lat; h.steer = Math.max(-1, Math.min(1, err * 0.25 + T.curv[Math.max(0, h.hint)] * 24 - (Math.atan2(h.vx, -h.vz) - T.heading(Math.max(0, h.hint))) * 1.2)); h.throttle = 1; h.brake = 0;
    race.step(1 / 120);
    up = Math.max(up, h.y - TUNE.LEG_REST - T.py[Math.max(0, h.hint)]); minSp = Math.min(minSp, h.speed);
    if (r.respawns) return 'put back';
    if (h.hint >= end && h.hint < end + 40) return `${(k / 120).toFixed(2)} s${h.springs ? ', boards' : ''}${h.hardLandings ? ', hard landing' : ''}${h.knocks ? ', knocked' : ''}, foot up ${up.toFixed(1)} m, slowest ${Math.round(minSp * 3.6)} km/h`;
  }
  return 'never';
}
for (const sp of T.patches.filter((p) => p.kind === 'spring')) {
  const mid = (sp.lat0 + sp.lat1) / 2, other = mid > 0 ? -4 : 4;
  console.log(`boards at ${sp.i0}-${sp.i1}, lane ${mid.toFixed(1)}`);
  for (const v of [18, 24, 30]) console.log(`  in at ${v} m/s: on the boards ${run(sp.i0 - 12, sp.i1 + 40, mid, v)}  |  other lane ${run(sp.i0 - 12, sp.i1 + 40, other, v)}`);
}

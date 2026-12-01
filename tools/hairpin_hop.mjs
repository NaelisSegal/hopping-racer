// Switchback Pass, open hairpins: start on the lower leg a few metres before the tip, already angled across the inside, with a high hop
// armed. Does it come down on the upper leg and carry on? Compared with a rival's driver going round. node tools/hairpin_hop.mjs
import { buildWorld } from '../src/world.js';
import { Hopper, TUNE, STANCE } from '../src/hopper.js';
import { Race, Driver } from '../src/race.js';
const world = buildWorld('pass'), T = world.track, tags = T.def.tags, trace = process.argv.includes('trace');
function run(i, lat, angle, speed, hop, secs = 4) {
  const h = new Hopper(world), r = { name: 'x', hopper: h, isPlayer: true, slot: 0, driver: null, baseTop: 1 };
  const race = new Race(world, [r]); race.state = 'racing'; h.frozen = false; race.time = 20;
  const dr = new Driver(h, world, { lane: 0, skill: 1, seed: 0 }); dr.aLat = 20; dr.phase = 0; dr.laneNow = lat;
  const p = T.pos(i * T.STEP, lat), head = T.heading(i) + angle;
  h.place(p.x, p.y + TUNE.LEG_REST - 0.3, p.z, head); h.hint = i; h.vx = Math.sin(head) * speed; h.vz = -Math.cos(head) * speed; h.jumpPending = hop;
  r.lastS = i * T.STEP; r.lap = 0; r.total = r.lastS; r.goodS = r.lastS; r.goodLat = 0;
  const s0 = r.total; let landed = false;
  for (let k = 0; k < secs * 120; k++) {
    if (landed || angle === 0) dr.update(1 / 120, 0); else { h.steer = 0; h.throttle = 1; h.brake = 0; }
    race.step(1 / 120);
    if (!landed && angle !== 0 && ((r.leaps || 0) > 0 || k > 200)) { landed = true; dr.laneNow = h.lat; }
    if (trace && k % 10 === 0) console.log((k / 120).toFixed(2), h.hint, tags[T.tag[h.hint]], 'lat', h.lat.toFixed(1), 'up', (h.y - TUNE.LEG_REST - T.py[h.hint]).toFixed(1), h.kind, h.phase === STANCE ? 'down' : 'air', 'sp', h.speed.toFixed(0));
    if (r.respawns) return 'put back';
  }
  return `${Math.round(r.total - s0)} m${r.leaps ? ' leapt' : ''}${h.hardLandings ? ' hard' : ''}`;
}
let n = 0;
for (let i = 1; i < T.N; i++) {
  if (!(tags[T.tag[i]] === 'hairpin' && tags[T.tag[i - 1]] === 'open')) continue;
  const up = T.wallL[i - 12] >= 2 ? -1 : 1; n++;         // i = first sample of the hairpin; uphill (inside) is the side that had the rock wall
  console.log('hairpin', n, 'by the road from 12 m before the tip:', run(i - 6, 0, 0, 15, false));
  if (trace) { run(i - 6, up * 3, up * 0.9, 15, true); break; }
  for (const back of [2, 5]) for (const ang of [0.7, 1.1]) for (const sp of [13, 18]) for (const hop of [true, false]) console.log('  ', back * 2, 'm before, angle', ang, 'speed', sp, hop ? 'hop ' : 'none', '->', run(i - back, up * 3, up * ang, sp, hop));
}

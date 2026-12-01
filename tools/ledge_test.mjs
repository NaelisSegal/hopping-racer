// The hairpin ledges on Crag Keep: time from 30 m before a ledge to 30 m after the hairpin, by the road and by dropping off the terrace.
import { buildWorld } from '../src/world.js';
import { Hopper, TUNE, STANCE } from '../src/hopper.js';
import { Race, Driver } from '../src/race.js';
const world = buildWorld('keep'), T = world.track, trace = process.argv.includes('trace');
function run(d, mode, vIn, turnF) {
  const h = new Hopper(world), r = { name: 'x', hopper: h, isPlayer: true, slot: 0, driver: null, baseTop: 1 };
  const race = new Race(world, [r]); race.state = 'racing'; h.frozen = false; race.time = 20;
  const dr = new Driver(h, world, { lane: d.side * 2, skill: 1, seed: 0 }); dr.aLat = 20; dr.phase = 0;
  const start = d.i - Math.round(d.hl / T.STEP), i0 = start - 15, end = d.i + Math.round(d.hl / T.STEP) + 18 + 30;      // 30 m past the hairpin's end
  const p = T.pos(i0 * T.STEP, d.side * 2), head = T.heading(i0);
  h.place(p.x, p.y + TUNE.LEG_REST - 0.3, p.z, head); h.hint = i0; h.vx = Math.sin(head) * 24; h.vz = -Math.cos(head) * 24; dr.laneNow = d.side * 2;
  r.lastS = i0 * T.STEP; r.lap = 0; r.total = r.lastS; r.goodS = r.lastS; r.goodLat = 0;
  let dropped = false;
  for (let k = 0; k < 120 * 12; k++) {
    dr.update(1 / 120, 0);
    if (mode === 'ledge' && !dropped) {
      const turnAt = start + Math.round((2 * d.hl * turnF) / T.STEP);
      if (h.hint < turnAt && h.speed > vIn) { h.throttle = 0; h.brake = 1; }
      if (h.hint >= turnAt - 2 || h.onDeck) { h.steer = d.side; h.throttle = 0.5; h.brake = 0; }
      if (T.def.tags[T.tag[h.hint]] === 'under' || (r.leaps || 0) > 0) dropped = true;
      if (h.hint > d.i + 10 && !h.onDeck && T.def.tags[T.tag[h.hint]] === 'hairpin') dropped = true;      // missed it: carry on round
    }
    race.step(1 / 120);
    if (trace) if (k % 10 === 0) console.log((k / 120).toFixed(2), h.hint, T.def.tags[T.tag[h.hint]], 'lat', h.lat.toFixed(1), 'y', h.y.toFixed(1), h.onDeck ? 'deck' : h.kind, h.phase === STANCE ? 'down' : 'air', 'sp', h.speed.toFixed(0), 'steer', h.steer.toFixed(1));
    if (r.respawns) return { t: 'put back', leaps: r.leaps || 0 };
    if (h.hint >= end && h.hint < end + 40) return { t: (k / 120).toFixed(2), leaps: r.leaps || 0, hard: h.hardLandings || 0 };
  }
  return { t: 'never' };
}
for (const d of T.terraces) {
  console.log('terrace', d.k + 1, 'by the road', JSON.stringify(run(d, 'road')));
  if (trace) { run(d, 'ledge', 15, 0.3); break; }
  for (const v of [12, 16, 20]) for (const f of [0.1, 0.4, 0.7]) console.log('   in at', v, 'm/s, turn', f, JSON.stringify(run(d, 'ledge', v, f)));
}

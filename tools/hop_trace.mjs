import { buildWorld } from '../src/world.js';
import { Hopper, STANCE } from '../src/hopper.js';
import { Driver } from '../src/race.js';
const world = buildWorld(process.env.TRACK), T = world.track, dt = 1 / 120, lg = T.logs[0], lane = (lg.lat0 + lg.lat1) / 2;
const h = new Hopper(world), d = new Driver(h, world, { lane, skill: 1 });
const p = T.pos((lg.i - 90) * T.STEP, lane);
h.place(p.x, p.y + 2, p.z, T.heading(p.i)); h.hint = p.i; d.laneNow = lane;
let lastPhase = h.phase, out = [];
for (let t = 0; t < 12; t += dt) {
  d.update(dt, t);
  const to = ((lg.i - h.hint) - (h.q ? h.q.f : 0)) * T.STEP;
  { const q = h.q; if (q) { const pp = T.pos((q.i + q.f) * T.STEP + 9 + h.speed * 0.5, lane); let e = Math.atan2(pp.x - h.x, -(pp.z - h.z)) - h.heading; while (e > Math.PI) e -= 6.283; while (e < -Math.PI) e += 6.283; h.steer = Math.max(-1, Math.min(1, e * 2.6)); } } h.throttle = 1; h.brake = 0;
  const was = h.jump; h.jump = to < 20 && to > 10;
  if (h.jump && !was) out.push(`PRESS at ${to.toFixed(1)}m, hip ${(h.y - T.py[h.hint]).toFixed(2)} vy ${h.vy.toFixed(1)} phase ${h.phase}`);
  h.step(dt);
  if (h.phase !== lastPhase && to < 45 && to > -40) out.push(`${h.phase === STANCE ? 'touchdown' : 'liftoff  '} at ${to.toFixed(1)}m hip ${(h.y - T.py[h.hint]).toFixed(2)} vy ${h.vy.toFixed(1)} target ${h.hTarget.toFixed(2)} armed ${h.jumpPending} stompNext ${h.stompNext}`);
  if (h.knocks && !h._said) { h._said = 1; out.push(`KNOCK at ${to.toFixed(1)}m hip ${(h.y - T.py[h.hint]).toFixed(2)} vy ${h.vy.toFixed(1)}`); }
  lastPhase = h.phase;
  if (to < -40) break;
}
console.log(out.join('\n'));

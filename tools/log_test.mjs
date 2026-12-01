// What does a log do to a machine that hits it, and does a high hop clear it?
import { buildWorld } from '../src/world.js';
import { Hopper } from '../src/hopper.js';
import { Driver } from '../src/race.js';
const world = buildWorld(process.env.TRACK), T = world.track, dt = 1 / 120, lg = T.logs[0], lane = (lg.lat0 + lg.lat1) / 2;
function run(pressAt, off) {
  const h = new Hopper(world), d = new Driver(h, world, { lane, skill: 1 });
  const p = T.pos((lg.i - 90) * T.STEP + off, lane);
  h.place(p.x, p.y + 2, p.z, T.heading(p.i)); h.hint = p.i; d.laneNow = lane;
  let before = 0, minAfter = 99, scraped = false;
  for (let t = 0; t < 12; t += dt) {
    d.update(dt, t);
    const q = h.q; if (q) { const pp = T.pos((q.i + q.f) * T.STEP + 9 + h.speed * 0.5, lane); let e = Math.atan2(pp.x - h.x, -(pp.z - h.z)) - h.heading; while (e > Math.PI) e -= 6.283; while (e < -Math.PI) e += 6.283; h.steer = Math.max(-1, Math.min(1, e * 2.6)); }
    h.throttle = 1; h.brake = 0;
    const to = (lg.i - h.hint) * T.STEP;
    h.jump = pressAt !== null && to < pressAt && to > pressAt - 10;
    h.step(dt);
    if (to > 4 && to < 8) before = h.speed;
    if (to < 0 && to > -30) minAfter = Math.min(minAfter, h.speed);
    if (Math.abs(to) < 3 && h.scrape > 0) scraped = true;
    if (to < -30) break;
  }
  return `${before.toFixed(0)}>${minAfter.toFixed(0)}${scraped ? '*' : ''}`;
}
const many = (at) => [0, 4, 8, 12, 16, 20].map((o) => run(at, o)).join('  ');
console.log('speed before > lowest after (* = hull scraped the log)');
console.log('no hop     :', many(null));
for (const at of [40, 30, 20, 12]) console.log('hop at', at, 'm :', many(at));

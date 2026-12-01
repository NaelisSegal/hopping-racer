// How high does a high hop go, pressed at different moments? node tools/hop_height.mjs
import { buildWorld } from '../src/world.js';
import { Hopper } from '../src/hopper.js';
import { Driver } from '../src/race.js';
const world = buildWorld(process.env.TRACK), T = world.track, dt = 1 / 120;
const out = [];
for (let off = 0; off < 80; off += 9) {
  const h = new Hopper(world), d = new Driver(h, world, { lane: 0, skill: 1 });
  const p = T.pos(20, 0); h.place(p.x, p.y + 2, p.z, T.heading(p.i)); h.hint = p.i;
  let top = 0, tPress = 0, tLaunch = 0, kicks = 0, lastVy = 0;
  for (let k = 0; k < 120 * 9; k++) {
    d.update(dt, k * dt);
    const press = k >= 480 + off && k < 500 + off; h.jump = press; if (k === 480 + off) tPress = k;
    const before = h.highContact;
    h.step(dt);
    if (before && !h.highContact && !tLaunch) tLaunch = k;
    if (tLaunch && k > tLaunch && k < tLaunch + 200) { top = Math.max(top, h.y - T.py[Math.max(0, h.hint)]); if (h.phase === 0 && h.vy > lastVy + 1.5) kicks++; }
    lastVy = h.vy;
  }
  out.push(`${(top - 2.3).toFixed(1)}m after ${((tLaunch - tPress) / 120).toFixed(2)}s${kicks ? ' KICK' : ''}`);
}
console.log('high hop height above normal ride height, and wait from press to launch:\n' + out.join(' | '));

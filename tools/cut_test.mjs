// High hops at the inside of every hairpin, inside a race, to see that cutting it is sent back. TRACK=keep node tools/cut_test.mjs
import { buildWorld } from '../src/world.js';
import { Hopper, TUNE } from '../src/hopper.js';
import { Race } from '../src/race.js';
const world = buildWorld(process.env.TRACK || 'keep'), T = world.track, tags = T.def.tags;
let tries = 0, gained = 0, sentBack = 0; const prog = [];
for (let i = 0; i < T.N; i += 2) {
  if (tags[T.tag[i]] !== 'hairpin' && tags[T.tag[i + 8]] !== 'hairpin') continue;
  for (const side of [-1, 1]) {
    const wh = side < 0 ? T.wallL[i] : T.wallR[i]; if (wh < 4) continue;
    const h = new Hopper(world), r = { name: 'x', hopper: h, isPlayer: true, slot: 0, driver: null, baseTop: 1 };
    const race = new Race(world, [r]); race.state = 'racing'; h.frozen = false;
    const p = T.pos(i * T.STEP, side * (T.hw[i] - 3)), head = T.heading(i) + side * 0.9;
    h.place(p.x, p.y + TUNE.LEG_REST - 0.3, p.z, head); h.hint = i; h.vx = Math.sin(head) * 18; h.vz = -Math.cos(head) * 18; h.throttle = 1;
    r.lastS = i * T.STEP; r.lap = 0; r.total = r.lastS; r.goodS = r.lastS; r.goodLat = 0;
    const s0 = r.total; let back = 0;
    for (let k = 0; k < 240; k++) { h.jump = k > 2 && k < 12; const before = r.respawns; race.step(1 / 120); if (r.respawns > before) back++; }
    tries++; prog.push(Math.round(r.total - s0)); if (back) sentBack++; else if (r.total - s0 > 18 * 2 + 25) gained++;
  }
}
console.log('metres gained in 2 s:', prog.join(' '));
console.log('hairpin inside tries', tries, 'sent back', sentBack, 'got ahead unfairly (rough)', gained);

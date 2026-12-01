// Can a high hop carry a machine over a wall? Aim at the wall at speed, press high hop, see where it ends up.
// TRACK=keep node tools/wall_test.mjs
import { buildWorld } from '../src/world.js';
import { Hopper, TUNE } from '../src/hopper.js';
const world = buildWorld(process.env.TRACK), T = world.track, tags = T.def.tags || [];
const res = {};
for (let i = 0; i < T.N; i += 3) for (const side of [-1, 1]) {
  const wh = side < 0 ? T.wallL[i] : T.wallR[i]; if (!wh || T.bridge[i]) continue;
  for (const ang of [0.35, 0.7]) {
    const h = new Hopper(world), p = T.pos(i * T.STEP, side * (T.hw[i] - 3.5));
    const head = T.heading(i) + side * ang;
    h.place(p.x, p.y + TUNE.LEG_REST - 0.3, p.z, head); h.hint = i;
    h.vx = Math.sin(head) * 24; h.vz = -Math.cos(head) * 24; h.throttle = 1;
    let over = false, fell = false;
    for (let k = 0; k < 360; k++) {
      h.jump = k > 2 && k < 12; h.step(1 / 120);
      const q = T.nearest(h.x, h.z, h.hint);
      if (h.fell) { fell = true; break; }
      if (Math.abs(q.lat) > T.hw[q.near] + 1.5) over = true;
    }
    const key = (tags[T.tag[i]] || '?') + ' wall ' + wh.toFixed(1);
    res[key] = res[key] || { tries: 0, over: 0, fell: 0 };
    res[key].tries++; if (over) res[key].over++; if (fell) res[key].fell++;
  }
}
for (const [k, v] of Object.entries(res)) console.log(k.padEnd(22), 'tries', v.tries, 'got over and stayed', v.over, 'sent back', v.fell);

// Does the ground stick up through the road anywhere? (drawn terrain above the road surface)
import { buildWorld } from '../src/world.js';
for (const id of ['valley', 'keep', 'pass']) {
  const w = buildWorld(id), T = w.track; let bad = 0, worst = 0, at = -1;
  for (let i = 0; i < T.N; i++) for (const u of [-0.9, -0.45, 0, 0.45, 0.9]) {
    if (T.bridge[i]) continue;
    const lat = u * T.hw[i], p = T.pos(i * T.STEP, lat), g = w.terrainHeight(p.x, p.z), d = g - p.y;
    if (d > 0.15) { bad++; if (d > worst) { worst = d; at = i; } }
  }
  console.log(id, 'points with ground above the road', bad, 'worst', worst.toFixed(2), 'at sample', at, at >= 0 ? (T.def.tags ? T.def.tags[T.tag[at]] : '') : '');
}

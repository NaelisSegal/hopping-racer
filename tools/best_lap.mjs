// How fast can the robot driver get round alone, as it dares to corner harder? node tools/best_lap.mjs
import { buildWorld } from '../src/world.js';
import { Hopper } from '../src/hopper.js';
import { Race, Driver } from '../src/race.js';
const world = buildWorld(process.env.TRACK);
for (const aLat of [11, 13, 15, 17, 20, 24]) {
  const hopper = new Hopper(world), d = new Driver(hopper, world, { lane: 0, skill: 1, seed: 1 }); d.aLat = aLat;
  const r = { name: 'R', hopper, driver: d, slot: 0, baseTop: 1, isPlayer: false }, R = new Race(world, [r]);
  let off = 0;
  for (let k = 0; k < 120 * 200 && !r.done; k++) { R.step(1 / 120); if (R.state === 'racing' && hopper.kind !== 'road') off += 1 / 120; }
  console.log(`aLat ${aLat}: 3 laps ${r.finishTime.toFixed(1)}s, best lap ${r.bestLap.toFixed(1)}s, off road ${off.toFixed(1)}s, back-on-road ${r.respawns}`);
}

// Headless run: rivals only, to see that machines get round the lap. node tools/sim_test.mjs [racers] [seconds]
import { buildWorld } from '../src/world.js';
import { Hopper, TUNE } from '../src/hopper.js';
import { Race, Driver, LAPS } from '../src/race.js';
const n = +(process.argv[2] || 1), maxT = +(process.argv[3] || 240);
const world = buildWorld(process.env.TRACK), T = world.track;
const racers = [];
for (let k = 0; k < n; k++) {
  const hopper = new Hopper(world), skill = n === 1 ? 1 : 0.6 + 0.4 * (k / (n - 1));
  racers.push({ hopper, driver: new Driver(hopper, world, { lane: [-4, 4, -1.5, 1.5, -5, 5, 0, 3][k % 8], skill, seed: k + 1 }), name: 'R' + k, slot: k, baseTop: 1, isPlayer: false });
}
const race = new Race(world, racers);
const dt = 1 / 120; let t = 0, offroad = 0, maxSp = 0, laps = [], lastLap = -1, hops0 = 0;
const r0 = racers[0];
while (t < maxT) {
  race.step(dt); t += dt;
  if (race.state !== 'racing') continue;
  if (r0.hopper.kind !== 'road') offroad += dt;
  maxSp = Math.max(maxSp, r0.hopper.speed);
  if (r0.lap !== lastLap) { laps.push(race.time.toFixed(1)); lastLap = r0.lap; }
  if (racers.every((r) => r.done)) break;
}
console.log('lap line times (racer 0):', laps.join(' '), '| off road s', offroad.toFixed(1), '| top speed', maxSp.toFixed(1), '| hops', r0.hopper.hopCount);
for (const r of racers) console.log(r.name, 'place', r.place, 'done', r.done, 'time', r.finishTime.toFixed(1), 'best lap', r.bestLap.toFixed(1), 'respawns', r.respawns, 'lap', r.lap, 'cp', T.cpAt[Math.max(0, r.hopper.hint)].toFixed(1));

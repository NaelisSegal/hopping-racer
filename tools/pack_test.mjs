// The full field (7 rivals + a stand-in player) on a track: where time goes. TRACK=keep node tools/pack_test.mjs [playerALat]
import { buildWorld } from '../src/world.js';
import { Hopper } from '../src/hopper.js';
import { Race, Driver } from '../src/race.js';
import { NAMES, LANES, rival } from '../src/field.js';
const world = buildWorld(process.env.TRACK), T = world.track, pa = +(process.argv[2] || 20);
const racers = NAMES.map((name, k) => {
  const hopper = new Hopper(world), isPlayer = k === 0, f = isPlayer ? { skill: 1, top: 1, aLat: pa } : rival(k);
  const r = { name, hopper, isPlayer, slot: isPlayer ? 7 : k - 1, baseTop: f.top, driver: new Driver(hopper, world, { lane: LANES[k], skill: f.skill, seed: k + 1 }) };
  r.driver.aLat = f.aLat; hopper.topScale = f.top; return r;
});
const race = new Race(world, racers);
const slow = new Map(racers.map((r) => [r, 0])), byTag = {};
for (let k = 0; k < 120 * 260 && race.state !== 'finished'; k++) {
  race.step(1 / 120);
  if (race.state !== 'racing') continue;
  for (const r of racers) {
    if (r.hopper.speed < 9) slow.set(r, slow.get(r) + 1 / 120);
    if (r.isPlayer) { const tg = T.def.tags ? T.def.tags[T.tag[Math.max(0, r.hopper.hint)]] : ''; byTag[tg] = (byTag[tg] || 0) + 1 / 120; }
  }
}
for (const r of race.order) console.log(r.place, r.name.padEnd(8), r.done ? r.finishTime.toFixed(1) : 'dnf', 'best', r.bestLap.toFixed(1), 'walls', r.hopper.wallHits || 0, 'knocks', r.hopper.knocks || 0, 'slow s', slow.get(r).toFixed(1), 'resp', r.respawns);
console.log('player time by part:', Object.entries(byTag).map(([k, v]) => k + ' ' + v.toFixed(1)).join(', '));

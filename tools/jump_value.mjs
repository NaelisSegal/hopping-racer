// How much does spamming the high hop gain? A best-skill driver races the field three ways.
// node tools/jump_value.mjs
import { buildWorld } from '../src/world.js';
import { Hopper, TUNE } from '../src/hopper.js';
import { Race, Driver } from '../src/race.js';
import { LANES, rival } from '../src/field.js';
const world = buildWorld(process.env.TRACK);
const PLAYER_ALAT = +(process.argv[2] || 20);   // how hard the stand-in player corners
function race(mode) {
  const racers = [];
  for (let k = 0; k < 8; k++) {
    const hopper = new Hopper(world), isPlayer = k === 0;
    const f = isPlayer ? { skill: 1, top: 1, aLat: PLAYER_ALAT } : rival(k);
    const r = { name: 'R' + k, hopper, isPlayer, slot: isPlayer ? 7 : k - 1, baseTop: f.top };
    hopper.topScale = r.baseTop;
    r.driver = new Driver(hopper, world, { lane: LANES[k], skill: f.skill, seed: k + 1 }); r.driver.aLat = f.aLat;
    racers.push(r);
  }
  const p = racers[0], d = p.driver, u = d.update.bind(d);
  let t = 0, air = 0, highs = 0, prevHigh = false;
  d.update = (dt, time) => { u(dt, time); if (mode === 'spam') p.hopper.jump = Math.floor(time * 4) % 2 === 0; };
  const R = new Race(world, racers);
  for (let k = 0; k < 120 * 260; k++) {
    R.step(1 / 120);
    if (R.state === 'racing') { if (p.hopper.phase === 0) air += 1 / 120; if (p.hopper.highContact && !prevHigh) highs++; prevHigh = p.hopper.highContact; }
    if (racers.every((r) => r.done)) break;
  }
  const best = racers.slice(1).reduce((a, r) => Math.min(a, r.finishTime || 999), 999);
  return `${mode.padEnd(6)} player ${p.finishTime.toFixed(1)}s place ${p.place}, best rival ${best.toFixed(1)}s, gap ${(best - p.finishTime).toFixed(1)}s, best lap ${p.bestLap.toFixed(1)}, high hops ${highs}, air ${(100 * air / p.finishTime).toFixed(0)}%`;
}
console.log('stand-in player corners at', PLAYER_ALAT);
console.log(race('normal'));
console.log(race('spam'));
// where is the player (starting last) after the first stretch, with and without high hops?
function start(mode, secs) {
  const racers = [];
  for (let k = 0; k < 8; k++) {
    const hopper = new Hopper(world), isPlayer = k === 0;
    const f = isPlayer ? { skill: 1, top: 1, aLat: PLAYER_ALAT } : rival(k);
    const r = { name: 'R' + k, hopper, isPlayer, slot: isPlayer ? 7 : k - 1, baseTop: f.top };
    hopper.topScale = r.baseTop; r.driver = new Driver(hopper, world, { lane: LANES[k], skill: f.skill, seed: k + 1 }); r.driver.aLat = f.aLat;
    racers.push(r);
  }
  const p = racers[0], d = p.driver, u = d.update.bind(d);
  d.update = (dt, time) => { u(dt, time); if (mode === 'spam') p.hopper.jump = Math.floor(time * 4) % 2 === 0; };
  const R = new Race(world, racers); let passes = 0, over = 0;
  for (let k = 0; k < 120 * (secs + 3.6); k++) {
    R.step(1 / 120);
    for (const r of racers) if (!r.isPlayer && Math.hypot(r.hopper.x - p.hopper.x, r.hopper.z - p.hopper.z) < 2.5 && Math.abs(r.hopper.y - p.hopper.y) > 2.2) over++;
  }
  return `${mode.padEnd(6)} after ${secs}s: place ${p.place}, ticks passing straight over a rival ${over}`;
}
for (const s of [8, 15, 30]) { console.log(start('normal', s)); console.log(start('spam', s)); }

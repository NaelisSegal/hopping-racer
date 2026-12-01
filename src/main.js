// Hoprace, browser build: a choice of tracks, eight machines, three laps.
import * as THREE from 'three';
import { buildWorld } from './world.js';
import { makeTerrain, makeRoad, makeBridge, makeWalls, makeSky, makePatches, makeDecks, makeMovers } from './scene.js';
import { TRACKS, ORDER, DEFAULT_TRACK } from './tracks/index.js';
import { LOOKS } from './looks/index.js';
import { makeScenery, makeSigns } from './scenery.js';
import { Hopper, TUNE } from './hopper.js';
import { Machine, LIVERIES } from './machine.js';
import { Race, Driver, LAPS } from './race.js';
import { clamp, lerp } from './noise.js';
import { NAMES, LANES, rival } from './field.js';

const params = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, +(params.get('pr') || 1.5)));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(66, 1, 0.5, 5000);
function resize() { const w = window.innerWidth, h = window.innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
window.addEventListener('resize', resize); resize();

const trackId = TRACKS[params.get('track')] ? params.get('track') : DEFAULT_TRACK;
const look = LOOKS[trackId];
$('loading').textContent = TRACKS[trackId].loading || 'Loading the track…';
const world = buildWorld(trackId), T = world.track;
scene.add(makeTerrain(world, look), makeRoad(world, look), makeWalls(world, look), makeSigns(world, look), makePatches(world), makeDecks(world, look));
if (look.bridge !== 'own') scene.add(makeBridge(world));
const movers = makeMovers(world); scene.add(movers);
const water = look.makeWater ? look.makeWater(world) : new THREE.Group(); scene.add(water);
if (!water.userData.tick) water.userData.tick = () => {};
const sky = makeSky(scene, look);
const extras = look.extras ? look.extras(world, scene) : null;

// ---- choosing a track: T opens the list; a number or a click starts that track (the page reloads with it)
function trackList() {
  const el = $('tracks');
  el.innerHTML = '<h1>Tracks</h1>' + ORDER.map((id, k) => `<div class="trk${id === trackId ? ' on' : ''}" data-id="${id}"><b>${k + 1}. ${TRACKS[id].name}</b><span>${TRACKS[id].blurb}</span></div>`).join('') + '<p>Press a number or click · T to close</p>';
  el.style.display = el.style.display === 'block' ? 'none' : 'block';
  paused = el.style.display === 'block';      // the race waits while the list is open
}
function goTrack(id) { const u = new URLSearchParams(location.search); u.set('track', id); location.search = u.toString(); }
$('tracks').addEventListener('click', (e) => { const d = e.target.closest('.trk'); if (d) goTrack(d.dataset.id); });

// ---- racers: the player starts at the back of the grid
const auto = params.has('auto');
const racers = NAMES.map((name, k) => {
  const hopper = new Hopper(world), isPlayer = k === 0;
  const f = isPlayer ? { skill: 1, top: 1, aLat: 20 } : rival(k);
  const r = { name, hopper, isPlayer, slot: isPlayer ? 7 : k - 1, baseTop: f.top,
    machine: new Machine(scene, LIVERIES[k][0], LIVERIES[k][1]), driver: null };
  hopper.topScale = r.baseTop;
  if (!isPlayer || auto) { r.driver = new Driver(hopper, world, { lane: LANES[k], skill: f.skill, seed: k + 1 }); r.driver.aLat = f.aLat; }
  return r;
});
const player = racers[0];
const race = new Race(world, racers);

// ---- keys
const keys = new Set();
const KEYMAP = { KeyW: 'go', ArrowUp: 'go', KeyS: 'brake', ArrowDown: 'brake', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'jump' };
let steer = 0, paused = false, camMode = 0;
window.addEventListener('keydown', (e) => {
  if (KEYMAP[e.code]) { keys.add(KEYMAP[e.code]); e.preventDefault(); }
  if (e.repeat) return;
  if (e.code === 'KeyR') player.wantReset = race.state === 'racing';
  if (e.code === 'Enter') { race.gridUp(); $('results').style.display = 'none'; cam.primed = false; }
  if (e.code === 'KeyP') paused = !paused;
  if (e.code === 'KeyT') trackList();
  if ($('tracks').style.display === 'block' && /^Digit[1-9]$/.test(e.code)) { const id = ORDER[+e.code.slice(5) - 1]; if (id) goTrack(id); }
  if (e.code === 'KeyC') camMode = (camMode + 1) % CAMS.length;
  if (e.code === 'Backquote') { const t = $('tune'); t.style.display = t.style.display === 'block' ? 'none' : 'block'; $('fps').style.display = t.style.display; }
});
window.addEventListener('keyup', (e) => { if (KEYMAP[e.code]) keys.delete(KEYMAP[e.code]); });
window.addEventListener('blur', () => keys.clear());
function readInput(dt) {
  if (player.driver) return;
  const h = player.hopper;
  h.throttle = keys.has('go') ? 1 : 0; h.brake = keys.has('brake') ? 1 : 0;
  const raw = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
  // keys are on or off: ramp them so a tap is a small correction, not a lurch
  const rate = Math.abs(raw) > Math.abs(steer) ? 5 : 9;
  steer = steer < raw ? Math.min(raw, steer + rate * dt) : Math.max(raw, steer - rate * dt);
  h.steer = steer; h.jump = keys.has('jump');
}

// ---- chase camera: follows height slowly so the horizon stays calm while the machine hops in frame
const CAMS = [{ dist: 9.5, height: 3.6, lookUp: 1.4 }, { dist: 15, height: 5.6, lookUp: 1.6 }, { dist: 5, height: 2.1, lookUp: 1.1 }];
const cam = { yaw: 0, y: 0, primed: false };
const focus = new THREE.Vector3(), lookAt = new THREE.Vector3();
function chase(p, dt) {
  const h = player.hopper, m = CAMS[camMode], sp = h.speed;
  let want = h.heading;
  if (sp > 8) { let d = Math.atan2(h.vx, -h.vz) - want; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; want += d * 0.35; }
  if (!cam.primed) { cam.yaw = want; cam.y = p.y; cam.primed = true; }
  let d = want - cam.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  cam.yaw += d * (1 - Math.exp(-dt / 0.2));
  cam.y += (p.y - cam.y) * (1 - Math.exp(-dt / 0.45));
  const fx = Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
  focus.set(p.x, cam.y, p.z);
  camera.position.set(focus.x - fx * m.dist, focus.y + m.height, focus.z - fz * m.dist);
  const cg = world.ground(camera.position.x, camera.position.z, h.hint);
  const floor = Math.max(world.terrainHeight(camera.position.x, camera.position.z), cg.y) + 1.2;
  if (camera.position.y < floor) camera.position.y = floor;
  // under a roof (the gallery): the camera stays under it too, and looks along the road, not down at it
  const ci = cg.q.near, hi = Math.max(0, h.hint), roofed = T.roof[ci] ? ci : T.roof[hi] ? hi : -1;
  if (roofed >= 0) {
    const top = Math.min(T.roof[ci] ? T.py[ci] + T.roof[ci] : 1e9, T.roof[hi] ? T.py[hi] + T.roof[hi] : 1e9) - 0.9;
    if (camera.position.y > top) camera.position.y = Math.max(floor, top);
  }
  lookAt.set(focus.x + fx * 6, focus.y + m.lookUp, focus.z + fz * 6);
  camera.lookAt(lookAt);
  const fov = lerp(66, 80, clamp((sp - 10) / 30, 0, 1));
  if (Math.abs(fov - camera.fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
}

// ---- screen text
const ORD = ['st', 'nd', 'rd', 'th', 'th', 'th', 'th', 'th'];
const clock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
let shown = {};
function setText(id, html) { if (shown[id] !== html) { shown[id] = html; $(id).innerHTML = html; } }
function hud() {
  setText('place', `${player.place || 8}<small>${ORD[(player.place || 8) - 1]}</small>`);
  setText('lap', `Lap ${clamp(player.lap + 1, 1, race.laps)} / ${race.laps}`);
  setText('time', clock(race.time));
  setText('speed', `${Math.round(player.hopper.speed * 3.6)}<small>km/h</small>`);
  const c = race.count;
  setText('count', race.state === 'countdown' ? (c > 3 ? '' : String(Math.ceil(c))) : race.time < 1.2 ? 'GO' : '');
  if (race.state === 'racing' && race.time > 6) $('keys').style.opacity = 0;
  if (race.state === 'countdown') $('keys').style.opacity = 0.95;
  if (race.state === 'finished' && $('results').style.display !== 'block') {
    const rows = race.order.map((r) => `<tr class="${r.isPlayer ? 'me' : ''}"><td>${r.place}</td><td>${r.name}</td><td style="text-align:right">${r.done ? clock(r.finishTime) : '…'}</td></tr>`).join('');
    $('results').innerHTML = `<h1>${player.place}${ORD[player.place - 1]} place</h1><table>${rows}</table><p>Best lap ${clock(player.bestLap)} · Enter to race again · T for another track</p>`;
    $('results').style.display = 'block';
  }
}

// ---- tuning panel (the ` key): movement is still open, so the main numbers can be tried live
const TUNABLE = [['G', 6, 24, 0.5, 'gravity'], ['HOP_CRUISE', 0.2, 2.5, 0.05, 'hop height at speed'], ['HOP_JUMP', 1.5, 7, 0.1, 'high hop height'], ['V_TOP', 20, 55, 1, 'top speed m/s'],
  ['DRIVE_FORCE', 8000, 50000, 1000, 'push'], ['MU', 0.6, 2.5, 0.05, 'grip'], ['YAW_RATE_HIGH', 0.6, 2.4, 0.05, 'turn rate at speed'], ['YAW_RATE_LOW', 1, 4, 0.1, 'turn rate when slow']];
$('tune').innerHTML = '<div style="margin-bottom:6px">Movement numbers (press ` to hide)</div>' + TUNABLE.map(([k, a, b, s, label]) => `<label>${label}<input type="range" data-k="${k}" min="${a}" max="${b}" step="${s}" value="${TUNE[k]}"><span id="tv_${k}">${TUNE[k]}</span></label>`).join('');
$('tune').addEventListener('input', (e) => { const k = e.target.dataset.k; if (k) { TUNE[k] = +e.target.value; $('tv_' + k).textContent = e.target.value; } });

// ---- the loop: the race runs in fixed 1/120 s ticks; drawing blends between the last two ticks
const DT = 1 / 120;
let last = performance.now(), acc = 0, time = 0, frames = 0, fpsT = 0, ready = false;
const speedup = +(params.get('speed') || 1);
const free = params.get('cam');       // "s,lat,height,lookS" a fixed camera for looking at the track
const side = +(params.get('side') || 0); // a camera that rides beside the player's machine, this many metres to its right
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!ready || window.HOLD) return;      // HOLD: a test camera owns the picture
  if (!paused) {
    acc += dt * speedup; time += dt;
    let n = 0;
    while (acc >= DT && n < 40) { readInput(DT); race.step(DT); acc -= DT; n++; }
    if (n === 40) acc = 0;
  }
  draw(dt, clamp(acc / DT, 0, 1));
  frames++; fpsT += dt;
  if (fpsT > 1) { setText('fps', `${Math.round(frames / fpsT)} fps · ${renderer.info.render.calls} draws · ${Math.round(renderer.info.render.triangles / 1000)}k tris`); frames = 0; fpsT = 0; }
}
function draw(dt, a) {
  let pp = null;
  for (const r of racers) { const p = r.machine.update(r.hopper, a, dt); if (r.isPlayer) pp = p; }
  if (free) {
    const [s, lat, hgt, look, lookLat] = free.split(',').map(Number), p = T.pos(s, lat), q = T.pos(look ?? s + 30, lookLat ?? 0);
    camera.position.set(p.x, Math.max(p.y, world.terrainHeight(p.x, p.z)) + hgt, p.z); camera.lookAt(q.x, q.y + 1.5, q.z); sky.follow(new THREE.Vector3(q.x, q.y, q.z));
  } else if (side) {
    const h = player.hopper, i = Math.max(0, h.hint), gy = T.py[i];
    camera.position.set(pp.x - T.tz[i] * side, gy + 2.6, pp.z + T.tx[i] * side); camera.lookAt(pp.x, gy + 2.6, pp.z); sky.follow(pp);
  } else { chase(pp, dt); sky.follow(pp); }
  sky.tick(time); water.userData.tick(time); movers.userData.tick(race.time);
  if (extras && extras.userData.tick) extras.userData.tick(time, race.time, world);
  hud();
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

makeScenery(world, scene, look).then((g) => {
  ready = true; $('loading').style.display = 'none'; last = performance.now();
  if (!params.get('track') && !auto && !free) trackList();      // no track asked for: offer the list first
  window.HOP = { trackId, race, racers, player, world, TUNE, renderer, scene, camera, stats: g.userData.stats,
    pause(v) { paused = v; acc = 0; }, draw, ticks(n) { for (let k = 0; k < n; k++) { readInput(DT); race.step(DT); } } };
}).catch((err) => { $('loading').textContent = 'Could not load the scenery: ' + err.message; console.error(err); });

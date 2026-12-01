// Rival drivers and the race itself: grid, countdown, laps, places, bumping, and putting a machine
// back on the road when it falls in the water or the gorge.
import { TUNE, STANCE, onRoad } from './hopper.js';
import { clamp } from './noise.js';

const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// Drives a hopper along the road: looks ahead, steers at a point, slows for corners, keeps clear of logs and the gap.
export class Driver {
  constructor(hopper, world, { lane = 0, skill = 1, seed = 1 } = {}) {
    this.h = hopper; this.T = world.track; this.world = world; this.lane = lane; this.laneNow = lane; this.skill = skill; this.phase = seed * 1.7;
    this.aLat = 7.5 + 3.5 * skill;          // how hard it dares corner, m/s^2
  }
  update(dt, time) {
    const h = this.h, T = this.T, N = T.N, i = Math.max(0, h.hint), sp = h.speed;
    // the lane is set for a road 16 m wide; on a narrower road everyone squeezes in. Look a little ahead for narrowing.
    let hw = T.hw[i];
    for (let d = 2; d <= 24; d += 2) hw = Math.min(hw, T.hw[(i + d) % N]);
    const room = Math.max(0.5, hw - 2.2);
    let want = clamp((this.lane + Math.sin(time * 0.23 + this.phase) * 1.3) * Math.min(1, room / 5.8), -room, room);
    for (const lg of T.logs) {
      const ahead = ((lg.i - i + N + N / 2) % N - N / 2) * T.STEP, h = T.hw[lg.i];
      if (ahead > -3 && ahead < 60) want = lg.lat0 <= -h + 0.01 ? clamp(want, lg.lat1 + 2.2, h - 1.6) : clamp(want, -h + 1.6, lg.lat0 - 2.2);
    }
    // springboards are for whoever wants the leap: rivals keep off them
    for (const sp of T.patches) {
      if (sp.kind !== 'spring') continue;
      const ahead = ((sp.i0 - i + N + N / 2) % N - N / 2) * T.STEP, past = ((sp.i1 - i + N + N / 2) % N - N / 2) * T.STEP;
      if (ahead < 60 && past > -3) want = sp.lat0 + sp.lat1 > 0 ? Math.min(want, sp.lat0 - 2.0) : Math.max(want, sp.lat1 + 2.0);
    }
    // something rolling this way in my lane: move over
    for (const b of this.world.barrels) {
      if (!b) continue;
      const ahead = ((b.s / T.STEP - i + N + N / 2) % N - N / 2) * T.STEP;
      if (ahead <= 2 || ahead > 60) continue;
      const bl = b.lat + (b.vlat || 0) * (ahead / Math.max(sp, 8));        // where it will be when I get there
      if (Math.abs(bl) > T.hw[i] + 1.5) continue;
      // pass behind an animal (the side it is coming from); pass a barrel on whichever side is nearer
      if (Math.abs(bl - want) < 3.0) want = clamp(bl + (b.vlat ? -Math.sign(b.vlat) * 3.4 : want >= bl ? 3.2 : -3.2), -room, room);
    }
    const toGap = ((T.gap.i0 - i + N + N / 2) % N - N / 2) * T.STEP;
    if (T.gap.i1 > T.gap.i0 && toGap > -14 && toGap < 80) want = Math.max(want, 5.2);
    if (T.bridge[i]) want = clamp(want, -T.hw[i] + 2.5, T.hw[i] - 2.5);
    this.laneNow += clamp(want - this.laneNow, -7 * dt, 7 * dt);
    // steer at a point ahead on the chosen line; correct for where the machine actually is across the road
    const look = 9 + sp * 0.5, s = (i + (h.q ? h.q.f : 0)) * T.STEP;
    const p = T.pos(s + look, this.laneNow);
    const err = wrap(Math.atan2(p.x - h.x, -(p.z - h.z)) - h.heading);
    h.steer = clamp(err * 2.6, -1, 1);
    // top speed for what is coming: corner speed, plus room to brake
    let vt = TUNE.V_TOP * h.topScale + 2;
    for (let d = 0; d < 80; d += 4) {
      const j = (i + Math.round(d / T.STEP)) % N, k = Math.abs(T.curv[j]);
      // on packed snow the foot holds about a third as well: corner slower and brake earlier
      const icy = T.patches.length && (T.patchAt(j, 0) || {}).kind === 'ice';
      if (k > 0.003) { const vc = Math.sqrt((icy ? Math.min(this.aLat, 6.5) : this.aLat) / k); vt = Math.min(vt, Math.sqrt(vc * vc + 2 * (icy ? 5 : 9) * d)); }
    }
    h.throttle = sp < vt ? 1 : 0;
    h.brake = sp > vt + 1.5 ? clamp((sp - vt) / 6, 0.25, 1) : 0;
    h.jump = false;
  }
}

export const LAPS = 3;          // unless the track says otherwise (def.laps)

export class Race {
  constructor(world, racers) {
    this.world = world; this.T = world.track; this.racers = racers; this.laps = world.def.laps || LAPS;     // racer: {hopper, driver|null, name, isPlayer, ...}
    this.time = 0; this.state = 'countdown'; this.count = 3.6; this.order = racers.slice(); this.finished = [];
    this.gridUp();
  }
  gridUp() {
    const T = this.T;
    this.time = 0; this.state = 'countdown'; this.count = 3.6; this.finished = [];
    for (const m of T.movers) { m.hit = undefined; m.burst = null; m.startled = undefined; }
    this.racers.forEach((r, k) => {
      const row = Math.floor(r.slot / 2), col = r.slot % 2;
      const s = T.length - 9 - row * 7.5 - col * 3.2, lat = col ? 3.6 : -3.6, p = T.pos(s, lat);
      r.hopper.place(p.x, p.y + TUNE.LEG_REST - TUNE.STAND_COMP, p.z, T.heading(p.i));
      r.hopper.frozen = true; r.hopper.throttle = 0; r.hopper.brake = 0; r.hopper.steer = 0; r.hopper.jump = false;
      r.lap = -1; r.lastS = s; r.total = s - T.length; r.done = false; r.finishTime = 0; r.goodS = s; r.goodLat = lat; r.stuck = 0; r.respawns = 0; r.hold = 0;
      r.bestLap = 0; r.lapStart = 0;
      if (r.driver) { r.driver.laneNow = lat; }
    });
  }
  // one tick of the whole race
  step(dt) {
    const T = this.T;
    if (this.state === 'countdown') {
      this.count -= dt;
      if (this.count <= 0) { this.state = 'racing'; for (const r of this.racers) r.hopper.frozen = false; }
    } else this.time += dt;
    this.world.time = this.time;
    const player = this.racers.find((r) => r.isPlayer);
    for (const r of this.racers) {
      const h = r.hopper;
      if (r.hold > 0) { r.hold -= dt; if (r.hold <= 0 && this.state !== 'countdown') h.frozen = false; }
      if (r.driver && this.state !== 'countdown' && !h.frozen) {
        r.driver.update(dt, this.time);
        // keep the field together a little: rivals far ahead ease off, rivals far behind push on
        if (player && !r.isPlayer) { const gap = r.total - player.total; h.topScale = r.baseTop * (gap > 70 ? 0.94 : gap < -90 ? 1.05 : 1); }
      }
      if (r.done && !r.isPlayer) { /* keeps driving after the flag */ }
      h.step(dt);
    }
    this.bump();
    // barrels: a machine that meets one with its foot below the barrel's top is knocked, and the barrel bursts
    if (T.movers.length) {
      const bs = this.world.barrels = this.world.moversAt(this.time);
      for (const b of bs) {
        if (!b) continue;
        for (const r of this.racers) {
          const h = r.hopper;
          if (b.age < 0.7 || h.frozen || Math.hypot(h.x - b.x, h.z - b.z) > b.r + 1.2 || h.y - TUNE.LEG_REST > b.y + b.r) continue;
          if (b.cross) {
            // an animal: a bump that costs speed, once; it carries on walking
            if (this.time < (r.bumpUntil || 0)) continue;
            r.bumpUntil = this.time + 1.2; b.m.startled = this.time;
            const k = b.m.soft || 0.6; h.vx *= k; h.vz *= k; h.knocks = (h.knocks || 0) + 1; r.animalHits = (r.animalHits || 0) + 1;
            continue;
          }
          b.m.hit = b.cycle; b.m.burst = { t: this.time, x: b.x, y: b.y, z: b.z };
          h.vx *= 0.5; h.vz *= 0.5; h.knocks = (h.knocks || 0) + 1; r.barrelHits = (r.barrelHits || 0) + 1;
          break;
        }
      }
    }
    for (const r of this.racers) {
      const h = r.hopper, q = h.q; if (!q) continue;
      const s = (q.i + q.f) * T.STEP;
      let ds = s - r.lastS;
      // a jump along the lap in one tick: the machine came down on another piece of road, or crossed the inside of a bend.
      // Both are allowed now (road is road; walls and falls are what stop a cut), so it is only counted.
      const leap = Math.abs(ds) > 14 && Math.abs(ds) < T.length / 2 && !h.frozen;
      if (leap) { r.leaps = (r.leaps || 0) + 1; r.leapGain = (r.leapGain || 0) + ds; }
      h.reacq = false;
      if (ds < -T.length / 2) { r.lap++; this.onLap(r); } else if (ds > T.length / 2) r.lap--;
      r.lastS = s; r.total = r.lap * T.length + s;
      if (h.phase === STANCE && onRoad(h.kind) && !h.onDeck && Math.abs(q.lat) < T.hw[q.near] - 1) { r.goodS = s; r.goodLat = q.lat; }
      // back on the road after a fall, or when wedged
      if (this.state === 'racing' && !h.frozen) { r.stuck = h.speed < 1.5 && (r.driver || h.throttle > 0.5) ? r.stuck + dt : 0; }
      if (h.fell || r.stuck > 3.5 || r.wantReset) this.respawn(r);
    }
    this.order = this.racers.slice().sort((a, b) => (a.done && b.done ? a.finishTime - b.finishTime : a.done ? -1 : b.done ? 1 : b.total - a.total));
    this.order.forEach((r, k) => { r.place = k + 1; });
  }
  onLap(r) {
    if (r.lap >= 1) { const lt = this.time - r.lapStart; if (!r.bestLap || lt < r.bestLap) r.bestLap = lt; }
    r.lapStart = this.time;
    if (r.lap >= this.laps && !r.done) {
      r.done = true; r.finishTime = this.time; this.finished.push(r);
      if (r.isPlayer) this.state = 'finished';
    }
  }
  respawn(r) {
    const T = this.T, back = r.goodS - 5, i0 = Math.floor((((back / T.STEP) % T.N) + T.N) % T.N), room = Math.max(0, T.hw[i0] - 2.5);
    const p = T.pos(back, clamp(r.goodLat, -Math.min(5, room), Math.min(5, room)));
    r.hopper.place(p.x, p.y + TUNE.LEG_REST - 0.3, p.z, T.heading(p.i));
    r.hopper.hint = p.i; r.hopper.frozen = true; r.hold = 0.7; r.stuck = 0; r.wantReset = false; r.respawns++;
    r.lastS = ((back % T.length) + T.length) % T.length;
    if (r.driver) r.driver.laneNow = clamp(r.goodLat, -Math.min(5, room), Math.min(5, room));
  }
  // machines push each other apart, gently
  bump() {
    const R = 2.5, rs = this.racers;
    for (let a = 0; a < rs.length; a++) for (let b = a + 1; b < rs.length; b++) {
      const A = rs[a].hopper, B = rs[b].hopper, dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz);
      // a machine only passes over another if its foot clears the other's body: about 3.1 m higher
      if (d > R || d < 0.01 || Math.abs(B.y - A.y) > 3.1) continue;
      const nx = dx / d, nz = dz / d, push = (R - d) / 2;
      A.x -= nx * push; A.z -= nz * push; B.x += nx * push; B.z += nz * push;
      const rel = (B.vx - A.vx) * nx + (B.vz - A.vz) * nz;
      if (rel < 0) { const j = -rel * 0.6; A.vx -= nx * j; A.vz -= nz * j; B.vx += nx * j; B.vz += nz * j; }
    }
  }
}

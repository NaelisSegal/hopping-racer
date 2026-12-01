// The one-legged machine. This is the leg model from the Godot game (an earlier version of Hoprace),
// carried over with the same numbers; the motion and the ground contact that Godot's physics engine
// used to do are done here in plain code.
//
// The leg is a powered actuator. Every contact: it squashes and absorbs the landing, then pushes the
// body up to exactly the speed that gives the hop height asked for. While the foot is planted it
// grips: driving, braking and cornering are forces through the foot, limited by friction. In the
// air the machine keeps its momentum and can only turn to face a new way.
import { clamp, lerp } from './noise.js';

export const TUNE = {
  G: 16, MASS: 600,
  LEG_REST: 2.3, LEG_MAX_COMP: 1.0, K_LEG: 70000, C_LEG: 6500, F_LEG_MAX: 70000, STAND_COMP: 0.45,
  HOP_IDLE: 0.22, HOP_CRUISE: 0.55, HOP_JUMP: 3.2, HOP_BRAKE: 0.18, HOP_WATER: 1.6,
  DRIVE_FORCE: 24000, DRIVE_POWER: 1.15e6, V_TOP: 35, BRAKE_FORCE: 30000, REVERSE_FORCE: 9000, REVERSE_MAX: 7,
  LAT_TAU: 0.05, MU: 1.45, AIR_DRAG: 3.2, COAST_DRAG: 1400,
  YAW_RATE_LOW: 2.4, YAW_RATE_HIGH: 1.25, YAW_ACCEL: 9, SLIP_ASSIST_DEG: 28,
  JUMP_FORCE: 1.8,      // a high hop may push this much harder than a normal one (new here: in the Godot game the high hop could not reach its height at speed)
  STOMP_V: 9, FOOT_REACH: 1.2, HULL: 1.05, GRASS_DRAG: 0.42, GRASS_MU: 0.85, WATER_DRAG: 0.9,
  ICE_MU: 0.42, MUD_DRAG: 0.6,      // packed snow and ice: the foot cannot push sideways much. Mud: every landing in it costs speed
  HARD_V: 13, CRASH_V: 19,           // coming down faster than HARD_V (a fall of about 5 m) costs speed; faster than CRASH_V (about 11 m) is a crash
};
const ROADLIKE = { road: 1, ice: 1, mud: 1, spring: 1 };
export const onRoad = (kind) => ROADLIKE[kind] === 1;
export const FLIGHT = 0, STANCE = 1;
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const toward = (v, target, step) => (v < target ? Math.min(v + step, target) : Math.max(v - step, target));

export class Hopper {
  constructor(world) {
    this.world = world;
    // driver inputs, set every tick by the player or a rival's driver
    this.throttle = 0; this.brake = 0; this.steer = 0; this.jump = false;
    this.topScale = 1;               // rivals differ a little in top speed
    this.x = 0; this.y = 0; this.z = 0; this.vx = 0; this.vy = 0; this.vz = 0;
    this.heading = 0; this.yawRate = 0;
    this.phase = FLIGHT; this.frozen = false;
    this.fx = 0; this.fy = 0; this.fz = 0;      // foot
    this.nx = 0; this.ny = 1; this.nz = 0;      // ground normal under the foot
    this.hint = -1; this.lat = 0; this.kind = 'road'; this.q = null;
    this.reset();
  }
  reset() {
    this.compression = 0; this.legForce = 0; this.slipping = false; this.surfaceMu = 1; this.surfaceDrag = 0; this.surfaceKind = 'road';
    this.hopCount = 0; this.airtime = 0; this.stanceTime = 0; this.landingImpact = 0; this.touchdowns = 0;
    this.phaseT = 0; this.hTarget = TUNE.HOP_IDLE; this.apex = 0; this.footGroundY = 0;
    this.jumpPrev = false; this.jumpPending = false; this.highContact = false; this.stomping = false; this.stompNext = false; this.stompCount = 0;
    this.ax = 0; this.ay = 0; this.az = 0;      // smoothed acceleration, for the visual lean
    this.scrape = 0; this.fell = false; this.crashed = false; this.reacq = false; this.springH = 0; this.outside = false; this.onDeck = false;
  }
  place(x, y, z, yaw) {
    this.x = x; this.y = y; this.z = z; this.vx = this.vy = this.vz = 0;
    this.heading = yaw; this.yawRate = 0; this.phase = FLIGHT;
    this.reset();
    this.fx = x; this.fy = y - TUNE.LEG_REST; this.fz = z;
    this.hint = -1;
    this.px = x; this.py = y; this.pz = z; this.pfx = this.fx; this.pfy = this.fy; this.pfz = this.fz; this.pHeading = yaw;
  }
  get speed() { return Math.hypot(this.vx, this.vz); }
  fwdX() { return Math.sin(this.heading); }
  fwdZ() { return -Math.cos(this.heading); }

  step(dt) {
    const T = TUNE, W = this.world;
    // remember the last state so drawing can blend between ticks
    this.px = this.x; this.py = this.y; this.pz = this.z; this.pfx = this.fx; this.pfy = this.fy; this.pfz = this.fz; this.pHeading = this.heading;
    this.phaseT += dt;
    this.apex = Math.max(this.apex, this.y);
    const v0x = this.vx, v0y = this.vy, v0z = this.vz;

    // a press, not a hold: it arms one high hop for the next time the foot is down. Nothing happens in the air.
    // (The Godot game fired the leg down on a press in the air, to land sooner; that read as a second jump.)
    if (this.jump && !this.jumpPrev && !this.frozen) this.jumpPending = true;
    this.jumpPrev = this.jump;
    this.updateHeading(dt);
    this.hTarget = this.hopTarget();

    // the ground under the hip, and its slope
    let g = W.ground(this.x, this.z, this.hint, undefined, this.y);
    // in the air and past the road's edge: is there another piece of road under here? Road is road: carry on from it.
    if (this.phase === FLIGHT && Math.abs(g.q.lat) > W.track.halfAt(g.q.i, g.q.f) + 0.6) {
      const tr = W.track, qg = tr.nearest(this.x, this.z, -1, this.y);
      if (qg.near !== g.q.near && Math.abs(qg.lat) <= tr.hw[qg.near] + 0.3 && this.y - T.LEG_REST > tr.py[qg.near] - 1.2 && this.y - T.LEG_REST < tr.py[qg.near] + 6) {
        const far = Math.abs(((qg.near - g.q.near + tr.N + tr.N / 2) % tr.N) - tr.N / 2) > 12;
        g = W.ground(this.x, this.z, qg.near, undefined, this.y);
        if (far) this.reacq = true;
      }
    }
    this.hint = g.q.near; this.lat = g.q.lat; this.kind = g.kind; this.q = g.q; this.onDeck = !!g.deck;
    const hit = this.y - g.y <= T.LEG_REST + 0.05;
    let nx = 0, ny = 1, nz = 0;
    if (hit) {
      const e = 0.6;
      const hx = W.ground(this.x + e, this.z, this.hint, undefined, this.y).y - W.ground(this.x - e, this.z, this.hint, undefined, this.y).y;
      const hz = W.ground(this.x, this.z + e, this.hint, undefined, this.y).y - W.ground(this.x, this.z - e, this.hint, undefined, this.y).y;
      nx = -hx / (2 * e); nz = -hz / (2 * e);
      const hl = Math.hypot(nx, nz); if (hl > 0.9) { nx *= 0.9 / hl; nz *= 0.9 / hl; }     // a ledge edge is not a wall to push off
      const l = Math.hypot(nx, 1, nz); nx /= l; ny = 1 / l; nz /= l;
    }
    let fxA = 0, fyA = -T.G * T.MASS, fzA = 0;       // forces this tick

    if (this.phase === FLIGHT) {
      this.airtime += dt;
      // touch down only while coming down, and only on ground the leg can absorb
      if (hit && this.vy < 0 && this.phaseT > 0.05 && this.y - g.y > T.LEG_REST - T.LEG_MAX_COMP) this.touchdown(g);
    }
    if (this.phase === STANCE) {
      if (!hit) this.liftoff();                       // ran off a crest: nothing under the foot
      else {
        const f = this.stance(dt, g, nx, ny, nz);
        if (f) { fxA += f[0]; fyA += f[1]; fzA += f[2]; }
      }
    }
    if (this.phase === FLIGHT && W.windAt && !this.frozen) {
      // a cross wind only pushes a machine that is in the air
      const w = W.windAt(this.hint);
      if (w) { const tr = W.track, i = this.hint; fxA += -tr.tz[i] * w * T.MASS; fzA += tr.tx[i] * w * T.MASS; }
    }
    if (this.phase === FLIGHT) {
      // beached on an edge with the foot over nothing: the leg scrabbles and kicks the machine off
      // (only when the hull is actually resting on something: without that test this fired at the top of every long hop)
      if (this.airtime > 0.45 && Math.abs(this.vy) < 0.4 && this.phaseT > 0.45 && this.y - g.y < T.HULL + 0.2) {
        this.vx += this.fwdX() * 5; this.vz += this.fwdZ() * 5; this.vy += 6; this.phaseT = 0;
      }
    }
    // air drag always
    const sp = Math.hypot(this.vx, this.vy, this.vz);
    fxA -= this.vx * sp * T.AIR_DRAG; fyA -= this.vy * sp * T.AIR_DRAG; fzA -= this.vz * sp * T.AIR_DRAG;

    this.vx += (fxA / T.MASS) * dt; this.vy += (fyA / T.MASS) * dt; this.vz += (fzA / T.MASS) * dt;
    this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;

    // walls along the road edge (castle walls, bridge rails): the machine is held inside and loses speed against them
    const tr = W.track;
    {
      const q0 = tr.nearest(this.x, this.z, this.hint), i = q0.near, side = q0.lat < 0 ? -1 : 1;
      const hw = tr.halfAt(q0.i, q0.f), walls = side < 0 ? tr.wallL : tr.wallR;
      // a wall runs between two samples that both have one, the same as it is drawn: nothing invisible past its end
      const wh = walls[q0.i] > 0 && walls[(q0.i + 1) % tr.N] > 0 ? walls[i] : 0;
      const edgeY = tr.py[i] - side * hw * tr.bank[i];
      const lim = hw - 1.0, over = Math.abs(q0.lat) - lim;
      const rx = -tr.tz[i], rz = tr.tx[i];
      // a wall holds whatever is inside it and below its top. Over the top and out the other side is allowed:
      // what happens next depends on where the machine comes down (see "fell" below).
      // (A machine that is outside, or coming back in from outside, is not held: it may drop in over the wall from above.)
      if (Math.abs(q0.lat) > hw + 1.4) this.outside = true; else if (Math.abs(q0.lat) < hw - 1.0) this.outside = false;
      if (wh > 0 && over > 0 && !this.outside && this.y - T.LEG_REST < edgeY + wh && this.y > edgeY - 1.5) {
        this.x -= rx * side * over; this.z -= rz * side * over;
        const vOut = (this.vx * rx + this.vz * rz) * side;
        if (vOut > 0) {
          this.vx -= rx * side * vOut * 1.25; this.vz -= rz * side * vOut * 1.25;
          // a square hit costs a lot, a glancing touch a little
          const k = Math.max(0.35, 1 - (0.35 * vOut) / Math.max(this.speed, 1));
          this.vx *= k; this.vz *= k;
          if (vOut > 3) this.wallHits = (this.wallHits || 0) + 1;
        }
        this.vx *= Math.exp(-0.9 * dt); this.vz *= Math.exp(-0.9 * dt);
      } else if (wh > 0 && this.outside && over > 0 && Math.abs(q0.lat) <= hw + 1.4 && this.y - T.LEG_REST < edgeY + wh && !this.onDeck) {
        // coming in from outside and down in the wall's own footprint: it slides off the wall into the road, it does not wedge there
        const push = Math.min(over, 8 * dt);
        this.x -= rx * side * push; this.z -= rz * side * push;
      } else if (Math.abs(q0.lat) > hw + tr.roam[i] && !this.onDeck) {
        // a soft limit far out in the grass
        const o = Math.abs(q0.lat) - hw - tr.roam[i];
        this.x -= rx * side * o; this.z -= rz * side * o;
        const vOut = (this.vx * rx + this.vz * rz) * side;
        if (vOut > 0) { this.vx -= rx * side * vOut * 1.2; this.vz -= rz * side * vOut * 1.2; }
      }
    }
    // the hull cannot go through the ground: it rides up and scrapes
    const g2 = W.ground(this.x, this.z, this.hint, undefined, Math.max(this.y, this.py));
    this.scrape = Math.max(0, this.scrape - dt);
    if (this.y - g2.y < T.HULL) {
      if (this.y - g2.y < -0.6) {
        // far below the surface ahead: that is a wall (the far edge of the gap), not a bump. Stop dead and drop.
        this.x = this.px; this.z = this.pz; this.vx *= -0.15; this.vz *= -0.15;
      } else {
        // riding up over something: the first knock costs a good part of the speed, then it scrapes
        const knock = this.scrape <= 0 && T.HULL - (this.y - g2.y) > 0.12 && this.speed > 8;
        this.y = g2.y + T.HULL; if (this.vy < 0) this.vy = 0;
        const k = knock ? 0.62 : Math.exp(-1.6 * dt); this.vx *= k; this.vz *= k; this.scrape = 0.25;
        if (knock) this.knocks = (this.knocks || 0) + 1;
      }
    }
    // fell: in the water, through a gap into the gorge, crashed from a great height, or came down on ground that is
    // not road on the far side of a wall or a drop edge. (Coming down on another piece of road, or on a deck, is fine.)
    const q = g2.q, i = q.near, wy = W.waterY;
    const roadY = tr.py[i] - q.lat * tr.bank[i], hwN = tr.halfAt(q.i, q.f);
    const beyond = Math.abs(q.lat) > hwN + 1.4 && !g2.deck && (q.lat < 0 ? tr.wallL[i] > 0 || tr.dropL[i] : tr.wallR[i] > 0 || tr.dropR[i]);
    // (Really touching this ground: a foot still pushing off a terrace's edge, with the land metres below, is not a landing.)
    const touching = (this.phase === STANCE && this.y - g2.y <= T.LEG_REST + 0.3) || this.y - g2.y <= T.HULL + 0.05;
    this.fell = this.crashed || (wy !== null && g2.kind === 'water' && Math.abs(q.lat) > hwN && this.y - T.LEG_REST < wy - 0.4)
      || (tr.bridge[i] && this.y < tr.py[i] - 5 && !g2.deck)
      || (beyond && (touching || this.y - T.LEG_REST < roadY - 16));
    if (this.phase === FLIGHT) { this.fx = this.x; this.fy = this.y - T.LEG_REST; this.fz = this.z; }
    const k = 1 - Math.exp(-dt / 0.12);
    this.ax += ((this.vx - v0x) / dt - this.ax) * k; this.ay += ((this.vy - v0y) / dt - this.ay) * k; this.az += ((this.vz - v0z) / dt - this.az) * k;
  }

  hopTarget() {
    const T = TUNE, sp = this.speed;
    if (this.frozen) return 0;
    if (this.highContact) return this.springH || T.HOP_JUMP;
    if (this.throttle < 0.05 && this.brake < 0.05 && sp < 1) return 0;       // stand still, crouched
    let h = lerp(T.HOP_IDLE, T.HOP_CRUISE, clamp(sp / 30, 0, 1));
    if (this.surfaceKind === 'water') return T.HOP_WATER;                     // the leg kicks off the bottom
    if (this.brake > 0.1 && sp > 3) h = lerp(h, T.HOP_BRAKE, this.brake);
    return h;
  }

  updateHeading(dt) {
    const T = TUNE, sp = this.speed;
    let maxRate = lerp(T.YAW_RATE_LOW, T.YAW_RATE_HIGH, clamp(sp / 40, 0, 1));
    if (this.frozen) maxRate = 0;
    let target = this.steer * maxRate;
    const along = this.fwdX() * this.vx + this.fwdZ() * this.vz;
    if (sp > 1 && along < 0) target = -target;                                // reversing: steering inverts like a car
    this.yawRate = toward(this.yawRate, target, T.YAW_ACCEL * dt);
    this.heading += this.yawRate * dt;
    // slip assist: if the nose is far off the direction of travel, ease it back
    if (sp > 6 && along > 0) {
      const velYaw = Math.atan2(this.vx, -this.vz), slip = wrap(velYaw - this.heading), lim = (T.SLIP_ASSIST_DEG * Math.PI) / 180;
      if (Math.abs(slip) > lim) this.heading += (slip - Math.sign(slip) * lim) * (1 - Math.exp(-dt / 0.15));
    }
    this.heading = wrap(this.heading);
  }

  touchdown(g) {
    const T = TUNE;
    this.phase = STANCE; this.stomping = false;
    this.highContact = this.jumpPending;       // a high hop uses a whole contact, so every one is the same height
    this.springH = 0;
    if (g.kind === 'spring') { this.highContact = true; this.springH = (g.patch && g.patch.h) || T.HOP_JUMP; this.springs = (this.springs || 0) + 1; }   // a springboard: a high hop for free
    this.landingImpact = -this.vy;
    // a hard landing: the leg cannot absorb all of it. Costs speed; from a great height it is a crash.
    if (this.landingImpact > T.CRASH_V) this.crashed = true;
    else if (this.landingImpact > T.HARD_V) {
      const k = lerp(0.88, 0.6, (this.landingImpact - T.HARD_V) / (T.CRASH_V - T.HARD_V));
      this.vx *= k; this.vz *= k; this.hardLandings = (this.hardLandings || 0) + 1;
    }
    this.footGroundY = g.y;
    const vh = Math.hypot(this.vx, this.vz);
    const reach = vh > 0.5 ? Math.min(vh * 0.06, T.FOOT_REACH * 0.9) / vh : 0;   // the foot lands slightly ahead
    this.fx = this.x + this.vx * reach; this.fz = this.z + this.vz * reach; this.fy = g.y;
    this.stanceTime = 0; this.phaseT = 0;
    this.surfaceKind = g.kind;
    this.surfaceMu = g.kind === 'grass' ? T.GRASS_MU : g.kind === 'ice' ? T.ICE_MU : 1;
    this.surfaceDrag = g.kind === 'grass' ? T.GRASS_DRAG : g.kind === 'water' ? T.WATER_DRAG : g.kind === 'mud' ? T.MUD_DRAG : 0;
    this.touchdowns++;
  }

  liftoff() {
    const T = TUNE;
    if (this.highContact) { if (!this.springH) this.jumpPending = false; this.highContact = false; }      // one press, one high hop (a springboard does not use the press up)
    if (this.springH) this.vy = Math.sqrt(2 * T.G * this.springH);      // a springboard throws every machine the same height, however it landed
    this.phase = FLIGHT; this.phaseT = 0; this.apex = this.y; this.airtime = 0; this.hopCount++;
    this.slipping = false; this.legForce = 0;
  }

  stance(dt, g, nx, ny, nz) {
    const T = TUNE;
    this.stanceTime += dt;
    this.nx = nx; this.ny = ny; this.nz = nz;
    const dist = this.y - g.y;
    this.compression = T.LEG_REST - dist;
    const vn = this.vx * nx + this.vy * ny + this.vz * nz;              // + = moving away from the ground
    // ---- up and down: the leg
    let f = 0;
    const standing = this.hTarget <= 0.01;
    if (standing) {
      f = T.MASS * T.G * ny + 60000 * (this.compression - T.STAND_COMP) - 9000 * vn;     // hold a crouch
    } else if (vn < 0) {
      // squash: spring and damper absorb the landing; stiffer at speed so a contact stays short
      // (when a high hop is armed the leg stays soft, so it squashes deep and has the stroke to launch from)
      if (this.jumpPending) this.highContact = true;       // pressed while still squashing: this contact can still do it
      const sp = this.speed, stiff = this.highContact ? 1 : 1 + (sp / 20) * (sp / 20);
      f = T.K_LEG * stiff * this.compression - T.C_LEG * Math.sqrt(stiff) * vn;
    } else {
      // push: drive to the exact launch speed for the hop height asked for, over the stroke that is left
      const vLaunch = Math.sqrt(2 * T.G * this.hTarget), stroke = Math.max(this.compression, 0.03);
      f = T.MASS * T.G * ny + (0.5 * T.MASS * (vLaunch * vLaunch - vn * vn)) / stroke;
    }
    if (this.compression > T.LEG_MAX_COMP) f += 150000 * (this.compression - T.LEG_MAX_COMP);
    f = clamp(f, 0, T.F_LEG_MAX * (this.compression > T.LEG_MAX_COMP ? 1.5 : 1) * (this.highContact ? (this.springH ? 3.2 : T.JUMP_FORCE) : 1));
    this.legForce = f;
    if (!standing && vn >= 0 && this.compression <= 0) { this.liftoff(); return null; }
    if (!standing && this.stanceTime > 0.8) { this.liftoff(); return null; }           // stuck-in-stance guard

    // ---- along the ground: the foot grips
    const vtx = this.vx - nx * vn, vty = this.vy - ny * vn, vtz = this.vz - nz * vn;
    let fx = this.fwdX(), fy = 0, fz = this.fwdZ();
    const fd = fx * nx + fz * nz; fx -= nx * fd; fy -= ny * fd; fz -= nz * fd;
    const fl = Math.hypot(fx, fy, fz); fx /= fl; fy /= fl; fz /= fl;
    // right = forward x normal
    let rx = fy * nz - fz * ny, ry = fz * nx - fx * nz, rz = fx * ny - fy * nx;
    const rl = Math.hypot(rx, ry, rz); rx /= rl; ry /= rl; rz /= rl;
    const vLong = vtx * fx + vty * fy + vtz * fz, vLat = vtx * rx + vty * ry + vtz * rz;
    let fLong = 0;
    if (!this.frozen) {
      if (this.throttle > 0) {
        const top = T.V_TOP * this.topScale;
        const fade = clamp((top - vLong) / 6, 0, 1);
        const push = Math.min(T.DRIVE_FORCE, T.DRIVE_POWER / Math.max(Math.abs(vLong), 1));
        fLong += this.throttle * fade * push;
      }
      if (this.brake > 0) {
        if (vLong > 0.8) fLong -= this.brake * T.BRAKE_FORCE;
        else if (vLong > -T.REVERSE_MAX) fLong -= this.brake * T.REVERSE_FORCE;
      }
      if (this.throttle <= 0 && this.brake <= 0) fLong -= clamp(vLong * 800, -T.COAST_DRAG, T.COAST_DRAG);
    } else {
      fLong -= (vLong * T.MASS) / 0.1;
    }
    const fLat = (-vLat * T.MASS) / T.LAT_TAU;
    // soft ground drags every contact. The foot is down about 22% of the time, so scale up to a
    // per-second loss of surfaceDrag * v.
    if (this.surfaceDrag > 0) fLong -= (vLong * T.MASS * this.surfaceDrag) / 0.22;
    let tx = fx * fLong + rx * fLat, ty = fy * fLong + ry * fLat, tz = fz * fLong + rz * fLat;
    const lim = T.MU * this.surfaceMu * f, tl = Math.hypot(tx, ty, tz);
    this.slipping = tl > lim;
    if (this.slipping) { const k = lim / tl; tx *= k; ty *= k; tz *= k; }
    this.updateFoot(g, nx, ny, nz);
    return [nx * f + tx, ny * f + ty, nz * f + tz];
  }

  // where the pad is drawn: planted where it landed; once the hull has swept past the leg's reach it skids along behind
  updateFoot(g, nx, ny, nz) {
    const T = TUNE;
    const dx = this.x - this.fx, dz = this.z - this.fz, d = Math.hypot(dx, dz);
    if (d > T.FOOT_REACH) { this.fx += (dx / d) * (d - T.FOOT_REACH); this.fz += (dz / d) * (d - T.FOOT_REACH); }
    this.fy = g.y - (nx * (this.fx - this.x) + nz * (this.fz - this.z)) / Math.max(ny, 0.2);
  }
}

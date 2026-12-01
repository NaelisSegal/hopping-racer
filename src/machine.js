// How a racing machine looks. The layout comes from the realistic study (a separate model of how a real hopping machine could work):
// the leg swings a long way fore and aft, so the body is two side pods with the leg in the open gap
// between them, joined by a bridge above the leg's reach. Body frame: x forward, y up, z right; the hip is the origin.
import * as THREE from 'three';
import { TUNE, STANCE } from './hopper.js';
import { clamp, lerp } from './noise.js';

const std = (color, rough, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
const SHARED = { carbon: std(0x2b2e33, 0.6, 0.2), steel: std(0xa9b1b9, 0.4, 0.5), chrome: std(0xd5dadf, 0.25, 0.7), rubber: std(0x151618, 0.95), glass: std(0x10161d, 0.2, 0.5), frame: std(0x565c63, 0.5, 0.4) };
let podGeo = null;

export class Machine {
  constructor(scene, paint, stripe) {
    const M = { ...SHARED, paint: std(paint, 0.5, 0.1), paint2: std(stripe, 0.5, 0.1) };
    const mesh = (geo, mat, parent) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; parent.add(m); return m; };
    const body = this.body = new THREE.Group(); scene.add(body);
    if (!podGeo) {
      const prof = new THREE.Shape();
      [[-1.5, 0.04], [-1.44, 0.2], [-1.0, 0.26], [0.85, 0.26], [1.32, 0.13], [1.5, -0.03], [1.32, -0.2], [-1.2, -0.25], [-1.5, -0.12]].forEach((p, i) => (i ? prof.lineTo(p[0], p[1]) : prof.moveTo(p[0], p[1])));
      prof.closePath();
      podGeo = new THREE.ExtrudeGeometry(prof, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, steps: 1 });
    }
    for (const side of [-1, 1]) {
      mesh(podGeo, M.paint, body).position.set(0, 0, side * 0.52 - 0.15);
      mesh(new THREE.BoxGeometry(2.3, 0.06, 0.372), M.paint2, body).position.set(-0.1, 0.1, side * 0.52);
      mesh(new THREE.BoxGeometry(2.3, 0.05, 0.1), M.carbon, body).position.set(-0.05, -0.285, side * 0.52);
      const motor = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 20), M.frame, body); motor.rotation.x = Math.PI / 2; motor.position.set(0, 0, side * 0.31);
      mesh(new THREE.BoxGeometry(0.1, 0.3, 0.1), M.frame, body).position.set(0.72, 0.36, side * 0.5);
      mesh(new THREE.BoxGeometry(0.1, 0.3, 0.1), M.frame, body).position.set(-0.95, 0.36, side * 0.5);
      // tail fin each side, in the stripe colour, so machines read from behind
      mesh(new THREE.BoxGeometry(0.5, 0.42, 0.05), M.paint2, body).position.set(-1.15, 0.45, side * 0.52);
    }
    mesh(new THREE.BoxGeometry(1.95, 0.12, 1.3), M.paint, body).position.set(-0.1, 0.5, 0);
    mesh(new THREE.BoxGeometry(1.5, 0.1, 0.5), M.paint2, body).position.set(-0.15, 0.6, 0);
    mesh(new THREE.BoxGeometry(0.34, 0.2, 0.74), M.glass, body).position.set(0.72, 0.64, 0);
    mesh(new THREE.BoxGeometry(0.4, 0.04, 0.8), M.paint, body).position.set(0.7, 0.76, 0);
    mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.9, 8), M.carbon, body).position.set(-0.85, 1.08, 0.3);
    const shaft = mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.74, 16), M.steel, body); shaft.rotation.x = Math.PI / 2;
    // leg: built pointing down its own -y axis from the hip
    const leg = this.leg = new THREE.Group(); scene.add(leg);
    mesh(new THREE.BoxGeometry(0.26, 0.3, 0.3), M.frame, leg).position.y = -0.02;
    this.tube = mesh(new THREE.CylinderGeometry(0.085, 0.085, 1, 16), M.carbon, leg);
    this.collar = mesh(new THREE.CylinderGeometry(0.108, 0.108, 0.09, 16), M.steel, leg);
    this.rod = mesh(new THREE.CylinderGeometry(0.046, 0.046, 1, 12), M.chrome, leg);
    const foot = this.foot = new THREE.Group(); scene.add(foot);
    mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.07, 24), M.rubber, foot).position.y = 0.035;
    mesh(new THREE.CylinderGeometry(0.24, 0.29, 0.05, 24), M.frame, foot).position.y = 0.09;
    this.ankle = mesh(new THREE.SphereGeometry(0.085, 14, 10), M.steel, foot); this.ankle.position.y = 0.14;
    this.pitch = 0; this.roll = 0; this.reach = 0; this.len = TUNE.LEG_REST;
    this._p = new THREE.Vector3(); this._f = new THREE.Vector3(); this._e = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion();
    this._x = new THREE.Vector3(); this._y = new THREE.Vector3(); this._z = new THREE.Vector3(); this._m = new THREE.Matrix4(); this._n = new THREE.Vector3();
  }
  // h: the Hopper; a: how far between the last tick and this one (0..1); dt: frame time
  update(h, a, dt) {
    const p = this._p.set(lerp(h.px, h.x, a), lerp(h.py, h.y, a), lerp(h.pz, h.z, a));
    let dh = h.heading - h.pHeading; if (dh > Math.PI) dh -= 2 * Math.PI; if (dh < -Math.PI) dh += 2 * Math.PI;
    const heading = h.pHeading + dh * a, fx = Math.sin(heading), fz = -Math.cos(heading);
    // lean: nose follows the arc of the hop, and the body banks into turns
    const aLong = h.ax * fx + h.az * fz, aLat = h.ax * -fz + h.az * fx, k = 1 - Math.exp(-dt / 0.1);
    this.pitch += (clamp(h.vy * 0.014, -0.16, 0.16) + clamp(aLong * 0.004, -0.08, 0.08) - this.pitch) * k;
    this.roll += (clamp(aLat * 0.012 + h.yawRate * 0.11, -0.3, 0.3) - this.roll) * k;
    this.body.position.copy(p);
    this.body.rotation.set(this.roll, Math.PI / 2 - heading, this.pitch, 'YZX');
    // foot: planted where the model says while down; in the air it reaches ahead for the landing and tucks a little
    const f = this._f;
    const down = h.phase === STANCE;
    if (down) { f.set(lerp(h.pfx, h.fx, a), lerp(h.pfy, h.fy, a), lerp(h.pfz, h.fz, a)); this.reach = 0.15; this.len = p.distanceTo(f); }
    else {
      // in the air the leg stays at its full length and swings smoothly forward to meet the ground;
      // it does not pump in and out, and the pad never dips below the ground
      const sp = clamp(h.speed / 30, 0, 1), want = clamp(0.1 - h.vy * 0.045, -0.22, 0.4) * sp;
      this.reach += (want - this.reach) * (1 - Math.exp(-dt / 0.12));
      this.len += (TUNE.LEG_REST - this.len) * (1 - Math.exp(-dt / 0.06));
      const c = Math.cos(this.reach), s = Math.sin(this.reach);
      f.set(p.x + fx * s * this.len, p.y - c * this.len, p.z + fz * s * this.len);
      const floor = h.world.ground(f.x, f.z, h.hint).y + 0.02;
      if (f.y < floor) f.y = floor;
    }
    const e = this._e.copy(f).sub(p); const r = Math.max(0.5, e.length()); e.divideScalar(r);
    const ya = this._y.copy(e).negate(), fw = this._x.set(fx, 0, fz), za = this._z.crossVectors(fw, ya).normalize(), xa = fw.crossVectors(ya, za).normalize();
    this._m.makeBasis(xa, ya, za); this.leg.quaternion.setFromRotationMatrix(this._m); this.leg.position.copy(p);
    const tl = Math.min(1.25, r - 0.25);
    this.tube.scale.set(1, tl, 1); this.tube.position.y = -tl / 2; this.collar.position.y = -tl + 0.02;
    const r0 = tl - 0.3, r1 = r - 0.12;
    this.rod.scale.set(1, Math.max(0.05, r1 - r0), 1); this.rod.position.y = -(r0 + r1) / 2;
    this.foot.position.copy(f);
    if (down) this.foot.quaternion.setFromUnitVectors(this._n.set(0, 1, 0), this._x.set(h.nx, h.ny, h.nz));
    else this.foot.quaternion.setFromUnitVectors(this._n.set(0, 1, 0), ya);
    return p;
  }
}

export const LIVERIES = [
  [0xf2f4f6, 0xe9483b], [0x2f6fd0, 0xf6c343], [0xf6c343, 0x26221d], [0x38b36b, 0xf2f4f6],
  [0xe9483b, 0xf2f4f6], [0x8b5fd3, 0xf6c343], [0xf08a3c, 0x2f6fd0], [0x2bb7c9, 0xe9483b],
];

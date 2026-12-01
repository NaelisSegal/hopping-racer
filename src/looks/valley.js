// How the valley looks: ground colours, the lake and river, trees, rocks, the village and its bunting.
import * as THREE from 'three';
import { fbm, clamp, lerp, smoothstep, distToPolyline } from '../noise.js';
import { RIVER, OUTFLOW, riverPoint, riverBedAt } from '../tracks/valley.js';
import { canvasTexture } from '../scene.js';

const HALF = 8, WATER_Y = 0;
const C = (hex) => new THREE.Color(hex);
const PAL = {
  grassA: C(0x7ccf4f), grassB: C(0x5fb844), meadow: C(0xa9d94f), forest: C(0x4c9a45), dirt: C(0xc8a873),
  alpine: C(0x5fa862), rockWarm: C(0xc2a98a), rock: C(0xb3aca2), rockDark: C(0x857f79), snow: C(0xf6fbff), sand: C(0xead9a0), lakebed: C(0x4f8f8a), deep: C(0x2f6672),
};
export const forestNoise = (x, z) => fbm(x * 0.006 + 11, z * 0.006 + 5);
const t = new THREE.Color();

export default {
  road: 'asphalt', kerbs: true, verge: true,
  sky: { top: 0x2f86de, mid: 0x86c6f4, low: 0xdcf0fb, fog: 0xd2e9f7, fogNear: 380, fogFar: 2100, hemiSky: 0xcfe6ff, hemiGround: 0x88a860 },
  // colour of the ground at one grid point (c is set in place)
  terrainColour(c, x, z, h, sl, d) {
    const n1 = fbm(x * 0.02, z * 0.02), n2 = fbm(x * 0.004 + 9, z * 0.004);
    c.copy(PAL.grassA).lerp(PAL.grassB, n1);
    c.lerp(PAL.meadow, smoothstep(0.5, 0.7, n2));
    c.lerp(PAL.forest, smoothstep(0.45, 0.6, forestNoise(x, z)) * 0.55);
    if (d < HALF + 6) c.lerp(PAL.dirt, smoothstep(HALF + 6, HALF + 1.5, d) * 0.85);
    c.lerp(PAL.alpine, smoothstep(45, 110, h));
    const rocky = Math.max(smoothstep(0.85, 1.35, sl), smoothstep(110, 175, h + (n2 - 0.5) * 40) * 0.75);
    // rock in layers, like stacked strata
    const band = 0.5 + 0.5 * Math.sin(h * 0.42 + n2 * 9);
    t.copy(PAL.rock).lerp(PAL.rockDark, band * 0.8).lerp(PAL.rockWarm, smoothstep(0.55, 0.9, n1) * 0.6);
    c.lerp(t, rocky);
    c.lerp(PAL.snow, smoothstep(150, 195, h + (n2 - 0.5) * 70) * (1 - smoothstep(1.9, 2.8, sl) * 0.6));
    if (h < 1.3) c.lerp(PAL.sand, smoothstep(1.3, 0.35, h));
    if (h < 0) { c.lerp(PAL.lakebed, smoothstep(0, -2.5, h)); c.lerp(PAL.deep, smoothstep(-2.5, -7, h)); }
  },
  makeWater(world) {
    const group = new THREE.Group();
    const lake = new THREE.Mesh(new THREE.PlaneGeometry(world.SIZE, world.SIZE), new THREE.MeshStandardMaterial({ color: 0x39a9cf, roughness: 0.18, metalness: 0.05, transparent: true, opacity: 0.8 }));
    lake.rotation.x = -Math.PI / 2; lake.position.y = WATER_Y; group.add(lake);
    // the river: a ribbon that follows its bed down from the cliff, with streaks that drift downstream
    const streak = canvasTexture(64, 256, (g, w, h) => {
      g.fillStyle = '#5fc0e6'; g.fillRect(0, 0, w, h);
      let s = 3; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      for (let i = 0; i < 46; i++) { g.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.4})`; const x = r() * w, y = r() * h, len = 20 + r() * 60; g.fillRect(x, y, 2 + r() * 2, len); if (y + len > h) g.fillRect(x, y - h, 3, len); }
    });
    streak.wrapS = THREE.RepeatWrapping;
    const P = [], U = [], I = [];
    const STEPS = 220, tMax = RIVER.length - 1;
    let dist = 0, prev = null;
    for (let k = 0; k <= STEPS; k++) {
      const t = (k / STEPS) * tMax, [x, z] = riverPoint(t), [x2, z2] = riverPoint(Math.min(tMax, t + 0.02)), [x0, z0] = riverPoint(Math.max(0, t - 0.02));
      const dx = x2 - x0, dz = z2 - z0, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
      const y = Math.max(riverBedAt(t) + 1.0, WATER_Y + 0.03), half = 6.5;
      if (prev) dist += Math.hypot(x - prev[0], y - prev[1], z - prev[2]);
      prev = [x, y, z];
      P.push(x - nx * half, y, z - nz * half, x + nx * half, y, z + nz * half);
      U.push(0, -dist / 14, 2, -dist / 14);
      if (k < STEPS) { const a = k * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    geo.setIndex(I); geo.computeVertexNormals();
    const river = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: streak, roughness: 0.3, transparent: true, opacity: 0.92, side: THREE.DoubleSide }));
    group.add(river);
    group.userData.tick = (time) => { streak.offset.y = (time * 0.35) % 1; };
    return group;
  },


  // everything placed along the track. ctx: put, ground, slopeAt, R, pick, world, T
  scenery(ctx) {
    const { put, ground, slopeAt, R, pick, world, T, group } = ctx, { N } = T;
    const wet = (x, z) => distToPolyline(x, z, RIVER)[0] < 15 || distToPolyline(x, z, OUTFLOW)[0] < 12;
  // ---- forest: pines, with snow on the high ones
    const PINES = ['medieval_35', 'medieval_36', 'nature_48', 'nature_51', 'nature_54'];
    const SNOWY = ['nature_50', 'nature_53', 'nature_56'];
    const FAR = [];                     // far trees are drawn as plain cone trees: at that distance they read the same
    for (let k = 0; k < 11000; k++) {
      const x = (R() - 0.5) * 1260, z = (R() - 0.5) * 1260, h = ground(x, z);
      if (h < 1.6 || h > 150) continue;
      const d = world.distToRoad(x, z);
      if (d < HALF + 7) continue;
      const r = Math.hypot(x, z);
      const dens = forestNoise(x, z) + smoothstep(280, 420, r) * 0.25;
      const village = z > 135 && Math.abs(x) < 190 && r < 290;
      if (village || dens < 0.47 + R() * 0.1) continue;
      if (slopeAt(x, z) > 1.0 || wet(x, z)) continue;
      const high = h > 95 + R() * 30, hgt = (9 + R() * 8) * (r > 330 ? 1.5 : 1);
      if (d > 150) FAR.push([x, h - 0.3, z, hgt, high ? 1 : 0, R()]);
      else put(d < 55 ? (high ? pick(SNOWY) : pick(PINES)) : (R() < 0.5 ? 'medieval_35' : 'medieval_36'), x, h - 0.3, z, R() * 6.28, hgt);
    }
    {
      const parts = [];
      for (const [y0, r0, hh] of [[0.2, 0.36, 0.42], [0.45, 0.28, 0.36], [0.68, 0.19, 0.32]]) { const c = new THREE.ConeGeometry(r0, hh, 6); c.translate(0, y0 + hh / 2, 0); parts.push(c); }
      const trunk = new THREE.CylinderGeometry(0.05, 0.06, 0.22, 5); trunk.translate(0, 0.11, 0);
      const P = [], Cc = [], I = []; let base = 0;
      const g1 = new THREE.Color(0x2f8a4a), g2 = new THREE.Color(0x3fa457), br = new THREE.Color(0x6b4526);
      [...parts, trunk].forEach((gm, gi) => {
        const pa = gm.attributes.position, col = gi === 3 ? br : gi === 0 ? g1 : g2;
        for (let v = 0; v < pa.count; v++) { P.push(pa.getX(v), pa.getY(v), pa.getZ(v)); Cc.push(col.r, col.g, col.b); }
        for (let v = 0; v < gm.index.count; v++) I.push(gm.index.getX(v) + base);
        base += pa.count;
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); geo.setIndex(I); geo.computeVertexNormals();
      const mats = [new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, color: 0xdfeef2 })];
      const cells = new Map();
      for (const f of FAR) { const key = f[4] + ':' + Math.floor(f[0] / 330) + ',' + Math.floor(f[2] / 330); if (!cells.has(key)) cells.set(key, []); cells.get(key).push(f); }
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      for (const [key, list] of cells) {
        const im = new THREE.InstancedMesh(geo, mats[+key[0]], list.length);
        list.forEach((f, k) => { q.setFromAxisAngle(up, f[5] * 6.28); m4.compose(new THREE.Vector3(f[0], f[1], f[2]), q, new THREE.Vector3(f[3] * 0.9, f[3], f[3] * 0.9)); im.setMatrixAt(k, m4); });
        im.computeBoundingSphere(); group.add(im);
      }
      group.userData.far = FAR.length;
    }
    // ---- meadow and village trees: round and bright, a few autumn ones
    const ROUND = ['nature_01', 'nature_02', 'nature_64', 'village_22', 'nature_01', 'nature_02'];
    const AUTUMN = ['nature_04', 'nature_65', 'nature_05'];
    for (let k = 0; k < 2600; k++) {
      const x = (R() - 0.5) * 620, z = (R() - 0.5) * 620, h = ground(x, z);
      if (h < 1.5 || Math.hypot(x, z) > 300) continue;
      const d = world.distToRoad(x, z);
      if (d < HALF + 8 || forestNoise(x, z) > 0.5 || R() > 0.16 || slopeAt(x, z) > 0.6 || wet(x, z)) continue;
      put(R() < 0.2 ? pick(AUTUMN) : pick(ROUND), x, h - 0.2, z, R() * 6.28, 6 + R() * 4.5);
    }
    // ---- rocks: small ones by the road, big ones on the slopes
    const ROCKS = ['nature_44', 'nature_45', 'nature_46', 'nature_47'];
    for (let k = 0; k < 5200; k++) {
      const x = (R() - 0.5) * 660, z = (R() - 0.5) * 660, h = ground(x, z), d = world.distToRoad(x, z);
      if (h < 0.3 || d < HALF + 4 || d > HALF + 16 || R() > 0.22) continue;
      put(pick(ROCKS), x, h - 0.25, z, R() * 6.28, 0.8 + R() * 1.8);
    }
    // rocks marking the ledges of the rock steps, and the waterfall pool
    for (const i of T.steps) for (const side of [-1, 1]) for (let k = 0; k < 3; k++) {
      const lat = side * (HALF + 1.5 + k * 2.2), p = T.pos(i * T.STEP + (R() - 0.5) * 3, lat);
      put(pick(ROCKS), p.x, ground(p.x, p.z) - 0.4, p.z, R() * 6.28, 2.2 + R() * 2);
    }
    for (let k = 0; k < 26; k++) {
      const a = R() * 6.28, rr = 9 + R() * 10, x = 62 + Math.cos(a) * rr, z = -232 + Math.sin(a) * rr;
      put(pick(ROCKS), x, ground(x, z) - 0.5, z, R() * 6.28, 2 + R() * 4);
    }
    // ---- small things near the road: flowers in the open, mushrooms under the trees, bushes, grass tufts
    const FLOWERS = ['nature_11', 'nature_13', 'nature_15', 'nature_23'];
    const SHROOMS = ['nature_33', 'nature_35', 'nature_38'];
    const TUFTS = ['village_09', 'village_10'];
    const BUSHES = ['nature_07', 'nature_08'];
    for (let i = 0; i < N; i += 1) {
      if (T.bridge[i]) continue;
      for (const side of [-1, 1]) {
        for (let k = 0; k < 1; k++) {
          const lat = side * (HALF + 3.6 + R() * R() * 24), p = T.pos(i * T.STEP + R() * 2, lat), h = ground(p.x, p.z);
          if (h < 0.4 || world.distToRoad(p.x, p.z) < HALF + 3) continue;
          const inForest = forestNoise(p.x, p.z) > 0.5, roll = R();
          if (roll < 0.5) put(pick(TUFTS), p.x, h - 0.05, p.z, R() * 6.28, 0.5 + R() * 0.5);
          else if (roll < 0.72) put(inForest ? pick(SHROOMS) : pick(FLOWERS), p.x, h - 0.05, p.z, R() * 6.28, inForest ? 0.7 + R() * 0.9 : 0.8 + R() * 0.6);
          else if (roll < 0.86) put(pick(BUSHES), p.x, h - 0.15, p.z, R() * 6.28, 1.1 + R() * 1.0);
        }
      }
    }
    // ---- fences on the outside of the corners and along the village street
    const FENCE_LEN = 4.4;
    let run = 0;
    for (let i = 0; i < N; i++) {
      const s = i * T.STEP;
      if (s < run) continue;
      const outer = T.curv[i] > 0.0085 ? -1 : T.curv[i] < -0.0085 ? 1 : 0;
      const inVillage = i < 62 || i > N - 22;
      if (T.bridge[i] || T.ford[i]) continue;
      for (const side of [-1, 1]) {
        if (side !== outer && !inVillage) continue;
        const p = T.pos(s + FENCE_LEN / 2, side * (HALF + 2.2));
        put('medieval_13', p.x, ground(p.x, p.z) - 0.05, p.z, Math.atan2(-p.dz, p.dx), 1.05);
      }
      run = s + FENCE_LEN;
    }
    // ---- the logs lying on the road (these are real obstacles: see world.js)
    for (const lg of T.logs) {
      for (let lat = lg.lat0 + 1.1; lat < lg.lat1 - 0.6; lat += 2.1) {
        const p = T.pos(lg.i * T.STEP, lat);
        put('medieval_17', p.x, p.y - lat * 0 - 0.05, p.z, Math.atan2(-p.dz, p.dx) + (R() - 0.5) * 0.3, T.LOG_H + 0.15);
      }
    }
    // ---- where the sheep cross: a hut, a hay rick and a gap in a short run of fence
    if (T.sheepAt) {
      const i = T.sheepAt, p = T.pos(i * T.STEP, -(HALF + 13));
      put('house', p.x, ground(p.x, p.z) - 0.2, p.z, Math.atan2(p.dx, p.dz), 6.5);
      const q = T.pos((i + 5) * T.STEP, -(HALF + 9)); put('medieval_25', q.x, ground(q.x, q.z) - 0.05, q.z, 0.5, 2.0);
      for (const k of [-9, -7, -5, 8, 10, 12]) for (const side of [-1, 1]) { const f = T.pos((i + k) * T.STEP, side * (HALF + 2.3)); put('medieval_13', f.x, ground(f.x, f.z) - 0.05, f.z, Math.atan2(-f.dz, f.dx), 1.05); }
    }
    // ---- the village along the start straight
    const houseSpots = [[-70, 1, 15], [-28, -1, 16], [18, 1, 17], [52, -1, 15], [92, 1, 18], [-104, -1, 17], [128, -1, 20], [-128, 1, 22], [36, 1, 34], [-52, -1, 36], [84, -1, 38]];
    for (const [s, side, off] of houseSpots) {
      const p = T.pos(((s % T.length) + T.length) % T.length, side * (HALF + off));
      const faceRoad = Math.atan2(p.dx, p.dz) + (side > 0 ? Math.PI : 0) + (R() - 0.5) * 0.3;
      put('house', p.x, ground(p.x, p.z) - 0.2, p.z, faceRoad, 9 + R() * 2.5);
    }
    const dress = [['well', 10, 1, 9, 3.6], ['village_06', -44, -1, 8, 2.2], ['village_00', 30, 1, 6.5, 1.9], ['village_00', -86, -1, 7, 1.9], ['medieval_17', 66, -1, 7, 1.7],
      ['medieval_06', -12, 1, 6.5, 1.3], ['medieval_06', -14, 1, 8.2, 1.3], ['medieval_25', 104, 1, 8, 2.0], ['medieval_25', 107, 1, 10, 2.3], ['medieval_30', -60, 1, 7, 1.3], ['medieval_04', 48, -1, 6.5, 1.5]];
    for (const [name, s, side, off, hgt] of dress) {
      const p = T.pos(((s % T.length) + T.length) % T.length, side * (HALF + off));
      put(name, p.x, ground(p.x, p.z) - 0.05, p.z, R() * 6.28, hgt);
    }
    for (let s = -120; s <= 130; s += 25) for (const side of [-1, 1]) {      // lamp posts (unlit) down the street
      const p = T.pos(((s % T.length) + T.length) % T.length, side * (HALF + 3.4));
      put('medieval_32', p.x, ground(p.x, p.z) - 0.05, p.z, Math.atan2(p.dx, p.dz) + (side > 0 ? Math.PI / 2 : -Math.PI / 2), 4.2);
    }

  },
  // three hot-air balloons drifting high over the valley, and a shepherd's hut by the sheep
  extras(world, scene) {
    const group = new THREE.Group(), balloons = [];
    const basket = new THREE.MeshStandardMaterial({ color: 0x8a5f36, roughness: 0.9 });
    [[0xe9483b, 0xf6f1e4, -260, 210, -120], [0x3aa0e8, 0xf6c343, 180, 260, 240], [0x59c36a, 0xffffff, 60, 320, -380]].forEach(([c1, c2, x, y, z], k) => {
      const b = new THREE.Group();
      const env = new THREE.SphereGeometry(13, 12, 10); env.scale(1, 1.18, 1);
      const col = new Float32Array(env.attributes.position.count * 3), A = new THREE.Color(c1), B = new THREE.Color(c2), pa = env.attributes.position;
      for (let v = 0; v < pa.count; v++) { const seg = Math.floor(((Math.atan2(pa.getZ(v), pa.getX(v)) + Math.PI) / (2 * Math.PI)) * 12 + 0.001) % 2, c = seg ? A : B; col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b; }
      env.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const top = new THREE.Mesh(env, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true, fog: false }));
      const neck = new THREE.Mesh(new THREE.ConeGeometry(7.5, 9, 12, 1, true), new THREE.MeshStandardMaterial({ color: c1, roughness: 0.8, side: THREE.DoubleSide, fog: false })); neck.rotation.x = Math.PI; neck.position.y = -16.5;
      const bk = new THREE.Mesh(new THREE.BoxGeometry(3, 2.4, 3), basket); bk.position.y = -24;
      b.add(top, neck, bk); b.position.set(x, y, z); b.userData = { x, y, z, k }; group.add(b); balloons.push(b);
    });
    scene.add(group);
    group.userData.tick = (time) => { for (const b of balloons) { const u = b.userData; b.position.set(u.x + Math.sin(time * 0.02 + u.k * 2) * 60, u.y + Math.sin(time * 0.11 + u.k) * 6, u.z + time * 0.6 * (u.k % 2 ? 1 : -1) % 200); } };
    return group;
  },
  // things built in code on top of the shared signs
  signs(world, group) {
    const T = world.track;
  // bunting: strings of little flags across the street
    {
      const colours = [0xe9483b, 0xf6c343, 0x3aa0e8, 0x59c36a, 0xf08ab4, 0xffffff];
      const flag = new THREE.BufferGeometry();
      flag.setAttribute('position', new THREE.Float32BufferAttribute([-0.45, 0, 0, 0.45, 0, 0, 0, -1.0, 0], 3)); flag.computeVertexNormals();
      const spots = [];
      for (const s of [-96, -62, -30, 32, 66, 100, 134]) {
        const p = T.pos(((s % T.length) + T.length) % T.length, 0);
        for (let k = 0; k <= 22; k++) {
          const u = k / 22, lat = lerp(-HALF - 3, HALF + 3, u), sag = 1.6 * (1 - Math.pow(2 * u - 1, 2));
          spots.push([p.x - p.dz * lat, p.y + 8.6 - sag, p.z + p.dx * lat, Math.atan2(p.dx, p.dz), k]);
        }
      }
      colours.forEach((col, ci) => {
        const mine = spots.filter((sp) => sp[4] % colours.length === ci);
        const im = new THREE.InstancedMesh(flag, new THREE.MeshStandardMaterial({ color: col, side: THREE.DoubleSide, roughness: 0.8 }), mine.length);
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
        mine.forEach((sp, k) => { q.setFromAxisAngle(up, sp[3]); m4.compose(new THREE.Vector3(sp[0], sp[1], sp[2]), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(k, m4); });
        group.add(im);
      });
    }
  },
};

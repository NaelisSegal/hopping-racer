// Props placed along a track (each track's look says where), and the shared signs. Models are from Sketchfab (see CREDITS.md),
// split into single props by tools/split_pack.py. Everything is drawn instanced: one draw per prop part.
import * as THREE from 'three';
import { GLTFLoader } from '../lib/loaders/GLTFLoader.js';
import { rng, lerp } from './noise.js';

const loader = new GLTFLoader();
const cache = new Map();
// load one prop: returns its parts (geometry already in prop space, with the origin at the bottom centre) and its height
function loadProp(name) {
  if (!cache.has(name)) {
    cache.set(name, new Promise((resolve, reject) => {
      loader.load(`assets/props/${name}.glb`, (gltf) => {
        const parts = [];
        gltf.scene.updateMatrixWorld(true);
        const box = new THREE.Box3();
        gltf.scene.traverse((o) => {
          if (!o.isMesh) return;
          const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
          geo.computeBoundingBox(); box.union(geo.boundingBox);
          const mat = o.material;
          mat.metalness = 0; mat.roughness = Math.max(mat.roughness ?? 1, 0.75);
          parts.push({ geo, mat });
        });
        // re-centre: bottom centre at the origin
        const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
        for (const p of parts) p.geo.translate(-cx, -box.min.y, -cz);
        resolve({ parts, height: box.max.y - box.min.y, width: Math.max(box.max.x - box.min.x, box.max.z - box.min.z), sx: box.max.x - box.min.x, sz: box.max.z - box.min.z });
      }, undefined, reject);
    }));
  }
  return cache.get(name);
}

export async function makeScenery(world, scene, look) {
  const T = world.track;
  const group = new THREE.Group(); scene.add(group);
  const R = rng(20261125);
  const placed = new Map();          // prop name -> list of {x,y,z,yaw,scale(by height), sx, sy, sz}
  const put = (name, x, y, z, yaw, height, opts = {}) => {
    if (!placed.has(name)) placed.set(name, []);
    placed.get(name).push({ x, y, z, yaw, height, ...opts });
  };
  const ground = (x, z) => world.terrainHeight(x, z);
  const slopeAt = (x, z) => Math.hypot(ground(x + 2, z) - ground(x - 2, z), ground(x, z + 2) - ground(x, z - 2)) / 4;
  const pick = (list) => list[Math.floor(R() * list.length)];
  look.scenery({ put, ground, slopeAt, R, pick, world, T, group });

  // ---- build the instanced meshes
  const names = [...placed.keys()];
  const props = await Promise.all(names.map(loadProp));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), sc = new THREE.Vector3(), ps = new THREE.Vector3();
  let draws = 0, count = 0, tris = 0;
  const CELL = 220;
  names.forEach((name, n) => {
    const prop = props[n], all = placed.get(name);
    const cells = new Map();
    for (const it of all) { const key = Math.floor(it.x / CELL) + ',' + Math.floor(it.z / CELL); if (!cells.has(key)) cells.set(key, []); cells.get(key).push(it); }
    for (const list of cells.values()) {
      for (const part of prop.parts) {
        const im = new THREE.InstancedMesh(part.geo, part.mat, list.length);
        list.forEach((it, k) => {
          const s = it.height / prop.height;
          q.setFromAxisAngle(up, it.yaw);
          if (it.lengthX) { const longX = prop.sx >= prop.sz; sc.set(longX ? it.lengthX / prop.sx : s, s, longX ? s : it.lengthX / prop.sz); }
          else sc.set(s, s, s);
          ps.set(it.x, it.y, it.z);
          m4.compose(ps, q, sc); im.setMatrixAt(k, m4);
        });
        im.castShadow = list[0].height > 0.95; im.receiveShadow = true;
        im.computeBoundingSphere();
        group.add(im); draws++;
      }
    }
    count += all.length; tris += all.length * prop.parts.reduce((a, p) => a + (p.geo.index ? p.geo.index.count : p.geo.attributes.position.count) / 3, 0);
  });
  group.userData.stats = { draws, count, tris: Math.round(tris), per: names.map((n) => n + ':' + placed.get(n).length).join(' ') };
  return group;
}

// Far trees: plain three-tier cone trees, one draw per patch of land. At a distance they read the same as the models
// and cost a twentieth as much. list: [x, y, z, height, kind (0 green, 1 snowy, 2 round), random 0..1]
export function farTrees(group, list) {
  const mk = (parts, cols) => {
    const P = [], Cc = [], I = []; let base = 0;
    parts.forEach((gm, gi) => {
      const pa = gm.attributes.position, col = cols[gi];
      for (let v = 0; v < pa.count; v++) { P.push(pa.getX(v), pa.getY(v), pa.getZ(v)); Cc.push(col.r, col.g, col.b); }
      for (let v = 0; v < gm.index.count; v++) I.push(gm.index.getX(v) + base);
      base += pa.count;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); geo.setIndex(I); geo.computeVertexNormals();
    return geo;
  };
  const g1 = new THREE.Color(0x2f8a4a), g2 = new THREE.Color(0x3fa457), br = new THREE.Color(0x6b4526), r1 = new THREE.Color(0x3f9b46), r2 = new THREE.Color(0x58b552);
  const cones = [[0.2, 0.36, 0.42], [0.45, 0.28, 0.36], [0.68, 0.19, 0.32]].map(([y0, r0, hh]) => { const c = new THREE.ConeGeometry(r0, hh, 6); c.translate(0, y0 + hh / 2, 0); return c; });
  const trunk = new THREE.CylinderGeometry(0.05, 0.06, 0.22, 5); trunk.translate(0, 0.11, 0);
  const ball = new THREE.IcosahedronGeometry(0.34, 0); ball.scale(1, 0.85, 1); ball.translate(0, 0.62, 0);
  const ball2 = new THREE.IcosahedronGeometry(0.24, 0); ball2.translate(0.16, 0.5, 0.08);
  const stem = new THREE.CylinderGeometry(0.05, 0.07, 0.4, 5); stem.translate(0, 0.2, 0);
  const idx = (g) => { if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); return g; };
  const pine = mk([...cones, trunk], [g1, g2, g2, br]), round = mk([idx(ball), idx(ball2), stem], [r1, r2, br]);
  const mats = [new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, color: 0xd4e2ea })];
  const cells = new Map();
  for (const f of list) { const key = f[4] + ':' + Math.floor(f[0] / 330) + ',' + Math.floor(f[2] / 330); if (!cells.has(key)) cells.set(key, []); cells.get(key).push(f); }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const [key, cell] of cells) {
    const kind = +key[0], im = new THREE.InstancedMesh(kind === 2 ? round : pine, mats[kind === 1 ? 1 : 0], cell.length);
    cell.forEach((f, k) => { q.setFromAxisAngle(up, f[5] * 6.28); m4.compose(new THREE.Vector3(f[0], f[1], f[2]), q, new THREE.Vector3(f[3] * 0.9, f[3], f[3] * 0.9)); im.setMatrixAt(k, m4); });
    im.computeBoundingSphere(); group.add(im);
  }
  return list.length;
}

// Start gate, bunting across the village street, and arrow boards on the sharp corners. Plain built shapes.
export function makeSigns(world, look) {
  const T = world.track, group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.9 });
  const box = (sx, sy, sz, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); m.castShadow = true; return m; };
  const tex = (w, h, draw) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  // start gate
  {
    const p = T.pos(0, 0), yaw = Math.atan2(p.dx, p.dz), g = new THREE.Group();
    g.position.set(p.x, p.y, p.z); g.rotation.y = yaw;
    const H0 = T.hw[0];
    for (const side of [-1, 1]) { const post = box(0.7, 8.4, 0.7, wood); post.position.set(side * (H0 + (T.wallL[0] > 0 ? -0.6 : 1.2)), 4.2, 0); g.add(post); }
    const beam = box(2 * H0 + 4, 0.6, 0.8, wood); beam.position.y = 8.3; g.add(beam);
    const chk = tex(512, 64, (c, w, h) => { for (let x = 0; x < 32; x++) for (let y = 0; y < 4; y++) { c.fillStyle = (x + y) % 2 ? '#1c1c1e' : '#f7f4ea'; c.fillRect(x * 16, y * 16, 16, 16); } });
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(2 * H0 + 2, 2.1), new THREE.MeshStandardMaterial({ map: chk, side: THREE.DoubleSide, roughness: 0.8 }));
    banner.position.y = 6.9; g.add(banner);
    // the line on the road
    const line = new THREE.Mesh(new THREE.PlaneGeometry(2 * H0, 2), new THREE.MeshStandardMaterial({ map: chk, roughness: 0.9 }));
    line.rotation.x = -Math.PI / 2; line.position.y = 0.05; g.add(line);
    group.add(g);
  }
  if (look.signs) look.signs(world, group);
  // arrow boards on the outside of the sharp corners
  {
    const arrow = (flip) => tex(128, 64, (c, w, h) => {
      c.fillStyle = '#f6c343'; c.fillRect(0, 0, w, h); c.fillStyle = '#26221d';
      for (let k = 0; k < 2; k++) { const x0 = 18 + k * 52; c.beginPath(); if (!flip) { c.moveTo(x0, 8); c.lineTo(x0 + 30, 32); c.lineTo(x0, 56); c.lineTo(x0 + 16, 56); c.lineTo(x0 + 46, 32); c.lineTo(x0 + 16, 8); } else { c.moveTo(w - x0, 8); c.lineTo(w - x0 - 30, 32); c.lineTo(w - x0, 56); c.lineTo(w - x0 - 16, 56); c.lineTo(w - x0 - 46, 32); c.lineTo(w - x0 - 16, 8); } c.fill(); }
    });
    const mats = { 1: new THREE.MeshStandardMaterial({ map: arrow(false), roughness: 0.8 }), [-1]: new THREE.MeshStandardMaterial({ map: arrow(true), roughness: 0.8 }) };
    let last = -100;
    for (let i = 0; i < T.N; i++) {
      if (Math.abs(T.curv[i]) < 0.017 || T.bridge[i] || i - last < 7) continue;
      const turn0 = Math.sign(T.curv[i]), wallOut = turn0 > 0 ? T.wallL[i] : T.wallR[i];
      last = i;
      const turn = Math.sign(T.curv[i]);              // + = road turns right, so the board stands on the left
      const out = wallOut > 0 ? T.hw[i] - 0.3 : T.hw[i] + 4.2, p = T.pos(i * T.STEP, -turn * out), gy = wallOut > 0 ? T.py[i] + turn * out * T.bank[i] + wallOut - 1.6 : world.terrainHeight(p.x, p.z);
      const g = new THREE.Group(); g.position.set(p.x, gy, p.z);
      g.rotation.y = Math.atan2(p.dx, p.dz) + Math.PI + turn * 0.5;
      const board = box(3.2, 1.6, 0.12, mats[turn]); board.position.y = 2.1; g.add(board);
      for (const sx of [-1.2, 1.2]) { const leg = box(0.18, 2.2, 0.18, wood); leg.position.set(sx, 1.0, -0.1); g.add(leg); }
      group.add(g);
    }
  }
  return group;
}

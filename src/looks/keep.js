// How Crag Keep looks (redrawn 26 Nov 2026): a storybook castle of warm pale stone and red tile on a grey crag,
// above a patchwork of fields, a mere with a drowned causeway, a siege camp and a mill. Castle parts are built here
// from plain shapes; trees, rocks, houses and clutter are the shared Sketchfab props. Nothing glows.
import * as THREE from 'three';
import { fbm, clamp, lerp, smoothstep } from '../noise.js';
import { canvasTexture, blockTexture } from '../scene.js';
import { farTrees } from '../scenery.js';

const C = (hex) => new THREE.Color(hex);
const PAL = {
  grassA: C(0x86d257), grassB: C(0x69bd49), meadow: C(0xb6de5c), dirt: C(0xc9ab78), yard: C(0xcbbf9c),
  rock: C(0xaba59c), rockDark: C(0x7f7a74), rockWarm: C(0xc4ad90), sand: C(0xe6d6a0), bed: C(0x4f8f8a), reed: C(0x8fbf5a),
  forest: C(0x4f9d47), far: C(0x6f9f6a), snow: C(0xf4f9fd),
  wheat: C(0xe6d06c), barley: C(0xcfdc6a), clover: C(0x74c85a), plough: C(0xb58f62), hedge: C(0x3f8a3d),
};
const STONES = ['#e6dabd', '#dccfae', '#eee3c8', '#d2c5a4', '#e2d5b6'], MORTAR = '#a39880';
const tmp = new THREE.Color();
const tagOf = (T, i) => T.def.tags[T.tag[i]];

// the lowland is divided into strip fields, turned a little off the compass. Returns [which crop, how near a hedge]
function fieldAt(x, z) {
  const a = 0.42, u = x * Math.cos(a) + z * Math.sin(a), v = -x * Math.sin(a) + z * Math.cos(a);
  const cu = Math.floor(u / 74), row = Math.floor(v / 38 + (cu % 2) * 0.5);
  let h = Math.imul(cu * 73 + row * 151, 374761393); h = Math.imul(h ^ (h >>> 13), 1274126177); h = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  const fu = u / 74 - cu, fv = v / 38 + (cu % 2) * 0.5 - row;
  const edge = Math.min(fu, 1 - fu) * 74, edge2 = Math.min(fv, 1 - fv) * 38;
  return [h, Math.min(edge, edge2), v];
}
const farmland = (h, sl, d, x, z) => h > 1.4 && h < 9 && sl < 0.16 && d > 26;

// a small kit for building in code: many copies of a few shapes, one draw per shape and material
function Kit() {
  const lists = new Map();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  return {
    add(geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, yaw = 0, pitch = 0, roll = 0) {
      const key = geo.uuid + mat.uuid;
      if (!lists.has(key)) lists.set(key, { geo, mat, items: [] });
      lists.get(key).items.push([x, y, z, sx, sy, sz, yaw, pitch, roll]);
    },
    build(group) {
      for (const { geo, mat, items } of lists.values()) {
        const im = new THREE.InstancedMesh(geo, mat, items.length);
        items.forEach((it, k) => {
          e.set(it[7], it[6], it[8], 'YXZ'); q.setFromEuler(e);
          m4.compose(new THREE.Vector3(it[0], it[1], it[2]), q, new THREE.Vector3(it[3], it[4], it[5]));
          im.setMatrixAt(k, m4);
        });
        im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere();
        group.add(im);
      }
    },
  };
}

export default {
  road: 'cobble', kerbs: false, verge: true,
  surfaceAt: (T, i) => { const t = tagOf(T, i); return t === 'court' ? 'flags' : t === 'moat' ? 'slab' : t === 'field' || t === 'barricade' ? 'dirt' : 'cobble'; },
  walls: { mortar: MORTAR, stones: STONES, rock: '#c4baa8', rockBands: ['#b3a998', '#d0c6b4', '#bdb3a1', '#d8cfbd'], footTint: [0.66, 0.72, 0.6], capTint: [1.1, 1.08, 1.0] },
  sky: { top: 0x3a8fe2, mid: 0x92cdf4, low: 0xe6f3f9, fog: 0xdcedf6, fogNear: 300, fogFar: 1700, hemiSky: 0xd6eaff, hemiGround: 0x8fae68, sunDir: [-0.5, 0.72, 0.48], sun: 0xfff0d2, sunI: 2.9 },

  terrainColour(c, x, z, h, sl, d, world, k) {
    // which side of the nearest road is this? The castle's yard is the land inside the loop of the ramparts (on the right).
    let inside = false, tagHere = '';
    if (world && world.near[k] >= 0) {
      const T = world.track, i = world.near[k];
      inside = (x - T.px[i]) * -T.tz[i] + (z - T.pz[i]) * T.tx[i] > 0; tagHere = tagOf(T, i);
    }
    const n1 = fbm(x * 0.03, z * 0.03), n2 = fbm(x * 0.006 + 9, z * 0.006);
    c.copy(PAL.grassA).lerp(PAL.grassB, n1).lerp(PAL.meadow, smoothstep(0.52, 0.72, n2));
    // strip fields on the flat lowland: wheat, barley, clover, plough, with dark hedges between
    if (farmland(h, sl, d, x, z)) {
      const [crop, edge, v] = fieldAt(x, z), fade = smoothstep(26, 40, d) * (1 - smoothstep(6.5, 9, h));
      const col = crop < 0.28 ? PAL.wheat : crop < 0.5 ? PAL.barley : crop < 0.72 ? PAL.clover : crop < 0.86 ? PAL.plough : PAL.grassA;
      tmp.copy(col); if (crop < 0.86) tmp.multiplyScalar(0.94 + 0.1 * (Math.floor(v / 3.2) % 2));          // furrows
      c.lerp(tmp, fade * 0.85);
      if (edge < 2.6) c.lerp(PAL.hedge, fade * 0.8);
    }
    // wooded hills, paler with distance, rock and a little snow on the far tops
    c.lerp(PAL.forest, smoothstep(0.42, 0.56, fbm(x * 0.008 + 3, z * 0.008 + 1)) * smoothstep(9, 16, h) * 0.7);
    c.lerp(PAL.barley, smoothstep(0.6, 0.75, fbm(x * 0.011 + 40, z * 0.011 + 9)) * smoothstep(12, 30, h) * (1 - smoothstep(70, 110, h)) * 0.45);      // sunlit hill pasture
    c.lerp(PAL.far, smoothstep(50, 130, h) * 0.5);
    // the castle's yard on top of the rock: trodden earth and short grass
    if (h > 26.5 && h < 29 && sl < 0.25 && inside) {
      c.lerp(PAL.yard, 0.5 + 0.35 * n1);
      c.lerp(PAL.grassA, smoothstep(0.5, 0.66, fbm(x * 0.04 + 7, z * 0.04)) * 0.75);        // worn grass in patches across the yard
      if (tagHere === 'bastion' && d < 17) c.copy(PAL.clover).lerp(PAL.grassA, n1 * 0.5);     // the bastion garden's lawn
    }
    if (d < 9) c.lerp(PAL.dirt, smoothstep(9, 6, d) * 0.7);
    // rock wherever it is steep, in layers; grass keeps its hold on the ledges
    const band = 0.5 + 0.5 * Math.sin(h * 0.55 + n2 * 7), fine = 0.5 + 0.5 * Math.sin(h * 2.3 + x * 0.05 + n1 * 5);
    tmp.copy(PAL.rock).lerp(PAL.rockDark, band * 0.55 + fine * 0.3).lerp(PAL.rockWarm, smoothstep(0.5, 0.8, n1) * 0.6);
    tmp.lerp(PAL.grassB, smoothstep(0.62, 0.74, fbm(x * 0.09 + 20, z * 0.09)) * (1 - smoothstep(1.2, 1.8, sl)) * 0.7);      // grass on the ledges
    c.lerp(tmp, h > 32 ? Math.max(smoothstep(1.0, 1.7, sl) * 0.8, smoothstep(120, 165, h) * 0.7) : smoothstep(0.6, 1.05, sl));
    c.lerp(PAL.snow, smoothstep(150, 185, h + (n2 - 0.5) * 50));
    if (h < 1.3) c.lerp(PAL.reed, smoothstep(1.3, 0.9, h) * 0.6);
    if (h < 0.9) c.lerp(PAL.sand, smoothstep(0.9, 0.45, h));
    if (h < 0.3) c.lerp(PAL.bed, smoothstep(0.3, -1.5, h));
  },

  makeWater(world) {
    const m = world.def.mere, group = new THREE.Group();
    // one sheet over the whole low ground: it only shows where the land is below it (the mere and its inlets)
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(world.SIZE, world.SIZE), new THREE.MeshStandardMaterial({ color: 0x3fa9cf, roughness: 0.18, metalness: 0.05, transparent: true, opacity: 0.84 }));
    sheet.rotation.x = -Math.PI / 2; sheet.position.set(world.ORG + world.SIZE / 2, world.waterY, world.ORGZ + world.SIZE / 2);
    group.add(sheet);
    // lily pads drifting very slowly
    const pads = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 9), new THREE.MeshStandardMaterial({ color: 0x4fae4a, roughness: 0.7 }), 70);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
    let s = 5; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    let n = 0;
    for (let k = 0; k < 900 && n < 70; k++) {
      const a = r() * 6.283, rr = 0.25 + r() * 0.7, x = m.x + Math.cos(a) * m.rx * rr * 1.2, z = m.z + Math.sin(a) * m.rz * rr * 1.2;
      if (world.terrainHeight(x, z) > world.waterY - 0.5 || world.distToRoad(x, z) < 9) continue;
      const sc = 0.45 + r() * 0.6; m4.compose(new THREE.Vector3(x, world.waterY + 0.03, z), q, new THREE.Vector3(sc, sc, 1)); pads.setMatrixAt(n++, m4);
    }
    pads.count = n; group.add(pads);
    return group;
  },

  // the castle itself and everything built by hand in the land around it
  extras(world, scene) {
    const T = world.track, { N } = T, group = new THREE.Group(), kit = Kit();
    const stoneTex = blockTexture(STONES, MORTAR, 3);
    const stone = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.92 });
    const stoneDark = new THREE.MeshStandardMaterial({ map: blockTexture(['#cdbf9f', '#c2b493', '#d6c9aa'], '#8d826c', 5), roughness: 0.95 });
    const tile = new THREE.MeshStandardMaterial({ map: canvasTexture(128, 128, (g, w, h) => {
      g.fillStyle = '#b5452f'; g.fillRect(0, 0, w, h);
      const reds = ['#cf5a3e', '#c24e35', '#d96848', '#bb4a33'];
      for (let y = 0; y < 8; y++) for (let x = 0; x < 9; x++) { g.fillStyle = reds[(x * 3 + y * 5) % 4]; g.beginPath(); g.roundRect(x * 16 - (y % 2) * 8, y * 16, 15, 15, [0, 0, 6, 6]); g.fill(); }
    }), roughness: 0.8, flatShading: true });
    tile.map.wrapS = THREE.RepeatWrapping; tile.map.repeat.set(4, 2);
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.9 });
    const woodPale = new THREE.MeshStandardMaterial({ color: 0xb98952, roughness: 0.9 });
    const iron = new THREE.MeshStandardMaterial({ color: 0x3b3a3c, roughness: 0.7, metalness: 0.3 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b2622, roughness: 1 });
    const cloth = [0xd9453a, 0xf2c14a, 0x3d8fd9, 0xffffff, 0x4fae5a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, side: THREE.DoubleSide }));
    const box = new THREE.BoxGeometry(1, 1, 1), box0 = box.clone(); box0.translate(0, 0.5, 0);
    const cyl0 = new THREE.CylinderGeometry(1, 1, 1, 20); cyl0.translate(0, 0.5, 0);
    const taper0 = new THREE.CylinderGeometry(1, 1.16, 1, 20); taper0.translate(0, 0.5, 0);          // a tower's battered foot
    const cone0 = new THREE.ConeGeometry(1, 1, 20); cone0.translate(0, 0.5, 0);
    const pyr0 = new THREE.ConeGeometry(1, 1, 4); pyr0.rotateY(Math.PI / 4); pyr0.translate(0, 0.5, 0);
    const stake0 = new THREE.ConeGeometry(0.16, 2.6, 6); stake0.translate(0, 1.3, 0);
    const pennant = new THREE.BufferGeometry();
    pennant.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.9, 0, 2.2, -0.45, 0], 3)); pennant.computeVertexNormals();
    const ground = (x, z) => world.terrainHeight(x, z);
    const at = (i) => ((i % N) + N) % N;
    const runsOf = (name) => {
      const out = []; let cur = null;
      for (let i = 0; i < N; i++) { if (tagOf(T, i) === name) { if (!cur) { cur = [i, i]; out.push(cur); } else cur[1] = i; } else cur = null; }
      if (out.length > 1 && out[0][0] === 0 && out[out.length - 1][1] === N - 1) { const last = out.pop(); out[0][0] = last[0] - N; }
      return out;
    };
    const flagPole = (x, y, z, k = 0, len = 3.2) => { kit.add(cyl0, wood, x, y, z, 0.07, len, 0.07); kit.add(pennant, cloth[k % 3], x, y + len, z, 1, 1, 1, 0.6 + k); };

    // a round tower: battered foot, a ring of corbels, battlements, a red tile cone and a pennant; window slits up the side
    function tower(x, z, r, top, roof = true, k = 0) {
      const g = Math.min(ground(x, z), top - 4) - 2;
      kit.add(taper0, stone, x, g, z, r, top - g, r);
      kit.add(cyl0, stoneDark, x, top - 0.2, z, r + 0.55, 1.0, r + 0.55);
      const n = Math.max(8, Math.round(r * 2.2));
      for (let j = 0; j < n; j++) { const a = (j / n) * Math.PI * 2; kit.add(box0, stone, x + Math.cos(a) * (r + 0.2), top + 0.8, z + Math.sin(a) * (r + 0.2), 1.1, 1.0, 1.0, -a); }
      for (let j = 0; j < 4; j++) { const a = j * 1.571 + 0.5 + k; for (const yy of [top - 4.2, top - 9]) if (yy > g + 3) kit.add(box0, dark, x + Math.cos(a) * (r + 0.02), yy, z + Math.sin(a) * (r + 0.02), 0.12, 1.5, 0.42, -a); }
      if (roof) { kit.add(cyl0, stone, x, top + 0.8, z, r - 0.9, 1.6, r - 0.9); kit.add(cone0, tile, x, top + 2.4, z, r + 0.2, r * 1.7, r + 0.2); flagPole(x, top + 2.4 + r * 1.7 - 0.3, z, k); }
    }
    function squareTower(x, z, w, top, yaw, roof = true, k = 0) {
      const g = Math.min(ground(x, z), top - 4) - 2;
      kit.add(box0, stone, x, g, z, w, top - g, w, yaw);
      kit.add(box0, stoneDark, x, top - 0.3, z, w + 0.7, 0.9, w + 0.7, yaw);
      for (let side = 0; side < 4; side++) for (const j of [-1, 0, 1]) {
        const a = yaw + (side * Math.PI) / 2, ox = Math.sin(a) * (w / 2 + 0.1), oz = Math.cos(a) * (w / 2 + 0.1), sx = Math.cos(a) * j * (w / 2.7), sz = -Math.sin(a) * j * (w / 2.7);
        kit.add(box0, stone, x + ox + sx, top + 0.6, z + oz + sz, 1.25, 1.0, 0.9, a);
      }
      if (roof) { kit.add(box0, stone, x, top + 0.6, z, w - 2, 1.4, w - 2, yaw); kit.add(pyr0, tile, x, top + 2, z, w * 0.72, w * 0.95, w * 0.72, yaw); flagPole(x, top + 2 + w * 0.95 - 0.3, z, k); }
    }
    // a wall across the road with an arched way through it (the shape is cut out, so it is a real arch)
    function archWall(i, width, height, depth, archHalf, archSpring, mat = stone) {
      const p = T.pos(i * T.STEP, 0), yaw = Math.atan2(T.tx[i], T.tz[i]);
      const sh = new THREE.Shape();
      sh.moveTo(-width / 2, -3); sh.lineTo(width / 2, -3); sh.lineTo(width / 2, height); sh.lineTo(-width / 2, height); sh.closePath();
      const hole = new THREE.Path();
      hole.moveTo(-archHalf, -3); hole.lineTo(-archHalf, archSpring); hole.absarc(0, archSpring, archHalf, Math.PI, 0, true); hole.lineTo(archHalf, -3); hole.closePath();
      sh.holes.push(hole);
      const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 14 });
      geo.translate(0, 0, -depth / 2);
      const uv = geo.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / 2.5, uv.getY(k) / 2.5);
      const m = new THREE.Mesh(geo, mat); m.position.set(p.x, T.py[i], p.z); m.rotation.y = yaw; m.castShadow = true; m.receiveShadow = true; group.add(m);
      return { p, yaw };
    }

    // towers on the outside of every tower corner
    runsOf('tower').forEach(([a, b], k) => {
      const i = at(Math.round((a + b) / 2)), turn = Math.sign(T.curv[i]), out = -turn * (T.hw[i] + 5.6);
      const p = T.pos(i * T.STEP, out);
      tower(p.x, p.z, 5.4, T.py[i] + 12.5, true, k);
    });
    // gatehouses: square towers each side, an arched wall between with the portcullis drawn up in it
    for (const name of ['gate', 'inner']) for (const [a, b] of runsOf(name)) {
      const i = at(Math.round((a + b) / 2)), hw = T.hw[i], yaw = Math.atan2(T.tx[i], T.tz[i]), top = T.py[i] + 17, w = 9;
      [-1, 1].forEach((side, k) => { const p = T.pos(i * T.STEP, side * (hw + w / 2 + 0.6)); squareTower(p.x, p.z, w, top, yaw, true, k + (name === 'gate' ? 0 : 1)); });
      archWall(i, 2 * hw + 2.4, 13.5, 7, hw - 0.5, 5.2);
      const p = T.pos(i * T.STEP, 0);
      for (let lat = -hw + 0.9; lat <= hw - 0.8; lat += 0.95) { const q = T.pos(i * T.STEP, lat); kit.add(box0, iron, q.x, T.py[i] + 8.6 + Math.sqrt(Math.max(0, 1 - (lat / hw) ** 2)) * 1.2, q.z, 0.16, 1.5, 0.16, yaw); }
      for (let j = 0; j < 5; j++) { const q = T.pos(i * T.STEP, lerp(-hw - 0.4, hw + 0.4, j / 4)); kit.add(box0, stone, q.x, T.py[i] + 13.5, q.z, 1.3, 1.0, 1.0, yaw + Math.PI / 2); }
      // long banners down the front of both towers
      for (const side of [-1, 1]) for (const face of [-1, 1]) { const q = T.pos(i * T.STEP + face * (w / 2 + 0.12), side * (hw + w / 2 + 0.6)); kit.add(box0, cloth[side < 0 ? 0 : 2], q.x, T.py[i] + 6, q.z, 2.0, 7.5, 0.06, yaw); }
      void p;
    }
    // the postern at the foot of the sunken ramp: a plain arch
    for (const [a, b] of runsOf('sunk')) { const i = at(b - 4); archWall(i, 2 * T.hw[i] + 3, 8.5, 2.6, T.hw[i] - 0.4, 4.4, stoneDark); }
    // turrets on the wall where the bastion begins and ends, and the garden inside its bend
    for (const [a, b] of runsOf('bastion')) {
      [a - 1, b + 1].forEach((i, k) => { const p = T.pos(at(i) * T.STEP, -(T.hw[at(i)] + 3.4)); tower(p.x, p.z, 3.0, T.py[at(i)] + 8.5, true, k + 2); });
      const pa = T.pos(at(a) * T.STEP, 0), pb = T.pos(at(b) * T.STEP, 0), gx = (pa.x + pb.x) / 2, gz = (pa.z + pb.z) / 2;
      this.garden = { x: gx, z: gz, ax: pa.x, az: pa.z, bx: pb.x, bz: pb.z };
    }
    // banners hanging on the outside of the ramparts
    {
      let last = -99;
      for (let i = 0; i < N; i++) {
        const tg = tagOf(T, i);
        if ((tg !== 'rampart' && tg !== 'ramp') || i - last < 10) continue;
        last = i;
        const p = T.pos(i * T.STEP, -(T.hw[i] + 1.25)), yaw = Math.atan2(T.tx[i], T.tz[i]) + Math.PI / 2;
        kit.add(box0, cloth[(i >> 3) % 3], p.x, T.py[i] - 5.2, p.z, 1.8, 5.4, 0.06, yaw);
      }
    }
    // the courtyard: bunting across the road, market stalls along the low walls
    {
      const flag = new THREE.BufferGeometry();
      flag.setAttribute('position', new THREE.Float32BufferAttribute([-0.45, 0, 0, 0.45, 0, 0, 0, -1.0, 0], 3)); flag.computeVertexNormals();
      let k = 0;
      for (const [a, b] of runsOf('court')) for (let i = a + 5; i < b - 3; i += 9) {
        const ii = at(i), p = T.pos(ii * T.STEP, 0), hw = T.hw[ii], yaw = Math.atan2(p.dx, p.dz);
        for (const side of [-1, 1]) { const q = T.pos(ii * T.STEP, side * (hw + 1.0)); kit.add(cyl0, wood, q.x, T.py[ii] - 0.5, q.z, 0.14, 10.2, 0.14); }
        for (let f = 0; f <= 20; f++) {
          const u = f / 20, lat = lerp(-hw - 1, hw + 1, u), sag = 1.5 * (1 - Math.pow(2 * u - 1, 2));
          kit.add(flag, cloth[(f + k) % 5], p.x - p.dz * lat, T.py[ii] + 9.6 - sag, p.z + p.dx * lat, 1, 1, 1, yaw);
        }
        // a stall on each side, between the bunting poles
        for (const side of [-1, 1]) {
          const jj = at(i + 4), q = T.pos(jj * T.STEP, side * (T.hw[jj] + 4.2)), g = ground(q.x, q.z), col = cloth[(k * 2 + (side > 0 ? 1 : 0)) % 5];
          for (const [du, dv] of [[-1.6, -1], [1.6, -1], [-1.6, 1], [1.6, 1]]) kit.add(cyl0, wood, q.x + q.dx * du - q.dz * dv, g, q.z + q.dz * du + q.dx * dv, 0.07, dv * side < 0 ? 2.5 : 2.0, 0.07);
          kit.add(box0, col, q.x, g + 2.2, q.z, 3.6, 0.08, 2.4, yaw + Math.PI / 2, 0, side * 0.2);
          kit.add(box0, woodPale, q.x, g, q.z, 3.0, 0.9, 1.2, yaw + Math.PI / 2);
        }
        k++;
      }
    }
    // pennant posts at the outer corners of each hairpin terrace: red pennants mark every place where a hop pays
    for (const d of T.terraces || []) for (const e of [-1, 1]) {
      const a = e * (d.hl - 0.5), b = d.side * (d.hwid - 0.4), x = d.x + a * d.ux - b * d.uz, z = d.z + a * d.uz + b * d.ux, y = d.yAt(a);
      kit.add(cyl0, wood, x, y, z, 0.09, 3.6, 0.09); kit.add(pennant, cloth[0], x, y + 3.6, z, 0.8, 0.9, 1, d.side > 0 ? 0 : Math.PI);
      for (let f = -d.hl + 1.2; f < d.hl; f += 2.4) { const bx = d.x + f * d.ux - b * d.uz, bz = d.z + f * d.uz + b * d.ux; kit.add(box0, stoneDark, bx, d.yAt(f), bz, 0.5, 0.42, 0.5, 0.3); }
    }
    // the causeway: mooring posts along both edges with a rope between, and two boats on the mere
    for (const [a, b] of runsOf('moat')) {
      for (let i = a + 1; i <= b; i += 3) for (const side of [-1, 1]) {
        const p = T.pos(i * T.STEP, side * (T.hw[i] + 0.35));
        kit.add(cyl0, wood, p.x, T.py[i] - 2.2, p.z, 0.2, 3.3, 0.2);
        if (i + 3 <= b) { const q = T.pos((i + 3) * T.STEP, side * (T.hw[i + 3] + 0.35)); kit.add(box, woodPale, (p.x + q.x) / 2, T.py[i] + 0.8, (p.z + q.z) / 2, 0.07, 0.07, Math.hypot(q.x - p.x, q.z - p.z), Math.atan2(q.x - p.x, q.z - p.z)); }
      }
      const m = world.def.mere;
      for (const [dx, dz, yaw] of [[6, -24, 0.4], [-9, 30, 2.1]]) { const x = m.x + dx, z = m.z + dz; kit.add(box0, wood, x, world.waterY - 0.15, z, 1.5, 0.55, 4.2, yaw); kit.add(box0, woodPale, x, world.waterY + 0.2, z, 1.2, 0.08, 3.6, yaw); }
    }
    // the siege field: tents with pennants, and the barricades themselves (rows of sharpened stakes on a beam)
    {
      const tentCloth = [0xf1e6cc, 0xd9453a, 0xf2c14a, 0x3d8fd9].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true }));
      const tent = new THREE.ConeGeometry(1, 1, 8); tent.translate(0, 0.5, 0);
      let s = 1; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      for (let i = 0; i < N; i += 4) {
        const tg = tagOf(T, i); if (tg !== 'barricade' && tg !== 'field') continue;
        if (r() < 0.45) continue;
        const side = r() < 0.5 ? -1 : 1, off = T.hw[i] + 13 + r() * 26, p = T.pos(i * T.STEP, side * off), g = ground(p.x, p.z);
        if (g < 1.5 || g > 6 || world.distToRoad(p.x, p.z) < T.hw[i] + 10) continue;
        const big = 3 + r() * 2.6;
        kit.add(tent, tentCloth[Math.floor(r() * 4)], p.x, g - 0.1, p.z, big, big * 1.25, big, r() * 6);
        flagPole(p.x, g + big * 1.2, p.z, Math.floor(r() * 3), 1.8);
      }
      for (const lg of T.logs) {
        const yaw = Math.atan2(T.tx[lg.i], T.tz[lg.i]), mid = T.pos(lg.i * T.STEP, (lg.lat0 + lg.lat1) / 2);
        kit.add(box, wood, mid.x, mid.y + 0.75, mid.z, lg.lat1 - lg.lat0, 0.3, 0.3, yaw);
        kit.add(box, wood, mid.x, mid.y + 0.3, mid.z, lg.lat1 - lg.lat0, 0.22, 0.22, yaw);
        for (let lat = lg.lat0 + 0.35; lat < lg.lat1; lat += 0.62) {
          const p = T.pos(lg.i * T.STEP, lat);
          kit.add(stake0, woodPale, p.x - T.tx[lg.i] * 0.5, p.y - 0.1, p.z - T.tz[lg.i] * 0.5, 1, T.LOG_H / 2.0, 1, yaw, 0.5);          // leaning towards whoever is coming
        }
        for (const e of [lg.lat0 + 0.2, lg.lat1 - 0.2]) { const p = T.pos(lg.i * T.STEP, e); kit.add(cyl0, wood, p.x, p.y - 0.2, p.z, 0.2, 2.6, 0.2); }
      }
      // two trebuchets on the field, aimed at the rock
      for (const [fi, side, off] of [[0.3, 1, 34], [0.75, 1, 52]]) {
        const bi = runsOf('barricade')[0]; if (!bi) break;
        const i = at(Math.round(lerp(bi[0], bi[1], fi))), p = T.pos(i * T.STEP, side * off), g = ground(p.x, p.z), yaw = Math.atan2(28 - p.x, 102 - p.z);
        const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = fz, rz = -fx;
        for (const sd of [-1, 1]) {
          kit.add(box0, wood, p.x + rx * sd * 1.3, g, p.z + rz * sd * 1.3, 0.35, 0.35, 7, yaw);
          kit.add(box, wood, p.x + rx * sd * 1.3 + fx * 1.2, g + 2.7, p.z + rz * sd * 1.3 + fz * 1.2, 0.3, 6, 0.3, yaw, 0.42);
          kit.add(box, wood, p.x + rx * sd * 1.3 - fx * 1.2, g + 2.7, p.z + rz * sd * 1.3 - fz * 1.2, 0.3, 6, 0.3, yaw, -0.42);
        }
        kit.add(box, wood, p.x, g + 5.3, p.z, 3.2, 0.3, 0.3, yaw);
        kit.add(box, woodPale, p.x - fx * 2.2, g + 6.6, p.z - fz * 2.2, 0.3, 0.3, 11, yaw, -0.45);          // the arm, cocked back
        kit.add(box, stoneDark, p.x + fx * 2.4, g + 3.6, p.z + fz * 2.4, 1.5, 1.7, 1.5, yaw);                 // the counterweight
      }
    }
    // the cart the barrels come off, at the top of the climb
    for (const m of T.movers.slice(0, 1)) {
      const p = T.pos((m.i0 + 3) * T.STEP, 0), yaw = Math.atan2(p.dx, p.dz);
      kit.add(box0, wood, p.x - p.dz * 7.2, p.y + 0.6, p.z + p.dx * 7.2, 2.4, 0.3, 4.4, yaw);
      for (const e of [-1.6, 1.6]) for (const sd of [-1.3, 1.3]) { const cgeo = cyl0; kit.add(cgeo, wood, p.x - p.dz * (7.2 + sd) + p.dx * e, p.y + 0.6, p.z + p.dx * (7.2 + sd) + p.dz * e, 0.6, 0.18, 0.6, yaw, 0, Math.PI / 2); }
    }
    // a windmill on a rise in the fields; its sails turn
    const mill = new THREE.Group();
    {
      let best = null;
      for (let k = 0; k < 400; k++) { const x = -420 + (k % 20) * 14, z = -250 + Math.floor(k / 20) * 16, h = ground(x, z), d = world.distToRoad(x, z); if (h > 3 && h < 10 && d > 60 && d < 150 && (!best || h > best.h)) best = { x, z, h }; }
      if (best) {
        const { x, z, h } = best;
        kit.add(taper0, stone, x, h - 1, z, 3.6, 11, 3.6); kit.add(cone0, tile, x, h + 10, z, 4.3, 4.2, 4.3);
        kit.add(box0, dark, x, h, z + 3.9, 1.3, 2.3, 0.2);
        const yaw = Math.atan2(-170 - x, 122 - z);
        mill.position.set(x + Math.sin(yaw) * 4.2, h + 9.2, z + Math.cos(yaw) * 4.2); mill.rotation.y = yaw;
        const hub = new THREE.Group(); mill.add(hub);
        for (let b = 0; b < 4; b++) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 8.4, 0.22), wood); arm.position.y = 4.2;
          const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 6.6), new THREE.MeshStandardMaterial({ color: 0xf3ead2, side: THREE.DoubleSide, roughness: 0.9 })); sail.position.set(1.0, 4.8, 0.05);
          const blade = new THREE.Group(); blade.add(arm, sail); blade.rotation.z = (b * Math.PI) / 2; hub.add(blade);
          arm.castShadow = true; sail.castShadow = true;
        }
        mill.userData.hub = hub; group.add(mill);
        this.mill = best;
      }
    }
    kit.build(group);
    scene.add(group);
    group.userData.tick = (time) => { if (mill.userData.hub) mill.userData.hub.rotation.z = time * 0.35; };
    return group;
  },

  // props from the shared packs
  scenery(ctx) {
    const { put, ground, slopeAt, R, pick, world, T, group } = ctx, { N } = T;
    const FAR = [];
    const ROUND = ['nature_01', 'nature_02', 'nature_64', 'village_22', 'nature_57', 'nature_60', 'village_21'];
    const AUTUMN = ['nature_04', 'nature_65', 'nature_05'];
    const PINES = ['medieval_35', 'medieval_36', 'nature_48', 'nature_51'];
    const ROCKS = ['nature_44', 'nature_45'];      // the pale ones: the dark blue rocks read as holes
    const FLOWERS = ['nature_11', 'nature_13', 'nature_15', 'nature_23', 'nature_17', 'nature_25'];
    const mere = world.def.mere;
    // woods on the hills, hedgerow trees along the field edges, a few big trees standing alone in the fields
    for (let k = 0; k < 44000; k++) {
      const x = world.ORG + R() * world.SIZE, z = world.ORGZ + R() * world.SIZE, h = ground(x, z);
      if (h < 1.5 || h > 150) continue;
      const d = world.distToRoad(x, z), sl = slopeAt(x, z);
      if (d < 16 || sl > 0.8 || (h > 24 && d < 120)) continue;
      const wood = fbm(x * 0.008 + 3, z * 0.008 + 1);
      if (h > 9) {
        if (wood < (d > 95 ? 0.4 : 0.47) + R() * 0.1) continue;
        const far = d > 95, piney = h > 26 || R() < 0.45;
        if (far) FAR.push([x, h - 0.3, z, (piney ? 13 : 10) + R() * 7, piney ? 0 : 2, R()]);
        else put(piney ? pick(PINES) : R() < 0.1 ? pick(AUTUMN) : pick(ROUND), x, h - 0.25, z, R() * 6.28, 7 + R() * 6);
      } else if (farmland(h, sl, d, x, z)) {
        const [, edge] = fieldAt(x, z);
        if (edge < 2.2 && R() < 0.5) { if (d > 95) FAR.push([x, h - 0.2, z, 6 + R() * 4, 2, R()]); else put(R() < 0.7 ? pick(ROUND) : pick(['nature_07', 'nature_08']), x, h - 0.2, z, R() * 6.28, R() < 0.7 ? 4.5 + R() * 3.5 : 1.6 + R()); }
        else if (R() < 0.004) { if (d > 95) FAR.push([x, h - 0.2, z, 11 + R() * 4, 2, R()]); else put(pick(ROUND), x, h - 0.2, z, R() * 6.28, 8 + R() * 4); }
      } else if (R() < 0.05 && d > 20) put(R() < 0.12 ? pick(AUTUMN) : pick(ROUND), x, h - 0.2, z, R() * 6.28, 5 + R() * 4);
    }
    farTrees(group, FAR);
    // boulders round the foot of the rock, on its ledges and under the cliff road
    for (let k = 0; k < 14000; k++) {
      const x = world.ORG + R() * world.SIZE, z = world.ORGZ + R() * world.SIZE, h = ground(x, z), sl = slopeAt(x, z), d = world.distToRoad(x, z);
      if (h < 0.8 || d < 8.5 || d > 130) continue;
      if (sl > 0.45 && sl < 1.5 && R() < 0.1) put(pick(ROCKS), x, h - 0.7, z, R() * 6.28, 1.4 + R() * R() * 3.4);
    }
    // reeds and tufts round the mere
    for (let k = 0; k < 900; k++) {
      const a = R() * 6.283, rr = 0.85 + R() * 0.5, x = mere.x + Math.cos(a) * mere.rx * rr * 1.5, z = mere.z + Math.sin(a) * mere.rz * rr * 1.3, h = ground(x, z);
      if (h < 0.15 || h > 1.6 || world.distToRoad(x, z) < 8) continue;
      put(pick(['village_09', 'village_10', 'village_11', 'nature_29', 'nature_31']), x, h - 0.1, z, R() * 6.28, 0.9 + R() * 1.3);
    }
    // camp clutter near the field road
    const CLUTTER = [['village_06', 2.2], ['village_00', 1.9], ['medieval_04', 1.4], ['medieval_25', 2.0], ['medieval_26', 1.6], ['medieval_06', 1.2], ['medieval_17', 1.6], ['medieval_05', 0.8]];
    for (let i = 0; i < N; i += 3) {
      const tg = tagOf(T, i);
      if (tg !== 'field' && tg !== 'barricade') continue;
      if (R() > 0.35) continue;
      const side = R() < 0.5 ? -1 : 1, p = T.pos(i * T.STEP, side * (T.hw[i] + 4 + R() * 9)), h = ground(p.x, p.z);
      if (h < 1.5) continue;
      const [name, ht] = pick(CLUTTER);
      put(name, p.x, h - 0.05, p.z, R() * 6.28, ht * (0.9 + R() * 0.3));
    }
    // grass, flowers and bushes along the open low road, and fences on the outside of its bends
    let run = 0;
    for (let i = 0; i < N; i++) {
      for (const side of [-1, 1]) {
        if ((side < 0 ? T.wallL[i] : T.wallR[i]) > 0 || T.drop[i] || tagOf(T, i) === 'moat') continue;
        const p = T.pos(i * T.STEP + R() * 2, side * (T.hw[i] + 3.6 + R() * R() * 20)), h = ground(p.x, p.z);
        if (h < 1.3 || world.distToRoad(p.x, p.z) < T.hw[i] + 3) continue;
        const roll = R();
        if (roll < 0.45) put(pick(['village_09', 'village_10']), p.x, h - 0.05, p.z, R() * 6.28, 0.5 + R() * 0.5);
        else if (roll < 0.66) put(pick(FLOWERS), p.x, h - 0.05, p.z, R() * 6.28, 0.8 + R() * 0.6);
        else if (roll < 0.76) put(pick(['nature_07', 'nature_08']), p.x, h - 0.15, p.z, R() * 6.28, 1.1 + R());
      }
      const s = i * T.STEP, tg = tagOf(T, i);
      if (s >= run && tg === 'field' && T.wallL[i] === 0 && T.wallR[i] === 0) {
        const outer = T.curv[i] > 0.0085 ? -1 : T.curv[i] < -0.0085 ? 1 : 0;
        if (outer) { const p = T.pos(s + 2.2, outer * (T.hw[i] + 2.4)); if (ground(p.x, p.z) > 1.4) put('medieval_13', p.x, ground(p.x, p.z) - 0.05, p.z, Math.atan2(-p.dz, p.dx), 1.05); run = s + 4.4; }
      }
    }
    // the great keep on its hill in the middle of the yard, gate towards the start: trimmed from
    // "Medieval castle scene 01" by blackspire (see CREDITS.md, tools/castle_trim.py)
    const KX = 12, KZ = 97, KR = 60;
    put('hillcastle', KX, 26.9, KZ, Math.PI + 0.15, 56);
    const yardPut = (name, x, y, z, yaw, ht) => { if (Math.hypot(x - KX, z - KZ) > KR) put(name, x, y, z, yaw, ht); };
    // the yard: houses backing onto the walls, a well, trees, carts and hay
    for (let k = 0, n = 0; k < 500 && n < 30; k++) {
      const x = -95 + R() * 260, z = 10 + R() * 190;
      if (Math.hypot(x - 28, z - 102) < 46 || world.distToRoad(x, z) < 15) continue;
      const h = ground(x, z); if (h < 26.5 || h > 29) continue;
      n++; yardPut(R() < 0.75 ? pick(ROUND) : 'medieval_25', x, h - 0.15, z, R() * 6.28, R() < 0.75 ? 5 + R() * 3 : 2);
    }
    const yard = [['house', 62, 32, 10, 3.3], ['house', 92, 44, 9.5, 2.0], ['house', -44, 38, 10.5, 0.4], ['house', -72, 120, 9, 1.2], ['house', 138, 156, 9, 4.4], ['house', -20, 26, 9.5, 3.0], ['well', -18, 150, 3.6, 0], ['village_06', -10, 50, 2.2, 1], ['medieval_25', -30, 80, 2, 0], ['medieval_26', 100, 140, 1.6, 0], ['village_00', 80, 170, 1.9, 0], ['medieval_06', 44, 22, 1.2, 0.4], ['medieval_06', 46, 23.4, 1.2, 1.4], ['village_00', -4, 22, 1.8, 0]];
    for (const [name, x, z, ht, yaw] of yard) if (world.distToRoad(x, z) > 11) yardPut(name, x, ground(x, z) - 0.2, z, yaw, ht);
    // the bastion garden: a great tree, flower beds, a well
    for (const [a, b] of [[0, 0]]) {
      const bs = []; for (let i = 0; i < N; i++) if (tagOf(T, i) === 'bastion') bs.push(i);
      if (!bs.length) break;
      const pa = T.pos(bs[0] * T.STEP, 0), pb = T.pos(bs[bs.length - 1] * T.STEP, 0), mid = T.pos(bs[Math.floor(bs.length / 2)] * T.STEP, 0);
      const gx = (pa.x + pb.x) / 2 * 0.6 + mid.x * 0.4, gz = (pa.z + pb.z) / 2 * 0.6 + mid.z * 0.4;
      put('nature_02', gx, ground(gx, gz) - 0.2, gz, 0.4, 3.4);      // kept low: machines fly over this
      for (let k = 0; k < 46; k++) { const an = R() * 6.28, rr = 1.5 + R() * 6.5, x = gx + Math.cos(an) * rr * 1.5, z = gz + Math.sin(an) * rr * 0.8; if (world.distToRoad(x, z) > T.hw[bs[0]] + 1.6) put(pick(FLOWERS), x, ground(x, z) - 0.05, z, R() * 6.28, 0.7 + R() * 0.5); }
      void a; void b;
    }
    // a hamlet and the mill's cottages out in the fields
    const ham = [[-330, 60], [-345, 84], [-318, 96], [-352, 40], [-300, 70]];
    for (const [x, z] of ham) { const h = ground(x, z); if (h > 1.6 && h < 12 && world.distToRoad(x, z) > 30) put('house', x, h - 0.2, z, R() * 6.28, 8.5 + R() * 2); }
    void clamp; void smoothstep;
  },
};

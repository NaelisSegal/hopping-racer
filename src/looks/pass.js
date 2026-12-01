// How Switchback Pass looks (redrawn 26 Nov 2026): an alpine road. Meadows and a village in the valley, a beck under a
// stone bridge into a tarn, the ladder of hairpins held up by dry-stone walls on a real mountainside, an avalanche
// gallery, snow from the upper legs to the summit, snow poles and a cable car. Nothing glows.
import * as THREE from 'three';
import { fbm, lerp, clamp, smoothstep } from '../noise.js';
import { BECK, TARN, POND_Y, beckPoint } from '../tracks/pass.js';
import { canvasTexture, blockTexture, rockTexture } from '../scene.js';
import { farTrees } from '../scenery.js';

const C = (hex) => new THREE.Color(hex);
const PAL = {
  grassA: C(0x7fd054), grassB: C(0x62ba47), meadow: C(0xb0dc55), forest: C(0x478f44), alpine: C(0x79b56a), dirt: C(0xc8a873),
  rock: C(0xb0a9a0), rockDark: C(0x7c7772), rockWarm: C(0xc6ae90), scree: C(0xb9b2a4), snow: C(0xe4ecf3), snowShade: C(0xc3d3e2),
  shore: C(0xcdbf94), bed: C(0x4b8a86), bog: C(0x6f9a4c), mud: C(0x8a6f48),
};
const forestNoise = (x, z) => fbm(x * 0.006 + 11, z * 0.006 + 5);
const snowLine = (x, z) => 61 + (fbm(x * 0.012 + 2, z * 0.012 + 9) - 0.5) * 16;
const tmp = new THREE.Color();
const tagOf = (T, i) => T.def.tags[T.tag[i]];
const STONES = ['#bdb6aa', '#b0a99c', '#c7c0b3', '#a8a194'];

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
        items.forEach((it, k) => { e.set(it[7], it[6], it[8], 'YXZ'); q.setFromEuler(e); m4.compose(new THREE.Vector3(it[0], it[1], it[2]), q, new THREE.Vector3(it[3], it[4], it[5])); im.setMatrixAt(k, m4); });
        im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); group.add(im);
      }
    },
  };
}

export default {
  road: 'asphalt', kerbs: true, verge: true, bridge: 'own',
  surfaceAt: (T, i) => { const t = tagOf(T, i); return t === 'beck' ? 'cobble' : (t === 'summit' || t === 'ridge') ? 'snow' : t === 'corduroy' ? 'planks' : null; },
  walls: { mortar: '#8a847b', stones: STONES, dry: ['#cfc7b8', '#c2baab', '#dbd3c4', '#b8b0a1', '#c9c1b2', '#e0d8ca'], dryGap: '#857e72', rock: '#b3aa9c', rockBands: ['#a39a8c', '#c0b7a9', '#cbc2b3', '#aaa193'], footTint: [0.8, 0.84, 0.76], capTint: [1.08, 1.07, 1.03] },
  sky: { top: 0x2473d6, mid: 0x7fbff2, low: 0xdcedf8, fog: 0xd3e7f5, fogNear: 450, fogFar: 2500, hemiSky: 0xcfe6ff, hemiGround: 0x8aa864, sunDir: [-0.52, 0.74, 0.42], sun: 0xfff3dc, sunI: 2.9 },

  terrainColour(c, x, z, h, sl, d, world, k) {
    const n1 = fbm(x * 0.02, z * 0.02), n2 = fbm(x * 0.004 + 9, z * 0.004);
    const tagHere = world && world.near[k] >= 0 ? tagOf(world.track, world.near[k]) : '';
    c.copy(PAL.grassA).lerp(PAL.grassB, n1).lerp(PAL.meadow, smoothstep(0.5, 0.7, n2));
    c.lerp(PAL.forest, smoothstep(0.45, 0.6, forestNoise(x, z)) * 0.5);
    c.lerp(PAL.alpine, smoothstep(34, 70, h) * 0.7);
    if (d < 9) c.lerp(PAL.dirt, smoothstep(9, 7.2, d) * 0.8);
    // rock in layers on the steep faces and the high tops; loose scree on the middling slopes
    const band = 0.5 + 0.5 * Math.sin(h * 0.42 + n2 * 9);
    tmp.copy(PAL.rock).lerp(PAL.rockDark, band * 0.75).lerp(PAL.rockWarm, smoothstep(0.55, 0.9, n1) * 0.55);
    c.lerp(PAL.scree, smoothstep(0.62, 0.9, sl) * smoothstep(0.45, 0.6, fbm(x * 0.05 + 3, z * 0.05)) * 0.7);
    // (the banks between the hairpin legs are steep but grassed: less rock close to the road)
    c.lerp(tmp, Math.max(smoothstep(0.95, 1.4, sl) * (d < 30 ? 0.35 : 1), smoothstep(120, 185, h + (n2 - 0.5) * 40) * 0.75));
    // snow: from the upper legs of the ladder up. Thin on the steepest rock, blue in the hollows.
    const s = smoothstep(-3, 6, h - snowLine(x, z)) * (1 - smoothstep(1.5, 2.6, sl) * 0.75);
    tmp.copy(PAL.snow).lerp(PAL.snowShade, smoothstep(0.35, 0.65, fbm(x * 0.03 + 5, z * 0.03 + 5)) * 0.6);
    c.lerp(tmp, s);
    // the bog the corduroy road crosses: dark wet green with patches of mud
    if (tagHere === 'corduroy' && d < 34) { const w = smoothstep(34, 16, d); c.lerp(PAL.bog, w * 0.8); c.lerp(PAL.mud, w * smoothstep(0.5, 0.64, fbm(x * 0.07 + 2, z * 0.07 + 8)) * 0.8); }
    // the mill pond's banks and bed
    if (world && world.def.pond) { const p = world.def.pond, pd = Math.hypot((x - p.x) / p.rx, (z - p.z) / p.rz); if (pd < 1.3 && h < POND_Y + 0.3) { c.lerp(PAL.shore, 0.8); c.lerp(PAL.bed, smoothstep(POND_Y - 0.3, POND_Y - 2.5, h)); } }
    if (h < TARN.y + 0.9) c.lerp(PAL.shore, smoothstep(TARN.y + 0.9, TARN.y + 0.2, h));
    if (h < TARN.y) c.lerp(PAL.bed, smoothstep(TARN.y, TARN.y - 2, h));
  },

  makeWater(world) {
    const group = new THREE.Group();
    const sheet = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshStandardMaterial({ color: 0x35a3cc, roughness: 0.16, metalness: 0.05, transparent: true, opacity: 0.86 }));
    sheet.rotation.x = -Math.PI / 2; sheet.scale.set(TARN.rx * 1.7, TARN.rz * 1.7, 1); sheet.position.set(TARN.x, TARN.y, TARN.z); group.add(sheet);
    const pond = world.def.pond, ducks = [];
    if (pond) {
      const pw = new THREE.Mesh(new THREE.CircleGeometry(1, 32), sheet.material);
      pw.rotation.x = -Math.PI / 2; pw.scale.set(pond.rx * 1.13, pond.rz * 1.13, 1); pw.position.set(pond.x, POND_Y, pond.z); group.add(pw);
      // five ducks paddling round in a slow ring
      const white = new THREE.MeshStandardMaterial({ color: 0xf6f4ec, roughness: 0.8, flatShading: true }), bill = new THREE.MeshStandardMaterial({ color: 0xf0a33a, roughness: 0.8 });
      for (let k = 0; k < 5; k++) {
        const d = new THREE.Group(), body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 0), white); body.scale.set(0.8, 0.6, 1.2);
        const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 0), white); head.position.set(0, 0.3, 0.3);
        const bk = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.16), bill); bk.position.set(0, 0.28, 0.5);
        d.add(body, head, bk); group.add(d); ducks.push(d);
      }
    }
    // the beck: a ribbon down its bed, with white streaks that run downstream
    const streak = canvasTexture(64, 256, (g, w, h) => {
      g.fillStyle = '#62c3e8'; g.fillRect(0, 0, w, h);
      let s = 3; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.45})`; const x = r() * w, y = r() * h, len = 20 + r() * 60; g.fillRect(x, y, 2 + r() * 2, len); if (y + len > h) g.fillRect(x, y - h, 3, len); }
    });
    streak.wrapS = THREE.RepeatWrapping;
    const P = [], U = [], I = [], STEPS = 260, tMax = BECK.length - 1, bedAt = world.def.beckBedAt;
    let dist = 0, prev = null;
    for (let k = 0; k <= STEPS; k++) {
      const t = (k / STEPS) * tMax, [x, z] = beckPoint(t), [x2, z2] = beckPoint(Math.min(tMax, t + 0.02)), [x0, z0] = beckPoint(Math.max(0, t - 0.02));
      const dx = x2 - x0, dz = z2 - z0, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
      const y = Math.max(bedAt(t) + 0.75, TARN.y + 0.03), half = 3.6;
      if (prev) dist += Math.hypot(x - prev[0], y - prev[1], z - prev[2]);
      prev = [x, y, z];
      P.push(x - nx * half, y, z - nz * half, x + nx * half, y, z + nz * half);
      U.push(0, -dist / 10, 1.4, -dist / 10);
      if (k < STEPS) { const a = k * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    geo.setIndex(I); geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: streak, roughness: 0.3, transparent: true, opacity: 0.93, side: THREE.DoubleSide })));
    group.userData.tick = (time) => {
      streak.offset.y = (time * 0.5) % 1;
      ducks.forEach((d, k) => { const a = time * 0.16 + k * 1.26, rr = 0.42 + 0.2 * Math.sin(k * 2.1); d.position.set(pond.x + Math.cos(a) * pond.rx * rr, POND_Y + 0.12, pond.z + Math.sin(a) * pond.rz * rr); d.rotation.y = -a; });
    };
    return group;
  },

  extras(world, scene) {
    const T = world.track, { N } = T, group = new THREE.Group(), kit = Kit();
    const stone = new THREE.MeshStandardMaterial({ map: blockTexture(STONES, '#857f76', 7), roughness: 0.95 });
    const concrete = new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.95 });
    const rock = new THREE.MeshStandardMaterial({ map: rockTexture('#a29b91'), roughness: 1, flatShading: true });
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.9 }), woodDark = new THREE.MeshStandardMaterial({ color: 0x5b3c22, roughness: 0.9 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x8d949a, roughness: 0.6, metalness: 0.4 });
    const red = new THREE.MeshStandardMaterial({ color: 0xd9453a, roughness: 0.7 }), white = new THREE.MeshStandardMaterial({ color: 0xf5f3ec, roughness: 0.8 }), black = new THREE.MeshStandardMaterial({ color: 0x26221d, roughness: 0.8 });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xe4ecf3, roughness: 0.9, flatShading: true });
    const box = new THREE.BoxGeometry(1, 1, 1), box0 = box.clone(); box0.translate(0, 0.5, 0);
    const cyl0 = new THREE.CylinderGeometry(1, 1, 1, 10); cyl0.translate(0, 0.5, 0);
    const lump = new THREE.IcosahedronGeometry(1, 0);
    const ground = (x, z) => world.terrainHeight(x, z);
    const runsOf = (name) => { const out = []; let cur = null; for (let i = 0; i < N; i++) { if (tagOf(T, i) === name) { if (!cur) { cur = [i, i]; out.push(cur); } else cur[1] = i; } else cur = null; } return out; };
    const yawAt = (i) => Math.atan2(T.tx[i], T.tz[i]);

    // ---- the stone bridge over the beck: an arch under the road, parapets along both sides
    for (const [a, b] of runsOf('beck')) {
      const A = T.pos((a - 1) * T.STEP, 0), B = T.pos((b + 1) * T.STEP, 0), len = Math.hypot(B.x - A.x, B.z - A.z), mid = Math.round((a + b) / 2), hw = T.hw[mid];
      const yRoad = T.py[mid], bed = world.def.beckBedAt(4.9), deep = yRoad - bed + 1.5;
      const sh = new THREE.Shape();
      sh.moveTo(-len / 2 - 2, -deep); sh.lineTo(len / 2 + 2, -deep); sh.lineTo(len / 2 + 2, 1.15); sh.lineTo(-len / 2 - 2, 1.15); sh.closePath();
      const hole = new THREE.Path(), ar = Math.min(len / 2 - 2.2, deep - 2.2);
      hole.moveTo(-ar, -deep); hole.lineTo(-ar, -1.6 - ar); hole.absarc(0, -1.6 - ar, ar, Math.PI, 0, true); hole.lineTo(ar, -deep); hole.closePath();
      sh.holes.push(hole);
      const yaw = Math.atan2(B.x - A.x, B.z - A.z) - Math.PI / 2;
      for (const side of [-1, 1]) {
        const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.7, bevelEnabled: false, curveSegments: 16 });
        geo.translate(0, 0, -0.35);
        const uv = geo.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / 2.5, uv.getY(k) / 2.5);
        const p = T.pos(mid * T.STEP, side * (hw + 0.35)), m = new THREE.Mesh(geo, stone);
        m.position.set(p.x, yRoad, p.z); m.rotation.y = yaw; m.castShadow = true; m.receiveShadow = true; group.add(m);
      }
      // the barrel of the arch: the underside of the road, as a few slabs
      const p = T.pos(mid * T.STEP, 0);
      kit.add(box, stone, p.x, yRoad - 0.5, p.z, len + 4, 0.9, 2 * hw + 0.6, yaw);
      for (const side of [-1, 1]) for (const e of [-1, 1]) {        // a pier with a stone ball at each corner of the bridge
        const q = T.pos((e < 0 ? a - 1 : b + 1) * T.STEP, side * (hw + 0.35));
        kit.add(box0, stone, q.x, yRoad - 1, q.z, 1.1, 2.9, 1.1, yaw); kit.add(lump, stone, q.x, yRoad + 2.25, q.z, 0.45, 0.45, 0.45);
      }
    }

    // ---- the avalanche gallery: one long roof against the rock, held on square pillars along the valley side.
    // The roof is a single strip that follows the road's slope; its top is turf, as if the hillside ran on over it.
    for (const [a, b] of runsOf('gallery')) {
      const up = T.wallL[a] >= 2 ? -1 : 1, yaw0 = yawAt(a), H = 7.6;
      const P = [], Cc = [], I = [];
      const turf = [0.47, 0.72, 0.36], turfDark = [0.36, 0.6, 0.3], conc = [0.72, 0.71, 0.68], concDark = [0.5, 0.5, 0.48];
      const quad = (pts, cols) => { const v = P.length / 3; for (const p of pts) P.push(...p); for (const c of cols) Cc.push(...c); I.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); };
      for (let i = a; i < b; i++) {
        const row = (k) => { const hw = T.hw[k], y = T.py[k] + H, o = T.pos(k * T.STEP, -up * (hw + 1.2)), n = T.pos(k * T.STEP, up * (hw + 5.5)); return { o: [o.x, y, o.z], oT: [o.x, y + 0.8, o.z], n: [n.x, y, n.z], nT: [n.x, y + 2.6, n.z] }; };
        const A = row(i), B = row(i + 1);
        quad([A.o, A.n, B.o, B.n], [concDark, concDark, concDark, concDark]);          // the underside
        quad([A.oT, B.oT, A.nT, B.nT], (i % 2 ? [turf, turf, turfDark, turfDark] : [turfDark, turfDark, turf, turf]));      // the top, rising into the hill
        quad([A.o, B.o, A.oT, B.oT], [conc, conc, conc, conc]);                         // the edge beam over the valley
      }
      for (const k of [a, b]) {        // close both ends
        const hw = T.hw[k], y = T.py[k] + H, o = T.pos(k * T.STEP, -up * (hw + 1.2)), n = T.pos(k * T.STEP, up * (hw + 5.5));
        quad([[o.x, y, o.z], [n.x, y, n.z], [o.x, y + 0.8, o.z], [n.x, y + 2.6, n.z]], [conc, conc, conc, conc]);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); geo.setIndex(I); geo.computeVertexNormals();
      const roof = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, flatShading: true }));
      roof.castShadow = true; roof.receiveShadow = true; group.add(roof);
      for (let i = a; i <= b; i += 3) {        // pillars on the valley side, with a short bracket under the beam
        const hw = T.hw[i], y = T.py[i], p = T.pos(i * T.STEP, -up * (hw + 0.75));
        kit.add(box0, concrete, p.x, y - 3, p.z, 0.8, H + 3, 0.8, yaw0);
        kit.add(box0, concrete, p.x, y + H - 0.7, p.z, 1.3, 0.7, 2.2, yaw0);
      }
      // the rock face carries on up behind the cut wall to meet the roof
      for (let i = a; i < b; i++) {
        const c = T.pos((i + 0.5) * T.STEP, up * (T.hw[i] + 1.6));
        kit.add(box0, rock, c.x, T.py[i] + 1.5, c.z, 1.6, H - 1.2, T.STEP + 0.3, yaw0, -Math.atan2(T.py[i + 1] - T.py[i], T.STEP));
      }
    }

    // ---- snow poles: tall red-and-white poles both sides of the snow road, and black-and-white stones round the hairpins
    for (let i = 0; i < N; i += 4) {
      const tg = tagOf(T, i);
      if (tg === 'summit' || tg === 'ridge') for (const side of [-1, 1]) {
        const p = T.pos(i * T.STEP, side * (T.hw[i] + (side > 0 && T.wallR[i] > 0 ? 1.4 : 0.9))), g = Math.max(ground(p.x, p.z), T.py[i] - 0.5);
        kit.add(cyl0, red, p.x, g, p.z, 0.06, 3.4, 0.06); kit.add(cyl0, white, p.x, g + 1.1, p.z, 0.065, 0.5, 0.065); kit.add(cyl0, white, p.x, g + 2.3, p.z, 0.065, 0.5, 0.065);
      }
    }
    // ---- hairpin numbers on a board at each bend, like every alpine pass
    {
      const board = (n) => new THREE.MeshStandardMaterial({ map: canvasTexture(128, 96, (g, w, h) => { g.fillStyle = '#7a4f2c'; g.fillRect(0, 0, w, h); g.fillStyle = '#f6efe0'; g.fillRect(6, 6, w - 12, h - 12); g.fillStyle = '#2b2622'; g.font = 'bold 76px Helvetica'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), w / 2, h / 2 + 4); }, false), roughness: 0.8 });
      runsOf('hairpin').forEach(([a, b], k) => {
        const i = Math.round((a + b) / 2), turn = Math.sign(T.curv[i]), p = T.pos(i * T.STEP, turn * (T.hw[i] - 1.6)), y = T.py[i] + 3.0;
        const m = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 0.1), board(k + 1)); m.position.set(p.x, y + 1.4, p.z); m.rotation.y = yawAt(a) + Math.PI; m.castShadow = true; group.add(m);
        kit.add(cyl0, wood, p.x, y - 3.2, p.z, 0.09, 4.4, 0.09);
      });
    }
    // ---- rock slides: a fan of rubble down the bank above each one, and the stones on the road
    for (const lg of T.logs) {
      const upSide = lg.lat0 <= -T.hw[lg.i] + 0.01 ? -1 : 1;
      let s = lg.i * 7 + 3; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      for (let lat = lg.lat0 + 0.5; lat < lg.lat1 - 0.2; lat += 0.95) {
        const p = T.pos(lg.i * T.STEP + (r() - 0.5) * 1.2, lat), big = T.LOG_H * (0.42 + r() * 0.22);
        kit.add(lump, rock, p.x, p.y + big * 0.55, p.z, big * (0.9 + r() * 0.5), big, big * (0.9 + r() * 0.4), r() * 6, r(), r());
      }
      for (let k = 0; k < 26; k++) {
        const p = T.pos(lg.i * T.STEP + (r() - 0.5) * (5 + k * 0.4), upSide * (T.hw[lg.i] + 1 + r() * 9)), g = ground(p.x, p.z), big = 0.35 + r() * 0.8;
        kit.add(lump, rock, p.x, g + big * 0.3, p.z, big, big * 0.8, big, r() * 6, r(), r());
      }
    }
    // ---- snow banks ploughed up along the summit road
    for (let i = 0; i < N; i += 2) {
      const tg = tagOf(T, i); if (tg !== 'summit' && tg !== 'ridge') continue;
      for (const side of [-1, 1]) {
        if ((side > 0 ? T.wallR[i] : T.wallL[i]) > 0) continue;
        const p = T.pos(i * T.STEP, side * (T.hw[i] + 2.4)), g = ground(p.x, p.z), big = 1.1 + ((i * 37) % 10) / 12;
        kit.add(lump, snowMat, p.x, g + 0.1, p.z, 2.2, big, 2.6, i * 0.7);
      }
    }
    // ---- the cable car: pylons up the north side from the village to the summit, two cabins on the move
    const cars = [];
    {
      const A = [-40, -62], B = [318, -40], n = 7, tops = [];
      for (let k = 0; k <= n; k++) {
        const x = lerp(A[0], B[0], k / n), z = lerp(A[1], B[1], k / n), g = ground(x, z), top = g + (k === 0 || k === n ? 7 : 16);
        tops.push([x, top, z]);
        if (k === 0 || k === n) { kit.add(box0, concrete, x, g - 0.5, z, 7, 6.5, 6, 0.06); kit.add(box0, woodDark, x, g + 6, z, 8, 0.5, 7, 0.06); }
        else { for (const sd of [-1, 1]) kit.add(box0, steel, x, g - 1, z + sd * 1.1, 0.5, top - g + 1, 0.5, 0, 0, 0); kit.add(box0, steel, x, top - 0.4, z, 0.6, 0.5, 5, 0); }
      }
      for (let k = 0; k < n; k++) for (const sd of [-1.9, 1.9]) {
        const [x0, y0, z0] = tops[k], [x1, y1, z1] = tops[k + 1], len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
        kit.add(box, black, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2 + sd, 0.07, 0.07, len, Math.atan2(x1 - x0, z1 - z0), -Math.atan2(y1 - y0, Math.hypot(x1 - x0, z1 - z0)));
      }
      for (const sd of [-1.9, 1.9]) {
        const car = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.3, 2.2), red); body.position.y = -3.4; body.castShadow = true;
        const band = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.8, 2.25), white); band.position.y = -3.0;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.4, 0.14), steel); arm.position.y = -1.2;
        car.add(body, band, arm); group.add(car); cars.push({ car, sd, tops });
      }
    }
    // ---- wind on the ridge, drawn as streaks of blown snow that cross the road while a gust is on
    let streaks = null;
    if (T.windRun) {
      const NS = 90;
      streaks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xdfe8f0, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }), NS);
      streaks.frustumCulled = false; group.add(streaks);
      streaks.userData.seed = Array.from({ length: NS }, (_, k) => [((k * 0.618) % 1), ((k * 0.377) % 1), 0.5 + ((k * 0.71) % 1)]);
    }
    // ---- the mill by the pond: its wheel turns in the water on the far bank from the road
    let wheel = null;
    if (world.def.pond) {
      const p = world.def.pond, wx = p.x + p.rx * 1.02, wz = p.z + 1.5;
      wheel = new THREE.Group(); wheel.position.set(wx, POND_Y + 1.5, wz);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.14, 6, 20), woodDark); rim.rotation.y = Math.PI / 2;
      const rim2 = rim.clone(); rim.position.x = -0.55; rim2.position.x = 0.55; wheel.add(rim, rim2);
      for (let b = 0; b < 10; b++) { const a = (b / 10) * Math.PI * 2, pad = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.7), wood); pad.position.set(0, Math.cos(a) * 2.5, Math.sin(a) * 2.5); pad.rotation.x = a; wheel.add(pad); const sp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.5, 0.1), woodDark); sp.position.set(0, Math.cos(a) * 1.25, Math.sin(a) * 1.25); sp.rotation.x = a; wheel.add(sp); }
      wheel.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      group.add(wheel);
      kit.add(box0, stone, wx + 2.1, POND_Y - 1.5, wz, 2.2, 4.6, 5, 0);          // the wheel pit wall the axle sits on
    }
    // ---- the corduroy road: a rough log kerb along both edges, and marker posts at each rise
    for (const [a, b] of runsOf('corduroy')) for (let i = a; i <= b; i++) for (const side of [-1, 1]) {
      const p = T.pos(i * T.STEP, side * (T.hw[i] + 0.25));
      kit.add(cyl0, woodDark, p.x, T.py[i] - 0.05, p.z, 0.2, T.STEP + 0.1, 0.2, yawAt(i), Math.PI / 2);
      if ((i - a) % 7 === 3) kit.add(cyl0, wood, p.x, T.py[i] - 1, p.z, 0.13, 2.4, 0.13);
    }
    // a small jetty and a boat on the tarn
    kit.add(box0, wood, TARN.x + TARN.rx * 0.82, TARN.y - 0.6, TARN.z - 4, 12, 0.9, 2.2, 0.3);
    kit.add(box0, woodDark, TARN.x + 6, TARN.y - 0.2, TARN.z + 6, 1.5, 0.6, 4.2, 1.1);
    kit.build(group);
    scene.add(group);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    group.userData.tick = (time, raceTime) => {
      for (const { car, sd, tops } of cars) {
        // up one cable and down the other, a little faster than walking
        const n = tops.length - 1; let u = ((time * 0.012 + (sd > 0 ? 0.5 : 0)) % 1) * 2; if (u > 1) u = 2 - u; if (sd < 0) u = 1 - u;
        const f = clamp(u * n, 0, n - 0.0001), k = Math.floor(f), t = f - k;
        car.position.set(lerp(tops[k][0], tops[k + 1][0], t), lerp(tops[k][1], tops[k + 1][1], t), lerp(tops[k][2], tops[k + 1][2], t) + sd);
        car.rotation.y = Math.atan2(tops[k + 1][0] - tops[k][0], tops[k + 1][2] - tops[k][2]) + Math.PI / 2;
      }
      if (wheel) wheel.rotation.x = time * 0.5;
      if (streaks) {
        const gust = world.def.gust(raceTime), [i0, i1] = T.windRun, seeds = streaks.userData.seed;
        seeds.forEach((sd, k) => {
          const i = Math.round(lerp(i0, i1, sd[0])), span = 60, lat = ((sd[1] * span + time * 26 * sd[2]) % span) - span / 2;
          const p = T.pos(i * T.STEP, lat), y = Math.max(T.py[i], world.terrainHeight(p.x, p.z)) + 0.6 + sd[2] * 2.2;
          e.set(0, Math.atan2(T.tx[i], T.tz[i]) + Math.PI / 2, 0); q.setFromEuler(e);
          const on = gust * (0.35 + sd[2] * 0.5);
          sc.set(on > 0.03 ? 3 + 5 * on : 0.0001, on > 0.03 ? 0.06 : 0.0001, 1); v.set(p.x, y, p.z); m4.compose(v, q, sc); streaks.setMatrixAt(k, m4);
        });
        streaks.instanceMatrix.needsUpdate = true;
      }
    };
    return group;
  },

  scenery(ctx) {
    const { put, ground, slopeAt, R, pick, world, T, group } = ctx, { N } = T;
    const PINES = ['medieval_35', 'medieval_36', 'nature_48', 'nature_51', 'nature_54'];
    const SNOWY = ['nature_50', 'nature_53', 'nature_56'];
    const ROUND = ['nature_01', 'nature_02', 'nature_64', 'village_22'];
    const ROCKS = ['nature_44', 'nature_45'];
    const FLOWERS = ['nature_11', 'nature_13', 'nature_15', 'nature_23', 'nature_17', 'nature_19', 'nature_21'];
    const FAR = [];
    const wet = (x, z) => { let best = 1e9; for (let k = 0; k < BECK.length - 1; k++) { const [ax, az] = BECK[k], [bx, bz] = BECK[k + 1], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1); best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t)); } const pp = world.def.pond; return best < 9 || Math.hypot((x - TARN.x) / TARN.rx, (z - TARN.z) / TARN.rz) < 1.15 || (pp && Math.hypot((x - pp.x) / pp.rx, (z - pp.z) / pp.rz) < 1.5); };
    // forest: thick on the mountain's lower slopes, thinning to snowy pines, none on the snowfields
    for (let k = 0; k < 30000; k++) {
      const x = world.ORG + R() * world.SIZE, z = world.ORGZ + R() * world.SIZE, h = ground(x, z);
      if (h < TARN.y + 1 || h > 150) continue;
      const d = world.distToRoad(x, z);
      if (d < 12 || slopeAt(x, z) > 1.0 || wet(x, z)) continue;
      if (d < 26 && h > 64) continue;          // the summit road keeps its view
      const line = snowLine(x, z), dens = forestNoise(x, z) + smoothstep(20, 50, h) * 0.16 - smoothstep(line - 4, line + 16, h) * 0.5;
      if (dens < 0.47 + R() * 0.1) continue;
      const snowy = h > line - 6 + R() * 8, hgt = 9 + R() * 8;
      if (d > 110) FAR.push([x, h - 0.3, z, hgt * 1.2, snowy ? 1 : 0, R()]);
      else put(snowy ? pick(SNOWY) : pick(PINES), x, h - 0.3, z, R() * 6.28, hgt);
    }
    farTrees(group, FAR);
    // meadow trees on the valley floor
    for (let k = 0; k < 4000; k++) {
      const x = world.ORG + R() * world.SIZE, z = world.ORGZ + R() * world.SIZE, h = ground(x, z);
      if (h < TARN.y + 1 || h > 30 || world.distToRoad(x, z) < 14 || slopeAt(x, z) > 0.4 || R() > 0.1 || wet(x, z)) continue;
      put(pick(ROUND), x, h - 0.2, z, R() * 6.28, 6 + R() * 4);
    }
    // rocks: on steep ground, on the banks between the hairpin legs, and along the beck
    for (let k = 0; k < 16000; k++) {
      const x = world.ORG + R() * world.SIZE, z = world.ORGZ + R() * world.SIZE, h = ground(x, z), d = world.distToRoad(x, z), sl = slopeAt(x, z);
      if (d < 8.5 || d > 170) continue;
      if ((sl > 0.6 && R() < 0.1) || (d < 22 && h > 22 && R() < 0.1)) put(pick(ROCKS), x, h - 0.5, z, R() * 6.28, 1.0 + R() * R() * 3.2);
    }
    for (let t = 0.2; t < BECK.length - 1.2; t += 0.035) {
      const [bx, bz] = beckPoint(t), a = R() * 6.28, rr = 4 + R() * 5, x = bx + Math.cos(a) * rr, z = bz + Math.sin(a) * rr;
      if (world.distToRoad(x, z) > 9) put(pick(ROCKS), x, ground(x, z) - 0.3, z, R() * 6.28, 0.7 + R() * 1.6);
    }
    // grass, flowers and bushes along the open road, thick with flowers in the valley
    for (let i = 0; i < N; i++) for (const side of [-1, 1]) {
      if ((side < 0 ? T.wallL[i] : T.wallR[i]) > 0 || T.bridge[i]) continue;
      const tg = tagOf(T, i); if (tg === 'summit' || tg === 'ridge') continue;
      for (let rep = 0; rep < 2; rep++) {
        const p = T.pos(i * T.STEP + R() * 2, side * (T.hw[i] + 3.6 + R() * R() * 22)), h = ground(p.x, p.z);
        if (world.distToRoad(p.x, p.z) < T.hw[i] + 3 || h < TARN.y + 0.5) continue;
        const roll = R();
        if (roll < 0.36) put(pick(['village_09', 'village_10']), p.x, h - 0.05, p.z, R() * 6.28, 0.5 + R() * 0.5);
        else if (roll < 0.62) put(pick(FLOWERS), p.x, h - 0.05, p.z, R() * 6.28, 0.8 + R() * 0.6);
        else if (roll < 0.7) put(pick(['nature_07', 'nature_08']), p.x, h - 0.15, p.z, R() * 6.28, 1.1 + R());
      }
    }
    // the village along the start straight and the first bend
    const spots = [];
    for (let i = 0; i < N; i++) if (tagOf(T, i) === 'village' && i % 9 === 0) spots.push(i);
    spots.forEach((i, k) => {
      for (const side of k % 2 ? [1] : [-1, 1]) {
        const p = T.pos(i * T.STEP, side * (T.hw[i] + 13 + R() * 9)), h = ground(p.x, p.z);
        if (world.distToRoad(p.x, p.z) > T.hw[i] + 10) put('house', p.x, h - 0.2, p.z, Math.atan2(p.dx, p.dz) + (side > 0 ? Math.PI : 0) + (R() - 0.5) * 0.4, 9 + R() * 2.5);
      }
    });
    for (let s = -90; s <= 90; s += 30) for (const side of [-1, 1]) {
      const p = T.pos(((s % T.length) + T.length) % T.length, side * (T.hw[0] + 3.4));
      put('medieval_32', p.x, ground(p.x, p.z) - 0.05, p.z, Math.atan2(p.dx, p.dz) + (side > 0 ? Math.PI / 2 : -Math.PI / 2), 4.2);
    }
    const dress = [['well', 14, 1, 9, 3.6], ['village_06', -40, -1, 8, 2.2], ['village_00', 30, 1, 6.5, 1.9], ['medieval_17', 66, -1, 7, 1.7], ['medieval_25', -70, 1, 8, 2.0], ['medieval_26', -66, 1, 10, 1.6], ['medieval_06', -12, -1, 6.5, 1.3]];
    for (const [name, s, side, off, hgt] of dress) { const p = T.pos(((s % T.length) + T.length) % T.length, side * (T.hw[0] + off)); put(name, p.x, ground(p.x, p.z) - 0.05, p.z, R() * 6.28, hgt); }
    // hay barns up on the meadows, and the hospice with its outbuilding at the summit
    for (let k = 0, n = 0; k < 3000 && n < 9; k++) {
      const x = world.ORG + 300 + R() * 800, z = world.ORGZ + 300 + R() * 800, h = ground(x, z), d = world.distToRoad(x, z);
      if (h < 12 || h > 50 || d < 30 || d > 120 || slopeAt(x, z) > 0.3 || forestNoise(x, z) > 0.5 || wet(x, z)) continue;
      n++; put('house', x, h - 0.3, z, R() * 6.28, 6.5 + R() * 1.5); put('medieval_25', x + 6, ground(x + 6, z + 3) - 0.1, z + 3, R() * 6, 1.8);
    }
    for (let i = 0; i < N; i++) if (tagOf(T, i) === 'summit') {
      const p = T.pos((i + 8) * T.STEP, -(T.hw[i] + 17)), q = T.pos((i + 15) * T.STEP, -(T.hw[i] + 15));
      put('house', p.x, ground(p.x, p.z) - 0.2, p.z, Math.atan2(p.dx, p.dz), 10.5);
      put('house', q.x, ground(q.x, q.z) - 0.2, q.z, Math.atan2(q.dx, q.dz) + 0.3, 7);
      break;
    }
    // the farm: a barn and a byre back from the road, a fence along both sides with gaps where the cows cross, hay and a cart
    if (T.farm && T.farm.length) {
      const fa = T.farm, mid = fa[Math.floor(fa.length / 2)], gates = T.movers.filter((m) => m.cross).map((m) => m.i0);
      for (const [f, side, off, ht] of [[0.3, -1, 24, 11], [0.72, -1, 30, 8.5], [0.5, 1, 34, 8]]) { const i = fa[Math.round(f * (fa.length - 1))], p = T.pos(i * T.STEP, side * (T.hw[i] + off)); put('house', p.x, ground(p.x, p.z) - 0.2, p.z, Math.atan2(p.dx, p.dz) + (side > 0 ? Math.PI : 0), ht); }
      for (let i = fa[0] - 4; i <= fa[fa.length - 1] + 4; i += 2) for (const side of [-1, 1]) {
        if (gates.some((g) => Math.abs(g - i) < 3)) continue;
        const p = T.pos((i + 1) * T.STEP, side * (T.hw[mid] + 2.4));
        put('medieval_13', p.x, ground(p.x, p.z) - 0.05, p.z, Math.atan2(-p.dz, p.dx), 1.1);
      }
      for (const [f, side, off, name, ht] of [[0.15, -1, 9, 'medieval_25', 2.1], [0.2, -1, 11, 'medieval_26', 1.7], [0.6, -1, 10, 'village_06', 2.2], [0.85, 1, 9, 'medieval_25', 2.0], [0.4, 1, 12, 'medieval_09', 1.1], [0.42, 1, 13.5, 'medieval_12', 1.1]]) { const i = fa[Math.round(f * (fa.length - 1))], p = T.pos(i * T.STEP, side * (T.hw[i] + off)); put(name, p.x, ground(p.x, p.z) - 0.05, p.z, R() * 6.28, ht); }
    }
    // the mill house beside its wheel, and reeds round the pond and in the bog
    if (world.def.pond) {
      const p = world.def.pond, hx = p.x + p.rx + 8.5, hz = p.z + 1.5;
      put('house', hx, ground(hx, hz) - 0.2, hz, -Math.PI / 2, 9.5);
      for (let k = 0; k < 60; k++) { const a = R() * 6.28, x = p.x + Math.cos(a) * p.rx * (1.08 + R() * 0.25), z = p.z + Math.sin(a) * p.rz * (1.08 + R() * 0.25); if (world.distToRoad(x, z) > 8.5) put(pick(['village_09', 'village_10', 'village_11', 'nature_29']), x, ground(x, z) - 0.1, z, R() * 6.28, 0.8 + R() * 1.0); }
    }
    for (let i = 0; i < N; i++) if (tagOf(T, i) === 'corduroy') for (let rep = 0; rep < 3; rep++) {
      const side = R() < 0.5 ? -1 : 1, p = T.pos(i * T.STEP + R() * 2, side * (T.hw[i] + 1.5 + R() * 22));
      put(pick(['village_09', 'village_10', 'village_11', 'nature_29', 'nature_31', 'nature_33']), p.x, ground(p.x, p.z) - 0.1, p.z, R() * 6.28, 0.7 + R() * 1.2);
    }
    // fences on the outside of the valley-floor corners
    let run = 0;
    for (let i = 0; i < N; i++) {
      const s = i * T.STEP; if (s < run) continue;
      const tg = tagOf(T, i); if (tg !== 'floor' && tg !== 'valley' && tg !== 'village') continue;
      const outer = T.curv[i] > 0.0085 ? -1 : T.curv[i] < -0.0085 ? 1 : 0; if (!outer) continue;
      const p = T.pos(s + 2.2, outer * (T.hw[i] + 2.2));
      put('medieval_13', p.x, ground(p.x, p.z) - 0.05, p.z, Math.atan2(-p.dz, p.dx), 1.05);
      run = s + 4.4;
    }
    void smoothstep;
  },

  // flags strung across the road at the summit and over the start
  signs(world, group) {
    const T = world.track;
    const colours = [0xe9483b, 0xf6c343, 0x3aa0e8, 0x59c36a, 0xffffff];
    const flag = new THREE.BufferGeometry();
    flag.setAttribute('position', new THREE.Float32BufferAttribute([-0.45, 0, 0, 0.45, 0, 0, 0, -1.0, 0], 3)); flag.computeVertexNormals();
    const spots = [], posts = [];
    const lines = [-60, -30, 30];
    for (let i = 0; i < T.N; i++) if (tagOf(T, i) === 'summit') { lines.push((i + 4) * T.STEP, (i + 4) * T.STEP + 16, (i + 4) * T.STEP + 32); break; }
    for (const s of lines) {
      const p = T.pos(((s % T.length) + T.length) % T.length, 0), hw = T.hw[p.i];
      for (let k = 0; k <= 20; k++) {
        const u = k / 20, lat = lerp(-hw - 3, hw + 3, u), sag = 1.4 * (1 - Math.pow(2 * u - 1, 2));
        spots.push([p.x - p.dz * lat, p.y + 8.6 - sag, p.z + p.dx * lat, Math.atan2(p.dx, p.dz), k]);
      }
      for (const side of [-1, 1]) posts.push([p.x - p.dz * side * (hw + 3), p.y, p.z + p.dx * side * (hw + 3)]);
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    colours.forEach((col, ci) => {
      const mine = spots.filter((sp) => sp[4] % colours.length === ci);
      const im = new THREE.InstancedMesh(flag, new THREE.MeshStandardMaterial({ color: col, side: THREE.DoubleSide, roughness: 0.8 }), mine.length);
      mine.forEach((sp, k) => { q.setFromAxisAngle(up, sp[3]); m4.compose(new THREE.Vector3(sp[0], sp[1], sp[2]), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(k, m4); });
      group.add(im);
    });
    const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 9.4, 0.18), new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.9 }), posts.length);
    posts.forEach((p, k) => { m4.makeTranslation(p[0], Math.min(p[1], world.terrainHeight(p[0], p[2])) + 4.2, p[2]); pm.setMatrixAt(k, m4); });
    pm.castShadow = true; group.add(pm);
  },
};

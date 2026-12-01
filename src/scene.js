// Drawing a track: ground, road, walls, bridge and sky. What is only true of one track is in src/looks/.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './noise.js';

const C = (hex) => new THREE.Color(hex);
const DIRT = C(0xc8a873);

export function makeTerrain(world, look) {
  const { G, CELL, ORG, hgt, roadDist } = world, w = G + 1;
  const pos = new Float32Array(w * w * 3), col = new Float32Array(w * w * 3);
  const c = new THREE.Color();
  for (let gz = 0; gz <= G; gz++) {
    for (let gx = 0; gx <= G; gx++) {
      const i = gz * w + gx, x = ORG + gx * CELL, z = world.ORGZ + gz * CELL, h = hgt[i];
      pos[i * 3] = x; pos[i * 3 + 1] = h; pos[i * 3 + 2] = z;
      const hx = (hgt[gz * w + Math.min(G, gx + 1)] - hgt[gz * w + Math.max(0, gx - 1)]) / (2 * CELL);
      const hz = (hgt[Math.min(G, gz + 1) * w + gx] - hgt[Math.max(0, gz - 1) * w + gx]) / (2 * CELL);
      const sl = Math.hypot(hx, hz);
      look.terrainColour(c, x, z, h, sl, roadDist[i], world, i);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
  }
  const idx = new Uint32Array(G * G * 6);
  let k = 0;
  for (let gz = 0; gz < G; gz++) for (let gx = 0; gx < G; gx++) {
    const a = gz * w + gx, b = a + 1, d = a + w, e = d + 1;
    idx[k++] = a; idx[k++] = d; idx[k++] = b; idx[k++] = b; idx[k++] = d; idx[k++] = e;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, flatShading: true }));
  mesh.receiveShadow = true;
  return mesh;
}

export function canvasTexture(w, h, draw, repeatY = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = repeatY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  return tex;
}
export function speckle(g, w, h, n, colours, size = 2) {
  let s = 7;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < n; i++) { g.fillStyle = colours[Math.floor(r() * colours.length)]; g.fillRect(r() * w, r() * h, size, size); }
}

// Road surfaces, each a small drawn texture laid along the road at its 16 m width.
function surfaceTextures() {
  const R = (seed) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
  const setts = (base, tones, rows, seed, wMin = 16, wVar = 10) => canvasTexture(256, 512, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const r = R(seed), rh = h / rows;
    for (let y = 0; y < rows; y++) {
      let x = (y % 2) * -10;
      while (x < w) { const sw = wMin + r() * wVar; g.fillStyle = tones[Math.floor(r() * tones.length)]; g.beginPath(); g.roundRect(x + 1.5, y * rh + 1.5, sw - 3, rh - 3, 4); g.fill(); x += sw; }
    }
    speckle(g, w, h, 900, ['rgba(60,55,50,0.22)', 'rgba(255,255,255,0.12)']);
  });
  return {
    asphalt: canvasTexture(256, 512, (g, w, h) => {
      g.fillStyle = '#8f8b84'; g.fillRect(0, 0, w, h);
      speckle(g, w, h, 2600, ['#868279', '#98948c', '#7f7b74', '#a09c93']);
      g.fillStyle = '#f4ecd2'; g.fillRect(w * 0.035, 0, w * 0.022, h); g.fillRect(w * 0.943, 0, w * 0.022, h);
      g.fillRect(w * 0.494, 0, w * 0.012, h * 0.25); g.fillRect(w * 0.494, h * 0.5, w * 0.012, h * 0.25);
    }),
    // paving: rows of rounded setts in warm greys
    cobble: setts('#7d766d', ['#a49c90', '#b0a89b', '#978f84', '#bab2a4', '#a8a093', '#9c9488'], 32, 5),
    // big pale flagstones for the courtyard
    flags: setts('#8f8672', ['#d8cdb0', '#cfc4a6', '#e0d6ba', '#c6bb9d', '#d3c8aa'], 12, 9, 44, 34),
    // the causeway: broad worn slabs, darker and wetter
    slab: setts('#5f6a66', ['#9aa39b', '#8d978f', '#a6aea5', '#838d86', '#97a098'], 10, 13, 50, 40),
    dirt: canvasTexture(256, 512, (g, w, h) => {
      // packed earth with two worn tracks and a few stones
      g.fillStyle = '#c4a674'; g.fillRect(0, 0, w, h);
      speckle(g, w, h, 2400, ['#b8996a', '#cfb283', '#ad8f60', '#d6bb8d']);
      g.fillStyle = 'rgba(120,95,60,0.18)'; g.fillRect(w * 0.22, 0, w * 0.12, h); g.fillRect(w * 0.66, 0, w * 0.12, h);
      speckle(g, w, h, 140, ['#9b968c', '#b2ada3'], 4);
    }),
    planks: canvasTexture(256, 512, (g, w, h) => {
      const browns = ['#b98952', '#a87a47', '#c2935c', '#9d6f3f', '#b08150'];
      for (let p = 0; p < 16; p++) { g.fillStyle = browns[(p * 7) % 5]; g.fillRect(0, (p * h) / 16, w, h / 16 - 2); g.fillStyle = '#5d3f22'; g.fillRect(0, ((p + 1) * h) / 16 - 2, w, 2); }
      g.fillStyle = '#6b4a2a'; g.fillRect(0, 0, w * 0.03, h); g.fillRect(w * 0.97, 0, w * 0.03, h);
    }),
    // packed snow: white with blue-grey ruts and a few tyre-dark streaks where it is worn to ice
    snow: canvasTexture(256, 512, (g, w, h) => {
      g.fillStyle = '#dde6ee'; g.fillRect(0, 0, w, h);          // kept off pure white: a whole screen of it would glare
      speckle(g, w, h, 1800, ['#d2dde7', '#e6edf3', '#cbd8e3'], 3);
      const r = R(21);
      for (let k = 0; k < 26; k++) { g.fillStyle = `rgba(150,180,205,${0.12 + r() * 0.16})`; const x = w * (0.12 + r() * 0.76); g.fillRect(x, r() * h, 5 + r() * 9, 60 + r() * 160); }
      g.fillStyle = 'rgba(120,160,190,0.22)'; g.fillRect(w * 0.24, 0, w * 0.1, h); g.fillRect(w * 0.66, 0, w * 0.1, h);
    }),
  };
}

export function makeRoad(world, look) {
  const T = world.track, { N, STEP, px, py, pz, tx, tz, bank, hw, wallL, wallR } = T;
  const group = new THREE.Group();
  const TEX = surfaceTextures();
  const curbTex = canvasTexture(32, 128, (g, w, h) => {
    g.fillStyle = '#f2efe6'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8402f'; g.fillRect(0, 0, w, h / 2);
  });
  const tiled = { cobble: 1, flags: 1, slab: 1, dirt: 0, snow: 0, asphalt: 0, planks: 0 };      // tiled ones keep their stone size on a narrow road
  for (const k in tiled) if (tiled[k]) TEX[k].wrapS = THREE.RepeatWrapping;
  const mats = {};
  const matFor = (name) => mats[name] || (mats[name] = new THREE.MeshStandardMaterial({ map: TEX[name], roughness: name === 'snow' ? 0.6 : 0.9, metalness: 0, side: THREE.DoubleSide }));
  function ribbon(from, to, name) {      // samples from..to (to may run past N)
    const P = [], U = [], I = [];
    for (let k = from; k <= to; k++) {
      const i = ((k % N) + N) % N, h = hw[i];
      for (const u of [0, 0.5, 1]) {
        const lat = lerp(-h, h, u);
        P.push(px[i] - tz[i] * lat, py[i] - lat * bank[i] + 0.02, pz[i] + tx[i] * lat);
        U.push(tiled[name] ? 0.5 + lat / 16 : u, (k * STEP) / 16);
      }
      if (k < to) { const a = (k - from) * 3; I.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    geo.setIndex(I); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, matFor(name));
    m.receiveShadow = true;
    return m;
  }
  // which surface each sample has: the look may say; otherwise planks on a bridge and the look's road elsewhere
  const kindAt = (i) => (look.surfaceAt && look.surfaceAt(T, i)) || (T.bridge[i] ? 'planks' : look.road || 'asphalt');
  const runs = [];
  { let start = 0; for (let i = 1; i <= N; i++) if (i === N || kindAt(i) !== kindAt(start)) { runs.push([start, i, kindAt(start)]); start = i; } }
  if (runs.length > 1 && runs[0][2] === runs[runs.length - 1][2]) { const last = runs.pop(); runs[0][0] = last[0] - N; }
  for (const [a, b, kind] of runs) group.add(ribbon(a - (T.bridge[((a % N) + N) % N] ? 1 : 0), b, kind));

  // verges: a strip of packed earth each side, falling away to the grass (not where there is a wall or a drop)
  if (look.verge !== false) {
    const P = [], Cc = [], I = [];
    const dirt = DIRT, edge = C(0xb9c06a);
    let v = 0;
    for (const side of [-1, 1]) {
      const base = v, wall = side < 0 ? wallL : wallR;
      const skip = (i) => T.bridge[i] || wall[i] > 0 || T.drop[i];
      for (let k = 0; k <= N; k++) {
        const i = k % N;
        if (skip(i)) { P.push(0, -50, 0, 0, -50, 0); } else {
          const l0 = side * hw[i], l1 = side * (hw[i] + 3.2);
          P.push(px[i] - tz[i] * l0, py[i] - l0 * bank[i] + 0.015, pz[i] + tx[i] * l0, px[i] - tz[i] * l1, py[i] - l1 * bank[i] - 0.45, pz[i] + tx[i] * l1);
        }
        Cc.push(dirt.r, dirt.g, dirt.b, edge.r, edge.g, edge.b);
        if (k < N && !skip(i) && !skip((i + 1) % N)) { const a = base + k * 2; if (side < 0) I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
        v += 2;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
    geo.setIndex(I); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
    m.receiveShadow = true; group.add(m);
  }
  // red and white kerbs through the corners
  if (look.kerbs !== false) {
    const P = [], U = [], I = [];
    let v = 0;
    for (const side of [-1, 1]) {
      const wall = side < 0 ? wallL : wallR;
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        if (Math.abs(T.curv[i]) < 0.0085 || T.bridge[i] || T.bridge[j] || T.ford[i] || wall[i] > 0 || wall[j] > 0 || kindAt(i) !== 'asphalt') continue;
        for (const q of [i, j]) {
          const l0 = side * (hw[q] - 0.1), l1 = side * (hw[q] + 1.3);
          P.push(px[q] - tz[q] * l0, py[q] - l0 * bank[q] + 0.05, pz[q] + tx[q] * l0, px[q] - tz[q] * l1, py[q] - l1 * bank[q] + 0.13, pz[q] + tx[q] * l1);
          U.push(0, (q === i ? i : i + 1) * STEP / 4, 1, (q === i ? i : i + 1) * STEP / 4);
        }
        if (side < 0) I.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); else I.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        v += 4;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    geo.setIndex(I); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.8, side: THREE.DoubleSide }));
    m.receiveShadow = true; group.add(m);
  }
  return group;
}

// A drawn wall of blocks: rows of stones of uneven width, each a little different in tone, with soft shading on each block.
export function blockTexture(tones, mortar, seed = 9, rows = 6, wMin = 34, wVar = 26, round = 2) {
  const tex = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = mortar; g.fillRect(0, 0, w, h);
    let s = seed; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const rh = h / rows;
    for (let y = 0; y < rows; y++) {
      let x = (y % 2) * -24 - r() * 8;
      while (x < w) {
        const bw = wMin + r() * wVar;
        g.fillStyle = tones[Math.floor(r() * tones.length)];
        g.beginPath(); g.roundRect(x + 2, y * rh + 2, bw - 4, rh - 4, round); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.13)'; g.fillRect(x + 3, y * rh + 3, bw - 6, 3);          // light on the top edge
        g.fillStyle = 'rgba(40,34,28,0.13)'; g.fillRect(x + 3, (y + 1) * rh - 6, bw - 6, 3);      // shade under it
        x += bw;
      }
    }
    for (let k = 0; k < 500; k++) { g.fillStyle = r() < 0.5 ? 'rgba(60,52,44,0.10)' : 'rgba(255,255,255,0.08)'; g.fillRect(r() * w, r() * h, 2 + r() * 3, 2); }
  });
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}
export function rockTexture(base = '#9d978d', bands = ['#8b857b', '#aaa398', '#b5aea2', '#948e84'], seed = 13) {
  const tex = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    let s = seed; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let k = 0; k < 70; k++) { const y = r() * h; g.fillStyle = bands[k % bands.length]; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 32) g.lineTo(x, y + (r() - 0.5) * 7); g.lineTo(w, y + 5 + r() * 12); g.lineTo(0, y + 5 + r() * 12); g.fill(); }
    for (let k = 0; k < 26; k++) { g.strokeStyle = 'rgba(50,44,40,0.35)'; g.lineWidth = 1.5; const x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 26, y + 20 + r() * 40); g.stroke(); }
    for (let k = 0; k < 400; k++) { g.fillStyle = r() < 0.5 ? 'rgba(60,55,50,0.2)' : 'rgba(255,255,255,0.13)'; g.fillRect(r() * w, r() * h, 2 + r() * 5, 2); }
  });
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

// Walls along the road's edges. T.wallL/R give the height, T.styleL/R how it is built:
//   0 castle stone (battlements when 2.5 m or taller)   1 cut rock (its top follows the land behind)   2 dry-stone
//   3 nothing drawn (something else stands there)        4 parapet with battlements                      5 stone holding a bank up (top follows the land)
// Faces are darker at the foot and paler at the top, so a long wall does not read as one flat sheet.
export function makeWalls(world, look) {
  const T = world.track, { N, px, py, pz, tx, tz, bank, hw } = T;
  const group = new THREE.Group();
  const W = look.walls || {};
  const stoneTex = blockTexture(W.stones || ['#c9c1b3', '#bdb5a6', '#d3cbbd', '#b5ad9f', '#c4bcae'], W.mortar || '#8c857b');
  const dryTex = blockTexture(W.dry || ['#a9a297', '#9a9388', '#b6afa3', '#8f887e', '#a39c90', '#beb7ab'], W.dryGap || '#5f5a53', 4, 9, 18, 22, 5);
  const rockTex = rockTexture(W.rock, W.rockBands);
  const mk = (map, flat) => new THREE.MeshStandardMaterial({ map, roughness: 0.95, side: THREE.DoubleSide, vertexColors: true, flatShading: !!flat });
  const mats = { stone: mk(stoneTex), dry: mk(dryTex), rock: mk(rockTex, true) };
  const sets = { stone: { P: [], U: [], I: [], C: [] }, dry: { P: [], U: [], I: [], C: [] }, rock: { P: [], U: [], I: [], C: [] } };
  const merlons = [], piers = [];
  const hash = (i, k) => { let h = Math.imul(i * 4 + k, 374761393); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const foot = W.footTint || [0.62, 0.68, 0.6], cap = W.capTint || [1.08, 1.06, 1.0];
  for (const side of [-1, 1]) {
    const wall = side < 0 ? T.wallL : T.wallR, style = side < 0 ? T.styleL : T.styleR;
    let along = 0, lastMerlon = -10, lastPier = -10;
    const has = (i) => wall[i] > 0 && style[i] !== 3 && !T.bridge[i];
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      along += T.STEP;
      if (!has(i) || !has(j)) continue;
      const st = style[i], kind = st === 1 ? 'rock' : st === 2 ? 'dry' : 'stone';
      const { P, U, I, C } = sets[kind];
      const TH = kind === 'dry' ? 0.75 : 1.1;
      const quad = [];
      for (const q of [i, j]) {
        const lIn = side * hw[q], lOut = side * (hw[q] + TH);
        const eY = py[q] - lIn * bank[q];
        let top = eY + wall[q], jut = 0;
        if (style[q] === 1 || style[q] === 5) {
          // holds the land up: as tall as the ground a few metres behind it, within limits
          const lb = side * (hw[q] + 4), land = world.terrainHeight(px[q] - tz[q] * lb, pz[q] + tx[q] * lb);
          top = clamp(land + 0.3, eY + 1.6, eY + wall[q] + 2.5);
          if (style[q] === 1) { top += (hash(q, 1) - 0.5) * 0.9; jut = hash(q, 2) * 0.5; }
        } else if (style[q] === 2) top += (hash(q, 3) - 0.5) * 0.16;
        const lFar = side * (hw[q] + TH + 5), gOut = Math.min(world.terrainHeight(px[q] - tz[q] * lOut, pz[q] + tx[q] * lOut), world.terrainHeight(px[q] - tz[q] * lFar, pz[q] + tx[q] * lFar));
        const bot = Math.min(eY, gOut) - 1.5, lI = lIn - side * jut;
        quad.push({ xi: px[q] - tz[q] * lI, zi: pz[q] + tx[q] * lI, xo: px[q] - tz[q] * lOut, zo: pz[q] + tx[q] * lOut, eY, top, bot });
      }
      const [A, B] = quad, s0 = (along - T.STEP) / 2.5, s1 = along / 2.5;
      const face = (ax, az, ay0, ay1, bx, bz, by0, by1, c0 = foot, c1 = cap) => {
        const v = P.length / 3;
        P.push(ax, ay0, az, ax, ay1, az, bx, by0, bz, bx, by1, bz);
        U.push(s0, ay0 / 2.5, s0, ay1 / 2.5, s1, by0 / 2.5, s1, by1 / 2.5);
        C.push(...c0, ...c1, ...c0, ...c1);
        I.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      };
      const mid = [0.86, 0.86, 0.82];
      face(A.xi, A.zi, A.eY - 0.3, A.top, B.xi, B.zi, B.eY - 0.3, B.top, mid, cap);       // the road side
      face(A.xo, A.zo, A.bot, A.top, B.xo, B.zo, B.bot, B.top);                           // the far side, down to the land
      { const v = P.length / 3; P.push(A.xi, A.top, A.zi, A.xo, A.top, A.zo, B.xi, B.top, B.zi, B.xo, B.top, B.zo); U.push(0, s0, 0.3, s0, 0, s1, 0.3, s1); C.push(...cap, ...cap, ...cap, ...cap); I.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
      // the ends of a run of wall are closed off
      const prev = (i + N - 1) % N, next = (j + 1) % N;
      if (!has(prev)) { const v = P.length / 3; P.push(A.xi, A.eY - 0.3, A.zi, A.xi, A.top, A.zi, A.xo, A.bot, A.zo, A.xo, A.top, A.zo); U.push(0, 0, 0, 1, 0.4, 0, 0.4, 1); C.push(...mid, ...cap, ...foot, ...cap); I.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
      if (!has(next)) { const v = P.length / 3; P.push(B.xi, B.eY - 0.3, B.zi, B.xi, B.top, B.zi, B.xo, B.bot, B.zo, B.xo, B.top, B.zo); U.push(0, 0, 0, 1, 0.4, 0, 0.4, 1); C.push(...mid, ...cap, ...foot, ...cap); I.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
      if (kind !== 'stone') continue;
      const yaw = Math.atan2(tx[i], tz[i]), cx = (A.xi + A.xo) / 2, cz = (A.zi + A.zo) / 2;
      // battlements: on tall castle walls and on parapets marked for them
      if ((st === 4 || (st === 0 && wall[i] >= 2.5)) && along - lastMerlon >= 2.5) {
        lastMerlon = along;
        merlons.push({ x: cx, z: cz, y: A.top + 0.45, yaw, sy: 0.9 });
      }
      // a pier against the road side of a tall wall every so often
      if ((st === 0 || st === 5) && A.top - A.eY >= 2.5 && along - lastPier >= 13) {
        lastPier = along;
        const h = A.top - A.eY + 0.3, lp = side * (hw[i] - 0.22);
        piers.push({ x: px[i] - tz[i] * lp, z: pz[i] + tx[i] * lp, y: A.eY - 0.3 + h / 2 - 0.2, yaw, sy: h - 0.4 });
      }
    }
  }
  for (const kind in sets) {
    const set = sets[kind];
    if (!set.I.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(set.P, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(set.U, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(set.C, 3));
    geo.setIndex(set.I); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mats[kind]); m.castShadow = true; m.receiveShadow = true; group.add(m);
  }
  const plain = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.95 });
  const inst = (list, sx, sz) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), plain, list.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    list.forEach((b, k) => { q.setFromAxisAngle(up, b.yaw); m4.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(sx, b.sy, sz)); im.setMatrixAt(k, m4); });
    im.castShadow = true; im.receiveShadow = true; group.add(im);
  };
  inst(merlons, 1.2, 1.3); inst(piers, 0.55, 1.5);
  return group;
}

// Surface patches drawn on the road: springboards (a raised plank ramp with painted chevrons), standing water, mud.
export function makePatches(world) {
  const T = world.track, { N, STEP, px, py, pz, tx, tz, bank } = T, group = new THREE.Group();
  const boards = canvasTexture(128, 128, (g, w, h) => {
    const browns = ['#d9a964', '#cf9d58', '#e0b26e', '#c89450'];
    for (let p = 0; p < 4; p++) { g.fillStyle = browns[p]; g.fillRect(0, (p * h) / 4, w, h / 4 - 2); g.fillStyle = '#7a5530'; g.fillRect(0, ((p + 1) * h) / 4 - 2, w, 2); }
    g.fillStyle = '#e9483b'; for (const x0 of [14, 70]) { g.beginPath(); g.moveTo(x0, h * 0.9); g.lineTo(x0 + 22, h * 0.1); g.lineTo(x0 + 44, h * 0.9); g.lineTo(x0 + 32, h * 0.9); g.lineTo(x0 + 22, h * 0.42); g.lineTo(x0 + 12, h * 0.9); g.fill(); }
  });
  const mats = {
    spring: new THREE.MeshStandardMaterial({ map: boards, roughness: 0.8, side: THREE.DoubleSide }),
    water: new THREE.MeshStandardMaterial({ color: 0x2f8fb4, roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.82 }),
    mud: new THREE.MeshStandardMaterial({ color: 0x6f5334, roughness: 0.55 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x8a5f36, roughness: 0.9 }),
  };
  for (const p of T.patches) {
    if (!mats[p.kind]) continue;
    const P = [], U = [], I = [], n = ((p.i1 - p.i0 + N) % N) + 1, spring = p.kind === 'spring';
    for (let k = 0; k < n; k++) {
      const i = (p.i0 + k) % N, f = k / (n - 1);
      // boards rise a little along their length, like a ramp; water lies just over the road
      const lift = spring ? 0.1 + 0.42 * f : p.kind === 'water' ? 0.07 : 0.04;
      for (const lat of [Math.max(p.lat0, -T.hw[i]), Math.min(p.lat1, T.hw[i])]) P.push(px[i] - tz[i] * lat, py[i] - lat * bank[i] + lift, pz[i] + tx[i] * lat);
      U.push(0, (k * STEP) / 2.2, 1, (k * STEP) / 2.2);
      if (k < n - 1) I.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    geo.setIndex(I); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mats[p.kind]); m.receiveShadow = true; m.castShadow = spring; group.add(m);
    if (spring) {
      // trestles under the boards and a post with a pennant at each side of the high end, so it can be seen from far off
      const iEnd = p.i1 % N, yaw = Math.atan2(tx[iEnd], tz[iEnd]);
      for (let k = 2; k < n; k += 3) {
        const i = (p.i0 + k) % N, f = k / (n - 1), lat = (p.lat0 + p.lat1) / 2, b = new THREE.Mesh(new THREE.BoxGeometry(p.lat1 - p.lat0, 0.1 + 0.42 * f, 0.3), mats.wood);
        b.position.set(px[i] - tz[i] * lat, py[i] + (0.1 + 0.42 * f) / 2, pz[i] + tx[i] * lat); b.rotation.y = Math.atan2(tx[i], tz[i]); group.add(b);
      }
      for (const lat of [p.lat0 - 0.25, p.lat1 + 0.25]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.4, 0.22), mats.wood);
        post.position.set(px[iEnd] - tz[iEnd] * lat, py[iEnd] + 2.2, pz[iEnd] + tx[iEnd] * lat); post.castShadow = true; group.add(post);
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.8), new THREE.MeshStandardMaterial({ color: 0xe9483b, side: THREE.DoubleSide, roughness: 0.8 }));
        flag.position.set(post.position.x - tx[iEnd] * 0.8, py[iEnd] + 3.9, post.position.z - tz[iEnd] * 0.8); flag.rotation.y = yaw + Math.PI / 2; group.add(flag);
      }
    }
  }
  return group;
}

// Decks: paved terraces and the like, drawn as a stone block from the deck's top down into the ground.
export function makeDecks(world, look) {
  const T = world.track, group = new THREE.Group();
  if (!T.decks.length) return group;
  const W = look.walls || {};
  const top = new THREE.MeshStandardMaterial({ map: surfaceTextures().flags, roughness: 0.9 });
  const sideTex = blockTexture(W.stones || ['#c9c1b3', '#bdb5a6', '#d3cbbd'], W.mortar || '#8c857b');
  const side = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.95, vertexColors: true, side: THREE.DoubleSide });
  for (const d of T.decks) {
    // corners: near-left, near-right, far-left, far-right (near = low end of its length)
    const cs = [[-d.hl, -d.hwid, d.y0], [-d.hl, d.hwid, d.y0], [d.hl, -d.hwid, d.y1], [d.hl, d.hwid, d.y1]].map(([a, b, y]) => ({ x: d.x + a * d.ux - b * d.uz, z: d.z + a * d.uz + b * d.ux, y }));
    let low = 1e9; for (const c of cs) low = Math.min(low, world.terrainHeight(c.x, c.z)); low -= 2;
    // the top, in strips about a metre long so it can follow the road's edge
    const n = Math.max(1, Math.round(d.hl * 2)), tp = [], tu = [], ti = [], rim = [[], []];
    for (let k = 0; k <= n; k++) {
      const a = -d.hl + (2 * d.hl * k) / n, y = d.yAt(a);
      [-d.hwid, d.hwid].forEach((b, e) => {
        const x = d.x + a * d.ux - b * d.uz, z = d.z + a * d.uz + b * d.ux;
        tp.push(x, y + 0.03, z); tu.push(e * d.hwid / 8, (k / n) * d.hl / 8); rim[e].push({ x, z, y });
      });
      if (k < n) { const v = k * 2; ti.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); }
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3));
    tg.setAttribute('uv', new THREE.Float32BufferAttribute(tu, 2));
    tg.setIndex(ti); tg.computeVertexNormals();
    if (tg.attributes.normal.getY(0) < 0) { for (let k = 0; k < ti.length; k += 3) [ti[k + 1], ti[k + 2]] = [ti[k + 2], ti[k + 1]]; tg.setIndex(ti); tg.computeVertexNormals(); }
    const tm = new THREE.Mesh(tg, top); tm.receiveShadow = true; group.add(tm);
    const P = [], U = [], C = [], I = [];
    const wallQ = (a, b, len) => { const v = P.length / 3; P.push(a.x, low, a.z, a.x, a.y, a.z, b.x, low, b.z, b.x, b.y, b.z); U.push(0, low / 2.5, 0, a.y / 2.5, len / 2.5, low / 2.5, len / 2.5, b.y / 2.5); C.push(0.62, 0.68, 0.6, 1.05, 1.04, 1, 0.62, 0.68, 0.6, 1.05, 1.04, 1); I.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); };
    wallQ(cs[0], cs[1], d.hwid * 2); wallQ(cs[2], cs[3], d.hwid * 2); for (const r of rim) for (let k = 0; k < n; k++) wallQ(r[k], r[k + 1], (2 * d.hl) / n);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); sg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    sg.setIndex(I); sg.computeVertexNormals();
    const sm = new THREE.Mesh(sg, side); sm.castShadow = true; sm.receiveShadow = true; group.add(sm);
  }
  return group;
}

// Things that move on the road: barrels that roll down it, and animals that walk across it. A small pool of meshes,
// placed every frame from world.moversAt.
function animal(kind) {
  const g = new THREE.Group(), cow = kind === 'cow';
  const coat = new THREE.MeshStandardMaterial({ color: cow ? 0xf2ede2 : 0xf4f0e6, roughness: 0.95, flatShading: true });
  const patch = new THREE.MeshStandardMaterial({ color: cow ? 0x6b4a32 : 0x3a332d, roughness: 0.95 });
  const pale = new THREE.MeshStandardMaterial({ color: 0xe8b9a6, roughness: 0.9 });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  // built facing +z, feet at y = -1 (the mover's centre is one "radius" above the ground), sized for radius 1
  if (cow) {
    add(new THREE.BoxGeometry(0.95, 0.85, 1.9), coat, 0, 0.05, 0);
    add(new THREE.BoxGeometry(0.97, 0.5, 0.7), patch, 0, 0.2, -0.35); add(new THREE.BoxGeometry(0.5, 0.87, 0.5), patch, 0.24, 0.05, 0.5);
    add(new THREE.BoxGeometry(0.5, 0.5, 0.62), coat, 0, 0.32, 1.2); add(new THREE.BoxGeometry(0.4, 0.26, 0.2), pale, 0, 0.22, 1.56);
    for (const sx of [-0.3, 0.3]) add(new THREE.ConeGeometry(0.06, 0.24, 5), pale, sx, 0.68, 1.1);
  } else {
    const wool = new THREE.IcosahedronGeometry(0.62, 1); wool.scale(0.95, 0.85, 1.35);
    add(wool, coat, 0, 0, 0); add(new THREE.BoxGeometry(0.34, 0.36, 0.42), patch, 0, 0.18, 0.92);
  }
  g.userData.legs = [];
  for (const [sx, sz] of [[-0.3, 0.62], [0.3, 0.62], [-0.3, -0.62], [0.3, -0.62]]) {
    const leg = new THREE.Group(); leg.position.set(sx * (cow ? 1 : 0.8), -0.3, sz * (cow ? 1 : 0.75));
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.72, 0.17), cow ? coat : patch); m.position.y = -0.34; m.castShadow = true; leg.add(m);
    g.add(leg); g.userData.legs.push(leg);
  }
  return g;
}
export function makeMovers(world) {
  const T = world.track, group = new THREE.Group();
  if (!T.movers.length) { group.userData.tick = () => {}; return group; }
  const staves = canvasTexture(64, 64, (g, w, h) => {
    const b = ['#a8733f', '#9a6736', '#b47d47', '#8f5f30'];
    for (let k = 0; k < 8; k++) { g.fillStyle = b[k % 4]; g.fillRect(k * 8, 0, 7, h); }
    g.fillStyle = '#4a4744'; g.fillRect(0, 9, w, 6); g.fillRect(0, h - 15, w, 6);
  });
  staves.wrapS = THREE.RepeatWrapping; staves.repeat.set(3, 1);
  const mat = new THREE.MeshStandardMaterial({ map: staves, roughness: 0.8 }), end = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.9 });
  const geo = new THREE.CylinderGeometry(1, 1, 1.9, 14);
  geo.rotateZ(Math.PI / 2);      // lying on its side, axis across the road
  const pool = T.movers.map((m) => {
    const b = m.cross ? animal(m.kind) : new THREE.Mesh(geo, [mat, end, end]);
    if (!m.cross) { b.scale.set(1, m.r, m.r); b.castShadow = true; }
    b.visible = false; group.add(b); return b;
  });
  // staves flying apart where a barrel has just burst
  const bits = T.movers.map((m) => { const g = new THREE.Group(); if (!m.cross) for (let k = 0; k < 7; k++) g.add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.2, 0.3), end)); g.visible = false; group.add(g); return g; });
  let faced = T.movers.map(() => 1);
  group.userData.tick = (time) => {
    const bs = world.moversAt(time);
    bs.forEach((b, k) => {
      const mesh = pool[k], m = T.movers[k];
      mesh.visible = !!b;
      if (b && b.cross) {
        if (b.dir) faced[k] = b.dir;
        // facing the way it walks (across the road); a small hop when a machine has just bumped it
        const jump = m.startled !== undefined && time - m.startled < 0.5 ? Math.sin(((time - m.startled) / 0.5) * Math.PI) * 0.7 : 0;
        mesh.position.set(b.x, b.y + jump, b.z); mesh.scale.setScalar(b.r);
        mesh.rotation.set(0, Math.atan2(-b.dz * faced[k], b.dx * faced[k]), 0);
        const sw = b.dir ? Math.sin(b.step * 7) * 0.5 : 0;
        mesh.userData.legs.forEach((leg, n) => { leg.rotation.x = (n === 0 || n === 3 ? sw : -sw); });
      } else if (b) {
        mesh.position.set(b.x, b.y, b.z);
        mesh.rotation.set(0, 0, 0); mesh.rotateY(Math.atan2(b.dx, b.dz)); mesh.rotateX(-b.roll);
        const grow = Math.min(1, b.age / 0.5); mesh.scale.set(grow, b.r * grow, b.r * grow);
      }
      const burst = m.burst, g = bits[k], dt = burst ? time - burst.t : 9;
      g.visible = dt >= 0 && dt < 0.8;
      if (g.visible) g.children.forEach((sv, n) => { const a = n * 0.9; sv.position.set(burst.x + Math.cos(a) * dt * 5, burst.y + dt * (4 + (n % 3)) - 8 * dt * dt, burst.z + Math.sin(a) * dt * 5); sv.rotation.set(dt * 7 + n, a, dt * 5); });
    });
  };
  return group;
}

export function makeBridge(world) {
  const T = world.track, { N, px, py, pz, tx, tz } = T;
  const group = new THREE.Group();
  if (T.b0 < 0) return group;
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.9 });
  const woodDark = new THREE.MeshStandardMaterial({ color: 0x6b4526, roughness: 0.9 });
  const box = new THREE.BoxGeometry(1, 1, 1);
  const beams = [];           // [centre, length, thickness, height, yaw, pitch, material]
  const add = (x, y, z, sx, sy, sz, yaw = 0, pitch = 0, mat = wood) => beams.push({ x, y, z, sx, sy, sz, yaw, pitch, mat });
  for (const side of [-1, 1]) {
    for (let i = T.b0 - 1; i <= T.b1 + 1; i += 2) {
      const lat = side * (T.hw[i] - 0.25), x = px[i] - tz[i] * lat, z = pz[i] + tx[i] * lat;
      add(x, py[i] + 0.65, z, 0.32, 1.5, 0.32, 0, 0, woodDark);
      if (i + 2 <= T.b1 + 1) {
        const j = i + 2, x2 = px[j] - tz[j] * lat, z2 = pz[j] + tx[j] * lat;
        const len = Math.hypot(x2 - x, z2 - z), yaw = Math.atan2(x2 - x, z2 - z), pitch = Math.atan2(py[j] - py[i], len);
        for (const hgt of [1.25, 0.7]) add((x + x2) / 2, (py[i] + py[j]) / 2 + hgt, (z + z2) / 2, 0.16, 0.2, len, yaw, -pitch);
      }
    }
  }
  // piers down into the gorge, with cross braces
  for (const f of [0.22, 0.5, 0.78]) {
    const i = Math.round(lerp(T.b0, T.b1, f));
    for (const side of [-1, 1]) {
      const lat = side * (T.hw[i] - 1.2), x = px[i] - tz[i] * lat, z = pz[i] + tx[i] * lat, g = world.terrainHeight(x, z) - 1;
      add(x, (py[i] + g) / 2 - 0.2, z, 0.7, py[i] - g, 0.7, T.heading(i), 0, woodDark);
    }
    const g0 = world.terrainHeight(px[i], pz[i]);
    add(px[i], py[i] - 0.5, pz[i], 2 * T.hw[i], 0.5, 0.6, Math.atan2(-tz[i], tx[i]) + Math.PI / 2, 0, woodDark);
    if (py[i] - g0 > 6) add(px[i], py[i] - 4.5, pz[i], 2 * T.hw[i] - 2, 0.35, 0.4, Math.atan2(-tz[i], tx[i]) + Math.PI / 2, 0, wood);
  }
  // broken plank ends at the gap
  for (const [i, tilt] of T.gap.i1 > T.gap.i0 ? [[T.gap.i0, 0.5], [T.gap.i1, -0.45]] : []) {
    for (const lat of [-6, -3.6, -1.6]) {
      const x = px[i] - tz[i] * lat, z = pz[i] + tx[i] * lat;
      add(x, py[i] - 0.25, z, 1.7, 0.12, 1.6, T.heading(i), tilt + lat * 0.04);
    }
  }
  for (const mat of [wood, woodDark]) {
    const list = beams.filter((b) => b.mat === mat);
    const im = new THREE.InstancedMesh(box, mat, list.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    list.forEach((b, k) => {
      e.set(b.pitch, b.yaw, 0, 'YXZ'); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.sx, b.sy, b.sz));
      im.setMatrixAt(k, m4);
    });
    im.castShadow = true; im.receiveShadow = true; group.add(im);
  }
  return group;
}

export function makeSky(scene, look) {
  const L = look.sky;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3200, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: C(L.top) }, mid: { value: C(L.mid) }, low: { value: C(L.low) } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vDir; uniform vec3 top; uniform vec3 mid; uniform vec3 low;
      void main(){ float h = clamp(vDir.y, -0.1, 1.0); vec3 c = mix(low, mid, smoothstep(0.0, 0.22, h)); c = mix(c, top, smoothstep(0.2, 0.85, h));
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
      }`,
  }));
  scene.add(sky);
  // puffy clouds made of a few faceted blobs each
  const blob = new THREE.IcosahedronGeometry(1, 1);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x8fa4b8, emissiveIntensity: 0.35, flatShading: true, fog: false });
  const cloudSpots = [];
  let s = 11; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let c = 0; c < 22; c++) {
    const a = r() * Math.PI * 2, d = 500 + r() * 1400, cx = Math.cos(a) * d, cz = Math.sin(a) * d, cy = 330 + r() * 260, big = 40 + r() * 60;
    for (let b = 0; b < 6; b++) cloudSpots.push([cx + (b - 2.5) * big * 0.62 + (r() - 0.5) * big * 0.3, cy + (r() - 0.3) * big * 0.3, cz + (r() - 0.5) * big * 0.6, big * (0.55 + r() * 0.55) * (1 - Math.abs(b - 2.5) * 0.14)]);
  }
  const clouds = new THREE.InstancedMesh(blob, mat, cloudSpots.length);
  const m4 = new THREE.Matrix4();
  cloudSpots.forEach((p, i) => { m4.makeScale(p[3] * 1.3, p[3] * 0.62, p[3]); m4.setPosition(p[0], p[1], p[2]); clouds.setMatrixAt(i, m4); });
  scene.add(clouds);
  scene.fog = new THREE.Fog(L.fog, L.fogNear, L.fogFar);

  const hemi = new THREE.HemisphereLight(L.hemiSky, L.hemiGround, L.hemi ?? 1.25); scene.add(hemi);
  const sun = new THREE.DirectionalLight(L.sun ?? 0xfff1d6, L.sunI ?? 2.7);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06;
  const sc = sun.shadow.camera; sc.left = -85; sc.right = 85; sc.top = 85; sc.bottom = -85; sc.near = 10; sc.far = 520;
  scene.add(sun); scene.add(sun.target);
  const dir = new THREE.Vector3(...(L.sunDir || [0.55, 0.72, 0.42])).normalize();
  return {
    sky, clouds,
    follow(p) { sun.target.position.copy(p); sun.position.copy(p).addScaledVector(dir, 260); sky.position.set(p.x, 0, p.z); },
    tick(time) { clouds.position.x = Math.sin(time * 0.004) * 60; },
  };
}

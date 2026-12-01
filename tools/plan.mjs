// Top view and height profile of a track, as an SVG (and a PNG next to it).
// node tools/plan.mjs keep [out.svg]
import { writeFileSync } from 'fs';
import { execSync } from 'child_process';
import { buildWorld } from '../src/world.js';
const id = process.argv[2] || 'valley', out = process.argv[3] || `shots/plan-${id}.svg`;
const w = buildWorld(id), T = w.track, def = w.def, { N } = T;
let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9, minY = 1e9, maxY = -1e9;
for (let i = 0; i < N; i++) { minX = Math.min(minX, T.px[i]); maxX = Math.max(maxX, T.px[i]); minZ = Math.min(minZ, T.pz[i]); maxZ = Math.max(maxZ, T.pz[i]); minY = Math.min(minY, T.py[i]); maxY = Math.max(maxY, T.py[i]); }
const pad = 30, sc = 1000 / Math.max(maxX - minX + 2 * pad, maxZ - minZ + 2 * pad);
const X = (x) => (x - minX + pad) * sc, Z = (z) => (z - minZ + pad) * sc;
const H = (maxZ - minZ + 2 * pad) * sc, W = (maxX - minX + 2 * pad) * sc;
const COL = ['#888', '#c9a', '#79c', '#c97', '#9c7', '#7cc', '#cc7', '#a7c', '#ca7', '#7ac'];
const SQ = Math.max(W, H + 260);
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SQ}" height="${SQ}" viewBox="0 0 ${SQ} ${SQ}" font-family="Helvetica" font-size="11"><rect width="100%" height="100%" fill="#f7f5f0"/>`;
// terrain shading under the track
const G = 120;
for (let a = 0; a < G; a++) for (let b = 0; b < G; b++) {
  const x = minX - pad + (a + 0.5) * (maxX - minX + 2 * pad) / G, z = minZ - pad + (b + 0.5) * (maxZ - minZ + 2 * pad) / G;
  const h = w.terrainHeight(x, z), t = Math.max(0, Math.min(1, (h - minY + 10) / (maxY - minY + 20)));
  const g = Math.round(235 - 120 * t);
  svg += `<rect x="${X(x - (maxX - minX + 2 * pad) / G / 2)}" y="${Z(z - (maxZ - minZ + 2 * pad) / G / 2)}" width="${(maxX - minX + 2 * pad) / G * sc + 0.5}" height="${(maxZ - minZ + 2 * pad) / G * sc + 0.5}" fill="rgb(${g},${g + 8},${g - 10})"/>`;
}
for (let i = 0; i < N; i++) {
  const j = (i + 1) % N, h = T.hw[i];
  const pts = [[-h, i], [h, i], [h, j], [-h, j]].map(([l, k]) => `${X(T.px[k] - T.tz[k] * l)},${Z(T.pz[k] + T.tx[k] * l)}`).join(' ');
  svg += `<polygon points="${pts}" fill="${T.bridge[i] ? '#b98952' : COL[T.tag[i] % COL.length]}" stroke="none"/>`;
  for (const side of [-1, 1]) {
    const wh = side < 0 ? T.wallL[i] : T.wallR[i]; if (!wh) continue;
    const l = side * (h + 0.6);
    svg += `<line x1="${X(T.px[i] - T.tz[i] * l)}" y1="${Z(T.pz[i] + T.tx[i] * l)}" x2="${X(T.px[j] - T.tz[j] * l)}" y2="${Z(T.pz[j] + T.tx[j] * l)}" stroke="${wh >= 2.5 ? '#333' : '#c33'}" stroke-width="${wh >= 2.5 ? 2.5 : 1.5}"/>`;
  }
}
for (const lg of T.logs) { const p0 = T.pos(lg.i * T.STEP, lg.lat0), p1 = T.pos(lg.i * T.STEP, lg.lat1); svg += `<line x1="${X(p0.x)}" y1="${Z(p0.z)}" x2="${X(p1.x)}" y2="${Z(p1.z)}" stroke="#630" stroke-width="3"/>`; }
for (let s = 0; s < T.length; s += 50) { const p = T.pos(s, 0); svg += `<circle cx="${X(p.x)}" cy="${Z(p.z)}" r="2" fill="#000"/><text x="${X(p.x) + 4}" y="${Z(p.z) - 3}">${s} m · ${p.y.toFixed(0)}</text>`; }
{ const p = T.pos(0, 0), q = T.pos(12, 0); svg += `<line x1="${X(p.x)}" y1="${Z(p.z)}" x2="${X(q.x)}" y2="${Z(q.z)}" stroke="#0a0" stroke-width="5"/>`; }
// profile
const py0 = H + 20, ph = 200, px = (s) => 20 + (s / T.length) * (W - 40), pyv = (y) => py0 + ph - ((y - minY) / (maxY - minY + 1e-6)) * ph;
let path = '';
for (let i = 0; i < N; i++) path += (i ? 'L' : 'M') + px(i * T.STEP) + ',' + pyv(T.py[i]);
svg += `<path d="${path}" fill="none" stroke="#246" stroke-width="2"/>`;
for (let s = 0; s < T.length; s += 100) svg += `<text x="${px(s)}" y="${py0 + ph + 16}">${s}</text>`;
svg += `<text x="20" y="${py0 - 4}">height ${minY.toFixed(0)} to ${maxY.toFixed(0)} m · length ${T.length.toFixed(0)} m</text></svg>`;
writeFileSync(out, svg);
try { execSync(`qlmanage -t -s 1400 -o ${out.replace(/[^/]+$/, '')} ${out} >/dev/null 2>&1`); } catch (e) {}
console.log('wrote', out);

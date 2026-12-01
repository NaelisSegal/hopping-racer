import { buildWorld } from '../src/world.js';
const t0 = Date.now();
const w = buildWorld(process.env.TRACK), T = w.track;
console.log('build ms', Date.now() - t0, 'length', T.length.toFixed(0), 'N', T.N, 'step', T.STEP.toFixed(3));
let out = [];
for (let c = 0; c < 18; c++) { const i = T.idxOfCp(c); out.push(c + ':' + T.py[i].toFixed(1)); }
console.log('height at control points', out.join(' '));
let maxG = 0, maxI = 0, minY = 1e9, maxY = -1e9, maxC = 0;
for (let i = 0; i < T.N; i++) { const g = Math.abs(T.py[(i + 1) % T.N] - T.py[i]) / T.STEP; if (g > maxG) { maxG = g; maxI = i; } minY = Math.min(minY, T.py[i]); maxY = Math.max(maxY, T.py[i]); maxC = Math.max(maxC, Math.abs(T.curv[i])); }
console.log('max grade', maxG.toFixed(2), 'at cp', T.cpAt[maxI].toFixed(2), 'y range', minY.toFixed(1), maxY.toFixed(1), 'tightest radius', (1 / maxC).toFixed(0));
console.log('bridge', T.b0, T.b1, 'len', ((T.b1 - T.b0) * T.STEP).toFixed(0), 'deck y', T.py[T.b0].toFixed(1), 'gorge bottom', w.terrainHeight(T.px[(T.b0 + T.b1) >> 1], T.pz[(T.b0 + T.b1) >> 1]).toFixed(1));
console.log('steps at', T.steps.join(','), 'ford samples', T.ford.reduce((a, b) => a + b, 0), 'gap', T.gap.i0, T.gap.i1);
console.log('lake centre h', w.terrainHeight(0, 20).toFixed(1), 'village ground', w.terrainHeight(0, 150).toFixed(1), 'north cliff top', w.terrainHeight(60, -300).toFixed(1), 'peak sample', w.terrainHeight(480, -300).toFixed(0), w.terrainHeight(-500, 100).toFixed(0));
let o2 = [];
for (let c = 0; c < 18; c += 0.5) { let m = 0; for (let i = 0; i < T.N; i++) if (Math.abs(T.cpAt[i] - c) < 0.25) m = Math.max(m, Math.abs(T.curv[i])); o2.push(c + ':' + (m > 0.001 ? (1 / m).toFixed(0) : 'str')); }
console.log('radius by cp', o2.join(' '));

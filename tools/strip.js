// Pasted into the page by the test browser: plays a moment tick by tick and lays the frames out as one sheet.
// set window.STRIP first: {before: ticks to run first, press: [[tick, code, down]...], frames, every: ticks per frame, cols, tw, th}
async () => {
  const o = window.STRIP;
  for (let i = 0; i < 80 && !window.HOP; i++) await new Promise((r) => setTimeout(r, 250));
  const H = window.HOP; H.pause(true);
  const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
  const h = H.player.hopper, d = H.player.driver;
  if (d && !d._wrapped) { const u = d.update.bind(d); d.update = (dt, t) => { u(dt, t); h.jump = !!window.JUMP; }; d._wrapped = true; }
  H.ticks(o.before);
  let old = document.getElementById('sheet'); if (old) old.remove();
  const cv = document.createElement('canvas'); cv.id = 'sheet'; const rows = Math.ceil(o.frames / o.cols);
  cv.width = o.cols * o.tw; cv.height = rows * o.th; cv.style.cssText = 'position:fixed;left:0;top:0;z-index:99;background:#000';
  const g = cv.getContext('2d'); g.font = 'bold 15px sans-serif';
  const log = [];
  let tick = 0;
  for (let f = 0; f < o.frames; f++) {
    for (let k = 0; k < o.every; k++) { for (const p of o.press || []) if (p[0] === tick) { if (p[1] === 'JUMP') window.JUMP = p[2]; else key(p[1], p[2]); } H.ticks(1); tick++; }
    H.draw(o.every / 120, 1);
    const x = (f % o.cols) * o.tw, y = Math.floor(f / o.cols) * o.th, src = H.renderer.domElement;
    const sw = src.width, sh = src.height, cw = Math.min(sw, sh * o.tw / o.th);
    g.drawImage(src, (sw - cw) / 2, 0, cw, sh, x, y, o.tw, o.th);
    const T = H.world.track, i = Math.max(0, h.hint);
    g.fillStyle = '#000'; g.fillRect(x, y, 230, 20); g.fillStyle = '#fff';
    g.fillText(`t${tick} hip ${(h.y - T.py[i]).toFixed(2)} vy ${h.vy.toFixed(1)} ${h.phase ? 'DOWN' : 'air'}`, x + 4, y + 15);
    log.push([tick, +(h.y - T.py[i]).toFixed(2), +h.vy.toFixed(1), h.phase, +(h.fy - T.py[i]).toFixed(2), +h.compression.toFixed(2)]);
  }
  document.body.appendChild(cv);
  return log;
}

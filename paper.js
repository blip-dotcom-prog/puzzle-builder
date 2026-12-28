// Paper mode: put the picture on a real sheet at true size, as a PDF a copy shop can print, ready to glue to the board before cutting.
const PAPERS = [['letter', 'Letter', 8.5, 11], ['tabloid', '11 × 17', 11, 17], ['super', '13 × 19', 13, 19], ['a4', 'A4', 8.27, 11.69], ['a3', 'A3', 11.69, 16.54], ['big', 'One big sheet', 0, 0]];
const PBLEED = 0.25, PEDGE = 0.2, PMARK = 0.18; // art past the edge, what printers can't reach, room for corner marks
const paperOn = () => st.colors === 1 && st.medium === 'paper' && (phSrc() || st.ink !== 'bare');
// The sheet, turned whichever way fits. null if the puzzle is too big for it.
function paperPage(key, W, H) {
  const p = PAPERS.find(q => q[0] === key), nw = W + 2 * (PBLEED + PMARK + PEDGE), nh = H + 2 * (PBLEED + PMARK + PEDGE); if (!p) return null; if (key === 'big') return { key, name: p[1], w: Math.ceil((W + 1.5) * 4) / 4, h: Math.ceil((H + 2) * 4) / 4 };
  const ways = [[p[2], p[3]], [p[3], p[2]]].filter(q => nw <= q[0] + 1e-6 && nh <= q[1] + 1e-6).sort((a, b) => Math.min(b[0] - nw, b[1] - nh) - Math.min(a[0] - nw, a[1] - nh)); return ways.length ? { key, name: p[1], w: ways[0][0], h: ways[0][1] } : null;
}
const paperPick = () => paperPage(st.paper, res.W, res.H) || ['letter', 'tabloid', 'super', 'big'].map(k => paperPage(k, res.W, res.H)).find(Boolean);

// The finished picture on a canvas: B inches of bleed all round, up to 300 dots per inch.
function printArt(B, most) {
  const w = res.W + 2 * B, h = res.H + 2 * B, dpi = Math.max(8, Math.floor(Math.min(most, Math.sqrt(15.5e6 / (w * h))))), cv = document.createElement('canvas'); cv.width = Math.round(w * dpi); cv.height = Math.round(h * dpi);
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.setTransform(dpi, 0, 0, dpi, B * dpi, B * dpi);
  if (photoOn()) { const a = place(pic, res.W, res.H), q = Math.max(w / res.W, h / res.H), mx = res.W / 2, my = res.H / 2; g.imageSmoothingQuality = 'high'; phDraw(g, pic, mx + (a.x - mx) * q, my + (a.y - my) * q, a.w * q, a.h * q); phDraw(g, pic, a.x, a.y, a.w, a.h); }
  else { // paint it a touch bigger first for the bleed, then at true size on top
    const shapes = artSrc() && art ? art.regions.map(r => [[r.poly], r.color]) : res.pieces.map(p => [[p.pts, ...(p.holes || [])], res.woods[p.wood].color]), all = shapes.map(([rings, c]) => { const q = new Path2D(); for (const r of rings) { r.forEach((v, i) => i ? q.lineTo(v[0], v[1]) : q.moveTo(v[0], v[1])); q.closePath(); } return [q, c]; });
    g.lineJoin = 'round'; g.lineWidth = 0.012; for (const big of [true, false]) { g.save(); if (big) { g.translate(res.W / 2, res.H / 2); g.scale(w / res.W * 1.002, h / res.H * 1.002); g.translate(-res.W / 2, -res.H / 2); } for (const [q, c] of all) { g.strokeStyle = g.fillStyle = c; g.stroke(q); g.fill(q, 'evenodd'); } g.restore(); }
  }
  if (markerOn()) markerPaint(g); return { cv, w, h, dpi };
}

// Everything around the picture, in inches from the sheet's top left: corner marks, a one-inch check line, a short note.
function paperMarks(pg) {
  const x0 = (pg.w - res.W) / 2, y0 = (pg.h - res.H) / 2, x1 = x0 + res.W, y1 = y0 + res.H, g = PBLEED + 0.05, L = PMARK - 0.05 + Math.min(0.12, Math.max(0, Math.min(x0, y0) - PBLEED - PMARK - PEDGE)), lines = [];
  for (const [x, sx] of [[x0, -1], [x1, 1]]) for (const [y, sy] of [[y0, -1], [y1, 1]]) lines.push([x + sx * g, y, x + sx * (g + L), y], [x, y + sy * g, x, y + sy * (g + L)]);
  const low = pg.h - y1 - PBLEED, side = pg.w - x1 - PBLEED, note = low > 0.62 ? { x: x0, y: pg.h - PEDGE - 0.16, turn: false } : side > 0.62 ? { x: pg.w - PEDGE - 0.16, y: y1, turn: true } : null;
  return { x0, y0, lines, note };
}
async function paperPDF(pg) {
  const a = printArt(PBLEED, 300), blob = await new Promise(r => a.cv.toBlob(r, 'image/jpeg', 0.94)); if (!blob) return null; const img = new Uint8Array(await blob.arrayBuffer()), m = paperMarks(pg), P = v => (v * 72).toFixed(3), Y = v => ((pg.h - v) * 72).toFixed(3);
  let s = `q ${P(a.w)} 0 0 ${P(a.h)} ${P(m.x0 - PBLEED)} ${Y(m.y0 - PBLEED + a.h)} cm /Art Do Q\n0.5 w 0 0 0 RG\n`; for (const [x0, y0, x1, y1] of m.lines) s += `${P(x0)} ${Y(y0)} m ${P(x1)} ${Y(y1)} l S\n`;
  if (m.note) { const n = m.note, t = 'This line is 1 inch. Print at 100%, not "fit to page". Corner marks show the cut edge.'; s += n.turn ? `q 0 1 -1 0 ${P(n.x)} ${Y(n.y)} cm ` : `q 1 0 0 1 ${P(n.x)} ${Y(n.y)} cm `; s += `1 w 0 0 m 72 0 l S 0 -4 m 0 4 l S 72 -4 m 72 4 l S BT /F 8 Tf 80 -2.5 Td (${t}) Tj ET Q\n`; }
  const enc = new TextEncoder(), parts = [], at = []; let n = 0; const add = b => { const u = typeof b === 'string' ? enc.encode(b) : b; parts.push(u); n += u.length; }, obj = (i, b) => { at[i] = n; add(`${i} 0 obj\n${b}\nendobj\n`); };
  add('%PDF-1.4\n%\u00e2\u00e3\n'); obj(1, '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>'); obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>'); obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${P(pg.w)} ${P(pg.h)}] /Resources << /XObject << /Art 5 0 R >> /Font << /F 6 0 R >> >> /Contents 4 0 R >>`); obj(4, `<< /Length ${enc.encode(s).length} >>\nstream\n${s}\nendstream`);
  at[5] = n; add(`5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${a.cv.width} /Height ${a.cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>\nstream\n`); add(img); add('\nendstream\nendobj\n'); obj(6, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const x = n; add(`xref\n0 7\n0000000000 65535 f \n${[1, 2, 3, 4, 5, 6].map(i => String(at[i]).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`); return { blob: new Blob(parts, { type: 'application/pdf' }), dpi: a.dpi };
}

function paperUI() {
  const can = st.colors === 1 && (phSrc() || st.ink !== 'bare'), on = paperOn(); $('mediumbox').hidden = !can; $('paperbox').hidden = !on; $('medium-paper').setAttribute('aria-pressed', on); $('medium-wood').setAttribute('aria-pressed', !on); $('phinkbox').hidden = !photoOn() || on; $('saveprint').textContent = on ? 'Save paper print (PDF)' : 'Save print file'; if (!on) return;
  const pg = paperPick(); for (const b of $('papers').children) { b.disabled = !paperPage(b.dataset.v, res.W, res.H); b.setAttribute('aria-pressed', b.dataset.v === pg.key); }
  $('papernote').textContent = pg.key === 'big' ? `Ask for a ${pg.w} × ${pg.h} in print, the way they'd do a poster.` + (st.paper === 'big' ? '' : ' It\'s too big for a standard sheet.') : `Fits on ${pg.name} (${pg.w} × ${pg.h} in), at true size.`;
  if (step !== 3) return; const cv = $('sheet'), k = Math.min(300 / pg.w, 230 / pg.h), r = 2; cv.width = pg.w * k * r; cv.height = pg.h * k * r; cv.style.width = pg.w * k + 'px'; const g = cv.getContext('2d'), a = printArt(PBLEED, 40), m = paperMarks(pg); g.scale(k * r, k * r); g.fillStyle = '#fff'; g.fillRect(0, 0, pg.w, pg.h); g.drawImage(a.cv, m.x0 - PBLEED, m.y0 - PBLEED, a.w, a.h); g.strokeStyle = '#222'; g.lineWidth = 0.03; for (const l of m.lines) { g.beginPath(); g.moveTo(l[0], l[1]); g.lineTo(l[2], l[3]); g.stroke(); } if (m.note) { g.beginPath(); g.moveTo(m.note.x, m.note.y); if (m.note.turn) g.lineTo(m.note.x, m.note.y - 1); else g.lineTo(m.note.x + 1, m.note.y); g.stroke(); }
}
async function savePrint() {
  settle(); if (!dl) { say('The print file can\'t be saved in this view. Open the page in a browser on your computer.'); return; }
  try {
    if (paperOn()) { const pg = paperPick(), f = await paperPDF(pg); if (!f) throw new Error('empty'); await dl.save({ filename: `${label()}-paper-${pg.w}x${pg.h}in.pdf`, data: f.blob }); say(`Saved. Print it on ${pg.key === 'big' ? `a ${pg.w} × ${pg.h} in sheet` : pg.name}, at 100%.`); return; }
    const a = printArt(0.125, 300), blob = await new Promise(r => a.cv.toBlob(r, 'image/png')); if (!blob) throw new Error('empty'); await dl.save({ filename: `${label()}-print-${a.w.toFixed(2)}x${a.h.toFixed(2)}in.png`, data: blob }); say(`Saved. Print it ${a.w.toFixed(2)} × ${a.h.toFixed(2)} in (${a.dpi} dots per inch).`);
  } catch (e) { say(e && e.code === 'declined' ? 'Not saved.' : 'Saving didn\'t work here. Try again, or open the page on a computer.'); }
}
function paperInit() {
  $('papers').append(...PAPERS.map(([k, t]) => { const b = mkBtn('chip', t, () => { st.paper = k; draw(); }); b.dataset.v = k; return b; }));
  $('medium-paper').onclick = () => { st.medium = 'paper'; draw(); }; $('medium-wood').onclick = () => { st.medium = 'wood'; draw(); }; $('saveprint').onclick = savePrint;
}

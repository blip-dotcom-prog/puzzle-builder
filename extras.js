// Hidden images and custom key pieces: read a silhouette from an uploaded picture, place it on the mat, and hand it to the cutter.
// Each one: { id, kind: 'hide' | 'key', name, polys (rings, longest side 1, centred on 0), x, y (fractions of the puzzle), s (longest side, fraction of its short side), a (degrees), show }
let exMove = null;
const cleanExtra = e => {
  if (!e || !['hide', 'key'].includes(e.kind) || !Array.isArray(e.polys)) return null; const num = (v, d, lo, hi) => { v = Number(v); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
  // A saved copy may hold rings as { p: [x, y, x, y…] }, because the store doesn't take lists of lists.
  const polys = e.polys.slice(0, 8).map(r => Array.isArray(r) ? r : r && Array.isArray(r.p) ? Array.from({ length: r.p.length >> 1 }, (_, i) => [r.p[i * 2], r.p[i * 2 + 1]]) : []).map(r => r.filter(q => Array.isArray(q) && isFinite(q[0]) && isFinite(q[1])).slice(0, 600).map(q => [Math.round(q[0] * 1e4) / 1e4, Math.round(q[1] * 1e4) / 1e4])).filter(r => r.length > 2);
  return polys.length ? { id: String(e.id || rid()).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40), kind: e.kind, name: String(e.name || '').slice(0, 30), polys, x: num(e.x, 0.5, 0, 1), y: num(e.y, 0.5, 0, 1), s: num(e.s, 0.4, 0.08, 1.2), a: num(e.a, 0, -360, 360), show: num(e.show, 0.5, 0, 1) } : null;
};
const flatExtra = e => ({ ...e, polys: e.polys.map(r => ({ p: r.flat() })) });
const exRings = (e, W, H) => { const k = e.s * Math.min(W, H), t = e.a * Math.PI / 180, c = Math.cos(t) * k, s = Math.sin(t) * k; return e.polys.map(r => r.map(([x, y]) => [e.x * W + x * c - y * s, e.y * H + x * s + y * c])); };
const inPoly = (p, q) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > p[1]) !== (q[j][1] > p[1]) && p[0] < (q[j][0] - q[i][0]) * (p[1] - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; return c; };
// A key piece has to sit inside the puzzle, with wood all round it. Slide it toward the middle, then shrink it, until it does.
function exFit(e, sh) {
  if (e.kind !== 'key') return; const gap = Math.min(sh.W, sh.H) * 0.05, ok = () => exRings(e, sh.W, sh.H).every(r => r.every(p => [[gap, 0], [-gap, 0], [0, gap], [0, -gap]].every(d => inPoly([p[0] + d[0], p[1] + d[1]], sh.poly))));
  for (let t = 0; t < 60 && !ok(); t++) { e.x += (0.5 - e.x) * 0.12; e.y += (0.5 - e.y) * 0.12; if (t > 12) e.s = Math.max(0.08, e.s * 0.95); }
}
function exMask(e, W, H, gw, gh) { const c = document.createElement('canvas'); c.width = gw; c.height = gh; const g = c.getContext('2d', { willReadFrequently: true }); g.scale(gw / W, gh / H); for (const r of exRings(e, W, H)) { g.beginPath(); r.forEach(p => g.lineTo(p[0], p[1])); g.closePath(); g.fill(); } const d = g.getImageData(0, 0, gw, gh).data, m = new Uint8Array(gw * gh); for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 127 ? 1 : 0; return m; }

// ---------- reading a silhouette ----------
function silhouette(px, w, h) {
  const n = w * h; let clear = 0; for (let i = 0; i < n; i++) if (px[i * 4 + 3] < 128) clear++;
  let m = new Uint8Array(n);
  if (clear > n * 0.02) for (let i = 0; i < n; i++) m[i] = px[i * 4 + 3] >= 128 ? 1 : 0;
  else {
    const edge = []; for (let i = 0; i < n; i++) { const x = i % w, y = (i - x) / w; if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) edge.push(i); }
    const med = [0, 1, 2].map(c => edge.map(i => px[i * 4 + c]).sort((a, b) => a - b)[edge.length >> 1]), far = i => Math.hypot(px[i * 4] - med[0], px[i * 4 + 1] - med[1], px[i * 4 + 2] - med[2]), even = edge.filter(i => far(i) < 40).length / edge.length;
    if (even > 0.8) { // plain background: everything unlike it is the thing
      const hist = new Float64Array(443); for (let i = 0; i < n; i++) hist[Math.min(442, Math.floor(far(i)))]++; let sum = 0; hist.forEach((v, i) => { sum += v * i; }); let a = 0, sa = 0, best = -1, cut = 40; for (let t = 0; t < 442; t++) { a += hist[t]; sa += hist[t] * t; if (!a || a === n) continue; const q = a * (n - a) * (sa / a - (sum - sa) / (n - a)) ** 2; if (q > best) { best = q; cut = t; } }
      cut = Math.max(24, Math.min(cut, 110)); for (let i = 0; i < n; i++) m[i] = far(i) > cut ? 1 : 0;
    } else { // busy background: assume the thing is in the middle
      const yes = new Uint8Array(n), no = new Uint8Array(n); for (let i = 0; i < n; i++) { const x = (i % w) / w - 0.5, y = Math.floor(i / w) / h - 0.5; if ((x / 0.2) ** 2 + (y / 0.25) ** 2 < 1) yes[i] = 1; if (Math.max(Math.abs(x), Math.abs(y)) > 0.485) no[i] = 1; } m = PhotoCut.snap(PhotoCut.read(px, w, h), yes, no);
    }
  }
  const s = PhotoCut.blur(Float32Array.from(m), w, h, 1); for (let i = 0; i < n; i++) m[i] = s[i] > 0.5 ? 1 : 0;
  // fill holes, so it cuts as one solid shape
  const inv = Uint8Array.from(m, v => v ? 0 : 1), c = PhotoCut.comps(inv, w, h), rim = new Set(); for (let x = 0; x < w; x++) { rim.add(c.id[x]); rim.add(c.id[n - 1 - x]); } for (let y = 0; y < h; y++) { rim.add(c.id[y * w]); rim.add(c.id[y * w + w - 1]); } for (let i = 0; i < n; i++) if (c.id[i] >= 0 && !rim.has(c.id[i])) m[i] = 1;
  return m;
}
function exFrom(img, kind) {
  const k = 300 / Math.max(img.naturalWidth, img.naturalHeight), pad = 4, w = Math.max(12, Math.round(img.naturalWidth * k)), h = Math.max(12, Math.round(img.naturalHeight * k)), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
  const m0 = silhouette(g.getImageData(0, 0, w, h).data, w, h), W = w + 2 * pad, H = h + 2 * pad, m = new Uint8Array(W * H); let n = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m0[y * w + x]) { m[(y + pad) * W + x + pad] = 1; n++; }
  if (n < w * h * 0.004 || n > w * h * 0.97) return null;
  const A = r => Math.abs(r.reduce((t, p, i) => { const q = r[(i + 1) % r.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2; let rs = PhotoCut.rings(m, W, H); if (!rs.length) return null; const top = A(rs[0]); rs = kind === 'key' ? rs.slice(0, 1) : rs.filter(r => A(r) > top * 0.04).slice(0, 8);
  const all = rs.flat(), x0 = Math.min(...all.map(p => p[0])), x1 = Math.max(...all.map(p => p[0])), y0 = Math.min(...all.map(p => p[1])), y1 = Math.max(...all.map(p => p[1])), q = Math.max(x1 - x0, y1 - y0);
  return rs.map(r => r.map(p => [(p[0] - (x0 + x1) / 2) / q, (p[1] - (y0 + y1) / 2) / q]));
}
async function exAdd(kind, file) {
  const note = $(kind === 'key' ? 'keynote' : 'hidenote'), img = new Image(), src = URL.createObjectURL(file), ok = await new Promise(r => { img.onload = () => r(img.naturalWidth > 0); img.onerror = () => r(false); img.src = src; });
  const polys = ok ? exFrom(img, kind) : null; URL.revokeObjectURL(src);
  if (!polys) { note.textContent = ok ? 'Couldn\'t find a clear shape in that one. A dark shape on a plain background works best.' : 'That picture didn\'t open. Try a PNG or JPEG.'; return; }
  const same = st.extras.filter(e => e.kind === kind).length, e = cleanExtra({ id: rid(), kind, name: (kind === 'key' ? 'Key piece ' : 'Hidden image ') + (same + 1), polys, s: kind === 'key' ? 0.3 : 0.7, x: kind === 'key' ? 0.62 : 0.5, y: kind === 'key' ? 0.42 + 0.16 * (same % 2) : 0.5, a: 0, show: 0.5 });
  st.extras.push(e); exNotes(); exRows(); exStart(e);
}
function exNotes() { $('hidenote').textContent = 'Upload a picture of something. Its shape is cut into the puzzle, and you find it as you build.'; $('keynote').textContent = 'Upload a picture and its shape becomes one whole piece. A dark shape on a plain background works best.'; }

// ---------- placing it ----------
function exStart(e) { exMove = e; st.apart = false; goStep(1); draw(true); exUI(); $('mat').scrollIntoView({ block: 'nearest' }); if (innerWidth < 880) scrollBy(0, $('explace').getBoundingClientRect().top - $('mat').getBoundingClientRect().height - 14); }
function exUI() {
  document.body.classList.toggle('placing', !!exMove); $('explace').hidden = !exMove; const old = document.getElementById('exline'); if (old) old.remove(); const svg = $('mat').querySelector('svg'); if (!exMove || !svg || !res) return;
  const u = Math.max(res.W, res.H) / 9, p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.id = 'exline'; p.setAttribute('d', exRings(exMove, res.W, res.H).map(r => 'M' + r.map(q => (q[0] / u).toFixed(3) + ' ' + (q[1] / u).toFixed(3)).join('L') + 'Z').join('')); svg.append(p); $('exsize').value = exMove.s; $('exturn').value = ((exMove.a + 540) % 360) - 180;
}
function exRows() {
  for (const kind of ['hide', 'key']) $(kind + 'list').replaceChildren(...st.extras.filter(e => e.kind === kind).map(e => {
    const li = document.createElement('li'), c = document.createElement('canvas'), body = document.createElement('div'), nm = document.createElement('b'), ch = document.createElement('div'); c.width = c.height = 96; const g = c.getContext('2d'); g.translate(48, 48); g.fillStyle = '#7a2370'; g.strokeStyle = '#fff6ea'; g.lineWidth = 2; for (const r of e.polys) { g.beginPath(); r.forEach(p => g.lineTo(p[0] * 78, p[1] * 78)); g.closePath(); g.fill(); g.stroke(); }
    nm.textContent = e.name; ch.className = 'chips'; ch.append(mkBtn('chip', 'Move or resize', () => exStart(e)), mkBtn('chip', 'Remove', () => { st.extras = st.extras.filter(x => x !== e); exRows(); draw(); })); body.append(nm, ch);
    if (kind === 'hide') { const f = document.createElement('div'), l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 1, step: 0.5, value: e.show, id: 'show-' + e.id }); f.className = 'field'; f.style.marginTop = '8px'; l.htmlFor = i.id; for (const t of ['Whisper', 'Easy to find']) l.append(Object.assign(document.createElement('span'), { textContent: t })); i.oninput = () => { e.show = +i.value; draw(); }; f.append(l, i); body.append(f); }
    li.append(c, body); return li;
  }));
}
function exInit() {
  exNotes(); for (const [id, kind] of [['hidepic', 'hide'], ['keypic', 'key']]) $(id).onchange = async e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) await exAdd(kind, f); };
  $('exsize').oninput = e => { exMove.s = +e.target.value; exUI(); }; $('exturn').oninput = e => { exMove.a = +e.target.value; exUI(); };
  $('exdone').onclick = () => { exFit(exMove, phShape()); exMove = null; exUI(); exRows(); draw(true); };
}

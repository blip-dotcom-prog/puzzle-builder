// Everything about photos on the page: the tray, crop, finding faces and people, swiping over things, and asking PhotoCut for the pieces.
// Uses the page's own st, res, $, E, draw and say. Photos stay in this browser (IndexedDB) and are never sent anywhere.
let photos = [], pic = null, phLines = 'bold', phWood = false, phPaint = null, phCache = { key: '', res: null }, phTimer = 0;
const PG = 360, FEELS = [['soft', 'Flowing'], ['facet', 'Angular'], ['classic', 'Classic jigsaw']];
// phSrc: cut from a photo. artSrc: no photo, but a hidden image or key piece means the design goes through the same cutter. photoOn: the photo is printed on top.
const phSrc = () => st.mode === 'feel' && st.src === 'photo' && !!pic, artSrc = () => st.mode === 'feel' && !phSrc() && (st.extras.length > 0 || localsOn() || st.joint === 'japan'), photoOn = () => phSrc() && st.colors === 1;
let art = null; // the design as flat shapes with colors, when artSrc
// What a feeling asks of the cuts: hard or soft lines, pieces that run together, one size or many.
const feelCut = () => { const d = dials(); return { feel: d.curve < 0.3 ? 'facet' : d.curve < 0.5 ? 'classic' : 'soft', flow: Math.round((0.1 + 0.8 * d.agree) * 20) / 20, vary: Math.round((0.1 + 0.8 * d.scale) * 20) / 20 }; };
const phFeel = () => { if (pic) Object.assign(pic.cut, feelCut()); };
const phDims = p => p.rot % 2 ? [p.img.naturalHeight, p.img.naturalWidth] : [p.img.naturalWidth, p.img.naturalHeight];
const phGrid = p => { const [a, b] = phDims(p), k = PG / Math.max(a, b); return [Math.max(8, Math.round(a * k)), Math.max(8, Math.round(b * k))]; };

// ---------- crop ----------
function place(p, W, H) { // where the photo sits, in inches from the puzzle's top left. Always covers the puzzle.
  const [iw, ih] = phDims(p), k = Math.max(W / iw, H / ih) * p.z, hx = W / (2 * iw * k), hy = H / (2 * ih * k);
  p.cx = Math.min(1 - hx, Math.max(hx, p.cx)); p.cy = Math.min(1 - hy, Math.max(hy, p.cy));
  return { x: W / 2 - p.cx * iw * k, y: H / 2 - p.cy * ih * k, w: iw * k, h: ih * k, k };
}
const phAt = () => { const a = place(pic, res.W, res.H); return [a.x / res.W, a.y / res.H, a.w / res.W, a.h / res.H]; };
function phDraw(g, p, x, y, w, h) { g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(p.rot * Math.PI / 2); const [a, b] = p.rot % 2 ? [h, w] : [w, h]; g.drawImage(p.img, -a / 2, -b / 2, a, b); g.restore(); }
function phRender(p) { // small upright copy for the screen and for reading
  const [iw, ih] = phDims(p), k = Math.min(1, 1600 / Math.max(iw, ih)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(iw * k)); c.height = Math.max(1, Math.round(ih * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.scale(k, k); phDraw(g, p, 0, 0, iw, ih); p.small = c; p.url = c.toDataURL('image/jpeg', 0.86); p.read = null;
}
const phPixels = (p, w, h, x, y, W, H) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(p.small, x, y, W, H); return g.getImageData(0, 0, w, h).data; };
const phRead = p => { const [w, h] = phGrid(p); return p.read || (p.read = PhotoCut.read(phPixels(p, w, h, 0, 0, w, h), w, h)); };
const phAspect = () => { const [w, h] = phDims(pic); st.ar = Math.round(Math.min(2.5, Math.max(0.4, w / h)) * 1000) / 1000; };

// ---------- cutting ----------
function phShape() { const s = E.SHAPES[useShape()], [bw, bh] = s.box, q = st.W / Math.max(bw, bh), pts = s.pts || [[0, 0], [bw, 0], [bw, bh], [0, bh]]; return { W: bw * q, H: bh * q, poly: pts.map(p => [p[0] * q, p[1] * q]) }; }
const phCount = () => st.fit === 'more' && st.W > 9 ? Math.min(300, Math.round(st.n * (st.W / 9) ** 2)) : st.n;
const phKey = () => JSON.stringify([phSrc() ? [pic.id, pic.rot, pic.z, pic.cx, pic.cy, pic.cut, pic.things.map(t => [t.id, t.mode, t.ver])] : [st.seed, st.ink], st.extras, localsOn() ? st.locals : 0, st.joint, st.seed, dials(), st.trad, phCount(), st.W, st.ratio, st.shape, st.shape === 'photo' ? st.ar : 0, st.colors, st.colors === 1 ? 0 : st.woods.map(w => w.color)]);
// The feeling's big shapes, painted one flat color each.
function paintPlan(plan, sh, gw, gh, color) { const c = document.createElement('canvas'); c.width = gw; c.height = gh; const g = c.getContext('2d', { willReadFrequently: true }); g.scale(gw / sh.W, gh / sh.H); plan.regions.forEach((r, i) => { g.fillStyle = g.strokeStyle = color(r, i); g.lineWidth = sh.W / gw; g.beginPath(); r.poly.forEach(p => g.lineTo(p[0], p[1])); g.closePath(); g.fill(); g.stroke(); }); return c; }
const pxOf = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
function phCut() {
  const photo = phSrc(), sh = phShape(), N = phCount(), L = (N <= 40 ? 320 : N <= 120 ? 380 : 460) * (localsOn() ? 1.25 : 1), q = L / Math.max(sh.W, sh.H), gw = Math.round(sh.W * q), gh = Math.round(sh.H * q), things = [], avg = gw * gh / N, A = args(), plan = E.plan({ ...A, hidden: '' }, sh.W);
  const guide = PhotoCut.read(pxOf(paintPlan(plan, sh, gw, gh, (r, i) => `hsl(${i * 137 % 360} 80% ${25 + i * 61 % 55}%)`)), gw, gh); let read = guide, px = null, a = null, mw = 0, mh = 0;
  if (photo) { a = place(pic, sh.W, sh.H); px = phPixels(pic, gw, gh, a.x * gw / sh.W, a.y * gh / sh.H, a.w * gw / sh.W, a.h * gh / sh.H); [mw, mh] = phGrid(pic); read = PhotoCut.blend(PhotoCut.read(px, gw, gh), guide, pic.cut.mix == null ? 0.5 : pic.cut.mix); }
  else { // color each shape the way the engine would, then cut that picture
    const base = E.generate({ ...A, hidden: '' }), cols = plan.regions.map(r => { const m = r.poly.reduce((t, p) => [t[0] + p[0] / r.poly.length, t[1] + p[1] / r.poly.length], [0, 0]), vote = {}; for (const p of [m, ...r.poly.map(p => [m[0] * 0.35 + p[0] * 0.65, m[1] * 0.35 + p[1] * 0.65]), ...r.poly.map(p => [m[0] * 0.1 + p[0] * 0.9, m[1] * 0.1 + p[1] * 0.9])]) if (inPoly(p, r.poly)) { const x = base.pieces.find(z => inPoly(p, z.pts)); if (x) vote[x.wood] = (vote[x.wood] || 0) + 1; } const b = Object.entries(vote).sort((x, y) => y[1] - x[1])[0]; return base.woods[b ? +b[0] : 0].color; });
    art = { sh, regions: plan.regions.map((r, i) => ({ poly: r.poly, color: cols[i] })) }; const flat = paintPlan(plan, sh, gw, gh, (r, i) => cols[i]); art.url = paintPlan(plan, sh, gw * 3, gh * 3, (r, i) => cols[i]).toDataURL('image/png'); read = { ...guide, lab: PhotoCut.read(pxOf(flat), gw, gh).lab };
  }
  for (const e of st.extras) { exFit(e, sh); const mask = exMask(e, sh.W, sh.H, gw, gh); if (mask.includes(1)) things.push(e.kind === 'key' ? { mask, mode: 'key' } : { mask, mode: 'around', clean: e.show > 0.25 }); }
  const onGrid = m => { const o = new Uint8Array(gw * gh); let c = 0; for (let y = 0; y < gh; y++) { const Y = Math.floor(((y + 0.5) * sh.H / gh - a.y) / a.h * mh); for (let x = 0; x < gw; x++) { const X = Math.floor(((x + 0.5) * sh.W / gw - a.x) / a.w * mw); if (X >= 0 && Y >= 0 && X < mw && Y < mh && m[Y * mw + X]) { o[y * gw + x] = 1; c++; } } } return { mask: o, n: c }; };
  if (photo) for (const t of pic.things) { if (t.mode === 'off') continue; const g = onGrid(t.mask); if (!g.n) continue;
    if (t.kind === 'piece') { const ring = t.ring.map(q => [a.x + q[0] * a.w, a.y + q[1] * a.h]), clear = ring.every(q => q[0] > 0.12 && q[1] > 0.12 && q[0] < sh.W - 0.12 && q[1] < sh.H - 0.12 && inPoly(q, sh.poly)); things.push(clear ? { mask: ringMask(ring, sh.W, sh.H, gw, gh), mode: 'key', ring } : { mask: g.mask, mode: 'key' }); continue; }
    if (t.mode === 'one' && t.parts && g.n > avg * 3) { for (const m of t.parts) { const e = onGrid(m); if (e.n) things.push({ mask: e.mask, mode: 'whole' }); } }
    else things.push({ mask: g.mask, mode: t.mode === 'around' ? 'around' : t.parts || g.n < avg * 0.7 ? 'whole' : 'exact' }); }
  const japan = st.joint === 'japan' ? { angles: PhotoCut.slopes(read) } : null;
  let locals = null; if (localsOn()) { // keep off faces and off anything placed by hand
    const keep = things.filter(t => t.mode === 'whole' || t.mode === 'exact' || t.mode === 'key').map(t => t.mask), faces = photo ? pic.things.filter(t => t.kind === 'face' && t.mode !== 'off').map(t => onGrid(t.mask).mask) : [];
    { const near = PhotoCut.blur(Float32Array.from({ length: gw * gh }, (_, i) => faces.some(m => m[i]) || keep.some(m => m[i]) ? 1 : 0), gw, gh, gw / 70); keep.length = 0; keep.push(Uint8Array.from(near, v => v > 0.04 ? 1 : 0)); }
    const avoid = p => { const i = Math.floor(p[1] / sh.H * gh) * gw + Math.floor(p[0] / sh.W * gw); return keep.some(m => m[i]); };
    if (japan) { const J = arrange(localSet(), sh, N, { share: st.locals.share, size: st.locals.size, seed: (photo ? pic.cut.seed : st.seed) + 5, avoid, angles: japan.angles, taken: [...st.extras.flatMap(e => exRings(e, sh.W, sh.H)), ...things.filter(t => t.ring).map(t => t.ring)] }); Object.assign(japan, { seams: J.seams, focus: J.focus, lock: J.lock }); locals = J.list; for (const l of locals) things.push({ mask: ringMask(l.ring, sh.W, sh.H, gw, gh), mode: 'key', ring: l.ring, lock: l.lock }); }
    else { locals = scatter(localSet(), sh, N, { share: st.locals.share, size: st.locals.size, pins: st.locals.pins, seed: (photo ? pic.cut.seed : st.seed) + 5, avoid, taken: st.extras.flatMap(e => exRings(e, sh.W, sh.H)) }); for (const l of locals) things.push({ mask: ringMask(l.ring, sh.W, sh.H, gw, gh), mode: 'key', ring: l.ring }); }
  }
  const c = photo ? pic.cut : { seed: st.seed + 1, ...feelCut() };
  things.sort((x, y) => (x.mode === 'whole') - (y.mode === 'whole'));
  const make = N => PhotoCut.build({ read, gw, gh, ...sh, N, seed: c.seed, follow: photo ? 0.8 : 1, flow: c.flow, vary: c.vary, feel: c.feel, things, japan, exact: !photo, round: !['rect', 'leaf', 'photo', 'square', 'tall'].includes(st.shape), woods: A.woods, scrapW: 999, colors: photo ? st.colors === 1 ? 0 : st.colors : 0 });
  // Slivers get merged, so a small puzzle can come out short. Ask again for a few more and keep the closer one.
  let r = make(N); for (let ask = N, t = 0; t < (N <= 60 ? 2 : locals && N <= 160 ? 1 : 0) && Math.abs(r.pieces.length - N) > Math.max(1, N * 0.05); t++) { ask += N - r.pieces.length; const q = make(Math.max(4, ask)); if (Math.abs(q.pieces.length - N) < Math.abs(r.pieces.length - N)) r = q; } r.locals = locals; return r;
}
// Cutting takes a moment, so keep the last puzzle on the mat until the new one is ready. Returns null while waiting.
function phResult(now) {
  const k = phKey(); if (k === phCache.key) { clearTimeout(phTimer); phTimer = 0; art = phCache.art; return phCache.res; }
  if (!now) { clearTimeout(phTimer); phTimer = setTimeout(() => { phTimer = 0; draw(true); }, 160); return null; }
  const r = phCut();
  // In a tonal puzzle a hidden image turned up high swaps light for dark, so it shows.
  if (st.colors !== 1) for (const e of st.extras) if (e.kind === 'hide' && e.show > 0.6) { const rs = exRings(e, r.W, r.H), by = [...new Set(r.pieces.map(p => p.wood))].sort((a, b) => E.lum(r.woods[a].color) - E.lum(r.woods[b].color)), n = by.length; if (n > 1) { for (const p of r.pieces) if (!p.key && rs.some(q => inPoly(p.c, q))) p.wood = by[(by.indexOf(p.wood) + Math.ceil(n / 2)) % n]; r.stats.used = r.woods.map((_, i) => r.pieces.filter(p => p.wood === i).length); } }
  phCache = { key: phKey(), res: r, art }; if (phSrc()) phSave(pic); return r;
}
const settle = () => { if (phSrc() || artSrc()) draw(true); };

// ---------- finding faces and people ----------
const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
let seer = null;
async function phSeer() {
  if (seer) return seer; const load = s => new Promise((r, j) => { const e = document.createElement('script'); e.src = s; e.onload = r; e.onerror = () => j(new Error('load')); document.head.append(e); });
  await load('see/human.js'); for (const n of ['blazeface', 'facemesh', 'selfie']) await load('see/' + n + '.js');
  const own = window.fetch; window.fetch = (u, o) => { const m = /see-models\/([a-z]+)\.(json|bin)/.exec(String(u && u.url || u)), d = m && self.SEE_MODELS[m[1]]; return d ? Promise.resolve(m[2] === 'json' ? new Response(d.json, { headers: { 'content-type': 'application/json' } }) : new Response(Uint8Array.from(atob(d.bin), c => c.charCodeAt(0)), { headers: { 'content-type': 'application/octet-stream' } })) : own(u, o); };
  const C = window.Human.Human || window.Human.default || window.Human, off = { enabled: false };
  const h = new C({ backend: 'webgl', modelBasePath: 'https://local.invalid/see-models/', cacheModels: false, debug: false, async: false, warmup: 'none', cacheSensitivity: 0, filter: off, gesture: off, body: off, hand: off, object: off, face: { enabled: true, detector: { modelPath: 'blazeface.json', maxDetected: 12, rotation: false, minConfidence: 0.35, minSize: 0 }, mesh: { enabled: true, modelPath: 'facemesh.json' }, iris: off, emotion: off, description: off, antispoof: off, liveness: off }, segmentation: { enabled: true, modelPath: 'selfie.json', ratio: 0.5, mode: 'default' } });
  seer = { h, done() { window.fetch = own; } }; return seer;
}
async function phLook(p) {
  p.looking = true; phUI(); await new Promise(r => setTimeout(r, 40));
  try {
    const rot = p.rot, s = await phSeer(), [gw, gh] = phGrid(p), c = document.createElement('canvas'), k = Math.min(1, 640 / Math.max(p.small.width, p.small.height)); c.width = Math.round(p.small.width * k); c.height = Math.round(p.small.height * k); c.getContext('2d').drawImage(p.small, 0, 0, c.width, c.height);
    const r = await s.h.detect(c), sx = gw / c.width, sy = gh / c.height, found = [], blank = () => new Uint8Array(gw * gh);
    const poly = (pts, grow) => { const cv = document.createElement('canvas'); cv.width = gw; cv.height = gh; const g = cv.getContext('2d', { willReadFrequently: true }), mx = pts.reduce((a, q) => a + q[0], 0) / pts.length, my = pts.reduce((a, q) => a + q[1], 0) / pts.length; g.beginPath(); for (const q of pts) g.lineTo((mx + (q[0] - mx) * grow) * sx, (my + (q[1] - my) * grow) * sy); g.fill(); const d = g.getImageData(0, 0, gw, gh).data, m = blank(); for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 127 ? 1 : 0; return m; };
    const eye = (a, b, ka, kb) => { const w = Math.hypot(b[0] - a[0], b[1] - a[1]), t = Math.atan2(b[1] - a[1], b[0] - a[0]), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; return poly(Array.from({ length: 28 }, (_, i) => { const q = i * Math.PI / 14, u = Math.cos(q) * w * ka, v = Math.sin(q) * w * kb; return [x + u * Math.cos(t) - v * Math.sin(t), y + u * Math.sin(t) + v * Math.cos(t)]; }), 1); };
    for (const f of (r.face || []).filter(f => f.mesh && f.mesh.length >= 468 && f.score > 0.45)) { const m = f.mesh; found.push({ id: rid(), kind: 'face', name: 'Face', mode: 'one', ver: 0, mask: poly(OVAL.map(i => m[i]), 1.06), parts: [eye(m[33], m[133], 0.8, 0.55), eye(m[362], m[263], 0.8, 0.55), eye(m[61], m[291], 0.66, 0.42)] }); }
    if (found.length) {
      found.forEach((f, i) => { if (found.length > 1) f.name = 'Face ' + (i + 1); });
      const t = await s.h.segmentation(c); if (t) { const d = await t.data(), [H, W, C] = t.shape.slice(-3), yes = blank(), no = blank(); let n = 0; for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const v = d[(Math.floor((y + 0.5) * H / gh) * W + Math.floor((x + 0.5) * W / gw)) * C + C - 1], i = y * gw + x; if (v > 235) { yes[i] = 1; n++; } else if (v < 12) no[i] = 1; } if (n > gw * gh * 0.03 && n < gw * gh * 0.93) found.unshift({ id: rid(), kind: 'person', name: found.length > 1 ? 'People' : 'Person', mode: 'around', ver: 0, mask: PhotoCut.snap(phRead(p), yes, no) }); if (s.h.tf && s.h.tf.dispose) s.h.tf.dispose(t); }
    }
    s.done(); if (p.rot === rot && photos.includes(p)) { p.things = [...found, ...p.things.filter(t => t.kind === 'swipe' || t.kind === 'piece')]; p.looked = found.length ? 'found' : 'none'; }
  } catch (e) { p.looked = 'failed'; if (seer) seer.done(); }
  p.looking = false; phSave(p); phUI(); phThings(); if (p === pic) draw();
}
const turnMask = (m, w, h) => { const o = new Uint8Array(m.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[x * h + (h - 1 - y)] = m[y * w + x]; return o; };

// ---------- the card ----------
function phUse(p) { pic = p; st.src = 'photo'; st.mode = 'feel'; if (st.shape === 'photo') phAspect(); phPaint = null; phTray(); phThings(); draw(); }
let phQueued = false;
function phMove() { // slide the photo under the cuts, then cut again when the finger rests
  if (phQueued) return; phQueued = true;
  requestAnimationFrame(() => { phQueued = false; const el = document.getElementById('pzimg'); if (!el || !photoOn()) return; const a = phAt(), W = +el.dataset.w, H = +el.dataset.h; for (const q of [el, document.getElementById('pzov')]) if (q) { q.setAttribute('x', a[0] * W); q.setAttribute('y', a[1] * H); q.setAttribute('width', a[2] * W); q.setAttribute('height', a[3] * H); } phUI(); if (phSrc()) phResult(false); else phSave(pic); });
}
function phOverlay() { // while swiping, everything but the thing goes dim
  const old = document.getElementById('pzov'); if (old) old.remove(); const im = document.getElementById('pzimg'); if (!phPaint || !im) return;
  const [w, h] = phGrid(pic), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), d = g.createImageData(w, h), t = phPaint.thing; for (let i = 0; i < w * h; i++) { const on = t && t.mask[i], edge = on && (!t.mask[i - 1] || !t.mask[i + 1] || !t.mask[i - w] || !t.mask[i + w]); d.data[i * 4 + 3] = edge ? 255 : on ? 0 : t ? 150 : 60; if (edge) { d.data[i * 4] = 255; d.data[i * 4 + 1] = 209; d.data[i * 4 + 2] = 102; } } g.putImageData(d, 0, 0);
  const o = document.createElementNS('http://www.w3.org/2000/svg', 'image'); o.id = 'pzov'; o.setAttribute('href', c.toDataURL()); for (const k of ['x', 'y', 'width', 'height']) o.setAttribute(k, im.getAttribute(k)); o.setAttribute('preserveAspectRatio', 'none'); o.setAttribute('clip-path', 'url(#pz0)'); im.ownerSVGElement.append(o);
}
function phUI() {
  const on = photoOn(), src = phSrc(); $('mat').classList.toggle('crop', on || !!exMove); $('mat').classList.toggle('paint', !!phPaint); if (on) $('mat').tabIndex = 0; else $('mat').removeAttribute('tabindex');
  document.body.classList.toggle('painting', !!phPaint); $('photocard').classList.toggle('empty', !photos.length); $('lopiece').hidden = !src || !!phPaint; $('loadd').hidden = src; $('loplain').textContent = src ? 'Part of the photo' : 'Just the cut'; $('phtools').hidden = !src || !!phPaint; $('phpaint').hidden = !phPaint; $('phcrop').hidden = !on; $('phcut').hidden = !src; $('phfeel').hidden = $('phflow').parentNode.hidden = $('phvary').parentNode.hidden = st.joint === 'japan'; $('linebox').hidden = !on; $('nophoto').hidden = !photos.length; $('nophoto').setAttribute('aria-pressed', !src);
  $('phnote').textContent = !photos.length ? 'Optional. The cuts follow what\'s in it and never cross a face. Photos stay on this device.' : phPaint ? '' : on ? 'Drag the photo on the mat to move it. Pinch to zoom.' : src ? 'Tap another photo to switch.' : 'Tap a photo to use it.'; $('phnote').hidden = !!phPaint;
  { const c = src && SERIES.find(q => q.id === pic.id); $('phcredit').hidden = !c; if (c) $('phcredit').replaceChildren(...creditLine(c)); }
  photos.forEach((p, i) => { const b = $('tray').children[i]; if (b) b.firstChild.setAttribute('aria-pressed', src && p === pic); });
  for (const b of $('shapes').children) if (b.dataset.v === 'photo') b.hidden = !pic && st.shape !== 'photo';
  if (!pic) return; const c = pic.cut;
  $('phlook').textContent = pic.looking ? 'Looking for faces and people. The first time takes a few seconds.' : pic.looked === 'failed' ? 'Couldn\'t look for faces in this browser. Swipe over anything you want kept.' : pic.looked === 'none' && !pic.things.length ? 'No faces found. Swipe over anything that matters, like a pet, a boat or a mountain.' : pic.things.some(t => t.kind === 'face' && t.mode === 'one') ? 'A small face becomes one piece. On a big face, the eyes and mouth each stay whole.' : '';
  $('phlook').hidden = !$('phlook').textContent;
  for (const [id, k] of [['phfollow', 'mix'], ['phflow', 'flow'], ['phvary', 'vary']]) if (document.activeElement !== $(id)) $(id).value = c[k];
  for (const b of $('phfeel').children) b.setAttribute('aria-pressed', b.dataset.v === c.feel); for (const b of $('phlines').children) b.setAttribute('aria-pressed', b.dataset.v === phLines); for (const b of $('phink').children) b.setAttribute('aria-pressed', (b.dataset.v === 'wood') === phWood);
  if (!on || !res) return;
  $('phzoom').value = pic.z; $('phzoom-out').textContent = pic.z.toFixed(1) + '×'; $('phmatch').setAttribute('aria-pressed', st.shape === 'photo' && !st.ratio);
  $('phinknote').textContent = phWood ? 'A guess at ink straight on the wood: white parts turn wood colored and everything warms up. Ask the printer for no white underneath.' : 'White ink goes down first, so the colors stay true. Ask the printer for a white base.';
  const dpi = 1 / place(pic, res.W, res.H).k; $('phsharp').textContent = dpi >= 150 ? `Sharp enough to print at this size (${Math.min(999, Math.round(dpi))} dots per inch).` : `This crop will print soft at this size (${Math.round(dpi)} dots per inch). Zoom out, or stay under ${Math.max(1, Math.floor(st.W * dpi / 150 * 2) / 2)} in.`;
}
const mkBtn = (cls, text, fn) => { const b = Object.assign(document.createElement('button'), { type: 'button', className: cls, textContent: text }); b.onclick = fn; return b; };
function phThings() {
  $('things').replaceChildren(...(pic ? pic.things : []).map(t => {
    const li = document.createElement('li'), c = document.createElement('canvas'), body = document.createElement('div'), nm = document.createElement('b'), ch = document.createElement('div'); c.width = c.height = 96; ch.className = 'chips'; nm.textContent = t.name;
    const [w, h] = phGrid(pic); let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let i = 0; i < t.mask.length; i++) if (t.mask[i]) { const x = i % w, y = (i - x) / w; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const s = Math.max(x1 - x0, y1 - y0, 4) * 1.15, q = pic.small.width / w; c.getContext('2d').drawImage(pic.small, ((x0 + x1 - s) / 2) * q, ((y0 + y1 - s) / 2) * q, s * q, s * q, 0, 0, 96, 96);
    if (t.kind === 'piece') ch.append(mkBtn('chip', 'Circle it again', () => phStart(t)), mkBtn('chip', 'Remove', () => { pic.things = pic.things.filter(x => x !== t); phThings(); draw(); }));
    else for (const [v, n] of [['one', t.kind === 'face' ? 'Keep whole' : 'One piece'], ['around', 'Cut around it'], ['off', 'Ignore']]) { const b = mkBtn('chip', n, () => { t.mode = v; phThings(); draw(); }); b.setAttribute('aria-pressed', t.mode === v); ch.append(b); }
    if (t.kind === 'swipe') ch.append(mkBtn('chip', 'Fix the edge', () => phStart(t)), mkBtn('chip', 'Remove', () => { pic.things = pic.things.filter(x => x !== t); phThings(); draw(); }));
    body.append(nm, ch); li.append(c, body); return li;
  }));
}
function phTray() {
  $('tray').replaceChildren(...photos.map((p, i) => {
    const d = Object.assign(document.createElement('div'), { className: 'ph' }), b = mkBtn('', '', () => phUse(p)), x = mkBtn('rm', '×', () => { photos = photos.filter(q => q !== p); URL.revokeObjectURL(p.src); phDB('delete', p.id); if (p === pic) { pic = photos[0] || null; if (pic) return phUse(pic); if (st.shape === 'photo') st.shape = 'rect'; } phTray(); phThings(); draw(); });
    b.ariaLabel = 'Photo ' + (i + 1); x.ariaLabel = 'Remove photo ' + (i + 1); b.style.backgroundImage = `url(${p.url})`; d.append(b, x); return d;
  }));
}

// ---------- swiping over a thing ----------
function phStart(t, piece) { if (!photoOn()) { st.colors = 1; draw(true); } st.apart = false; phPaint = { piece: !!piece || !!t && t.kind === 'piece', tight: !!t && !!t.tight, loop: t && t.loop || null, thing: t || null, isNew: !t, sign: 1, yes: t ? (t.yes || t.mask.slice()) : null, no: t && t.no || null, line: null, back: t ? { mask: t.mask, yes: t.yes, no: t.no } : null }; draw(true); phBrush(); scrollBy(0, $('phpaint').getBoundingClientRect().top - (innerWidth < 880 ? $('mat').getBoundingClientRect().height : 0) - 14); }
function phBrush() { if (phPaint.piece) { const P = phPaint; $('ph-add').textContent = 'Find its edge'; $('ph-cut').textContent = 'Use my line'; $('ph-add').setAttribute('aria-pressed', !P.tight); $('ph-cut').setAttribute('aria-pressed', P.tight); $('ph-cut').disabled = false; $('ph-done').textContent = P.thing ? 'Done' : 'Cancel'; $('ph-say').textContent = P.oops || (!P.thing ? 'Circle one thing on the photo with your finger, like a gondola, a house or a tree.' : 'The bright part is the piece. Circle it again if it\'s off, or tap Use my line.'); return; } $('ph-add').textContent = 'Part of it'; $('ph-cut').textContent = 'Not this';
  $('ph-add').setAttribute('aria-pressed', phPaint.sign > 0); $('ph-cut').setAttribute('aria-pressed', phPaint.sign < 0); $('ph-cut').disabled = !phPaint.thing; $('ph-done').textContent = phPaint.thing ? 'Done' : 'Cancel'; $('ph-say').textContent = !phPaint.thing ? 'Swipe your finger over the thing on the mat, roughly end to end. The page finds its edge.' : phPaint.sign > 0 ? 'Missed a part? Swipe over it. Took too much? Tap Not this, then swipe over the extra.' : 'Swipe over anything that shouldn\'t be part of it.'; }
function phLift() { // the circled part becomes a piece
  const P = phPaint, l = P.loop, box = l && Math.max(...l.map(q => q[0])) - Math.min(...l.map(q => q[0])), a = l && Math.abs(l.reduce((t, q, i) => { const r = l[(i + 1) % l.length]; return t + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2; P.oops = ''; if (!l) return phBrush();
  const at = place(pic, res.W, res.H), got = l.length > 5 && a > 0.0002 && a > box * box * 0.12 ? liftThing(pic, l, P.tight, 0.13 / at.w) : null; if (!got) { P.oops = 'Draw a loop all the way around it.'; return phBrush(); }
  if (!P.thing) { P.thing = { id: rid(), kind: 'piece', name: 'Photo piece ' + (pic.things.filter(t => t.kind === 'piece').length + 1), mode: 'one', ver: 0, mask: got.mask }; pic.things.push(P.thing); }
  if (!P.tight && !got.snapped) P.oops = 'Couldn\'t find a clear edge, so this is your line.'; Object.assign(P.thing, { mask: got.mask, ring: got.ring, loop: l, tight: P.tight }); P.thing.ver++; phOverlay(); phBrush();
}
function phStroke(line) {
  if (phPaint.piece) { phPaint.loop = line; return phLift(); }
  const [w, h] = phGrid(pic), n = w * h, P = phPaint, r = Math.max(3, Math.round(PG * 0.018 / Math.sqrt(pic.z))); P.yes = P.yes || new Uint8Array(n); P.no = P.no || new Uint8Array(n); const [to, un] = P.sign > 0 ? [P.yes, P.no] : [P.no, P.yes];
  for (let i = 0; i < line.length; i++) { const a = line[Math.max(0, i - 1)], b = line[i], m = Math.max(1, Math.ceil(Math.hypot((b[0] - a[0]) * w, (b[1] - a[1]) * h) / 2)); for (let t = 0; t <= m; t++) { const X = Math.round((a[0] + (b[0] - a[0]) * t / m) * w), Y = Math.round((a[1] + (b[1] - a[1]) * t / m) * h); for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r && X + x >= 0 && Y + y >= 0 && X + x < w && Y + y < h) { const q = (Y + y) * w + X + x; to[q] = 1; un[q] = 0; } } }
  if (!P.yes.includes(1)) return; const mask = PhotoCut.snap(phRead(pic), P.yes, P.no);
  if (!P.thing) { P.thing = { id: rid(), kind: 'swipe', name: 'Thing ' + (pic.things.filter(t => t.kind === 'swipe').length + 1), mode: 'around', ver: 0, mask }; pic.things.push(P.thing); }
  Object.assign(P.thing, { mask, yes: P.yes, no: P.no }); P.thing.ver++; phOverlay(); phBrush();
}
function phFinish() { const t = phPaint.thing; if (t && phPaint.isNew && !phPaint.piece) { const [w, h] = phGrid(pic); let c = 0; for (const v of t.mask) c += v; if (c < w * h / phCount() * 1.6 * (1 / pic.z ** 2)) t.mode = 'one'; } phPaint = null; phThings(); draw(true); }

// ---------- remembered in this browser ----------
let phBase = null; const phOpen = () => phBase || (phBase = new Promise((r, j) => { const q = indexedDB.open('scrap-puzzle-photos', 1); q.onupgradeneeded = () => q.result.createObjectStore('photos', { keyPath: 'id' }); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); }));
async function phDB(op, v) { try { const d = await phOpen(); return await new Promise((r, j) => { const q = d.transaction('photos', op === 'getAll' ? 'readonly' : 'readwrite').objectStore('photos')[op](...(op === 'getAll' ? [] : [v])); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); }); } catch (e) { return null; } }
const phWait = new Map(); function phSave(p) { clearTimeout(phWait.get(p.id)); phWait.set(p.id, setTimeout(() => { if (photos.includes(p)) phDB('put', { id: p.id, at: p.at, type: p.type, data: p.data, rot: p.rot, z: p.z, cx: p.cx, cy: p.cy, cut: { ...p.cut }, looked: p.looked, things: p.things.map(({ id, kind, name, mode, ver, mask, parts, yes, no, ring, loop, tight }) => ({ id, kind, name, mode, ver, mask, parts, yes, no, ring, loop, tight })) }); }, 500)); }
async function phMake(data, type, old) {
  const img = new Image(), src = URL.createObjectURL(new Blob([data], { type })), ok = await new Promise(r => { img.onload = () => r(img.naturalWidth > 0); img.onerror = () => r(false); img.src = src; }); if (!ok) { URL.revokeObjectURL(src); return null; }
  const p = { id: rid(), at: Date.now(), rot: 0, z: 1, cx: 0.5, cy: 0.5, things: [], looked: '', cut: { seed: 1, mix: 0.5, ...feelCut() }, ...old, img, src, data, type }; const [w, h] = phGrid(p); p.things = p.things.filter(t => t.mask && t.mask.length === w * h); if (p.cut.mix == null) p.cut.mix = 0.5; phRender(p); return p;
}
async function phRestore() { const all = (await phDB('getAll')) || []; for (const o of all.sort((a, b) => a.at - b.at).slice(-12)) { const p = await phMake(o.data, o.type, o).catch(() => null); if (p) photos.push(p); } if (!photos.length) return; const p = photos.find(q => q.id === st.photo) || photos[photos.length - 1]; if (!pic) { pic = p; phTray(); phThings(); draw(); } }

function phInit() {
  const mk = (id, list, fn) => $(id).append(...list.map(([v, t]) => { const b = mkBtn('chip', t, () => { fn(v); draw(); }); b.dataset.v = v; return b; }));
  mk('phlines', [['bold', 'Easy to see'], ['real', 'Real laser width'], ['off', 'Hide them']], v => { phLines = v; });
  mk('phink', [['white', 'White underneath'], ['wood', 'Straight on the wood']], v => { phWood = v === 'wood'; });
  mk('phfeel', FEELS, v => { pic.cut.feel = v; });
  for (const [id, k] of [['phfollow', 'mix'], ['phflow', 'flow'], ['phvary', 'vary']]) $(id).oninput = e => { pic.cut[k] = +e.target.value; draw(); };
  $('printpic').onchange = async e => {
    const files = [...(e.target.files || [])]; e.target.value = ''; const fresh = [], hadNone = !photos.length; let bad = 0, over = 0;
    for (const f of files) { if (photos.length >= 12) { over++; continue; } const p = await f.arrayBuffer().then(d => phMake(d, f.type)).catch(() => null); if (!p) { bad++; continue; } p.at += fresh.length; photos.push(p); fresh.push(p); }
    if (fresh.length) { if (hadNone && localsOn()) { st.locals.marker = false; loRows(); } if (hadNone && ['rect', 'tall', 'square'].includes(st.shape) && !st.ratio) st.shape = 'photo'; phUse(fresh[0]); fresh.forEach(phSave); }
    if (bad || over) { $('phnote').textContent = bad ? `${bad === 1 ? 'One picture' : bad + ' pictures'} didn't open. Try a JPEG or PNG.` : 'Twelve photos is the limit. Remove one to add another.'; }
    for (const p of fresh) if (photos.includes(p)) await phLook(p);
  };
  $('phzoom').oninput = e => { pic.z = +e.target.value; phMove(); };
  $('nophoto').onclick = () => { st.src = 'art'; if (st.shape === 'photo') st.shape = 'rect'; draw(); };
  $('phmatch').onclick = () => { st.shape = 'photo'; st.ratio = 0; phAspect(); pic.z = 1; draw(); };
  $('phturn').onclick = () => { const p = pic, [w, h] = phGrid(p); for (const t of p.things) { t.mask = turnMask(t.mask, w, h); t.ver++; for (const k of ['ring', 'loop']) if (t[k]) t[k] = t[k].map(q => [1 - q[1], q[0]]); for (const k of ['yes', 'no']) if (t[k]) t[k] = turnMask(t[k], w, h); if (t.parts) t.parts = t.parts.map(m => turnMask(m, w, h)); } p.rot = (p.rot + 1) % 4; [p.cx, p.cy] = [1 - p.cy, p.cx]; phRender(p); if (st.shape === 'photo') phAspect(); phTray(); phThings(); draw(); if (!p.things.some(t => t.kind === 'face')) phLook(p); };
  $('phreset').onclick = () => { Object.assign(pic, { z: 1, cx: 0.5, cy: 0.5 }); phMove(); };
  $('phswipe').onclick = () => phStart(null); $('phpiece').onclick = $('lopiece').onclick = () => phStart(null, true); $('ph-add').onclick = () => { if (phPaint.piece) { phPaint.tight = false; return phLift(); } phPaint.sign = 1; phBrush(); }; $('ph-cut').onclick = () => { if (phPaint.piece) { phPaint.tight = true; return phLift(); } phPaint.sign = -1; phBrush(); }; $('ph-done').onclick = phFinish;
  // one finger drags or swipes, two fingers pinch, arrow keys nudge
  const mat = $('mat'), pts = new Map();
  const perPx = () => { const g = mat.querySelector('svg'), m = g && g.getScreenCTM(), u = Math.max(res.W, res.H) / 9; return m ? { s: u / m.a, m, u } : null; };
  const inPhoto = (x, y) => { const q = perPx(), a = place(pic, res.W, res.H); return [((x - q.m.e) / q.m.a * q.u - a.x) / a.w, ((y - q.m.f) / q.m.d * q.u - a.y) / a.h]; };
  const zoomAt = (z, x, y) => { const q = perPx(); if (!q) return; const [fx, fy] = inPhoto(x, y), X = (x - q.m.e) / q.m.a * q.u, Y = (y - q.m.f) / q.m.d * q.u; pic.z = Math.min(5, Math.max(1, z)); const b = place(pic, res.W, res.H); pic.cx = fx + (res.W / 2 - X) / b.w; pic.cy = fy + (res.H / 2 - Y) / b.h; };
  const mid = () => { const v = [...pts.values()]; return v.length > 1 ? [(v[0][0] + v[1][0]) / 2, (v[0][1] + v[1][1]) / 2, Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1])] : [...v[0], 0]; }, tilt = () => { const v = [...pts.values()]; return v.length > 1 ? Math.atan2(v[1][1] - v[0][1], v[1][0] - v[0][0]) : null; };
  const drop = () => { const l = document.getElementById('pzline'); if (l) l.remove(); if (phPaint) phPaint.line = null; };
  mat.addEventListener('pointerdown', e => { if (!(photoOn() || exMove) || (e.button && e.pointerType === 'mouse') || pts.size > 1) return; pts.set(e.pointerId, [e.clientX, e.clientY]); try { mat.setPointerCapture(e.pointerId); } catch (x) {} if (phPaint) { drop(); if (pts.size === 1) phPaint.line = [inPhoto(e.clientX, e.clientY)]; } });
  mat.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId) || !(photoOn() || exMove)) return; const a = mid(), t0 = tilt(); pts.set(e.pointerId, [e.clientX, e.clientY]); const b = mid(), q = perPx(); if (!q) return;
    if (exMove) { const m = exMove, c = v => Math.min(1, Math.max(0, v)); m.x = c(m.x + (b[0] - a[0]) * q.s / res.W); m.y = c(m.y + (b[1] - a[1]) * q.s / res.H); if (a[2] > 10 && b[2] > 10) { m.s = Math.min(1.2, Math.max(0.08, m.s * b[2] / a[2])); let d = (tilt() - t0) * 180 / Math.PI; if (Math.abs(d) < 60) m.a = (m.a + d) % 360; } exUI(); return; }
    if (phPaint && phPaint.line) { phPaint.line.push(inPhoto(e.clientX, e.clientY)); let l = document.getElementById('pzline'); if (!l) { l = document.createElementNS('http://www.w3.org/2000/svg', 'path'); l.id = 'pzline'; l.setAttribute('class', phPaint.sign > 0 ? 'yes' : 'no'); mat.querySelector('svg').append(l); } const im = document.getElementById('pzimg'), g = k => +im.getAttribute(k); l.setAttribute('d', 'M' + phPaint.line.map(v => (g('x') + v[0] * g('width')).toFixed(3) + ' ' + (g('y') + v[1] * g('height')).toFixed(3)).join('L')); return; }
    if (phPaint && pts.size < 2) return;
    const at = place(pic, res.W, res.H); pic.cx -= (b[0] - a[0]) * q.s / at.w; pic.cy -= (b[1] - a[1]) * q.s / at.h; place(pic, res.W, res.H); if (a[2] > 10 && b[2] > 10) zoomAt(pic.z * b[2] / a[2], b[0], b[1]); phMove();
  });
  const up = e => { if (!pts.delete(e.pointerId)) return; if (phPaint && phPaint.line) { const l = phPaint.line; if (e.type === 'pointerup') setTimeout(() => { drop(); if (phPaint) phStroke(l); }, 0); else drop(); } };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) mat.addEventListener(t, up);
  mat.addEventListener('wheel', e => { if (!photoOn() || !e.ctrlKey) return; e.preventDefault(); zoomAt(pic.z * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY); phMove(); }, { passive: false });
  mat.addEventListener('keydown', e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d || !(photoOn() || exMove)) return; e.preventDefault(); if (exMove) { exMove.x = Math.min(1, Math.max(0, exMove.x + d[0] * 0.02)); exMove.y = Math.min(1, Math.max(0, exMove.y + d[1] * 0.02)); exUI(); return; } const a = place(pic, res.W, res.H); pic.cx -= d[0] * res.W * 0.03 / a.w; pic.cy -= d[1] * res.H * 0.03 / a.h; phMove(); });
  exInit(); exRows(); loInit(); loRows(); phRestore();
}

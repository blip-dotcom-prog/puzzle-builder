// PhotoCut: grows puzzle pieces out of a photo, so the cuts settle on the picture's own lines.
// 1. Read color edges and the direction the picture flows. 2. Spread seeds and grow each one, paying a toll to cross an edge.
// 3. Remove anything too thin to survive as wood. 4. Trace shared borders once, smooth them, 5. add keys that never touch another cut.
(function (root) {
  'use strict';
  const rng = s => { let a = (s * 2654435761 + 1013904223) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const area = p => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
  const pip = (p, q) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > p[1]) !== (q[j][1] > p[1]) && p[0] < (q[j][0] - q[i][0]) * (p[1] - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; return c; };
  const segD = (p, a, b) => { const x = b[0] - a[0], y = b[1] - a[1], L = x * x + y * y, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / L)) : 0; return Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * y); };

  // ---------- reading the photo ----------
  function blur(a, w, h, s) { // three box passes, close to a gaussian
    const r = Math.max(1, Math.round(s)), t = new Float32Array(a.length); let src = Float32Array.from(a), dst = t;
    for (let n = 0; n < 3; n++) for (const [len, cnt, st, ln] of [[w, h, 1, w], [h, w, w, 1]]) {
      for (let c = 0; c < cnt; c++) { const o = c * ln; let sum = 0; for (let i = -r; i <= r; i++) sum += src[o + Math.min(len - 1, Math.max(0, i)) * st]; for (let i = 0; i < len; i++) { dst[o + i * st] = sum / (2 * r + 1); sum += src[o + Math.min(len - 1, i + r + 1) * st] - src[o + Math.max(0, i - r) * st]; } }
      [src, dst] = [dst, src];
    }
    return src;
  }
  function toLab(px, w, h) {
    const n = w * h, L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n), lin = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    for (let i = 0; i < n; i++) { const r = lin[px[i * 4]], g = lin[px[i * 4 + 1]], b = lin[px[i * 4 + 2]], l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b); L[i] = 0.2105 * l + 0.7936 * m - 0.0041 * s; A[i] = 2 * (1.978 * l - 2.4286 * m + 0.4506 * s); B[i] = 2 * (0.0259 * l + 0.7828 * m - 0.8087 * s); }
    return [L, A, B];
  }
  function read(px, w, h) {
    const n = w * h, lab = toLab(px, w, h), s = Math.max(1, w / 260), sm = lab.map(c => blur(c, w, h, s)), xx = new Float32Array(n), xy = new Float32Array(n), yy = new Float32Array(n), edge = new Float32Array(n);
    for (const c of sm) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, gx = c[y * w + Math.min(w - 1, x + 1)] - c[y * w + Math.max(0, x - 1)], gy = c[Math.min(h - 1, y + 1) * w + x] - c[Math.max(0, y - 1) * w + x]; xx[i] += gx * gx; xy[i] += gx * gy; yy[i] += gy * gy; }
    for (let i = 0; i < n; i++) edge[i] = Math.sqrt(xx[i] + yy[i]);
    const so = Float32Array.from(edge).sort(), hi = Math.max(0.03, so[Math.floor(n * 0.96)]), lo = Math.min(hi * 0.35, so[Math.floor(n * 0.5)]);
    for (let i = 0; i < n; i++) edge[i] = Math.min(1, Math.max(0, (edge[i] - lo) / (hi - lo)));
    // Direction of flow, from near and far, so a calm sky takes its direction from what surrounds it.
    const m = Math.max(w, h), near = [xx, xy, yy].map(t => blur(t, w, h, m / 45)), far = [xx, xy, yy].map(t => blur(t, w, h, m / 12)), tx = new Float32Array(n), ty = new Float32Array(n), coh = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = near[0][i] + 0.15 * far[0][i], b = near[1][i] + 0.15 * far[1][i], c = near[2][i] + 0.15 * far[2][i], d = Math.hypot(a - c, 2 * b), th = 0.5 * Math.atan2(2 * b, a - c) + Math.PI / 2; tx[i] = Math.cos(th); ty[i] = Math.sin(th); coh[i] = d / (a + c + 1e-7); }
    let e0 = 0; for (let i = 0; i < n; i++) e0 += near[0][i] + near[2][i];
    const busy = blur(edge, w, h, m / 30), top = Float32Array.from(busy).sort()[Math.floor(n * 0.95)] || 1; for (let i = 0; i < n; i++) busy[i] = Math.min(1, busy[i] / top);
    return { w, h, lab, sm, edge, tx, ty, coh, busy, near, far, e0: e0 / n + 1e-9 };
  }
  // Steer by two pictures at once: a photo and the plan a feeling makes. m: 0 is all photo, 1 is all feeling.
  function blend(A, B, m) {
    const n = A.edge.length, a = Math.min(1, 2 - 2 * m), b = Math.min(1, 2 * m), edge = new Float32Array(n), tx = new Float32Array(n), ty = new Float32Array(n), coh = new Float32Array(n), ka = (1 - m) / A.e0, kb = m / B.e0;
    for (let i = 0; i < n; i++) { edge[i] = Math.max(A.edge[i] * a, B.edge[i] * b); const T = c => ka * (A.near[c][i] + 0.15 * A.far[c][i]) + kb * (B.near[c][i] + 0.15 * B.far[c][i]), x = T(0), y = T(1), z = T(2), d = Math.hypot(x - z, 2 * y), th = 0.5 * Math.atan2(2 * y, x - z) + Math.PI / 2; tx[i] = Math.cos(th); ty[i] = Math.sin(th); coh[i] = d / (x + z + 1e-7); }
    return { ...A, edge, tx, ty, coh };
  }
  // The outline of a silhouette: one smooth ring per separate part, biggest first.
  function rings(mask, w, h) {
    return trace(Int32Array.from(mask), w, h).filter(a => a.loop).map(a => { let p = a.pts.slice(0, -1); for (let t = 0; t < 5; t++) p = p.map((v, i) => { const x = p[(i - 1 + p.length) % p.length], y = p[(i + 1) % p.length]; return [v[0] / 2 + (x[0] + y[0]) / 4, v[1] / 2 + (x[1] + y[1]) / 4]; }); const m = Math.floor(p.length / 2); return [...rdp(p.slice(0, m + 1), 0.35).slice(0, -1), ...rdp([...p.slice(m), p[0]], 0.35).slice(0, -1)]; }).filter(p => p.length > 3).sort((x, y) => Math.abs(area(y)) - Math.abs(area(x)));
  }

  // ---------- growing ----------
  const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 1], [-2, 1], [2, -1], [-2, -1], [1, 2], [-1, 2], [1, -2], [-1, -2]].map(([x, y]) => [x, y, Math.hypot(x, y)]);
  // Every pixel goes to the seed it is cheapest to reach. src: list of [label, [pixels]].
  function growAll(R, src, zone, k) {
    const { w, h, edge, tx, ty, coh, busy } = R, n = w * h, D = new Float32Array(n).fill(1e9), lab = new Int32Array(n);
    const Q = 6, heads = []; let top = 0; const push = (i, d) => { const b = Math.floor(d * Q); (heads[b] || (heads[b] = [])).push(i); if (b > top) top = b; };
    for (const [l, pix] of src) for (const i of pix) { D[i] = 0; lab[i] = l; push(i, 0); }
    const done = new Uint8Array(n), long = 1 + 3.2 * k.flow;
    for (let b = 0; b <= top; b++) { const q = heads[b]; if (!q) continue; for (let z = 0; z < q.length; z++) {
      const i = q[z]; if (done[i]) continue; done[i] = 1; const x = i % w, y = (i - x) / w, d0 = D[i], a = 1 + (long - 1) * Math.min(1, coh[i] * 1.6), dens = 1 + k.vary * 1.3 * busy[i];
      for (let e = 0; e < 16; e++) {
        const dx = NB[e][0], dy = NB[e][1], X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (done[j] || zone[j] !== zone[i]) continue;
        if (e > 7) { const h1 = (y + (dy > 0 ? dy >> 1 : -(-dy >> 1))) * w + x + (dx > 0 ? dx >> 1 : -(-dx >> 1)); if (zone[h1] !== zone[i]) continue; }
        const al = dx * tx[i] + dy * ty[i], ac = dx * ty[i] - dy * tx[i], c = Math.sqrt(al * al / a + ac * ac * a) * dens + NB[e][2] * k.toll * (edge[i] + edge[j]) * 0.5, d = d0 + c;
        if (d < D[j]) { D[j] = d; lab[j] = lab[i]; push(j, d); }
      } } heads[b] = null; }
    return lab;
  }
  function comps(lab, w, h) { // connected parts of equal label; 0 is outside
    const n = w * h, id = new Int32Array(n).fill(-1), list = [], st = new Int32Array(n);
    for (let s = 0; s < n; s++) if (lab[s] && id[s] < 0) { let t = 0, c = 0; st[t++] = s; id[s] = list.length; while (t) { const i = st[--t], x = i % w; c++; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && id[j] < 0 && lab[j] === lab[s]) { id[j] = list.length; st[t++] = j; } } list.push({ l: lab[s], n: c }); }
    return { id, list };
  }
  // Distance from every pixel to the nearest different label (chamfer).
  function rimDist(lab, w, h) {
    const n = w * h, D = new Float32Array(n).fill(1e6);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!lab[i]) { D[i] = 0; continue; } if (!x || !y || x === w - 1 || y === h - 1 || lab[i - 1] !== lab[i] || lab[i + 1] !== lab[i] || lab[i - w] !== lab[i] || lab[i + w] !== lab[i]) D[i] = 0.5; }
    const S = Math.SQRT2; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (x) D[i] = Math.min(D[i], D[i - 1] + 1); if (y) { D[i] = Math.min(D[i], D[i - w] + 1); if (x) D[i] = Math.min(D[i], D[i - w - 1] + S); if (x < w - 1) D[i] = Math.min(D[i], D[i - w + 1] + S); } }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (x < w - 1) D[i] = Math.min(D[i], D[i + 1] + 1); if (y < h - 1) { D[i] = Math.min(D[i], D[i + w] + 1); if (x) D[i] = Math.min(D[i], D[i + w - 1] + S); if (x < w - 1) D[i] = Math.min(D[i], D[i + w + 1] + S); } }
    return D;
  }
  // Keep only what is thick enough to be wood: shrink every piece, keep its biggest core, then grow the cores back until they meet.
  function thicken(lab, zone, w, h, r, pure) {
    const n = w * h, D = rimDist(lab, w, h), core = new Int32Array(n); for (let i = 0; i < n; i++) if (lab[i] && D[i] > (pure.has(lab[i]) ? Math.min(r, 1.3) : r)) core[i] = lab[i];
    const { id, list } = comps(core, w, h), best = new Map(); list.forEach((c, i) => { if (!best.has(c.l) || list[best.get(c.l)].n < c.n) best.set(c.l, i); });
    const keep = new Set([...best.values()].filter(i => list[i].n > r * r * 0.8 || pure.has(list[i].l))), out = new Int32Array(n), C = new Float32Array(n).fill(1e9), heads = []; let top = 0;
    const push = (i, d) => { const b = Math.floor(d * 4); (heads[b] || (heads[b] = [])).push(i); if (b > top) top = b; };
    for (let i = 0; i < n; i++) if (core[i] && keep.has(id[i])) { out[i] = core[i]; C[i] = 0; push(i, 0); }
    if (!top && !heads[0]) return lab;
    for (let b = 0; b <= top; b++) { const q = heads[b]; if (!q) continue; for (let z = 0; z < q.length; z++) { const i = q[z], x = i % w, y = (i - x) / w; if (Math.floor(C[i] * 4) !== b) continue; for (let e = 0; e < 8; e++) { const X = x + NB[e][0], Y = y + NB[e][1]; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (!lab[j]) continue; if (e > 3 && (!lab[y * w + X] || !lab[Y * w + x])) continue; const d = C[i] + NB[e][2] + (lab[j] !== out[i] ? r * 0.7 : 0) + (zone[j] !== zone[i] ? r * 3 : 0) + (pure.has(out[i]) !== pure.has(lab[j]) ? r * 6 : 0); if (d < C[j] - 1e-4) { C[j] = d; out[j] = out[i]; push(j, d); } } } heads[b] = null; }
    return out;
  }
  function tidy(lab, w, h) { // one connected part per label, and no two pieces that touch only at a corner
    for (let pass = 0; pass < 12; pass++) {
      let moved = false; const { id, list } = comps(lab, w, h), best = new Map(); list.forEach((c, i) => { if (!best.has(c.l) || list[best.get(c.l)].n < c.n) best.set(c.l, i); });
      if (list.length !== best.size) { for (let r = 0; r < 200; r++) { let left = 0; for (let i = 0; i < lab.length; i++) if (lab[i] && id[i] >= 0 && best.get(list[id[i]].l) !== id[i]) { const x = i % w; let got = 0; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < lab.length && lab[j] && (id[j] < 0 || best.get(list[id[j]].l) === id[j])) got = lab[j]; if (got) { lab[i] = got; id[i] = -1; } else left++; } if (!left) break; } moved = true; }
      for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) { const i = y * w + x, a = lab[i], b = lab[i + 1], c = lab[i + w], d = lab[i + w + 1]; if (a === d && a !== b && a !== c) { if (b) lab[i + 1] = a || c || b; else if (c) lab[i + w] = a || c; else { lab[i] = 0; } if (!a) { lab[i + 1] = b; lab[i] = b; } moved = true; } else if (b === c && b !== a && b !== d) { if (b) { if (a) lab[i] = b; else if (d) lab[i + w + 1] = b; else lab[i + 1] = 0; } else lab[i + 1] = a; moved = true; } }
      if (!moved) break;
    }
    return lab;
  }

  // ---------- borders ----------
  function trace(lab, w, h) {
    const W = w + 1, at = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? 0 : lab[y * w + x];
    // edges out of a lattice point: 0 right, 1 down, 2 left, 3 up. Returns the labels on its left and right, or null when it isn't a border.
    const side = (x, y, d) => { const q = d === 0 ? [at(x, y - 1), at(x, y)] : d === 1 ? [at(x, y), at(x - 1, y)] : d === 2 ? [at(x - 1, y), at(x - 1, y - 1)] : [at(x - 1, y - 1), at(x, y - 1)]; return q[0] === q[1] ? null : q; };
    const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1], deg = new Uint8Array(W * (h + 1)); for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) { let c = 0; for (let d = 0; d < 4; d++) if (side(x, y, d)) c++; deg[y * W + x] = c; }
    const used = new Uint8Array(W * (h + 1) * 4), arcs = [];
    const walk = (x, y, d) => { const s = side(x, y, d), pts = [[x, y]], x0 = x, y0 = y; for (;;) { used[(y * W + x) * 4 + d] = 1; x += DX[d]; y += DY[d]; used[(y * W + x) * 4 + (d + 2) % 4] = 1; pts.push([x, y]); if (deg[y * W + x] > 2 || (x === x0 && y === y0)) break; let nd = -1; for (const t of [d, (d + 1) % 4, (d + 3) % 4]) if (side(x, y, t)) nd = t; d = nd; } arcs.push({ l: s[0], r: s[1], pts, loop: deg[y0 * W + x0] < 3 }); };
    for (const need of [true, false]) for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) if ((deg[y * W + x] > 2) === need) for (let d = 0; d < 4; d++) if (side(x, y, d) && !used[(y * W + x) * 4 + d]) walk(x, y, d);
    return arcs;
  }
  function rdp(p, tol) {
    if (p.length < 3) return p.slice(); const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1; const st = [[0, p.length - 1]];
    while (st.length) { const [a, b] = st.pop(); let m = 0, k = -1; for (let i = a + 1; i < b; i++) { const d = segD(p[i], p[a], p[b]); if (d > m) { m = d; k = i; } } if (m > tol) { keep[k] = 1; st.push([a, k], [k, b]); } }
    return p.filter((_, i) => keep[i]);
  }
  const lenOf = p => { let L = 0; for (let i = 1; i < p.length; i++) L += dist(p[i - 1], p[i]); return L; };
  function sampleAt(p, cum, s) { let i = 1; while (i < p.length - 1 && cum[i] < s) i++; const t = Math.max(0, Math.min(1, (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1))); return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t]; }

  // ---------- Japanese mode ----------
  // The few slopes the cuts may take: level, plus the two that run strongest through the picture. Angles in degrees, 0 to 180.
  function slopes(R) {
    const H = new Float64Array(180), n = R.w * R.h; for (let i = 0; i < n; i++) { const a = Math.round((Math.atan2(R.ty[i], R.tx[i]) * 180 / Math.PI + 360)) % 180; H[a] += R.edge[i] * R.coh[i]; }
    const S = H.map((_, a) => { let t = 0; for (let d = -9; d <= 9; d++) t += H[(a + d + 180) % 180] * (10 - Math.abs(d)); return t; }), off = (a, b) => { const d = Math.abs(a - b) % 180; return Math.min(d, 180 - d); }, out = [0];
    while (out.length < 3) { let b = -1; for (let a = 0; a < 180; a++) if (out.every(q => off(q, a) >= 30) && (b < 0 || S[a] > S[b])) b = a; if (b < 0) break; out.push(b > 82 && b < 98 ? 90 : b); } return out;
  }
  // Split the board with straight lines, one at a time, biggest part first. Lines like to run along edges in the picture and to end on shapes. zone: key pieces and figures to respect.
  function lattice(R, o, q) {
    const { w, h, n, zone, calm, keyOf, avg, rand, inside } = q, J = o.japan, sx = o.W / w, rad = Math.sqrt(avg), lab = new Int32Array(n), lines = [], joints = [], tMin = rad * 0.42; let next = 0;
    let em = 0; for (let i = 0; i < n; i++) em += R.edge[i]; em = em / n || 1; const lock = J.lock ? q.lockZone : 0, isLock = i => lock && Math.floor(zone[i] / 1000) === lock;
    // how close each spot is to a shape
    const D = new Float32Array(n).fill(1e6); for (let i = 0; i < n; i++) if (keyOf(i)) D[i] = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (x) D[i] = Math.min(D[i], D[i - 1] + 1); if (y) D[i] = Math.min(D[i], D[i - w] + 1); } for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (x < w - 1) D[i] = Math.min(D[i], D[i + 1] + 1); if (y < h - 1) D[i] = Math.min(D[i], D[i + w] + 1); }
    const Dl = new Float32Array(n).fill(1e6); if (lock) { for (let i = 0; i < n; i++) if (isLock(i)) Dl[i] = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (x) Dl[i] = Math.min(Dl[i], Dl[i - 1] + 1); if (y) Dl[i] = Math.min(Dl[i], Dl[i - w] + 1); } for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (x < w - 1) Dl[i] = Math.min(Dl[i], Dl[i + 1] + 1); if (y < h - 1) Dl[i] = Math.min(Dl[i], Dl[i + w] + 1); } }
    // small pieces near the group, big quiet ones away from it
    const g = J.focus, dens = new Float32Array(n), gr = Math.max(w, h) * 0.26; for (let i = 0; i < n; i++) { const x = i % w, y = (i - x) / w; dens[i] = (g ? 0.42 + 1.9 * Math.exp(-(((x - g[0] / sx) / gr) ** 2 + ((y - g[1] / sx) / gr) ** 2)) : 1) + 0.5 * q.vary * R.busy[i]; }
    const reg = new Map(), take = pix => { const l = ++next; let d = 0; for (const i of pix) { lab[i] = l; d += dens[i]; } reg.set(l, { l, pix, d }); return l; };
    const split = pix => { const mark = new Set(pix), out = []; for (const s of pix) { if (!mark.has(s)) continue; const part = [s]; mark.delete(s); for (let k = 0; k < part.length; k++) { const i = part[k], x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (mark.has(j)) { mark.delete(j); part.push(j); } } out.push(part); } return out; };
    const cells = new Map(); for (let i = 0; i < n; i++) if (zone[i] && !keyOf(i)) (cells.get(zone[i]) || cells.set(zone[i], []).get(zone[i])).push(i); for (const c of cells.values()) for (const p of split(c)) take(p);
    const walk = (r, a, c) => { // everything a line meets on its way through region r
      const t = a * Math.PI / 180, ux = Math.cos(t), uy = Math.sin(t), nx = -uy, ny = ux, L = w + h, out = { len: 0, edge: 0, key: 0, lock: 0, calm: 0, runs: 0, hug: 0, ends: [] }; let on = false, lastKey = false, was = null;
      const bx = nx * c, by = ny * c; for (let s = -L; s <= L; s++) { const x = Math.floor(bx + ux * s), y = Math.floor(by + uy * s); if (x < 0 || y < 0 || x >= w || y >= h) { if (on) out.ends.push(was); on = false; continue; } const i = y * w + x; if (lab[i] === r.l) { if (!on) { if (!lastKey) out.runs++; out.ends.push([x, y]); } on = true; lastKey = false; out.len++; out.edge += R.edge[i]; if (calm[i]) out.calm++; if (D[i] < tMin * 0.8) out.hug++; if (Dl[i] < tMin * 0.78) out.lock++; was = [x, y]; } else { if (on) out.ends.push(was); on = false; if (keyOf(i)) { out.key++; lastKey = true; if (isLock(i)) out.lock++; } else if (zone[i]) lastKey = false; } } return out; };
    const cut = (r, a, c) => { const t = a * Math.PI / 180, nx = -Math.sin(t), ny = Math.cos(t), A = [], B = []; for (const i of r.pix) { const x = i % w + 0.5, y = Math.floor(i / w) + 0.5; (x * nx + y * ny > c ? A : B).push(i); } if (!A.length || !B.length) return false; for (const e of walk(r, a, c).ends) joints.push(e); reg.delete(r.l); for (const p of [...split(A), ...split(B)]) take(p); lines.push([nx, ny, c * sx]); return true; };
    for (const s of J.seams || []) { const t = s.a * Math.PI / 180, nx = -Math.sin(t), ny = Math.cos(t), c = (s.p[0] * nx + s.p[1] * ny) / sx, near = new Map(); // the lines the shapes stand on come first
      const px = s.p[0] / sx, py = s.p[1] / sx; for (const r of reg.values()) { const k = walk(r, s.a, c); if (k.len > tMin * 1.5) near.set(r, Math.min(...k.ends.map(e => Math.hypot(e[0] - px, e[1] - py)))); }
      for (const [r, d] of near) if (d < (s.reach || 1) / sx) cut(r, s.a, c); }
    const goal = Math.max(2, q.goal); for (let turn = 0, stuck = new Set(); turn < goal * 4 && reg.size < goal; turn++) {
      let r = null; for (const z of reg.values()) if (!stuck.has(z.l) && z.pix.length > avg * 0.45 && (!r || z.d > r.d)) r = z; if (!r) break;
      const S = r.pix.filter((_, i) => i % Math.max(1, Math.floor(r.pix.length / 700)) === 0); let best = null, bs = -1e9;
      for (const a of J.angles) { const t = a * Math.PI / 180, nx = -Math.sin(t), ny = Math.cos(t), V = S.map(i => { const x = i % w + 0.5, y = Math.floor(i / w) + 0.5; return [x * nx + y * ny, dens[i], x * ny - y * nx]; }).sort((x, y) => x[0] - y[0]); let W = 0; for (const v of V) W += v[1]; const cum = []; let z = 0; for (const v of V) cum.push(z += v[1]);
        const span = (from, to) => { let lo = 1e9, hi = -1e9; for (let i = from; i < to; i++) { if (V[i][2] < lo) lo = V[i][2]; if (V[i][2] > hi) hi = V[i][2]; } return Math.max(1, hi - lo); }, each = r.pix.length / S.length;
        for (let k = 0; k < 13; k++) { const f = 0.26 + 0.48 * (k + rand() * 0.6) / 13; let i = 0; while (i < V.length - 2 && cum[i] < W * f) i++; const c = V[i][0], K = walk(r, a, c); if (K.len < 4) continue;
          const na = i + 1, nb = V.length - na, wa = span(0, na), wb = span(na, V.length), ta = na * each / wa, tb = nb * each / wb, thin = Math.max(0, tMin * 1.35 - Math.min(ta, tb)) / tMin, long = Math.max(0, Math.max(wa / ta, wb / tb) - 3.4); let crowd = 0; for (const e of K.ends) for (const p of joints) { const d = Math.hypot(e[0] - p[0], e[1] - p[1]); if (d < tMin * 0.75) crowd += 1 - d / (tMin * 0.75); }
          const s = 0.9 * q.follow * Math.min(1.6, K.edge / K.len / em / 1.6) + (K.key > 3 ? 0.4 : 0) - Math.abs(f - 0.5) * 0.7 - thin * 5 - long * 0.9 - crowd * 0.8 - (K.runs > 1 ? 2.5 * (K.runs - 1) : 0) - Math.max(0, K.hug - tMin * 2.4) / rad * 1.5 - (K.lock ? 9 : 0) - K.calm / rad * 7 + rand() * 0.25; if (s > bs) { bs = s; best = [a, c]; } } }
      if (!best || bs < -3.2 || !cut(r, best[0], best[1])) stuck.add(r.l);
    }
    return { lab, next, lines };
  }

  // The finished cut. o: px (rgba at the crop shown on the puzzle), gw, gh, W, H (inches), poly (outline), N, seed,
  // follow, flow, vary (0 to 1), feel: 'soft' | 'facet' | 'classic', things: [{ mask, mode: 'whole' | 'around' | 'exact' }], woods, colors.
  function build(o) {
    if (!o.japan) return build1(o); let best = null, bs = 1e9; // look the finished cut over and try again if anything is off
    for (let t = 0; t < 5; t++) { const r = build1(t ? { ...o, seed: (o.seed | 0) + t * 7919 } : o), bad = crossings(r) * 50 + (r.stats.loose + r.stats.apart - 1 + r.broken) * 20 + (o.japan.lock && !r.held ? 3 : 0) + (r.pieces.length < o.N * 0.85 ? 1 : 0); if (bad < bs) { bs = bad; best = r; } if (!bad || (t > 1 && bad < 4)) break; } return best;
  }
  function crossings(r) {
    const S = [], g = new Map(), G = 0.12; r.lines.forEach((l, k) => { for (let i = 1; i < l.length; i++) S.push([l[i - 1], l[i], k, i]); }); r.poly.forEach((p, i) => S.push([p, r.poly[(i + 1) % r.poly.length], -1, i])); const O = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); let n = 0;
    for (const s of S) { const seen = new Set(); for (let x = Math.floor(Math.min(s[0][0], s[1][0]) / G); x <= Math.floor(Math.max(s[0][0], s[1][0]) / G); x++) for (let y = Math.floor(Math.min(s[0][1], s[1][1]) / G); y <= Math.floor(Math.max(s[0][1], s[1][1]) / G); y++) { const k = x * 4099 + y, c = g.get(k) || g.set(k, []).get(k); for (const z of c) if (!seen.has(z)) { seen.add(z); if (O(s[0], s[1], z[0]) * O(s[0], s[1], z[1]) < -1e-14 && O(z[0], z[1], s[0]) * O(z[0], z[1], s[1]) < -1e-14) n++; } c.push(s); } } return n;
  }
  function build1(o) {
    const w = o.gw, h = o.gh, n = w * h, R = o.read || read(o.px, w, h), rand = rng(o.seed | 0), sx = o.W / w, sy = o.H / h, inside = new Uint8Array(n);
    const rect = o.poly.length === 4; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) inside[y * w + x] = rect || pip([(x + 0.5) * sx, (y + 0.5) * sy], o.poly) ? 1 : 0;
    let inA = 0; for (let i = 0; i < n; i++) inA += inside[i]; const N = Math.max(3, Math.min(300, o.N)), avg = inA / N, rad = Math.sqrt(avg), thin = Math.max(1.6, rad * 0.13);
    const k = { flow: o.flow || 0, vary: o.vary || 0, toll: (o.follow == null ? 0.7 : o.follow) * rad * 0.55 };
    // Zones: a cut always runs along a zone's edge.
    const zone = new Int32Array(n), calm = new Uint8Array(n); for (let i = 0; i < n; i++) zone[i] = inside[i] ? 1 : 0; let nz = 1; const fixed = [], wholes = [], keyZ = [], cleanZ = [], pure = new Set(), ringOf = new Map(), zRing = new Map();
    for (const t of o.things || []) { if (t.mode === 'key') continue; const m = blur(Float32Array.from(t.mask), w, h, Math.max(1, thin * 0.45)); nz++; const pix = []; for (let i = 0; i < n; i++) if (m[i] > 0.5 && inside[i]) pix.push(i); if (pix.length < avg * 0.06) continue;
      if (t.mode === 'whole') { wholes.push(pix); for (const i of pix) calm[i] = 1; } else { for (const i of pix) zone[i] = nz; if (t.clean) cleanZ.push(nz); if (t.mode === 'exact') { fixed.push(nz); for (const i of pix) calm[i] = 1; } } }
    // A face can straddle zones. It belongs to the one that holds most of it.
    for (const pix of wholes) { const c = new Map(); for (const i of pix) c.set(zone[i], (c.get(zone[i]) || 0) + 1); const z = [...c].sort((a, b) => b[1] - a[1])[0][0]; for (const i of pix) zone[i] = z; }
    for (const t of o.things || []) if (t.mode === 'key') { nz++; let c = 0; for (let i = 0; i < n; i++) if (t.mask[i] && inside[i]) { zone[i] = nz; calm[i] = 1; c++; } if (c) { fixed.push(nz); keyZ.push(nz); if (t.ring) zRing.set(nz, t.ring); } }
    if (keyZ.length) for (let q = 0; q < wholes.length; q++) wholes[q] = wholes[q].filter(i => !keyZ.includes(zone[i])); for (let q = wholes.length - 1; q >= 0; q--) if (!wholes[q].length) wholes.splice(q, 1);
    { const { id, list } = comps(zone, w, h); for (let r = 0, left = 1; left && r < 300; r++) { left = 0; for (let i = 0; i < n; i++) if (zone[i] && id[i] >= 0 && list[id[i]].n < (keyZ.includes(list[id[i]].l) ? 12 : avg * 0.12)) { const x = i % w; let g = 0; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && zone[j] && id[j] !== id[i]) g = j + 1; if (g) { zone[i] = zone[g - 1]; id[i] = id[g - 1]; } else left++; } } for (let i = 0; i < n; i++) if (id[i] >= 0 && zone[i]) zone[i] = zone[i] * 1000 + id[i] % 1000; }
    let lab, lines = null, lockLab = 0; if (o.japan) { // straight cuts on a few slopes instead of grown pieces
      const kz = new Set(keyZ), keyOf = i => kz.has(Math.floor(zone[i] / 1000)), lockZone = o.japan.lock ? keyZ[(o.things || []).filter(t => t.mode === 'key').findIndex(t => t.lock)] || 0 : 0, L = lattice(R, o, { w, h, n, zone, calm, keyOf, avg, rand, inside, vary: k.vary, follow: o.follow == null ? 0.7 : o.follow, goal: N - keyZ.length, lockZone }); lab = L.lab; lines = L.lines; let label = L.next;
      for (const z of keyZ) { const l = ++label; let c = 0; for (let i = 0; i < n; i++) if (Math.floor(zone[i] / 1000) === z) { lab[i] = l; c++; } if (!c) continue; pure.add(l); if (zRing.has(z)) ringOf.set(l, zRing.get(z)); if (z === lockZone) lockLab = l; }
      for (const pix of wholes) { const c = new Map(); for (const i of pix) c.set(lab[i], (c.get(lab[i]) || 0) + 1); const b = [...c].filter(v => !pure.has(v[0])).sort((x, y) => y[1] - x[1])[0]; if (b) for (const i of pix) if (!pure.has(lab[i])) lab[i] = b[0]; }
      lab = tidy(lab, w, h);
    } else {
    // Seeds, shared out by area. Busy parts can take more.
    const cells = new Map(); for (let i = 0; i < n; i++) if (zone[i]) { const c = cells.get(zone[i]) || cells.set(zone[i], { pix: [], wt: 0, n: 0 }).get(zone[i]); if (!calm[i]) c.pix.push(i); c.wt += 1 + k.vary * 1.6 * R.busy[i]; }
    let label = 0; const src = []; const wl = wholes.map(pix => { const s = [++label, pix, zone[pix[0]], true]; src.push(s); return s; });
    let wt = 0; for (const c of cells.values()) wt += c.wt; const free = Math.max(1, N - wl.length - keyZ.length);
    for (const [z, c] of cells) {
      if (fixed.includes(Math.floor(z / 1000))) { if (keyZ.includes(Math.floor(z / 1000))) { pure.add(label + 1); if (zRing.has(Math.floor(z / 1000))) ringOf.set(label + 1, zRing.get(Math.floor(z / 1000))); } src.push([++label, [c.pix[0] || 0], z, true]); if (!c.pix.length) { for (let i = 0; i < n; i++) if (zone[i] === z) { src[src.length - 1][1] = [i]; break; } } continue; }
      const has = wl.filter(s => s[2] === z).length, want = Math.max(has ? 0 : 1, Math.round(free * c.wt / wt)), got = []; if (!c.pix.length) continue;
      for (let q = 0; q < want; q++) { let b = -1, bd = -1; for (let t = 0; t < 14; t++) { const i = c.pix[Math.floor(rand() * c.pix.length)], x = i % w, y = (i - x) / w; let d = 1e9; for (const [X, Y] of got) d = Math.min(d, Math.hypot(X - x, Y - y)); d *= 1 + k.vary * 0.6 * R.busy[i]; if (d > bd) { bd = d; b = i; } } got.push([b % w, (b - b % w) / w]); src.push([++label, [b], z, false]); }
    }
    for (let it = 0; it < 5; it++) {
      lab = growAll(R, src, zone, k); if (it === 4) break;
      const cx = new Float64Array(label + 1), cy = new Float64Array(label + 1), cn = new Float64Array(label + 1); for (let i = 0; i < n; i++) if (lab[i]) { const l = lab[i], q = 1 + k.vary * R.busy[i]; cx[l] += (i % w) * q; cy[l] += Math.floor(i / w) * q; cn[l] += q; }
      const bd = new Float64Array(label + 1).fill(1e9), bi = new Int32Array(label + 1).fill(-1); for (let i = 0; i < n; i++) { const l = lab[i]; if (l && !calm[i]) { const d = Math.hypot(i % w - cx[l] / cn[l], Math.floor(i / w) - cy[l] / cn[l]) + R.edge[i] * 2; if (d < bd[l]) { bd[l] = d; bi[l] = i; } } }
      for (const s of src) if (!s[3] && bi[s[0]] >= 0) s[1] = [bi[s[0]]];
    }
    }
    for (let i = 0; i < n; i++) if (!inside[i]) lab[i] = 0;
    lab = thicken(lab, zone, w, h, thin, pure); lab = tidy(thicken(lab, zone, w, h, thin * 0.8, pure), w, h);
    // Pieces far smaller than the rest join the neighbour they share the most border with.
    for (let pass = 0; pass < 4; pass++) { const sz = new Map(); for (let i = 0; i < n; i++) if (lab[i]) sz.set(lab[i], (sz.get(lab[i]) || 0) + 1); const small = [...sz].filter(([l, c]) => c < avg * 0.2 && !pure.has(l)).map(q => q[0]); if (!small.length) break; const sh = new Map(small.map(l => [l, new Map()])); for (let i = 0; i < n; i++) { const m = sh.get(lab[i]); if (!m) continue; const x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && lab[j] && lab[j] !== lab[i]) m.set(lab[j], (m.get(lab[j]) || 0) + (zone[j] === zone[i] ? 4 : 1)); }
      const to = new Map(); for (const [l, m] of sh) { const b = [...m].filter(q => !to.has(q[0]) && !pure.has(q[0])).sort((a, c) => c[1] - a[1])[0]; if (b && ![...to.values()].includes(l)) to.set(l, b[0]); } if (!to.size) break; for (let i = 0; i < n; i++) if (to.has(lab[i])) lab[i] = to.get(lab[i]); }
    tidy(lab, w, h);
    // A piece squeezed between key pieces can end up with nowhere for a knob. Join it to the neighbor it shares the most border with, and cut again.
    let r = null; for (let t = 0; t < 6; t++) { r = finish(o, R, lab, calm, { rad, thin, avg, rand, wholes, pure, zone, cleanZ, ringOf, lines, lockLab }); const odd = r.odd.filter(l => !pure.has(l)); if (!odd.length) break; let moved = 0; for (const l of odd) { const m = new Map(); for (let i = 0; i < n; i++) if (lab[i] === l) { const x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && lab[j] && lab[j] !== l && !pure.has(lab[j])) m.set(lab[j], (m.get(lab[j]) || 0) + 1); } const b = [...m].sort((x, y) => y[1] - x[1])[0]; if (b) { for (let i = 0; i < n; i++) if (lab[i] === l) lab[i] = b[0]; moved++; } } if (!moved) break; }
    return r;
  }

  function finish(o, R, lab, calm, q) {
    const w = o.gw, h = o.gh, sx = o.W / w, sy = o.H / h, u = q.rad * (sx + sy) / 2, feel = o.japan ? 'facet' : o.feel || 'soft', poly = o.poly, raw = trace(lab, w, h).filter(a => !(a.loop && (!a.l || !a.r) && a.pts.length < (w + h) * 0.7)); // a stray pixel of outside is not a hole
    // Work in inches. Points on the outline snap to the true outline.
    const cum = [0]; for (let i = 0; i < poly.length; i++) cum.push(cum[i] + dist(poly[i], poly[(i + 1) % poly.length])); const per = cum[poly.length], ccw = area(poly) > 0;
    const onto = p => { let bd = 1e9, bs = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], x = b[0] - a[0], y = b[1] - a[1], L = x * x + y * y || 1e-12, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / L)), d = Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * y); if (d < bd) { bd = d; bs = cum[i] + t * Math.sqrt(L); } } return bs % per; };
    const rimAt = s => { s = ((s % per) + per) % per; let i = 0; while (i < poly.length - 1 && cum[i + 1] <= s) i++; const a = poly[i], b = poly[(i + 1) % poly.length], t = (s - cum[i]) / (cum[i + 1] - cum[i] || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
    const rimRun = (s0, s1) => { const L = ((s1 - s0) % per + per) % per, out = [rimAt(s0)], stops = cum.slice(0, -1).map(c => ((c - s0) % per + per) % per).filter(d => d > 1e-6 && d < L - 1e-6).sort((a, b) => a - b); for (const d of stops) out.push(rimAt(s0 + d)); out.push(rimAt(s1)); return out; };
    const J = new Map(), jk = p => p[1] * (w + 1) + p[0]; for (const a of raw) if (!a.loop) for (const p of [a.pts[0], a.pts[a.pts.length - 1]]) if (!J.has(jk(p))) J.set(jk(p), { p: [p[0] * sx, p[1] * sy], rim: null, arcs: [] });
    for (const a of raw) if (!a.loop) { const A = J.get(jk(a.pts[0])), B = J.get(jk(a.pts[a.pts.length - 1])); a.A = A; a.B = B; if (!a.l || !a.r) { A.rim = B.rim = -1; } }
    for (const j of J.values()) if (j.rim === -1) { j.rim = onto(j.p); j.p = rimAt(j.rim); }
    const arcs = raw.map(a => { const p = a.pts.map(v => [v[0] * sx, v[1] * sy]); if (!a.loop) { p[0] = a.A.p; p[p.length - 1] = a.B.p; } return { l: a.l, r: a.r, loop: a.loop, A: a.A, B: a.B, rim: !a.l || !a.r, p, raw: p.slice() }; });
    // Smooth every shared border and the points where they meet.
    const inner = arcs.filter(a => !a.rim); for (const a of inner) if (!a.loop) { a.A.arcs.push([a, 0]); a.B.arcs.push([a, 1]); }
    const home = new Map(), pure = q.pure; { const c = new Map(); for (let i = 0; i < lab.length; i++) if (lab[i]) { const k = lab[i] * 1000 + Math.floor(q.zone[i] / 1000); c.set(k, (c.get(k) || 0) + 1); } for (const [k, v] of c) { const l = Math.floor(k / 1000); if (!home.has(l) || home.get(l)[1] < v) home.set(l, [k % 1000, v]); } }
    // Edges of a key piece or a hidden figure stay crisp, and a key piece carries no knobs: the pieces around it lock together and hold it.
    for (const a of inner) { a.pure = pure.has(a.l) || pure.has(a.r); const x = (home.get(a.l) || [0])[0], y = (home.get(a.r) || [0])[0]; a.clean = x !== y && (q.cleanZ.includes(x) || q.cleanZ.includes(y)); if (a.pure || a.clean) for (const j of [a.A, a.B]) if (j) j.hold = true; }
    const sig = (feel === 'soft' ? 0.13 : feel === 'classic' ? 0.1 : 0.07) * q.rad, steps = Math.round(Math.min(160, 2 * sig * sig + 6));
    for (let t = 0; t < steps; t++) {
      for (const a of inner) { if ((a.pure || a.clean) && t >= 5) continue; const p = a.p, m = p.length; if (a.loop) { const c = p.slice(0, -1), L = c.length, z = c.map((v, i) => { const x = c[(i - 1 + L) % L], y = c[(i + 1) % L]; return [v[0] * 0.5 + (x[0] + y[0]) * 0.25, v[1] * 0.5 + (x[1] + y[1]) * 0.25]; }); a.p = [...z, z[0]]; continue; } let pv = p[0]; for (let i = 1; i < m - 1; i++) { const c = p[i], nx = p[i + 1], v = [c[0] * 0.5 + (pv[0] + nx[0]) * 0.25, c[1] * 0.5 + (pv[1] + nx[1]) * 0.25]; pv = c; p[i] = v; } }
      if (!q.lines && t < steps * 0.6) for (const j of J.values()) { if (j.rim != null || j.hold || j.arcs.length < 3) continue; let x = 0, y = 0, c = 0; for (const [a, e] of j.arcs) { const v = a.p[e ? Math.max(0, a.p.length - 4) : Math.min(3, a.p.length - 1)]; x += v[0]; y += v[1]; c++; } j.p = [j.p[0] * 0.6 + 0.4 * x / c, j.p[1] * 0.6 + 0.4 * y / c]; for (const [a, e] of j.arcs) a.p[e ? a.p.length - 1 : 0] = j.p; }
    }
    if (q.lines) for (const j of J.values()) { // put every meeting point exactly on its lines, so a line stays one line all the way across
      const far = Math.max(sx, sy) * 1.7, on = q.lines.map(l => [l, Math.abs(j.p[0] * l[0] + j.p[1] * l[1] - l[2])]).filter(v => v[1] < far).sort((x, y) => x[1] - y[1]); if (!on.length) continue; const [a] = on[0], b = on.find(v => Math.abs(v[0][0] * a[1] - v[0][1] * a[0]) > 0.3); let p;
      if (b && j.rim == null && !j.hold) { const c = b[0], d = a[0] * c[1] - a[1] * c[0]; p = [(a[2] * c[1] - a[1] * c[2]) / d, (a[0] * c[2] - a[2] * c[0]) / d]; } else { const d = a[2] - j.p[0] * a[0] - j.p[1] * a[1]; p = [j.p[0] + a[0] * d, j.p[1] + a[1] * d]; } if (dist(p, j.p) > far * 2.2) continue; if (j.rim != null) { j.rim = onto(p); p = rimAt(j.rim); } j.p = p; for (const [x, e] of j.arcs) x.p[e ? x.p.length - 1 : 0] = p; }
    // A key piece with a known outline uses that exact outline, not the pixel version. Where neighbors meet it, their corner slides onto it.
    const along = ring => { const c = [0]; for (let i = 0; i < ring.length; i++) c.push(c[i] + dist(ring[i], ring[(i + 1) % ring.length])); const P = c[ring.length], put = p => { let bd = 1e9, bs = 0; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length], x = b[0] - a[0], y = b[1] - a[1], L = x * x + y * y || 1e-12, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / L)), d = Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * y); if (d < bd) { bd = d; bs = c[i] + t * Math.sqrt(L); } } return bs % P; }, get = s => { s = ((s % P) + P) % P; let i = 0; while (i < ring.length - 1 && c[i + 1] <= s) i++; const a = ring[i], b = ring[(i + 1) % ring.length], t = (s - c[i]) / (c[i + 1] - c[i] || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }; return { P, put, get, run: (s0, s1) => { const L = ((s1 - s0) % P + P) % P; return [get(s0), ...c.slice(0, -1).map(v => ((v - s0) % P + P) % P).filter(v => v > 1e-6 && v < L - 1e-6).sort((x, y) => x - y).map(v => get(s0 + v)), get(s1)]; } }; };
    const exact = new Map(); for (const [l, ring] of q.ringOf) { const mine = inner.filter(a => a.l === l || a.r === l); if (!mine.length) continue; const R = along(ring), cw = area(ring) > 0; exact.set(l, mine); for (const a of mine) a.old = a.p;
      const at = new Map(); for (const a of mine) if (!a.loop) for (const j of [a.A, a.B]) if (!at.has(j)) at.set(j, R.put(j.p)); const was = new Map([...at.keys()].map(j => [j, j.p])); for (const [j, s] of at) { j.p = R.get(s); for (const [a, e] of j.arcs) { if (!a.old) a.old = a.p; a.p = a.p.slice(); a.p[e ? a.p.length - 1 : 0] = j.p; } } mine.was = was;
      for (const a of mine) { if (a.loop) { a.p = [...ring, ring[0]]; a.vec = true; continue; } const len = lenOf(a.old), f = (a.r === l) === cw, s0 = at.get(a.A), s1 = at.get(a.B); let p = f ? R.run(s0, s1) : R.run(s1, s0).reverse(); if (lenOf(p) > len * 1.7 + R.P * 0.25) p = [a.A.p, a.B.p]; p[0] = a.A.p; p[p.length - 1] = a.B.p; a.p = p; a.vec = true; } }
    const fine = u * 0.006; for (const a of inner) { if (a.vec) { a.s = a.p; continue; } a.s = a.p; a.p = a.loop ? loopCut(a.s, feel === 'facet' && !a.pure && !a.clean ? u * 0.1 : fine) : rdp(a.s, a.pure || a.clean ? fine : feel === 'facet' ? u * 0.13 : feel === 'classic' ? fine * 1.5 : fine); }
    function loopCut(p, tol) { const m = Math.floor(p.length / 2); return [...rdp(p.slice(0, m + 1), tol).slice(0, -1), ...rdp(p.slice(m), tol)]; }
    for (const a of arcs) if (a.rim) { if (a.loop) { a.p = [...poly, poly[0]]; continue; } const run = lenOf(a.p); a.p = (a.l === 0) === ccw ? rimRun(a.A.rim, a.B.rim) : rimRun(a.B.rim, a.A.rim).reverse(); if (lenOf(a.p) > run * 1.5 + per * 0.3) a.p = [a.A.p, a.B.p]; }

    // Segment grid for clearance checks.
    const G = Math.max(0.05, u * 0.25), grid = new Map(), gk = (x, y) => x * 4099 + y, add = (a, s, e, own) => { const g = { a, s, e, own, dead: false }, x0 = Math.floor(Math.min(s[0], e[0]) / G), x1 = Math.floor(Math.max(s[0], e[0]) / G), y0 = Math.floor(Math.min(s[1], e[1]) / G), y1 = Math.floor(Math.max(s[1], e[1]) / G); for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) (grid.get(gk(x, y)) || grid.set(gk(x, y), []).get(gk(x, y))).push(g); return g; };
    const near = (p, r, fn) => { const x0 = Math.floor((p[0] - r) / G), x1 = Math.floor((p[0] + r) / G), y0 = Math.floor((p[1] - r) / G), y1 = Math.floor((p[1] + r) / G); for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (const g of grid.get(gk(x, y)) || []) if (!g.dead && fn(g)) return true; return false; };
    const O = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), hit = (a, b, c, d) => O(a, b, c) * O(a, b, d) < -1e-15 && O(c, d, a) * O(c, d, b) < -1e-15;
    const fill = () => { grid.clear(); for (const a of arcs) { a.g = []; for (let i = 1; i < a.p.length; i++) a.g.push(add(a, a.p[i - 1], a.p[i], i)); } };
    // Where simplifying made two borders cross, go back toward the traced line.
    for (let t = 0; t < 11; t++) { fill(); const bad = new Set(); for (const a of inner) for (const g of a.g) { const m = [(g.s[0] + g.e[0]) / 2, (g.s[1] + g.e[1]) / 2]; near(m, dist(g.s, g.e) / 2, z => { if (z !== g && hit(g.s, g.e, z.s, z.e)) { bad.add(a); if (!z.a.rim) bad.add(z.a); } return false; }); } if (!bad.size) break;
      if (t === 3) for (const [l, mine] of exact) if (mine.some(a => bad.has(a))) { // that outline and a neighbor's cut can't both stand: go back to the traced one
        for (const [j, p] of mine.was) { j.p = p; for (const [a, e] of j.arcs) { a.s = a.s.slice(); a.s[e ? a.s.length - 1 : 0] = p; if (!a.vec) { a.p = a.p.slice(); a.p[e ? a.p.length - 1 : 0] = p; } } } for (const a of mine) { a.vec = false; a.s = a.old.slice(); if (!a.loop) { a.s[0] = a.A.p; a.s[a.s.length - 1] = a.B.p; } a.p = a.loop ? loopCut(a.s, fine) : rdp(a.s, fine); } exact.delete(l); }
      for (const a of bad) { if (a.vec) continue; a.tol = (a.tol || u * 0.13) * 0.45; const clear = v => { const z = rimAt(onto(v)); return pip(v, poly) && dist(v, z) > sx * 1.2; }; a.p = t > 7 && !a.loop ? [a.s[0], ...a.s.slice(1, -1).filter(clear), a.s[a.s.length - 1]] : t > 6 ? a.raw.map((v, i) => i === 0 ? a.s[0] : i === a.raw.length - 1 ? a.s[a.s.length - 1] : v) : a.loop ? loopCut(a.s, a.tol) : rdp(a.s, a.tol); } }

    // ---------- keys ----------
    const size = new Map(); for (let i = 0; i < lab.length; i++) if (lab[i]) size.set(lab[i], (size.get(lab[i]) || 0) + sx * sy);
    const locks = new Map([...size.keys()].map(l => [l, 0])), par = new Map([...size.keys()].map(l => [l, l])), root = x => { while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; };
    let neck = 9; const rand = q.rand, NECK = 0.6;
    const shape = (r, lean, neckLong) => { // in units along and out from the border
      if (o.japan) { const a = r * NECK; return neckLong ? { half: a, pts: [[-a, 0], [-a * 0.94, r * 0.95], [-r * 1.12, r * 1.2], [-r * 0.8, r * 2.15], [r * 0.8, r * 2.15], [r * 1.12, r * 1.2], [a * 0.94, r * 0.95], [a, 0]] } : { half: a, pts: [[-a, 0], [-r * 1.08, r * 1.5], [r * 1.08, r * 1.5], [a, 0]] }; } // the gooseneck and the dovetail
      const a = r * NECK, f = r * 0.34; if (feel === 'facet') { const H = r * 1.55, b = r * 1.02; return { half: a, pts: [[-a, 0], [-b + lean * r * 0.5, H * 0.96], [b + lean * r * 0.5, H], [a, 0]] }; }
      const c = f + Math.sqrt(r * r - a * a) * 0.98, pts = [], t0 = Math.atan2(f - c, -a), span = 2 * Math.PI - 2 * (t0 + Math.PI) - 2 * (Math.PI / 2 - (t0 + Math.PI)) * 2; for (let i = 0; i <= 4; i++) { const t = i / 4; pts.push([-(a + f) * (1 - t) * (1 - t) - 2 * a * t * (1 - t) - a * t * t, f * t * t]); }
      const s0 = Math.atan2(f - c, -a), s1 = Math.atan2(f - c, a), turn = ((s0 - s1) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI), m = 18; for (let i = 1; i < m; i++) { const t = s0 - turn * i / m; pts.push([Math.cos(t) * r, c + Math.sin(t) * r]); }
      for (let i = 4; i >= 0; i--) { const t = i / 4; pts.push([(a + f) * (1 - t) * (1 - t) + 2 * a * t * (1 - t) + a * t * t, f * t * t]); }
      return { half: a + f, pts: feel === 'soft' ? pts.map(([x, y]) => [x + lean * y * 0.5, y]) : pts };
    };
    // Try one key on arc a, centred s along it, on side sg. Everything it draws must stay clear of every other cut.
    const tryKey = (a, s, r, sg, lean, neckLong) => {
      const c = a.cum, K = shape(r, lean, neckLong), s0 = s - K.half, s1 = s + K.half, lead = r * 0.45; if (s0 < lead || s1 > c[c.length - 1] - lead) return false;
      if (a.keys.some(z => s0 < z[1] + r * 0.6 && s1 > z[0] - r * 0.6)) return false;
      const P = sampleAt(a.p, c, s0), Q = sampleAt(a.p, c, s1), d = dist(P, Q); if (d < K.half * 2 * 0.86) return false;
      const tx = (Q[0] - P[0]) / d, ty = (Q[1] - P[1]) / d, nx = -ty * sg, ny = tx * sg, mx = (P[0] + Q[0]) / 2, my = (P[1] + Q[1]) / 2, sc = d / (2 * K.half);
      for (let i = 1; i < 6; i++) { const z = sampleAt(a.p, c, s0 + (s1 - s0) * i / 6); if (Math.abs((z[0] - mx) * nx + (z[1] - my) * ny) > r * 0.34) return false; }
      const pts = K.pts.map(([x, y]) => [mx + tx * x * sc + nx * y, my + ty * x * sc + ny * y]); pts[0] = P; pts[pts.length - 1] = Q;
      const top = pts[Math.floor(pts.length / 2)], gx = Math.floor((mx + nx * r * 1.2) / sx), gy = Math.floor((my + ny * r * 1.2) / sy); if (calm[Math.min(h - 1, Math.max(0, gy)) * w + Math.min(w - 1, Math.max(0, gx))]) return false;
      const gap = r * 0.5, i0 = segIx(c, s0), i1 = segIx(c, s1);
      for (let i = 0; i < pts.length; i++) {
        const out = K.pts[i][1], need = out > r * 0.5 ? gap : gap * 0.75;
        if (near(pts[i], need, z => { if (z.a === a && z.own != null) { const from = c[z.own - 1], to = c[z.own]; if (to > s0 - need * 1.5 && from < s1 + need * 1.5) { if (out < r * 0.7 || (from >= s0 - 1e-9 && to <= s1 + 1e-9)) return false; const q0 = from < s0 ? [from, Math.min(to, s0)] : from > s1 ? [from, to] : [s1, to]; if (from < s0 && to > s1) { return segD(pts[i], z.s, P) < need * 0.8 || segD(pts[i], Q, z.e) < need * 0.8; } const e0 = from < s0 ? z.s : from < s1 ? Q : z.s, e1 = from < s0 ? P : z.e; return segD(pts[i], e0, e1) < need * 0.8; } } return segD(pts[i], z.s, z.e) < need; })) return false;
        if (i && near([(pts[i][0] + pts[i - 1][0]) / 2, (pts[i][1] + pts[i - 1][1]) / 2], dist(pts[i], pts[i - 1]) / 2, z => z.a !== a && hit(pts[i - 1], pts[i], z.s, z.e))) return false;
      }
      for (let i = 1; i < a.p.length; i++) { // the key must not cut back across its own border
        const f0 = c[i - 1], f1 = c[i]; if (f0 >= s0 && f1 <= s1) continue; if (f1 < s0 - r * 5 || f0 > s1 + r * 5) continue;
        const bits = []; if (f0 < s0) bits.push([a.p[i - 1], f1 > s0 ? P : a.p[i]]); if (f1 > s1) bits.push([f0 < s1 ? Q : a.p[i - 1], a.p[i]]);
        for (const [u0, u1] of bits) for (let j = 1; j < pts.length; j++) { if (hit(pts[j - 1], pts[j], u0, u1)) return false; if (j > 1 && j < pts.length - 1 && Math.min(segD(pts[j], u0, u1), segD(pts[j - 1], u0, u1)) < r * 0.3 && feel === 'facet') return false; }
      }
      if (feel === 'facet') for (let i = 1; i < pts.length; i++) for (const t of [0.25, 0.5, 0.75]) { const v = [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; if (near(v, gap, z => z.a !== a && segD(v, z.s, z.e) < gap)) return false; }
      a.keys.push([s0, s1, pts]); for (let i = 1; i < pts.length; i++) add(a, pts[i - 1], pts[i], null); neck = Math.min(neck, 2 * r * NECK * Math.min(1, sc)); locks.set(a.l, locks.get(a.l) + 1); locks.set(a.r, locks.get(a.r) + 1); par.set(root(a.l), root(a.r)); return true;
    };
    const segIx = (c, s) => { let i = 1; while (i < c.length - 1 && c[i] < s) i++; return i; };
    fill(); for (const a of inner) { a.cum = [0]; for (let i = 1; i < a.p.length; i++) a.cum.push(a.cum[i - 1] + dist(a.p[i - 1], a.p[i])); a.L = a.cum[a.cum.length - 1]; a.keys = []; }
    const base = u * 0.125, attempt = (a, from, to, sizes, spots) => { const first = rand() < 0.5 ? 1 : -1, lean = (rand() - 0.5) * 1.3, floor = base * 0.42, cap = Math.min(base, 0.17 * Math.sqrt(Math.min(size.get(a.l), size.get(a.r))), a.L * 0.2); for (const z of sizes) if (cap * z >= floor) for (const f of spots) for (const sg of [first, -first]) for (const ln of [lean, 0]) if (tryKey(a, from + (to - from) * f, cap * z, sg, ln)) return true; return false; };
    for (const a of inner) if (a.pure) { const [k, o2] = pure.has(a.l) ? [a.l, a.r] : [a.r, a.l]; locks.set(k, 1); if (pure.has(o2)) locks.set(o2, 1); }
    if (o.japan) { // few joints, each in the middle of its border: enough to tie everything together, then a second one for any piece with only one
      const L = q.lockLab, by = new Set(); if (L) for (const a of inner) { if (a.l === L) by.add(a.r); if (a.r === L) by.add(a.l); } q.by = by.size; const pair = by.size === 2 ? [...by] : null; if (pair && pair.every(l => !pure.has(l))) { par.set(root(pair[0]), root(pair[1])); q.held = pair; for (const l of pair) locks.set(l, locks.get(l) + 1); for (const a of inner) if (pair.includes(a.l) && pair.includes(a.r)) a.held = true; } // the last piece in holds these two
      const mid = [0.5, 0.44, 0.56, 0.38, 0.62, 0.3, 0.7, 0.24, 0.76], put = a => { const first = size.get(a.l) > size.get(a.r) ? 1 : -1, cap = Math.min(base * 1.12, 0.17 * Math.sqrt(Math.min(size.get(a.l), size.get(a.r))), a.L * 0.2); for (const z of [1, 0.85, 0.7, 0.58]) if (cap * z >= base * 0.42) for (const f of mid) for (const sg of [first, -first]) { if (a.L > u * 1.05 && tryKey(a, a.L * f, cap * z * 0.9, sg, 0, true)) return true; if (tryKey(a, a.L * f, cap * z, sg, 0)) return true; } return false; };
      const list = inner.filter(a => !a.pure && !a.clean && !a.held).sort((x, y) => y.L - x.L); for (const a of list) if (root(a.l) !== root(a.r)) put(a); for (const a of list) if (!a.keys.length && (locks.get(a.l) < 2 || locks.get(a.r) < 2)) put(a);
    } else for (const a of inner.slice().sort((x, y) => y.L - x.L)) { if (a.pure || a.clean) continue; const m = Math.max(1, Math.round(a.L / (u * 1.15))); for (let i = 0; i < m; i++) attempt(a, a.L * i / m, a.L * (i + 1) / m, [1, 0.85, 0.7], [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78]); }
    const FINE = Array.from({ length: 25 }, (_, i) => 0.5 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.038);
    for (const a of inner) if (!a.pure && !a.held && !a.keys.length && (!locks.get(a.l) || !locks.get(a.r) || root(a.l) !== root(a.r))) attempt(a, 0, a.L, [1, 0.85, 0.7, 0.58, 0.48], FINE);
    const crowd = new Map(); for (const l of size.keys()) if (!pure.has(l)) { const k = root(l); (crowd.get(k) || crowd.set(k, []).get(k)).push(l); } const apart = crowd.size, main = [...crowd.values()].sort((x, y) => y.length - x.length)[0] || [], odd = [...crowd.values()].filter(c => c !== main).map(c => c.sort((x, y) => size.get(x) - size.get(y))[0]); for (const a of inner) if (a.pure) par.set(root(a.l), root(a.r));
    for (const a of inner) if (a.loop) { const isl = [...locks.keys()].find(l => (l === a.l || l === a.r) && arcs.filter(z => z.l === l || z.r === l).length === 1); if (isl && !locks.get(isl)) locks.set(isl, 1); }
    for (const a of inner) { if (!a.keys.length) { a.f = a.p; continue; } const c = a.cum, ks = a.keys.sort((x, y) => x[0] - y[0]), out = []; let i = 0; for (const [s0, s1, pts] of ks) { while (i < a.p.length && c[i] < s0 - 1e-9) out.push(a.p[i++]); out.push(...pts); while (i < a.p.length && c[i] <= s1 + 1e-9) i++; } while (i < a.p.length) out.push(a.p[i++]); a.f = out; }
    for (const a of arcs) if (a.rim) a.f = a.p;

    // ---------- pieces ----------
    const mean = new Map(); for (let i = 0; i < lab.length; i++) if (lab[i]) { const m = mean.get(lab[i]) || mean.set(lab[i], [0, 0, 0, 0]).get(lab[i]); m[0] += R.lab[0][i]; m[1] += R.lab[1][i]; m[2] += R.lab[2][i]; m[3]++; }
    const pieces = [], broken = []; let id = 0;
    for (const l of size.keys()) {
      const mine = arcs.filter(a => a.l === l || a.r === l), rings = [], used = new Set();
      for (const a of mine) { if (used.has(a)) continue; if (a.loop) { used.add(a); rings.push(a.f.slice(0, -1)); continue; } const ring = []; let cur = a, end, go = a.r === l; const start = go ? a.A : a.B; for (let g = 0; g < mine.length + 2; g++) { used.add(cur); const f = go ? cur.f : cur.f.slice().reverse(); for (let i = 0; i < f.length - 1; i++) ring.push(f[i]); end = go ? cur.B : cur.A; if (end === start) break; const nx = mine.find(z => !used.has(z) && !z.loop && (z.r === l ? z.A : z.B) === end); if (!nx) { broken.push(l); break; } cur = nx; go = cur.r === l; } rings.push(ring); }
      rings.sort((x, y) => Math.abs(area(y)) - Math.abs(area(x))); const pts = rings[0].filter((p, i, a) => dist(p, a[(i + 1) % a.length]) > 1e-7), m = mean.get(l); let A = 0, X = 0, Y = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], z = pts[(i + 1) % pts.length], c = p[0] * z[1] - z[0] * p[1]; A += c; X += (p[0] + z[0]) * c; Y += (p[1] + z[1]) * c; }
      let strip = 1e9, ang = 0; for (let t = 0; t < 24; t++) { const b = t * Math.PI / 24, s = Math.sin(b), c = Math.cos(b); let lo = 1e9, hi = -1e9; for (const p of pts) { const v = p[0] * s + p[1] * c; if (v < lo) lo = v; if (v > hi) hi = v; } if (hi - lo < strip) { strip = hi - lo; ang = b; } }
      pieces.push({ id: ++id, key: pure.has(l), pts, holes: rings.length > 1 ? rings.slice(1) : undefined, c: [X / (3 * A), Y / (3 * A)], strip, ang, locks: locks.get(l), lab: [m[0] / m[3], m[1] / m[3], m[2] / m[3]], group: root(l) });
    }
    // Wood or ink by tone: stretch the photo's lights and darks over the colors on hand, with a nudge from hue.
    const woods = o.woods, used = woods.map(() => 0), wl = toLab(Uint8Array.from(woods.flatMap(c => [1, 3, 5].map(i => parseInt(c.color.slice(i, i + 2), 16)).concat(255))), woods.length, 1), byL = woods.map((_, i) => i).sort((a, b) => wl[0][a] - wl[0][b]), kc = o.colors | 0, allow = kc >= 1 && kc < woods.length ? Array.from({ length: kc }, (_, i) => byL[Math.round(i * (woods.length - 1) / Math.max(1, kc - 1))]) : byL;
    const Ls = pieces.map(p => p.lab[0]).sort((a, b) => a - b), at = z => Ls[Math.round((Ls.length - 1) * z)]; for (const p of pieces) { const rk = Ls.indexOf(p.lab[0]) / Math.max(1, Ls.length - 1), st = Math.min(1, Math.max(0, (p.lab[0] - at(0.04)) / (at(0.96) - at(0.04) || 1))), t = 0.55 * st + 0.45 * rk; let b = allow[0], bs = 1e9; allow.forEach((wi, i) => { const d = o.exact ? Math.hypot(wl[0][wi] - p.lab[0], wl[1][wi] - p.lab[1], wl[2][wi] - p.lab[2]) : Math.abs(t - (i + 0.5) / allow.length) * 1.0 + (allow.length > 2 ? 1.1 * Math.hypot(wl[1][wi] - p.lab[1], wl[2][wi] - p.lab[2]) : 0); if (d < bs) { bs = d; b = wi; } }); p.wood = b; used[b]++; }
    const sw = o.scrapW || 999; for (const p of pieces) p.tooWide = p.strip > sw + 0.01;
    return { style: 'feel', photo: true, kind: 'photo', W: o.W, H: o.H, poly, pieces, woods, marks: [], focals: [], seeds: [], round: !!o.round, odd, lines: inner.map(a => a.f), broken: broken.length, joints: inner.reduce((t, a) => t + a.keys.length, 0), held: q.held ? 1 : 0, heldBy: q.by,
      stats: { neck: neck === 9 ? base * 2 * NECK : neck, whimsy: 0, count: pieces.length, tooWide: pieces.filter(p => p.tooWide).length, loose: pieces.filter(p => !p.locks).length, groups: new Set(pieces.map(p => p.group)).size, apart, crisp: exact.size, maxStrip: Math.max(...pieces.map(p => p.strip)), used } };
  }

  // ---------- finding the edge of a thing ----------
  // yes: pixels that are surely the thing. no: pixels that surely aren't. Splits the photo into small patches, then finds the cheapest cut between the two.
  function snap(R, yes, no) { // if a small swipe grabs nearly the whole photo, look closer to the finger
    const { w } = R, n = yes.length; let x0 = w, x1 = 0, y0 = n, y1 = 0; for (let i = 0; i < n; i++) if (yes[i]) { const x = i % w, y = (i - x) / w; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const roomy = (x1 - x0) * (y1 - y0) < n * 0.5; let m; for (const pull of [1, 1.7, 2.6]) { m = snapAt(R, yes, no, pull); let c = 0; for (let i = 0; i < n; i++) { if (yes[i]) m[i] = 1; c += m[i]; } if (!roomy || c < n * 0.86) break; } return m;
  }
  function snapAt(R, yes, no, pull) {
    const { w, h } = R, n = w * h, src = [], zone = new Int32Array(n).fill(1), 
      far = rimDist(Uint8Array.from(yes, v => v ? 0 : 1), w, h); let bx0 = w, bx1 = 0, by0 = h, by1 = 0; for (let i = 0; i < n; i++) if (yes[i]) { const x = i % w, y = (i - x) / w; bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, y); by1 = Math.max(by1, y); } const ext = Math.max(12, Math.sqrt((bx1 - bx0 + 8) * (by1 - by0 + 8)));
    // Paint says where to look: the further from it, the less likely.
    const P = 1300, g = Math.sqrt(n / P); let l = 0; for (let y = g / 2; y < h; y += g) for (let x = g / 2; x < w; x += g) src.push([++l, [Math.floor(y) * w + Math.floor(x)]]);
    const lab = growAll(R, src, zone, { flow: 0, vary: 0, toll: g * 0.8 }), S = Array.from({ length: l + 1 }, () => ({ c: [0, 0, 0], n: 0, y: 0, o: 0, d: 0 })), adj = new Map();
    for (let i = 0; i < n; i++) { const s = S[lab[i]]; for (let c = 0; c < 3; c++) s.c[c] += R.sm[c][i]; s.n++; s.d += far[i]; if (yes[i]) s.y++; if (no[i]) s.o++; for (const j of [i % w < w - 1 ? i + 1 : -1, i + w < n ? i + w : -1]) if (j >= 0 && lab[j] !== lab[i]) { const k = Math.min(lab[i], lab[j]) * 5000 + Math.max(lab[i], lab[j]), q = adj.get(k) || adj.set(k, [0, 0]).get(k); q[0]++; q[1] += Math.max(R.edge[i], R.edge[j]); } }
    for (const s of S) if (s.n) { s.c = s.c.map(c => c / s.n); s.d /= s.n * ext; } const hard = S.map(s => !s.n ? 0 : s.y > s.n * 0.45 ? 1 : s.o > s.n * 0.6 || s.d > 2.2 ? -1 : 0); let fg = hard.map(x => x === 1), bg = hard.map((x, i) => x === -1 || S[i].n && S[i].d > 0.8 / pull);
    const D = (a, b) => ((a[0] - b[0]) ** 2) * 0.7 + (a[1] - b[1]) ** 2 * 2.5 + (a[2] - b[2]) ** 2 * 2.5;
    const model = set => { const it = S.filter((s, i) => s.n && set[i]); if (!it.length) return []; let c = [it[0].c]; while (c.length < Math.min(7, it.length)) { let b = null, bd = -1; for (const s of it) { const d = Math.min(...c.map(q => D(q, s.c))); if (d > bd) { bd = d; b = s.c; } } c.push(b); } for (let t = 0; t < 6; t++) { const m = c.map(() => [0, 0, 0, 0]); for (const s of it) { let k = 0; c.forEach((q, i) => { if (D(q, s.c) < D(c[k], s.c)) k = i; }); for (let z = 0; z < 3; z++) m[k][z] += s.c[z] * s.n; m[k][3] += s.n; } c = c.map((q, i) => m[i][3] ? m[i].slice(0, 3).map(v => v / m[i][3]) : q); } return c; };
    let side = null; for (let round = 0; round < 3; round++) {
      const mf = model(fg), mb = model(bg); if (!mf.length) break; const T = l + 1, U = l + 2, to = [], cap = [], nx = [], hd = new Int32Array(l + 3).fill(-1), e = (a, b, c, d) => { to.push(b); cap.push(c); nx.push(hd[a]); hd[a] = to.length - 1; to.push(a); cap.push(d); nx.push(hd[b]); hd[b] = to.length - 1; };
      for (let i = 1; i <= l; i++) if (S[i].n) { const a = Math.sqrt(Math.min(...mf.map(q => D(q, S[i].c)))), b = mb.length ? Math.sqrt(Math.min(...mb.map(q => D(q, S[i].c)))) : 0.12, z = S[i].n / (g * g) * g, away = z * 0.6 * pull * Math.min(1, Math.max(0, S[i].d - 0.3) / 1); e(T, i, hard[i] === 1 ? 1e6 : hard[i] === -1 ? 0 : z * b / (a + b + 1e-4), 0); e(i, U, hard[i] === -1 ? 1e6 : hard[i] === 1 ? 0 : z * a / (a + b + 1e-4) + away, 0); }
      for (const [k, [c, x]] of adj) { const v = (c - x * 0.94) * 0.9 + 0.02 * c; e(Math.floor(k / 5000), k % 5000, v, v); }
      const lev = new Int32Array(l + 3), it = new Int32Array(l + 3), bfs = () => { lev.fill(-1); lev[T] = 0; const q = [T]; for (let z = 0; z < q.length; z++) for (let i = hd[q[z]]; i >= 0; i = nx[i]) if (cap[i] > 1e-6 && lev[to[i]] < 0) { lev[to[i]] = lev[q[z]] + 1; q.push(to[i]); } return lev[U] >= 0; };
      const dfs = (v, fl) => { if (v === U) return fl; for (; it[v] >= 0; it[v] = nx[it[v]]) { const i = it[v]; if (cap[i] > 1e-6 && lev[to[i]] === lev[v] + 1) { const d = dfs(to[i], Math.min(fl, cap[i])); if (d > 1e-7) { cap[i] -= d; cap[i ^ 1] += d; return d; } } } return 0; };
      for (let g2 = 0; g2 < 400 && bfs(); g2++) { it.set(hd); while (dfs(T, 1e9) > 1e-7); } side = lev.map(x => x >= 0 ? 1 : 0); fg = S.map((s, i) => i >= 1 && i <= l && !!side[i]); bg = S.map((s, i) => i >= 1 && i <= l && !side[i] && (hard[i] === -1 || !hard.includes(-1)));
    }
    const out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = side ? side[lab[i]] : yes[i]; // keep the parts that touch the paint, fill holes
    const { id, list } = comps(out, w, h), touch = new Set(); for (let i = 0; i < n; i++) if (yes[i] && id[i] >= 0) touch.add(id[i]); for (let i = 0; i < n; i++) if (id[i] >= 0 && !touch.has(id[i])) out[i] = 0;
    const inv = Uint8Array.from(out, v => v ? 0 : 1), hc = comps(inv, w, h), rim = new Set(); for (let x = 0; x < w; x++) { rim.add(hc.id[x]); rim.add(hc.id[n - 1 - x]); } for (let y = 0; y < h; y++) { rim.add(hc.id[y * w]); rim.add(hc.id[y * w + w - 1]); } for (let i = 0; i < n; i++) if (hc.id[i] >= 0 && !rim.has(hc.id[i]) && hc.list[hc.id[i]].n < n * 0.01) out[i] = 1;
    return out;
  }
  const api = { slopes, read, blend, rings, build, snap, comps, blur };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PhotoCut = api;
})(typeof self !== 'undefined' ? self : this);

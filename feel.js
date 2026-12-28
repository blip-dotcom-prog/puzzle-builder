// Feeling language: read a picture on a small set of dials, push the dials with feelings, compose a new picture from them.
// No DOM and nothing about puzzles in here, so other projects can use it as it is.
//
// Dials (all 0..1 unless noted)
//   curve    0 straight and hard .. 1 curved and soft
//   angle    main direction of the lines in degrees: 0 flat, 45 rising to the right, 90 upright, 135 falling
//   agree    0 lines go every way .. 1 lines all go one way
//   scale    0 shapes all one size .. 1 huge next to tiny
//   focus    0 detail spread evenly .. 1 packed around one spot
//   contrast 0 close tones .. 1 light hard against dark
//   dark     0 mostly light .. 1 mostly dark
//   busy     0 a few shapes .. 1 many
//   x, y     where the busiest spot is, from the top left
//   slip     0 or 1: break the main rule once
//   glow     -1..1: 1 lights the centre and fades outward, -1 darkens it, 0 leaves tone to contrast and dark
(function (root) {
  const KEYS = ['curve', 'agree', 'scale', 'focus', 'contrast', 'dark', 'busy'];
  const NEUTRAL = { curve: 0.5, angle: 12, agree: 0.55, scale: 0.5, focus: 0.45, contrast: 0.55, dark: 0.5, busy: 0.4, x: 0.62, y: 0.45, slip: 0, glow: 0 };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
  function clean(d) {
    d = d || {}; const o = {};
    for (const k of KEYS) o[k] = clamp(num(d[k], NEUTRAL[k]), 0, 1);
    o.angle = ((num(d.angle, NEUTRAL.angle) % 180) + 180) % 180;
    o.x = clamp(num(d.x, NEUTRAL.x), 0.12, 0.88); o.y = clamp(num(d.y, NEUTRAL.y), 0.15, 0.85); o.slip = d.slip ? 1 : 0; o.glow = clamp(num(d.glow, 0), -1, 1);
    return o;
  }
  function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ---------- the ruler ----------
  function blur(a, w, h, sig) {
    const r = Math.max(1, Math.ceil(sig * 2.5)), k = []; let sum = 0;
    for (let i = -r; i <= r; i++) { const v = Math.exp(-i * i / (2 * sig * sig)); k.push(v); sum += v; }
    const t = new Float32Array(w * h), o = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let i = -r; i <= r; i++) v += a[y * w + clamp(x + i, 0, w - 1)] * k[i + r]; t[y * w + x] = v / sum; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let i = -r; i <= r; i++) v += t[clamp(y + i, 0, h - 1) * w + x] * k[i + r]; o[y * w + x] = v / sum; }
    return o;
  }
  // Raw readings from RGBA pixels. Works on the big masses, so brush texture and wood grain mostly drop out.
  function readRaw(px, w0, h0) {
    const f = Math.min(1, 180 / Math.max(w0, h0)), w = Math.max(8, Math.round(w0 * f)), h = Math.max(8, Math.round(h0 * f));
    const lum = new Float32Array(w * h), cnt = new Float32Array(w * h);
    for (let y = 0; y < h0; y++) { const Y = Math.min(h - 1, Math.floor(y * h / h0)); for (let x = 0; x < w0; x++) { const X = Math.min(w - 1, Math.floor(x * w / w0)), i = (y * w0 + x) * 4; lum[Y * w + X] += (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) / 255; cnt[Y * w + X]++; } }
    for (let i = 0; i < lum.length; i++) lum[i] /= cnt[i] || 1;
    const L = blur(lum, w, h, 1.7), sorted = Float32Array.from(L).sort(), q = p => sorted[Math.floor(p * (sorted.length - 1))];
    const lo = q(0.05), hi = q(0.95), range = Math.max(0.02, hi - lo); let mean = 0; for (const v of L) mean += v / L.length;
    const n = w * h, m = new Float32Array(n), xx = new Float32Array(n), xy = new Float32Array(n), yy = new Float32Array(n), B = 4;
    for (let y = B; y < h - B; y++) for (let x = B; x < w - B; x++) { const i = y * w + x, gx = (L[i + 1] - L[i - 1]) / range, gy = (L[i + w] - L[i - w]) / range; m[i] = Math.hypot(gx, gy); xx[i] = gx * gx; xy[i] = gx * gy; yy[i] = gy * gy; }
    let c2 = 0, s2 = 0, M = 0;
    for (let i = 0; i < n; i++) { c2 += xx[i] - yy[i]; s2 += 2 * xy[i]; M += xx[i] + yy[i]; }
    // The gradient points across a line. Turn it a quarter to get the line, and flip y so rising reads as positive.
    const angle = ((-(0.5 * Math.atan2(s2, c2) * 180 / Math.PI + 90)) % 180 + 360) % 180, agree = Math.hypot(c2, s2) / (M || 1);
    // Curve: walk along each edge 8 px both ways. Steady turning on both sides is a curve. A turn on one side only is a corner, so it is left out.
    const XX = blur(xx, w, h, 1.5), XY = blur(xy, w, h, 1.5), YY = blur(yy, w, h, 1.5), ms = Float32Array.from(m).sort(), thr = Math.max(0.02, ms[Math.floor(n * 0.82)]);
    const at = (x, y) => { const X = Math.round(x), Y = Math.round(y); if (X < B || Y < B || X >= w - B || Y >= h - B) return null; const i = Y * w + X, d = XX[i] - YY[i], e = 2 * XY[i], t = XX[i] + YY[i]; return m[i] > thr * 0.5 && t > 1e-6 && Math.hypot(d, e) / t > 0.8 ? 0.5 * Math.atan2(e, d) + Math.PI / 2 : null; };
    const wrap = t => { t %= Math.PI; return t > Math.PI / 2 ? t - Math.PI : t < -Math.PI / 2 ? t + Math.PI : t; };
    const walk = (x, y, a, dir) => { let sum = 0, cur = a; for (let i = 0; i < 8; i++) { x += dir * Math.cos(cur); y += dir * Math.sin(cur); const b = at(x, y); if (b == null) return null; const t = wrap(b - cur); if (Math.abs(t) > 0.5) return null; sum += t; cur += t; } return dir * sum * 180 / Math.PI; };
    let turn = 0, walked = 0;
    for (let y = B; y < h - B; y++) for (let x = B; x < w - B; x++) {
      if (m[y * w + x] < thr) continue; const a = at(x, y); if (a == null) continue;
      const p = walk(x, y, a, 1), q = walk(x, y, a, -1); if (p == null || q == null) continue;
      walked++; if (p * q > 0) turn += Math.min(1, Math.min(Math.abs(p), Math.abs(q)) / 9);
    }
    // Focus: where the drawing is densest, and how unevenly it is spread.
    const sm = blur(m.map(v => v > thr * 0.3 ? 1 : 0), w, h, Math.min(w, h) * 0.15); let bi = 0; for (let i = 0; i < n; i++) if (sm[i] > sm[bi]) bi = i;
    const fx = bi % w, fy = Math.floor(bi / w);
    let sv = 0, sm1 = 0; const eb = Float32Array.from(m, v => Math.min(1, v / (thr * 0.45))), sm2 = blur(eb.map(v => v > 0.7 ? 1 : 0), w, h, Math.min(w, h) * 0.12); for (const v of sm2) sm1 += v / n; for (const v of sm2) sv += (v - sm1) * (v - sm1) / n; const uneven = Math.sqrt(sv) / (sm1 || 1);
    // Shapes: drop the edges and collect the patches of steady tone.
    const seen = new Uint8Array(n), areas = [];
    const stack = [];
    for (let i = 0; i < n; i++) { if (seen[i] || m[i] > thr * 0.4) continue; let a = 0; seen[i] = 1; stack.push(i); while (stack.length) { const j = stack.pop(), x = j % w; a++; for (const k of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (k >= 0 && k < n && !seen[k] && m[k] <= thr * 0.4 && Math.abs(L[k] - L[i]) < range * 0.16) { seen[k] = 1; stack.push(k); } } if (a / n > 0.002) areas.push(a / n); }
    areas.sort((a, b) => a - b);     const lg = areas.map(a => Math.log2(a)), lm = lg.reduce((s, a) => s + a, 0) / (lg.length || 1), spread = Math.sqrt(lg.reduce((s, a) => s + (a - lm) * (a - lm), 0) / (lg.length || 1));
    return { curve: turn / Math.max(1, walked), agree, scale: spread, focus: uneven, contrast: hi - lo, dark: 1 - mean, busy: Math.log(areas.length + 1), angle, x: fx / w, y: fy / h };
  }

  // ---------- calibration: what the ruler reads when the composer is set to 0, .1 .. 1 (filled in from measured output) ----------
  const CAL = /*CAL*/{"curve":[0.075,0.076,0.124,0.18,0.202,0.265,0.322,0.323,0.357,0.386,0.409],"agree":[0.317,0.318,0.319,0.333,0.382,0.417,0.465,0.548,0.571,0.638,0.639],"scale":[1.252,1.33,1.466,1.613,1.647,1.735,1.736,1.852,2.06,2.137,2.221],"focus":[0.586,0.592,0.593,0.658,0.659,0.69,0.744,0.748,0.753,0.781,0.782],"contrast":[0.271,0.323,0.365,0.387,0.44,0.489,0.533,0.559,0.573,0.574,0.587],"dark":[0.261,0.3,0.35,0.396,0.448,0.502,0.545,0.584,0.629,0.662,0.682],"busy":[1.778,1.863,1.987,2.176,2.302,2.431,2.527,2.601,2.654,2.712,2.793]}/*END*/;
  // A painting is far denser than a puzzle can be, so most dials say where a picture sits among the measured works: 0.5 is the middle of the library.
  // Darkness is absolute, because the woods can match it.
  function toDials(raw) {
    const d = { angle: raw.angle, x: raw.x, y: raw.y, slip: 0 };
    const along = (c, v) => { if (v <= c[0]) return 0; for (let i = 0; i < c.length - 1; i++) if (v <= c[i + 1]) return (i + (v - c[i]) / ((c[i + 1] - c[i]) || 1)) / (c.length - 1); return 1; };
    for (const k of KEYS) d[k] = k === 'dark' ? along(CAL.dark, raw.dark) : WORKS.length > 2 ? along(WORKS.map(w => w.raw[k]).sort((p, q) => p - q), raw[k]) : 0.5;
    d.busy = 0.1 + 0.75 * d.busy;
    return clean(d);
  }
  // Two readings are wrong to the eye, so they are set by hand: the ruler takes Mondrian's tiny blocks for curves, and misses the slow bends in Munch's sky.
  const HAND = { mondrian: { curve: 0.06 }, scream: { curve: 0.72 } };
  const workDials = w => clean({ ...toDials(w.raw), ...(HAND[w.key] || {}) });
  const read = (px, w, h) => toDials(readRaw(px, w, h));

  // ---------- blending ----------
  function mix(list) { // [{d, w}]
    const o = {}, T = list.reduce((s, e) => s + e.w, 0) || 1; let c = 0, s = 0;
    for (const k of [...KEYS, 'x', 'y', 'glow']) o[k] = list.reduce((t, e) => t + e.d[k] * e.w, 0) / T;
    for (const e of list) { const a = e.d.angle * Math.PI / 90, g = e.w * (0.1 + e.d.agree); c += g * Math.cos(a); s += g * Math.sin(a); }
    o.angle = Math.atan2(s, c) * 90 / Math.PI; o.slip = list.some(e => e.d.slip && e.w / T > 0.4) ? 1 : 0;
    return clean(o);
  }

  // ---------- feelings: each slider runs -1..1 and moves several dials together ----------
  const FEELINGS = [
    { key: 'stir', lo: 'Calm', hi: 'Restless', add: { busy: 0.32, agree: -0.3, contrast: 0.2, curve: -0.12 } },
    { key: 'edge', lo: 'Tender', hi: 'Fierce', add: { curve: -0.5, contrast: 0.28, focus: 0.18 } },
    { key: 'mass', lo: 'Light', hi: 'Heavy', add: { dark: 0.38, y: 0.25, scale: 0.15 } },
    { key: 'space', lo: 'Close', hi: 'Vast', add: { scale: 0.42, busy: -0.25, focus: -0.1, x: 0.12 } },
    { key: 'lift', lo: 'Grounded', hi: 'Lifting', add: { y: -0.18, dark: -0.1, agree: 0.12 } },
    { key: 'order', lo: 'Ordered', hi: 'Wild', add: { agree: -0.42, scale: 0.18, focus: 0.1 } },
    { key: 'glow', lo: 'Shadowed', hi: 'Glowing', add: { glow: 1, focus: 0.1 } }
  ];
  function push(base, f) {
    const d = { ...clean(base) }; f = f || {};
    for (const F of FEELINGS) { const v = clamp(num(f[F.key], 0), -1, 1); for (const k in F.add) d[k] += F.add[k] * v; }
    // Direction: flat is rest, upright is lift, slant is movement. Turn the lines part of the way there.
    const turn = (to, amt) => { let g = ((to - d.angle + 90) % 180 + 180) % 180 - 90; d.angle += g * amt; };
    const l = clamp(num(f.lift, 0), -1, 1), s = clamp(num(f.stir, 0), -1, 1), v = clamp(num(f.space, 0), -1, 1);
    if (s > 0) turn(40, s * 0.7); else if (s < 0) turn(0, -s * 0.7);
    if (v > 0) turn(0, v * 0.6);
    if (l > 0) turn(90, l); else if (l < 0) turn(0, -l);
    if (num(f.order, 0) > 0.45) d.slip = 1;
    return clean(d);
  }

  // Volume: commit. Take the two or three things this picture already leans toward and lean harder, while the rest go quiet.
  function commit(dials, v) {
    const d = clean(dials); v = clamp(num(v, 0), 0, 1); if (!v) return d;
    const dev = KEYS.map(k => [k, (d[k] - 0.5) * 2]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    dev.forEach(([k, e], i) => { d[k] = 0.5 + (i < 3 ? Math.sign(e) * (Math.abs(e) + (1 - Math.abs(e)) * v * 0.85) : e * (1 - 0.35 * v)) / 2; });
    if (Math.abs(d.glow) > 0.1) d.glow = Math.sign(d.glow) * Math.min(1, Math.abs(d.glow) + 0.4 * v);
    return clean(d);
  }

  // ---------- words. src 'study': line features people actually used for that emotion (Damiano et al., 2023). 'hunch': a starting guess to argue with. ----------
  const WORDS = {
    joy: { name: 'Joy', src: 'study', note: 'Few, long, smooth lines and plenty of room.', d: { curve: 0.9, angle: 40, agree: 0.45, scale: 0.4, focus: 0.35, contrast: 0.6, dark: 0.28, busy: 0.25, x: 0.6, y: 0.4 } },
    wonder: { name: 'Wonder', src: 'study', note: 'Smooth lines, medium to long, without hard corners.', d: { curve: 0.95, angle: 20, agree: 0.35, scale: 0.8, focus: 0.75, contrast: 0.65, dark: 0.55, busy: 0.4, x: 0.62, y: 0.38 } },
    sadness: { name: 'Sadness', src: 'study', note: 'More upright lines than any other feeling.', d: { curve: 0.35, angle: 90, agree: 0.9, scale: 0.35, focus: 0.2, contrast: 0.35, dark: 0.72, busy: 0.4, x: 0.4, y: 0.65 } },
    anger: { name: 'On edge', src: 'plain', note: 'The densest of all: short, angular, packed.', d: { curve: 0, angle: 50, agree: 0.2, scale: 0.6, focus: 0.9, contrast: 1, dark: 0.65, busy: 1, x: 0.55, y: 0.5, slip: 1 } },
    fear: { name: 'Pensive', src: 'plain', note: 'Mostly dark, with thin upright shapes and one place to look.', d: { curve: 0.1, angle: 75, agree: 0.35, scale: 0.9, focus: 0.8, contrast: 0.85, dark: 0.85, busy: 0.6, x: 0.3, y: 0.62 } },
    still: { name: 'Stillness', src: 'hunch', note: 'Flat lines that agree, close tones, almost nothing happening.', d: { curve: 0.4, angle: 0, agree: 1, scale: 0.45, focus: 0.1, contrast: 0.25, dark: 0.35, busy: 0.1, x: 0.62, y: 0.6 } },
    longing: { name: 'Longing', src: 'hunch', note: 'One small bright thing, far off, and everything leaning toward it.', d: { curve: 0.65, angle: 18, agree: 0.8, scale: 1, focus: 0.7, contrast: 0.7, dark: 0.75, busy: 0.3, x: 0.85, y: 0.3 } },
    solitude: { name: 'Solitude', src: 'hunch', note: 'A lot of quiet field and one shape that breaks it.', d: { curve: 0.25, angle: 5, agree: 0.85, scale: 1, focus: 0.6, contrast: 0.5, dark: 0.3, busy: 0.12, x: 0.25, y: 0.6, slip: 1 } },
    mystery: { name: 'Mystery', src: 'hunch', note: 'Dark on dark. You feel shapes before you see them.', d: { curve: 0.8, angle: 120, agree: 0.4, scale: 0.6, focus: 0.5, contrast: 0.2, dark: 0.92, busy: 0.5, x: 0.4, y: 0.4 } },
    courage: { name: 'Courage', src: 'hunch', note: 'Big plain shapes rising together, light against dark.', d: { curve: 0.1, angle: 62, agree: 0.85, scale: 0.55, focus: 0.4, contrast: 0.95, dark: 0.45, busy: 0.2, x: 0.62, y: 0.3 } }
  };

  // ---------- traditions: how different times and places divide a space. `plan` is the skeleton the composer lays down first; `d` pulls the mood's dials toward the tradition. ----------
  // These borrow a way of composing. They are not copies of any work, and living traditions are named so people can go and look at the real thing.
  const TRADITIONS = {
    onecorner: { name: 'One corner', era: 'Song China, 1100s', plan: 'corner', note: 'Ma Yuan pushed everything into one corner and left the rest open. The empty part carries as much weight as the full part.', d: { scale: 1, busy: 0.3, curve: 0.55 }, x: 0.2, y: 0.78 },
    rose: { name: 'Rose window', era: 'Gothic France, 1200s', plan: 'rose', note: 'Everything turns around one centre, like a cathedral window. Light and dark swap from ring to ring.', d: { curve: 0, contrast: 0.9 }, x: 0.5, y: 0.5 },
    star: { name: 'Islamic geometry', era: 'From the 700s on', plan: 'star', note: 'Two squares turned over each other make an eight-pointed star, and everything else grows from it. In a full pattern it would carry on forever.', d: { curve: 0, contrast: 0.85, scale: 0.1 }, x: 0.5, y: 0.5 },
    mosaic: { name: 'Mosaic', era: 'Byzantium, 500s', plan: 'cells', note: 'Many small pieces, no single hero. Light seems to come from inside the wall.', d: { curve: 0.05, busy: 0.85, scale: 0.35, glow: 0.55 } },
    pyramid: { name: 'Pyramid', era: 'High Renaissance, 1500s', plan: 'pyramid', note: 'A wide base and one high point. It is the steadiest shape a picture can have.', d: { curve: 0, agree: 0.8 }, x: 0.5, y: 0.2 },
    baroque: { name: 'Baroque diagonal', era: 'Rome, 1600s', plan: 'diagonal', note: 'One great slant with the light breaking on it. One side is full and the other side falls into the dark.', d: { curve: 0.25, contrast: 0.95, dark: 0.75, glow: 0.35 }, angle: 38 },
    serpentine: { name: 'Line of beauty', era: 'Hogarth, 1753', plan: 'bands', note: 'Hogarth called the S-curve the line of beauty. Everything here follows one.', d: { curve: 1, agree: 0.9, busy: 0.3 }, angle: 28 },
    cabin: { name: 'Log cabin quilt', era: 'America, 1860s', plan: 'cabin', note: 'Strips built out from one centre block. One half is light and the other is dark, split along the diagonal.', d: { curve: 0, contrast: 0.9, scale: 0.4 }, x: 0.5, y: 0.5 },
    triangles: { name: 'Triangle quilt', era: 'America, 1800s', plan: 'tiles', note: 'One square cut corner to corner, then turned again and again. Two triangles make a whole world of patterns.', d: { curve: 0, contrast: 0.9, scale: 0.1 } },
    housetop: { name: 'Improvised quilt', era: "Gee's Bend, Alabama, 1920s on", plan: 'cabin', loose: 1, note: "In the spirit of the Gee's Bend quilters: squares inside squares, cut by eye and answered as you go. The wobble is the life in it.", d: { curve: 0.14, contrast: 0.85, scale: 0.6 }, x: 0.42, y: 0.55 },
    kente: { name: 'Strip weaving', era: 'Asante and Ewe, West Africa', plan: 'strips', note: 'Kente is woven in narrow strips, then sewn side by side so the blocks land off the beat. The rhythm lives between the strips.', d: { curve: 0, contrast: 0.95, scale: 0.3 } },
    notan: { name: 'Notan', era: 'Japan, and Dow in 1899', plan: 'heart', flat: 1, note: 'Only light and dark, in a few big shapes. The space around a shape is a shape too.', d: { contrast: 1, busy: 0.15, focus: 0.5, curve: 0.6 } },
    nouveau: { name: 'Whiplash line', era: 'Art Nouveau, 1890s', plan: 'bands', note: 'Lines that rise like a stem and snap back like a whip.', d: { curve: 1, agree: 0.75, scale: 0.85, busy: 0.5 }, angle: 72 },
    cubist: { name: 'Facets', era: 'Cubism, 1910', plan: 'cells', note: 'The thing is broken into planes and shown from several sides at once.', d: { curve: 0, focus: 0.8, busy: 0.6, scale: 0.75 } },
    futurist: { name: 'Lines of force', era: 'Futurism, 1912', plan: 'rays', note: 'Everything flies out from one point, the way speed feels.', d: { curve: 0, contrast: 0.95, scale: 0.8 }, x: 0.24, y: 0.66 },
    suprematist: { name: 'Floating shapes', era: 'Suprematism, 1915', plan: 'float', note: 'A few plain shapes with no ground under them, all leaning the same way.', d: { curve: 0, contrast: 0.95, dark: 0.25 }, angle: 32 },
    destijl: { name: 'De Stijl grid', era: 'Holland, 1920', plan: 'grid', note: 'Only up-and-down and across. It balances without ever being even.', d: { curve: 0, scale: 0.95, busy: 0.35 }, angle: 0 },
    constructivist: { name: 'Hard diagonal', era: 'Constructivism, 1920s', plan: 'diagonal', note: 'A wedge driven across the picture. Built to push you.', d: { curve: 0, contrast: 1, scale: 0.8 }, angle: 48 },
    deco: { name: 'Sunburst', era: 'Art Deco, 1920s', plan: 'sunburst', note: 'Rays off a low sun, on the beat. Pure optimism in straight lines.', d: { curve: 0, contrast: 0.95 }, x: 0.5, y: 0.98 },
    chevron: { name: 'Chevron', era: 'Art Deco, and weavers everywhere', plan: 'chevron', note: 'The same angle stacked up. Your eye climbs it.', d: { curve: 0, contrast: 0.95, scale: 0.35 }, x: 0.5 },
    field: { name: 'Color field', era: 'New York, 1950', plan: 'bands', n: 3, note: 'Two or three huge, quiet areas with nothing to read. The size does the talking.', d: { curve: 0.2, contrast: 0.4, busy: 0, agree: 1 }, angle: 0 },
    allover: { name: 'All-over', era: 'New York, 1950', plan: 'cells', note: 'No centre and no edge. Every part is as alive as every other.', d: { curve: 0.95, focus: 0, scale: 0.4, busy: 0.95, contrast: 0.9 } },
    op: { name: 'The fold', era: 'Op Art, 1960s', plan: 'fold', note: 'Plain stripes that squeeze together at one line, so a flat board seems to bend.', d: { curve: 0.3, contrast: 1, agree: 1 }, angle: 90 },
    golden: { name: 'Golden rooms', era: 'An old idea, much argued over', plan: 'spiral', note: 'Each cut takes the golden share of what is left and turns a corner. You wind inward.', d: { contrast: 0.8, curve: 0.25 } }
  };
  // Abstract artists: how each one built a picture, as a starting structure for a new one.
  const ARTISTS = {
    afklint: { name: 'Hilma af Klint', era: 'Sweden, 1915', plan: 'polar', rings: [0.13, 0.24, 0.35, 0.45], split: 2, note: 'One circle on a dividing line. Whatever is light on one side is dark on the other, and they need each other.', d: { curve: 0, contrast: 1 }, x: 0.5, y: 0.5 },
    delaunay: { name: 'Sonia Delaunay', era: 'Paris, 1910s', plan: 'polar', rings: [0.12, 0.23, 0.35, 0.47], split: 4, note: 'Discs cut into quarters that never match up, so the circle seems to spin.', d: { curve: 0, contrast: 0.95 }, x: 0.42, y: 0.5 },
    popova: { name: 'Lyubov Popova', era: 'Moscow, 1916', plan: 'lines', note: 'Big planes slide over and through each other. Each crossing swaps light for dark.', d: { curve: 0, contrast: 0.9 }, angle: 55 },
    taeuber: { name: 'Sophie Taeuber-Arp', era: 'Zurich, 1916', plan: 'patch', strict: 1, note: 'Plain upright and level blocks, placed like steps in a dance. She taught textiles and it shows.', d: { curve: 0, contrast: 0.85 } },
    klee: { name: 'Paul Klee', era: 'Bauhaus, 1920s', plan: 'patch', note: 'A patchwork of squares, none quite square, moving from dark to light like a scale played slowly.', d: { curve: 0.14, contrast: 0.7 } },
    albers: { name: 'Josef Albers', era: 'America, 1950s', plan: 'nest', lv: [0.24, 0.46, 0.68], tones: [0.95, 0.6, 0.3, 0], note: 'Squares inside squares, sitting low. Nothing happens except tone against tone, and that turns out to be plenty.', d: { curve: 0, contrast: 1 }, x: 0.5, y: 0.66 },
    choucair: { name: 'Saloua Raouda Choucair', era: 'Beirut, 1950s', plan: 'strips', cols: 5, rows: 3, note: 'She made sculpture from modules that lock into each other. A natural fit for a puzzle.', d: { curve: 0.8, contrast: 0.95 } },
    newman: { name: 'Barnett Newman', era: 'New York, 1948', plan: 'cuts', cuts: [[0, 0.6, 0.5, 90], [1, 0.675, 0.5, 90]], tones: [0.9, 0, 0.75], note: 'One huge field and one thin upright line. He called the line a zip. It splits the field and holds it together.', d: { curve: 0 } },
    still: { name: 'Clyfford Still', era: 'San Francisco, 1948', plan: 'bands', jag: 1, note: 'Torn, jagged uprights like cliffs or bark. They look ripped open, not painted on.', d: { curve: 0.12, contrast: 0.95, scale: 1, busy: 0.3 }, angle: 88 },
    kline: { name: 'Franz Kline', era: 'New York, 1950', plan: 'beams', note: 'A few heavy beams slammed across a pale ground. The pale shapes between them matter as much as the beams.', d: { curve: 0, contrast: 1 } },
    frankenthaler: { name: 'Helen Frankenthaler', era: 'New York, 1952', plan: 'cells', n: 6, note: 'A few wide pools that seem to have spread there on their own and stopped at the right moment.', d: { curve: 1, contrast: 0.55, focus: 0.2 } },
    herrera: { name: 'Carmen Herrera', era: 'New York, 1959', plan: 'cuts', cuts: [[0, 1, 0.52, 9], [0, 1, 0.52, -5]], tones: [0, 0, 1], flat: 1, note: 'Two tones and one long blade of a triangle that starts at the very edge of the board. Nothing left to remove.', d: { curve: 0, contrast: 1 } },
    kelly: { name: 'Ellsworth Kelly', era: 'New York, 1960s', plan: 'cuts', cuts: [[0, 0.45, 0.5, -28]], tones: [1, 0], flat: 1, note: 'One curve, two shapes. The edge between them is the whole picture.', d: { curve: 0.9, contrast: 1 } },
    stella: { name: 'Frank Stella', era: 'New York, 1959', plan: 'nest', lv: [0.17, 0.34, 0.51, 0.68], tones: [1, 0.1, 0.9, 0, 1], note: 'Stripes that follow the shape of the board, all the way in. What you see is what is there.', d: { curve: 0, contrast: 1 }, x: 0.5, y: 0.5 },
    martin: { name: 'Agnes Martin', era: 'New Mexico, 1970s', plan: 'bands', n: 8, even: 1, tones: [0, 1, 0, 0.9, 0.1, 1, 0, 1], note: 'Level bands, barely different from each other. You slow down to see it, and that is the point.', d: { curve: 0.05, contrast: 0.6, dark: 0.05 }, angle: 0 },
    diebenkorn: { name: 'Richard Diebenkorn', era: 'Santa Monica, 1970s', plan: 'cuts', cuts: [[0, 0.5, 0.27, 0], [1, 0.42, 0.1, 90], [2, 0.75, 0.13, 158], [0, 0.17, 0.5, 90], [1, 0.3, 0.8, 0], [4, 0.6, 0.6, 68]], tones: [0.55, 0.9, 0.25, 0.1, 0.35, 0.8, 0.15], note: 'One big open field, with all the business pushed up to the edges, like a window with the street below.', d: { curve: 0, contrast: 0.7 } },
    thomas: { name: 'Alma Thomas', era: 'Washington DC, 1960s', plan: 'polar', rings: [0.09, 0.18, 0.27, 0.36, 0.46], split: 3, turn: 1, bands: 1, note: 'Rings of broken color from a retired art teacher looking at her garden. The joins never line up, so it shimmers.', d: { curve: 0, contrast: 0.9 }, x: 0.5, y: 0.5 },
    mohamedi: { name: 'Nasreen Mohamedi', era: 'India, 1970s', plan: 'fan', note: 'Fine lines aimed at a point outside the picture. It feels like speed and total quiet together.', d: { curve: 0, contrast: 0.85 } },
    scully: { name: 'Sean Scully', era: 'New York, 1980s', plan: 'blocks', note: 'Blocks of stripes butted together like a stone wall, some lying down and some standing up.', d: { curve: 0.05, contrast: 0.85 } }
  };
  for (const k in ARTISTS) TRADITIONS[k] = { ...ARTISTS[k], artist: 1 };
  // Good ways in for each mood. The rest are one tap further. The rest are one tap further.
  const TAKES = {
    joy: ['deco', 'kente', 'triangles', 'serpentine', 'delaunay', 'thomas'], wonder: ['star', 'rose', 'golden', 'mosaic', 'afklint', 'klee'], sadness: ['field', 'onecorner', 'nouveau', 'notan', 'still', 'newman'], anger: ['futurist', 'constructivist', 'cubist', 'allover', 'kline', 'popova'], fear: ['baroque', 'op', 'futurist', 'suprematist', 'still', 'kline'],
    still: ['field', 'onecorner', 'destijl', 'martin', 'albers', 'diebenkorn'], longing: ['onecorner', 'serpentine', 'golden', 'baroque', 'mohamedi', 'frankenthaler'], solitude: ['suprematist', 'onecorner', 'field', 'herrera', 'newman', 'diebenkorn'], mystery: ['mosaic', 'nouveau', 'allover', 'golden', 'choucair', 'albers'], courage: ['pyramid', 'constructivist', 'chevron', 'deco', 'kelly', 'stella']
  };
  function take(dials, key) {
    const t = TRADITIONS[key], d = clean(dials); if (!t) return d;
    for (const k in t.d) { const w = k === 'curve' ? 0.9 : k === 'dark' ? 0.4 : k === 'contrast' ? 0.5 : 0.65; d[k] = k === 'glow' ? (Math.abs(d.glow) > 0.2 ? d.glow : t.d.glow) : d[k] * (1 - w) + t.d[k] * w; }
    if (t.angle != null) d.angle = t.angle; if (t.x != null) d.x = t.x; if (t.y != null) d.y = t.y;
    return clean(d);
  }

  // ---------- works measured with the ruler above (raw readings; no pictures are stored) ----------
  const WORKS = /*WORKS*/[
    {"key":"hokusai","artist":"Hokusai","title":"The Great Wave","year":"c. 1831","raw":{"curve":0.437,"agree":0.405,"scale":1.677,"focus":0.637,"contrast":0.482,"dark":0.386,"busy":2.996,"angle":2,"x":0.233,"y":0.57}},
    {"key":"turner","artist":"Turner","title":"The Shipwreck of the Minotaur","year":"c. 1810","raw":{"curve":0.39,"agree":0.38,"scale":1.609,"focus":0.469,"contrast":0.551,"dark":0.683,"busy":3.296,"angle":5,"x":0.428,"y":0.621}},
    {"key":"starry","artist":"van Gogh","title":"The Starry Night","year":"1889","raw":{"curve":0.571,"agree":0.172,"scale":1.362,"focus":0.355,"contrast":0.666,"dark":0.581,"busy":3.638,"angle":8,"x":0.356,"y":0.372}},
    {"key":"wheat","artist":"van Gogh","title":"Wheat Field with Cypresses","year":"1889","raw":{"curve":0.298,"agree":0.107,"scale":1.274,"focus":0.292,"contrast":0.619,"dark":0.423,"busy":3.738,"angle":45,"x":0.544,"y":0.608}},
    {"key":"nightcafe","artist":"van Gogh","title":"The Night Café","year":"1888","raw":{"curve":0.326,"agree":0.113,"scale":1.484,"focus":0.346,"contrast":0.509,"dark":0.563,"busy":3.466,"angle":162,"x":0.733,"y":0.493}},
    {"key":"olives","artist":"van Gogh","title":"Olive Trees","year":"1889","raw":{"curve":0.289,"agree":0.359,"scale":1.79,"focus":0.59,"contrast":0.557,"dark":0.468,"busy":3.045,"angle":179,"x":0.322,"y":0.592}},
    {"key":"scream","artist":"Munch","title":"The Scream","year":"1893","raw":{"curve":0.228,"agree":0.396,"scale":1.327,"focus":0.295,"contrast":0.467,"dark":0.659,"busy":3.638,"angle":169,"x":0.561,"y":0.317}},
    {"key":"monet","artist":"Monet","title":"Water Lilies (detail)","year":"","raw":{"curve":0.402,"agree":0.442,"scale":1.483,"focus":0.337,"contrast":0.483,"dark":0.542,"busy":3.296,"angle":177,"x":0.356,"y":0.511}},
    {"key":"hat","artist":"Matisse","title":"Woman with a Hat","year":"1905","raw":{"curve":0.447,"agree":0.024,"scale":1.484,"focus":0.404,"contrast":0.682,"dark":0.489,"busy":3.434,"angle":38,"x":0.511,"y":0.744}},
    {"key":"pself","artist":"Picasso","title":"Self-Portrait","year":"1907","raw":{"curve":0.318,"agree":0.21,"scale":1.6,"focus":0.454,"contrast":0.555,"dark":0.477,"busy":3.401,"angle":119,"x":0.586,"y":0.744}},
    {"key":"pnude","artist":"Picasso","title":"Seated Nude","year":"c. 1910","raw":{"curve":0.256,"agree":0.271,"scale":1.647,"focus":0.414,"contrast":0.304,"dark":0.764,"busy":3.401,"angle":82,"x":0.381,"y":0.578}},
    {"key":"muse","artist":"Picasso","title":"The Muse","year":"1935","raw":{"curve":0.4,"agree":0.003,"scale":1.507,"focus":0.35,"contrast":0.496,"dark":0.557,"busy":3.584,"angle":37,"x":0.611,"y":0.617}},
    {"key":"comp7","artist":"Kandinsky","title":"Composition VII","year":"1913","raw":{"curve":0.5,"agree":0.152,"scale":1.153,"focus":0.355,"contrast":0.539,"dark":0.543,"busy":3.584,"angle":54,"x":0.367,"y":0.542}},
    {"key":"udnie","artist":"Picabia","title":"Udnie","year":"1913","raw":{"curve":0.383,"agree":0.136,"scale":1.282,"focus":0.401,"contrast":0.718,"dark":0.58,"busy":3.871,"angle":111,"x":0.422,"y":0.594}},
    {"key":"leger","artist":"Léger","title":"Contrast of Forms","year":"1913","raw":{"curve":0.26,"agree":0.337,"scale":0.775,"focus":0.277,"contrast":0.575,"dark":0.515,"busy":3.912,"angle":101,"x":0.622,"y":0.694}},
    {"key":"mondrian","artist":"Mondrian","title":"Cubist composition","year":"c. 1913","raw":{"curve":0.668,"agree":0.063,"scale":1.221,"focus":0.347,"contrast":0.339,"dark":0.364,"busy":3.296,"angle":95,"x":0.5,"y":0.4}},
    {"key":"doesburg","artist":"van Doesburg","title":"Black-and-white composition","year":"","raw":{"curve":0.063,"agree":0.03,"scale":1.421,"focus":0.257,"contrast":0.707,"dark":0.442,"busy":3.434,"angle":102,"x":0.611,"y":0.283}},
    {"key":"canna","artist":"O’Keeffe","title":"Red Canna","year":"","raw":{"curve":0.292,"agree":0.314,"scale":1.41,"focus":0.394,"contrast":0.627,"dark":0.494,"busy":3.638,"angle":79,"x":0.541,"y":0.722}},
    {"key":"iris","artist":"O’Keeffe","title":"Black Iris","year":"1926","raw":{"curve":0.359,"agree":0.313,"scale":1.618,"focus":0.484,"contrast":0.744,"dark":0.526,"busy":3.178,"angle":101,"x":0.487,"y":0.306}},
    {"key":"kahlo","artist":"Kahlo","title":"Self-Portrait with Thorn Necklace","year":"1940","raw":{"curve":0.523,"agree":0.086,"scale":1.358,"focus":0.285,"contrast":0.68,"dark":0.577,"busy":3.497,"angle":85,"x":0.406,"y":0.289}},
    {"key":"asheville","artist":"de Kooning","title":"Asheville","year":"1948","raw":{"curve":0.492,"agree":0.129,"scale":0.93,"focus":0.259,"contrast":0.6,"dark":0.378,"busy":3.689,"angle":43,"x":0.356,"y":0.399}},
    {"key":"basquiat","artist":"Basquiat","title":"Skull (detail)","year":"1981","raw":{"curve":0.346,"agree":0.113,"scale":1.3,"focus":0.395,"contrast":0.655,"dark":0.521,"busy":3.664,"angle":77,"x":0.383,"y":0.517}}
  ]/*END*/;

  // ---------- the composer: an original picture from the dials ----------
  const area = p => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(a) / 2; };
  const mid = p => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
  const thin = p => { let b = 1e9; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 12, c = Math.cos(a), s = Math.sin(a); let lo = 1e9, hi = -1e9; for (const [x, y] of p) { const v = x * c + y * s; lo = Math.min(lo, v); hi = Math.max(hi, v); } b = Math.min(b, hi - lo); } return b; };
  function split(poly, o, ang) { // cut a convex polygon by the line through o at ang
    const nx = -Math.sin(ang), ny = Math.cos(ang), side = p => (p[0] - o[0]) * nx + (p[1] - o[1]) * ny, a = [], b = [];
    for (let i = 0; i < poly.length; i++) { const P = poly[i], Q = poly[(i + 1) % poly.length], p = side(P), q = side(Q); if (p >= 0) a.push(P); if (p <= 0) b.push(P); if ((p > 0 && q < 0) || (p < 0 && q > 0)) { const f = p / (p - q), X = [P[0] + (Q[0] - P[0]) * f, P[1] + (Q[1] - P[1]) * f]; a.push(X); b.push(X); } }
    return [a, b];
  }
  // Skeletons. Each returns convex cells that fill `base`, some with a tone hint (0 light .. 1 dark).
  function skeleton(t, base, F, th, d, r, W, H) {
    const side = (poly, o, a, which) => { const q = split(poly, o, a)[which]; return q.length > 2 && area(q) > 0.5 ? q : null; };
    const along = (o, a, s) => [o[0] + Math.cos(a) * s, o[1] + Math.sin(a) * s], ext = (poly, a) => { const v = poly.map(p => -p[0] * Math.sin(a) + p[1] * Math.cos(a)); return [Math.min(...v), Math.max(...v)]; };
    // Cut poly into parallel strips along `a` at the given offsets (measured across the strips).
    const slice = (poly, a, cuts) => { const out = []; let rest = poly; cuts.slice().sort((p, q) => p - q).forEach(c => { if (!rest) return out.push(null); const o = [-Math.sin(a) * c, Math.cos(a) * c]; out.push(side(rest, o, a, 1)); rest = side(rest, o, a, 0); }); out.push(rest); return out; };
    const uneven = (n, k) => { const w = Array.from({ length: n }, () => Math.exp((r() - 0.5) * 2.6 * k)), T = w.reduce((s, x) => s + x, 0); let c = 0; return w.slice(0, -1).map(x => (c += x / T)); };
    const wedge = (poly, a0, a1) => { const q = side(poly, F, a0, 0); return q && side(q, F, a1, 1); };
    const cells = [], add = (p, tone, more) => { if (p) cells.push({ p, tone, ...more }); };
    if (t.plan === 'bands') {
      const [lo, hi] = ext(base, th), n = t.n || Math.round(5 + 7 * d.busy); slice(base, th, uneven(n, t.even ? 0 : d.scale).map(c => lo + (hi - lo) * c)).forEach((p, i) => add(p, t.tones ? t.tones[i % t.tones.length] : t.n ? [0.35, 0.9, 0.15][i] : undefined));
    } else if (t.plan === 'fold') {
      const [lo, hi] = ext(base, th), n = 13, f = 0.62, w = Array.from({ length: n }, (_, i) => 0.32 + Math.pow(Math.abs(i / (n - 1) - f) * 1.7, 1.3)), T = w.reduce((s, x) => s + x, 0); let c = 0; slice(base, th, w.slice(0, -1).map(x => lo + (hi - lo) * (c += x / T))).forEach((p, i) => add(p, i % 2));
    } else if (t.plan === 'rays') {
      const k = Math.round(9 + 7 * d.busy), a0 = r() * 6.28, c = uneven(k, d.scale * 0.8); const n = k - k % 2, cc = c.slice(0, n - 1), last = cc.length ? 1 : 1; [0, ...cc].forEach((q, i) => { const a1 = a0 + q * 6.2832, a2 = a0 + (i < cc.length ? cc[i] : last) * 6.2832; if (a2 - a1 > 2.8) { const m = (a1 + a2) / 2; ray(a1, m, i); ray(m, a2, i); } else ray(a1, a2, i); });
      function ray(a1, a2, i) { const w = wedge(base, a1, a2); if (!w) return; const am = (a1 + a2) / 2, [x, y] = split(w, along(F, am, 6.5 * Math.cos((a2 - a1) / 2)), am + Math.PI / 2), nr = q => q.length > 2 ? Math.hypot(mid(q)[0] - F[0], mid(q)[1] - F[1]) : 1e9, a = nr(x) < nr(y) ? x : y, b = a === x ? y : x; if (a.length > 2) add(a, d.dark > 0.5 ? 0 : 1, { g: 'sun' }); if (b.length > 2) add(b, i % 2); }
    } else if (t.plan === 'sunburst') {
      const k = 11, R = Math.min(W, H) * 0.24, G = [F[0], H]; F[0] = G[0]; F[1] = G[1];
      for (let i = 0; i < k; i++) { const a0 = Math.PI + i / k * Math.PI, a1 = a0 + Math.PI / k, am = (a0 + a1) / 2, w = wedge(base, a0, a1); if (!w) continue; const [x, y] = split(w, along(F, am, R), am + Math.PI / 2), nearer = q => q.length > 2 && Math.hypot(mid(q)[0] - F[0], mid(q)[1] - F[1]); const a = nearer(x) < nearer(y) ? x : y, b = a === x ? y : x; add(a.length > 2 ? a : null, 0, { g: 'sun' }); add(b.length > 2 ? b : null, i % 2 ? 0.25 : 1); }
    } else if (t.plan === 'rose') {
      const k = [6, 8, 8][Math.floor(r() * 3)], a0 = Math.PI / k, S = Math.min(W, H), rs = [0.13, 0.3, 0.43].map(q => q * S);
      for (let i = 0; i < k; i++) { let w = wedge(base, a0 + i / k * 6.2832, a0 + (i + 1) / k * 6.2832); const am = a0 + (i + 0.5) / k * 6.2832; rs.forEach((R, l) => { if (!w) return; const a = side(w, along(F, am, R), am + Math.PI / 2, 0), b = side(w, along(F, am, R), am + Math.PI / 2, 1), da = a ? Math.hypot(mid(a)[0] - F[0], mid(a)[1] - F[1]) : 1e9, db = b ? Math.hypot(mid(b)[0] - F[0], mid(b)[1] - F[1]) : 1e9; add(da < db ? a : b, l === 0 ? 0 : (i + l) % 2, l === 0 ? { g: 'sun' } : null); w = da < db ? b : a; }); add(w, (i + 1) % 2 ? 0.75 : 1); }
    } else if (t.plan === 'star') {
      const S = Math.min(W, H), P = (a, R) => [F[0] + R * Math.cos(a), F[1] + R * Math.sin(a)], q8 = Math.PI / 8, near2 = (x, y) => { const m = q => q.length > 2 ? Math.hypot(mid(q)[0] - F[0], mid(q)[1] - F[1]) : 1e9; return m(x) < m(y) ? [x, y] : [y, x]; };
      for (let i = 0; i < 16; i++) { const a0 = i * q8, a1 = a0 + q8, w = wedge(base, a0, a1), ev = i % 2 === 0; if (!w) continue; const cut = (poly, Re, Ro) => { const A = P(a0, ev ? Re : Ro), B = P(a1, ev ? Ro : Re); return near2(...split(poly, A, Math.atan2(B[1] - A[1], B[0] - A[0]))); };
        const [s1, r1] = cut(w, S * 0.27, S * 0.185), [s2, r2] = r1.length > 2 ? cut(r1, S * 0.27, S * 0.43) : [[], []], odd = ev ? i + 1 : i, even = (ev ? i : i + 1) % 16;
        if (s1.length > 2) add(s1, 0, { g: 'sun' }); if (s2.length > 2) add(s2, 1, { g: 'k' + odd }); if (r2.length > 2) add(r2, even % 4 ? 0.3 : 0.55, { g: 'o' + even }); }
    } else if (t.plan === 'spiral') {
      let rest = base, dir = Math.floor(r() * 4); const flip = r() < 0.5 ? 1 : 3, tn = [0.95, 0.3, 0.7, 0.05, 1, 0.45, 0.8, 0.2];
      for (let i = 0; i < 7 && area(rest) > 120; i++) { const b = [Math.min(...rest.map(p => p[0])), Math.min(...rest.map(p => p[1])), Math.max(...rest.map(p => p[0])), Math.max(...rest.map(p => p[1]))], v = dir % 2 === 0, neg = dir > 1, f = 0.55 + 0.07 * r(), at = v ? (neg ? b[2] - (b[2] - b[0]) * f : b[0] + (b[2] - b[0]) * f) : (neg ? b[3] - (b[3] - b[1]) * f : b[1] + (b[3] - b[1]) * f), [x, y] = split(rest, v ? [at, 0] : [0, at], v ? Math.PI / 2 : 0); if (x.length < 3 || y.length < 3) break; const ax = v ? 0 : 1, low = mid(x)[ax] < mid(y)[ax] ? x : y, high = low === x ? y : x, off = neg ? high : low; if (thin(off) < 4.4 || thin(off === high ? low : high) < 4.4) break; add(off, tn[i]); rest = off === high ? low : high; dir = (dir + flip) % 4; }
      const m = mid(rest); F[0] = m[0]; F[1] = m[1]; add(rest, undefined, { heart: true });
    } else if (t.plan === 'grid') {
      const n = Math.round(3 + 2 * d.busy), a = th, [l0, h0] = ext(base, a), [l1, h1] = ext(base, a + Math.PI / 2), rows = slice(base, a, uneven(n, 0.9).map(c => l0 + (h0 - l0) * c)); let k = 0;
      rows.forEach(p => { if (!p) return; const cuts = uneven(Math.round(2 + 2 * r()), 0.9).map(c => l1 + (h1 - l1) * c); slice(p, a + Math.PI / 2, cuts).forEach(q => { add(q, [0, 0.05, 1, 0, 0.6, 0.1, 0, 0.9][k++ % 8]); }); });
    } else if (t.plan === 'strips') {
      const a = Math.PI / 2, [lo, hi] = ext(base, a), n = t.cols || Math.max(4, Math.round((hi - lo) / 15)), m = t.rows || Math.max(3, Math.round(H / 17)); slice(base, a, Array.from({ length: n - 1 }, (_, i) => lo + (hi - lo) * (i + 1) / n)).forEach((p, i) => { if (!p) return; const o = i % 2 ? 0.5 : 0; slice(p, 0, Array.from({ length: m }, (_, j) => H * (j + 0.5 + o) / m).filter(y => y > 3 && y < H - 3)).forEach((q, j) => add(q, (j + (i % 4 > 1 ? 1 : 0)) % 2 ? 0.05 + 0.25 * (i % 2) : 1 - 0.25 * (i % 2))); });
    } else if (t.plan === 'cabin') {
      const lv = d.busy > 0.6 ? 4 : 3, z = t.loose ? 0.16 : 0, core = Math.min(W, H) * 0.1; let rest = base;
      const wob = () => (r() - 0.5) * 2 * z, seq = [[-1, 0, 0], [0, 1, 1], [1, 0, 1], [0, -1, 0]];
      for (let l = 0; l < lv; l++) for (const [sx, sy, dk] of seq) { const f = (lv - l - (t.loose ? r() * 0.4 : 0.02)) / lv, far = sx ? (sx < 0 ? F[0] : W - F[0]) : (sy < 0 ? F[1] : H - F[1]), D = core + (far - core) * (f - 1 / lv > 0 ? (lv - l - 1) / lv + (t.loose ? (r() - 0.5) * 0.12 : 0) : 0), o = [F[0] + sx * D, F[1] + sy * D], a = (sx ? Math.PI / 2 : 0) + wob(), [x, y] = split(rest, o, a), ins = q => q.length > 2 && inside(F, q), keep = ins(x) ? x : y, off = keep === x ? y : x; if (off.length < 3 || area(off) < 24 || keep.length < 3) continue; add(off, dk ? (l % 2 ? 0.75 : 1) : (l % 2 ? 0.25 : 0)); rest = keep; }
      add(rest, 0.5, { heart: true });
    } else if (t.plan === 'chevron') {
      const n = Math.round(6 + 3 * d.busy), lean = 0.62, x = [F[0], 0], hw = Math.max(F[0], W - F[0]), span = H + hw * Math.tan(lean), L = side(base, x, Math.PI / 2, 0), Rr = side(base, x, Math.PI / 2, 1), out = [L, Rr].filter(Boolean);
      out.forEach(h => { const left = mid(h)[0] < F[0], a = left ? -lean : lean, c0 = Math.cos(lean); slice(h, a, Array.from({ length: n - 1 }, (_, i) => { const y = span * (i + 1) / n; return -F[0] * Math.sin(a) + y * Math.cos(a) - (hw * Math.tan(lean)) * c0 * 0.0; })).forEach((q, i) => add(q, i % 2 ? 0.05 + 0.3 * (i % 4 > 1 ? 1 : 0) : 1 - 0.3 * (i % 4 > 1 ? 1 : 0))); });
    } else if (t.plan === 'pyramid') {
      const A = [F[0], H * 0.1], bl = [W * 0.1, H], br = [W * 0.9, H]; let a = Math.atan2(bl[1] - A[1], bl[0] - A[0]), b = Math.atan2(br[1] - A[1], br[0] - A[0]);
      const probe = [F[0], H * 0.7], pick = (poly, o, g) => { const [x, y] = split(poly, o, g); return x.length > 2 && inside(probe, x) ? [x, y] : [y, x]; };
      const [m1, left] = pick(base, A, a), [body, right] = pick(m1, A, b);
      slice(left, 0, [H * 0.62]).forEach((p, i) => add(p, i ? 0.7 : 0.9)); slice(right, 0, [H * 0.46]).forEach((p, i) => add(p, i ? 0.65 : 0.95));
      slice(body, 0, [H * 0.42, H * 0.7]).forEach((p, i) => { if (!p) return; if (i === 0) return add(p, 0); const [x, y] = split(p, [F[0] + (i === 1 ? -4 : 7), 0], Math.PI / 2); [x, y].forEach(q => q.length > 2 && add(q, mid(q)[0] < F[0] ? 0.1 + 0.15 * (i - 1) : 0.5)); }); F[1] = H * 0.3;
    } else if (t.plan === 'diagonal') {
      const [x, y] = split(base, [W * 0.5, H * 0.54], th), lit = mid(x)[1] < mid(y)[1] ? x : y, dim = lit === x ? y : x, na = th + Math.PI / 2, [l1, h1] = ext(lit, na), [l0, h0] = ext(dim, th);
      slice(lit, na + (r() - 0.5) * 0.3, uneven(Math.round(4 + 3 * d.busy), d.scale).map(c => l1 + (h1 - l1) * c)).forEach((p, i) => add(p, i % 2 ? 0.1 : 0.65)); slice(dim, th, [l0 + (h0 - l0) * 0.34, l0 + (h0 - l0) * 0.55]).forEach((p, i) => add(p, [1, 0.6, 0.95][i])); const m = mid(lit); F[0] = m[0]; F[1] = m[1];
    } else if (t.plan === 'corner') {
      const right = d.x > 0.5, low = d.y > 0.5, o = [right ? W * 0.62 : W * 0.38, low ? H * 0.62 : H * 0.38], a = (right === low ? -1 : 1) * 0.62, [x, y] = split(base, o, a), c = [right ? W : 0, low ? H : 0], dd = q => Math.hypot(mid(q)[0] - c[0], mid(q)[1] - c[1]), full = dd(x) < dd(y) ? x : y, empty = full === x ? y : x;
      add(empty, 0.04); let k = [full]; for (let g = 0; g < 60 && k.length < 7; g++) { k.sort((p, q) => area(q) - area(p)); const p = k[0], [u, v] = split(p, along(mid(p), r() * 6, 3 * r()), a + (r() - 0.5) * 1.5 + (g % 2 ? 1.2 : 0)); if (u.length > 2 && v.length > 2 && Math.min(area(u), area(v)) > 55 && Math.min(thin(u), thin(v)) > 4.6) k.splice(0, 1, u, v); }
      const tn = [1, 0.55, 0.85, 0.3, 0.95, 0.6, 0.75]; k.forEach((p, i) => add(p, tn[i % 7])); const m = mid(full); F[0] = m[0]; F[1] = m[1];
    } else if (t.plan === 'tiles') {
      const n = Math.max(3, Math.round(W / 24)), g = W / n, m = Math.max(2, Math.round(H / g)), hh = H / m; slice(base, Math.PI / 2, Array.from({ length: n - 1 }, (_, i) => -g * (i + 1)).sort((p, q) => p - q)).forEach(p => { if (!p) return; const i = Math.floor(mid(p)[0] / g); slice(p, 0, Array.from({ length: m - 1 }, (_, j) => hh * (j + 1))).forEach(q => { if (!q) return; const j = Math.min(m - 1, Math.floor(mid(q)[1] / hh)), up = (i + j) % 2, o = [(i + 0.5) * g, (j + 0.5) * hh], [x, y] = split(q, o, Math.atan2(up ? -hh : hh, g)); [x, y].forEach(z => { if (z.length < 3) return; const below = mid(z)[1] > o[1] + (mid(z)[0] - o[0]) * (up ? -hh : hh) / g; add(z, (below ? 1 : 0) ^ (j % 2) ? 1 : 0.05 + 0.25 * ((i + j) % 3 === 0 ? 1 : 0)); }); }); });
    } else if (t.plan === 'cells') {
      const n = t.n || Math.round(12 + 14 * d.busy), S = []; for (let g = 0; g < 4000 && S.length < n; g++) { let q = [r() * W, r() * H]; if (r() < d.focus * 0.8) { const a = r() * 6.28, R = Math.abs(r() + r() - 1) * Math.min(W, H) * 0.55; q = along(F, a, R); } const c = 1 - 0.55 * d.focus * Math.max(0, 1 - Math.hypot(q[0] - F[0], q[1] - F[1]) / (W * 0.4)); if (inside(q, base) && S.every(z => Math.hypot(z[0] - q[0], z[1] - q[1]) > 0.72 * c * Math.sqrt(area(base) / n))) S.push(q); }
      S.forEach((q, i) => { let p = base; S.forEach((z, j) => { if (i === j || !p) return; const o = [(q[0] + z[0]) / 2, (q[1] + z[1]) / 2], a = Math.atan2(z[1] - q[1], z[0] - q[0]) + Math.PI / 2, [x, y] = split(p, o, a), nx = -Math.sin(a), ny = Math.cos(a); p = (q[0] - o[0]) * nx + (q[1] - o[1]) * ny > 0 ? x : y; if (p.length < 3) p = null; }); add(p); });
    } else if (t.plan === 'polar') {
      // Rings built from thin wedges that are joined back into smooth sectors. `split` sectors per ring; `turn` staggers the joins.
      const k = t.split === 3 ? 30 : 32, S = Math.min(W, H), half = Math.PI / k, per = k / t.split, a0 = -Math.PI / 2 + (t.split === 4 ? r() * 0.5 : 0), out = d.dark > 0.6;
      for (let i = 0; i < k; i++) {
        let w = wedge(base, a0 + i * 2 * half, a0 + (i + 1) * 2 * half); const am = a0 + (2 * i + 1) * half, sec = l => Math.floor(((i + (t.turn ? l * 5 : 0)) % k) / per);
        t.rings.forEach((q, l) => { if (!w) return; const [x, y] = split(w, along(F, am, q * S * Math.cos(half)), am + Math.PI / 2), m = z => z.length > 2 ? Math.hypot(mid(z)[0] - F[0], mid(z)[1] - F[1]) : 1e9, near = m(x) < m(y) ? x : y, far = near === x ? y : x, c = sec(l); if (near.length > 2) add(near, t.bands ? [0, 0.7, 0.25, 1, 0.5][l] : t.split === 2 ? (l + c) % 2 : [[0, 1, 0.3, 0.8], [0.9, 0.2, 0.7, 0], [0.1, 0.75, 0, 1], [0.6, 0, 0.95, 0.25]][l][c], { g: `r${l}s${c}` }); w = far.length > 2 ? far : null; });
        const c = Math.floor(i / (t.bands ? k / 5 : per)); add(w, t.bands ? (out ? 0.9 : 0.05) : t.split === 2 ? c : [0.15, 0.7, 0.3, 0.85][c], { g: 'b' + c });
      }
    } else if (t.plan === 'lines') {
      let L = [{ p: base, c: 0 }]; [[0.36, 0.5, 0], [0.62, 0.42, 1.15], [0.5, 0.66, -0.75], [0.72, 0.6, 0.35]].forEach(([x, y, a]) => { L = L.flatMap(q => { const [u, v] = split(q.p, [W * (x + (r() - 0.5) * 0.12), H * y], th + a), okk = u.length > 2 && v.length > 2 && Math.min(area(u), area(v)) > 45 && Math.min(thin(u), thin(v)) > 4; return okk ? [{ p: u, c: q.c + 1 }, { p: v, c: q.c }] : [q]; }); });
      L.forEach((q, i) => add(q.p, q.c % 2 ? [1, 0.7][i % 2] : [0, 0.3][i % 2]));
    } else if (t.plan === 'patch') {
      const n = Math.max(3, Math.round(W / 16)), m = Math.max(3, Math.round(H / 16)), j = t.strict ? 0.5 : 0.7, flip = r() < 0.5, seq = [1, 0, 0.35, 0, 0.8, 0.15, 0, 0.6, 1, 0.2]; let z = Math.floor(r() * 9);
      slice(base, 0, Array.from({ length: m - 1 }, (_, i) => H * (i + 1 + (r() - 0.5) * j * 0.6) / m)).forEach((p, i) => { if (!p) return; slice(p, Math.PI / 2 + (t.strict ? 0 : (r() - 0.5) * 0.12), Array.from({ length: n - 1 }, (_, q) => W * (q + 1 + (r() - 0.5) * j) / n).map(x => -x)).forEach((q, c, all) => { if (!q) return; const f = mid(q)[0] / W; add(q, t.strict ? seq[(z += 1 + (r() < 0.3 ? 1 : 0)) % 10] : clamp((flip ? f : 1 - f) * 0.75 + mid(q)[1] / H * 0.25 + ((i + Math.round(f * n)) % 2 ? 0.17 : -0.17), 0, 1)); }); });
    } else if (t.plan === 'nest') {
      let rest = base; t.lv.forEach((f, l) => { const x0 = F[0] * f, x1 = W - (W - F[0]) * f, y0 = F[1] * f, y1 = H - (H - F[1]) * f; for (const [o, a] of [[[x0, 0], Math.PI / 2], [[x1, 0], Math.PI / 2], [[0, y0], 0], [[0, y1], 0]]) { const [u, v] = split(rest, o, a), keep = u.length > 2 && inside(F, u) ? u : v, off = keep === u ? v : u; if (off.length > 2 && area(off) > 6) add(off, t.tones[l]); rest = keep; } }); add(rest, t.tones[t.lv.length]);
    } else if (t.plan === 'cuts') {
      const fx = r() < 0.5, fy = t.name === 'Carmen Herrera' && r() < 0.5, L = [base]; t.cuts.forEach(([i, x, y, a]) => { const X = fx ? 1 - x : x, Y = (fy ? 1 - y : y) + (a % 90 ? (r() - 0.5) * 0.08 : 0), A = (fx !== fy ? -a : a) * Math.PI / 180, q = split(L[i], [W * X, H * Y], A), g = i => q[i].length > 2 ? mid(q[i]) : [0, 0], vert = Math.abs(a) > 45 && Math.abs(a) < 135; let p = q[0], z = q[1]; if (vert ? (g(0)[0] > g(1)[0]) !== fx : (g(0)[1] < g(1)[1]) !== fy) [p, z] = [z, p]; if (p.length > 2 && z.length > 2) { L[i] = p; L.push(z); } else L.push(null); });
      L.forEach((p, i) => add(p, t.tones[i]));
    } else if (t.plan === 'beams') {
      const j = () => (r() - 0.5) * 0.12, fl = r() < 0.5 ? 1 : -1, B = [[0.5 + j(), 0.36 + j(), 0.1 * fl, 0.17], [0.38 + j(), 0.5, 1.35 * fl, 0.13], [0.66 + j(), 0.62 + j(), -0.75 * fl, 0.15]].map(([x, y, a, w]) => ({ o: [W * x, H * y], a, h: w * Math.min(W, H) * 0.55 })); let L = [base];
      for (const b of B) for (const q of [-1, 1]) L = L.flatMap(p => { const [u, v] = split(p, [b.o[0] - Math.sin(b.a) * b.h * q, b.o[1] + Math.cos(b.a) * b.h * q], b.a); return u.length > 2 && v.length > 2 && Math.min(area(u), area(v)) > 1 ? [u, v] : [u.length > 2 && area(u) > area(v.length > 2 ? v : [[0, 0]]) ? u : v]; });
      L.forEach(p => { const m = mid(p), on = B.some(b => Math.abs(-(m[0] - b.o[0]) * Math.sin(b.a) + (m[1] - b.o[1]) * Math.cos(b.a)) < b.h); add(p, on ? 1 : 0.02); });
    } else if (t.plan === 'fan') {
      const G = [F[0], F[1]], fl = r() < 0.5; F[0] = fl ? W * 1.22 : -W * 0.22; F[1] = H * 1.12; const an = base.map(p => Math.atan2(p[1] - F[1], p[0] - F[0])).map(a => fl && a > 0 ? a - 6.2832 : a), lo = Math.min(...an), hi = Math.max(...an), n = 15; let c = 0; const w = Array.from({ length: n }, (_, i) => (i % 2 ? 0.42 : 1) * (0.75 + 0.5 * r())), T = w.reduce((s, x) => s + x, 0);
      w.forEach((x, i) => { const a = lo + (hi - lo) * c / T; c += x; add(wedge(base, a, lo + (hi - lo) * c / T + (i === n - 1 ? 0.01 : 0)), i % 2 ? 1 : [0.05, 0.3, 0.1][i % 3]); }); F[0] = G[0]; F[1] = G[1];
    } else if (t.plan === 'blocks') {
      const x = 0.42 + 0.16 * r(), [L, Rr] = split(base, [W * x, 0], Math.PI / 2), B = [L, Rr].flatMap((p, i) => split(p, [0, H * (i ? 0.38 + 0.1 * r() : 0.58 + 0.1 * r())], 0)).filter(p => p.length > 2), tn = [[0, 1], [0.35, 0.9], [0.1, 0.65], [0.85, 0.2]];
      B.forEach((p, i) => { const a = i % 3 === 0 ? 0 : Math.PI / 2, [lo, hi] = ext(p, a), n = Math.max(3, Math.round((hi - lo) / 9)); slice(p, a, Array.from({ length: n - 1 }, (_, q) => lo + (hi - lo) * (q + 1) / n)).forEach((q, c) => add(q, tn[i % 4][c % 2])); });
    } else if (t.plan === 'float') {
      let field = [base]; const made = []; const spec = [[0.34, 0.12], [0.16, 0.16], [0.26, 0.07], [0.1, 0.1]];
      for (const [lw, lh] of spec) for (let g = 0; g < 80; g++) { const S = Math.sqrt(area(base)), a = th + (lw === lh ? 0.35 : 0) + (r() - 0.5) * 0.12, hw = lw * S * 0.62, hh = Math.max(3, lh * S * 0.6), c = [W * (0.15 + 0.7 * r()), H * (0.15 + 0.7 * r())], q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [c[0] + i * hw * Math.cos(a) - j * hh * Math.sin(a), c[1] + i * hw * Math.sin(a) + j * hh * Math.cos(a)]), k = field.findIndex(p => q.every(z => inside(z, p) && p.every((e, i) => { const n = p[(i + 1) % p.length], L = Math.hypot(n[0] - e[0], n[1] - e[1]); return L < 0.01 || Math.abs((n[0] - e[0]) * (z[1] - e[1]) - (n[1] - e[1]) * (z[0] - e[0])) / L > 3.6; }))); if (k < 0) continue; let rest = field[k]; const out = []; q.forEach((A, i) => { const B = q[(i + 1) % 4], [x, y] = split(rest, A, Math.atan2(B[1] - A[1], B[0] - A[0])), keep = x.length > 2 && inside(c, x) ? x : y; const off = keep === x ? y : x; if (off.length > 2) out.push(off); rest = keep; }); field.splice(k, 1, ...out); made.push(rest); break; }
      const heavy = d.dark > 0.62; field.forEach(p => add(p, heavy ? 1 : 0)); made.forEach((p, i) => add(p, heavy ? [0, 0.3, 0.1, 0.4][i] : [1, 0.6, 0.85, 0.7][i])); if (made[0]) { const m = mid(made[0]); F[0] = m[0]; F[1] = m[1]; }
    }
    return cells;
  }

  const inside = (q, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  // opt.shape: a convex outline in the w x h box. Without one the picture fills the box.
  function compose(dials, seed, opt) {
    const d = clean(dials), r = rng((seed | 0) * 6151 + 29), W = (opt && opt.w) || 100, H = (opt && opt.h) || 66, two = opt && opt.colors === 2;
    const th = -d.angle * Math.PI / 180, F = [d.x * W, d.y * H], diag = Math.hypot(W, H), near = p => Math.max(0, 1 - Math.hypot(p[0] - F[0], p[1] - F[1]) / (diag * 0.42));
    const shape = opt && opt.shape; let cells = [{ p: shape || [[0, 0], [W, 0], [W, H], [0, H]] }];
    // How far out a point is, 0 at the middle and 1 on the outline; and how far a point is from the outline.
    const C = [W / 2, H / 2], rim = q => { let m = 0; for (let i = 0; i < shape.length; i++) { const a = shape[i], b = shape[(i + 1) % shape.length], c = (b[0] - a[0]) * (C[1] - a[1]) - (b[1] - a[1]) * (C[0] - a[0]), e = (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]); m = Math.max(m, 1 - e / c); } return Math.min(1, m); };
    const room = q => shape ? Math.min(...shape.map((a, i) => { const b = shape[(i + 1) % shape.length]; return Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]); })) : Math.min(q[0], W - q[0], q[1], H - q[1]);
    const pull = (q, gap) => { for (let t = 0; t < 40 && shape && !(inside(q, shape) && room(q) >= gap); t++) q = [q[0] + (C[0] - q[0]) * 0.08, q[1] + (C[1] - q[1]) * 0.08]; return q; };
    if (shape) { const f = pull(F, Math.min(W, H) * 0.2); F[0] = f[0]; F[1] = f[1]; }
    const trad = opt && TRADITIONS[opt.trad], bones = trad && trad.plan !== 'heart' ? skeleton(trad, cells[0].p, F, th, d, r, W, H) : null;
    if (bones && bones.length > 1) cells = bones;
    // 1. the heart: one small closed shape at the focal point, with the lines that make it running on to the edges
    else if (d.focus > 0.22 || d.scale > 0.75) {
      const k = 4 + Math.floor(r() * 3), R = 15 - 8 * d.scale, t0 = r() * 6.28, st = 1 + 0.8 * d.agree, ca = Math.cos(th), sa = Math.sin(th);
      const v = Array.from({ length: k }, (_, i) => { const a = t0 + i / k * 6.283 + (r() - 0.5) * 0.5, x = R * st * Math.cos(a), y = R * 0.85 * Math.sin(a); return pull([clamp(F[0] + x * ca - y * sa, 4, W - 4), clamp(F[1] + x * sa + y * ca, 4, H - 4)], 4); });
      let rest = cells[0].p; const out = [];
      for (let i = 0; i < k; i++) { const A = v[i], B = v[(i + 1) % k]; if (Math.hypot(B[0] - A[0], B[1] - A[1]) < 2) continue; const [a, b] = split(rest, A, Math.atan2(B[1] - A[1], B[0] - A[0])), c = mid(v), ins = (B[0] - A[0]) * (c[1] - A[1]) - (B[1] - A[1]) * (c[0] - A[0]) > 0, keep = ins ? a : b, off = ins ? b : a; if (off.length > 2 && keep.length > 2 && area(off) > 50 && thin(off) > 4 && area(keep) > 40 && thin(keep) > 5) { out.push({ p: off }); rest = keep; } }
      cells = [...out, { p: rest, heart: out.length > 2 }];
    }
    // 2. keep cutting. Scale decides whether big or small shapes get cut; focus pulls the cuts toward the heart.
    const want = bones ? 0 : Math.round(4 + d.busy * 17 + 6 * Math.abs(d.glow)); let cutAng = th;
    for (let t = 0; t < 500 && cells.length < want; t++) {
      const wts = cells.map(c => c.heart ? 0 : Math.pow(area(c.p), 2.2 - 2.4 * d.scale) * (1 + 160 * d.focus * d.focus * Math.pow(near(mid(c.p)), 3))), T = wts.reduce((s, x) => s + x, 0); if (!T) break;
      let u = r() * T, i = 0; while (i < cells.length - 1 && (u -= wts[i]) > 0) i++;
      cutAng = th + (r() + r() - 1) * (1 - d.agree) * Math.PI * 0.75; if (r() < 0.3 * (1 - d.agree)) cutAng += Math.PI / 2;
      const c = cells[i].p, n = [-Math.sin(cutAng), Math.cos(cutAng)], pr = c.map(p => p[0] * n[0] + p[1] * n[1]), lo = Math.min(...pr), hi = Math.max(...pr), f = 0.5 + (r() < 0.5 ? -1 : 1) * (0.03 + 0.33 * d.scale) * (d.scale > 0.5 ? 0.5 + 0.5 * r() : r()), o = mid(c), g = lo + (hi - lo) * f - (o[0] * n[0] + o[1] * n[1]);
      const [a, b] = split(c, [o[0] + n[0] * g, o[1] + n[1] * g], cutAng);
      if (a.length > 2 && b.length > 2 && Math.min(area(a), area(b)) > 80 - 45 * Math.max(d.scale, d.focus) && Math.min(thin(a), thin(b)) > 5.6 - 1.8 * Math.max(d.scale, d.focus)) cells.splice(i, 1, { p: a }, { p: b });
    }
    // 3. one broken rule: a single cut straight across the grain
    if (d.slip && !(bones && ['rose', 'tiles', 'float', 'star', 'rays', 'sunburst', 'cuts', 'polar', 'nest', 'fan', 'blocks'].includes(trad.plan))) { const o = cells.filter(c => !c.heart).sort((a, b) => area(b.p) * (0.3 + near(mid(b.p))) - area(a.p) * (0.3 + near(mid(a.p)))); for (const c of o.slice(0, 4)) { const m = mid(c.p), [a, x] = split(c.p, m, th + Math.PI / 2 + 0.2), e = 5, sh = [m[0] + e * Math.cos(th), m[1] + e * Math.sin(th)], [y, z] = split(a, sh, th + Math.PI / 2 + 0.2), [y2, z2] = split(x, sh, th + Math.PI / 2 + 0.2); const parts = [y, z, y2, z2].filter(p => p.length > 2 && area(p) > 1); if (parts.length === 3 && parts.every(p => area(p) > 30 && thin(p) > 3.4)) { const bar = parts.sort((a, b) => Math.hypot(mid(a)[0] - m[0] - e / 2 * Math.cos(th), mid(a)[1] - m[1] - e / 2 * Math.sin(th)) - Math.hypot(mid(b)[0] - m[0] - e / 2 * Math.cos(th), mid(b)[1] - m[1] - e / 2 * Math.sin(th)))[0]; cells.splice(cells.indexOf(c), 1, ...parts.map(p => ({ p, tone: p === bar ? undefined : c.tone, slip: p === bar }))); break; } } }
    // 4. make neighbours share exactly the same points, then bend the whole sheet at once so nothing tears
    const V = [], vid = p => { for (let i = 0; i < V.length; i++) if (Math.abs(V[i][0] - p[0]) < 1e-4 && Math.abs(V[i][1] - p[1]) < 1e-4) return i; V.push(p); return V.length - 1; };
    for (const c of cells) c.i = c.p.map(vid).filter((x, i, a) => x !== a[(i + 1) % a.length]);
    const shared = new Map();
    cells.forEach((c, ci) => {
      const ring = [];
      c.i.forEach((a, k) => { const b = c.i[(k + 1) % c.i.length], A = V[a], B = V[b], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy); const on = []; V.forEach((P, j) => { if (j === a || j === b) return; const t = ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / (L * L); if (t > 1e-6 && t < 1 - 1e-6 && Math.abs((P[0] - A[0]) * dy - (P[1] - A[1]) * dx) / L < 2e-3) on.push([t, j]); }); on.sort((p, q) => p[0] - q[0]); ring.push(a, ...on.map(o => o[1])); });
      c.ring = ring;
      ring.forEach((a, k) => { const b = ring[(k + 1) % ring.length], key = Math.min(a, b) + '_' + Math.max(a, b); (shared.get(key) || shared.set(key, []).get(key)).push(ci); });
    });
    const cv = d.curve < 0.12 ? 0 : d.curve, waves = [0, 1, 2].map(i => ({ v: i % 2, a: (i % 2 ? 15 : 12) * cv * (0.55 + 0.45 * r()) * (i === 2 ? 0.45 : 1), k: (i === 2 ? 3.2 : 1.3 + r() * 1.1) * Math.PI, f: r() * 6.28 }));
    const eddies = [{ c: F, t: (r() < 0.5 ? -1 : 1) * cv * (0.5 + 1.5 * d.focus) }, { c: [W * (0.2 + 0.6 * r()), H * (0.25 + 0.5 * r())], t: (r() - 0.5) * 2.4 * cv * (1 - d.agree * 0.7) }].map(e => ({ ...e, R: (shape && !inside(e.c, shape) ? 0.01 : room(e.c)) * 0.98 }));
    const jag = trad && trad.jag ? Array.from({ length: 12 }, (_, i) => (i % 2 ? 1 : -1) * (2 + 5 * r())) : null;
    const bend = p => {
      let [x, y] = p; if (jag) { const q = clamp(y / H, 0, 0.9999) * 11, i = Math.floor(q), v = jag[i] + (jag[i + 1] - jag[i]) * (q - i); x += v * (shape ? (1 - rim(p) * rim(p)) * 0.8 : Math.sin(Math.PI * x / W)); }
      if (!cv) return [x, y];
      for (const e of eddies) { const dx = x - e.c[0], dy = y - e.c[1], q = Math.hypot(dx, dy) / e.R; if (q < 1) { const a = e.t * (1 - q) * (1 - q), c = Math.cos(a), s = Math.sin(a); x = e.c[0] + dx * c - dy * s; y = e.c[1] + dx * s + dy * c; } }
      if (shape) { for (const w of waves) { const g = rim([x, y]), b = (1 - g * g) * 0.8; if (w.v) x += w.a * Math.sin(w.k * y / H + w.f) * b; else y += w.a * Math.sin(w.k * x / W + w.f) * b; } return [x, y]; }
      for (const w of waves) { if (w.v) x += w.a * Math.sin(w.k * y / H + w.f) * Math.sin(Math.PI * x / W); else y += w.a * Math.sin(w.k * x / W + w.f) * Math.sin(Math.PI * y / H); }
      return [x, y];
    };
    const edge = (a, b) => { const flip = a > b, A = V[flip ? b : a], B = V[flip ? a : b], n = cv || jag ? Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / 2.1)) : 1, out = []; for (let i = 0; i <= n; i++) out.push(bend([A[0] + (B[0] - A[0]) * i / n, A[1] + (B[1] - A[1]) * i / n])); if (flip) out.reverse(); out.pop(); return out; };
    for (const c of cells) c.pts = c.ring.flatMap((a, k) => edge(a, c.ring[(k + 1) % c.ring.length]));
    // 5. tone: settle light and dark so borders have the asked-for contrast and the whole has the asked-for weight
    const links = []; for (const [key, u] of shared) if (u.length === 2) { const [a, b] = key.split('_').map(Number); links.push([u[0], u[1], Math.hypot(V[a][0] - V[b][0], V[a][1] - V[b][1])]); }
    const lv = two || (trad && trad.flat) ? [0, 1] : [0, 0.25, 0.5, 0.75, 1], A = cells.map(c => area(c.pts)), tot = A.reduce((s, x) => s + x, 0), goal = two ? 1 : 0.1 + 0.85 * d.contrast, wt = 0.1 + 0.8 * d.dark, LT = links.reduce((s, l) => s + l[2], 0) || 1, ext = d.glow > 0.15 ? 0 : d.glow < -0.15 ? 1 : wt > 0.5 ? 0 : 1, G = Math.abs(d.glow), reach = diag * (0.52 - 0.2 * d.dark);
    const fade = cells.map(c => { const m = mid(c.pts), q = clamp(Math.hypot(m[0] - F[0], m[1] - F[1]) / reach, 0, 1); return d.glow >= 0 ? q : 1 - q; });
    function pinned(c) { return c.slip || (c.heart && !(trad && trad.plan === 'cabin' && !two)); }
    const pin = cells.map(c => pinned(c) ? (two || d.contrast > 0.4 ? ext : clamp(wt + (ext ? 1 : -1) * 0.4, 0, 1)) : null), tone = cells.map((c, i) => pin[i] != null ? pin[i] : lv[Math.floor(r() * lv.length)]);
    // A tradition's own light and dark, stretched by contrast and leaned by dark, so the mood still colors it.
    const hinted = cells.map(c => c.tone == null || (c.heart && pinned(c)) ? null : two ? (c.tone > 0.5 ? 1 : 0) : clamp(0.5 + (c.tone - 0.5) * (0.3 + 0.8 * d.contrast) + (d.dark - 0.5) * 0.55, 0, 1)), hw = hinted.some(x => x != null) ? 1 - 0.55 * G : 0;
    const cost = () => { let c = 0, m = 0, s = 0; for (const [a, b, l] of links) c += l * Math.pow(Math.abs(tone[a] - tone[b]) - goal, 2); for (let i = 0; i < A.length; i++) m += tone[i] * A[i]; m /= tot; for (let i = 0; i < A.length; i++) s += Math.pow(tone[i] - m, 2) * A[i]; let g = 0; if (G) for (let i = 0; i < A.length; i++) g += Math.pow(tone[i] - fade[i], 2) * A[i]; if (hw) for (let i = 0; i < A.length; i++) if (hinted[i] != null) g += 1.6 * hw * Math.pow(tone[i] - hinted[i], 2) * A[i] / (G || 1); return (1 - 0.92 * Math.max(G, hw)) * (c / LT + 7 * (m - wt) * (m - wt) + 0.8 * Math.pow(Math.sqrt(s / tot) - goal * 0.45, 2)) + 5 * (G || (hw ? 1 : 0)) * g / tot; };
    hinted.forEach((h, i) => { if (h != null && pin[i] == null) tone[i] = lv.reduce((b, v) => Math.abs(v - h) < Math.abs(b - h) ? v : b, lv[0]); });
    let cur = cost(); for (let t = 0; t < 900; t++) { const i = Math.floor(r() * cells.length); if (pin[i] != null) continue; const o = tone[i]; tone[i] = lv[Math.floor(r() * lv.length)]; const c = cost(); if (c < cur || r() < Math.exp((cur - c) / (0.05 * (1 - t / 900) + 1e-4))) cur = c; else tone[i] = o; }
    { const by = new Map(); cells.forEach((c, i) => { if (c.g) { const k = c.g + '|' + tone[i], m = by.get(c.g) || {}; m[k] = (m[k] || 0) + A[i]; by.set(c.g, m); } }); cells.forEach((c, i) => { if (c.g) { const m = by.get(c.g); tone[i] = +Object.keys(m).reduce((a, b) => m[a] >= m[b] ? a : b).split('|')[1]; } }); }
    const mA = tot / cells.length;
    return cells.map((c, i) => ({ tone: tone[i], dens: clamp((1 + 1.8 * d.focus * near(mid(c.pts))) * Math.pow(A[i] / mA, -0.4 * d.scale), 0.35, 3), pts: c.pts, g: c.g, heart: !!c.heart, slip: !!c.slip }));
  }

  // In words, for teaching.
  function describe(d) {
    d = clean(d); const a = d.angle, dir = a < 15 || a > 165 ? 'flat' : a < 70 ? 'rising to the right' : a < 110 ? 'upright' : 'falling to the right';
    return [
      `${d.curve > 0.6 ? 'Soft, bending lines' : d.curve < 0.3 ? 'Straight, hard lines' : 'Lines that bend a little'}, mostly ${dir}${d.agree > 0.65 ? ', and nearly all agreeing' : d.agree < 0.35 ? ', but pulling against each other' : ''}.`,
      `${d.scale > 0.65 ? 'Very big shapes next to very small ones' : d.scale < 0.35 ? 'Shapes close to one size' : 'A mix of shape sizes'}, ${d.focus > 0.6 ? 'packed around one spot' : d.focus < 0.3 ? 'spread evenly, with no single centre' : 'gathering loosely toward one spot'}.`,
      `${d.contrast > 0.65 ? 'Light set hard against dark' : d.contrast < 0.35 ? 'Tones kept close, so edges whisper' : 'Moderate contrast'}, ${d.dark > 0.6 ? 'and most of it dark' : d.dark < 0.4 ? 'and most of it light' : 'balanced between light and dark'}.` + (d.glow > 0.3 ? ' Light spreads out from one spot, step by step, which the eye reads as a glow.' : d.glow < -0.3 ? ' It darkens toward one spot, so you look into it.' : '') + (d.slip ? ' One cut breaks the rule on purpose.' : '')
    ];
  }

  const api = { workDials, HAND, TRADITIONS, TAKES, take, KEYS, NEUTRAL, FEELINGS, WORDS, WORKS, CAL, clean, readRaw, toDials, read, mix, push, commit, compose, describe };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.FeelLanguage = api;
})(typeof self !== 'undefined' ? self : this);

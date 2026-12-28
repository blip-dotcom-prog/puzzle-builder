// Scrap puzzle engine: outline -> seeds -> planes -> lockups -> pieces -> cut file.
// All lengths are inches. No DOM in here, so it also runs in node for testing.
(function (root) {
  const FL = typeof module !== 'undefined' && module.exports ? require('./feel.js') : root.FeelLanguage;
  const PC0 = typeof module !== 'undefined' && module.exports ? require('./clip.js') : root.polygonClipping;
  // The clipper can stumble when lines almost touch. Round the points and, if needed, nudge the second shape by a hair, then try again.
  const PC = PC0 && Object.fromEntries(['union', 'intersection', 'difference'].map(op => [op, (...gs) => {
    const map = (g, fn) => typeof g[0] === 'number' ? fn(g) : g.map(x => map(x, fn));
    for (let t = 0; ; t++) try { return PC0[op](...gs.map((g, i) => t ? map(g, p => [Math.round(p[0] * 1e5) / 1e5 + (i && t > 1 ? 0.0007 * t : 0), Math.round(p[1] * 1e5) / 1e5 + (i && t > 1 ? 0.0005 * t : 0)]) : g)); } catch (e) { if (t > 5) throw e; }
  }]));
  const GA = Math.PI * (3 - Math.sqrt(5)); // golden angle, 137.5 degrees

  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const shared = {};
  // ---------- subjects (drawn in a 100-wide box, y down) ----------
  const SUBJECTS = {
    tree: { name: 'Tree', smooth: true, pts: [[50,4],[68,8],[82,20],[90,36],[86,52],[74,62],[61,66],[59,74],[61,86],[68,96],[32,96],[39,86],[41,74],[39,66],[26,62],[14,52],[10,36],[18,20],[32,8]] },
    bird: { name: 'Bird', smooth: true, pts: [[3,36],[14,24],[27,18],[39,23],[56,33],[74,45],[97,56],[93,64],[73,63],[59,75],[41,80],[25,72],[16,56],[13,43]] },
    fish: { name: 'Fish', smooth: true, pts: [[3,50],[18,35],[40,26],[60,29],[75,41],[96,22],[89,50],[96,78],[75,59],[60,71],[40,74],[18,65]] },
    mountain: { name: 'Mountain', smooth: false, pts: [[0,90],[22,40],[32,56],[50,8],[66,48],[76,34],[100,90]] },
    circle: { name: 'Circle', smooth: false, pts: Array.from({ length: 96 }, (_, i) => [50 + 48 * Math.cos(i / 96 * 2 * Math.PI), 50 + 48 * Math.sin(i / 96 * 2 * Math.PI)]) },
    rect: { name: 'Rectangle', smooth: false, pts: [[0,0],[100,0],[100,66],[0,66]] },
    wilsonscene: { name: 'Wilson at dusk', series: 'telluride', box: [100, 66],
      note: 'The big cuts are the mountain\'s own lines: skyline, ridges, and the edge between light and shadow. Wood tone follows the light.',
      regions: (() => {
        const S = [[0,44],[10,40],[20,37],[28,29],[36,31],[46,20],[54,14],[60,6],[66,15],[72,20],[80,23],[88,31],[100,38]];
        const B = [[0,52],[30,51],[40,53],[60,54],[100,52]], a1 = [27,38], a2 = [32,45], c1 = [41,42], b = [[57,18],[63,27],[58,37],[64,46]];
        return [
          { tone: 1, pts: [[0,0],[100,0], ...S.slice().reverse()] },
          { tone: 0.05, pts: [S[0],S[1],S[2],S[3],a1,a2,B[1],B[0]] },
          { tone: 0.6, pts: [S[3],S[4],c1,B[2],B[1],a2,a1] },
          { tone: 0, pts: [S[4],S[5],S[6],S[7],...b,B[3],B[2],c1] },
          { tone: 0.55, pts: [S[7],S[8],S[9],S[10],S[11],S[12],B[4],B[3],...b.slice().reverse()] },
          { tone: 0.85, pts: [...B,[100,66],[0,66]] }
        ];
      })() },
    ridges: { name: 'Ridgelines', series: 'telluride', box: [100, 66],
      note: 'Each band is one ridge, and each ridge can come from one long scrap. Far ridges are pale and near ones dark, the way distance fades in real mountains.',
      regions: (() => {
        const L = [[[0,0],[100,0]],
          [[0,22],[12,16],[22,20],[34,10],[44,17],[56,12],[66,19],[78,13],[90,20],[100,15]],
          [[0,34],[14,27],[26,33],[40,24],[52,31],[64,25],[76,32],[88,26],[100,31]],
          [[0,45],[16,40],[30,46],[46,37],[60,44],[74,38],[88,45],[100,41]],
          [[0,56],[20,51],[38,57],[56,50],[72,56],[86,51],[100,55]],
          [[0,66],[100,66]]];
        return L.slice(0, -1).map((top, k) => ({ tone: k / 4, pts: [...top, ...L[k + 1].slice().reverse()] }));
      })() },
    wilson: { name: 'Wilson Peak', series: 'telluride', smooth: false, pts: [[0,70],[10,60],[20,56],[28,46],[36,48],[46,34],[54,26],[60,10],[66,22],[72,30],[80,34],[88,46],[100,58],[100,70]] },
    lizard: { name: 'Lizard Head', series: 'telluride', smooth: false, pts: [[0,80],[20,62],[36,48],[43,41],[45,22],[47,8],[52,4],[56,9],[57,25],[60,41],[70,52],[84,66],[100,80]] },
    canyon: { name: 'Box canyon', series: 'telluride', smooth: false, pts: [[0,16],[12,34],[22,50],[31,60],[38,52],[46,32],[52,22],[58,33],[65,53],[71,58],[80,44],[90,28],[100,14],[100,90],[0,90]] },
    aspen: { name: 'Aspen leaf', series: 'telluride', smooth: true, pts: [[49,0],[51,0],[52,14],[70,17],[88,32],[94,52],[86,72],[70,86],[56,93],[50,98],[44,93],[30,86],[14,72],[6,52],[12,32],[30,17],[48,14]] },
    test: { name: 'Fit test', smooth: false, pts: [[0,0],[100,0],[100,50],[0,50]] }
  };

  // ---------- feelings: abstract pieces. Big lines, piece size and rhythm carry the mood, not a picture. ----------
  (() => {
    const xs = Array.from({ length: 51 }, (_, i) => i * 2), ys = Array.from({ length: 34 }, (_, i) => i * 2);
    const line = fn => xs.map(x => [x, fn(x)]), rev = a => a.slice().reverse();
    const arc = (cx, cy, r, n = 28) => Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI * (1 - i / n); return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; });
    // Desert: long flat strata, a mesa step, one low sun.
    {
      const top = [[0,20],[30,20],[34,14],[62,14],[66,20],[69,20]], sun = arc(76, 20, 7, 16), end = [[83,20],[100,20]];
      const d1 = line(x => 31 + 3.5 * Math.sin((x - 10) / 100 * 5)), d2 = line(x => 43 + 4.5 * Math.sin((x + 30) / 100 * 3.8 + 1)), d3 = line(x => 55 + 2.5 * Math.sin(x / 100 * 3.1 + 2.5));
      SUBJECTS.desert = { name: 'Desert', series: 'feel', box: [100, 66],
        note: 'Long flat cuts and a few big, quiet pieces give space and stillness. The sun is the only round thing, so your eye rests there.',
        regions: [
          { tone: 0.2, dens: 0.35, pts: [[0,0],[100,0], ...rev(end), ...rev(sun), ...rev(top)] },
          { tone: 0, dens: 0.3, pts: sun },
          { tone: 0.95, dens: 1, pts: [...top, ...end, ...rev(d1)] },
          { tone: 0.55, dens: 1.2, pts: [...d1, ...rev(d2)] },
          { tone: 0.35, dens: 1.1, pts: [...d2, ...rev(d3)] },
          { tone: 0.8, dens: 0.6, pts: [...d3, [100,66],[0,66]] }
        ] };
    }
    // Ocean: one wave shape repeated, bigger and slower toward you.
    {
      const wave = (base, amp, len, ph) => line(x => { const t = (x + ph) / len * 2 * Math.PI; return base + amp * Math.sin(t + 0.6 * Math.sin(t)); });
      const L = [[[0,0],[100,0]], [[0,12],[100,12]], wave(22, 1.5, 18, 3), wave(32, 2.5, 26, 9), wave(44, 4, 36, 20), wave(56, 5, 50, 6), [[0,66],[100,66]]];
      const tone = [0.1, 0.9, 0.45, 0.95, 0.55, 1], dens = [0.3, 1.7, 1.3, 1, 0.75, 0.6];
      SUBJECTS.ocean = { name: 'Ocean', series: 'feel', box: [100, 66],
        note: 'The same wave repeats, bigger and slower as it comes toward you. Light and dark bands alternate. The rhythm does the work.',
        regions: L.slice(0, -1).map((t, k) => ({ tone: tone[k], dens: dens[k], pts: [...t, ...rev(L[k + 1])] })) };
    }
    // River: small quick pieces down the middle, big slow ones on the banks.
    {
      const c = y => 50 + 22 * Math.sin(y / 66 * 6.9 + 0.4), w = y => 4 + 3 * y / 66, col = fn => ys.map(y => [fn(y), y]);
      const eL = col(y => c(y) - w(y) - 13), rL = col(y => c(y) - w(y)), rR = col(y => c(y) + w(y)), eR = col(y => c(y) + w(y) + 13);
      SUBJECTS.river = { name: 'River', series: 'feel', box: [100, 66],
        note: 'Small, quick pieces run down the middle and big, slow ones sit on the banks. You speed up when you build the water.',
        regions: [
          { tone: 0.95, dens: 0.45, pts: [[0,0], ...eL, [0,66]] },
          { tone: 0.6, dens: 1, pts: [...eL, ...rev(rL)] },
          { tone: 0.05, dens: 2.4, pts: [...rL, ...rev(rR)] },
          { tone: 0.5, dens: 1, pts: [...rR, ...rev(eR)] },
          { tone: 0.85, dens: 0.45, pts: [...eR, [100,66],[100,0]] }
        ] };
    }
    // Sunrise: rings that grow by Fibonacci steps from the golden cut of the horizon.
    {
      const cx = 38.2, cy = 46, R = [8, 13, 21, 34].map(r => arc(cx, cy, r)), g = line(x => 55 + 1.5 * Math.sin(x / 100 * 9.4));
      SUBJECTS.sunrise = { name: 'Sunrise', series: 'feel', box: [100, 66],
        note: 'The rings grow by Fibonacci steps (8, 13, 21, 34) from the golden cut of the horizon. Each ring is darker and calmer than the one inside it.',
        regions: [
          { tone: 0, dens: 1, pts: R[0] },
          { tone: 0.25, dens: 1.4, pts: [...R[1], ...rev(R[0])] },
          { tone: 0.5, dens: 1.2, pts: [...R[2], ...rev(R[1])] },
          { tone: 0.75, dens: 1, pts: [...R[3], ...rev(R[2])] },
          { tone: 1, dens: 0.4, pts: [[0,0],[100,0],[100,46], ...rev(R[3]), [0,46]] },
          { tone: 0.9, dens: 0.8, pts: [[0,46],[100,46], ...rev(g)] },
          { tone: 0.6, dens: 0.6, pts: [...g, [100,66],[0,66]] }
        ] };
    }
    // Canyon: nested walls. Pieces get smaller and lighter as you go in and down.
    {
      const c = 46, U = [[12, 40], [24, 48], [35, 56], [44, 63]].map(([h, yb]) => Array.from({ length: 41 }, (_, i) => { const t = -1 + i / 20; return [c + h * t, yb * (1 - Math.pow(Math.abs(t), 2.5))]; }));
      const tone = [0, 0.35, 0.6, 0.8], dens = [1.6, 1.3, 1, 0.8];
      SUBJECTS.canyon2 = { name: 'Canyon', series: 'feel', box: [100, 66],
        note: 'Walls nest inside walls. Pieces get smaller and lighter as you go in and down, so the build pulls you toward the light.',
        regions: [
          { tone: tone[0], dens: dens[0], pts: U[0] },
          ...[1, 2, 3].map(k => ({ tone: tone[k], dens: dens[k], pts: [...U[k], ...rev(U[k - 1])] })),
          { tone: 1, dens: 0.45, pts: [[0,0], ...U[3], [100,0],[100,66],[0,66]] }
        ] };
    }
    const t = SUBJECTS.test; delete SUBJECTS.test; SUBJECTS.test = t;
  })();

  // ---------- voices: original compositions built the way each artist built pictures. Not copies of any work. ----------
  (() => {
    const rev = a => a.slice().reverse();
    // A line through the field with circles centred on it. Every circle is cut in half by the line.
    function axisScene(P, Q, cornersA, cornersB, circles, tones) {
      const len = dist(P, Q), u = [(Q[0] - P[0]) / len, (Q[1] - P[1]) / len], n0 = [-u[1], u[0]], regs = [];
      for (const [corners, key] of [[cornersA, 'a'], [cornersB, 'b']]) {
        const sg = (corners[0][0] - P[0]) * n0[0] + (corners[0][1] - P[1]) * n0[1] > 0 ? 1 : -1, n = [n0[0] * sg, n0[1] * sg];
        const arcOf = (c, r) => Array.from({ length: 25 }, (_, i) => { const a = Math.PI * (1 - i / 24); return [c[0] + r * (Math.cos(a) * u[0] + Math.sin(a) * n[0]), c[1] + r * (Math.cos(a) * u[1] + Math.sin(a) * n[1])]; });
        const field = [P];
        for (const ci of circles) {
          const c = [P[0] + u[0] * len * ci.t, P[1] + u[1] * len * ci.t], R = ci.r;
          field.push(...arcOf(c, R[R.length - 1]));
          R.forEach((r, k) => regs.push({ tone: ci.tone[key][k], dens: 1.3, pts: k === 0 ? arcOf(c, r) : [...arcOf(c, r), ...rev(arcOf(c, R[k - 1]))] }));
        }
        field.push(Q, ...corners);
        regs.push({ tone: tones[key], dens: 0.45, pts: field });
      }
      return regs;
    }
    shared.axisScene = axisScene;
    SUBJECTS.duality = { name: 'Duality · af Klint', series: 'voice', box: [100, 66],
      note: 'In the voice of Hilma af Klint: one axis, and every ring is light on one side and dark on the other. Opposites held in one shape.',
      regions: axisScene([50, 0], [50, 66], [[0, 66], [0, 0]], [[100, 66], [100, 0]], [{ t: 0.5, r: [6, 12, 19, 27], tone: { a: [0.5, 0.1, 0.9, 0.1], b: [0.5, 0.9, 0.1, 0.9] } }], { a: 0.95, b: 0.05 }) };
    SUBJECTS.orbit = { name: 'Orbit · Kandinsky', series: 'voice', box: [100, 66],
      note: 'In the voice of Kandinsky: one rising diagonal, with a heavy circle low on it and a small one high. Weight against lightness, like two notes.',
      regions: axisScene([0, 58], [100, 10], [[100, 0], [0, 0]], [[100, 66], [0, 66]], [{ t: 0.36, r: [9, 17], tone: { a: [0.5, 0.95], b: [0.4, 0.05] } }, { t: 0.78, r: [8], tone: { a: [0.75], b: [0.25] } }], { a: 0.15, b: 0.85 }) };
    {
      const X = [8, 24, 38, 50, 63, 78, 92], tone = [0.6, 0.3, 0.05, 0.1, 0.35, 0.65];
      const C = X.map(xk => Array.from({ length: 34 }, (_, i) => { const t = i / 33; return [50 + (xk - 50) * Math.pow(t, 0.8) + 5 * Math.sin(Math.PI * 1.5 * t) * t, 66 - 66 * t]; }));
      SUBJECTS.bloom = { name: 'Bloom · O\'Keeffe', series: 'voice', box: [100, 66],
        note: 'In the voice of Georgia O\'Keeffe: get so close that the subject fills the frame. Long folds rise from one point, palest at the heart.',
        regions: [
          { tone: 0.95, dens: 0.5, pts: [[0, 66], ...C[0], [0, 0]] },
          ...tone.map((tn, k) => ({ tone: tn, dens: 1.2, pts: [...C[k], ...rev(C[k + 1]).slice(0, -1)] })),
          { tone: 0.9, dens: 0.5, pts: [...C[6], [100, 0], [100, 66]] }
        ] };
    }
    {
      const clip = (poly, a, b, sg) => { const out = [], side = p => sg * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
        for (let i = 0; i < poly.length; i++) { const A = poly[i], B = poly[(i + 1) % poly.length], da = side(A), db = side(B); if (da >= 0) out.push(A); if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const f = da / (da - db); out.push([A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f]); } } return out; };
      let planes = [{ p: [[0, 0], [100, 0], [100, 66], [0, 66]], c: 0 }];
      for (const [a, b] of [[[30, 0], [55, 66]], [[0, 42], [100, 18]], [[62, 0], [100, 50]], [[0, 12], [70, 66]]])
        planes = planes.flatMap(pl => { const x = clip(pl.p, a, b, 1), y = clip(pl.p, a, b, -1); return x.length >= 3 && y.length >= 3 && Math.abs(area(x)) > 60 && Math.abs(area(y)) > 60 ? [{ p: x, c: pl.c + 1 }, { p: y, c: pl.c }] : [pl]; });
      SUBJECTS.planes = { name: 'Planes · Picasso', series: 'voice', box: [100, 66],
        note: 'In the voice of Picasso: four straight lines break the field, and every plane flips tone from its neighbour. The eye builds the object.',
        regions: planes.map((pl, i) => ({ tone: pl.c % 2 ? 0.65 + 0.3 * (i % 2) : 0.08 + 0.25 * (i % 2), dens: 1, pts: pl.p })) };
    }
    const t = SUBJECTS.test; delete SUBJECTS.test; SUBJECTS.test = t;
  })();

  // ---------- more compositions ----------
  (() => {
    const rev = a => a.slice().reverse(), ys = Array.from({ length: 34 }, (_, i) => i * 2), xs = Array.from({ length: 51 }, (_, i) => i * 2);
    const col = fn => ys.map(y => [fn(y), y]), line = fn => xs.map(x => [x, fn(x)]);
    const tri = t => { t -= Math.floor(t); return t < 0.5 ? 4 * t - 1 : 3 - 4 * t; };
    const clipHP = (poly, a, b, sg) => { const out = [], side = p => sg * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
      for (let i = 0; i < poly.length; i++) { const A = poly[i], B = poly[(i + 1) % poly.length], da = side(A), db = side(B); if (da >= 0) out.push(A); if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const f = da / (da - db); out.push([A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f]); } } return out; };
    const clipRect = poly => { let p = poly; for (const [a, b] of [[[0, 0], [100, 0]], [[100, 0], [100, 66]], [[100, 66], [0, 66]], [[0, 66], [0, 0]]]) p = clipHP(p, a, b, 1); return p; };
    const cols = (L, tone, dens) => [{ tone: tone[0], dens: dens[0], pts: [[0, 0], ...L[0], [0, 66]] },
      ...L.slice(0, -1).map((l, k) => ({ tone: tone[k + 1], dens: dens[k + 1], pts: [...l, ...rev(L[k + 1])] })),
      { tone: tone[L.length], dens: dens[L.length], pts: [...L[L.length - 1], [100, 66], [100, 0]] }];
    const add = (key, name, series, note, regions) => { SUBJECTS[key] = { name, series, box: [100, 66], note, regions: regions.filter(r => r.pts.length >= 3 && Math.abs(area(r.pts)) > 8) }; };

    { const c = y => 50 + 15 * tri(y / 66 * 1.6 + 0.15);
      add('storm', 'Storm', 'feel', 'One bright, jagged line splits two heavy, dark sides. Small sharp pieces sit on the bolt and big slow ones wait beside it.',
        cols([col(y => c(y) - 17), col(y => c(y) - 3.5), col(y => c(y) + 3.5), col(y => c(y) + 17)], [0.95, 0.7, 0, 0.75, 1], [0.6, 1, 2.2, 1, 0.6])); }
    { const X = [14, 31, 45, 62, 80], Wd = [4, 5, 3.5, 5, 4], L = [], tone = [0.15], dens = [0.8];
      X.forEach((x, k) => { const sw = y => 2 * Math.sin(y / 66 * Math.PI + k * 1.7); L.push(col(y => x - Wd[k] / 2 + sw(y)), col(y => x + Wd[k] / 2 + sw(y))); tone.push(k % 2 ? 0.9 : 1, [0.3, 0.1, 0.25, 0.2, 0.35][k]); dens.push(1.5, 0.8); });
      add('forest', 'Forest', 'feel', 'Tall dark uprights with pale gaps between them. The eye travels up and down, never across.', cols(L, tone, dens)); }
    { const L = [[[0, 0], [100, 0]], line(x => 18 + 1.5 * Math.sin(x / 100 * 4 + 1)), line(x => 34 + 2 * Math.sin(x / 100 * 3 + 3)), line(x => 50 + 1.5 * Math.sin(x / 100 * 3.5)), [[0, 66], [100, 66]]], tone = [0.05, 0.2, 0, 0.3];
      add('drift', 'Drift', 'feel', 'Almost nothing happens: a few slow lines, big pale pieces. Quiet is a feeling too.', L.slice(0, -1).map((t, k) => ({ tone: tone[k], dens: 0.6, pts: [...t, ...rev(L[k + 1])] }))); }
    { let planes = [{ p: clipHP([[0, 0], [100, 0], [100, 66], [0, 66]], [58, 0], [46, 66], 1), c: 0, sh: 0 }, { p: clipHP([[0, 0], [100, 0], [100, 66], [0, 66]], [58, 0], [46, 66], -1), c: 0, sh: 9 }];
      for (const c0 of [-14, 0, 14, 28, 42]) planes = planes.flatMap(pl => { const a = [0, c0 + pl.sh], b = [100, c0 + pl.sh + 25], x = clipHP(pl.p, a, b, 1), y = clipHP(pl.p, a, b, -1); return x.length >= 3 && y.length >= 3 ? [{ ...pl, p: x, c: pl.c + 1 }, { ...pl, p: y }] : [pl]; });
      const tone = [0.2, 0.75, 0.4, 0.95, 0.1, 0.6];
      add('fault', 'Fault', 'feel', 'Tilted layers, broken by one slip. Everything lines up except at the break, and that is where you look.', planes.map(pl => ({ tone: tone[pl.c % 6], dens: 1, pts: pl.p }))); }
    { const c = [38.2, 40.8], K = 7, tone = [0.05, 0.6, 0.25, 0.9, 0.4, 0.75, 0.15];
      const arm = k => Array.from({ length: 29 }, (_, i) => { const r = i * 5, th = k * 2 * Math.PI / K + 0.008 * r; return [c[0] + r * Math.cos(th), c[1] + r * Math.sin(th)]; });
      add('whirl', 'Whirl', 'feel', 'Seven arms turn around one point. Pieces start tiny at the centre and grow as they swing out.',
        tone.map((tn, k) => { const a = arm(k), b = arm(k + 1), th0 = k * 2 * Math.PI / K + 0.008 * 140, mid = [1, 2, 3].map(q => { const th = th0 + q / 4 * 2 * Math.PI / K; return [c[0] + 140 * Math.cos(th), c[1] + 140 * Math.sin(th)]; }); return { tone: tn, dens: 1, pts: clipRect([...a, ...mid, ...rev(b).slice(0, -1)]) }; })); }
    { const cx = 22, cy = 66, R = [9, 18, 29, 41, 55, 71, 89, 115], tone = [0.05, 0.8, 0.2, 0.9, 0.35, 0.95, 0.5, 1];
      const arc = r => Array.from({ length: 41 }, (_, i) => { const a = Math.PI * (1 - i / 40); return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; });
      add('ripples', 'Ripples', 'feel', 'Rings spread from a point at the edge, each wider and slower than the last. Something happened just out of frame.',
        R.map((r, k) => ({ tone: tone[k], dens: k < 3 ? 1.5 : 1, pts: clipRect(k ? [...arc(r), ...rev(arc(R[k - 1]))] : arc(r)) }))); }
    { let r = [0, 0, 100, 66]; const regs = [], tone = [0.1, 0.85, 0.3, 0.05, 0.95, 0.5, 0.2], rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
      for (let i = 0; i < 6; i++) { const [x0, y0, x1, y1] = r, w = (x1 - x0) * 0.618, h = (y1 - y0) * 0.618;
        if (i % 4 === 0) { regs.push(rect(x0, y0, x0 + w, y1)); r = [x0 + w, y0, x1, y1]; } else if (i % 4 === 1) { regs.push(rect(x0, y0, x1, y0 + h)); r = [x0, y0 + h, x1, y1]; }
        else if (i % 4 === 2) { regs.push(rect(x1 - w, y0, x1, y1)); r = [x0, y0, x1 - w, y1]; } else { regs.push(rect(x0, y1 - h, x1, y1)); r = [x0, y0, x1, y1 - h]; } }
      regs.push(rect(...r));
      add('rooms', 'Rooms · Mondrian', 'voice', 'In the voice of Mondrian: each cut takes the golden share of what is left, turning as it goes. The rooms shrink toward one small heart.', regs.map((pts, k) => ({ tone: tone[k], dens: k < 2 ? 0.8 : 1.3, pts }))); }
    // ---------- I and It: the inner and the outer, given to each artist. `b` is the share that is I. ----------
    {
      const B = b => Math.min(0.8, Math.max(0.2, b == null ? 0.38 : +b)), ok = r => r.pts.length >= 3 && Math.abs(area(r.pts)) > 8;
      const iit = (key, name, pair, note, fn) => { SUBJECTS[key] = { name, series: 'iit', pair, box: [100, 66], note, regions: b => fn(B(b)).filter(ok) }; };
      const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], R0 = rect(0, 0, 100, 66);
      iit('iit_afklint', 'af Klint', 'afklint', 'af Klint: one axis between inner and outer, and one set of rings that crosses it. Each side carries a little of the other.',
        b => { const x = 100 * b, R = Math.min(x, 100 - x, 33) - 4; return shared.axisScene([x, 0], [x, 66], [[0, 66], [0, 0]], [[100, 66], [100, 0]], [{ t: 0.5, r: [R * 0.38, R * 0.62, R], tone: { a: [0.9, 0.1, 0.9], b: [0.1, 0.9, 0.1] } }], { a: 0.05, b: 0.95 }); });
      iit('iit_picasso', 'Picasso', 'picasso', 'Picasso: one break between I and It, then both sides shattered by the same three lines, so you see inner and outer at once.',
        b => { const x = 100 * b; let pl = [{ p: clipHP(R0, [x + 12, 0], [x - 12, 66], 1), i: 1, c: 0 }, { p: clipHP(R0, [x + 12, 0], [x - 12, 66], -1), i: 0, c: 0 }];
          for (const [a, q] of [[[0, 20], [100, 48]], [[0, 58], [100, 30]], [[22, 0], [74, 66]]]) pl = pl.flatMap(o => { const u = clipHP(o.p, a, q, 1), v = clipHP(o.p, a, q, -1); return u.length >= 3 && v.length >= 3 && Math.abs(area(u)) > 40 && Math.abs(area(v)) > 40 ? [{ ...o, p: u, c: o.c + 1 }, { ...o, p: v }] : [o]; });
          return pl.map(o => ({ tone: o.i ? (o.c % 2 ? 0.28 : 0.02) : (o.c % 2 ? 0.72 : 1), dens: 1, pts: o.p })); });
      iit('iit_okeeffe', "O'Keeffe", 'arp', "O'Keeffe: the I opens like a flower from one point at the bottom edge. The It is everything it opens into.",
        b => { const S = Math.min(42, 12 + 50 * b), tone = [0.3, 0.12, 0, 0.05, 0.18, 0.34];
          const C = [-3, -2, -1, 0, 1, 2, 3].map(k => Array.from({ length: 34 }, (_, i) => { const t = i / 33; return [50 + k / 3 * S * Math.pow(t, 0.8) + 5 * Math.sin(Math.PI * 1.5 * t) * t, 66 - 66 * t]; }));
          return [{ tone: 1, dens: 0.5, pts: [[0, 66], ...C[0], [0, 0]] }, ...tone.map((tn, k) => ({ tone: tn, dens: 1.2, pts: [...C[k], ...rev(C[k + 1]).slice(0, -1)] })), { tone: 0.92, dens: 0.5, pts: [...C[6], [100, 0], [100, 66]] }]; });
      iit('iit_kandinsky', 'Kandinsky', 'golden', 'Kandinsky: two circles on one rising line. The light one is I and the dark one is It. Slide the balance and one swells as the other shrinks.',
        b => { const r1 = 6 + 16 * b, r2 = 6 + 16 * (1 - b); return shared.axisScene([0, 58], [100, 10], [[100, 0], [0, 0]], [[100, 66], [0, 66]], [{ t: 0.3, r: [r1 * 0.5, r1], tone: { a: [0.15, 0], b: [0.1, 0.05] } }, { t: 0.72, r: [r2 * 0.5, r2], tone: { a: [0.85, 1], b: [0.9, 0.95] } }], { a: 0.7, b: 0.35 }); });
      iit('iit_mondrian', 'Mondrian', 'mondrian', 'Mondrian: I is the light rooms, It the dark ones. Nothing overlaps and nothing is centred, yet it balances.',
        b => { const x = 100 * b, g = 66 * 0.618, h = 66 * 0.382, m = x + (100 - x) * 0.618; return [[0, rect(0, 0, x, g)], [0.2, rect(0, g, x, 66)], [0.7, rect(x, 0, 100, h)], [1, rect(x, h, m, 66)], [0.85, rect(m, h, 100, 66)]].map(([tone, pts]) => ({ tone, dens: 1, pts })); });
      iit('iit_brancusi', 'Brâncuși', 'brancusi', 'Brâncuși: the I is one upright form with no top and no bottom. The It is the space that holds it.',
        b => { const w = y => (5 + 22 * b) * (0.72 + 0.28 * tri(y / 66 * 3)); return cols([col(y => 50 - w(y)), col(y => 50 + w(y))], [0.95, 0, 0.85], [0.6, 1.6, 0.6]); });
      iit('iit_gaudi', 'Gaudí', 'gaudi', 'Gaudí: the I is a hollow, like a nave or a shell. The It wraps around it in layers.',
        b => { const H = 10 + 38 * b, U = [[0.4, 40], [0.7, 50], [1, 60]].map(([f, yb]) => Array.from({ length: 41 }, (_, i) => { const t = -1 + i / 20; return [50 + H * f * t, yb * (1 - Math.pow(Math.abs(t), 2.5))]; }));
          return [{ tone: 0, dens: 1.5, pts: U[0] }, { tone: 0.2, dens: 1.2, pts: [...U[1], ...rev(U[0])] }, { tone: 0.4, dens: 1, pts: [...U[2], ...rev(U[1])] }, { tone: 1, dens: 0.5, pts: [[0, 0], ...U[2], [100, 0], [100, 66], [0, 66]] }]; });
      iit('iandit', 'Halves', 'flow', 'A light I and a dark It. Each band between them is half the one before, so you can keep closing the distance and never arrive.',
        b => { const x0 = 6 + 34 * b, d = 78 - x0, X = [x0, x0 + d / 2, x0 + d * 0.75, x0 + d * 0.875, 78]; return cols(X.map(x => col(y => x + 3 * Math.sin(Math.PI * y / 66))), [0, 0.35, 0.55, 0.75, 0.9, 1], [1.2, 0.7, 0.9, 1.1, 1.3, 0.6]); });
    }
    // ---------- Wilson Peak from Wilson Mesa (stylised from memory, not traced) ----------
    {
      const S = [[0,44],[10,40],[20,37],[28,29],[36,31],[46,20],[54,14],[60,6],[66,15],[72,20],[80,23],[88,31],[100,38]], Bl = [[0,50],[30,49],[40,50.5],[60,51],[100,50]], a1 = [27,38], a2 = [32,44], c1 = [41,41], bb = [[57,18],[63,27],[58,36],[64,44]];
      const M = line(x => 57 + 0.8 * Math.sin(x / 100 * 5));
      const scene = T => [
        { tone: T[0], dens: 0.5, pts: [[0, 0], [100, 0], ...rev(S)] },
        { tone: T[1], dens: 1, pts: [S[0], S[1], S[2], S[3], a1, a2, Bl[1], Bl[0]] },
        { tone: T[2], dens: 1, pts: [S[3], S[4], c1, Bl[2], Bl[1], a2, a1] },
        { tone: T[1], dens: 1, pts: [S[4], S[5], S[6], S[7], ...bb, Bl[3], Bl[2], c1] },
        { tone: T[2], dens: 1, pts: [S[7], ...S.slice(8), Bl[4], Bl[3], ...rev(bb)] },
        { tone: T[3], dens: 1.2, pts: [...Bl, ...rev(M)] },
        { tone: T[4], dens: 0.6, pts: [...M, [100, 66], [0, 66]] }];
      const morning = [0.45, 0, 0.7, 1, 0.22], glow = [1, 0.03, 0.58, 0.9, 0.75];
      add('mesa_am', 'Wilson Mesa, morning', 'telluride', 'Pale sky, a bright peak, a dark line of trees, and the open mesa in front. The mesa is the quiet part: big, slow pieces.', scene(morning));
      add('mesa_glow', 'Wilson Mesa, alpenglow', 'telluride', 'The last light is on the peak and everything else has gone dark. Your eye has one place to go.', scene(glow));
      const trunks = [[11, 16], [29, 33], [84, 90]], gaps = [[0, 11], [16, 29], [33, 84], [90, 100]];
      add('mesa_aspen', 'Wilson Mesa, aspens', 'telluride', 'The peak seen between pale aspen trunks. The trunks are the nearest thing and the simplest, and they frame everything behind.',
        [...scene(glow).flatMap(r => gaps.map(([g0, g1]) => ({ ...r, pts: clipHP(clipHP(r.pts, [g0, 0], [g0, 66], -1), [g1, 0], [g1, 66], 1) }))), ...trunks.map(([x0, x1]) => ({ tone: 0, dens: 1.6, pts: [[x0, 0], [x1, 0], [x1, 66], [x0, 66]] }))]);
    }
    { const w = y => 7 + 5 * (0.5 + 0.5 * tri(y / 66 * 3));
      add('column', 'Column · Brâncuși', 'voice', 'In the voice of Brâncuși: one shape, repeated upward with no top and no bottom, so it could go on forever.',
        cols([col(y => 50 - w(y)), col(y => 50 + w(y))], [0.9, 0.05, 0.8], [0.6, 1.9, 0.6])); }
    const t = SUBJECTS.test; delete SUBJECTS.test; SUBJECTS.test = t;
  })();

  SUBJECTS.composed = { name: 'Composed', series: 'composed', box: [100, 66], keepTone: true, note: '', native: true, regions: (b, o, sh) => FL.compose(o.dials, o.seed, { colors: o.colors, trad: o.trad, ...(sh ? { w: sh.box[0], h: sh.box[1], shape: sh.pts } : {}) }) };
  // How the pieces themselves are cut when the sliders are in charge.
  function feelStyle(dials) {
    const d = FL.clean(dials), c = d.curve, soft = c > 0.45;
    return { name: 'Your sliders', seeds: d.focus > 0.7 && d.scale > 0.6 ? 'focal' : 'relax', relax: Math.round(1 + 4 * (1 - d.scale)), stretch: 1 + 2.3 * d.agree * d.agree, angle: -d.angle * Math.PI / 180,
      bow: c < 0.3 ? 'none' : c < 0.7 ? 's' : 'arc', amt: 0.015 + 0.05 * c, key: soft ? 'round' : c > 0.25 ? 'tee' : 'dove', scale: soft ? 0.85 + 0.35 * c : 1, pos: 'golden', smooth: soft, contrast: d.contrast > 0.5,
      rule: STYLES.feel.rule, why: FL.describe(d) };
  }
  // A style is how the pieces are placed (seeds), how the cuts bend (bow) and what the keys look like (key).
  const STYLES = {
    feel: { name: 'Your sliders', seeds: 'relax', bow: 'none', key: 'round', rule: 'The feeling sets the cuts.', why: [] },
    picasso: { name: 'Picasso', seeds: 'focal', bow: 'none', key: 'dove', pos: 'off', contrast: true,
      rule: 'Break the subject into hard planes that crowd toward one focal point.',
      why: ['Small planes pack around the focal point and open up toward the edges, so your eye lands there first.', 'Every cut is straight. Light wood sits against dark wherever it can.', 'Keys are angled dovetails, set off-centre so no edge looks machine-made.'] },
    gaudi: { name: 'Gaudí', seeds: 'relax', relax: 4, bow: 's', amt: 0.035, key: 'round', pos: 'mid', smooth: true,
      rule: 'No straight lines. Pack the pieces evenly, like bone or honeycomb.',
      why: ['The pieces are nudged until each has the same breathing room. The circles show that even packing.', 'Every cut is a gentle S-curve, so one piece flows into the next.', 'Keys are round and soft, sized to the edge they sit on.'] },
    golden: { name: 'Golden', seeds: 'phyllo', bow: 'none', key: 'round', pos: 'golden',
      rule: 'Turn 137.5° between pieces, the way a sunflower sets its seeds.',
      why: ['Each piece centre is turned by the golden angle from the last. No two pieces repeat, but all feel related.', 'The spiral arms you see come in Fibonacci counts (8 one way, 13 the other).', 'Every key sits at the golden cut of its edge: 38% from one end, 62% from the other.'] },
    arp: { name: 'Arp', seeds: 'relax', relax: 6, bow: 'arc', amt: 0.07, key: 'round', scale: 1.25, pos: 'mid', smooth: true,
      rule: 'Soft, swollen shapes, as if they grew instead of being cut.',
      why: ['Every cut is one full belly of a curve, so each piece is either pushing out or giving way.', 'Keys are big and round, like buds.', 'Even packing keeps it calm: nothing crowds, nothing is left over.'] },
    matisse: { name: 'Matisse', seeds: 'relax', relax: 2, bow: 'wave', amt: 0.05, key: 'round', scale: 0.85, pos: 'off', smooth: true,
      rule: 'Cut it like paper with scissors: quick, wavy, leaf-like edges.',
      why: ['Each cut waves three times, like the edge of a leaf or seaweed.', 'The waves are a little uneven, so the hand shows.', 'Small round keys stay out of the way of the wavy line.'] },
    noguchi: { name: 'Noguchi', seeds: 'relax', relax: 1, bow: 'none', key: 'tee', pos: 'mid',
      rule: 'Slabs that slot together. The joint is shown, not hidden.',
      why: ['Cuts are straight and plain so the joint does the talking.', 'Keys are square T-shapes, like a slab slotted through a slab.', 'Pieces stay chunky: nothing thin or fussy.'] },
    mondrian: { name: 'Mondrian', seeds: 'grid', bow: 'none', key: 'tee', pos: 'golden',
      rule: 'Only verticals and horizontals. Balance without symmetry.',
      why: ['Piece centres sit on a loose grid, so the cuts run up-down and across.', 'Small shifts off the grid keep it from looking like graph paper.', 'Square keys sit at the golden cut of each edge.'] },
    afklint: { name: 'af Klint', seeds: 'rings', bow: 'arc', amt: 0.03, key: 'round', pos: 'golden', smooth: true,
      rule: 'Everything turns around one centre, in rings.',
      why: ['Piece centres sit on rings around a point at the golden cut of the shape.', 'Each ring holds more pieces than the one inside it, like growth rings.', 'Cuts bow gently, so the rings feel like they are turning.'] },
    flow: { name: 'Flow', seeds: 'relax', relax: 3, stretch: 3, angle: 'any', bow: 's', amt: 0.04, key: 'round', pos: 'mid', smooth: true,
      rule: 'Long pieces that all lean the same way, like current or wind.',
      why: ['Every piece is stretched about three times longer than it is wide.', 'They all point one way. Shuffle to turn the current.', 'S-curve cuts make neighbours slide past each other.'] },
    strata: { name: 'Strata', seeds: 'relax', relax: 2, stretch: 3.5, angle: 0, bow: 'none', key: 'dove', pos: 'off',
      rule: 'Long flat layers, like rock or stacked boards.',
      why: ['Pieces are long and level, laid like courses of stone.', 'Straight cuts and dovetail keys: it reads as built, not grown.', 'Good for long scraps, since most pieces fit a narrow strip.'] },
    brancusi: { name: 'Brâncuși', seeds: 'relax', relax: 5, stretch: 2.6, angle: Math.PI / 2, bow: 'arc', amt: 0.05, key: 'round', scale: 0.8, pos: 'mid', smooth: true,
      rule: 'Tall, slender, polished forms. Take away until only the lift is left.',
      why: ['Pieces stand upright, taller than they are wide.', 'One smooth arc per cut, nothing extra.', 'Small keys, centred, so the line stays clean.'] }
  };

  // ---------- geometry helpers ----------
  function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  function area(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; }
  function centroid(p) {
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; const f = p[i][0] * q[1] - q[0] * p[i][1]; a += f; cx += (p[i][0] + q[0]) * f; cy += (p[i][1] + q[1]) * f; }
    if (Math.abs(a) < 1e-9) return p[0].slice();
    return [cx / (3 * a), cy / (3 * a)];
  }
  function bbox(p) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of p) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; }
  function pip(pt, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function catmull(pts, per) {
    const out = [], n = pts.length;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      for (let s = 0; s < per; s++) {
        const t = s / per, t2 = t * t, t3 = t2 * t;
        out.push([0, 1].map(k => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
      }
    }
    return out;
  }
  function outline(key, W) {
    const s = SUBJECTS[key] || SUBJECTS.tree;
    const pts = s.smooth ? catmull(s.pts, 9) : s.pts.map(p => p.slice());
    const b = bbox(pts), k = W / b.w;
    return pts.map(([x, y]) => [(x - b.x) * k, (y - b.y) * k]);
  }

  function leaves(A, B, poly) { for (let q = 1; q < 16; q++) if (!pip([A[0] + (B[0] - A[0]) * q / 16, A[1] + (B[1] - A[1]) * q / 16], poly)) return true; return false; }

  // ---------- outline shapes. All convex but the leaf, so the composer can fill them edge to edge. ----------
  const ring = (n, fn, a0, a1) => Array.from({ length: n }, (_, i) => fn(a0 + (a1 - a0) * i / n));
  const SHAPES = {
    rect: { name: 'Rectangle', box: [100, 66], pts: null },
    circle: { name: 'Circle', box: [86, 86], pts: ring(120, a => [43 + 43 * Math.cos(a), 43 + 43 * Math.sin(a)], 0, 2 * Math.PI) },
    square: { name: 'Square', box: [78, 78], pts: [[0, 0], [78, 0], [78, 78], [0, 78]] },
    tall: { name: 'Tall', box: [62, 100], pts: [[0, 0], [62, 0], [62, 100], [0, 100]] },
    oval: { name: 'Oval', box: [108, 72], pts: ring(120, a => [54 + 54 * Math.cos(a), 36 + 36 * Math.sin(a)], 0, 2 * Math.PI) },
    arch: { name: 'Arch', box: [66, 100], pts: [...ring(60, a => [33 + 33 * Math.cos(a), 33 + 33 * Math.sin(a)], Math.PI, 2 * Math.PI), [66, 33], [66, 100], [0, 100]] },
    hex: { name: 'Hexagon', box: [92, 79.67], pts: ring(6, a => [46 + 46 * Math.cos(a), 39.84 + 46 * Math.sin(a)], 0, 2 * Math.PI) },
    moon: { name: 'Half moon', box: [116, 58], pts: ring(81, a => [58 + 58 * Math.cos(a), 58 + 58 * Math.sin(a)], Math.PI, Math.PI * (2 + 1 / 80)) },
    pebble: { name: 'Pebble', box: [104, 75], pts: null },
    leaf: { name: 'Aspen leaf', box: [100, 100], pts: null, clip: true },
    photo: { name: 'Match the photo', box: [100, 66], pts: [[0, 0], [100, 0], [100, 66], [0, 66]] } // proportions set by the page, see setAspect
  };
  { // pebble: a smooth lopsided stone; leaf: the aspen outline with a short stem
    const p = ring(120, a => [Math.cos(a) * (1 + 0.1 * Math.sin(a)) + 0.12 * Math.sin(a), Math.sin(a) * (1 - 0.13 * Math.cos(a))], 0, 2 * Math.PI), b = bbox(p); SHAPES.pebble.pts = p.map(([x, y]) => [(x - b.x) / b.w * 104, (y - b.y) / b.h * 75]);
    const l = catmull([[47,3],[53,3],[56,13],[72,17],[88,32],[94,52],[86,72],[70,86],[57,94],[50,99],[43,94],[30,86],[14,72],[6,52],[12,32],[28,17],[44,13]], 6), c = bbox(l); SHAPES.leaf.box = [92, 92 * c.h / c.w]; SHAPES.leaf.pts = l.map(([x, y]) => [(x - c.x) / c.w * 92, (y - c.y) / c.w * 92]);
  }

  // Any outline can be stretched to any proportion. null puts it back.
  const ORIG = {}; function stretch(key, ar) { const s = SHAPES[key]; if (!s || key === 'photo' || key === 'rect') return; const o = ORIG[key] || (ORIG[key] = { box: s.box, pts: s.pts }); if (!ar) { s.box = o.box; s.pts = o.pts; return; } const A = o.box[0] * o.box[1], w = Math.sqrt(A * ar), h = w / ar, kx = w / o.box[0], ky = h / o.box[1]; s.box = [w, h]; s.pts = o.pts && o.pts.map(p => [p[0] * kx, p[1] * ky]); }
  function setAspect(ar) { const a = Math.min(4, Math.max(0.25, +ar || 1.5)), w = Math.sqrt(6600 * a), h = w / a; SHAPES.photo.box = [w, h]; SHAPES.photo.pts = [[0, 0], [w, 0], [w, h], [0, h]]; }

  function segDist(p, a, b) { const x = b[0] - a[0], y = b[1] - a[1], L2 = x * x + y * y, t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / L2)) : 0; return Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * y); }
  function segNear(p, ring) { let d = 1e9; for (let i = 0; i < ring.length; i++) d = Math.min(d, segDist(p, ring[i], ring[(i + 1) % ring.length])); return d; }

  // ---------- cutting regions with other outlines ----------
  const perim = p => p.reduce((s, q, i) => s + dist(q, p[(i + 1) % p.length]), 0);
  const open = r => { const o = r.slice(0, -1).map(p => [p[0], p[1]]); return o.filter((p, i) => dist(p, o[(i + 1) % o.length]) > 1e-7); };
  // Clipper output -> plain rings. A ring with a hole is halved through the hole so every region stays simple.
  function rings(mp, depth) {
    const out = [];
    for (const poly of mp) {
      if (poly.length === 1 || (depth || 0) > 5) { out.push(open(poly[0])); continue; }
      const h = centroid(open(poly[1])), B = 1e4;
      for (const half of [[[h[0] - B, -B], [h[0], -B], [h[0], B], [h[0] - B, B]], [[h[0], -B], [h[0] + B, -B], [h[0] + B, B], [h[0], B]]]) out.push(...rings(PC.intersection([poly], [half]), (depth || 0) + 1));
    }
    return out.filter(r => r.length > 2 && Math.abs(area(r)) > 0.02);
  }
  // Slivers join the neighbour they share the most edge with.
  function tidy(regs) {
    const crumb = p => { const a = Math.abs(area(p)); return a < 26 || 4 * a / perim(p) < 3.4; };
    let list = regs.slice();
    for (let guard = 0; guard < 60; guard++) {
      const i = list.map((r, k) => [Math.abs(area(r.pts)), k]).filter(([, k]) => crumb(list[k].pts) && !list[k].stuck).sort((a, b) => a[0] - b[0])[0]; if (!i) break;
      const c = list[i[1]], bb = bbox(c.pts); let best = null;
      list.forEach((r, k) => {
        if (k === i[1]) return; const b = bbox(r.pts); if (b.x > bb.x + bb.w + 0.01 || bb.x > b.x + b.w + 0.01 || b.y > bb.y + bb.h + 0.01 || bb.y > b.y + b.h + 0.01) return;
        let u; try { u = PC.union([r.pts], [c.pts]); } catch (e) { return; }
        if (u.length !== 1 || u[0].length !== 1) return; const pts = open(u[0][0]), gain = perim(r.pts) + perim(c.pts) - perim(pts);
        if (gain > 1 && (!best || gain > best.gain)) best = { gain, k, pts };
      });
      if (!best) { c.stuck = true; continue; }
      list[best.k] = { ...list[best.k], pts: best.pts }; list.splice(i[1], 1);
    }
    return list;
  }
  // Cells that share a group name become one shape, such as the middle of a sunburst.
  function join(regs) {
    const out = [], by = new Map(); for (const r of regs) { if (!r.g) out.push(r); else (by.get(r.g) || by.set(r.g, []).get(r.g)).push(r); }
    for (const l of by.values()) { let u = null; if (l.length > 1) try { u = PC.union(...l.map(r => [r.pts])); } catch (e) {} if (u && u.length === 1 && u[0].length === 1) { const big = l.slice().sort((a, b) => Math.abs(area(b.pts)) - Math.abs(area(a.pts)))[0]; out.push({ ...big, pts: open(u[0][0]) }); } else out.push(...l); }
    return out;
  }
  const clipTo = (regs, pts) => tidy(regs.flatMap(r => rings(PC.intersection([r.pts], [pts])).map(p => ({ ...r, pts: p }))));
  // Hide a figure: every shape it crosses is cut along its outline and changes tone inside it. `show` runs from a whisper (0) to a full swap (1).
  const HIDDEN = { bird: 'Bird', fish: 'Fish', aspen: 'Aspen leaf', lizard: 'Lizard Head', circle: 'Moon', tree: 'Tree' };
  function hide(regs, key, show, box, dials, colors) {
    const o = outline(key, 1), b = bbox(o), k = Math.min(box[0] * 0.62 / b.w, box[1] * 0.68 / b.h), land = key === 'lizard';
    const cx = land ? box[0] / 2 : Math.min(box[0] * 0.62, Math.max(box[0] * 0.38, (dials ? dials.x : 0.5) * box[0])), cy = land ? box[1] - b.h * k / 2 : box[1] * 0.5;
    const fig = o.map(([x, y]) => [(x - b.w / 2) * k + cx, (y - b.h / 2) * k + cy]);
    const inn = t => colors === 2 ? 1 - Math.round(t) : show > 0.66 ? (t >= 0.5 ? t - 0.5 : t + 0.5) : t >= 0.5 ? t - 0.25 : t + 0.25;
    return tidy(regs.flatMap(r => [...rings(PC.intersection([r.pts], [fig])).map(p => ({ ...r, pts: p, tone: inn(r.tone), fig: true })), ...rings(PC.difference([r.pts], [fig])).map(p => ({ ...r, pts: p }))]));
  }

  function regionsOf(key, W, bal, prof, o) {
    const s = SUBJECTS[key] || SUBJECTS.tree;
    if (s.regions) {
      const sh = o && o.shape !== 'rect' && PC ? SHAPES[o.shape] : null, fill = sh && s.native && !sh.clip;
      let box = s.box, list = typeof s.regions === 'function' ? s.regions(bal, o, fill ? sh : sh && s.native ? { box: sh.box, pts: [[0, 0], [sh.box[0], 0], sh.box, [0, sh.box[1]]] } : null) : s.regions, line = null;
      if (!s.native && PC && (key === 'ripples' || key === 'whirl')) { const full = [[0, 0], [box[0], 0], box, [0, box[1]]]; list = list.flatMap(r => rings(PC.intersection([r.pts], [full])).map(p => ({ ...r, pts: p }))); }
      if (sh) {
        if (s.native) { box = sh.box; line = sh.pts; if (sh.clip) list = clipTo(list, line); }
        else { const q = Math.min(s.box[0] / sh.box[0], s.box[1] / sh.box[1]), dx = (s.box[0] - sh.box[0] * q) / 2, dy = (s.box[1] - sh.box[1] * q) / 2; line = sh.pts.map(([x, y]) => [x * q, y * q]); list = clipTo(list.map(r => ({ ...r, pts: r.pts.map(([x, y]) => [x - dx, y - dy]) })), line); box = [sh.box[0] * q, sh.box[1] * q]; }
      }
      if (s.native && o.trad && PC) list = tidy(join(list));
      if (o && HIDDEN[o.hidden] && PC && s.keepTone) list = hide(list, o.hidden, o.show == null ? 0.5 : o.show, box, o.dials, o.colors);
      const k = W / box[0];
      return { poly: (line || [[0, 0], [box[0], 0], box, [0, box[1]]]).map(([x, y]) => [x * k, y * k]), regions: list.map(r => ({ tone: r.tone, dens: prof ? Math.pow(r.dens || 1, 1.7) : r.dens || 1, poly: r.pts.map(([x, y]) => [x * k, y * k]) })) };
    }
    const poly = outline(key, W); return { poly, regions: [{ tone: null, poly }] };
  }

  // ---------- planes: each seed owns the part of the outline nearest to it ----------
  // Every edge remembers which neighbour it borders (-1 = the outside edge).
  function cellsFor(poly, seeds) {
    return seeds.map((si, i) => {
      let v = poly.map(p => p.slice()), t = poly.map(() => -1);
      for (let j = 0; j < seeds.length && v.length; j++) {
        if (j === i) continue;
        const sj = seeds[j], mx = (si[0] + sj[0]) / 2, my = (si[1] + sj[1]) / 2, nx = sj[0] - si[0], ny = sj[1] - si[1];
        const side = p => (p[0] - mx) * nx + (p[1] - my) * ny;
        const nv = [], nt = [];
        for (let k = 0; k < v.length; k++) {
          const A = v[k], B = v[(k + 1) % v.length], da = side(A), db = side(B);
          const cut = () => { const f = da / (da - db); return [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f]; };
          if (da <= 0) { nv.push(A); nt.push(t[k]); if (db > 0) { nv.push(cut()); nt.push(j); } }
          else if (db <= 0) { nv.push(cut()); nt.push(t[k]); }
        }
        v = nv; t = nt;
      }
      const cv = [], ct = [];
      for (let k = 0; k < v.length; k++) if (dist(v[k], v[(k + 1) % v.length]) > 1e-6) { cv.push(v[k]); ct.push(t[k]); }
      // An outline with a waist (a fish's tail, a tree's trunk) can leave a plane in two parts joined
      // by a hairline that runs outside the outline. Keep the part that holds the seed.
      let cell = { v: cv, t: ct };
      const extra = [];
      for (let guard = 0; guard < 6; guard++) {
        const n = cell.v.length, br = [];
        for (let k = 0; k < n; k++) if (cell.t[k] >= 0) { const A = cell.v[k], B = cell.v[(k + 1) % n]; if (dist(A, B) > 0.02 && leaves(A, B, poly)) br.push(k); }
        if (br.length < 2) break;
        const k1 = br[0], k2 = br[1], take = (from, to) => { const v = [], t = []; for (let k = from; ; k = (k + 1) % n) { v.push(cell.v[k]); t.push(cell.t[k]); if (k === to) break; } return { v, t }; };
        const a = take((k1 + 1) % n, k2), b = take((k2 + 1) % n, k1);
        const keepA = a.v.length >= 3 && (pip(si, a.v) || b.v.length < 3);
        cell = keepA ? a : b; extra.push(keepA ? b : a);
      }
      cell.extra = extra;
      return cell;
    });
  }

  function makeSeeds(poly, N, st, rand) {
    const b = bbox(poly), A = Math.abs(area(poly)), minD = 0.5 * Math.sqrt(A / N), big = Math.max(b.w, b.h);
    const c = centroid(poly);
    let focal = [b.x + b.w * 0.618, b.y + b.h * 0.382];
    if (!pip(focal, poly)) focal = pip(c, poly) ? c : poly[0];
    if (st.seeds === 'phyllo') {
      const R = Math.max(...poly.map(p => dist(p, c))), turn = rand() * 2 * Math.PI;
      let best = [];
      for (let M = N; M < N * 14; M++) {
        const s = [];
        for (let k = 0; k < M; k++) { const r = R * Math.sqrt((k + 0.5) / M), th = k * GA + turn; const p = [c[0] + r * Math.cos(th), c[1] + r * Math.sin(th)]; if (pip(p, poly)) s.push({ p, k }); }
        best = s; if (s.length >= N) break;
      }
      if (best.length) return { seeds: best, focal: c };
    }
    if (st.seeds === 'grid' || st.seeds === 'rings') {
      let best = [];
      for (let shrink = 1; shrink > 0.45; shrink *= 0.93) {
        const d = Math.sqrt(A / N) * shrink, s = [], jx = rand(), jy = rand();
        if (st.seeds === 'grid') {
          for (let y = b.y + d * (0.2 + 0.6 * jy); y < b.y + b.h; y += d) for (let x = b.x + d * (0.2 + 0.6 * jx); x < b.x + b.w; x += d) {
            const p = [x + (rand() - 0.5) * d * 0.16, y + (rand() - 0.5) * d * 0.16]; if (pip(p, poly)) s.push({ p, k: s.length });
          }
        } else {
          if (pip(focal, poly)) s.push({ p: focal.slice(), k: 0 });
          for (let i = 1; i * d < big * 1.5; i++) { const n = Math.max(3, Math.round(2 * Math.PI * i)), t0 = rand() * 6.28; for (let q = 0; q < n; q++) { const th = t0 + q / n * 2 * Math.PI, p = [focal[0] + i * d * Math.cos(th), focal[1] + i * d * Math.sin(th)]; if (pip(p, poly)) s.push({ p, k: s.length }); } }
        }
        if (s.length > best.length) best = s;
        if (s.length >= N) break;
      }
      if (best.length) return { seeds: best, focal };
    }
    const out = [], crowd = st.seeds === 'focal';
    for (let tries = 0; tries < 6000 && out.length < N; tries++) {
      let p;
      if (crowd && rand() < 0.55) {
        const r = big * 0.24 * Math.sqrt(-2 * Math.log(1 - rand() * 0.999)), th = rand() * 2 * Math.PI;
        p = [focal[0] + r * Math.cos(th), focal[1] + r * Math.sin(th)];
      } else p = [b.x + rand() * b.w, b.y + rand() * b.h];
      if (!pip(p, poly)) continue;
      const need = crowd ? minD * (0.5 + 1.1 * dist(p, focal) / big) : minD * 0.8;
      if (out.every(s => dist(s.p, p) >= need)) out.push({ p, k: out.length });
    }
    if (!out.length) out.push({ p: pip(c, poly) ? c : focal, k: 0 });
    for (let it = 0; it < (st.relax || 0); it++) {
      const cells = cellsFor(poly, out.map(s => s.p));
      cells.forEach((cl, i) => { if (cl.v.length >= 3) { const g = centroid(cl.v); if (pip(g, poly)) out[i].p = g; } });
    }
    return { seeds: out, focal };
  }

  // ---------- lockups: one shared curve per edge, used by both neighbours ----------
  function chaikin(pts) {
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  function lockEdge(A, B, st, rand, okPoint) {
    const L = dist(A, B), ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L, nx = -uy, ny = ux;
    const at = (x, y) => [A[0] + ux * x + nx * y, A[1] + uy * x + ny * y];
    const bowAmt = st.bow !== 'none' ? (rand() < 0.5 ? -1 : 1) * (st.amt || 0.03) * L * (st.bow === 'wave' ? 0.7 + 0.6 * rand() : 1) : 0;
    const waves = st.bow === 's' ? 2 : st.bow === 'wave' ? 3 : 1;
    const bow = x => bowAmt * Math.sin(waves * Math.PI * x / L);
    let knob = null, locked = false;
    const first = rand() < 0.5 ? 1 : -1, k = st.scale || 1;
    const c = st.pos === 'golden' ? L * (rand() < 0.5 ? 0.382 : 0.618) : L * (0.5 + (rand() - 0.5) * (st.pos === 'off' ? 0.3 : 0.16));
    if (st.key === 'dove') {
      const w = Math.min(0.3, Math.max(0.17, L * 0.2)) * k, h = w * 0.8;
      if (L >= w * 4.2) for (const sg of [first, -first]) {
        if ([[c, 1.4 * h], [c - w, 1.2 * h], [c + w, 1.2 * h]].every(([x, y]) => okPoint(at(x, sg * y)))) {
          knob = { x0: c - w / 2, x1: c + w / 2, pts: [[c - w / 2, 0], [c - 0.9 * w, sg * h], [c + 0.9 * w, sg * h], [c + w / 2, 0]] }; break;
        }
      }
    } else if (st.key === 'tee') {
      const w = Math.min(0.24, Math.max(0.14, L * 0.16)) * k, h1 = 0.55 * w, h2 = 0.65 * w;
      if (L >= w * 5) for (const sg of [first, -first]) {
        if ([[c, 1.4 * (h1 + h2)], [c - 1.3 * w, h1 + h2], [c + 1.3 * w, h1 + h2]].every(([x, y]) => okPoint(at(x, sg * y)))) {
          knob = { x0: c - w / 2, x1: c + w / 2, pts: [[c - w / 2, 0], [c - w / 2, sg * h1], [c - w, sg * h1], [c - w, sg * (h1 + h2)], [c + w, sg * (h1 + h2)], [c + w, sg * h1], [c + w / 2, sg * h1], [c + w / 2, 0]] }; break;
        }
      }
    } else if (st.key === 'round') {
      const r = Math.min(0.19, Math.max(0.11, L * 0.13)) * k, nw = 0.55 * r, ths = Math.asin(0.55), cy = 0.2 * r + 0.835 * r;
      if (L >= r * 5.5) for (const sg of [first, -first]) {
        if ([[c, cy + 1.5 * r], [c - 1.4 * r, cy], [c + 1.4 * r, cy]].every(([x, y]) => okPoint(at(x, sg * y)))) {
          const pts = [[c - nw, 0]];
          for (let q = 0; q <= 16; q++) { const th = -ths - q / 16 * (2 * Math.PI - 2 * ths); pts.push([c + r * Math.sin(th), sg * (cy - r * Math.cos(th))]); }
          pts.push([c + nw, 0]);
          knob = { x0: c - nw, x1: c + nw, pts }; break;
        }
      }
    }
    const loc = [[0, 0]];
    const steps = bowAmt ? 14 : 0;
    const run = (x0, x1) => { for (let q = 1; q <= steps; q++) { const x = L * q / (steps + 1); if (x > x0 + 0.02 && x < x1 - 0.02) loc.push([x, 0]); } };
    if (knob) { run(0, knob.x0); loc.push(...knob.pts); run(knob.x1, L); locked = true; } else run(0, L);
    loc.push([L, 0]);
    let pts = loc.map(([x, y]) => at(x, y + bow(x)));
    if (st.smooth) pts = chaikin(pts);
    return { pts, locked, neck: knob ? knob.x1 - knob.x0 : 0, mark: knob ? at((knob.x0 + knob.x1) / 2, 0) : null };
  }

  function lum(hex) { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; }

  function minStrip(pts) {
    let best = { h: 1e9, ang: 0 };
    for (let d = 0; d < 180; d += 5) {
      const a = d * Math.PI / 180, s = Math.sin(a), c = Math.cos(a); let y0 = 1e9, y1 = -1e9;
      for (const [x, y] of pts) { const yy = x * s + y * c; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
      if (y1 - y0 < best.h) best = { h: y1 - y0, ang: a };
    }
    return best;
  }

  // ---------- the whole build ----------
  const BASE = 9; // inches, longest side, where key sizes were tuned
  function scaleRes(r, q) {
    const m = p => [p[0] * q, p[1] * q], ms = a => a.map(m);
    return { ...r, lines: r.lines && r.lines.map(ms), W: r.W * q, H: r.H * q, poly: ms(r.poly), marks: ms(r.marks), focals: ms(r.focals), seeds: r.seeds.map(s => ({ ...s, p: m(s.p), f: m(s.f) })), pieces: r.pieces.map(p => ({ ...p, pts: ms(p.pts), c: m(p.c), strip: p.strip * q, holes: p.holes ? p.holes.map(ms) : undefined })), stats: { ...r.stats, maxStrip: r.stats.maxStrip * q, neck: r.stats.neck * q } };
  }
  // o.size is the longest side in inches. fit 'scale': the same puzzle, bigger or smaller, keys and all. fit 'more': piece size stays put and the count grows.
  // Just the big shapes of a design, before they become pieces: { poly, regions: [{ tone, poly }] }, W inches wide.
  const plan = (o, W) => regionsOf(o.subject, W, o.balance, false, o);
  function generate(o) {
    if (!o.size) return generateAt(o);
    const s = SUBJECTS[o.subject] || SUBJECTS.tree, sh = s.regions && PC && SHAPES[o.shape] ? SHAPES[o.shape].box : null, b = sh || s.box || (() => { const q = bbox(outline(o.subject, 1)); return [q.w, q.h]; })(), wide = b[0] / Math.max(b[0], b[1]);
    // Lay it out at a size where each piece has room for a normal key, then scale the whole thing to the size asked for.
    const N = o.fit === 'more' && o.size > BASE ? Math.max(5, Math.min(300, Math.round(o.N * Math.pow(o.size / BASE, 2)))) : o.N, base = BASE * Math.max(1, Math.sqrt(N / 30)), q = o.size / base;
    return scaleRes(generateAt({ ...o, N, W: base * wide, scrapW: o.scrapW / q }), q);
  }
  function generateAt(o) {
    const style = STYLES[o.style] ? o.style : 'picasso', st = style === 'feel' ? feelStyle(o.dials) : STYLES[style];
    // Stretched styles: squash the region, lay the pieces out, then un-squash, so every piece comes out long.
    const ang = st.stretch ? (st.angle === 'any' ? rng((o.seed | 0) * 53 + 5)() * Math.PI : st.angle) : 0, ca = Math.cos(ang), sa = Math.sin(ang), kk = st.stretch || 1;
    const fwd = p => [p[0] * ca + p[1] * sa, (-p[0] * sa + p[1] * ca) * kk], back = p => { const y = p[1] / kk; return [p[0] * ca - y * sa, p[0] * sa + y * ca]; };
    const { poly, regions } = regionsOf(o.subject, o.W, o.balance, o.prof, o);
    const bb = bbox(poly), total = regions.reduce((t, r) => t + Math.abs(area(r.poly)) * (r.dens || 1), 0);
    const parts = [], live = [], seedsAll = [], focals = [];
    let off = 0;
    regions.forEach((rg, ri) => {
      let Nr = regions.length === 1 ? Math.max(2, o.N | 0) : Math.max(1, Math.round((o.N | 0) * Math.abs(area(rg.poly)) * (rg.dens || 1) / total));
      // Try a few layouts and keep the first where no plane is split or runs outside the outline.
      const work = st.stretch ? rg.poly.map(fwd) : rg.poly;
      let mk, cells, bestBad = 1e9, bestTry = 0;
      const build = a => {
        const r = rng((o.seed | 0) * 7919 + 13 + a * 101 + ri * 977);
        mk = makeSeeds(work, Nr, st, r);
        cells = cellsFor(work, mk.seeds.map(s => s.p));
        let bad = 0;
        for (const cl of cells) { bad += (cl.extra || []).length; for (let k = 0; k < cl.v.length; k++) if (cl.t[k] >= 0 && leaves(cl.v[k], cl.v[(k + 1) % cl.v.length], work)) bad++; }
        return bad;
      };
      const search = () => { bestBad = 1e9; for (let a = 0, m = Nr > 40 ? 8 : 24; a < m; a++) { const bad = build(a); if (bad < bestBad) { bestBad = bad; bestTry = a; } if (!bad) break; } };
      search(); for (let c = 0; bestBad && Nr > 1; c++) { Nr = c > 7 ? 1 : Nr - Math.max(1, Math.floor(Nr * 0.12)); search(); }
      if (bestBad) build(bestTry);
      if (st.stretch) { for (const cl of cells) { cl.v = cl.v.map(back); for (const x of cl.extra || []) x.v = x.v.map(back); } mk.seeds.forEach(sd => { sd.p = back(sd.p); }); mk.focal = back(mk.focal); }
      const conv = t => t.map(x => x < 0 ? -1 : x + off);
      cells.forEach((cl, i) => {
        const ok = cl.v.length >= 3 && Math.abs(area(cl.v)) > 1e-4; live[off + i] = ok; if (!ok) return;
        parts.push({ i: off + i, r: ri, tone: rg.tone, v: cl.v, t: conv(cl.t) });
        for (const x of cl.extra || []) if (x.v.length >= 3 && Math.abs(area(x.v)) > 0.1) parts.push({ i: off + i, r: ri, tone: rg.tone, v: x.v, t: conv(x.t) });
        seedsAll.push({ p: mk.seeds[i].p, k: mk.seeds[i].k + ri * 1000, f: mk.focal });
      });
      focals.push(mk.focal); off += cells.length;
    });
    const rand = rng((o.seed | 0) * 31 + 7);
    const inCell = (j, p) => parts.some(q => q.i === j && pip(p, q.v));
    let neck = 9; const cache = new Map(), marks = [], pieces = [], plain = { ...st, key: 'none' };
    const cross = (a, b, c, d) => { const o3 = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o3(a, b, c) * o3(a, b, d) < -1e-13 && o3(c, d, a) * o3(c, d, b) < -1e-13; };
    const tangled = q => { const n = q.length; for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) if (!(i === 0 && j === n - 1) && cross(q[i], q[(i + 1) % n], q[j], q[(j + 1) % n])) return true; return false; };
    // 1. Cut lines without keys. Where a curved cut would run into another cut, straighten it.
    const outlineParts = () => {
      pieces.length = 0; for (const l of cache.values()) for (const e of l) e.users = [];
      parts.forEach(cl => {
        const i = cl.i, pts = [], nb = new Set(), own = [];
        for (let k = 0; k < cl.v.length; k++) {
          const A = cl.v[k], B = cl.v[(k + 1) % cl.v.length], j = cl.t[k];
          if (j < 0 || !live[j]) { pts.push(A); continue; }
          nb.add(j);
          const key = Math.min(i, j) + '_' + Math.max(i, j), mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], list = cache.get(key) || []; cache.set(key, list);
          let e = list.find(x => dist(x.mid, mid) < 0.02);
          if (!e) { e = lockEdge(A, B, plain, rand, () => false); e.mid = mid; e.users = []; list.push(e); if (!e.pts.slice(1, -1).every(p => pip(p, cl.v) || inCell(j, p))) e.pts = [A, B]; }
          const mine = dist(e.pts[0], A) < dist(e.pts[0], B) ? e.pts : e.pts.slice().reverse();
          e.users.push(pieces.length); own.push(e);
          for (let q = 0; q < mine.length - 1; q++) pts.push(mine[q]);
        }
        pieces.push({ id: pieces.length + 1, cell: i, r: cl.r, tone: cl.tone, pts, c: centroid(cl.v), nb, own, locks: 0, strip: 0, ang: 0, tooWide: false, wood: 0 });
      });
    };
    outlineParts();
    for (let t = 0; t < 4; t++) { const bent = new Set(); for (const p of pieces) if (tangled(p.pts)) for (const e of p.own) if (e.pts.length > 2) bent.add(e); if (!bent.size) break; for (const e of bent) e.pts = [e.pts[0], e.pts[e.pts.length - 1]]; outlineParts(); }

    // 2. Keys. A key is only cut if all of it sits inside the piece it goes into, with solid wood between it and every other cut.
    const range = { dove: [0.2, 0.17, 0.3], tee: [0.16, 0.14, 0.24] }[st.key] || [0.143, 0.121, 0.21], ks = st.scale || 1;
    const ensure = (ring, P) => {
      for (let i = 0; i < ring.length; i++) if (dist(ring[i], P) < 1e-5) return i;
      let best = -1, bd = 0.006;
      for (let i = 0; i < ring.length; i++) { const d = segDist(P, ring[i], ring[(i + 1) % ring.length]); if (d < bd) { bd = d; best = i; } }
      if (best < 0) return -1; ring.splice(best + 1, 0, P); return best + 1;
    };
    // Replace the shorter way round from Pa to Pb with `inner` (which runs Pa -> Pb). Returns a new ring, or null.
    const spliced = (ring0, Pa, Pb, inner) => {
      const ring = ring0.slice(); if (ensure(ring, Pa) < 0 || ensure(ring, Pb) < 0) return null;
      const ia = ensure(ring, Pa), ib = ensure(ring, Pb), n = ring.length; if (ia === ib) return null;
      const way = (s, e) => { let L = 0, c = 0; for (let i = s; i !== e; i = (i + 1) % n) { L += dist(ring[i], ring[(i + 1) % n]); c++; } return [L, c]; };
      const [fl, fc] = way(ia, ib), [bl, bc] = way(ib, ia), fwd = fl <= bl; if (Math.min(fl, bl) > dist(Pa, Pb) * 1.6 + 0.01) return null;
      const from = fwd ? ia : ib, rot = ring.slice(from).concat(ring.slice(0, from)); rot.splice(1, (fwd ? fc : bc) - 1, ...(fwd ? inner : inner.slice().reverse())); return rot;
    };
    const keyOnChord = (Pa, Pb, sg) => {
      const w = dist(Pa, Pb), ux = (Pb[0] - Pa[0]) / w, uy = (Pb[1] - Pa[1]) / w; let loc;
      if (st.key === 'dove') { const h = 0.8 * w; loc = [[-0.4 * w, h], [1.4 * w, h]]; }
      else if (st.key === 'tee') { const h1 = 0.55 * w, h2 = 0.65 * w; loc = [[0, h1], [-0.5 * w, h1], [-0.5 * w, h1 + h2], [1.5 * w, h1 + h2], [1.5 * w, h1], [w, h1]]; }
      else { const r = w / 1.1, ths = Math.asin(0.55), cy = 1.035 * r; loc = []; for (let q = 0; q <= 16; q++) { const th = -ths - q / 16 * (2 * Math.PI - 2 * ths); loc.push([w / 2 + r * Math.sin(th), cy - r * Math.cos(th)]); } loc.shift(); loc.pop(); }
      return loc.map(([x, y]) => ({ p: [Pa[0] + ux * x - uy * sg * y, Pa[1] + uy * x + ux * sg * y], high: y > 0.5 * w }));
    };
    const place = (a, b, Pa, Pb, wall) => {
      const first = rand() < 0.5 ? 1 : -1;
      for (const sg of [first, -first]) {
        const k = keyOnChord(Pa, Pb, sg), top = k[Math.floor(k.length / 2)].p, host = pip(top, pieces[a].pts) ? a : pip(top, pieces[b].pts) ? b : -1; if (host < 0) continue;
        const H = pieces[host].pts, n = H.length;
        if (!k.every(q => pip(q.p, H) || (!q.high && segNear(q.p, H) < 0.01))) continue;
        if (!k.every((q, i) => { if (!q.high) return true; const m = k[i + 1] && k[i + 1].high ? [(q.p[0] + k[i + 1].p[0]) / 2, (q.p[1] + k[i + 1].p[1]) / 2] : null; return segNear(q.p, H) >= wall && (!m || segNear(m, H) >= wall); })) continue;
        const inner = k.map(q => q.p), ra = spliced(pieces[a].pts, Pa, Pb, inner), rb = ra && spliced(pieces[b].pts, Pa, Pb, inner); if (!rb) continue;
        const line = [Pa, ...inner, Pb], hit = ring => { for (let i = 0; i < line.length - 1; i++) for (let j = 0; j < ring.length; j++) if (cross(line[i], line[i + 1], ring[j], ring[(j + 1) % ring.length])) return true; return false; };
        if (hit(ra) || hit(rb)) continue;
        pieces[a].pts = ra; pieces[b].pts = rb; pieces[a].locks++; pieces[b].locks++; neck = Math.min(neck, dist(Pa, Pb)); marks.push([(Pa[0] + Pb[0]) / 2, (Pa[1] + Pb[1]) / 2]);
        return true;
      }
      return false;
    };
    // Try a key along a shared cut: the style's own spot and size first, then other spots, then smaller.
    const lockAlong = (a, b, line, small) => {
      const cum = [0]; for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + dist(line[i - 1], line[i])); const L = cum[cum.length - 1]; if (L < 0.17) return false;
      const at = s => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t]; };
      const w0 = Math.min(range[2], Math.max(range[1], L * range[0])) * ks, own = st.pos === 'golden' ? (rand() < 0.5 ? 0.382 : 0.618) : 0.5 + (rand() - 0.5) * (st.pos === 'off' ? 0.3 : 0.16);
      const sizes = small ? [0.11, 0.095, 0.085] : [w0, w0 * 0.8, Math.max(0.1, w0 * 0.62)], spots = small ? [0.5, 0.35, 0.65, 0.22, 0.78] : [own, 0.5, 1 - own, 0.3, 0.7];
      for (const w of sizes) for (const f of spots) { if (L < w * 1.9) break; const c = Math.min(L - 0.95 * w, Math.max(0.95 * w, L * f)), Pa = at(c - w / 2), Pb = at(c + w / 2); if (dist(Pa, Pb) < w * 0.85) continue; if (place(a, b, Pa, Pb, small ? 0.04 : Math.max(0.055, 0.25 * w))) return true; }
      return false;
    };
    const shared = []; for (const l of cache.values()) for (const e of l) if (e.users.length === 2) shared.push({ a: e.users[0], b: e.users[1], line: e.pts, L: dist(e.pts[0], e.pts[e.pts.length - 1]) });
    const adj = new Map();
    if (regions.length > 1) {
      const edges = [], grid = new Map();
      parts.forEach((cl, pi) => { for (let k = 0; k < cl.v.length; k++) if (cl.t[k] < 0) { const A = cl.v[k], B = cl.v[(k + 1) % cl.v.length], L = dist(A, B); if (L > 0.01) edges.push({ pi, A, B, L }); } });
      edges.forEach((e, ei) => { const n = Math.max(1, Math.ceil(e.L / 0.4)), seen = new Set(); for (let q = 0; q <= n; q++) { const key = Math.floor((e.A[0] + (e.B[0] - e.A[0]) * q / n) / 0.5) + ',' + Math.floor((e.A[1] + (e.B[1] - e.A[1]) * q / n) / 0.5); if (!seen.has(key)) { seen.add(key); (grid.get(key) || grid.set(key, []).get(key)).push(ei); } } });
      const pairs = new Map(), done = new Set();
      for (const list of grid.values()) for (const i of list) for (const j of list) {
        const e1 = edges[i], e2 = edges[j];
        if (e1.pi >= e2.pi || parts[e1.pi].r === parts[e2.pi].r || done.has(i + '_' + j)) continue;
        done.add(i + '_' + j);
        const ux = (e1.B[0] - e1.A[0]) / e1.L, uy = (e1.B[1] - e1.A[1]) / e1.L, off2 = P => Math.abs((P[0] - e1.A[0]) * uy - (P[1] - e1.A[1]) * ux), tt = P => (P[0] - e1.A[0]) * ux + (P[1] - e1.A[1]) * uy;
        if (off2(e2.A) > 0.004 || off2(e2.B) > 0.004) continue;
        const t0 = Math.max(0, Math.min(tt(e2.A), tt(e2.B))), t1 = Math.min(e1.L, Math.max(tt(e2.A), tt(e2.B))); if (t1 - t0 < 0.004) continue;
        const key = e1.pi + '_' + e2.pi, pt = t => [e1.A[0] + ux * t, e1.A[1] + uy * t], rk = Math.min(parts[e1.pi].r, parts[e2.pi].r) + '_' + Math.max(parts[e1.pi].r, parts[e2.pi].r); adj.set(rk, (adj.get(rk) || 0) + t1 - t0);
        (pairs.get(key) || pairs.set(key, []).get(key)).push([pt(t0), pt(t1)]);
      }
      // Join the short steps of a curved border back into whole lines.
      for (const [key, segs] of pairs) {
        const [a, b] = key.split('_').map(Number);
        while (segs.length) { const line = segs.pop().slice(); for (let grew = true; grew;) { grew = false; for (let i = 0; i < segs.length; i++) { const [p, q] = segs[i], h = line[0], t = line[line.length - 1]; if (dist(p, t) < 0.008) line.push(q); else if (dist(q, t) < 0.008) line.push(p); else if (dist(q, h) < 0.008) line.unshift(p); else if (dist(p, h) < 0.008) line.unshift(q); else continue; segs.splice(i, 1); grew = true; break; } }
          let L = 0; for (let i = 1; i < line.length; i++) L += dist(line[i - 1], line[i]); shared.push({ a, b, line, L, big: true }); }
      }
    }
    shared.sort((x, y) => y.L - x.L);
    for (const e of shared) e.ok = lockAlong(e.a, e.b, e.line, false);
    // Any piece still loose gets a small key wherever one fits.
    pieces.forEach((pc, pi) => { if (!pc.locks) for (const e of shared) if ((e.a === pi || e.b === pi) && lockAlong(e.a, e.b, e.line, true)) break; });
    // Professor mode: one signature shape, inlaid at three sizes (each 0.62 of the last). The biggest sits nearest the golden point.
    let whimsy = 0;
    if (o.prof) {
      const shapes = {
        leaf: Array.from({ length: 28 }, (_, i) => { const t = i / 28 * 2 * Math.PI; return [0.5 * Math.sin(t) * Math.pow(Math.sin(t / 2), 1.5), -0.5 * Math.cos(t)]; }),
        moon: [...Array.from({ length: 21 }, (_, i) => { const a = (50 + i * 13) * Math.PI / 180; return [0.5 * Math.cos(a), 0.5 * Math.sin(a)]; }), ...Array.from({ length: 15 }, (_, i) => { const a = (287.5 - (i + 1) * 13.4375) * Math.PI / 180; return [0.2 + 0.402 * Math.cos(a), 0.402 * Math.sin(a)]; })],
        bean: Array.from({ length: 28 }, (_, i) => { const t = i / 28 * 2 * Math.PI, c = Math.cos(t); return [0.5 * c, 0.3 * Math.sin(t) - 0.14 * c * c + 0.07]; }),
        kite: [[0, -0.5], [0.3, -0.1], [0, 0.5], [-0.3, -0.1]]
      };
      const wr = rng((o.seed | 0) * 97 + 3), names = Object.keys(shapes), shape = shapes[(SUBJECTS[o.subject] || {}).series === 'telluride' ? 'leaf' : names[Math.floor(wr() * names.length)]];
      const segD = (p, a, b) => { const L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / L2)) : 0; return Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[1] - a[1] - t * (b[1] - a[1])); };
      const clear = (p, ring) => { let d = 1e9; for (let i = 0; i < ring.length; i++) d = Math.min(d, segD(p, ring[i], ring[(i + 1) % ring.length])); return d; };
      const fit = (host, size) => {
        for (let t = 0; t < 12; t++) {
          const sz = size * Math.pow(0.9, Math.floor(t / 3)); if (sz < 0.3) return null;
          const a = wr() * 6.283, ca2 = Math.cos(a), sa2 = Math.sin(a), c = t % 3 === 0 ? host.c : [host.c[0] + (wr() - 0.5) * sz * 0.6, host.c[1] + (wr() - 0.5) * sz * 0.6];
          const ring = shape.map(([x, y]) => [c[0] + sz * (x * ca2 - y * sa2), c[1] + sz * (x * sa2 + y * ca2)]);
          if (ring.every(p => pip(p, host.pts) && clear(p, host.pts) >= 0.1)) return ring;
        }
        return null;
      };
      const focal = [bb.x + bb.w * 0.618, bb.y + bb.h * 0.382], placed = [], base = Math.min(1.1, Math.max(0.5, bb.w * 0.11)), hosts = pieces.slice();
      [1, 0.62, 0.38].forEach((f, n) => {
        const order = hosts.filter(h => !h.holes).sort((x, y) => n === 0 ? dist(x.c, focal) - dist(y.c, focal) : Math.min(...placed.map(q => dist(y.c, q))) - Math.min(...placed.map(q => dist(x.c, q))));
        for (const h of order.slice(0, 12)) {
          const ring = fit(h, base * f); if (!ring) continue;
          h.holes = [ring]; placed.push(centroid(ring));
          pieces.push({ id: pieces.length + 1, cell: -1, r: h.r, tone: null, pts: ring, c: centroid(ring), nb: new Set(), locks: 1, strip: 0, ang: 0, tooWide: false, wood: 0, whimsy: true, host: h, keystone: n === 0 });
          whimsy++; break;
        }
      });
    }
    for (const pc of pieces) { const ms = minStrip(pc.pts); pc.strip = ms.h; pc.ang = ms.ang; pc.tooWide = ms.h > o.scrapW + 1e-6; }
    // woods: neighbours never match; Picasso pushes for the strongest light/dark contrast
    const woods = o.woods && o.woods.length ? o.woods : [{ name: 'Wood', color: '#c9a66b' }];
    const byCell = new Map(pieces.slice().reverse().map(p => [p.cell, p]));
    const used = woods.map(() => 0), done = new Set();
    // Color count: use only that many woods, spread from lightest to darkest.
    const byLight = woods.map((_, i) => i).sort((a, b) => lum(woods[b].color) - lum(woods[a].color)), kc = o.colors | 0;
    const allowed = kc >= 1 && kc < woods.length ? Array.from({ length: kc }, (_, i) => byLight[Math.round(i * (woods.length - 1) / Math.max(1, kc - 1))]) : byLight;
    const rank = woods.map((w, wi) => allowed.indexOf(wi)), flat = allowed.length <= 3;
    // Two colors: start from light/dark by tone, then flip regions while that puts more light against dark along the big lines.
    let cls = null;
    if (allowed.length === 2 && regions.length > 1 && !(SUBJECTS[o.subject] || {}).keepTone) {
      cls = regions.map(r => r.tone >= 0.5 ? 1 : 0);
      const links = [...adj.entries()].map(([k, len]) => [...k.split('_').map(Number), len]);
      for (let pass = 0, moved = true; moved && pass < 20; pass++) {
        moved = false;
        for (let r = 0; r < regions.length; r++) { let gain = 0; for (const [a, b, len] of links) if (a === r || b === r) gain += cls[a] === cls[b] ? len : -len; if (gain > 1e-6) { cls[r] ^= 1; moved = true; } }
      }
    }
    const order = pieces.filter(p => !p.whimsy).sort((a, b) => b.nb.size - a.nb.size);
    for (const p of order) {
      const nbw = [...p.nb].map(j => byCell.get(j)).filter(q => q && done.has(q.id)).map(q => q.wood);
      let best = 0, bs = -1e9;
      woods.forEach((w, wi) => {
        let sc = -used[wi] * 0.06 * Math.min(1, 24 / pieces.length) + rand() * 0.02;
        if (rank[wi] < 0) sc -= 1e6;
        if (nbw.includes(wi)) sc -= p.tone != null ? (flat || (SUBJECTS[o.subject] || {}).keepTone ? 0 : 4) : 10;
        if (p.tone != null) sc -= Math.abs(rank[wi] - (cls ? cls[p.r] : p.tone) * (allowed.length - 1)) * 2.5;
        else if (st.contrast && nbw.length) sc += Math.min(...nbw.map(n => Math.abs(lum(woods[n].color) - lum(w.color))));
        if (sc > bs) { bs = sc; best = wi; }
      });
      p.wood = best; used[best]++; done.add(p.id);
    }
    for (const p of pieces) if (p.whimsy) { let best = allowed[0], bd = -1; for (const wi of allowed) { const d = Math.abs(lum(woods[wi].color) - lum(woods[p.host.wood].color)); if (d > bd) { bd = d; best = wi; } } p.wood = best; used[best]++; }
    return {
      style, kind: st.seeds, W: bb.w, H: bb.h, poly, pieces, woods, marks, focals, round: !!(o.shape && o.shape !== 'rect' && o.shape !== 'leaf' && SHAPES[o.shape] && (SUBJECTS[o.subject] || {}).regions),
      seeds: seedsAll,
      stats: { neck, whimsy, count: pieces.length, tooWide: pieces.filter(p => p.tooWide).length, loose: pieces.filter(p => p.locks === 0).length, maxStrip: Math.max(...pieces.map(p => p.strip)), used }
    };
  }

  // ---------- drawing ----------
  const f = n => (Math.round(n * 1000) / 1000).toString();
  const pathOf = pts => 'M' + pts.map(p => f(p[0]) + ' ' + f(p[1])).join('L') + 'Z';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeColor = c => /^#[0-9a-fA-F]{6}$/.test(c) ? c : '#c9a66b';

  function renderPreview(res, o) {
    o = o || {};
    const u = Math.max(res.W, res.H) / BASE, real = [res.W, res.H]; if (Math.abs(u - 1) > 0.01) res = scaleRes(res, 1 / u);
    const border = 0.75 / Math.max(0.6, Math.min(u, 1.5)), pad = o.frame ? border + 0.35 : 0.55, W = res.W, H = res.H, extra = o.why ? 0.75 : 0, g1 = 1 / u;
    const ox = o.apart ? 0.11 * W : 0, oy = o.apart ? 0.11 * H : 0, vx = -pad - ox, vy = -pad - oy, vw = W + 2 * (pad + ox), vh = H + 2 * (pad + oy) + extra;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(vx)} ${f(vy)} ${f(vw)} ${f(vh)}" role="img" aria-label="Puzzle preview on a one-inch grid">`;
    if (o.standalone) s += '<style>.mat{fill:#3b1d47}.grid{stroke:#fff;stroke-opacity:.16;stroke-width:.012}.frame{fill:#8a6a4a;stroke:#17130f;stroke-width:.022}.pc{stroke:#17130f;stroke-width:.022;stroke-linejoin:round}.pc.wide{stroke:#ff5a36;stroke-width:.05;stroke-dasharray:.12 .08}.ov{stroke:#ffd166;stroke-width:.02;fill:none;opacity:.9}.ov2{stroke:#fff;stroke-width:.014;fill:none;opacity:.55}.dot{fill:#ffd166}.num{font:700 .2px sans-serif;text-anchor:middle}.note{font-family:sans-serif;fill:#ffd166}</style>';
    s += `<rect class="mat" x="${f(vx)}" y="${f(vy)}" width="${f(vw)}" height="${f(vh)}" rx=".18"/>`;
    for (let x = Math.ceil(vx / g1) * g1; x < vx + vw; x += g1) s += `<line class="grid" x1="${f(x)}" y1="${f(vy)}" x2="${f(x)}" y2="${f(vy + vh)}"/>`;
    for (let y = Math.ceil(vy / g1) * g1; y < vy + vh; y += g1) s += `<line class="grid" x1="${f(vx)}" y1="${f(y)}" x2="${f(vx + vw)}" y2="${f(y)}"/>`;
    if (o.frame) s += `<path class="frame" fill-rule="evenodd" d="${res.round ? pathOf(grow(res.poly, border)) : `M${f(-border)} ${f(-border)}H${f(W + border)}V${f(H + border)}H${f(-border)}Z`}${pathOf(res.poly)}"/>`;
    const fine = Math.min(1, Math.sqrt(34 / Math.max(1, res.pieces.length))), ln = fine < 1 ? ` style="stroke-width:${f(Math.max(0.009, 0.022 * fine))}"` : '';
    const cx = W / 2, cy = H / 2, k = o.apart ? 0.22 : 0;
    const shift = p => [(p.c[0] - cx) * k, (p.c[1] - cy) * k], shapeOf = p => pathOf(p.pts) + (p.holes || []).map(pathOf).join('');
    if (o.image) {
      // A photo on the board. at = where the whole photo sits, as fractions of the puzzle's width and height. lines: bold, real (a true laser line) or off. wood: color showing through when there's no white ink.
      const at = o.at || [0, 0, 1, 1], blend = o.wood ? ' style="mix-blend-mode:multiply"' : '', under = o.wood ? safeColor(o.wood) : '#fff', real8 = f(0.008 / u), bold = Math.max(0.009, 0.022 * fine);
      const stroke = d => o.lines === 'off' ? '' : o.lines === 'real' ? `<path d="${d}" fill="none" stroke="#1d120b" stroke-width="${real8}" stroke-linejoin="round"/>` : `<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="${f(bold * 2.4)}" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#17130f" stroke-width="${f(bold)}" stroke-linejoin="round"/>`;
      const list = k ? res.pieces.map(p => [shapeOf(p), shift(p)]) : [[pathOf(res.poly), [0, 0]]];
      s += `<defs><image id="pzimg" data-w="${f(W)}" data-h="${f(H)}" href="${esc(o.image)}" x="${f(at[0] * W)}" y="${f(at[1] * H)}" width="${f(at[2] * W)}" height="${f(at[3] * H)}" preserveAspectRatio="none"/>${k && o.over ? `<g id="pzover">${o.over}</g>` : ''}${list.map((q, i) => `<clipPath id="pz${i}"><path clip-rule="evenodd" d="${q[0]}"/></clipPath>`).join('')}</defs><g style="isolation:isolate">`;
      list.forEach(([d, [tx, ty]], i) => { s += `<g transform="translate(${f(tx)} ${f(ty)})"><path d="${d}" fill="${under}" fill-rule="evenodd"/><g clip-path="url(#pz${i})"${blend}><use href="#pzimg"/>${k && o.over ? '<use href="#pzover"/>' : ''}</g>${k ? stroke(d) : ''}</g>`; });
      s += '</g>' + (k ? '' : (o.over || '') + stroke(res.pieces.map(shapeOf).join('')));
    } else for (const p of res.pieces) {
      const [tx, ty] = shift(p);
      s += `<path class="pc${p.tooWide ? ' wide' : ''}" fill-rule="evenodd" d="${shapeOf(p)}" fill="${o.board ? safeColor(o.board) : safeColor(res.woods[p.wood].color)}"${p.tooWide ? '' : ln} transform="translate(${f(tx)} ${f(ty)})"/>`;
    }
    if (o.why) {
      if (!o.apart && !o.image && res.style !== 'feel') {
        if (res.kind === 'phyllo') {
          const byK = new Map(res.seeds.map(sd => [sd.k, sd.p]));
          for (const sd of res.seeds) for (const [d, cls] of [[13, 'ov'], [8, 'ov2']]) { const q = byK.get(sd.k + d); if (q) s += `<line class="${cls}" x1="${f(sd.p[0])}" y1="${f(sd.p[1])}" x2="${f(q[0])}" y2="${f(q[1])}"/>`; }
          for (const m of res.marks) s += `<circle class="dot" cx="${f(m[0])}" cy="${f(m[1])}" r=".045"/>`;
        } else if (res.kind === 'focal' || res.kind === 'rings') {
          for (const sd of res.seeds) s += `<line class="ov2" x1="${f(sd.f[0])}" y1="${f(sd.f[1])}" x2="${f(sd.p[0])}" y2="${f(sd.p[1])}"/>`;
          for (const fc of res.focals) s += `<circle class="ov" cx="${f(fc[0])}" cy="${f(fc[1])}" r=".16"/><circle class="dot" cx="${f(fc[0])}" cy="${f(fc[1])}" r=".05"/>`;
        } else {
          for (const sd of res.seeds) {
            let d = 1e9; for (const q of res.seeds) if (q !== sd) d = Math.min(d, dist(q.p, sd.p));
            s += `<circle class="ov2" cx="${f(sd.p[0])}" cy="${f(sd.p[1])}" r="${f(d / 2)}"/>`;
          }
        }
      }
      for (const p of res.pieces) if (p.keystone) { const [tx, ty] = shift(p); s += `<path class="ov" d="${pathOf(p.pts)}" transform="translate(${f(tx)} ${f(ty)})"/>`; }
      if (!o.board && !o.image) for (const p of res.pieces) { const [tx, ty] = shift(p); s += `<text class="num"${fine < 1 ? ` style="font-size:${f(0.2 * fine)}px"` : ''} x="${f(p.c[0] + tx)}" y="${f(p.c[1] + ty + 0.07)}" fill="${lum(safeColor(res.woods[p.wood].color)) < 0.45 ? '#fff' : '#17130f'}">${p.id}</text>`; }
      const y = H + oy + (o.frame ? border + 0.3 : 0.4), a = W * 0.382, b = W * 0.618;
      s += `<path class="ov" d="M0 ${f(y)}H${f(W)}M0 ${f(y - 0.1)}V${f(y + 0.1)}M${f(W)} ${f(y - 0.1)}V${f(y + 0.1)}M${f(a)} ${f(y - 0.07)}V${f(y + 0.07)}M${f(b)} ${f(y - 0.07)}V${f(y + 0.07)}"/>`;
      s += `<text class="note" x="0" y="${f(y + 0.4)}" font-size="${f(Math.min(0.26, Math.max(0.2, W * 0.03)))}">${(real[0]).toFixed(1).replace('.0', '')} × ${(real[1]).toFixed(1).replace('.0', '')} in. One grid square is one inch.</text>`;
    }
    return s + '</svg>';
  }

  // ---------- cut file: pieces grouped by wood, turned to fit the narrowest strip, grown by half the kerf ----------
  function grow(pts, d) {
    const sgn = area(pts) > 0 ? 1 : -1, n = pts.length, out = [];
    for (let i = 0; i < n; i++) {
      const p = pts[(i - 1 + n) % n], c = pts[i], q = pts[(i + 1) % n];
      let ax = c[1] - p[1], ay = p[0] - c[0], bx = q[1] - c[1], by = c[0] - q[0];
      const la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1; ax /= la; ay /= la; bx /= lb; by /= lb;
      let mx = ax + bx, my = ay + by; const lm = Math.hypot(mx, my);
      if (lm < 1e-6) { mx = ax; my = ay; } else { mx /= lm; my /= lm; }
      const cos = Math.max(0.5, mx * ax + my * ay);
      out.push([c[0] + sgn * mx * d / cos, c[1] + sgn * my * d / cos]);
    }
    return out;
  }
  // Rows of pieces, one row per strip of wood, each piece turned to fit the narrowest strip.
  function layout(res, o) {
    const gap = 0.14, lens = (o && o.lens) || [], half = ((o && o.kerf) || 0) / 2, rows = [];
    res.woods.forEach((w, wi) => {
      let row = null;
      for (const p of res.pieces.filter(q => q.wood === wi).sort((x, y) => y.strip - x.strip)) {
        const s = Math.sin(p.ang), c = Math.cos(p.ang);
        const turn = ring => ring.map(([px, py]) => [px * c - py * s, px * s + py * c]);
        const pts = grow(turn(p.pts), half), b = bbox(pts);
        if (!row || row.w + b.w > (lens[wi] > 0 ? lens[wi] : 11.5)) { row = { wood: wi, w: 0, h: 0, items: [] }; rows.push(row); }
        const place = ring => ring.map(([x, y]) => [x - b.x + row.w, y - b.y]);
        row.items.push({ id: p.id, pts: place(pts), holes: (p.holes || []).map(h => place(grow(turn(h), -half))) });
        row.w += b.w + gap; row.h = Math.max(row.h, b.h);
      }
    });
    rows.forEach(r => { r.w -= gap; });
    return rows;
  }
  // Cut file: cut lines only. No text, no guides. One group per wood, top to bottom in wood order, so groups or single pieces can be dragged onto the stock.
  function cutSVG(res, o) {
    const m = 0.3, rows = layout(res, o).filter(r => o.only == null || r.wood === o.only), half = (o.kerf || 0) / 2;
    let y = m, maxW = 4, body = '', open = -1;
    for (const r of rows) {
      if (r.wood !== open) { if (open >= 0) { body += '</g>'; y += 0.5; } open = r.wood; body += `<g id="wood-${r.wood + 1}-${esc(res.woods[r.wood].name).replace(/[^A-Za-z0-9]+/g, '-')}">`; }
      for (const it of r.items) body += `<path id="piece-${it.id}" d="${[it.pts, ...it.holes].map(ring => pathOf(ring.map(([px, py]) => [px + m, py + y]))).join('')}" fill="none" stroke="#ff0000" stroke-width="0.004"/>`;
      y += r.h + 0.25; maxW = Math.max(maxW, r.w + 2 * m);
    }
    if (open >= 0) body += '</g>';
    return `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Every line is a cut. Sizes are real inches. Outlines are grown by half the kerf (${f(half * 25.4)} mm). Pieces are grouped by wood. -->\n<svg xmlns="http://www.w3.org/2000/svg" width="${f(maxW)}in" height="${f(y + m)}in" viewBox="0 0 ${f(maxW)} ${f(y + m)}">${body}</svg>`;
  }

  // One board: the whole puzzle cut in place, so every shared line is cut once. Inside lines come first and the outline last, so nothing shifts while it cuts.
  function boardLines(res) {
    if (res.lines) return res.lines; // photo cuts already hold each shared line once
    const tol = 0.004 * Math.max(1, res.stats.neck / 0.12 || 1), cell = 0.25, V = [], grid = new Map(), at = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell);
    const id = p => { const X = Math.floor(p[0] / cell), Y = Math.floor(p[1] / cell); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const v of grid.get((X + i) + ',' + (Y + j)) || []) if (dist(V[v], p) < tol) return v; V.push(p); const k = at(p[0], p[1]); (grid.get(k) || grid.set(k, []).get(k)).push(V.length - 1); return V.length - 1; };
    const ringsOf = res.pieces.filter(p => !p.whimsy).flatMap(p => [p.pts, ...(p.holes || [])]), idx = ringsOf.map(r => r.map(id)), line = res.poly.map(id), E = new Map();
    const each = (a, b, fn) => { const A = V[a], B = V[b], L = dist(A, B), n = Math.ceil(L / cell) + 1, seen = new Set(), on = []; for (let q = 0; q <= n; q++) { const X = Math.floor((A[0] + (B[0] - A[0]) * q / n) / cell), Y = Math.floor((A[1] + (B[1] - A[1]) * q / n) / cell); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const v of grid.get((X + i) + ',' + (Y + j)) || []) if (v !== a && v !== b && !seen.has(v)) { seen.add(v); const t = ((V[v][0] - A[0]) * (B[0] - A[0]) + (V[v][1] - A[1]) * (B[1] - A[1])) / (L * L); if (t > 0 && t < 1 && segDist(V[v], A, B) < tol * 1.6) on.push([t, v]); } } on.sort((p, q) => p[0] - q[0]); const c = [a, ...on.map(o => o[1]), b]; for (let i = 0; i < c.length - 1; i++) if (c[i] !== c[i + 1]) fn(c[i], c[i + 1]); };
    const key = (a, b) => a < b ? a + '_' + b : b + '_' + a, rim = new Set(); line.forEach((a, i) => { const b = line[(i + 1) % line.length]; if (a !== b) each(a, b, (x, y) => rim.add(key(x, y))); });
    idx.forEach(r => r.forEach((a, i) => { const b = r[(i + 1) % r.length]; if (a !== b) each(a, b, (x, y) => { const k = key(x, y); if (!rim.has(k)) E.set(k, [x, y]); }); }));
    const near = new Map(); for (const [x, y] of E.values()) { (near.get(x) || near.set(x, new Set()).get(x)).add(y); (near.get(y) || near.set(y, new Set()).get(y)).add(x); }
    const out = [], pull = (a, b) => { near.get(a).delete(b); near.get(b).delete(a); }, go = (a, b) => { const c = [a, b]; pull(a, b); while (near.get(c[c.length - 1]).size === 1) { const e = c[c.length - 1], n = [...near.get(e)][0]; pull(e, n); c.push(n); if (n === c[0]) break; } out.push(c.map(v => V[v])); };
    const deg = new Map([...near].map(([k, v]) => [k, v.size])); for (const [v] of near) if (deg.get(v) !== 2) while (near.get(v).size) go(v, [...near.get(v)][0]);
    for (const [v] of near) while (near.get(v).size) go(v, [...near.get(v)][0]);
    return out;
  }
  function boardSVG(res) {
    const m = 0.25, lines = boardLines(res), draw = (pts, end) => 'M' + pts.map(p => f(p[0] + m) + ' ' + f(p[1] + m)).join('L') + (end || ''), red = 'fill="none" stroke="#ff0000" stroke-width="0.004"';
    return `<?xml version="1.0" encoding="UTF-8"?>\n<!-- One board. Every line is a cut, and each is cut once. The outline is last. Sizes are real inches. -->\n<svg xmlns="http://www.w3.org/2000/svg" width="${f(res.W + 2 * m)}in" height="${f(res.H + 2 * m)}in" viewBox="0 0 ${f(res.W + 2 * m)} ${f(res.H + 2 * m)}"><g id="puzzle"><path id="inside" d="${lines.map(l => draw(l)).join('')}" ${red}/><path id="outline" d="${draw(res.poly, 'Z')}" ${red}/></g></svg>`;
  }
  // Colors for printing, five each, light to dark.
  const INKS = {
    jam: { name: 'Jam', colors: ['#fbf3e1', '#f7c9dd', '#ee6fa8', '#7a2370', '#2a1233'] },
    primary: { name: 'Primaries', colors: ['#f4ecd8', '#f2b61c', '#d8352a', '#1f4e9c', '#17171a'] },
    desert: { name: 'Desert', colors: ['#f7e3c4', '#e9a96a', '#d0683c', '#8f3b2e', '#3d2438'] },
    ocean: { name: 'Ocean', colors: ['#eef4ec', '#9fd3cf', '#3c93a8', '#1f5578', '#0f2540'] },
    glow: { name: 'Alpenglow', colors: ['#ffe9d2', '#ffab8a', '#e2607a', '#7a4a8f', '#26264f'] },
    aspen: { name: 'Aspen fall', colors: ['#fbf4dc', '#f6c93f', '#d98a1e', '#6d7f3a', '#2c3a2c'] },
    jazz: { name: 'Late jazz', colors: ['#f0e2c0', '#e8743b', '#1f9e8f', '#5b2a5e', '#141a33'] },
    ink: { name: 'Black and cream', colors: ['#f6f1e4', '#f6f1e4', '#8b857a', '#16161a', '#16161a'] },
    woods: { name: 'Wood tones', colors: ['#e8d3a9', '#c9a66b', '#b5693b', '#a6402a', '#5c3d2a'] }
  };
  // Frame: a board with the puzzle outline cut out, a backer, and a clear front, all the same outer size.
  // Kerf test: six two-piece pairs, each grown a little more than the last, marked with one to six holes. Below them, a four-piece square cut the way a printed board is.
  const KERFS = [0, 0.05, 0.1, 0.15, 0.2, 0.25];
  function kerfTestSVG() {
    const r = 0.13, a = 0.08, w = 0.95, h = 0.75, m = 0.25, c = 0.05 + Math.sqrt(r * r - a * a), knob = []; const t0 = Math.atan2(0.05 - c, -a), t1 = Math.atan2(0.05 - c, a), span = ((t0 - t1) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
    knob.push([-a - 0.03, 0], [-a, 0.03]); for (let i = 0; i <= 24; i++) { const t = t0 - span * i / 24; knob.push([Math.cos(t) * r, c + Math.sin(t) * r]); } knob.push([a, 0.03], [a + 0.03, 0]);
    const red = 'fill="none" stroke="#ff0000" stroke-width="0.004"', down = knob.map(([x, y]) => [w + y, h / 2 + x]), A = [[0, 0], [w, 0], ...down, [w, h], [0, h]], B = [[w, 0], [2 * w, 0], [2 * w, h], [w, h], ...down.slice().reverse()];
    const hole = (x, y) => `<circle cx="${f(x)}" cy="${f(y)}" r="0.028" ${red}/>`; let body = '';
    KERFS.forEach((k, i) => { const X = m + (i % 2) * (2 * w + 0.75), Y = m + Math.floor(i / 2) * (h + 0.25), half = k / 25.4 / 2; body += `<g id="pair-${i + 1}">`; for (const [p, dx, hx] of [[A, 0, 0.14], [B, 0.42, w + 0.56]]) { body += `<path d="${pathOf(grow(p, half).map(q => [q[0] + X + dx, q[1] + Y]))}" ${red}/>`; for (let n = 0; n <= i; n++) body += hole(X + dx + hx + (n % 3) * 0.13, Y + 0.14 + Math.floor(n / 3) * 0.13); } body += '</g>'; });
    const Y = m + 3 * (h + 0.25) + 0.1, S = 1.9, X = m, line = (P, flip) => 'M' + P.map(p => { const q = flip ? [p[1], p[0]] : p; return f(q[0] + X) + ' ' + f(q[1] + Y); }).join('L'), wave = [[0, S / 2], ...knob.map(([x, y]) => [S / 4 + x, S / 2 + y]), [S / 2, S / 2], ...knob.map(([x, y]) => [S * 3 / 4 + x, S / 2 - y]), [S, S / 2]];
    body += `<g id="printed-sample"><path d="${line(wave)}${line(wave, true)}" ${red}/><path d="${pathOf([[X, Y], [X + S, Y], [X + S, Y + S], [X, Y + S]])}" ${red}/></g>`;
    const W = 2 * m + 2 * (2 * w + 0.42) + 0.33, H = Y + S + m; return `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Kerf test. Pairs with 1 to 6 holes are grown for a kerf of ${KERFS.join(', ')} mm. The square is cut once per line, like a printed puzzle. Real inches. -->\n<svg xmlns="http://www.w3.org/2000/svg" width="${f(W)}in" height="${f(H)}in" viewBox="0 0 ${f(W)} ${f(H)}">${body}</svg>`;
  }
  function frameSVG(res, o) {
    const border = o.border || 0.75, m = 0.25, half = (o.kerf || 0) / 2, ow = res.W + 2 * border, oh = res.H + 2 * border;
    const rect = (x, y) => res.round ? `<path d="${pathOf(grow(res.poly, border + half).map(([px, py]) => [px + border + x, py + border + y]))}" fill="none" stroke="#ff0000" stroke-width="0.004"/>` : `<rect x="${f(x)}" y="${f(y)}" width="${f(ow)}" height="${f(oh)}" fill="none" stroke="#ff0000" stroke-width="0.004"/>`;
    let y = m, body = '';
    body += `<g id="frame-board">${rect(m, y)}<path d="${pathOf(grow(res.poly, 0.01 - half).map(([px, py]) => [px + border + m, py + border + y]))}" fill="none" stroke="#ff0000" stroke-width="0.004"/></g>`; y += oh + 0.4;
    body += `<g id="backer">${rect(m, y)}</g>`; y += oh + 0.4;
    body += `<g id="clear-front">${rect(m, y)}</g>`; y += oh;
    return `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Every line is a cut. Top: frame board with the puzzle opening (0.01 in of play). Middle: backer. Bottom: clear front. Real inches. -->\n<svg xmlns="http://www.w3.org/2000/svg" width="${f(ow + 2 * m)}in" height="${f(y + m)}in" viewBox="0 0 ${f(ow + 2 * m)} ${f(y + m)}">${body}</svg>`;
  }

  const api = { stretch, plan, KERFS, kerfTestSVG, setAspect, INKS, boardLines, boardSVG, SHAPES, HIDDEN, feelStyle, frameSVG, layout, lum, SUBJECTS, STYLES, generate, renderPreview, cutSVG };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PuzzleEngine = api;
})(typeof self !== 'undefined' ? self : this);

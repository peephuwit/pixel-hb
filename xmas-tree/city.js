// Night-city painters for the character grid (browser), shared by scroll.html (Bangkok)
// and tokyo.html. Everything is drawn in grid cells:
//   - wl is the waterline row; buildings stand on it, the water fills the rows below.
//   - painters only write EMPTY cells, so call them front-to-back (nearest first);
//     whatever is already in the grid (the tree, the globe, snow) stays in front.
//   - each painter gets a build progress p (0..1) and rises / draws itself in with it.
const City = (() => {
  const TAU = Math.PI * 2;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const easeOut = (p) => 1 - (1 - p) ** 3;
  const span = (c, [a0, a1]) => clamp01((c - a0) / (a1 - a0));
  const mul = (c, k) => [Math.min(255, c[0] * k) | 0, Math.min(255, c[1] * k) | 0, Math.min(255, c[2] * k) | 0];
  const hash = (a, b) => {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  function rngOf(seed) {
    let a = seed | 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hue(h, l = 0.6) {                                   // fully saturated colour, h in 0..1
    const a = Math.min(l, 1 - l);
    const f = (n) => { const k = (n + h * 12) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    return [(f(0) * 255) | 0, (f(8) * 255) | 0, (f(4) * 255) | 0];
  }
  const NEON = [[255, 60, 170], [60, 220, 255], [90, 255, 140], [255, 220, 60], [190, 110, 255]];

  // ---- grid access -------------------------------------------------------------------
  function grid(F, wl, aspect) {
    const { cols, rows, ch, rgb, glow } = F;
    const set = (c, r, chr, col, gl = 0) => {
      if (c < 0 || r < 0 || c >= cols || r >= rows) return false;
      const i = r * cols + c;
      if (ch[i] !== ' ') return false;
      ch[i] = chr; rgb[i] = col; glow[i] = gl;
      return true;
    };
    // put(): overwrite even a filled cell — for boats and floating things drawn on top of the water
    const put = (c, r, chr, col, gl = 0) => {
      if (c < 0 || r < 0 || c >= cols || r >= rows) return;
      const i = r * cols + c; ch[i] = chr; rgb[i] = col; glow[i] = gl;
    };
    return { F, cols, rows, wl, aspect, set, put };
  }

  // walk a straight line, painting the first `frac` of it; picks / \ | - by its on-screen angle
  function line(G, x0, y0, x1, y1, frac, paint) {
    const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    const ang = Math.atan2(y1 - y0, (x1 - x0) / G.aspect);    // screen angle, rows-as-units
    const a = Math.abs(ang), steep = a > Math.PI / 2 ? Math.PI - a : a;
    const chr = steep < 0.39 ? '-' : steep > 1.18 ? '|' : (Math.sign(ang) === Math.sign(Math.cos(ang)) ? '\\' : '/');
    const m = Math.round(n * frac);
    for (let k = 0; k <= m; k++) paint(Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n), chr, k / n);
  }

  // ---- sky ----------------------------------------------------------------------------
  function stars(seed, count = 140) {
    let key = '', list = [];
    return (G, p, live) => {
      if (p <= 0) return;
      const k = G.cols + 'x' + G.rows;
      if (k !== key) {
        key = k; const rng = rngOf(seed);
        list = Array.from({ length: count }, () => ({ c: (rng() * G.cols) | 0, r: (rng() * G.wl * 0.75) | 0, ph: rng() * TAU, at: rng() }));
      }
      for (const s of list) {
        if (s.at > p) continue;
        const tw = 0.5 + 0.5 * Math.sin(live * 1.3 + s.ph);
        G.set(s.c, s.r, tw > 0.8 ? '+' : '.', mul([200, 210, 240], 0.35 + 0.5 * tw));
      }
    };
  }

  function moon(G, p, { x, y, r }) {                          // crescent; x, y as fractions of the screen
    if (p <= 0) return;
    const mx = x * G.cols, my = y * G.rows, R = r * G.rows;
    for (let row = Math.floor(my - R); row <= my + R; row++) {
      for (let col = Math.floor(mx - R * G.aspect); col <= mx + R * G.aspect; col++) {
        const dx = (col - mx) / G.aspect, dy = row - my;
        if (dx * dx + dy * dy > R * R) continue;
        if ((dx - R * 0.42) ** 2 + (dy + R * 0.18) ** 2 < (R * 0.82) ** 2) continue;
        G.set(col, row, '@', mul([255, 235, 180], p), 1);
      }
    }
  }

  // ---- a row of buildings standing on the waterline -------------------------------------
  const WORDS = ['RAMEN', 'BAR', 'TOKYO', '24H', 'HOTEL', 'SUSHI', 'MANGA', 'IZAKAYA', 'CAFE', 'SAKE', 'OPEN', 'KTV', 'SOBA', 'GAME'];
  // o: { seed, x0, x1 (screen fractions), hMin, hMax (fractions of wl), wMin, wMax (cols), tone, lit,
  //      words (vertical neon words), detail ([=#=] caps, window bands, antennas with a red light),
  //      mansard (Paris roofs: a sloped top with lit dormer windows) }
  function skyline(o) {
    let key = '', list = [];
    const build = (G) => {
      const k = G.cols + 'x' + G.wl;
      if (k !== key) {
        key = k; list = []; const rng = rngOf(o.seed);
        for (let x = Math.floor(o.x0 * G.cols), end = Math.ceil(o.x1 * G.cols); x < end;) {
          const w = o.wMin + ((rng() * (o.wMax - o.wMin + 1)) | 0);
          const h = Math.max(2, Math.round((o.hMin + rng() * (o.hMax - o.hMin)) * G.wl));
          const B = { x, w, h, d: rng(), sign: rng() < 0.3 ? (rng() * NEON.length) | 0 : -1, sx: rng() };
          if (o.detail) {
            B.cap = w >= 4 && rng() < 0.3;                       // [=#=] crown
            B.bands = rng() < 0.4;                               // horizontal window bands
            B.antenna = !B.cap && rng() < 0.25;
          }
          if (o.words && rng() < 0.85) {
            const word = WORDS[(list.length * 7 + ((rng() * 5) | 0)) % WORDS.length];
            // only on tall buildings, so the sign sits high above the water
            if (h >= Math.max(word.length + 3, G.wl * (o.wordMinH ?? 0.17))) { B.word = word; B.wordCol = (rng() * NEON.length) | 0; B.sign = -1; }
          }
          list.push(B);
          x += w + (rng() < 0.25 ? 1 : 0);
        }
      }
    };
    const rising = (B, p) => easeOut(clamp01(p * 1.6 - B.d * 0.6));
    // vertical neon words, lit letter by letter
    const words = (G, p, live, neon) => {
      if (p <= 0 || neon <= 0) return;
      build(G);
      list.forEach((B, b) => {
        if (!B.word || rising(B, p) < 1) return;
        const top = G.wl - B.h, n = Math.round(B.word.length * clamp01(neon * 1.5 - B.sx * 0.5));
        const col = B.x + (B.sx < 0.5 ? 1 : B.w - 2), flick = hash(b, (live * 5) | 0) > 0.03 ? 1 : 0.35;
        for (let i = 0; i < n; i++) G.set(col, top + 1 + i, B.word[i], mul(NEON[B.wordCol], flick), 1);
      });
    };
    const paint = (G, p, live, neon = 0) => {
      if (p <= 0) return;
      build(G);
      if (!o.wordsFirst) words(G, p, live, neon);              // otherwise the caller paints them earlier
      list.forEach((B, b) => {
        const rise = rising(B, p);
        if (rise <= 0) return;
        const hh = Math.max(1, Math.round(B.h * rise)), top = G.wl - hh;
        if (B.antenna && rise >= 1) {                          // rooftop antenna with a blinking red light
          const ac = B.x + (B.w >> 1);
          G.set(ac, top - 1, '|', mul(o.tone, 1.4));
          G.set(ac, top - 2, '*', Math.sin(live * 2.5 + b) > 0 ? [255, 60, 60] : [110, 30, 30], 1);
        }
        // neon sign first (it hangs in front of its building)
        if (neon > 0 && B.sign >= 0 && B.sx < neon && hh > 4) {
          const sc = B.x + 1 + ((B.sx * Math.max(1, B.w - 2)) | 0), len = Math.min(hh - 2, 3 + ((B.sx * 6) | 0));
          const flick = hash(b, (live * 6) | 0) > 0.04 ? 1 : 0.3;
          for (let r = top + 1; r < top + 1 + len; r++) G.set(sc, r, '|', mul(NEON[B.sign], flick), 1);
        }
        for (let r = top; r < G.wl; r++) {
          for (let c = B.x; c < B.x + B.w; c++) {
            if (o.mansard && B.w >= 4 && r <= top + 1) {           // mansard roof + dormers
              const edge = c === B.x || c === B.x + B.w - 1;
              if (r === top) G.set(c, r, c === B.x ? '/' : c === B.x + B.w - 1 ? '\\' : '=', [95, 100, 125]);
              else if (edge) G.set(c, r, '|', [95, 100, 125]);
              else if ((c - B.x) % 2 === 1) G.set(c, r, 'n', hash(c, r) < 0.6 ? [255, 205, 130] : [70, 70, 90]);
              else G.set(c, r, '-', [80, 85, 108]);
              continue;
            }
            if (r === top) {
              if (B.cap && rise >= 1) {                          // [=#=] crown
                const j = c - B.x, last = B.w - 1, mid = B.w >> 1;
                const ch = j === 0 ? '[' : j === last ? ']' : j === mid ? '#' : '=';
                G.set(c, r, ch, ch === '#' ? [150, 215, 255] : mul(o.tone, 2.2), ch === '#' ? 1 : 0);
              } else G.set(c, r, '_', mul(o.tone, 1.4));
              continue;
            }
            if (c === B.x || c === B.x + B.w - 1) { G.set(c, r, '|', mul(o.tone, 1.1)); continue; }
            if ((c - B.x) % 2 === 1 && (r - top) % 2 === 1 && hash(c * 7 + o.seed, r) < o.lit) {
              const warm = hash(c, r) < 0.72;
              G.set(c, r, ':', mul(warm ? [255, 205, 120] : [150, 210, 255], 0.5 + 0.12 * Math.sin(live * 0.6 + c * r)));
              continue;
            }
            if (B.bands && (r - top) % 3 === 0) { G.set(c, r, '=', mul(o.tone, 1.2)); continue; }
            G.set(c, r, '.', mul(o.tone, 0.5));
          }
        }
      });
    };
    paint.words = words;                                       // paint(G, p, live, neon) and paint.words(...)
    return paint;
  }

  // ---- landmarks (x as screen fraction, h as fraction of wl) ------------------------------
  function mountain(G, p, { x, h }) {                          // Fuji-style volcano with a snow cap
    if (p <= 0) return;
    const cx = Math.round(x * G.cols), H = Math.round(h * G.wl), peak = G.wl - H;
    const hw = Math.min(H * 1.35 * G.aspect, G.cols * 0.42), fade = clamp01(p * 2);
    for (let r = peak; r < G.wl; r++) {
      const k = (r - peak) / H;
      if (k > p * 1.3) break;                                  // draws itself from the peak down
      const half = Math.round(hw * (0.06 + 0.94 * k ** 1.4));
      const cap = k < 0.27 + 0.05 * Math.sin(r * 1.7);
      for (let c = cx - half; c <= cx + half; c++) {
        const edge = c === cx - half || c === cx + half;
        if (edge) G.set(c, r, c < cx ? '/' : '\\', mul(cap ? [215, 225, 245] : [110, 120, 165], fade));
        else if (cap) G.set(c, r, (c + r) % 3 ? '*' : ':', mul([200, 210, 235], 0.8 * fade));
        else G.set(c, r, (c + r) % 4 ? '.' : ':', mul([38, 46, 78], fade));
      }
    }
  }

  function lattice(G, p, { x, h, half, color, decks = [], antenna = 0.12, bands = null, arch = 0, glowDeck = true, cap = false, live = 0, zig = false, braces = 0, sparkle = 0 }) {
    // generic tapering lattice tower: half(k) gives the half-width in cols at height k (0 = base)
    const cx = Math.round(x * G.cols), H = Math.round(h * G.wl);
    const mastFrom = Math.ceil(H * (1 - antenna));                 // first row of the mast
    const CAP = ['|:|', '[#]', '[=]'];                             // little cap between lattice and mast
    for (let fb = 0; fb < H; fb++) {
      const k = fb / H;
      if (k > p) break;                                        // rises from the base up
      const r = G.wl - 1 - fb;
      if (fb >= mastFrom) {
        const m = fb - mastFrom;
        if (cap && m < CAP.length) {
          for (let j = 0; j < 3; j++) G.set(cx - 1 + j, r, CAP[m][j], CAP[m][j] === '#' ? [255, 235, 190] : [235, 230, 220], CAP[m][j] === '#' ? 1 : 0);
          continue;
        }
        const tip = fb === H - 1;
        G.set(cx, r, tip ? '*' : m % 4 === 3 ? '+' : '|', tip ? [255, 60, 60] : mul(color, 1.1), tip ? 1 : 0);
        continue;
      }
      let hw = Math.max(0, Math.round(half(k)));
      const deck = decks.find(([d0, d1]) => k >= d0 && k <= d1);
      const col = bands ? bands(k) : color;
      if (deck) {                                              // framed deck:  [=====]  |#####|  [=====]
        hw += deck[2] || 2;
        const d0 = Math.ceil(deck[0] * H), d1 = Math.floor(deck[1] * H), edgeRow = fb === d0 || fb === d1;
        for (let c = cx - hw; c <= cx + hw; c++) {
          const side = c === cx - hw || c === cx + hw;
          if (side) { G.set(c, r, edgeRow ? (c < cx ? '[' : ']') : '|', [225, 230, 242]); continue; }
          if (edgeRow) { G.set(c, r, '=', [235, 240, 255]); continue; }
          const lit = (c + fb) % 2 === 0;
          G.set(c, r, '#', lit ? [255, 232, 175] : [215, 195, 160], lit && glowDeck ? 1 : 0);
        }
        continue;
      }
      const hole = arch > 0 && k < arch ? Math.floor(hw * (1 - (k / arch) ** 0.55) * 0.85) : -1;
      for (let c = cx - hw; c <= cx + hw; c++) {
        const d = Math.abs(c - cx);
        if (d < hole) continue;                                // the arch between the legs
        if (d === hw || d === hole) { G.set(c, r, c < cx ? '/' : '\\', mul(col, 1.05)); continue; }
        if (hash(c * 17, r * 31) < 0.05 + sparkle * 0.35 && Math.sin(live * (3 + sparkle * 25) + c * r) > 0) {   // twinkling sparkles
          G.set(c, r, (c + r) % 2 ? '*' : '+', [255, 248, 230], 1);
          continue;
        }
        if (braces && fb % braces === 0) { G.set(c, r, (c + fb) % 2 ? '=' : '-', mul(col, 0.85)); continue; }  // cross-brace
        if (zig) { G.set(c, r, (c + fb) % 2 ? '\\' : '/', mul(col, 0.75)); continue; }                       // /\/\ lattice
        G.set(c, r, (c + fb) % 2 ? 'x' : '+', mul(col, 0.62));
      }
    }
  }

  function skytree(G, p, { x, h }, live = 0) {
    lattice(G, p, {
      x, h, antenna: 0.17, color: [140, 185, 250], cap: true, live,
      half: (k) => (3.3 - 2.4 * Math.min(1, k / 0.83)) * G.aspect * 0.55,
      decks: [[0.48, 0.54, 3], [0.69, 0.73, 2]],
    });
  }

  function tokyoTower(G, p, { x, h }, live = 0) {
    lattice(G, p, {
      x, h, antenna: 0.15, arch: 0.2, color: [255, 110, 50], cap: true, live, zig: true, braces: 5,
      half: (k) => 0.8 + 8.2 * (1 - k) ** 2.2 * G.aspect * 0.55,
      bands: (k) => (Math.floor(k * 10) % 2 ? [240, 225, 210] : [255, 105, 45]),
      decks: [[0.3, 0.37, 3], [0.6, 0.64, 2]],
    });
  }

  // Wat Arun style prang: a stepped spire floodlit in warm gold, with two smaller prangs
  function prang(G, p, { x, h }) {
    const cx = Math.round(x * G.cols), H = Math.round(h * G.wl), hw0 = Math.round(H * 0.3 * G.aspect * 0.55);
    const one = (px, PH, w0) => {
      for (let fb = 0; fb < PH; fb++) {
        const k = fb / PH;
        if (k > p) break;
        const r = G.wl - 1 - fb;
        if (k > 0.88) { G.set(px, r, '|', [255, 225, 150]); continue; }
        const tier = (k * 5) % 1, half = Math.max(0, Math.round(w0 * (1 - k) ** 0.85 * (0.8 + 0.2 * (1 - tier))));
        for (let c = px - half; c <= px + half; c++) {
          const d = Math.abs(c - px);
          if (d === half && half > 0) { G.set(c, r, c < px ? '/' : '\\', [235, 200, 140]); continue; }
          if (hash(c * 13, r * 7) < 0.14) { G.set(c, r, 'o', NEON[(hash(c, r) * 4) | 0].map((v) => (v * 0.75) | 0)); continue; }
          G.set(c, r, tier < 0.12 ? '=' : '%', mul([245, 205, 145], 0.55 + 0.45 * (1 - d / (half + 1))));
        }
      }
    };
    one(cx, H, hw0);
    one(cx - hw0 - 3, Math.round(H * 0.42), Math.round(hw0 * 0.42));
    one(cx + hw0 + 3, Math.round(H * 0.42), Math.round(hw0 * 0.42));
  }

  // slender tower with a glowing crown and a striped, colourful facade
  function crownTower(G, p, { x, h }) {
    const cx = Math.round(x * G.cols), H = Math.round(h * G.wl), half = 2;
    const STRIPES = [[230, 80, 90], [240, 190, 70], [90, 200, 130], [80, 150, 240], [200, 100, 220]];
    for (let fb = 0; fb < H; fb++) {
      const k = fb / H;
      if (k > p) break;
      const r = G.wl - 1 - fb;
      if (k > 0.88) { G.set(cx, r, fb === H - 1 ? '*' : '|', fb === H - 1 ? [255, 70, 70] : [220, 220, 240], fb === H - 1 ? 1 : 0); continue; }
      if (k > 0.8) { for (let c = cx - half - 1; c <= cx + half + 1; c++) G.set(c, r, '=', [255, 120, 220], (c + fb) % 2); continue; }
      for (let c = cx - half; c <= cx + half; c++) {
        const edge = Math.abs(c - cx) === half;
        G.set(c, r, edge ? '|' : fb % 2 ? ':' : '#', mul(STRIPES[(c - cx + half) % STRIPES.length], edge ? 0.5 : 0.62));
      }
    }
  }

  // glass tower with a "pixel" cut stepping up one side
  function cutTower(G, p, { x, h }) {
    const left = Math.round(x * G.cols) - 3, W = 7, H = Math.round(h * G.wl);
    for (let fb = 0; fb < H; fb++) {
      const k = fb / H;
      if (k > p) break;
      const r = G.wl - 1 - fb;
      const cut = k > 0.12 && k < 0.95 ? [0, 1, 2, 3, 2, 1][Math.floor(fb / 2) % 6] : 0;
      for (let c = left; c < left + W - cut; c++) {
        const edge = c === left || c === left + W - cut - 1;
        const lit = !edge && hash(c * 5, r) < 0.06;
        G.set(c, r, edge ? '|' : lit ? ':' : '%', lit ? [235, 200, 130] : mul([165, 180, 210], edge ? 0.75 : 0.5));
      }
    }
  }

  // suspension bridge: two tower frames, sagging main cables, hangers, deck
  function suspension(G, p, neon, live, { x1, x2, h }) {
    const deck = G.wl - 3, a = Math.round(x1 * G.cols), b = Math.round(x2 * G.cols);
    const top = deck - Math.round(h * G.wl), mid = (a + b) / 2, halfSpan = (b - a) / 2;
    const towers = span(p, [0, 0.4]), cables = span(p, [0.3, 0.75]), decking = span(p, [0.5, 0.9]), hang = span(p, [0.7, 1]);
    const cableY = (c) => {
      if (c >= a && c <= b) { const u = (c - mid) / halfSpan; return top + 1 + (deck - 2 - top) * (1 - u * u); }
      const edge = c < a ? 0 : G.cols - 1, t = (c - (c < a ? a : b)) / (edge - (c < a ? a : b));
      return top + 1 + (deck - 2 - top) * Math.min(1, t * t * 0.9 + t * 0.1);
    };
    const reveal = (c) => {                                    // cables draw outward from both towers
      const d = Math.min(Math.abs(c - a), Math.abs(c - b));
      return d <= cables * Math.max(halfSpan, a, G.cols - b);
    };
    const neonCol = (c, k = 1) => mul(hue(((c / G.cols) * 1.3 + live * 0.08) % 1, 0.6), k);
    // towers (white frames)
    for (const tx of [a, b]) {
      const tH = Math.round((deck + 2 - top) * towers);
      for (let r = deck + 2; r > deck + 2 - tH; r--) {
        for (const c of [tx - 1, tx + 1]) G.set(c, r, '|', [225, 230, 240]);
        if (r === top || r === top + Math.round((deck - top) * 0.5)) G.set(tx, r, '=', [225, 230, 240]);
      }
    }
    // deck
    if (decking > 0) {
      for (let c = 0; c < G.cols; c++) {
        const d = Math.min(Math.abs(c - a), Math.abs(c - b));
        if (d > decking * G.cols * 0.6) continue;
        G.set(c, deck, '=', c % 4 === 0 ? [255, 220, 150] : [200, 205, 220], c % 8 === 0 ? 1 : 0);
        G.set(c, deck + 1, '-', [90, 95, 120]);
      }
    }
    // hangers (these light up in neon colours)
    if (hang > 0) {
      for (let c = 0; c < G.cols; c += 2) {
        if (c === a || c === b || !reveal(c)) continue;
        const y0 = Math.round(cableY(c)) + 1;
        if (Math.abs(c - mid) / Math.max(halfSpan, 1) > hang * 1.4 && (c > a && c < b)) continue;
        const lit = neon > 0 && hash(c, 3) < neon;
        for (let r = y0; r < deck; r++) G.set(c, r, '|', lit ? neonCol(c, 0.85) : [80, 85, 110], lit && r === y0 ? 1 : 0);
      }
    }
    // main cables
    if (cables > 0) {
      for (let c = 0; c < G.cols; c++) {
        if (!reveal(c)) continue;
        const y = cableY(c), slope = cableY(c + 1) - y;
        const chr = Math.abs(slope) < 0.35 ? '_' : slope > 0 ? '\\' : '/';
        const lit = neon > 0;
        G.set(c, Math.round(y), chr, lit ? neonCol(c) : [190, 195, 215], lit && c % 3 === 0 ? 1 : 0);
      }
    }
  }

  // cable-stayed bridge (Rama VIII style): one inverted-Y pylon with fanned cables
  function cableStayed(G, p, neon, live, { x, h, xL, xR }) {
    const deck = G.wl - 3, px = Math.round(x * G.cols), H = Math.round(h * G.wl), top = deck - H;
    const L = Math.round(xL * G.cols), R = Math.round(xR * G.cols);
    const pyl = span(p, [0, 0.45]), dk = span(p, [0.3, 0.75]), cb = span(p, [0.5, 1]);
    const N = 6, lit = (i) => neon > 0 && i / N < neon;
    const gold = (k) => mul([255, 205, 100], k);
    // cables first (they sit in front of the pylon's far side)
    if (cb > 0) {
      for (let i = 0; i < N; i++) {
        const ay = top + 2 + Math.round((H * 0.28 * i) / N);
        for (const side of [-1, 1]) {
          const end = side < 0 ? L : R, dx = px + side * Math.round(((Math.abs(end - px) * (N - i)) / N));
          line(G, px, ay, dx, deck - 1, cb, (c, r, chr, f) => {
            if (f > 0.04 && (c + r) % 2) return;                 // dotted, so the fan reads as thin cables
            const on = lit(N - 1 - i);
            G.set(c, r, chr, on ? gold(0.7 + 0.3 * Math.sin(live * 2 + i)) : [150, 150, 165], on && (c + r) % 4 === 0 ? 1 : 0);
          });
        }
      }
    }
    // deck
    for (let c = L; c <= R; c++) {
      if (Math.abs(c - px) > dk * Math.max(px - L, R - px)) continue;
      G.set(c, deck, '=', c % 5 === 0 ? [255, 215, 140] : [205, 205, 220], c % 10 === 0 ? 1 : 0);
      G.set(c, deck + 1, '-', [90, 92, 115]);
    }
    // pylon: two legs that join, then a single shaft
    const pH = Math.round((deck + 2 - top) * pyl);
    for (let fb = 0; fb < pH; fb++) {
      const r = deck + 2 - fb, k = fb / (deck + 2 - top);
      if (k < 0.5) {
        const s = Math.round(3 * (1 - k / 0.5)) + 0;
        G.set(px - s, r, s ? '\\' : '|', [235, 220, 190]); G.set(px + s, r, s ? '/' : '|', [235, 220, 190]);
      } else G.set(px, r, '|', [240, 225, 195], fb === pH - 1 ? 1 : 0);
    }
  }


  // =====================================================================================
  // Paris landmarks for the Seine
  // =====================================================================================
  // Eiffel Tower: gold lattice; `glitter` (0..1) turns on the hourly sparkle, `beam` the
  // searchlight sweeping from the top
  function eiffel(G, p, { x, h }, live, glitter = 0, beam = 0) {
    const cx = Math.round(x * G.cols), H = Math.round(h * G.wl), topRow = G.wl - H;
    if (beam > 0 && p >= 1) {                                  // rotating beacon: a sweeping line of light
      const a = live * 0.9, len = G.cols * 0.45 * Math.abs(Math.cos(a)) + 4, dir = Math.cos(a) >= 0 ? 1 : -1;
      line(G, cx, topRow + 1, cx + dir * len, topRow - len / G.aspect * 0.35, 1, (c, r, chr, f) => {
        if (f < 0.04) return;
        G.set(c, r, f < 0.5 ? '-' : '.', mul([255, 230, 170], beam * (1 - f) * 0.9), f < 0.15 ? 1 : 0);
      });
    }
    lattice(G, p, {
      x, h, antenna: 0.1, arch: 0.24, color: [245, 178, 85], cap: true, live, zig: true, braces: 4, sparkle: glitter,
      half: (k) => 0.7 + 11 * (1 - k) ** 2.9 * G.aspect * 0.55,
      decks: [[0.2, 0.25, 3], [0.48, 0.52, 2]],
    });
  }

  // Arc de Triomphe: floodlit stone block with an arched opening and an attic band on top
  function triumphArch(G, p, { x, h }) {
    const cx = Math.round(x * G.cols), H = Math.round(h * G.wl), hw = Math.round(H * 0.8 * G.aspect * 0.5);
    const archH = 0.62, archW = Math.max(2, Math.round(hw * 0.32));
    for (let fb = 0; fb < H; fb++) {
      const k = fb / H;
      if (k > p) break;
      const r = G.wl - 1 - fb;
      for (let c = cx - hw; c <= cx + hw; c++) {
        const d = Math.abs(c - cx), u = d / archW, kk = k / archH;
        if (u < 1 && (kk < 0.7 || (kk - 0.7) / 0.3 < Math.sqrt(1 - u * u))) continue;   // the arch opening
        const shade = 0.6 + 0.4 * (1 - d / (hw + 1));
        let ch = '%';
        if (c === cx - hw || c === cx + hw) ch = '|';
        else if (k > 0.86) ch = fb % 2 ? '=' : '#';                                   // attic band
        else if (k > 0.8) ch = '_';                                                    // cornice
        else if (u < 1.25 && kk >= 0.7) ch = c < cx ? '(' : ')';                       // arch rim
        G.set(c, r, ch, mul([240, 215, 165], shade));
      }
    }
  }

  // white domed basilica on a hill (Sacre-Coeur style)
  function basilica(G, p, { x, h }) {
    if (p <= 0) return;
    const cx = Math.round(x * G.cols), H = Math.round(h * G.wl);
    const hillW = Math.round(H * 2.2 * G.aspect), hillH = Math.round(H * 0.35), base = G.wl - 1 - hillH;
    const bodyTop = base - Math.round(H * 0.28), Rmain = Math.max(2, Math.round(H * 0.3));
    // builds up with the scroll: only rows below the rising "build line" are drawn —
    // first the hill, then the body, then the three domes (no fading)
    const total = G.wl - 1 - (bodyTop - Rmain - 1), cut = G.wl - 1 - Math.round(total * p);
    const set = (c, r, ch, col, gl = 0) => {
      if (r <= cut) return;
      G.set(c, r, ch, r === cut + 1 && p < 1 ? [255, 250, 235] : col, gl);   // the newest row glints
    };
    const WHITE = [238, 232, 220];
    // domes first (they sit in front of the hill), largest in the middle
    const dome = (dx, R) => {
      for (let i = 0; i <= R; i++) {
        const half = Math.round(Math.sqrt(R * R - i * i) * G.aspect * 0.55);
        const r = bodyTop - i;
        for (let d = -half; d <= half; d++) set(cx + dx + d, r, Math.abs(d) === half ? (d < 0 ? '(' : ')') : i === R ? '^' : '%', WHITE);
      }
      set(cx + dx, bodyTop - R - 1, '+', [255, 225, 160], 1);
    };
    dome(0, Rmain);
    dome(-Math.round(H * 0.55 * G.aspect * 0.55), Math.max(1, Math.round(H * 0.15)));
    dome(Math.round(H * 0.55 * G.aspect * 0.55), Math.max(1, Math.round(H * 0.15)));
    // the body
    const bw = Math.round(H * 0.75 * G.aspect * 0.55);
    for (let r = bodyTop; r <= base; r++) {
      for (let c = cx - bw; c <= cx + bw; c++) {
        const edge = c === cx - bw || c === cx + bw;
        set(c, r, edge ? '|' : (c + r) % 3 ? '%' : ':', edge ? WHITE : [215, 210, 198]);
      }
    }
    // the hill (Montmartre)
    for (let c = cx - hillW; c <= cx + hillW; c++) {
      const u = (c - cx) / hillW, hh = Math.round(hillH * (1 - u * u) ** 0.7);
      for (let r = G.wl - 1; r > G.wl - 1 - hh; r--) set(c, r, (c + r) % 4 ? '.' : ':', [45, 60, 55]);
    }
  }

  // arch bridge with golden lamp posts and statue-topped pillars at each end
  function archBridge(G, p, live, { x1, x2 }) {
    if (p <= 0) return;
    const deck = G.wl - 5, L = Math.round(x1 * G.cols), R = Math.round(x2 * G.cols), mid = (L + R) / 2, half = (R - L) / 2;
    const reach = p * half * 1.05;                              // builds out from the middle
    const GOLD = [255, 205, 110];
    for (const px of [L, R]) {                                   // pillars with gold statues
      if (Math.abs(px - mid) > reach) continue;
      for (let r = deck - 6; r < G.wl; r++) for (const c of [px - 1, px]) G.set(c, r, r === deck - 6 ? 'A' : '#', r === deck - 6 ? GOLD : [205, 195, 175], r === deck - 6 ? 1 : 0);
    }
    for (let c = L; c <= R; c++) {
      if (Math.abs(c - mid) > reach) continue;
      if ((c - L) % 6 === 3) {                                   // lamp posts
        G.set(c, deck - 2, 'o', mul(GOLD, 0.85 + 0.15 * Math.sin(live * 2 + c)), 1);
        G.set(c, deck - 1, '|', [120, 110, 90]);
      }
      G.set(c, deck, '=', [225, 215, 190]);
      // the arch underneath: from the water at both ends up to just under the deck in the middle
      const u = (c - mid) / half, y = Math.round(G.wl - (G.wl - deck - 1) * (1 - u * u));
      const slope = (c - mid) / half;
      G.set(c, y, Math.abs(slope) < 0.25 ? '_' : slope < 0 ? '/' : '\\', [200, 185, 150]);
      for (let r = deck + 1; r < y; r++) if ((c + r) % 3 === 0) G.set(c, r, '.', [120, 110, 90]);
    }
  }


  // =====================================================================================
  // Beijing and Seoul landmarks
  // =====================================================================================
  // a flared East-Asian roof: rows widen downward, the bottom row's ends turn up (< >)
  function eaveRoof(set, cx, bottomRow, half, rows, col, edgeCol = col) {
    for (let i = 0; i < rows; i++) {
      const r = bottomRow - (rows - 1 - i), w = Math.max(1, half - (rows - 1 - i) * 2);
      for (let d = -w; d <= w; d++) {
        const end = Math.abs(d) === w;
        const ch = end ? (i === rows - 1 ? (d < 0 ? '<' : '>') : d < 0 ? '/' : '\\') : i === 0 ? '^' : i % 2 ? '=' : '-';
        set(cx + d, r, ch, end ? edgeCol : col, end && i === rows - 1 ? 1 : 0);
      }
    }
  }
  // build a row-limited setter: only rows below the rising build line are drawn
  const builder = (G, p, top) => {
    const total = G.wl - 1 - top, cut = G.wl - 1 - Math.round(total * p);
    return (c, r, ch, col, gl = 0) => { if (r > cut) G.set(c, r, ch, col, gl); };
  };

  // Tiananmen-style gate: red wall with five dark gateways, white terrace, red pavilion, double yellow roof
  function chineseGate(G, p, { x, h }, live) {
    if (p <= 0) return;
    const cx = Math.round(x * G.cols), H = Math.round(h * G.wl), hw = Math.round(H * 1.1 * G.aspect * 0.5);
    const wallTop = G.wl - 1 - Math.round(H * 0.45), pavTop = wallTop - Math.round(H * 0.2) - 1;
    const roof1 = Math.max(2, Math.round(H * 0.14)), roof2 = Math.max(2, Math.round(H * 0.14));
    const set = builder(G, p, pavTop - roof2 - roof1 - 2);
    const YEL = [245, 190, 60], RED = [200, 45, 38], DARK = [70, 20, 20];
    // roofs first (in front), top tier then lower tier
    eaveRoof(set, cx, pavTop - roof1 - 2, Math.round(hw * 0.62), roof2, YEL, [255, 225, 130]);
    for (let d = -Math.round(hw * 0.5); d <= Math.round(hw * 0.5); d++) set(cx + d, pavTop - roof1 - 1, d % 2 ? '#' : '=', [230, 170, 50]);   // gold brackets
    eaveRoof(set, cx, pavTop - 1, Math.round(hw * 0.85), roof1, YEL, [255, 225, 130]);
    // big red lanterns hanging from the eaves
    for (const g of [-0.62, -0.22, 0.22, 0.62]) {
      const dx = Math.round(g * hw);
      set(cx + dx, pavTop, 'O', [255, 70 + 25 * Math.sin(live * 2 + dx), 45], 1);
      set(cx + dx, pavTop + 1, '|', [245, 190, 70]);
    }
    // pavilion with red columns
    for (let r = pavTop; r < wallTop - 1; r++) {
      const w = Math.round(hw * 0.7);
      for (let d = -w; d <= w; d++) set(cx + d, r, Math.abs(d) % 3 === 0 ? '|' : '#', Math.abs(d) % 3 === 0 ? RED : [150, 35, 30]);
    }
    // white marble terrace
    for (let d = -hw - 1; d <= hw + 1; d++) set(cx + d, wallTop - 1, d % 2 ? '=' : '+', [235, 232, 225]);
    // red wall with five gateways
    const gates = [-0.6, -0.3, 0, 0.3, 0.6].map((g) => Math.round(g * hw));
    for (let r = wallTop; r < G.wl; r++) {
      const fromBottom = G.wl - 1 - r;
      for (let d = -hw; d <= hw; d++) {
        const gate = gates.some((g) => Math.abs(d - g) <= 1 && fromBottom < H * 0.28);
        set(cx + d, r, gate ? ':' : (d + r) % 4 ? '#' : '%', gate ? DARK : RED);
      }
    }
  }

  // Temple of Heaven: three white terraces, a round red hall, three tiers of blue conical roof
  function templeOfHeaven(G, p, { x, h }) {
    if (p <= 0) return;
    const cx = Math.round(x * G.cols), H = Math.round(h * G.wl), s = G.aspect * 0.55;
    let r = G.wl - 1;
    const rows = [];                                            // bottom -> top: [halfWidth, kind]
    for (const w of [8, 7, 6]) { rows.push([w, 'terrace']); rows.push([w, 'rail']); }
    const tierH = Math.max(2, Math.round((H - 6) / 4));
    [[4.2, 3.4], [3.6, 2.8], [3.0, 2.2]].forEach(([wall, roof], i) => {
      rows.push([wall - 1.2, 'wall']); rows.push([wall - 1.2, 'gold']);
      for (let k = 0; k < tierH; k++) rows.push([roof + 1.4 - (roof * k) / tierH, 'roof']);
      if (i === 2) rows.push([0.6, 'roof']);
    });
    rows.push([0, 'finial'], [0, 'finial']);
    const set = builder(G, p, G.wl - rows.length);
    for (const [w0, kind] of rows) {
      const w = Math.max(0, Math.round(w0 * s * (H / 20)));
      for (let d = -w; d <= w; d++) {
        const end = Math.abs(d) === w;
        if (kind === 'terrace') set(cx + d, r, '=', [235, 232, 225]);
        else if (kind === 'rail') set(cx + d, r, d % 2 ? 'i' : '-', [210, 208, 200]);
        else if (kind === 'wall') set(cx + d, r, Math.abs(d) % 2 ? '|' : '#', [205, 45, 40]);
        else if (kind === 'gold') set(cx + d, r, '=', [255, 205, 80], d % 3 === 0 ? 1 : 0);
        else if (kind === 'roof') set(cx + d, r, end ? (d < 0 ? '/' : '\\') : (d + r) % 2 ? '%' : '#', end ? [150, 190, 255] : mul([60, 105, 200], 0.8 + 0.4 * (1 - Math.abs(d) / (w + 1))));
        else set(cx, r, '*', [255, 210, 90], 1);
      }
      r--;
    }
  }

  // modern skyscraper: profile(k) gives the half-width in cols (k = 0 base .. 1 top)
  function modernTower(G, p, { x, h, profile, col, crown = null, glowEdge = false }, live) {
    const cx = Math.round(x * G.cols), H = Math.round(h * G.wl);
    for (let fb = 0; fb < H; fb++) {
      const k = fb / H;
      if (k > p) break;
      const r = G.wl - 1 - fb, w = Math.max(0, Math.round(profile(k) * G.aspect * 0.55));
      if (fb === H - 1) { G.set(cx, r - 1, '*', Math.sin(live * 3) > 0 ? [255, 70, 70] : [120, 30, 30], 1); }   // beacon
      for (let d = -w; d <= w; d++) {
        const edge = Math.abs(d) === w;
        if (crown && k > crown) { if (edge || fb % 2 === 0) G.set(cx + d, r, edge ? (d < 0 ? '/' : d > 0 ? '\\' : '|') : '-', [240, 245, 255], d === 0 ? 1 : 0); continue; }
        const lit = !edge && hash(cx + d, r * 3) < 0.08;
        G.set(cx + d, r, edge ? '|' : d === 0 ? ':' : lit ? '#' : fb % 2 ? '=' : '.', edge ? mul(col, glowEdge ? 1.5 : 1.15) : lit ? [255, 215, 150] : mul(col, 0.6), edge && glowEdge && fb % 3 === 0 ? 1 : 0);
      }
    }
  }

  // N Seoul Tower standing on a green hill
  function hillTower(G, p, { x, h, haze = 0 }, live) {
    const hz = (col) => [(col[0] * (1 - haze * 0.4) + 10 * haze) | 0, (col[1] * (1 - haze * 0.45) + 14 * haze) | 0, (col[2] * (1 - haze * 0.2) + 30 * haze) | 0];
    if (p <= 0) return;
    const cx = Math.round(x * G.cols), H = Math.round(h * G.wl), hillH = Math.round(H * 0.6), hillW = Math.round(hillH * 1.25 * G.aspect);
    const top = G.wl - 1 - H, set = builder(G, p, top);
    const shaftTop = top + Math.round(H * 0.14), pod = top + Math.round(H * 0.3);
    for (let r = top; r < G.wl - 1 - hillH + 1; r++) {          // tower from the hilltop up
      if (r < shaftTop) { set(cx, r, r === top ? '*' : '|', r === top ? [255, 70, 70] : [230, 235, 255], r === top ? 1 : 0); continue; }
      const podCol = hue((live * 0.06) % 1, 0.65);                // the tower's lights slowly change colour
      if (r >= pod - 1 && r <= pod + 1) {                        // the observation pod
        const w = r === pod ? 3 : 2;
        for (let d = -w; d <= w; d++) set(cx + d, r, Math.abs(d) === w ? (r === pod ? (d < 0 ? '[' : ']') : (d < 0 ? '(' : ')')) : '#',
          Math.abs(d) === w ? podCol : [255, 245, 225], Math.abs(d) < w && r === pod ? 1 : 0);
        continue;
      }
      set(cx - 1, r, '|', mul(podCol, 0.8)); set(cx, r, ':', [150, 170, 230]); set(cx + 1, r, '|', mul(podCol, 0.8));
    }
    for (let c = cx - hillW; c <= cx + hillW; c++) {           // Namsan
      const u = (c - cx) / hillW, hh = Math.round(hillH * (1 - u * u) ** 0.6);
      for (let r = G.wl - 1; r > G.wl - 1 - hh; r--) {
        // one zig-zag path of small lamps winding up to the tower
        const up = (G.wl - 1 - r) / hillH, pathC = Math.round(cx + Math.sin(up * 9) * hillW * 0.45 * (1 - up));
        const lamp = c === pathC && r % 2 === 0;
        const ridge = r === G.wl - hh;
        if (lamp) { set(c, r, 'o', [255, 215, 130], 1); continue; }
        if (ridge) {                                              // a smooth, rounded skyline for the mountain
          const hl = Math.round(hillH * (1 - ((c - 1 - cx) / hillW) ** 2) ** 0.6), hr = Math.round(hillH * (1 - ((c + 1 - cx) / hillW) ** 2) ** 0.6);
          set(c, r, hr > hl ? '/' : hl > hr ? '\\' : '_', hz([64, 112, 80]));
          continue;
        }
        const k = hash(c * 5, r * 3);                              // dense forest: varied dark greens
        set(c, r, k < 0.35 ? '&' : k < 0.65 ? '@' : k < 0.85 ? '%' : ':', hz([(26 + 18 * k) | 0, (62 + 30 * k) | 0, (40 + 14 * k) | 0]));
      }
    }
  }

  // Namdaemun: a floodlit stone base laid in courses with a round-topped arch, a two-storey wooden
  // pavilion (red columns, lattice windows, dancheong bands) and two flared dark-tiled roofs with a
  // row of little guardian figures (japsang) along each ridge
  function koreanGate(G, p, { x, h }, live = 0) {
    if (p <= 0) return;
    const cx = Math.round(x * G.cols), H = Math.round(h * G.wl), hw = Math.round(H * 1.0 * G.aspect * 0.5);
    const baseTop = G.wl - 1 - Math.round(H * 0.38);
    const roofRows = Math.max(3, Math.round(H * 0.12)), storey = Math.max(2, Math.round(H * 0.1));
    const lowRoofBottom = baseTop - storey - 1, upStoreyTop = lowRoofBottom - roofRows - storey + 1;
    const topRoofBottom = upStoreyTop - 2;
    const set = builder(G, p, topRoofBottom - roofRows - 2);
    const TILE = [72, 76, 88], EDGE = [118, 124, 140], RED = [190, 55, 40], WOOD = [140, 66, 42], LATTICE = [205, 160, 95];
    const dancheong = (r, half) => { for (let d = -half; d <= half; d++) set(cx + d, r, d % 2 ? '=' : '-', d % 2 ? [70, 165, 125] : [80, 135, 215]); };
    const japsang = (r, half) => {                                  // little figures along the ridge
      for (let d = -half + 1; d <= half - 1; d += 2) set(cx + d, r, d === 0 ? 'W' : 'm', [130, 135, 150]);
    };
    const pavilion = (top, rows, half) => {
      for (let r = top; r < top + rows; r++) {
        for (let d = -half; d <= half; d++) {
          const col = Math.abs(d) % 4 === 0;
          const win = !col && r > top && (Math.abs(d) % 4 === 2);
          set(cx + d, r, col ? '|' : win ? '#' : ':', col ? RED : win ? LATTICE : WOOD, win && (d + r) % 3 === 0 ? 1 : 0);
        }
      }
    };
    // upper roof + ridge figures, upper storey
    const upHalf = Math.round(hw * 0.62), lowHalf = Math.round(hw * 0.9);
    japsang(topRoofBottom - roofRows, Math.round(upHalf * 0.5));
    eaveRoof(set, cx, topRoofBottom, upHalf, roofRows, TILE, EDGE);
    dancheong(topRoofBottom + 1, Math.round(upHalf * 0.72));
    pavilion(topRoofBottom + 2, storey - 1, Math.round(upHalf * 0.68));
    // lower roof, lower storey
    japsang(lowRoofBottom - roofRows, Math.round(lowHalf * 0.4));
    eaveRoof(set, cx, lowRoofBottom, lowHalf, roofRows, TILE, EDGE);
    dancheong(lowRoofBottom + 1, Math.round(lowHalf * 0.75));
    pavilion(lowRoofBottom + 2, storey - 1, Math.round(lowHalf * 0.72));
    // stone base: courses of blocks, a round-topped arch, warm floodlight from below
    const archW = Math.max(2, Math.round(hw * 0.2)), archH = Math.round(H * 0.3);
    for (let r = baseTop; r < G.wl; r++) {
      const fromBottom = G.wl - 1 - r;
      set(cx - hw - 1, r, '/', [150, 145, 135]); set(cx + hw + 1, r, '\\', [150, 145, 135]);   // battered sides
      for (let d = -hw; d <= hw; d++) {
        const u = Math.abs(d) / archW, archTop = archH - archW * 0.9 + Math.sqrt(Math.max(0, 1 - u * u)) * archW * 0.9;
        if (u < 1 && fromBottom < archTop) {                       // inside the arch
          const rim = u > 0.75 || fromBottom > archTop - 1.2;
          set(cx + d, r, rim ? (d < 0 ? '(' : d > 0 ? ')' : '_') : ':', rim ? [210, 200, 180] : [35, 30, 28]);
          continue;
        }
        const course = r % 2 ? (d + 100) % 4 === 0 : (d + 102) % 4 === 0;   // staggered stone joints
        const light = 0.75 + 0.35 * (fromBottom / Math.max(1, G.wl - 1 - baseTop) < 0.3 ? 1 : 0.4) * (1 - Math.abs(d) / (hw + 1));
        set(cx + d, r, course ? '|' : r === baseTop ? '=' : '_', mul([188, 180, 166], Math.min(1.2, light)));
      }
    }
    for (const dx of [-archW - 2, archW + 2]) set(cx + dx, G.wl - 1, '*', [255, 220, 150], 1);   // floodlights
  }

  // Banpo-style bridge with the rainbow fountain: jets arc off both sides into the river
  function rainbowFountain(G, p, on, live, { x1, x2 }) {
    if (p <= 0) return;
    const deck = G.wl - 7, L = Math.round(x1 * G.cols), R = Math.round(x2 * G.cols), mid = (L + R) / 2;
    const reach = p * (R - L) / 2 * 1.05;
    if (on > 0) {                                                 // the fountain (drawn first: it is in front)
      for (let c = L; c <= R; c++) {
        if (Math.abs(c - mid) > reach || hash(c, 7) > on) continue;
        const col = hue(((c / G.cols) * 1.5 + live * 0.15) % 1, 0.66), dir = c % 2 ? 1 : -1;   // alternate jets spray left / right
        for (let t = 0.04; t <= 1; t += 0.04) {                        // a long arc out from the deck and down to the river
          const fx = c + dir * Math.round(t * 5 + Math.sin(live * 3 + c) * 0.3);
          const fy = deck + 1 + Math.round(t * t * (G.wl - deck - 1));
          if ((Math.floor(t * 25) + Math.floor(live * 12) + c) % 5 === 0) continue;   // flowing droplets
          G.set(fx, fy, t < 0.3 ? '~' : t < 0.65 ? ':' : '.', mul(col, 1.05 - t * 0.3), t < 0.1 && c % 3 === 0 ? 1 : 0);
        }
      }
    }
    for (let c = L; c <= R; c++) {
      if (Math.abs(c - mid) > reach) continue;
      G.set(c, deck, '=', [200, 205, 220]);
      G.set(c, deck + 1, '-', [110, 115, 135]);
      if ((c - L) % 9 === 4) for (let r = deck + 2; r < G.wl; r++) G.set(c, r, '|', [120, 125, 145]);   // piers
    }
  }



  // ---- depth: things farther from the river stand higher on screen and come out smaller ----
  // atDepth(G, 0.12) is the same grid, but its "ground" sits 12% of the scene height above the water
  const atDepth = (G, frac) => Object.assign({}, G, { wl: G.wl - Math.round(G.wl * frac) });

  // hutongs: rows of low grey-tiled courtyard houses with red doors, lanterns and trees
  function hutongs(G, p, live, { seed = 3, depth = 0.1 }) {
    if (p <= 0) return;
    const rng = rngOf(seed), band = Math.round(G.wl * depth);
    for (let row = 0; row < 2; row++) {                          // front row, then a row behind it
      const base = G.wl - 1 - row * Math.round(band * 0.45);
      for (let x = row * 3; x < G.cols;) {
        const w = 5 + ((rng() * 4) | 0), tree = rng() < 0.22, door = rng() < 0.5, lantern = rng() < 0.4, at = rng();
        const next = x + (tree ? w - 1 : w);                     // same layout at every scroll position
        // each house builds up from the ground with the scroll, one after another
        const rise = clamp01(p * 1.6 - at * 0.6), cut = base - Math.round(rise * 4);
        if (rise <= 0) { x = next; continue; }
        const set = (c, r, ch, col, gl = 0) => { if (r > cut) G.set(c, r, ch, col, gl); };
        if (tree) {                                               // a leafy tree between houses
          for (let r = base - 3; r <= base; r++) for (let d = 0; d < w - 2; d++) {
            if (r === base && d !== ((w - 2) >> 1)) continue;
            set(x + d, r, r === base ? '|' : (d + r) % 2 ? '&' : '@', r === base ? [90, 70, 50] : [(40 + 20 * ((d + r) % 2)) | 0, 85, 55]);
          }
          x = next; continue;
        }
        const top = base - 3;
        for (let d = 0; d < w; d++) {
          const c = x + d, edge = d === 0 || d === w - 1;
          set(c, top, edge ? (d === 0 ? '/' : '\\') : '-', [135, 140, 155]);            // ridge + eaves
          set(c, top + 1, edge ? (d === 0 ? '/' : '\\') : '=', [100, 105, 120]);
          for (let r = top + 2; r <= base; r++) {
            const isDoor = door && d === (w >> 1) && r >= base - 1;
            set(c, r, edge ? '|' : isDoor ? 'n' : (c + r) % 3 ? '#' : ':', isDoor ? [190, 45, 40] : [72, 72, 84]);
          }
        }
        if (lantern) set(x + (w >> 1) - 1, top + 2, 'o', [255, 80 + 25 * Math.sin(live * 2 + x), 45], 1);
        x = next;
      }
    }
  }

  // a row of Forbidden-City halls: red walls under wide yellow eaved roofs; each hall builds up
  // from the ground with the scroll, left to right
  function palaceHalls(G, p, { x0 = 0, x1 = 1, count = 4, h = 0.12 }) {
    if (p <= 0) return;
    const L = x0 * G.cols, span = (x1 - x0) * G.cols, H = Math.max(4, Math.round(G.wl * h));
    const wallRows = Math.round(H * 0.45), roofRows = Math.max(2, Math.round(H * 0.4)), total = wallRows + roofRows;
    for (let i = 0; i < count; i++) {
      const rise = clamp01(p * 1.4 - (i / count) * 0.4);
      if (rise <= 0) continue;
      const cut = G.wl - 1 - Math.round(total * rise);
      const cx = Math.round(L + ((i + 0.5) * span) / count), half = Math.round(span / count / 2) - 1;
      const set = (c, r, ch, col, gl = 0) => { if (r > cut) G.set(c, r, ch, col, gl); };
      eaveRoof(set, cx, G.wl - 1 - wallRows, half, roofRows, [235, 180, 55], [255, 215, 110]);
      for (let r = G.wl - wallRows; r < G.wl; r++) {
        for (let d = -half + 2; d <= half - 2; d++) set(cx + d, r, Math.abs(d) % 3 === 0 ? '|' : '#', Math.abs(d) % 3 === 0 ? [215, 60, 45] : [165, 40, 35]);
      }
    }
  }

  // a clump of dark cypress trees (parks around temples, the forest on Namsan)
  function trees(G, p, { x0, x1, h = 0.06, seed = 9 }) {
    if (p <= 0) return;
    const L = Math.round(x0 * G.cols), R = Math.round(x1 * G.cols), H = Math.max(2, Math.round(G.wl * h));
    for (let c = L; c <= R; c++) {
      const hh = Math.round(H * (0.6 + 0.4 * hash(c, seed)) * Math.min(1, p * 1.5));
      for (let r = G.wl - 1; r >= G.wl - hh; r--) G.set(c, r, (c + r) % 3 ? '&' : '@', hash(c, r) < 0.5 ? [38, 78, 52] : [52, 100, 66]);
    }
  }

  // riverside expressway: head-lights streaming one way, tail-lights the other
  function highway(G, live, on) {
    if (on <= 0) return;
    const road = G.wl - 2;
    for (let k = 0; k < 14; k++) {                                // light trails
      const west = k % 2 === 0, speed = 9 + (k % 5) * 2;
      const head = ((live * speed * (west ? 1 : -1) + k * 37) % G.cols + G.cols) % G.cols;
      for (let j = 0; j < 6; j++) {
        const c = Math.round(head - (west ? j : -j));
        G.set(c, road, j === 0 ? '=' : '-', mul(west ? [255, 245, 220] : [255, 70, 60], on * (1 - j / 6)), j < 2 ? 1 : 0);
      }
    }
    for (let c = 0; c < G.cols; c++) {
      G.set(c, road, '_', [70, 75, 95]);
      G.set(c, road + 1, c % 6 === 0 ? '|' : '-', [95, 100, 120]);
    }
  }

  // Seoul riverside apartment blocks: wide white slabs, lit windows, a building number up top
  function apartments(G, p, live, { seed = 5, hMin = 0.14, hMax = 0.24 }) {
    if (p <= 0) return;
    const rng = rngOf(seed), base = G.wl - 1;
    let n = 101;
    for (let x = 0; x < G.cols;) {
      const w = 9 + ((rng() * 4) | 0), h = Math.round(G.wl * (hMin + rng() * (hMax - hMin))), at = rng(), gap = 1 + ((rng() * 2) | 0);
      const rise = clamp01(p * 1.6 - at * 0.6), hh = Math.round(h * easeOut(rise)), top = base - hh + 1, label = String(n++);
      if (rise <= 0) { x += w + gap; continue; }
      for (let r = top; r <= base; r++) {
        for (let d = 0; d < w; d++) {
          const c = x + d, edge = d === 0 || d === w - 1, fromTop = r - top;
          if (fromTop === 0) { G.set(c, r, '=', [225, 230, 240]); continue; }
          if (edge) { G.set(c, r, '|', [200, 205, 218]); continue; }
          if (fromTop === 1 && rise >= 1) {                       // building number, e.g. 103
            const i = d - ((w - label.length) >> 1);
            if (i >= 0 && i < label.length) { G.set(c, r, label[i], [190, 200, 220]); continue; }
          }
          const win = d % 2 === 1, lit = win && hash(c * 3 + seed, r) < 0.45;
          G.set(c, r, win ? (lit ? '#' : '.') : ':', lit ? (hash(c, r) < 0.8 ? [255, 215, 150] : [170, 215, 255]) : [120, 125, 140]);
        }
      }
      x += w + gap;
    }
  }

  // ---- festive extras -----------------------------------------------------------------
  // strings of red lanterns draped across the sky, swaying gently
  function lanternGarland(G, p, live, strands) {
    if (p <= 0) return;
    for (const { y, sag, x0 = 0, x1 = 1 } of strands) {
      const L = Math.round(x0 * G.cols), R = Math.round(x1 * G.cols), mid = (L + R) / 2, half = (R - L) / 2;
      const y0 = y * G.rows, dip = sag * G.rows;
      for (let c = L; c <= R; c++) {
        if (Math.abs(c - mid) > p * half * 1.05) continue;
        const u = (c - mid) / half, sway = Math.sin(live * 1.3 + c * 0.15) * 0.4;
        const r = Math.round(y0 + dip * (1 - u * u) + sway);
        if ((c - L) % 5 === 2) {                                       // a lantern with a gold tassel
          G.set(c, r + 1, 'O', [255, 70 + 20 * Math.sin(live * 2 + c), 45], 1);
          G.set(c, r + 2, '|', [245, 190, 70]);
        } else G.set(c, r, (c % 2 ? '~' : '-'), [150, 60, 50]);
      }
    }
  }

  // red lanterns in the city. `back` (0..1) moves the strings deeper into the city: farther strings
  // hang higher on screen with smaller, dimmer lanterns. `riverEvery` spaces a row along the bank (0 = none).
  function streetLanterns(G, p, live, { band = 0.12, back = 0, riverEvery = 4, strings = true, seed = 77 }) {
    if (p <= 0) return;
    const B = Math.round(G.wl * band), far = back > 0, dim = far ? 0.7 : 1;
    const RED = (k) => mul([255, (70 + 25 * Math.sin(live * 2 + k)) | 0, 45], dim);
    const base = G.wl - Math.round(G.wl * back);                     // where this layer's "street" is
    const rng = rngOf(seed);
    for (let x = 2; strings && x < G.cols - 5;) {
      const w = (far ? 6 : 8) + ((rng() * 6) | 0), y0 = base - 5 - ((rng() * Math.max(1, B * 0.6)) | 0), sag = 1 + ((rng() * 2) | 0);
      if ((x + w / 2) / G.cols <= p * 1.1) {
        for (let d = 0; d <= w; d++) {
          const u = (d - w / 2) / (w / 2), r = Math.round(y0 + sag * (1 - u * u) + Math.sin(live * 1.3 + x + d * 0.2) * 0.3);
          if (d % 3 === 1) {                                         // lantern (+ a gold tassel up close)
            G.set(x + d, r + 1, far ? 'o' : 'O', RED(x + d), 1);
            if (!far) G.set(x + d, r + 2, '|', [245, 190, 70]);
          }
          G.set(x + d, r, d % 2 ? '~' : '-', mul([150, 60, 50], dim));
        }
      }
      x += w + (far ? 3 : 4) + ((rng() * 6) | 0);
    }
    if (riverEvery > 0) {                                            // along the waterfront (reflects in the water)
      for (let c = 2; c < G.cols; c += riverEvery) {
        if (c / G.cols > p * 1.1) break;
        G.set(c, G.wl - 2, 'O', RED(c * 3), 1);
      }
    }
  }

  // Kongming sky lanterns drifting up from the water
  function skyLanterns(count = 26, seed = 5) {
    const rng = rngOf(seed);
    const list = Array.from({ length: count }, () => ({ x: rng(), y: rng(), v: 0.03 + rng() * 0.04, ph: rng() * TAU, w: rng() }));
    return (G, p, live, dt) => {
      if (p <= 0) return;
      for (const L of list) {
        L.y -= L.v * dt;
        if (L.y < -0.05) { L.y = 1; L.x = Math.random(); }
        if (L.w > p) continue;                                           // more lanterns join as p grows
        const c = Math.round((L.x + Math.sin(live * 0.5 + L.ph) * 0.01) * G.cols), r = Math.round(L.y * (G.wl - 2));
        const fl = 0.75 + 0.25 * Math.sin(live * 6 + L.ph * 7);
        G.set(c, r, 'n', mul([255, 170, 70], fl), 1);
        G.set(c, r + 1, '.', mul([255, 120, 40], fl * 0.7));
      }
    };
  }

  // layered mountain ridges far behind the city (Bukhansan around Seoul)
  // distinct, snow-capped peaks, in layers (the nearer layer is lower and darker, the far one
  // taller and hazier). haze (0..1) fades everything toward the night sky.
  function mountains(G, p, { seed = 3, layers = 2, top = 0.42, haze = 0 }) {
    if (p <= 0) return;
    const rng = rngOf(seed);
    const fog = (col, extra = 0) => {
      const h2 = Math.min(1, haze + extra);
      return [(col[0] * (1 - h2 * 0.45)) | 0, (col[1] * (1 - h2 * 0.38)) | 0, (col[2] * (1 - h2 * 0.2)) | 0];
    };
    for (let l = 0; l < layers; l++) {
      const near = l === 0, base = G.wl - 1, layerTop = G.wl * (near ? top * 0.6 : top);
      // a handful of peaks with their own height and spread
      const n = 5 + ((rng() * 3) | 0);
      const peaks = Array.from({ length: n }, (_, i) => ({
        x: ((i + 0.3 + rng() * 0.4) / n) * G.cols, h: layerTop * (0.5 + rng() * 0.25), w: G.cols * (0.13 + rng() * 0.09),
      }));
      const heightAt = (c) => {
        let best = 0;
        for (const pk of peaks) {                                    // rounded bell shape: soft summits and shoulders
          const u = Math.min(1, Math.abs(c - pk.x) / pk.w);
          best = Math.max(best, pk.h * (1 + Math.cos(Math.PI * u)) / 2);
        }
        return best * p;
      };
      for (let c = 0; c < G.cols; c++) {
        const hh = heightAt(c), ridge = Math.round(base - hh);
        if (hh < 1) continue;
        const left = heightAt(c - 1), right = heightAt(c + 1);
        const peak = peaks.find((pk) => Math.abs(c - pk.x) < pk.w);
        for (let r = ridge; r < base; r++) {
          const depthInto = r - ridge;
          if (r === ridge) {                                       // ridge line follows the slope, ^ at the summits
            const ch = Math.abs(right - left) < 0.5 ? '_' : hh >= left && hh >= right ? '^' : right > left ? '/' : '\\';
            G.set(c, r, ch, fog(near ? [175, 190, 225] : [140, 152, 190], near ? 0 : 0.2));
            continue;
          }
          // snow on the upper part of each peak, streaky below
          const snowy = peak && depthInto < Math.max(1, hh * 0.22) && hh > layerTop * 0.45;
          if (snowy) G.set(c, r, (c + r) % 3 ? '*' : ':', fog(near ? [185, 200, 230] : [150, 162, 200], near ? 0 : 0.2));
          else G.set(c, r, (c * 7 + r * 3 + l) % 5 ? '.' : ':', fog(near ? [32, 42, 68] : [26, 32, 56], near ? 0 : 0.2));
        }
      }
    }
  }


  // ---- things on (and over) the water ---------------------------------------------------
  // river craft: each { kind, lane (rows below the waterline), speed (cols/s, sign = direction), phase }
  // Painted AFTER the water pass, with put(), so they sit on top of the reflections.
  const CRAFT = {
    express: {                                   // Chao Phraya express boat
      rows: ['  .--[==]--.  ', ' |#:#:#:#:#:|>', ' \\__________/ '],
      col: (ch) => (ch === '#' ? [255, 215, 130] : ch === ':' ? [180, 150, 110] : ch === '>' ? [255, 140, 40] : ch === '_' || ch === '\\' || ch === '/' ? [235, 120, 40] : [225, 230, 240]),
      glow: (ch) => ch === '#',
    },
    longtail: {                                  // long-tail boat with a headlight
      rows: ['    _   ', '~-<====>*'],
      col: (ch) => (ch === '*' ? [255, 250, 220] : ch === '~' || ch === '-' ? [140, 150, 170] : [200, 110, 50]),
      glow: (ch) => ch === '*',
    },
    yakatabune: {                                // Japanese pleasure boat hung with red lanterns
      rows: [' o o o o o ', '[#=#=#=#=#]', ' \\_______/ '],
      col: (ch) => (ch === 'o' ? [255, 70, 50] : ch === '#' ? [255, 210, 140] : ch === '=' ? [160, 90, 60] : [110, 70, 50]),
      glow: (ch) => ch === 'o' || ch === '#',
    },
    mouche: {                                    // bateau-mouche: glass roof, bright cabin
      rows: [' ____________  ', '/############\\>', '\\____________/ '],
      col: (ch) => (ch === '#' ? [255, 245, 215] : ch === '_' ? [150, 185, 220] : [120, 130, 150]),
      glow: (ch) => ch === '#',
    },
  };
  function rivercraft(G, live, on, list) {
    if (on <= 0) return;
    for (const b of list) {
      const spec = CRAFT[b.kind], w = Math.max(...spec.rows.map((s) => s.length));
      const span = G.cols + w * 2, dir = Math.sign(b.speed) || 1;
      let x = ((live * Math.abs(b.speed) + b.phase * span) % span) - w;
      if (dir < 0) x = G.cols - x - w;
      const r0 = G.wl + b.lane, bob = Math.round(Math.sin(live * 2 + b.phase * 9) * 0.4);
      spec.rows.forEach((row, ri) => {
        const s = dir < 0 ? row.split('').reverse().map((ch) => ({ '/': '\\', '\\': '/', '<': '>', '>': '<' }[ch] || ch)).join('') : row;
        for (let k = 0; k < s.length; k++) {
          if (s[k] === ' ') continue;
          G.put(Math.round(x) + k, r0 + ri + bob, s[k], mul(spec.col(s[k]), on), spec.glow(s[k]) && k % 3 === 0 ? 1 : 0);   // every 3rd: no blob
        }
      });
      if (b.kind === 'mouche') {                       // searchlight sweeping the water ahead
        const fx = dir > 0 ? Math.round(x) + w : Math.round(x) - 1;
        for (let k = 1; k <= 10; k++) G.put(fx + dir * k, r0 + 1 + Math.round(k * 0.15), k % 2 ? '-' : '.', mul([255, 250, 220], on * (1 - k / 11)), k < 3 ? 1 : 0);
      }
    }
  }

  // krathongs: little candle-lit floats drifting slowly down the river
  function krathongs(G, live, on, count = 9) {
    if (on <= 0) return;
    for (let k = 0; k < count; k++) {
      const span = G.cols + 6, x = Math.round(((live * (0.8 + (k % 3) * 0.3) + k * (span / count)) % span) - 3);
      const r = G.wl + 2 + ((k * 5) % 7), flick = 0.7 + 0.3 * Math.sin(live * 9 + k * 3);
      G.put(x, r, '(', mul([90, 170, 90], on)); G.put(x + 2, r, ')', mul([90, 170, 90], on));
      G.put(x + 1, r, '*', mul([255, 205, 110], on * flick), 1);
      G.put(x + 1, r - 1, "'", mul([255, 160, 60], on * flick));
    }
  }

  // a light-rail train (Yurikamome) running along a bridge deck
  function bridgeTrain(G, live, on, { deckOffset = 3, speed = 14, cars = 3 } = {}) {
    if (on <= 0) return;
    const car = '[o:o:o]', w = car.length * cars, span = G.cols + w * 2;
    const x = Math.round(((live * speed) % span) - w), r = G.wl - deckOffset - 1;
    for (let k = 0; k < w; k++) {
      const ch = car[k % car.length];
      G.set(x + k, r, ch, ch === 'o' ? mul([255, 225, 150], on) : mul([230, 235, 245], on), ch === 'o' ? 1 : 0);
    }
  }

  // a row of street trees wrapped in lights (Champs-Elysees style)
  function litTrees(G, p, live, { x0 = 0, x1 = 1, color = [255, 60, 60], every = 6 }) {
    if (p <= 0) return;
    for (let c = Math.round(x0 * G.cols); c < x1 * G.cols; c += every) {
      if ((c / G.cols - x0) / (x1 - x0) > p * 1.1) break;
      const base = G.wl - 1;
      G.set(c, base, '|', [90, 70, 55]);
      for (const [dc, dr] of [[-1, -1], [0, -1], [1, -1], [-1, -2], [0, -2], [1, -2], [0, -3]]) {
        const tw = Math.sin(live * 3 + c + dc * 2 + dr) > -0.3;
        G.set(c + dc, base + dr, tw ? '*' : '.', tw ? color : mul(color, 0.4), tw && (dc + dr) % 2 === 0 ? 1 : 0);
      }
    }
  }

  // ---- water: rippling reflection of everything above the waterline ----------------------
  const MIRROR = { '/': '\\', '\\': '/', _: '-', '^': 'v' };
  function water(G, on, live, { texture = true } = {}) {
    if (on <= 0) return;
    const { cols, rows, wl, F } = G, { ch, rgb, glow } = F;
    const tick = (live * 7) | 0;
    for (let r = wl; r < rows; r++) {
      const d = r - wl, sr = wl - 1 - d;
      const amp = 0.5 + d * 0.1;
      const off = Math.round(Math.sin(d * 0.9 - live * 2.2) * amp + Math.sin(d * 0.31 + live * 0.8) * amp * 0.6);
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (ch[i] !== ' ') {                                   // something under the surface: tint it
          const q = rgb[i], k = on * 0.6;
          rgb[i] = [(q[0] * (1 - k) + 14 * k) | 0, (q[1] * (1 - k) + 30 * k) | 0, (q[2] * (1 - k) + 70 * k) | 0];
          glow[i] = 0;
          continue;
        }
        if (sr >= 0) {
          const sc = c + off;
          if (sc >= 0 && sc < cols) {
            const j = sr * cols + sc;
            if (ch[j] !== ' ' && hash(c, r + tick) > 0.2) {
              const q = rgb[j], k = on * Math.max(0.12, 0.45 - d * 0.006);
              ch[i] = MIRROR[ch[j]] || ch[j];
              rgb[i] = [(q[0] * k * 0.8 + 6) | 0, (q[1] * k * 0.85 + 10) | 0, (q[2] * k + 22) | 0];
              glow[i] = glow[j] && d < 5 ? 1 : 0;
              continue;
            }
          }
        }
        if (texture && hash(c * 3, r) < 0.09) {
          const k = on * (0.45 + 0.4 * Math.sin(live * 1.4 + c * 0.7 + r));
          ch[i] = hash(c, r) < 0.5 ? '~' : '-';
          rgb[i] = [(18 * k + 8) | 0, (30 * k + 12) | 0, (70 * k + 22) | 0];
        }
      }
    }
  }

  // ---- fireworks ---------------------------------------------------------------------
  const FW = [[255, 210, 90], [255, 90, 160], [90, 220, 255], [140, 255, 150], [255, 250, 240], [255, 90, 70]];
  // shape outlines for shaped bursts: unit-size points along the outline at parameter t (0..1)
  const SHAPES = {
    heart: (t) => {                                          // classic heart curve, screen y pointing down
      const a = t * TAU, s = Math.sin(a);
      return [(16 * s * s * s) / 17, -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17];
    },
    star: (t) => {                                           // five-point star, tips at radius 1, notches at 0.45
      const a = t * TAU, seg = TAU / 10, i = Math.floor(a / seg), f = (a - i * seg) / seg;
      const r0 = i % 2 ? 0.45 : 1, r1 = i % 2 ? 1 : 0.45, r = r0 + (r1 - r0) * f;
      return [Math.sin(a) * r, -Math.cos(a) * r];
    },
  };
  const SHAPE_COLS = { heart: [[255, 80, 140], [255, 120, 170], [255, 60, 90]], star: [[255, 215, 90], [255, 250, 235], [120, 220, 255]],
    fu: [[255, 205, 80], [255, 70, 50], [255, 230, 150]] };

  // glyph bursts: sample a character's strokes into unit points (screen y down). Cached per glyph.
  const GLYPHS = { fu: '\u798f' };                          // 福 "good fortune"
  const glyphCache = {};
  function glyphPoints(name) {
    if (glyphCache[name]) return glyphCache[name];
    const S = 96, cv = document.createElement('canvas'); cv.width = cv.height = S;
    const g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${S * 0.9}px "Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;
    g.fillText(GLYPHS[name], S / 2, S / 2);
    const d = g.getImageData(0, 0, S, S).data, pts = [];
    for (let y = 0; y < S; y += 4) for (let x = 0; x < S; x += 3) if (d[(y * S + x) * 4 + 3] > 128) pts.push([(x - S / 2) / (S / 2), (y - S / 2) / (S / 2)]);
    return (glyphCache[name] = pts);
  }

  // shapes: which bursts to use — 'ring' (default round burst), 'heart', 'star'
  function fireworks({ shapes = ['ring'], palette = null } = {}) {
    const shells = [], sparks = [];
    let timer = 0;
    return {
      update(dt, active, G) {
        if (active) {
          timer -= dt;
          if (timer <= 0) {
            timer = 0.35 + Math.random() * 0.7;
            const shape = shapes[(Math.random() * shapes.length) | 0], pal = SHAPE_COLS[shape] || palette || FW;
            shells.push({ x: G.cols * (0.12 + Math.random() * 0.76), y: G.wl - 1, vy: -(G.wl * (0.9 + Math.random() * 0.4)),
              stop: G.wl * (GLYPHS[shape] ? 0.36 + Math.random() * 0.08 : 0.12 + Math.random() * 0.35), col: pal[(Math.random() * pal.length) | 0], shape });
          }
        }
        for (let k = shells.length - 1; k >= 0; k--) {
          const s = shells[k];
          s.y += s.vy * dt;
          if (s.y <= s.stop) {                                 // burst
            const outline = SHAPES[s.shape];
            if (GLYPHS[s.shape]) {                               // a character drawn in sparks; it holds still to be read
              const speed = G.wl * 0.32;                         // big enough for the strokes to read
              for (const [ux, uy] of glyphPoints(s.shape)) {
                const v = speed * (0.985 + Math.random() * 0.03);
                sparks.push({ x: s.x, y: s.y, vx: ux * v * G.aspect, vy: uy * v, life: 1, decay: 0.4 + Math.random() * 0.05, col: s.col, shaped: true, glyph: true });
              }
            } else if (outline) {                                       // shaped: every spark at the same speed, so the outline holds
              const n = 70, speed = G.wl * (0.2 + Math.random() * 0.06);
              for (let j = 0; j < n; j++) {
                const [ux, uy] = outline(j / n), v = speed * (0.97 + Math.random() * 0.06);
                sparks.push({ x: s.x, y: s.y, vx: ux * v * G.aspect, vy: uy * v, life: 1, decay: 0.5 + Math.random() * 0.1, col: s.col, shaped: true });
              }
            } else {
              const n = 40 + ((Math.random() * 40) | 0), speed = G.wl * (0.18 + Math.random() * 0.12);
              for (let j = 0; j < n; j++) {
                const a = (j / n) * TAU + Math.random() * 0.2, v = speed * (0.6 + Math.random() * 0.4);
                sparks.push({ x: s.x, y: s.y, vx: Math.cos(a) * v * G.aspect, vy: Math.sin(a) * v, life: 1, decay: 0.55 + Math.random() * 0.35, col: s.col });
              }
            }
            shells.splice(k, 1);
          }
        }
        for (let k = sparks.length - 1; k >= 0; k--) {
          const s = sparks[k];
          s.x += s.vx * dt; s.y += s.vy * dt;
          s.vy += G.wl * (s.shaped ? 0.06 : 0.25) * dt;        // shaped bursts barely sag, so you can read them
          const drag = Math.pow(s.shaped ? 0.965 : 0.985, dt * 60);   // per second, so size doesn't depend on frame rate
          s.vx *= drag; s.vy *= drag;
          s.life -= s.decay * dt;
          if (s.life <= 0) sparks.splice(k, 1);
        }
      },
      paint(G) {
        for (const s of shells) {
          G.set(Math.round(s.x), Math.round(s.y), '|', [255, 230, 180], 1);
          G.set(Math.round(s.x), Math.round(s.y) + 1, '.', [200, 160, 110]);
        }
        for (const s of sparks) {
          if (s.y >= G.wl) continue;
          const l = s.life;
          if (s.glyph) {                                         // solid strokes, glowing only as it bursts
            G.set(Math.round(s.x), Math.round(s.y), l > 0.45 ? '#' : l > 0.2 ? '+' : '.', mul(s.col, 0.3 + 0.7 * l), l > 0.92 ? 1 : 0);
            continue;
          }
          G.set(Math.round(s.x), Math.round(s.y), l > 0.7 ? '*' : l > 0.35 ? '+' : '.', mul(s.col, 0.25 + 0.75 * l), l > 0.55 ? 1 : 0);
        }
      },
      clear() { shells.length = 0; sparks.length = 0; },
    };
  }


  // shooting stars: a bright head with a '/' trail, streaking down-left across the sky
  function shootingStars() {
    const list = [];
    let timer = 1.2;
    return {
      update(dt, active, G) {
        if (active && (timer -= dt) <= 0) {
          timer = 1.8 + Math.random() * 3;
          const v = 22 + Math.random() * 14;
          list.push({ x: G.cols * (0.35 + Math.random() * 0.6), y: G.wl * (0.04 + Math.random() * 0.3), vx: -v, vy: (v / G.aspect) * 0.75, life: 1 });
        }
        for (let k = list.length - 1; k >= 0; k--) {
          const s = list[k];
          s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt * 1.1;
          if (s.life <= 0 || s.x < -6) list.splice(k, 1);
        }
      },
      paint(G) {
        for (const s of list) {
          const hx = Math.round(s.x), hy = Math.round(s.y);
          G.set(hx, hy, '*', mul([255, 255, 255], s.life), 1);
          for (let j = 1; j <= 4; j++) G.set(hx + j, hy - Math.round((j * s.vy) / -s.vx), '/', mul([210, 225, 255], s.life * (1 - j / 5)));
        }
      },
    };
  }


  return { rivercraft, krathongs, bridgeTrain, litTrees, streetLanterns, atDepth, hutongs, palaceHalls, trees, highway, apartments, lanternGarland, skyLanterns, mountains, shootingStars, chineseGate, templeOfHeaven, modernTower, hillTower, koreanGate, rainbowFountain, eiffel, triumphArch, basilica, archBridge, grid, span, line, stars, moon, skyline, mountain, skytree, tokyoTower, prang, crownTower, cutTower,
    suspension, cableStayed, water, fireworks, hue, NEON };
})();

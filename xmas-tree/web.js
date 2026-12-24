// Browser-only drawing helpers shared by index.html and scroll.html.
// They draw onto the page's globals: ctx, W, Hh, dpr, fs, cw, lh, ox, L, sceneH, msg, MSG, FROM.
const MONO = '"JetBrains Mono", Menlo, Consolas, monospace';
const THAI = '"Noto Sans Thai", "Sukhumvit Set", Thonburi, Tahoma, sans-serif';
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);

// ---- message: sample the text into small letters that fly in like snow ----
function buildMessage(w, h, oy) {
  w = Math.floor(w); h = Math.floor(h);              // canvas sizes are whole pixels; keep indexing in step
  const s = document.createElement('canvas'); s.width = w; s.height = h;
  const sc = s.getContext('2d');
  sc.fillStyle = '#fff'; sc.textAlign = 'center'; sc.textBaseline = 'middle';
  // English in a heavy, wide face (thick strokes survive being turned into snow); Thai in Noto Sans Thai
  const LATIN = '900 {S}px "Arial Black", "Helvetica Neue", Arial, sans-serif', THAIF = `bold {S}px ${THAI}`;
  const face = (txt, size) => (/^[\x00-\x7F]*$/.test(txt) ? LATIN : THAIF).replace('{S}', size.toFixed(1));
  const fit = (txt, maxW, maxH, spacing) => {
    sc.font = face(txt, 100); sc.letterSpacing = `${spacing * 100}px`;
    return Math.min(maxH, (100 * maxW) / sc.measureText(txt).width);
  };
  // For all-caps English, keep only the cap-height band: round letters (C, S, O) overshoot the
  // baseline slightly, and that sliver became a stray row of snow under them (like a cedilla).
  const bands = [];
  const line = (txt, maxW, maxH, y) => {
    const f = fit(txt, maxW, maxH, 0.08);
    sc.font = face(txt, f); sc.letterSpacing = `${(f * 0.08).toFixed(1)}px`;   // a little air between letters
    sc.fillText(txt, w / 2, y);
    const m = sc.measureText('H');
    bands.push({ clip: /^[A-Z0-9 !.,'&-]*$/.test(txt), y, lo: y - m.actualBoundingBoxAscent, hi: y + m.actualBoundingBoxDescent });
    return f;
  };
  // each row belongs to the NEAREST line only (wide screens make big letters, and a fixed zone
  // around line 1 used to reach into line 2 and cut off its top half)
  const outsideCaps = (cy) => {
    const b = bands.reduce((best, x) => (Math.abs(x.y - cy) < Math.abs(best.y - cy) ? x : best));
    return b.clip && (cy < b.lo || cy > b.hi);
  };
  const f1 = line(MSG, w * 0.92, h * 0.4, h * 0.3);
  const f2 = line(FROM, w * 0.6, h * 0.36, h * 0.74);
  sc.letterSpacing = '0px';
  const data = sc.getImageData(0, 0, w, h).data;

  // small particles (about 11 per letter height on the smaller line) so the letter shapes come through
  const ff = Math.max(2.6, Math.min(f1, f2) / 11), font = `bold ${ff}px ${MONO}`;
  sc.font = font;
  const fcw = sc.measureText('M').width, flh = ff * 1.05;
  const parts = [];
  for (let y = 0; y + flh / 2 < h; y += flh) {
    for (let x = 0; x + fcw / 2 < w; x += fcw) {
      // sample a 3x3 grid inside the cell, not just its centre: thin strokes (the bars of an E)
      // fall between centres and used to vanish, leaving letters looking broken
      let hits = 0;
      for (const fy of [0.2, 0.5, 0.8]) for (const fx of [0.2, 0.5, 0.8]) {
        if (data[(((y + flh * fy) | 0) * w + ((x + fcw * fx) | 0)) * 4 + 3] >= 100) hits++;   // out of range -> undefined -> no hit
      }
      if (hits < 5 || outsideCaps(y + flh / 2)) continue; // mostly inside a stroke, and within the cap height
      const gold = y > h * 0.52;
      parts.push({
        tx: x, ty: y + oy, ch: gold ? '@' : '#',           // one solid glyph per line reads as clean pixels
        col: gold ? `hsl(44,95%,${62 + Math.random() * 10}%)` : `hsl(45,30%,${78 + Math.random() * 17}%)`, gold,
        sx: Math.random() * w, sy: Math.random() * sceneH * 0.9,
        delay: (x / w) * 1.1 + Math.random() * 0.5,
      });
    }
  }
  // the finished message, baked once with glow
  const baked = document.createElement('canvas');
  baked.width = w * dpr; baked.height = Hh * dpr;
  const bc = baked.getContext('2d'); bc.scale(dpr, dpr);
  bc.font = font; bc.textBaseline = 'top';
  for (const p of parts) {                               // a soft but tight glow keeps the letters crisp
    bc.shadowBlur = ff * 0.6;
    bc.fillStyle = bc.shadowColor = p.col; bc.fillText(p.ch, p.tx, p.ty);
  }
  return { parts, baked, font, ff, end: PHASES.message[0] + 1.6 + 1.8 };
}

function drawMessage(t) {
  const M0 = PHASES.message[0];
  if (t < M0) return;
  if (t > msg.end) {
    ctx.globalAlpha = 0.88 + 0.12 * Math.sin(t * 2);
    ctx.drawImage(msg.baked, 0, 0, W, Hh);
    ctx.globalAlpha = 1;
    return;
  }
  ctx.font = msg.font; ctx.textBaseline = 'top';
  for (const p of msg.parts) {
    const k = clamp01((t - M0 - p.delay) / 1.8);
    if (k <= 0) continue;
    const e = easeInOut(k), wob = (1 - e) * 10;
    const x = p.sx + (p.tx - p.sx) * e + Math.sin(t * 3 + p.delay * 9) * wob;
    const y = p.sy + (p.ty - p.sy) * e;
    if (k < 1) { ctx.fillStyle = `rgba(220,230,255,${0.35 + 0.65 * e})`; ctx.fillText('*', x, y); }
    else { ctx.fillStyle = p.col; ctx.fillText(p.ch, x, y); }
  }
}

// paint something once into an offscreen canvas (gradients are too slow to fill every frame)
function layer(w, h, paint) {
  const c = document.createElement('canvas'); c.width = Math.ceil(w * dpr); c.height = Math.ceil(h * dpr);
  const x = c.getContext('2d'); x.scale(dpr, dpr); paint(x); return c;
}

// soft glow dots, one per colour (quantised), drawn once and reused every frame
const BLOOM_R = 2.2, bloomCache = new Map();
function bloomDot(c) {
  const r = c[0] >> 5, g = c[1] >> 5, b = c[2] >> 5, key = (r << 6) | (g << 3) | b;
  let img = bloomCache.get(key);
  if (!img) {
    img = document.createElement('canvas'); img.width = img.height = 32;
    const x = img.getContext('2d'), grad = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    const col = `${(r << 5) + 16},${(g << 5) + 16},${(b << 5) + 16}`;
    grad.addColorStop(0, `rgba(${col},0.32)`); grad.addColorStop(0.4, `rgba(${col},0.12)`); grad.addColorStop(1, `rgba(${col},0)`);
    x.fillStyle = grad; x.fillRect(0, 0, 32, 32);
    bloomCache.set(key, img);
  }
  return img;
}

// ---- the star: a faceted 5-point star drawn on a grid twice as fine as the tree,
//      with lens-flare streaks, diagonal rays and a few bokeh orbs around it ----
const STAR_IN = 0.42;                                 // inner / outer radius
const SEG = (Math.PI * 2) / 5;
function starEdge(theta, R) {                         // distance to the star outline along angle theta
  const m = Math.round(theta / SEG), side = Math.sign(theta - m * SEG) || 1;
  const at = m * SEG, ai = at + (side * SEG) / 2;
  const p1x = R * Math.sin(at), p1y = -R * Math.cos(at);
  const p2x = R * STAR_IN * Math.sin(ai), p2y = -R * STAR_IN * Math.cos(ai);
  const ex = p2x - p1x, ey = p2y - p1y, ux = Math.sin(theta), uy = -Math.cos(theta);
  return { r: (p1x * ey - p1y * ex) / (ux * ey - uy * ex), m, side };
}

function drawStar(t, live = t) {
  const [a0, a1] = PHASES.star, on = clamp01((t - a0) / (a1 - a0));
  if (on <= 0) return;
  const grow = 1 - (1 - on) ** 3;                     // ease out
  const flare = clamp01((t - a0 - 0.6) / 2.5);        // streaks stretch out after the star appears
  const cx0 = ox + L.cx * cw + cw / 2, cy0 = (L.top + STAR_Y * L.H) * lh + lh / 2;
  const R = 0.105 * L.H * lh * grow;                  // star radius in px
  const fcw = cw * 0.42, flh = lh * 0.42, sfs = fs * 0.46;
  const th = 0.55 * Math.sin(live * 0.7), cs = Math.cos(th), sn = Math.sin(th);
  const face = cs >= 0 ? 1 : -1, acs = Math.max(0.12, Math.abs(cs));

  // lens flare: long thin vertical streak + dotted horizontal line
  if (flare > 0) {
    ctx.globalCompositeOperation = 'lighter';
    const Lv = R * (1.4 + 2.2 * flare), Lh = R * (1.6 + 2.6 * flare);
    let g = ctx.createLinearGradient(0, cy0 - Lv, 0, cy0 + Lv);
    g.addColorStop(0, 'rgba(255,220,150,0)'); g.addColorStop(0.5, `rgba(255,235,190,${0.75 * flare})`); g.addColorStop(1, 'rgba(255,220,150,0)');
    ctx.fillStyle = g; ctx.fillRect(cx0 - 0.6, cy0 - Lv, 1.2, Lv * 2);
    ctx.font = `${sfs}px ${MONO}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    for (let x = -Lh; x <= Lh; x += fcw) {
      const k = 1 - Math.abs(x) / Lh;
      ctx.fillStyle = `rgba(255,190,90,${0.55 * k * flare})`;
      ctx.fillText('-', cx0 + x, cy0);
    }
    // diagonal rays made of / and \ — two parallel strands each
    ctx.font = `bold ${sfs}px ${MONO}`;
    for (const [ang, chr] of [[-0.75, '\\'], [0.75, '/'], [Math.PI - 0.75, '\\'], [Math.PI + 0.75, '/']]) {
      const dx = Math.sin(ang), dy = -Math.cos(ang), len = R * (0.3 + 0.45 * flare);
      for (const off of [-1, 1]) {
        for (let d = R * 0.8; d < R * 0.8 + len; d += flh * 0.9) {
          const k = 1 - (d - R * 0.8) / len;
          ctx.fillStyle = `rgba(240,175,70,${0.75 * k * flare})`;
          ctx.fillText(chr, cx0 + dx * d - dy * off * fcw * 0.9, cy0 + dy * d + dx * off * fcw * 0.9);
        }
      }
    }
    // bokeh orbs drifting around the star
    for (let j = 0; j < 5; j++) {
      const a = live * 0.25 + (j * Math.PI * 2) / 5 + j, rad = R * (1.7 + 0.5 * Math.sin(live * 0.6 + j));
      const tw = 0.5 + 0.5 * Math.sin(live * 2 + j * 1.7), s = fs * (1.4 + tw);
      ctx.globalAlpha = flare * (0.4 + 0.6 * tw);
      ctx.drawImage(bloomDot([255, 235, 200]), cx0 + Math.cos(a) * rad - s, cy0 + Math.sin(a) * rad * 0.8 - s, s * 2, s * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  if (R < 1) return;

  // star body: rasterise the outline on the fine grid; each arm has a lit and a shaded facet
  ctx.font = `bold ${sfs}px ${MONO}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  const LXs = -0.45, LYs = -0.45, LZs = 0.77;
  const cells = [];
  for (let fy = -R; fy <= R; fy += flh) {
    for (let fx = -R * acs; fx <= R * acs; fx += fcw) {
      const lx = fx / acs, d = Math.hypot(lx, fy);
      if (d > R) continue;
      const theta = Math.atan2(lx, -fy), e = starEdge(theta, R);
      if (d > e.r) continue;
      const am = e.m * SEG;                                        // facet normal, then rotate with the sway
      const nx0 = Math.cos(am) * e.side * 0.85 * face + Math.sin(am) * 0.2;
      const ny0 = Math.sin(am) * e.side * 0.85 * face - Math.cos(am) * 0.2;
      const nz0 = 0.5 * face;
      const nx = nx0 * cs - nz0 * sn, nz = nx0 * sn + nz0 * cs;
      const dif = Math.max(0, (nx * LXs + ny0 * LYs + nz * LZs) / Math.hypot(nx, ny0, nz));
      const b = Math.min(1, (0.15 + 0.95 * dif) * (0.85 + 0.25 * (1 - d / e.r)) + 0.06 * Math.sin(live * 3 + d * 0.3));
      cells.push(fx, fy, b);
    }
  }
  for (let i = 0; i < cells.length; i += 3) {
    const b = cells[i + 2];
    ctx.fillStyle = `rgb(${(205 + 50 * b) | 0},${(100 + 135 * b * b) | 0},${(15 + 120 * b * b * b) | 0})`;
    ctx.fillText(b > 0.72 ? '@' : b > 0.5 ? '#' : b > 0.35 ? '%' : '+', cx0 + cells[i], cy0 + cells[i + 1]);
  }
  // a little bloom over the bright facets
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5;
  const s = R * 1.5;
  ctx.drawImage(bloomDot([255, 210, 120]), cx0 - s, cy0 - s, s * 2, s * 2);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
}

// draw a character grid (default: the page's main grid F) — colour-grouped text, then the
// glowing cells with a soft bloom. m gives that grid's metrics; cells holding City.BLANK
// (an invisible "occupied" marker) are skipped.
function drawGrid(G = F, m = { fs, cw, lh, ox, bloom: 1 }) {
  const NB = '\u00a0';
  ctx.font = `bold ${m.fs}px ${MONO}`; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
  const { cols, ch, rgb, glow } = G;
  const buckets = new Map();
  for (let i = 0; i < ch.length; i++) {
    if (ch[i] === ' ' || ch[i] === NB || glow[i]) continue;
    const c = rgb[i], q = (v) => Math.min(31, Math.max(0, v >> 3));      // 5 bits per channel, clamped
    const key = (q(c[0]) << 10) | (q(c[1]) << 5) | q(c[2]);
    let list = buckets.get(key);
    if (!list) buckets.set(key, (list = []));
    list.push(i);
  }
  for (const [key, list] of buckets) {
    ctx.fillStyle = `rgb(${(key >> 10) << 3},${((key >> 5) & 31) << 3},${(key & 31) << 3})`;
    for (const i of list) ctx.fillText(ch[i], m.ox + (i % cols) * m.cw, ((i / cols) | 0) * m.lh);
  }
  const bloom = m.bloom ?? 1;
  ctx.shadowBlur = m.fs * 0.9 * bloom;
  for (let i = 0; i < ch.length; i++) {
    if (!glow[i] || ch[i] === ' ' || ch[i] === NB) continue;
    const c = `rgb(${rgb[i][0]},${rgb[i][1]},${rgb[i][2]})`;
    ctx.fillStyle = ctx.shadowColor = c;
    ctx.fillText(ch[i], m.ox + (i % cols) * m.cw, ((i / cols) | 0) * m.lh);
  }
  ctx.shadowBlur = 0;
  ctx.globalCompositeOperation = 'lighter';
  const half = BLOOM_R * m.fs * bloom;
  for (let i = 0; i < ch.length; i++) {
    if (!glow[i] || ch[i] === ' ' || ch[i] === NB) continue;
    ctx.drawImage(bloomDot(rgb[i]), m.ox + (i % cols) * m.cw + m.cw / 2 - half, ((i / cols) | 0) * m.lh + m.lh / 2 - half, half * 2, half * 2);
  }
  ctx.globalCompositeOperation = 'source-over';
}

// Shared core for the browser and terminal versions.
// Every point in the scene has a time t0 when it appears, so the tree
// builds itself up in step with the code being "typed" in the editor.
(function (root) {
  const TAU = Math.PI * 2;
  const ROT_SPEED = 0.55;            // rad/s
  const RAMP = '.:+*x#%%';           // dark -> bright (heavy glyphs read as solid)
  const GROUND = 1.14;               // world y of the floor (0 = tree top)
  const STAR_Y = -0.09;

  // [start, end] in seconds for each part of the show
  const PHASES = {
    trunk: [1.0, 2.0],
    needles: [2.0, 7.5],
    snow: [6.5, 8.0],
    garland: [8.0, 9.5],
    ornaments: [9.5, 11.5],
    lights: [11.5, 13.5],
    star: [13.0, 14.5],
    gifts: [15.0, 18.0],
    santa: [17.5, 24.0],
    message: [25.0, 28.5],
  };

  function mulberry32(seed) {
    let a = seed | 0;
    return function rng() {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // tree radius at height h (0 = top, 1 = bottom), with layered tiers
  const radiusAt = (h) => (0.03 + 0.4 * h) * (0.8 + 0.28 * ((h * 6.5) % 1));

  function buildScene(seed = 2026) {
    const rng = mulberry32(seed);
    const pts = [];
    const win = (name) => PHASES[name];
    const add = (kind, x, y, z, n, t0, extra) =>
      pts.push(Object.assign({ kind, x, y, z, nx: n[0], ny: n[1], nz: n[2], t0 }, extra));
    const radial = (a) => [Math.cos(a), -0.35, Math.sin(a)];

    // --- trunk: a pole that grows up from the ground
    let [a0, a1] = win('trunk');
    for (let i = 0; i < 500; i++) {
      const y = 0.08 + rng() * (GROUND - 0.08), a = rng() * TAU, r = 0.025 + 0.035 * y;
      add('trunk', Math.cos(a) * r, y, Math.sin(a) * r, radial(a),
        a0 + (a1 - a0) * (1 - y / GROUND), { bark: 0.5 + 0.5 * rng() });
    }

    // --- needles: a layered cone, bottom layers first
    [a0, a1] = win('needles');
    for (let i = 0; i < 14000; i++) {
      const h = Math.sqrt(rng()), a = rng() * TAU;
      const rr = Math.sqrt(0.45 + 0.55 * rng()), r = radiusAt(h) * rr;  // rr: 1 = branch tip
      const bark = 0.7 + 0.3 * Math.sin(h * 90 + a * 3);
      add('leaf', Math.cos(a) * r, h, Math.sin(a) * r, radial(a),
        a0 + (a1 - a0) * ((1 - h) * 0.85 + rng() * 0.15), { bark, rr, tint: rng() });
    }

    // --- snow settles on the branch tips
    [a0, a1] = win('snow');
    for (let i = 0; i < 450; i++) {
      const h = 0.05 + 0.95 * Math.sqrt(rng()), a = rng() * TAU;
      const r = radiusAt(h) * (0.9 + 0.12 * rng());
      add('snow', Math.cos(a) * r, h - 0.01, Math.sin(a) * r, radial(a), a0 + (a1 - a0) * rng());
    }

    // --- garland: red and gold strands draped around the tree
    [a0, a1] = win('garland');
    for (let k = 0; k < 4; k++) {
      const yk = 0.25 + k * 0.19;
      for (let i = 0; i < 260; i++) {
        const a = (i / 260) * TAU, y = yk + (0.035 * (1 - Math.cos(a * 5))) / 2;
        const r = (0.03 + 0.4 * y) * 1.02;
        add('garland', Math.cos(a) * r, y, Math.sin(a) * r, radial(a),
          a0 + (a1 - a0) * (k / 4 + i / 1040), { gold: (i >> 2) % 2 === 0 });
      }
    }

    // --- ornaments: shiny balls in red, gold and silver
    [a0, a1] = win('ornaments');
    const BALL = [[215, 45, 55], [215, 45, 55], [235, 185, 70], [200, 205, 220]];
    for (let i = 0; i < 34; i++) {
      const h = 0.12 + 0.85 * rng(), a = rng() * TAU, r = radiusAt(h) + 0.02;
      const size = 0.018 + 0.012 * rng(), col = BALL[(rng() * BALL.length) | 0];
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r, t0 = a0 + ((a1 - a0) * i) / 34;
      for (let j = 0; j < 70; j++) {
        const u = rng() * 2 - 1, v = rng() * TAU, s = Math.sqrt(1 - u * u);
        const n = [s * Math.cos(v), u, s * Math.sin(v)];
        add('ball', cx + n[0] * size, h + n[1] * size, cz + n[2] * size, n, t0, { col });
      }
    }

    // --- lights: 170 warm bulbs spiralling up, switched on one by one
    [a0, a1] = win('lights');
    const BULB = [[255, 210, 110], [255, 245, 215], [255, 160, 70], [255, 95, 95]];
    for (let i = 0; i < 170; i++) {
      const h = 0.05 + (0.93 * (i + rng())) / 170, a = h * TAU * 8 + rng() * 0.5;
      const r = radiusAt(h) + 0.015;
      add('light', Math.cos(a) * r, h, Math.sin(a) * r, radial(a), a0 + (a1 - a0) * (1 - i / 170),
        { col: BULB[i % 4], phase: rng() * TAU, speed: 1.2 + rng() * 2.8 });
    }

    // --- star on top: a faceted 5-point star, grown from the centre
    [a0, a1] = win('star');
    const R = 0.1, T = 0.035, seg = TAU / 5;
    for (let i = 0; i < 2600; i++) {
      const d = R * Math.sqrt(rng()), ang = rng() * TAU;
      const k = Math.abs((ang % seg) / seg - 0.5) * 2;        // 1 at an arm tip
      const rr = R * (0.4 + 0.6 * k * k);
      if (d > rr) continue;
      const ac = Math.round(ang / seg) * seg, side = Math.sign(Math.sin(ang - ac)) || 1;
      const face = rng() < 0.5 ? 1 : -1;
      const n = [Math.cos(ac) * side * 0.55 + Math.sin(ac) * 0.2,
        Math.sin(ac) * side * 0.55 - Math.cos(ac) * 0.2, face * 0.8];
      add('star', d * Math.sin(ang), STAR_Y - d * Math.cos(ang), face * T * (1 - d / rr), n,
        a0 + (a1 - a0) * ((0.8 * d) / R + 0.2 * rng()));
    }

    // --- gifts: wrapped boxes dropped around the trunk
    [a0, a1] = win('gifts');
    const boxes = [
      [0.4, 0.42, 0.11, 0.09, 0.1, [205, 40, 50]],
      [1.7, 0.45, 0.14, 0.11, 0.11, [60, 90, 220]],
      [2.9, 0.36, 0.09, 0.07, 0.09, [40, 150, 90]],
      [4.1, 0.46, 0.12, 0.1, 0.1, [170, 50, 150]],
      [5.2, 0.39, 0.1, 0.13, 0.1, [205, 40, 50]],
    ];
    boxes.forEach(([ang, dist, w, h, d, col], b) => {
      const t0 = a0 + ((a1 - a0) * b) / boxes.length;
      const bx = Math.cos(ang) * dist, bz = Math.sin(ang) * dist, c = Math.cos(ang), s = Math.sin(ang);
      const faces = [[1, 0, 0, h * d], [-1, 0, 0, h * d], [0, 0, 1, w * h], [0, 0, -1, w * h], [0, -1, 0, w * d]];
      const total = faces.reduce((sum, f) => sum + f[3], 0);
      for (let k = 0; k < 16000 * total; k++) {
        let pick = rng() * total, f = faces[0];
        for (const F of faces) if ((pick -= F[3]) <= 0) { f = F; break; }
        const [fx, fy, fz] = f;
        let lx = (rng() - 0.5) * w, ly = -rng() * h, lz = (rng() - 0.5) * d;
        if (fx) lx = (fx * w) / 2;
        if (fz) lz = (fz * d) / 2;
        if (fy) ly = -h;
        const ribbon = Math.abs(lx) < w * 0.07 || Math.abs(lz) < d * 0.07;
        add('gift', bx + lx * c - lz * s, GROUND + ly, bz + lx * s + lz * c,
          [fx * c - fz * s, fy, fx * s + fz * c], t0, { col: ribbon ? [235, 190, 80] : col, ribbon });
      }
    });

    return { pts, lightsTotal: 170 };
  }


  // ---------------------------------------------------------------------------
  // City diorama for the scroll page: landmarks that rise around the tree on a
  // round snowy plinth, all on the same turntable. Only scroll.html uses it.
  const CITY = {
    tower: [25.0, 28.5],   // pixel-cut skyscraper, floor by floor
    prang: [27.0, 30.5],   // white temple spire with porcelain dots
    swing: [29.5, 31.5],   // red giant swing
    tuktuk: [31.0, 32.0],  // drops in
  };
  const PLINTH_H = 0.28;

  // kind: 'bangkok' (tower, prang, giant swing, tuk-tuk), 'tokyo' (Skytree, Tokyo Tower, torii, lanterns)
  //       'paris' (Eiffel Tower, Arc de Triomphe, domed basilica, street lamps),
  //       'beijing' (Temple of Heaven, Tiananmen-style gate, pagoda, red lanterns)
  //       or 'seoul' (N Seoul Tower on Namsan, Lotte World Tower, Namdaemun, lotus lanterns)
  function buildCity(seed = 11, kind = 'bangkok') {
    const rng = mulberry32(seed), pts = [];
    const add = (kind, x, y, z, n, t0, extra) =>
      pts.push(Object.assign({ kind, x, y, z, nx: n[0], ny: n[1], nz: n[2], t0 }, extra));

    // sample points over a box's visible faces; paint() picks a colour (or null = hole)
    function box(bx, bz, w, d, yTop, yBot, density, when, paint, extra = {}) {
      const h = yBot - yTop;
      const faces = [[1, 0, 0, h * d], [-1, 0, 0, h * d], [0, 0, 1, w * h], [0, 0, -1, w * h], [0, -1, 0, w * d]];
      const total = faces.reduce((sum, f) => sum + f[3], 0);
      for (let k = 0; k < density * total; k++) {
        let pick = rng() * total, f = faces[0];
        for (const F of faces) if ((pick -= F[3]) <= 0) { f = F; break; }
        const [fx, fy, fz] = f;
        let lx = (rng() - 0.5) * w, y = yTop + rng() * h, lz = (rng() - 0.5) * d;
        if (fx) lx = (fx * w) / 2;
        if (fz) lz = (fz * d) / 2;
        if (fy) y = yTop;
        const look = paint(lx, y, lz, f);
        if (look) add('bld', bx + lx, y, bz + lz, [fx, fy, fz], when(y), Object.assign({}, extra, look));
      }
    }
    const rising = ([a0, a1], yTop) => (y) => a0 + (a1 - a0) * (GROUND - y) / (GROUND - yTop);

    // snowy plinth: the round slab everything stands on (always there)
    for (let i = 0; i < 12000; i++) {
      const v = rng(), y = GROUND + v * PLINTH_H, r = 1.0 - v * 0.25, a = rng() * TAU;
      add('plinth', Math.cos(a) * r, y, Math.sin(a) * r, [Math.cos(a), 0.2, Math.sin(a)], 0, { v });
    }

    // helpers for round and flared shapes
    const ring = (n, cx0, cz0, r0, r1, y0, y1, when, col, extra = {}) => {   // cone/cylinder side from (r0,y0) to (r1,y1)
      for (let i = 0; i < n; i++) {
        const v = rng(), a = rng() * TAU, r = r0 + (r1 - r0) * v, y = y0 + (y1 - y0) * v;
        const slope = (r0 - r1) / Math.max(0.001, Math.abs(y1 - y0));
        add('bld', cx0 + Math.cos(a) * r, y, cz0 + Math.sin(a) * r, [Math.cos(a), -slope, Math.sin(a)], when(y), Object.assign({ col: typeof col === 'function' ? col(v, a) : col }, extra));
      }
    };
    const roofSlab = (bx, bz, w, d, y, th, flare, when, col) => {             // a thin, wide roof that flares at the edges
      box(bx, bz, w, d, y - th, y, 12000, when, (lx, yy, lz) => {
        const edge = Math.max(Math.abs(lx) / (w / 2), Math.abs(lz) / (d / 2));
        return { col: edge > 0.85 && yy < y - th * 0.5 ? [Math.min(255, col[0] + 30), Math.min(255, col[1] + 30), Math.min(255, col[2] + 30)] : col };
      });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {                    // upturned corners
        box(bx + sx * w / 2, bz + sz * d / 2, 0.02, 0.02, y - th - flare, y - th, 14000, when, () => ({ col }));
      }
    };

    if (kind === 'beijing') {
      // --- temple of heaven: white terraces, red round hall, three blue conical roofs, gold finial
      const [h0, h1] = CITY.tower, hx = -0.5, hz = -0.35, th = rising(CITY.tower, GROUND - 0.75);
      const WH = [235, 232, 225], BLUE = [70, 115, 205], RED = [200, 45, 40], GOLD = [240, 190, 70];
      [[0.27, 0], [0.23, 0.04], [0.19, 0.08]].forEach(([r, dy]) => {
        ring(900, hx, hz, r, r, GROUND - dy, GROUND - dy - 0.04, th, WH);
        ring(500, hx, hz, 0, r, GROUND - dy - 0.04, GROUND - dy - 0.04, th, WH);   // terrace top
      });
      let yy = GROUND - 0.12;
      [[0.13, 0.17, 0.09], [0.11, 0.13, 0.08], [0.085, 0.1, 0.12]].forEach(([rWall, rRoof, hRoof], i) => {
        ring(700, hx, hz, rWall, rWall, yy, yy - 0.07, th, (v) => (v > 0.8 ? GOLD : RED));                // round wall
        yy -= 0.07;
        ring(1500, hx, hz, rRoof, i === 2 ? 0.01 : rRoof * 0.55, yy, yy - hRoof, th, BLUE);               // blue cone roof
        yy -= hRoof * 0.75;
      });
      ring(200, hx, hz, 0.015, 0.002, yy, yy - 0.08, th, GOLD);
      // --- tiananmen-style gate: red wall with arches, yellow double roof
      const gt = rising(CITY.prang, GROUND - 0.4);
      box(0.58, -0.25, 0.4, 0.14, GROUND - 0.15, GROUND, 9000, gt, (lx, y, lz, [fx, , fz]) => {
        if (fz && y > GROUND - 0.09 && [-0.12, 0, 0.12].some((ax) => Math.abs(lx - ax) < 0.025)) return null;   // three gateways
        return { col: RED };
      });
      box(0.58, -0.25, 0.42, 0.16, GROUND - 0.165, GROUND - 0.15, 9000, gt, () => ({ col: WH }));            // white parapet
      box(0.58, -0.25, 0.3, 0.1, GROUND - 0.25, GROUND - 0.165, 9000, gt, (lx) => ({ col: Math.abs(lx) % 0.06 < 0.012 ? RED : [150, 30, 30] }));
      roofSlab(0.58, -0.25, 0.4, 0.16, GROUND - 0.25, 0.025, 0.02, gt, [240, 185, 50]);
      box(0.58, -0.25, 0.24, 0.08, GROUND - 0.31, GROUND - 0.275, 9000, gt, () => ({ col: [150, 30, 30] }));
      roofSlab(0.58, -0.25, 0.32, 0.12, GROUND - 0.31, 0.025, 0.02, gt, [240, 185, 50]);
      // --- small three-tier pagoda
      const pg = rising(CITY.swing, GROUND - 0.5);
      [[0.14, 0], [0.11, 0.13], [0.08, 0.25]].forEach(([w, dy]) => {
        box(0.12, 0.62, w * 0.7, w * 0.7, GROUND - dy - 0.1, GROUND - dy, 9000, pg, () => ({ col: [170, 40, 35] }));
        roofSlab(0.12, 0.62, w * 1.25, w * 1.25, GROUND - dy - 0.1, 0.02, 0.02, pg, [60, 110, 90]);
      });
      box(0.12, 0.62, 0.012, 0.012, GROUND - 0.48, GROUND - 0.37, 14000, pg, () => ({ col: GOLD }));
      // --- red lanterns on posts, dropped in
      const lt = () => CITY.tuktuk[0], drop = { drop: true };
      for (const [lx, lz] of [[-0.6, 0.42], [-0.42, 0.56]]) {
        box(lx, lz, 0.014, 0.014, GROUND - 0.16, GROUND, 14000, lt, () => ({ col: [70, 40, 30] }), drop);
        box(lx, lz, 0.07, 0.06, GROUND - 0.25, GROUND - 0.16, 14000, lt, () => ({ col: [255, 70, 50], lit: true }), drop);
      }
      return pts;
    }

    if (kind === 'seoul') {
      // --- n seoul tower on its hill: a slender white shaft with a glowing pod
      const nt = rising(CITY.tower, GROUND - 1.25), nx = -0.5, nz = -0.35;
      ring(2200, nx, nz, 0.26, 0.04, GROUND, GROUND - 0.14, nt, [45, 85, 60]);            // Namsan hill
      ring(1800, nx, nz, 0.03, 0.022, GROUND - 0.14, GROUND - 0.95, nt, [215, 225, 245]);
      ring(1200, nx, nz, 0.075, 0.075, GROUND - 0.85, GROUND - 0.95, nt, (v) => (v > 0.4 && v < 0.6 ? [255, 250, 240] : [190, 210, 250]));
      ring(500, nx, nz, 0.01, 0.003, GROUND - 0.95, GROUND - 1.25, nt, [230, 235, 255]);
      // --- lotte world tower: tall tapering glass spire
      const [l0, l1] = CITY.prang, LH = 1.9, lx = 0.58, lz = -0.28;
      for (let i = 0; i < 8000; i++) {
        const v = rng(), s = 0.11 * (1 - v) ** 0.9 + 0.006;
        const face = (rng() * 4) | 0, u = (rng() * 2 - 1) * s;
        const [px, pz, n] = [[s, u, [1, -0.1, 0]], [-s, u, [-1, -0.1, 0]], [u, s, [0, -0.1, 1]], [u, -s, [0, -0.1, -1]]][face];
        if (v > 0.86 && Math.abs(Math.abs(u) - s) > 0.008) continue;                          // open lattice crown
        const seam = Math.abs(u) < 0.006;                                                        // light seam up each face
        add('bld', lx + px, GROUND - v * LH, lz + pz, n, l0 + (l1 - l0) * v, { col: seam ? [240, 245, 255] : [165, 185, 220] });
      }
      // --- namdaemun gate: stone base with an arch, wooden pavilion, two flared tiled roofs
      const ng = rising(CITY.swing, GROUND - 0.36), TILE = [70, 85, 80];
      box(0.12, 0.62, 0.32, 0.13, GROUND - 0.12, GROUND, 9000, ng, (x0, y, z0, [fx, , fz]) => {
        if (fz && Math.abs(x0) < 0.04 && y > GROUND - 0.08) return null;
        return { col: [175, 170, 160] };
      });
      box(0.12, 0.62, 0.24, 0.09, GROUND - 0.19, GROUND - 0.12, 9000, ng, (x0) => ({ col: Math.abs(x0) % 0.05 < 0.01 ? [170, 50, 40] : [120, 60, 40] }));
      roofSlab(0.12, 0.62, 0.34, 0.15, GROUND - 0.19, 0.025, 0.025, ng, TILE);
      box(0.12, 0.62, 0.18, 0.07, GROUND - 0.25, GROUND - 0.215, 9000, ng, () => ({ col: [120, 60, 40] }));
      roofSlab(0.12, 0.62, 0.26, 0.11, GROUND - 0.25, 0.025, 0.025, ng, TILE);
      // --- lotus lanterns, dropped in
      const lt = () => CITY.tuktuk[0], drop = { drop: true };
      for (const [x0, z0, col] of [[-0.6, 0.42, [255, 120, 170]], [-0.42, 0.56, [120, 180, 255]]]) {
        box(x0, z0, 0.014, 0.014, GROUND - 0.14, GROUND, 14000, lt, () => ({ col: [70, 60, 50] }), drop);
        box(x0, z0, 0.07, 0.07, GROUND - 0.22, GROUND - 0.14, 14000, lt, () => ({ col, lit: true }), drop);
      }
      return pts;
    }

    if (kind === 'paris') {
      // --- eiffel tower: gold lattice on four curving legs, a wide arch, two platforms
      const [e0, e1] = CITY.tower, EH = 1.7, ex = 0.58, ez = -0.28;
      for (let i = 0; i < 9000; i++) {
        const v = rng();
        const deck = (v > 0.2 && v < 0.235) || (v > 0.48 && v < 0.505);
        let s = 0.25 * (1 - v) ** 2.6 + 0.012;
        if (deck) s += 0.022;
        if (v > 0.9) s = 0.005;
        const face = (rng() * 4) | 0, u = (rng() * 2 - 1) * s;
        const [lx, lz, n] = [[s, u, [1, -0.3, 0]], [-s, u, [-1, -0.3, 0]], [u, s, [0, -0.3, 1]], [u, -s, [0, -0.3, -1]]][face];
        if (!deck && v < 0.9) {
          const panel = ((u / (2 * s) + 0.5) * 2 + v * 16) % 1;
          if (Math.abs(panel - 0.5) < 0.26 && Math.abs(Math.abs(u) - s) > 0.02) continue;     // lattice holes
          if (v < 0.2 && Math.abs(u) < s * (1 - (v / 0.2) ** 0.5) * 0.9) continue;            // the big arch
        }
        const k = 0.85 + 0.15 * rng();
        add('bld', ex + lx, GROUND - v * EH, ez + lz, n, e0 + (e1 - e0) * v,
          { col: deck ? [255, 228, 165] : [(240 * k) | 0, (172 * k) | 0, (82 * k) | 0] });
      }
      // --- arc de triomphe: a stone block with a tall arch through it
      const ar = rising(CITY.prang, GROUND - 0.36);
      box(-0.52, -0.36, 0.32, 0.15, GROUND - 0.36, GROUND, 9000, ar, (lx, y, lz, [fx, , fz]) => {
        if (fz && Math.abs(lx) < 0.065 && y > GROUND - 0.22) return null;                  // main arch
        if (fx && Math.abs(lz) < 0.03 && y > GROUND - 0.14) return null;                   // side arch
        return { col: y < GROUND - 0.3 ? [238, 228, 205] : [222, 208, 180] };
      });
      // --- white domed basilica
      const bw = rising(CITY.swing, GROUND - 0.36), WHITE2 = [240, 236, 228];
      box(0.14, 0.62, 0.26, 0.13, GROUND - 0.16, GROUND, 9000, bw, () => ({ col: WHITE2 }));
      for (let i = 0; i < 1600; i++) {                                     // the dome
        const u = rng(), a = rng() * TAU, sy = Math.sqrt(1 - u * u), R = 0.085;
        const n = [Math.cos(a) * sy, -u, Math.sin(a) * sy];
        add('bld', 0.14 + n[0] * R, GROUND - 0.16 + n[1] * R * 1.25, 0.62 + n[2] * R, n, bw(GROUND - 0.16 - u * 0.12), { col: WHITE2 });
      }
      box(0.14, 0.62, 0.012, 0.012, GROUND - 0.32, GROUND - 0.26, 14000, bw, () => ({ col: [255, 220, 150] }));
      // --- two Paris street lamps, dropped in
      const lt = () => CITY.tuktuk[0], drop = { drop: true };
      for (const [lx, lz] of [[-0.6, 0.42], [-0.4, 0.58]]) {
        box(lx, lz, 0.014, 0.014, GROUND - 0.24, GROUND, 14000, lt, () => ({ col: [40, 70, 55] }), drop);
        box(lx, lz, 0.05, 0.05, GROUND - 0.3, GROUND - 0.24, 14000, lt, () => ({ col: [255, 200, 110], lit: true }), drop);
      }
      return pts;
    }

    if (kind === 'tokyo') {
      // --- skytree: tall pale-blue lattice with two observation decks
      const [s0, s1] = CITY.tower, SH = 1.75, sx = -0.5, sz = -0.35;
      for (let i = 0; i < 7000; i++) {
        const v = rng(), a = rng() * TAU;
        let r = 0.1 * (1 - v) + 0.018, col = [150, 190, 245];
        if (v > 0.86) r = 0.01;                                         // antenna
        else if ((v > 0.52 && v < 0.56) || (v > 0.71 && v < 0.735)) { r += 0.05; col = [235, 240, 255]; }
        else if (((a / TAU) * 12 + v * 40) % 1 > 0.55) continue;        // gaps in the lattice
        add('bld', sx + Math.cos(a) * r, GROUND - v * SH, sz + Math.sin(a) * r, [Math.cos(a), -0.2, Math.sin(a)], s0 + (s1 - s0) * v, { col });
      }
      // --- tokyo tower: square lattice in orange and white bands, arch between the legs
      const [t0, t1] = CITY.prang, TH = 1.3, tx = 0.6, tz = -0.25;
      for (let i = 0; i < 7000; i++) {
        const v = rng();
        const deck = (v > 0.33 && v < 0.36) || (v > 0.6 && v < 0.62);
        let s = 0.17 * (1 - v) ** 1.8 + 0.012;
        if (deck) s += 0.03;
        if (v > 0.86) s = 0.006;
        const face = (rng() * 4) | 0, u = (rng() * 2 - 1) * s;
        const [lx, lz, n] = [[s, u, [1, -0.3, 0]], [-s, u, [-1, -0.3, 0]], [u, s, [0, -0.3, 1]], [u, -s, [0, -0.3, -1]]][face];
        if (!deck && v < 0.86) {
          const panel = ((u / (2 * s) + 0.5) * 2 + v * 14) % 1;
          if (Math.abs(panel - 0.5) < 0.28 && Math.abs(Math.abs(u) - s) > 0.02) continue;      // lattice holes
          if (v < 0.18 && Math.abs(u) < s * (1 - (v / 0.18) ** 0.6) * 0.85) continue;          // the arch
        }
        const col = deck ? [240, 240, 250] : Math.floor(v * 10) % 2 ? [240, 225, 210] : [255, 100, 40];
        add('bld', tx + lx, GROUND - v * TH, tz + lz, n, t0 + (t1 - t0) * v, { col });
      }
      // --- torii gate
      const RED2 = [215, 50, 35], INK = [45, 38, 38], tw = rising(CITY.swing, GROUND - 0.6);
      box(0.12 - 0.13, 0.62, 0.045, 0.045, GROUND - 0.52, GROUND, 9000, tw, () => ({ col: RED2 }));
      box(0.12 + 0.13, 0.62, 0.045, 0.045, GROUND - 0.52, GROUND, 9000, tw, () => ({ col: RED2 }));
      box(0.12, 0.62, 0.46, 0.06, GROUND - 0.6, GROUND - 0.56, 9000, tw, () => ({ col: INK }));
      box(0.12, 0.62, 0.4, 0.05, GROUND - 0.56, GROUND - 0.52, 9000, tw, () => ({ col: RED2 }));
      box(0.12, 0.62, 0.34, 0.035, GROUND - 0.44, GROUND - 0.41, 9000, tw, () => ({ col: RED2 }));
      // --- two paper lanterns on posts, dropped in
      const lt = () => CITY.tuktuk[0], drop = { drop: true };
      for (const [lx, lz] of [[-0.6, 0.42], [-0.42, 0.56]]) {
        box(lx, lz, 0.015, 0.015, GROUND - 0.1, GROUND, 14000, lt, () => ({ col: [70, 60, 55] }), drop);
        box(lx, lz, 0.07, 0.07, GROUND - 0.2, GROUND - 0.1, 14000, lt, () => ({ col: [255, 170, 90], lit: true }), drop);
      }
      return pts;
    }

    // --- tower: a glass skyscraper with a spiral of "missing pixels"
    const TW = 0.22, TH = 1.6, tTop = GROUND - TH;
    box(-0.5, -0.4, TW, TW, tTop, GROUND, 7000, rising(CITY.tower, tTop), (lx, y, lz, [fx, , fz]) => {
      const floor = Math.floor((GROUND - y) / 0.045);
      const around = fx ? (fx > 0 ? 0 : 2) + (lz / TW + 0.5) : (fz > 0 ? 1 : 3) + (lx / TW + 0.5);
      const cut = ((floor * 0.11 + around / 4) % 1) < 0.16;
      if (cut) return { col: [70, 80, 105] };
      if (rng() < 0.03) return { col: [235, 190, 120], lit: true };
      return { col: [165, 180, 205] };
    });

    // --- prang: stacked white tiers dotted with coloured porcelain
    const PORCELAIN = [[235, 120, 150], [110, 160, 235], [120, 205, 150], [245, 205, 90]];
    const [p0, p1] = CITY.prang, PH = 1.15;
    for (let i = 0; i < 5200; i++) {
      const v = rng(), tier = Math.floor(v * 5), local = v * 5 - tier;
      let r = 0.3 * Math.pow(1 - v, 0.9) * (0.82 + 0.18 * (1 - local));
      if (v > 0.88) r = 0.02;                                    // the spike on top
      const a = rng() * TAU, n = [Math.cos(a), -0.3, Math.sin(a)];
      const col = rng() < 0.16 ? PORCELAIN[(rng() * 4) | 0] : [228, 226, 238];
      add('bld', 0.62 + Math.cos(a) * r, GROUND - v * PH, -0.2 + Math.sin(a) * r, n, p0 + (p1 - p0) * v, { col });
    }

    // --- giant swing: two red pillars and a carved beam
    const RED = [205, 40, 40], GOLD = [235, 185, 70], sTop = GROUND - 1.06;
    const sw = rising(CITY.swing, sTop), paintRed = () => ({ col: RED });
    box(0.12 - 0.16, 0.66, 0.05, 0.05, GROUND - 1.0, GROUND, 9000, sw, paintRed);
    box(0.12 + 0.16, 0.66, 0.05, 0.05, GROUND - 1.0, GROUND, 9000, sw, paintRed);
    box(0.12, 0.66, 0.48, 0.06, sTop, GROUND - 0.98, 9000, sw, (lx) => ({ col: Math.abs(lx) > 0.2 ? GOLD : RED }));
    box(0.12, 0.66, 0.36, 0.04, GROUND - 0.86, GROUND - 0.83, 9000, sw, paintRed);
    for (const off of [-0.16, 0.16]) box(0.12 + off, 0.66, 0.1, 0.1, GROUND - 0.05, GROUND, 9000, sw, () => ({ col: [215, 215, 225] }));

    // --- tuk-tuk: drops onto the snow
    const tk = () => CITY.tuktuk[0], drop = { drop: true };
    box(-0.58, 0.42, 0.18, 0.1, GROUND - 0.1, GROUND - 0.03, 14000, tk, (lx) => ({ col: lx > 0.05 ? [245, 200, 60] : [40, 130, 210] }), drop);
    box(-0.58, 0.42, 0.2, 0.12, GROUND - 0.17, GROUND - 0.155, 14000, tk, () => ({ col: [230, 60, 60] }), drop);
    for (const [wx, wz] of [[-0.06, 0.05], [-0.06, -0.05], [0.07, 0]]) {
      box(-0.58 + wx, 0.42 + wz, 0.04, 0.02, GROUND - 0.035, GROUND, 14000, tk, () => ({ col: [30, 30, 35] }), drop);
    }
    return pts;
  }

  // ---------------------------------------------------------------------------
  function createFrame(cols, rows) {
    const n = cols * rows;
    return { cols, rows, ch: new Array(n), rgb: new Array(n),
      depth: new Float32Array(n), glow: new Uint8Array(n) };
  }

  // aspect = character cell height / width (terminal ~2, browser ~1.9)
  // area = rows reserved for the tree (the rest below is floor)
  function layoutFor(cols, rows, aspect, area = rows) {
    const H = Math.max(4, Math.min(area * 0.7, cols / (1.1 * aspect)));
    return { H, top: Math.round(area - H * 1.17 - area * 0.03), cx: cols / 2, aspect };
  }

  function makeSnow(n, cols, rows, rnd = Math.random) {
    return Array.from({ length: n }, () => ({ x: rnd() * cols, y: rnd() * rows,
      v: 1 + rnd() * 3, ph: rnd() * TAU, ch: rnd() < 0.3 ? '*' : '.' }));
  }

  // Santa's sleigh pulled by two reindeer (flies left -> right)
  const SANTA = [
    '  @o          \\/    \\/',
    '##@@##~~~~~(__)*~~(__)*',
    '######     /\\     /\\',
    '======',
  ];
  const SANTA_COL = { '@': [240, 60, 60], o: [245, 235, 225], '#': [210, 40, 50],
    '=': [230, 190, 90], '~': [230, 180, 80], '*': [255, 70, 70] };

  const LX = -0.45, LY = -0.45, LZ = 0.77;   // light from front-left, above
  const D = 3.2, CY = 0.55;                  // camera distance, perspective centre
  const scale = (c, k) => [(c[0] * k) | 0, (c[1] * k) | 0, (c[2] * k) | 0];
  // distance fog: the far side fades toward night blue
  const fog = (c, depth) => {
    const k = (1 - depth) * 0.6;
    return [(c[0] * (1 - k) + 12 * k) | 0, (c[1] * (1 - k) + 24 * k) | 0, (c[2] * (1 - k) + 55 * k) | 0];
  };

  // Draw one frame into the grid. Returns { letters, lights }.
  // opts.skipStar: leave the star out (the browser draws a finer one itself)
  // opts.noFloor:  leave the floor out (the scroll page paints its own landscape)
  // opts.live:     wall-clock seconds for spin/blink when t is driven by scrolling
  function render(S, F, t, dt, L, snow, opts = {}) {
    const { cols, rows } = F, { H, top, cx, aspect } = L;
    F.ch.fill(' '); F.rgb.fill(null); F.depth.fill(-1e9); F.glow.fill(0);
    // t = build time (what has appeared); live = wall clock for spin, sway, blink and snow
    const live = opts.live ?? t;
    const th = live * ROT_SPEED, tc = Math.cos(th), ts = Math.sin(th);
    const sth = 0.6 * Math.sin(live * 0.9), sc = Math.cos(sth), ss = Math.sin(sth); // star only sways
    let lights = 0;

    for (const p of S.pts) {
      if (t < p.t0) continue;
      const star = p.kind === 'star', c = star ? sc : tc, s = star ? ss : ts;
      if (star && opts.skipStar) continue;
      if (p.kind === 'light') lights++;
      const k = Math.min(1, (t - p.t0) / 0.5), e = k * (2 - k);   // fade-in
      let y = p.y;
      if (p.kind === 'gift' || p.drop) { const kd = Math.min(1, (t - p.t0) / 0.8); y -= (1 - kd) ** 2 * 0.6; }

      const xr = p.x * c - p.z * s, zr = p.x * s + p.z * c;
      const persp = (L.D || D) / ((L.D || D) - zr);                // near = bigger
      const col = Math.round(cx + xr * persp * H * aspect), row = Math.round(top + (CY + (y - CY) * persp) * H);
      if (col < 0 || row < 0 || col >= cols || row >= rows) continue;
      const i = row * cols + col;
      if (zr <= F.depth[i]) continue;
      F.depth[i] = zr;

      const nxr = p.nx * c - p.nz * s, nzr = p.nx * s + p.nz * c;
      const dif = Math.max(0, (nxr * LX + p.ny * LY + nzr * LZ) / (Math.hypot(nxr, p.ny, nzr) || 1));
      const depth = star ? 1 : Math.max(0, Math.min(1, (zr + 0.5) / 1.0)); // 0 = back, 1 = front
      const near = 0.5 + 0.5 * depth;
      F.glow[i] = 0;
      switch (p.kind) {
        case 'trunk': {
          const b = (0.25 + 0.75 * dif) * p.bark * near * e;
          F.ch[i] = b > 0.4 ? '#' : '=';
          F.rgb[i] = fog([(50 + 110 * b) | 0, (30 + 65 * b) | 0, (18 + 30 * b) | 0], depth);
          break;
        }
        case 'leaf': {
          const ao = 0.55 + 0.45 * p.rr;                             // darker toward the trunk
          const b = Math.pow((0.3 + 0.7 * dif) * p.bark * ao * near * e, 0.75);
          F.ch[i] = RAMP[Math.min(RAMP.length - 1, (b * RAMP.length) | 0)];
          const warm = p.tint < 0.25 ? 30 : 0, tip = p.rr > 0.9 && dif > 0.6 ? 25 : 0;
          F.rgb[i] = fog([(22 + 70 * b + warm + tip) | 0, (70 + 165 * b + tip) | 0, (38 + 45 * b) | 0], depth);
          break;
        }
        case 'snow': {
          const b = (0.35 + 0.65 * dif) * near * e;
          F.ch[i] = b > 0.6 ? '*' : '.';
          F.rgb[i] = fog(scale([225, 235, 250], b), depth);
          break;
        }
        case 'garland':
          F.ch[i] = '~';
          F.rgb[i] = fog(scale(p.gold ? [235, 185, 70] : [215, 45, 50], (0.35 + 0.65 * dif) * near * e), depth);
          break;
        case 'ball': {
          const spec = dif > 0.9 && depth > 0.4;
          F.ch[i] = spec ? '@' : dif > 0.45 ? 'O' : 'o';
          F.rgb[i] = spec ? scale([255, 245, 235], e) : fog(scale(p.col, (0.25 + 0.75 * dif) * near * e), depth);
          F.glow[i] = spec ? 1 : 0;
          break;
        }
        case 'light': {
          const flash = Math.max(0, 1 - (t - p.t0) / 0.4);        // pop when switched on
          const b = Math.min(1, 0.55 + 0.45 * Math.sin(live * p.speed + p.phase) + flash) * (0.45 + 0.55 * depth);
          F.ch[i] = b > 0.7 ? '@' : b > 0.4 ? 'o' : '.';
          F.rgb[i] = scale(p.col, 0.35 + 0.65 * b);
          F.glow[i] = b > 0.5 ? 1 : 0;
          break;
        }
        case 'star': {
          const b = 0.35 + 0.65 * dif;
          F.ch[i] = b > 0.75 ? '@' : b > 0.5 ? '*' : '+';
          F.rgb[i] = scale([255, (170 + 80 * b) | 0, (60 + 120 * b) | 0], e);
          F.glow[i] = 1;
          break;
        }
        case 'bld': {
          const b = (0.3 + 0.7 * dif) * near * e;
          if (p.lit) {
            // warm window: soft, slow flicker and no glow, so it doesn't outshine the tree
            F.ch[i] = '#'; F.rgb[i] = fog(scale(p.col, (0.5 + 0.1 * Math.sin(live * 0.8 + p.x * 40)) * near), depth);
          } else {
            F.ch[i] = RAMP[Math.min(RAMP.length - 1, (Math.pow(b, 0.8) * RAMP.length) | 0)];
            F.rgb[i] = fog(scale(p.col, 0.25 + 0.75 * b), depth);
          }
          break;
        }
        case 'plinth': {
          const b = (0.35 + 0.65 * dif) * near * (1 - 0.35 * p.v);
          F.ch[i] = p.v < 0.12 ? '*' : b > 0.55 ? '=' : b > 0.35 ? '-' : '.';
          F.rgb[i] = fog(p.v < 0.12 ? scale([220, 225, 250], 0.5 + 0.5 * b) : scale([140, 145, 220], 0.3 + 0.7 * b), depth);
          break;
        }
        case 'gift':
          F.ch[i] = p.ribbon ? '#' : '%';
          F.rgb[i] = fog(scale(p.col, (0.3 + 0.7 * dif) * near), depth);
          break;
      }
    }

    // falling snow (empty cells only)
    for (const f of snow) {
      f.y += f.v * dt;
      if (f.y >= rows) { f.y = 0; f.x = Math.random() * cols; }
      const col = Math.round(f.x + Math.sin(live * 0.8 + f.ph) * 1.5), row = f.y | 0;
      if (col < 0 || col >= cols) continue;
      const i = row * cols + col;
      if (F.ch[i] !== ' ') continue;
      F.ch[i] = f.ch; F.rgb[i] = scale([200, 210, 235], 0.4 + f.v / 5);
    }

    // floor, with the tree's shadow and a warm glow from the lights
    const g = Math.round(top + (CY + (GROUND - CY) * 0.92) * H);
    const warmth = Math.min(1, lights / 170);
    for (let row = Math.max(0, g); row < (opts.noFloor ? 0 : rows); row++) {
      const f = Math.max(0.3, 1 - (row - g) / (rows - g + 1));
      for (let col = 0; col < cols; col++) {
        const i = row * cols + col;
        if (F.ch[i] !== ' ') continue;
        const dx = (col - cx) / (H * aspect * 0.6), dy = (row - g) / (H * 0.18);
        const sh = Math.exp(-(dx * dx + dy * dy));                  // 1 right under the tree
        const k = f * (1 - 0.55 * sh), w = sh * warmth * 45;
        F.ch[i] = (row - g) % 2 ? '-' : '=';
        F.rgb[i] = [(45 * k + 15 + w) | 0, (55 * k + 18 + w * 0.6) | 0, (90 * k + 25) | 0];
      }
    }

    // Santa flies past, leaving a sparkle trail
    const [s0, s1] = PHASES.santa;
    if (t > s0 && t < s1) {
      const p = (t - s0) / (s1 - s0), w = SANTA[1].length;
      const x0 = Math.round(-w + p * (cols + w * 2)), y0 = Math.round(top + 0.3 * H + 2 * Math.sin(p * TAU));
      const put = (col, row, ch, rgb, glow) => {
        if (col < 0 || row < 0 || col >= cols || row >= rows) return;
        const i = row * cols + col;
        F.ch[i] = ch; F.rgb[i] = rgb; F.glow[i] = glow;
      };
      for (let j = 1; j <= 14; j++) {
        const k = 1 - j / 15;
        put(x0 - j * 2 + ((j * 7) % 3), y0 + 2 + Math.round(Math.sin(p * 20 - j * 0.5)),
          j % 3 ? '.' : '*', scale([255, 215, 120], k), j < 5 ? 1 : 0);
      }
      SANTA.forEach((line, r) => {
        for (let j = 0; j < line.length; j++) {
          const ch = line[j];
          if (ch !== ' ') put(x0 + j, y0 + r, ch, SANTA_COL[ch] || [165, 115, 65], ch === '*' ? 1 : 0);
        }
      });
    }

    let letters = 0;
    for (let i = 0; i < F.ch.length; i++) if (F.ch[i] !== ' ') letters++;
    return { letters, lights };
  }

  const api = { TAU, ROT_SPEED, PHASES, GROUND, STAR_Y, CITY, PLINTH_H,
    buildScene, buildCity, createFrame, layoutFor, makeSnow, render };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.XmasCore = api;
})(this);

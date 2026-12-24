// Scroll story for scroll.html. The city (Bangkok or Tokyo) can be switched at any time with
// the toggle at the top-left; ?city=tokyo opens straight onto Tokyo, and the last choice is remembered.
//
// Scroll story: the tree builds itself -> landmarks rise around it on a snowy plinth ->
// the camera pulls back and it all turns out to be inside a snow globe -> the greeting.
// URL: ?from=YourName&msg=Text
const { buildScene, buildCity, createFrame, makeSnow, render, PHASES, CITY, GROUND, STAR_Y, TAU } = XmasCore;
const q = new URLSearchParams(location.search);
const CITIES = { bangkok: 'Bangkok', tokyo: 'Tokyo', paris: 'Paris', beijing: 'Beijing', seoul: 'Seoul' };
let STORY = (() => {                                      // ?city=  >  remembered choice  >  page default
  if (CITIES[q.get('city')]) return q.get('city');
  try { const saved = localStorage.getItem('xmasCity'); if (CITIES[saved]) return saved; } catch (e) {}
  return window.STORY === 'tokyo' ? 'tokyo' : 'bangkok';
})();
// the closing greeting (two lines of snow that gather into letters); ?msg= and ?from= override
const MSG = q.get('msg') || 'MERRY CHRISTMAS';
const FROM = q.get('from') || 'HANBEE';
const TREE_SCENE = buildScene(+(q.get('seed') || 2026));  // the tree is the same in both cities
const cityPts = {};                                       // each city's diorama, built once on first use
let S;                                                    // tree + the current city's diorama
const CITY_END = CITY.tuktuk[1] + 0.8;

const cv = document.getElementById('c'), ctx = cv.getContext('2d');
let W, Hh, dpr, fs, cw, lh, F, L, snow, sceneH, ox, msg, H0, aspect, bg, halo, fade;

// What scrolling controls. GSAP tweens these numbers; the render loop just reads them.
const state = { t: 0, zoom: 0, globe: 0, river: 0, c: 0, fw: 0, msg: 0 };

// camera: distance (1 = close-up on the tree) and which world height sits at screen row rc
const camera = (z) => ({ Dc: 1 + z * 2.1, camY: 0.5 + z * 0.07, rcf: 0.5 - z * 0.05 });

// ---- the snow globe: glass sphere + wooden base with a gold band (world units, 0 = tree top) ----
const GLOBE = { cy: 0.35, r: 1.32 }, BASE = { top: 1.5, bottom: 2.12 };
const easeOut = (p) => 1 - (1 - p) ** 3;

// pick a line character that follows the circle's direction at angle th (0 = top, clockwise)
function rimGlyph(th) {
  const a = ((th % Math.PI) + Math.PI) % Math.PI;                  // tangent direction, 0..PI
  if (a < Math.PI / 8 || a > (7 * Math.PI) / 8) return th < Math.PI / 2 || th > 1.5 * Math.PI ? '_' : '-';
  if (a < (3 * Math.PI) / 8) return '\\';
  if (a < (5 * Math.PI) / 8) return '|';
  return '/';
}

function paintGlobe(g) {
  if (g <= 0) return;
  const { cols, rows, ch, rgb, glow } = F, sc = L.H;
  const rise = (1 - easeOut(clamp01(g * 1.6))) * 1.4;             // base slides up into place
  const baseOn = clamp01(g * 2.5);
  for (let row = 0; row < rows; row++) {
    const wy = (row - L.top) / sc;
    for (let col = 0; col < cols; col++) {
      const i = row * cols + col;
      if (ch[i] !== ' ') continue;
      const wx = (col - L.cx) / (sc * aspect);
      // wooden base, flaring out at the bottom, gold band on top
      const by = wy - rise;
      if (by >= BASE.top && by <= BASE.bottom) {
        const v = (by - BASE.top) / (BASE.bottom - BASE.top), hw = 1.02 - 0.24 * v ** 1.5;   // bowl, narrower at the foot
        if (Math.abs(wx) <= hw) {
          const u = wx / hw, shade = Math.sqrt(1 - u * u) * (0.8 - 0.4 * u) + 0.12;
          if (v < 0.14) {
            const k = (0.45 + 0.55 * shade) * baseOn;
            ch[i] = shade > 0.55 ? '#' : '='; rgb[i] = [(255 * k) | 0, (200 * k) | 0, (70 * k) | 0];
            glow[i] = shade > 0.88 ? 1 : 0;
          } else {
            const grain = 0.85 + 0.15 * Math.sin(row * 1.7 + u * 9);
            const k = shade * grain * baseOn;
            ch[i] = k > 0.55 ? '%' : k > 0.3 ? '#' : '=';
            rgb[i] = [(35 + 120 * k) | 0, (20 + 65 * k) | 0, (12 + 30 * k) | 0];
          }
          continue;
        }
      }
    }
  }

  // glass rim: a one-cell line traced along the circle. It grows up the left and right
  // sides at once (from where the glass meets the base) and the two ends meet at the top.
  const grow = easeInOut(clamp01((g - 0.25) / 0.65)) * Math.PI;     // 0..PI reached from the bottom
  if (grow <= 0) return;
  const R = GLOBE.r, sx = sc * aspect, k45 = R * Math.SQRT1_2;
  const put = (col, row) => {
    if (col < 0 || row < 0 || col >= cols || row >= rows) return;
    const wx = (col - L.cx) / sx, wy = (row - L.top) / sc;
    if (wy >= BASE.top) return;                                      // hidden inside the base
    const th = (Math.atan2(wx, -(wy - GLOBE.cy)) + TAU) % TAU;       // 0 = top, PI = bottom
    const up = Math.PI - Math.abs(th - Math.PI);                     // distance climbed from the bottom
    if (up > grow) return;
    const i = row * cols + col;
    if (ch[i] !== ' ') return;
    const lit = Math.max(0, -(Math.sin(th) - Math.cos(th)) / Math.SQRT2);   // brighter toward the top-left
    const head = grow < Math.PI && grow - up < 0.08;                 // the two growing tips sparkle
    ch[i] = head ? '*' : rimGlyph(th);
    rgb[i] = head ? [220, 230, 255] : [(80 + 70 * lit) | 0, (90 + 70 * lit) | 0, (135 + 60 * lit) | 0];
  };
  // one cell per row along the steep sides, one cell per column across the flat top/bottom
  for (let row = Math.floor(L.top + (GLOBE.cy - k45) * sc); row <= Math.ceil(L.top + (GLOBE.cy + k45) * sc); row++) {
    const dy = (row - L.top) / sc - GLOBE.cy, dx = Math.sqrt(Math.max(0, R * R - dy * dy));
    put(Math.round(L.cx - dx * sx), row); put(Math.round(L.cx + dx * sx), row);
  }
  for (let col = Math.ceil(L.cx - k45 * sx); col <= Math.floor(L.cx + k45 * sx); col++) {
    const wx = (col - L.cx) / sx, dy = Math.sqrt(Math.max(0, R * R - wx * wx));
    put(col, Math.round(L.top + (GLOBE.cy - dy) * sc)); put(col, Math.round(L.top + (GLOBE.cy + dy) * sc));
  }
}

// ---- the river / bay: after the globe, the camera pulls back and the globe turns out to be
//      floating on the water (its wooden base under the surface) while the city builds up ----
const WL_FRAC = 0.64;                                     // where the water surface ends up on screen
const sp = City.span;
const SCENES = {
  bangkok: {                                              // Chao Phraya: ends with fireworks
    near: City.skyline({ seed: 3, x0: 0, x1: 1, hMin: 0.04, hMax: 0.13, wMin: 2, wMax: 5, tone: [45, 60, 95], lit: 0.35 }),
    far: City.skyline({ seed: 9, x0: 0, x1: 1, hMin: 0.1, hMax: 0.3, wMin: 3, wMax: 6, tone: [28, 38, 68], lit: 0.2 }),
    stars: City.stars(21),
    fireworks: City.fireworks(),
    paint(G, c, live, dt) {                               // nearest first: painters only fill empty cells
      City.cableStayed(G, sp(c, [0.55, 0.8]), sp(c, [0.78, 0.95]), live, { x: 0.9, h: 0.42, xL: 0.7, xR: 1.1 });  // Rama VIII
      this.near(G, sp(c, [0.15, 0.4]), live, sp(c, [0.8, 0.95]));
      City.prang(G, sp(c, [0.45, 0.62]), { x: 0.1, h: 0.34 });                 // Wat Arun
      City.cutTower(G, sp(c, [0.35, 0.5]), { x: 0.77, h: 0.62 });              // MahaNakhon
      City.crownTower(G, sp(c, [0.28, 0.42]), { x: 0.24, h: 0.68 });           // Baiyoke
      this.far(G, sp(c, [0.05, 0.3]), live);
      this.fireworks.update(dt, state.fw > 0, G);
      this.fireworks.paint(G);
      this.stars(G, sp(c, [0, 0.12]), live);
    },
    afterWater(G, c, live) {                              // express boats, a long-tail boat, candle-lit krathongs
      City.rivercraft(G, live, sp(c, [0.4, 0.6]), [
        { kind: 'express', lane: 2, speed: 6, phase: 0.1 },
        { kind: 'longtail', lane: 6, speed: -11, phase: 0.6 },
        { kind: 'express', lane: 9, speed: -4, phase: 0.45 },
      ]);
      City.krathongs(G, live, sp(c, [0.75, 0.9]));
    },
  },
  tokyo: {                                                // Tokyo bay
    near: City.skyline({ seed: 5, x0: 0, x1: 1, hMin: 0.04, hMax: 0.2, wMin: 3, wMax: 6, tone: [40, 58, 105], lit: 0.4, detail: true }),
    far: City.skyline({ seed: 2, x0: 0, x1: 1, hMin: 0.1, hMax: 0.42, wMin: 3, wMax: 6, tone: [24, 34, 68], lit: 0.22, words: true, wordsFirst: true, wordMinH: 0.24, detail: true }),
    stars: City.stars(7, 160),
    meteors: City.shootingStars(),
    fireworks: City.fireworks({ shapes: ['heart', 'star'] }),   // hearts and stars
    paint(G, c, live, dt) {                               // nearest first: painters only fill empty cells
      this.far.words(G, sp(c, [0.15, 0.35]), live, sp(c, [0.8, 0.92]));   // neon words first: always on top
      City.bridgeTrain(G, live, sp(c, [0.82, 0.92]), { deckOffset: 3 });                 // Yurikamome crossing the bridge
      City.suspension(G, sp(c, [0.66, 0.82]), sp(c, [0.8, 0.92]), live, { x1: 0.12, x2: 0.88, h: 0.2 });
      this.near(G, sp(c, [0.25, 0.42]), live, sp(c, [0.8, 0.92]));
      City.tokyoTower(G, sp(c, [0.53, 0.68]), { x: 0.2, h: 0.7 }, live);
      City.skytree(G, sp(c, [0.4, 0.55]), { x: 0.8, h: 0.82 }, live);
      this.far(G, sp(c, [0.15, 0.35]), live, sp(c, [0.8, 0.92]));
      City.mountain(G, sp(c, [0.06, 0.18]), { x: 0.36, h: 0.62 });
      this.fireworks.update(dt, state.fw > 0, G);
      this.fireworks.paint(G);
      this.meteors.update(dt, c > 0.1, G);
      this.meteors.paint(G);
      City.moon(G, sp(c, [0, 0.06]), { x: 0.16, y: 0.1, r: 0.035 });
      this.stars(G, sp(c, [0, 0.1]), live);
    },
    afterWater(G, c, live) {                              // yakatabune hung with red lanterns
      City.rivercraft(G, live, sp(c, [0.45, 0.65]), [
        { kind: 'yakatabune', lane: 3, speed: 3, phase: 0.2 },
        { kind: 'yakatabune', lane: 8, speed: -2.5, phase: 0.7 },
      ]);
    },
  },
};
SCENES.paris = {                                          // the Seine: ends with the Eiffel Tower's sparkle
  near: City.skyline({ seed: 13, x0: 0, x1: 1, hMin: 0.06, hMax: 0.16, wMin: 4, wMax: 7, tone: [62, 58, 74], lit: 0.45, mansard: true }),
  far: City.skyline({ seed: 17, x0: 0, x1: 1, hMin: 0.1, hMax: 0.22, wMin: 4, wMax: 7, tone: [38, 36, 54], lit: 0.3, mansard: true }),
  stars: City.stars(31, 140),
  paint(G, c, live) {                                     // nearest first: painters only fill empty cells
    City.archBridge(G, sp(c, [0.62, 0.8]), live, { x1: 0.03, x2: 0.97 });
    City.litTrees(G, sp(c, [0.6, 0.78]), live, { x0: 0.01, x1: 0.62 });             // red-lit trees, Champs-Elysees style
    City.triumphArch(G, sp(c, [0.55, 0.7]), { x: 0.17, h: 0.28 });
    this.near(G, sp(c, [0.2, 0.4]), live);
    City.eiffel(G, sp(c, [0.4, 0.62]), { x: 0.8, h: 0.95 }, live, state.fw, sp(c, [0.75, 0.9]));
    this.far(G, sp(c, [0.08, 0.3]), live);
    City.basilica(G, sp(c, [0.3, 0.45]), { x: 0.3, h: 0.38 });
    City.moon(G, sp(c, [0, 0.06]), { x: 0.12, y: 0.1, r: 0.03 });
    this.stars(G, sp(c, [0, 0.1]), live);
  },
  afterWater(G, c, live) {                                // bateaux-mouches with their searchlights
    City.rivercraft(G, live, sp(c, [0.45, 0.65]), [
      { kind: 'mouche', lane: 3, speed: 5, phase: 0.15 },
      { kind: 'mouche', lane: 8, speed: -4, phase: 0.6 },
    ]);
  },
};

SCENES.beijing = {                                        // lanterns in the alleys, sky lanterns, red-and-gold fireworks
  far: City.skyline({ seed: 23, x0: 0, x1: 1, hMin: 0.14, hMax: 0.4, wMin: 3, wMax: 6, tone: [34, 44, 78], lit: 0.4, detail: true }),
  cbd: City.skyline({ seed: 25, x0: 0.55, x1: 1, hMin: 0.2, hMax: 0.5, wMin: 3, wMax: 5, tone: [40, 52, 92], lit: 0.5, detail: true }),
  stars: City.stars(41, 120),
  skyLanterns: City.skyLanterns(28, 5),
  fireworks: City.fireworks({ shapes: ['ring', 'ring', 'fu'], palette: [[255, 60, 50], [255, 200, 70], [255, 120, 60], [255, 235, 180]] }),   // round bursts and 福
  // nearest first — painters only fill empty cells. Depth: the farther a layer, the higher it
  // stands above the water (City.atDepth) and the smaller it comes out.
  paint(G, c, live, dt) {
    const D = City.atDepth;
    City.streetLanterns(G, sp(c, [0.7, 0.85]), live, { strings: false, riverEvery: 13 });   // a few lanterns along the bank
    this.skyLanterns(G, sp(c, [0.72, 0.95]), live, dt);
    City.hutongs(G, sp(c, [0.12, 0.35]), live, { seed: 3, depth: 0.12 });             // 1. hutong roofs along the water
    City.chineseGate(D(G, 0.1), sp(c, [0.5, 0.7]), { x: 0.2, h: 0.4 }, live);          // 2. Tiananmen, behind them
    City.palaceHalls(D(G, 0.12), sp(c, [0.3, 0.5]), { x0: 0.02, x1: 0.5, count: 4, h: 0.16 });   //    Forbidden City halls
    City.trees(D(G, 0.1), sp(c, [0.35, 0.5]), { x0: 0.68, x1: 0.98, h: 0.08 });         // 3. cypress park ...
    City.templeOfHeaven(D(G, 0.12), sp(c, [0.38, 0.56]), { x: 0.83, h: 0.46 });         //    ... around the Temple of Heaven
    {                                                                                    // long lantern strands draped across the city,
      const street = (G.wl - Math.round(G.wl * 0.18)) / G.rows;                         // hung behind the landmarks, in front of the CBD
      City.lanternGarland(G, sp(c, [0.7, 0.85]), live, [
        { y: street - 0.17, sag: 0.04 },
        { y: street - 0.1, sag: 0.035, x0: 0.08, x1: 0.92 },
      ]);
    }
    const far = D(G, 0.2);                                                               // 4. CBD towers, far away
    City.modernTower(far, sp(c, [0.25, 0.42]), { x: 0.64, h: 0.8, col: [160, 185, 230], glowEdge: true, crown: 0.93,   // China Zun
      profile: (k) => 4.6 - 2 * Math.sin(k * Math.PI) + (k > 0.8 ? (k - 0.8) * 6 : 0) }, live);
    City.modernTower(far, sp(c, [0.22, 0.38]), { x: 0.56, h: 0.5, col: [120, 150, 190], profile: () => 2.6 }, live);
    City.modernTower(far, sp(c, [0.28, 0.44]), { x: 0.72, h: 0.58, col: [140, 130, 170], glowEdge: true, profile: (k) => 2.8 - k }, live);
    this.cbd(far, sp(c, [0.15, 0.35]), live);
    this.far(D(G, 0.24), sp(c, [0.05, 0.3]), live);
    this.fireworks.update(dt, state.fw > 0, G);
    this.fireworks.paint(G);
    City.moon(G, sp(c, [0, 0.06]), { x: 0.42, y: 0.22, r: 0.04 });
    this.stars(G, sp(c, [0, 0.1]), live);
  },
};

SCENES.seoul = {                                          // the Han river: rainbow fountain, then fireworks
  downtown: City.skyline({ seed: 35, x0: 0, x1: 0.42, hMin: 0.14, hMax: 0.36, wMin: 3, wMax: 5, tone: [44, 56, 92], lit: 0.5, detail: true }),
  far: City.skyline({ seed: 33, x0: 0, x1: 1, hMin: 0.12, hMax: 0.3, wMin: 3, wMax: 6, tone: [30, 40, 72], lit: 0.35, detail: true }),
  stars: City.stars(43, 120),
  fireworks: City.fireworks({ shapes: ['ring', 'heart'] }),
  paint(G, c, live, dt) {
    const D = City.atDepth;
    City.rainbowFountain(G, sp(c, [0.6, 0.78]), sp(c, [0.78, 0.95]), live, { x1: 0.02, x2: 0.98 });   // 1. Banpo bridge
    City.highway(D(G, 0.12), live, sp(c, [0.2, 0.3]));                                  // 2. riverside expressway on the far bank
    City.apartments(D(G, 0.15), sp(c, [0.15, 0.4]), live, { seed: 5, hMin: 0.12, hMax: 0.22 });   // 3. apartment blocks
    City.modernTower(D(G, 0.17), sp(c, [0.35, 0.52]), { x: 0.82, h: 0.86, col: [175, 195, 235], crown: 0.86, glowEdge: true,   // Lotte (Jamsil, near the river)
      profile: (k) => 5 * (1 - k) ** 0.9 + 0.4 }, live);
    const town = D(G, 0.3);                                                              // 4. downtown, farther back
    City.koreanGate(town, sp(c, [0.5, 0.66]), { x: 0.2, h: 0.56 }, live);              //    Namdaemun (bigger, detailed) ...
    this.downtown(town, sp(c, [0.25, 0.45]), live);
    this.far(D(G, 0.36), sp(c, [0.05, 0.3]), live);
    // 5. Namsan with N Seoul Tower, deep behind the city: higher up, smaller, hazier
    City.hillTower(D(G, 0.42), sp(c, [0.25, 0.45]), { x: 0.49, h: 0.66, haze: 0.5 }, live);
    City.mountains(D(G, 0.4), sp(c, [0.02, 0.2]), { seed: 7, layers: 2, top: 0.6, haze: 0.55 });   // 6. Bukhansan: snowy peaks, far and hazy           // 5. Bukhansan ridges
    this.fireworks.update(dt, state.fw > 0, G);
    this.fireworks.paint(G);
    City.moon(G, sp(c, [0, 0.06]), { x: 0.12, y: 0.1, r: 0.03 });
    this.stars(G, sp(c, [0, 0.1]), live);
  },
};

function paintRiver(dt, live) {
  if (state.river <= 0) return;
  const wl = Math.round(L.top + BASE.top * L.H);            // water surface = top of the wooden base
  const G = City.grid(F, wl, aspect), scene = SCENES[STORY];
  scene.paint(G, state.c, live, dt);
  City.water(G, clamp01(state.river * 3), live);
  if (scene.afterWater) scene.afterWater(G, state.c, live, dt);   // boats and floats sit on top of the water
}

// ---- snow inside the globe: flakes in world space, kept inside the sphere above the plinth ----
const INNER_R = GLOBE.r * 0.93;
function newFlake(anywhere) {
  const x = (Math.random() * 2 - 1) * INNER_R * 0.95;
  const topY = GLOBE.cy - Math.sqrt(Math.max(0, INNER_R * INNER_R - x * x));
  const y = anywhere ? topY + Math.random() * (GROUND - topY) : topY;
  return { x, y, v: 0.07 + Math.random() * 0.12, ph: Math.random() * TAU, big: Math.random() < 0.25 };
}
const globeSnow = Array.from({ length: 320 }, () => newFlake(true));

function paintGlobeSnow(g, dt, live) {
  const fadeIn = clamp01((g - 0.3) / 0.4);
  if (fadeIn <= 0) return;
  const { cols, rows, ch, rgb } = F, sc = L.H;
  for (const f of globeSnow) {
    f.y += f.v * dt;
    f.x += Math.sin(live * 0.7 + f.ph) * 0.04 * dt;                  // gentle swirl
    if (f.y > GROUND - 0.01 || f.x * f.x + (f.y - GLOBE.cy) ** 2 > INNER_R * INNER_R) Object.assign(f, newFlake(false));
    const col = Math.round(L.cx + f.x * sc * aspect), row = Math.round(L.top + f.y * sc);
    if (col < 0 || row < 0 || col >= cols || row >= rows) continue;
    const i = row * cols + col;
    if (ch[i] !== ' ' && !f.big) continue;                            // small flakes hide behind things
    const k = fadeIn * (0.7 + 0.3 * Math.sin(live * 3 + f.ph));
    ch[i] = f.big ? '*' : '.'; rgb[i] = [(235 * k) | 0, (240 * k) | 0, (255 * k) | 0];
  }
}

// ---- background snow level: low / mid / high (remembered in this browser) ----
const SNOW_LEVELS = { low: 160, mid: 60, high: 22 };                // cells per flake
let snowLevel = 'mid';
try { snowLevel = localStorage.getItem('xmasSnowLevel') || 'mid'; } catch (e) {}
if (!SNOW_LEVELS[snowLevel]) snowLevel = 'mid';
function makeBackgroundSnow() {
  snow = makeSnow((F.cols * F.rows / SNOW_LEVELS[snowLevel]) | 0, F.cols, F.rows);
}
function setSnowLevel(level) {
  snowLevel = level;
  try { localStorage.setItem('xmasSnowLevel', level); } catch (e) {}
  document.querySelectorAll('#snowctl button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.level === level)));
  if (F) makeBackgroundSnow();
}
document.querySelectorAll('#snowctl button').forEach((b) => b.addEventListener('click', () => setSnowLevel(b.dataset.level)));
setSnowLevel(snowLevel);

// ---- city toggle: Bangkok / Tokyo ----
function setCity(kind) {
  STORY = kind;
  cityPts[kind] = cityPts[kind] || buildCity(11, kind);
  S = { ...TREE_SCENE, pts: TREE_SCENE.pts.concat(cityPts[kind]) };
  if (SCENES[kind].fireworks) SCENES[kind].fireworks.clear();
  try { localStorage.setItem('xmasCity', kind); } catch (e) {}
  const u = new URL(location.href); u.searchParams.set('city', kind); history.replaceState(null, '', u);
  document.title = `${CITIES[kind]} Snow Globe`;
  document.querySelectorAll('#cityctl button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.city === kind)));
}
document.querySelectorAll('#cityctl button').forEach((b) => b.addEventListener('click', () => setCity(b.dataset.city)));
setCity(STORY);

// reflections on the glass, drawn over everything
function drawGlassShine(g, live) {
  const k = clamp01((g - 0.7) / 0.3);
  if (k <= 0) return;
  const sc = L.H, px = (wx) => ox + (L.cx + wx * sc * aspect) * cw, py = (wy) => (L.top + wy * sc) * lh;
  ctx.font = `bold ${fs}px ${MONO}`; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
  const spots = [
    { x: -0.55, y: GLOBE.cy - 0.62, rx: 0.3, ry: 0.13, rot: -0.6, a: 0.9 },   // big highlight top-left
    { x: 0.98, y: GLOBE.cy - 0.15, rx: 0.06, ry: 0.22, rot: 0.15, a: 0.6 },   // thin one on the right
  ];
  for (const s of spots) {
    const cs = Math.cos(s.rot), sn = Math.sin(s.rot), R = Math.max(s.rx, s.ry);
    const c0 = Math.floor(L.cx + (s.x - R) * sc * aspect), c1 = Math.ceil(L.cx + (s.x + R) * sc * aspect);
    const r0 = Math.floor(L.top + (s.y - R) * sc), r1 = Math.ceil(L.top + (s.y + R) * sc);
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const wx = (col - L.cx) / (sc * aspect) - s.x, wy = (row - L.top) / sc - s.y;
        const u = (wx * cs + wy * sn) / s.rx, v = (-wx * sn + wy * cs) / s.ry, d = u * u + v * v;
        if (d > 1) continue;
        const a = s.a * k * (1 - d) * (0.85 + 0.15 * Math.sin(live * 2 + col));
        ctx.fillStyle = `rgba(235,240,255,${a.toFixed(3)})`;
        ctx.fillText(d < 0.35 ? '@' : d < 0.7 ? '%' : '.', ox + col * cw, row * lh);
      }
    }
  }
}

// ---------------------------------------------------------------------------
function resize() {
  if (innerWidth < 40 || innerHeight < 40) return;
  dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; Hh = cv.clientHeight || innerHeight;
  cv.width = W * dpr; cv.height = Hh * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  sceneH = Hh * 0.7;
  fs = Math.max(6, Math.min(13, Hh / 100)) * detail.scale;
  ctx.font = `${fs}px ${MONO}`; cw = ctx.measureText('M').width; lh = fs * 1.12;
  const cols = Math.floor(W / cw), rows = Math.ceil(Hh / lh);
  ox = (W - cols * cw) / 2; aspect = lh / cw;
  F = createFrame(cols, rows);
  H0 = Math.min(rows * 0.6, cols / (1.1 * aspect));
  L = { H: H0, top: 0, cx: cols / 2, aspect, D: 3.2 };
  makeBackgroundSnow();
  msg = buildMessage(W, Hh * 0.24, Hh * 0.75);
  bg = layer(W, Hh, (x) => {
    const g = x.createLinearGradient(0, 0, 0, Hh);
    g.addColorStop(0, '#03040b'); g.addColorStop(0.55, '#0a1024'); g.addColorStop(1, '#05070f');
    x.fillStyle = g; x.fillRect(0, 0, W, Hh);
  });
  halo = layer(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,200,110,0.3)'); g.addColorStop(1, 'rgba(255,200,110,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  });
  fade = layer(8, 128, (x) => {
    const g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(5,7,15,0)'); g.addColorStop(0.4, 'rgba(5,7,15,0.7)'); g.addColorStop(1, 'rgba(5,7,15,0.9)');
    x.fillStyle = g; x.fillRect(0, 0, 8, 128);
  });
}

// Automatic detail: if real frames run slower than ~50 fps, use slightly bigger glyphs
// (fewer cells to draw) — up to three steps. Fast machines never change.
const detail = { scale: 1, steps: 0, ema: 16, frames: 0 };
function watchFrameRate(delta) {
  if (delta > 100) return;                                 // tab switch / hiccup: ignore
  detail.ema = detail.ema * 0.95 + delta * 0.05;
  if (++detail.frames > 90 && detail.ema > 20 && detail.steps < 3) {
    detail.steps++; detail.scale *= 1.18; detail.frames = 0; detail.ema = 16;
    resize();
  }
}

let visible = true, lastNow = 0;
new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(document.getElementById('stage'));

function loop(now) {
  requestAnimationFrame(loop);
  if (!F || !visible) { lastNow = now; return; }        // off screen: draw nothing
  watchFrameRate(now - (lastNow || now));
  const live = now / 1000, dt = Math.min(0.1, (now - (lastNow || now)) / 1000); lastNow = now;

  const { Dc, camY, rcf } = camera(state.zoom);
  const rv = easeInOut(clamp01(state.river)), DcAll = Dc + rv * 3.9;  // last pull-back: out onto the river
  L.H = H0 / DcAll; L.D = 3.2 * DcAll;                                // farther camera = flatter perspective
  const topGlobe = F.rows * rcf - camY * L.H, topRiver = F.rows * WL_FRAC - BASE.top * L.H;
  L.top = topGlobe + (topRiver - topGlobe) * rv;
  render(S, F, state.t, dt, L, snow, { skipStar: true, noFloor: true, live });
  paintGlobe(state.globe);
  paintGlobeSnow(state.globe, dt, live);
  paintRiver(dt, live);

  ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  ctx.drawImage(bg, 0, 0, W, Hh);
  const starOn = clamp01((state.t - PHASES.star[0]) / 1.5);
  if (starOn > 0) {
    const sx = ox + L.cx * cw, sy = (L.top + STAR_Y * L.H) * lh, R = L.H * lh * 0.35;
    ctx.globalAlpha = starOn; ctx.drawImage(halo, sx - R, sy - R, R * 2, R * 2); ctx.globalAlpha = 1;
  }

  drawGrid();

  drawStar(state.t, live);
  drawGlassShine(state.globe, live);
  if (state.msg > 0) {
    ctx.globalAlpha = clamp01(state.msg * 3);            // darken the water behind the greeting
    ctx.drawImage(fade, 0, Hh * 0.64, W, Hh * 0.36);
    ctx.globalAlpha = 1;
    drawMessage(PHASES.message[0] + state.msg * 3.6);     // snow gathers into the greeting
  }
}

// ---- scroll wiring ----
function start() {
  resize();
  requestAnimationFrame(loop);
  const hint = document.getElementById('hint');
  if (!window.gsap || !window.ScrollTrigger) { autoplay(); return; }   // CDN blocked: just play it through
  gsap.registerPlugin(ScrollTrigger);
  if (window.Lenis) {                                     // smooth wheel / trackpad scrolling
    const lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
  }
  const tl = gsap.timeline({
    scrollTrigger: {
      trigger: '#stage', start: 'top top', end: '+=1300%', pin: true, scrub: 0.6,
      onUpdate: (st) => { hint.style.opacity = String(1 - clamp01(st.progress * 25)); },
    },
  });
  tl.to(state, { t: 24.5, ease: 'none', duration: 6 })                         // 1. the tree builds
    .to(state, { t: CITY_END, ease: 'none', duration: 5 }, 'city')            // 2. landmarks rise...
    .to(state, { zoom: 0.5, ease: 'power2.out', duration: 3 }, 'city')        //    ...while the camera eases back
    .to(state, { zoom: 1, globe: 1, ease: 'power2.inOut', duration: 4 }, 'city+=5')       // 3. pull out: it's a snow globe
    .addLabel('river', 'city+=9')
    .to(state, { river: 1, ease: 'power2.inOut', duration: 4 }, 'river')     // 4. pull back: it floats on the river
    .to(state, { c: 1, ease: 'none', duration: 7 }, 'river')                 //    while Bangkok builds up around it
    .to(state, { fw: 1, msg: 1, ease: 'none', duration: 3 });                // 5. fireworks + the greeting
  addEventListener('resize', () => { resize(); ScrollTrigger.refresh(); });
}
function autoplay() {
  document.getElementById('hint').remove();
  const t0 = performance.now();
  (function tick(now) {
    const s = (now - t0) / 1000;
    state.t = Math.min(CITY_END, s);
    state.zoom = easeOut(clamp01((s - 24.5) / 4)) * 0.5 + clamp01((s - CITY_END) / 4) * 0.5;
    state.globe = clamp01((s - CITY_END) / 4);
    const r0 = CITY_END + 4;
    state.river = clamp01((s - r0) / 4); state.c = clamp01((s - r0) / 7);
    state.fw = state.msg = clamp01((s - r0 - 7) / 3);
    requestAnimationFrame(tick);
  })(t0);
  addEventListener('resize', resize);
}

Promise.race([
  Promise.all([document.fonts.load(`14px "JetBrains Mono"`), document.fonts.load(`bold 40px "Noto Sans Thai"`, 'สุข')]),
  new Promise((r) => setTimeout(r, 1500)),
]).catch(() => {}).finally(start);

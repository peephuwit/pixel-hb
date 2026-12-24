#!/usr/bin/env node
// ASCII Christmas tree in a real terminal.
// Usage:  node terminal.js YourName            (Ctrl+C to quit, R to replay)
//         node terminal.js YourName --t=20     (start at second 20)
//         node terminal.js YourName --once     (print a single frame and exit)
const { buildScene, createFrame, layoutFor, makeSnow, render, PHASES } = require('./core.js');

const args = process.argv.slice(2);
const once = args.includes('--once');
const startAt = +((args.find((a) => a.startsWith('--t=')) || '--t=0').slice(4));
const name = args.filter((a) => !a.startsWith('--')).join(' ') || 'ฉันเอง';
const MSG = '✦  สุขสันต์วันคริสต์มาส  ✦', FROM = 'จาก ' + name;
const out = process.stdout;
const ASPECT = 2.1, FOOT = 3, FPS = 20;

// Thai vowels/tone marks that take no column of their own
const isMark = (ch) => {
  const c = ch.codePointAt(0);
  return c === 0x0e31 || (c >= 0x0e34 && c <= 0x0e3a) || (c >= 0x0e47 && c <= 0x0e4e);
};
// split into clusters of one base char + its marks (each cluster = 1 column)
const clusters = (s) => [...s].reduce((acc, ch) => {
  if (isMark(ch) && acc.length) acc[acc.length - 1] += ch; else acc.push(ch);
  return acc;
}, []);
const center = (s, cols) => ' '.repeat(Math.max(0, (cols - clusters(s).length) >> 1)) + s;
const q = (v) => ((v >> 3) << 3) | 4;     // fewer distinct colours -> fewer escape codes

// letters of the message appear in a shuffled order, like snow settling
function reveal(text, p) {
  const cl = clusters(text), n = cl.length;
  return cl.map((c, i) => {
    if (c === ' ') return c;
    const order = ((i * 7919) % n) / n;
    return order < p ? c : order < p + 0.3 ? '*' : ' ';
  }).join('');
}

const S = buildScene(2026);
let F, L, snow;
function resize() {
  const cols = out.columns || 80, rows = Math.max(10, (out.rows || 34) - FOOT);
  F = createFrame(cols, rows); L = layoutFor(cols, rows, ASPECT);
  snow = makeSnow((cols * rows / 70) | 0, cols, rows);
  if (!once) out.write('\x1b[2J');
}

let t0 = Date.now() - startAt * 1000, last = Date.now();
function frame() {
  const now = Date.now(), t = once ? startAt : (now - t0) / 1000;
  const dt = Math.min(0.2, (now - last) / 1000); last = now;
  render(S, F, t, dt, L, snow);
  const { cols, rows, ch, rgb, glow } = F;
  let s = once ? '' : '\x1b[H', cur = '';
  for (let r = 0; r < rows; r++) {
    if (!once) s += `\x1b[${r + 1};1H`;
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (ch[i] === ' ') { s += ' '; continue; }
      const code = `\x1b[${glow[i] ? 1 : 22};38;2;${q(rgb[i][0])};${q(rgb[i][1])};${q(rgb[i][2])}m`;
      if (code !== cur) { s += code; cur = code; }
      s += ch[i];
    }
    if (once) { s += '\x1b[0m\n'; cur = ''; }
  }

  const line = (n, text) => `\x1b[0m${once ? '' : `\x1b[${rows + n};1H\x1b[K`}${text}\x1b[0m${once ? '\n' : ''}`;
  s += line(1, '');

  const p = Math.max(0, Math.min(1, (t - PHASES.message[0]) / (PHASES.message[1] - PHASES.message[0])));
  s += line(2, t < PHASES.message[0] ? '' : `\x1b[1;38;2;245;235;210m${center(reveal(MSG, p * 1.3), cols)}`);
  s += line(3, t < PHASES.message[0] ? '' : `\x1b[1;38;2;240;190;80m${center(reveal(FROM, p * 1.3 - 0.3), cols)}`);
  out.write(s);
}

resize();
if (once) { frame(); process.exit(0); }

const restore = () => { out.write('\x1b[0m\x1b[?25h\x1b[?1049l'); process.exit(0); };
out.write('\x1b[?1049h\x1b[?25l');        // alternate screen + hide cursor
process.on('SIGINT', restore);
process.on('SIGTERM', restore);
out.on('resize', resize);
if (process.stdin.isTTY) {
  process.stdin.setRawMode(true);
  process.stdin.on('data', (k) => {
    const key = k.toString();
    if (key === '\x03' || key === 'q') restore();
    if (key === 'r' || key === 'R') { t0 = Date.now(); out.write('\x1b[2J'); }
  });
}
setInterval(frame, 1000 / FPS);

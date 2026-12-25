// Pace probe (task 176): a fixed-dt bot run must not depend on how fast the
// page runs. Plays each case twice at the gate's settings - once on a fresh page
// at normal speed, once on a fresh page CPU-throttled - traces every frame (rat,
// hand, hits, HP, yanks) and reports the first frame where the two differ.
//
//   node dev/pace-probe.mjs                         gate's L12 s7 and L1 s42, 6x throttle
//   node dev/pace-probe.mjs --cases 12s7,8s42 --throttle 4
//   node dev/pace-probe.mjs --history               also run the gate's earlier cases
//                                                   first on the throttled page
//
// A case is level, s(tandard) or h(eavy), seed: 12s7 = L12 standard seed 7.
// Exits 1 if any case differs. Until 2026-12-26 runBot timed its yanks by the
// wall clock, and throttling alone flipped L12 s7 from FAILED to SHATTER.

import { chromium } from 'playwright';
import { startServer } from './serve.mjs';

const argv = process.argv.slice(2);
const arg = (f, d) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : d; };
const parse = s => {
  const m = /^(\d+)([sh])(\d+)$/.exec(s);
  if (!m) throw new Error(`bad case ${s}; use e.g. 12s7`);
  return { level: +m[1], variant: m[2] === 'h' ? 'heavy' : 'standard', seed: +m[3] };
};
const cases = arg('--cases', '12s7,1s42').split(',').map(parse);
const THROTTLE = Number(arg('--throttle', 6));
const HISTORY = argv.includes('--history');
// The gate's cases before its L12 one (dev/gate.mjs CASES).
const GATE_BEFORE = ['1s42', '1h42', '8s42', '11s7'].map(parse);
const FIXED_DT = 1 / 60;          // the gate's
const TIMEOUT_MS = 120000;        // wall clock: a deadline, not an input

const { base, close } = await startServer();
const browser = await chromium.launch();
let pageErrors = 0;

async function openPage(throttle) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', () => { pageErrors++; });
  if (throttle > 1) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  }
  await page.goto(`${base}/?dev=1`, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window.__ratsmash === 'object', null, { timeout: 60000 });
  return page;
}

// Gate-shaped: beginRun, a 200 ms wait, then runBot, with a per-frame trace.
async function play(page, c) {
  await page.evaluate(o => window.__ratsmash.beginRun(o), { ...c, source: 'gate' });
  await page.waitForTimeout(200);
  return page.evaluate(async ({ c, FIXED_DT, TIMEOUT_MS }) => {
    const R = window.__ratsmash;
    const P = R.physics;
    const r4 = v => Math.round(v * 1e4) / 1e4;
    const frames = [];
    let live = true;
    // Started on the next frame, after runBot's own beginRun has restarted the
    // level: the gate's 200 ms spawn wait is wall clock and may differ.
    requestAnimationFrame(function log() {
      if (!live) return;
      const b = P.getRatBody();
      const h = P.getPivot();
      const s = R.state();
      frames.push(JSON.stringify({
        rat: b ? [r4(b.position.x), r4(b.position.y), r4(b.velocity.x), r4(b.velocity.y)] : null,
        hand: h ? [r4(h.x), r4(h.y)] : null,
        hp: s.hp, hits: s.hitCount, state: s.gameState, yanks: s.run?.yanks ?? null,
      }));
      requestAnimationFrame(log);
    });
    const res = await R.runBot({ ...c, policy: 'pump', fixedDt: FIXED_DT, source: 'gate',
      yankEvery: 1.5, timeoutMs: TIMEOUT_MS });
    live = false;
    const s = res.document?.summary;
    return {
      result: res.timedOut ? 'TIMEOUT' : s ? `${s.outcome}, ${s.hitCount} hits` : 'no document',
      frames,
    };
  }, { c, FIXED_DT, TIMEOUT_MS });
}

let differing = 0;
for (const c of cases) {
  const name = `L${c.level} ${c.variant} seed ${c.seed}`;
  const normal = await openPage(1);
  const slow = await openPage(THROTTLE);
  if (HISTORY) for (const b of GATE_BEFORE) await play(slow, b);
  const a = await play(normal, c);
  const b = await play(slow, c);
  await normal.close();
  await slow.close();
  const n = Math.min(a.frames.length, b.frames.length);
  let first = -1;
  for (let i = 0; i < n; i++) if (a.frames[i] !== b.frames[i]) { first = i; break; }
  if (first < 0 && a.frames.length !== b.frames.length) first = n;
  const same = first < 0 && a.result === b.result;
  if (!same) differing++;
  console.log(`${same ? 'IDENTICAL' : 'DIFFERENT'}  ${name}: normal ${a.result} | ${THROTTLE}x throttled${HISTORY ? ' after the gate cases' : ''} ${b.result}`
    + (first >= 0 ? ` - first difference at frame ${first}:\n    normal    ${a.frames[first]}\n    throttled ${b.frames[first]}` : ''));
}
console.log(`pace probe: ${cases.length - differing}/${cases.length} identical, differing ${differing}, page errors ${pageErrors}`);
await browser.close();
await close();
process.exit(differing || pageErrors ? 1 : 0);

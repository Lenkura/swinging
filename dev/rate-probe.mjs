// Frame-rate probe (task 239). Drives hand paths defined in seconds - never
// per frame, and not steered by the rat - at fixed steps of 1/60 s and 1/165 s,
// and reports the rat's speed in two windows:
//
//   start-up  0-0.3 s simulated: the peak (the yank when the tail first goes taut)
//   steady    2-8 s simulated:   mean and max (the swing itself)
//
// Each path is a circle: a radius, a speed (rev/s) and a start phase. One
// trajectory moves ~2x with how it starts (measured 2026-12-25), so a single
// path cannot tell a rate effect from chance; the phases are the noise floor,
// and the verdict compares the two rates over every path, paired.
//
//   node dev/rate-probe.mjs                           shipped arm, time glide
//   node dev/rate-probe.mjs --arms shipped,taut0 --glide frame,time
//   node dev/rate-probe.mjs --target on,off           with and without target contacts
//
// Glide is runBot's opening glide (openingGlidePerS): 'time' is its default,
// 1440 px/s at any rate; 'frame' is the pre-2026-12-25 behaviour, 24 px per
// FRAME, kept to reproduce the artefact it caused (28 vs 80 start-up peaks).
//
// The policy ignores the seed. Each run gets a fresh page; that was needed until
// task 176 moved runBot's yank clock off the wall (2026-12-26). Results go
// to a new folder under dev/runs/rate-probe/ (gitignored). Speeds are Matter's
// units, px per 60 Hz step.

import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { execSync } from 'node:child_process';
import { chromium } from 'playwright';
import { startServer, PROJECT_ROOT } from './serve.mjs';

const ARMS = {
  shipped: '',
  taut0: '&taut=0',
};
const GLIDE_PX_PER_S = 1440;   // runBot's default openingGlidePerS
const GLIDE_PX_PER_FRAME = 24; // the old per-frame glide

const argv = process.argv.slice(2);
const arg = (f, d) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : d; };
const list = (f, d) => arg(f, d).split(',');
const armNames = list('--arms', 'shipped');
for (const a of armNames) if (!(a in ARMS)) throw new Error(`unknown arm ${a}; known: ${Object.keys(ARMS).join(', ')}`);
const glides = list('--glide', 'time');
for (const g of glides) if (g !== 'frame' && g !== 'time') throw new Error(`unknown glide ${g}; use frame or time`);
const RATES = list('--rates', '60,165').map(Number);
const RADII = list('--radii', '50,90').map(Number);
const REVS = list('--revs', '0.9,1.4').map(Number);
const PHASES = list('--phases', '0,120,240').map(Number);
// 'off' moves L1's target out of the arena on the first swinging frame (the path
// keeps the centre it had), so the steady window has no contacts to resolve -
// whatever rate gap remains is the swing itself (task 239, 2026-12-25).
const TARGETS = list('--target', 'on');
for (const t of TARGETS) if (t !== 'on' && t !== 'off') throw new Error(`unknown target ${t}; use on or off`);
const WORKERS = Number(arg('--workers', 4));
const TIMEOUT_MS = Number(arg('--timeout', 90000));

const PATHS = [];
for (const radius of RADII) for (const revs of REVS) for (const phase of PHASES) PATHS.push({ radius, revs, phase });
const pathKey = p => `r${p.radius} ${p.revs}rev ${p.phase}deg`;

const jobs = [];
for (const arm of armNames) for (const glide of glides) for (const target of TARGETS) for (const path of PATHS) for (const hz of RATES) {
  jobs.push({ arm, glide, target, path, hz });
}

let gitCommit = 'unknown';
try { gitCommit = execSync('git rev-parse --short HEAD', { cwd: PROJECT_ROOT }).toString().trim(); } catch {}

const { base, close } = await startServer();
const browser = await chromium.launch();
const results = [];
let errors = 0;
const queue = [...jobs];

async function worker() {
  while (queue.length) {
    const job = queue.shift();
    if (!job) break;
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.on('pageerror', () => { errors++; });
    await page.goto(`${base}/?dev=1${ARMS[job.arm]}`, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window.__ratsmash === 'object');
    const dt = 1 / job.hz;
    const openingGlidePerS = job.glide === 'time' ? GLIDE_PX_PER_S : GLIDE_PX_PER_FRAME / dt;
    const r = await page.evaluate(async ({ dt, path, openingGlidePerS, timeoutMs, targetOff }) => {
      const bot = await import('/js/dev/bot.js');
      const R = window.__ratsmash;
      window.__rateHits = { at2: null, atEnd: null };
      bot.POLICIES.rateCircle = () => {
        let frames = 0;
        let centre = null;
        window.__rateSpeeds = [];
        return ({ rat, target, stringLength }) => {
          const t = frames * dt;
          if (rat) window.__rateSpeeds.push([t, Math.hypot(rat.vx, rat.vy)]);
          if (!centre) {
            if (!target) return null;
            // Centre above-left of L1's target, as the 2026-12-25 probe used.
            centre = { x: target.x - stringLength * 0.9, y: target.y - stringLength * 0.6 };
            if (targetOff) {
              for (const b of R.physics.getTargetBodies()) {
                window.Matter.Body.setStatic(b, true);
                window.Matter.Body.setPosition(b, { x: -10000, y: -10000 });
              }
            }
          }
          if (t >= 2 && window.__rateHits.at2 === null) window.__rateHits.at2 = R.telemetry.snapshot()?.hits ?? 0;
          if (t >= 8) {
            // Done: end the run here rather than wait for a clear or the timeout.
            window.__rateHits.atEnd = R.telemetry.snapshot()?.hits ?? 0;
            R.telemetry.endRun({ outcome: 'PROBE', score: 0, hitCount: window.__rateHits.atEnd, send: false });
            return null;
          }
          frames++;
          const cx = centre.x, cy = centre.y;
          const a = 2 * Math.PI * path.revs * t + path.phase * Math.PI / 180;
          return { x: cx + path.radius * Math.cos(a), y: cy + path.radius * Math.sin(a) };
        };
      };
      const res = await window.__ratsmash.runBot({
        level: 1, seed: 1, policy: 'rateCircle', fixedDt: dt, timeoutMs, openingGlidePerS, source: 'bot',
      });
      const sp = window.__rateSpeeds;
      const start = sp.filter(([t]) => t < 0.3);
      const peak = start.reduce((m, x) => (x[1] > m[1] ? x : m), [0, 0]);
      const steady = sp.filter(([t]) => t >= 2 && t < 8).map(x => x[1]);
      return {
        startPeak: peak[1], startPeakAt: peak[0],
        steadyMean: steady.length ? steady.reduce((a, b) => a + b, 0) / steady.length : null,
        steadyMax: steady.length ? Math.max(...steady) : null,
        simS: sp.length ? sp.at(-1)[0] : 0, timedOut: res?.timedOut,
        // Contacts with the target inside the steady window (null: the run
        // ended before 8 s, e.g. the target was destroyed).
        steadyHits: window.__rateHits.atEnd === null ? null : window.__rateHits.atEnd - (window.__rateHits.at2 ?? 0),
        targetsLeft: R.physics.getTargetBodies().length,
      };
    }, { dt, path: job.path, openingGlidePerS, timeoutMs: TIMEOUT_MS, targetOff: job.target === 'off' });
    await page.close();
    results.push({ ...job, ...r });
  }
}
try {
  await Promise.all(Array.from({ length: Math.min(WORKERS, jobs.length) }, worker));
} finally {
  await browser.close();
  await close();
}

const r1 = v => (v == null ? null : Math.round(v * 10) / 10);
const median = a => {
  const s = a.filter(x => x != null).sort((x, y) => x - y);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const [lo, hi] = [Math.min(...RATES), Math.max(...RATES)];

// Per path: the two rates side by side.
const pathRows = [];
const summary = [];
for (const arm of armNames) for (const glide of glides) for (const target of TARGETS) {
  const pairs = [];
  for (const path of PATHS) {
    const at = hz => results.find(x => x.arm === arm && x.glide === glide && x.target === target && x.hz === hz && pathKey(x.path) === pathKey(path));
    const a = at(lo), b = at(hi);
    pairs.push({ a, b });
    pathRows.push({
      arm, glide, target, path: pathKey(path),
      [`start ${lo}`]: r1(a?.startPeak), [`start ${hi}`]: r1(b?.startPeak),
      [`steady mean ${lo}`]: r1(a?.steadyMean), [`steady mean ${hi}`]: r1(b?.steadyMean),
      [`steady max ${lo}`]: r1(a?.steadyMax), [`steady max ${hi}`]: r1(b?.steadyMax),
      [`hits ${lo}/${hi}`]: `${a?.steadyHits ?? '-'}/${b?.steadyHits ?? '-'}`,
      short: [a, b].filter(x => !x || x.simS < 8).length,
    });
  }
  const full = pairs.filter(p => p.a && p.b && p.a.steadyMean != null && p.b.steadyMean != null);
  const mLo = median(full.map(p => p.a.steadyMean)), mHi = median(full.map(p => p.b.steadyMean));
  const hiAbove = full.filter(p => p.b.steadyMean > p.a.steadyMean).length;
  const ratio = mLo ? mHi / mLo : null;
  // Criterion written before the first multi-path run (2026-12-25, item 251):
  // equal when the high-rate median steady mean is within 15% of the low-rate
  // one AND the paired paths do not land 10+ of 12 (5/6 of them) on one side.
  const lopsided = full.length && Math.max(hiAbove, full.length - hiAbove) >= Math.ceil(full.length * 5 / 6);
  const verdict = ratio == null ? 'no data'
    : Math.abs(ratio - 1) <= 0.15 && !lopsided ? 'EQUAL'
    : Math.abs(ratio - 1) > 0.15 && lopsided ? 'RATE-DEPENDENT'
    : 'UNCLEAR';
  summary.push({
    arm, glide, target, paths: full.length,
    [`start peak med ${lo}`]: r1(median(pairs.map(p => p.a?.startPeak))),
    [`start peak med ${hi}`]: r1(median(pairs.map(p => p.b?.startPeak))),
    [`steady mean med ${lo}`]: r1(mLo), [`steady mean med ${hi}`]: r1(mHi),
    ratio: ratio == null ? null : Math.round(ratio * 100) / 100,
    [`${hi} above`]: `${hiAbove}/${full.length}`,
    [`steady max med ${lo}`]: r1(median(full.map(p => p.a.steadyMax))),
    [`steady max med ${hi}`]: r1(median(full.map(p => p.b.steadyMax))),
    verdict,
  });
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = join(PROJECT_ROOT, 'dev', 'runs', 'rate-probe', stamp);
await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, 'results.json'), JSON.stringify({ gitCommit, rates: RATES, paths: PATHS, results, summary }, null, 2));

console.log(`rate probe - commit ${gitCommit}, L1, ${PATHS.length} paths, speeds px per 60 Hz step`);
console.table(pathRows);
console.table(summary);
console.log(`page errors ${errors}`);
console.log(`results: ${outDir}`);

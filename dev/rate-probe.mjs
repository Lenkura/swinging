// Frame-rate probe (task 239). Drives the SAME hand path - defined in seconds,
// never per frame, and not steered by the rat - at fixed steps of 1/60 s and
// 1/165 s, and reports the rat's speed in two windows:
//
//   start-up  0-0.3 s simulated: the peak (the yank when the tail first goes taut)
//   steady    2-8 s simulated:   mean and max (the swing itself)
//
// If the physics is frame-rate independent, the two rates read alike.
//
//   node dev/rate-probe.mjs                         arms shipped,taut0; glide frame,time
//   node dev/rate-probe.mjs --arms shipped --glide time --seeds 2
//
// Arms are URL settings (see ARMS). Glide is the bot's opening glide: runBot
// moves the hand at most `openingGlide` px per FRAME until it first reaches the
// policy's target, so its speed depends on frame rate - 24 px/frame is 1440 px/s
// at 60 Hz and 3960 px/s at 165 Hz. 'frame' keeps the harness default (what the
// 2026-12-25 measurement used); 'time' converts it to 1440 px/s at any rate, so
// at 60 Hz the two are the same run.
//
// Each run gets a fresh page: fixed-dt bot runs are not independent of earlier
// runs on the same page (task 176). Results go to a new folder under
// dev/runs/rate-probe/ (gitignored). Speeds are Matter's units, px per 60 Hz step.

import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { execSync } from 'node:child_process';
import { chromium } from 'playwright';
import { startServer, PROJECT_ROOT } from './serve.mjs';

const ARMS = {
  shipped: '',
  taut0: '&taut=0',
};
const GLIDE_PX_PER_FRAME = 24;   // runBot's default openingGlide
const GLIDE_PX_PER_S = GLIDE_PX_PER_FRAME * 60;

const argv = process.argv.slice(2);
const arg = (f, d) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : d; };
const armNames = arg('--arms', 'shipped,taut0').split(',');
for (const a of armNames) if (!(a in ARMS)) throw new Error(`unknown arm ${a}; known: ${Object.keys(ARMS).join(', ')}`);
const glides = arg('--glide', 'frame,time').split(',');
for (const g of glides) if (g !== 'frame' && g !== 'time') throw new Error(`unknown glide ${g}; use frame or time`);
const RATES = arg('--rates', '60,165').split(',').map(Number);
const SEEDS = Array.from({ length: Number(arg('--seeds', 4)) }, (_, i) => i + 1);
const TIMEOUT_MS = Number(arg('--timeout', 30000));

let gitCommit = 'unknown';
try { gitCommit = execSync('git rev-parse --short HEAD', { cwd: PROJECT_ROOT }).toString().trim(); } catch {}

const { base, close } = await startServer();
const browser = await chromium.launch();
const rows = [];
let errors = 0;
try {
  for (const arm of armNames) for (const glide of glides) for (const hz of RATES) {
    const runs = [];
    for (const seed of SEEDS) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      page.on('pageerror', () => { errors++; });
      await page.goto(`${base}/?dev=1${ARMS[arm]}`, { waitUntil: 'load' });
      await page.waitForFunction(() => typeof window.__ratsmash === 'object');
      const dt = 1 / hz;
      const openingGlide = glide === 'time' ? GLIDE_PX_PER_S * dt : GLIDE_PX_PER_FRAME;
      runs.push(await page.evaluate(async ({ dt, seed, openingGlide, timeoutMs }) => {
        const bot = await import('/js/dev/bot.js');
        // Hand circles a point above-left of L1's target: 1.2 rev/s, radius 70 px.
        bot.POLICIES.rateCircle = () => {
          let frames = 0;
          window.__rateSpeeds = [];
          return ({ rat, target, stringLength }) => {
            const t = frames * dt;
            if (rat) window.__rateSpeeds.push([t, Math.hypot(rat.vx, rat.vy)]);
            if (!target) return null;
            frames++;
            const cx = target.x - stringLength * 0.9, cy = target.y - stringLength * 0.6;
            const a = 2 * Math.PI * 1.2 * t;
            return { x: cx + 70 * Math.cos(a), y: cy + 70 * Math.sin(a) };
          };
        };
        const res = await window.__ratsmash.runBot({
          level: 1, seed, policy: 'rateCircle', fixedDt: dt, timeoutMs, openingGlide, source: 'bot',
        });
        const sp = window.__rateSpeeds;
        const inWin = (a, b) => sp.filter(([t]) => t >= a && t < b);
        const start = inWin(0, 0.3);
        const peak = start.reduce((m, x) => (x[1] > m[1] ? x : m), [0, 0]);
        const steady = inWin(2, 8).map(x => x[1]);
        return {
          startPeak: peak[1], startPeakAt: peak[0],
          steadyMean: steady.length ? steady.reduce((a, b) => a + b, 0) / steady.length : null,
          steadyMax: steady.length ? Math.max(...steady) : null,
          steadyN: steady.length, simS: sp.length ? sp.at(-1)[0] : 0,
          physics: res?.document?.physics ?? null, timedOut: res?.timedOut,
        };
      }, { dt, seed, openingGlide, timeoutMs: TIMEOUT_MS }));
      await page.close();
    }
    const r1 = v => (v == null ? null : Math.round(v * 10) / 10);
    const med = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); return s.length ? s[(s.length - 1) >> 1] : null; };
    rows.push({
      arm, glide, hz,
      'start peak (per seed)': runs.map(r => r1(r.startPeak)).join(' '),
      'peak at s': runs.map(r => r.startPeakAt.toFixed(3)).join(' '),
      'start peak med': r1(med(runs.map(r => r.startPeak))),
      'steady mean med': r1(med(runs.map(r => r.steadyMean))),
      'steady max med': r1(med(runs.map(r => r.steadyMax))),
      'short runs': runs.filter(r => r.simS < 8).length,
      runs,
    });
  }
} finally {
  await browser.close();
  await close();
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = join(PROJECT_ROOT, 'dev', 'runs', 'rate-probe', stamp);
await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, 'results.json'), JSON.stringify({ gitCommit, rates: RATES, seeds: SEEDS, rows }, null, 2));

console.log(`rate probe - commit ${gitCommit}, L1, seeds ${SEEDS.join(',')}, speeds px per 60 Hz step`);
console.table(rows.map(({ runs, ...r }) => r));
console.log(`page errors ${errors}`);
console.log(`results: ${outDir}`);

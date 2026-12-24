// Dev telemetry - structured per-run instrumentation.
//
// Loaded only under ?dev=1 (main.js dynamic-imports it), so a normal player
// never fetches this file. One schema serves all three sources - human runs,
// bot runs and gate runs - tagged by `source`, so a bot number and a human
// number are always directly comparable.
//
// Reads state, never writes it: nothing here may influence gameplay.

import { LAYOUT_VERSION } from '../levels.js';
import { measureSpinUp, measureRecovery } from './spinup.js';
import { describePhysics } from './settings.js';

// 2 (2026-09-26, task 198): `physics` settings block, and stretch, tugs,
// spinUp and recovery in the summary. A v1 run has no `physics` - its settings
// are UNKNOWN, not the shipped defaults: heft existed from 2026-09-22 and a v1
// run could have used it.
// 3 (2026-09-26): recovery re-defined (measured from the post-hit low, see
// measureRecovery) and reported to 50 AND 100. Schema-2 recovery values are
// wrong - near-universally 0 - and must not be pooled with these.
export const SCHEMA_VERSION = 3;

// Absolute speeds (px/step) - see spinup.js for why never a fraction of peak.
export const SPINUP_SPEEDS = [50, 100, 200, 400];
export const RECOVERY_SPEEDS = [50, 100];

const RUN_STORE_KEY = 'yoyo_dev_runs';   // separate from yoyo_progress
// Measured 2026-09-13, not estimated: a stored run is 1.4-2.3 KB (the raw
// per-frame arrays are deleted below and the series is downsampled), so a long
// human run is nearer 4 KB. localStorage allows ~5 MB per origin - note that
// navigator.storage.estimate() reports the whole-origin budget, which is much
// larger and NOT the localStorage cap. 100 runs is 200-400 KB, under 10% of it.
// store() already warns and continues if a write ever fails, so overshooting
// costs a run, not a playtest.
const MAX_STORED_RUNS = 100;
// The count cap alone does not bound the size: a few runs of hours each could
// still fill the quota, and yoyo_progress shares it - a full store makes the
// player's own save fail. So the store is also held to this many characters
// (localStorage counts UTF-16 units, ~5 M per origin): under a third of it.
const MAX_STORE_CHARS = 1_500_000;
const SERIES_HZ = 20;                    // downsample the frame series for storage
// Per-run ceilings on what is kept, so one pathological run (a rat wedged on a
// bumper for minutes) cannot make its own document unstorable. Anything past a
// ceiling is counted in the summary's `dropped`, never discarded silently.
const MAX_HITS_PER_RUN = 5000;           // hits array: damage, grazes, bumpers, skips
const MAX_SERIES_POINTS = 12000;         // 10 minutes at SERIES_HZ
const MAX_CAPTURED_ERRORS = 200;         // per run: startRun clears the list

let run = null;          // the run in progress, or null
let meta = {};           // extra fields injected by a runner (git commit, bot policy...)
let errorsHooked = false;
const capturedErrors = [];
let errorsDropped = 0;   // errors past MAX_CAPTURED_ERRORS this run, still counted

function captureError(entry) {
  if (capturedErrors.length < MAX_CAPTURED_ERRORS) capturedErrors.push(entry);
  else errorsDropped++;
}

// --- error capture -------------------------------------------------------

// Hooked once per page, not per run: an error thrown during PICKER still
// matters, and attributing it to the next run is better than dropping it.
function hookErrors() {
  if (errorsHooked) return;
  errorsHooked = true;
  window.addEventListener('error', e => {
    captureError({ kind: 'error', message: e.message, source: `${e.filename}:${e.lineno}` });
  });
  window.addEventListener('unhandledrejection', e => {
    captureError({ kind: 'unhandledrejection', message: String(e.reason) });
  });
  const origError = console.error.bind(console);
  console.error = (...args) => {
    captureError({ kind: 'console.error', message: args.map(String).join(' ') });
    origError(...args);
  };
}

// --- stats helpers -------------------------------------------------------

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i];
}

function summarise(values) {
  if (!values.length) return { n: 0, min: 0, p50: 0, p90: 0, p95: 0, max: 0, mean: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const sum = values.reduce((a, b) => a + b, 0);
  return {
    n: values.length,
    min: round(sorted[0]),
    p50: round(percentile(sorted, 50)),
    p90: round(percentile(sorted, 90)),
    p95: round(percentile(sorted, 95)),
    max: round(sorted[sorted.length - 1]),
    mean: round(sum / values.length),
  };
}

const round = n => Math.round(n * 100) / 100;

// --- public API ----------------------------------------------------------

/** Fields merged into every subsequent run document (git commit, bot policy, seed...). */
export function setMeta(extra) {
  meta = { ...meta, ...extra };
}

export function startRun({ level, levelName, variant, source = 'human', seed = null, physics = null }) {
  hookErrors();
  capturedErrors.length = 0;
  errorsDropped = 0;   // reset with the list, or one noisy run inflates every later run's count
  run = {
    schemaVersion: SCHEMA_VERSION,
    startedAt: new Date().toISOString(),
    source,
    seed,
    level,
    levelName,
    // Which layout `level` refers to - level ids are reused across re-lays, so
    // runs from different layouts must never be pooled. Absent = layout 1.
    layoutVersion: LAYOUT_VERSION,
    variant,
    // The dev physics knobs this run was played on (heft, drag, taut, rope...).
    // Group by these as well as by layoutVersion: a heft-25 run and a shipped
    // run of the same level are different experiments (L0468).
    physics,
    meta: { ...meta, userAgent: navigator.userAgent },
    hits: [],
    // Full-resolution values feed the stats; the stored series is downsampled.
    _speeds: [],
    _frameMs: [],
    _bend: [],
    _stretch: [],
    _swing: [],   // { t, vx, speed } per swinging frame, for spin-up and recovery
    _pointerSpeed: [],
    _handSpeed: [],
    _handHeld: 0,
    _prevPointer: null,
    _prevHand: null,
    ropeContacts: 0,
    ropeBumperContacts: 0,
    yanks: 0,
    series: { t: [], speed: [], hp: [] },
    dropped: {},   // records past a per-run ceiling, by kind; see noteDropped
    _lastSampleT: -Infinity,
    _t: 0,
    outcome: null,
    score: 0,
  };
  return run;
}

/**
 * One call per frame from gameLoop.
 * @param rawFrameMs true wall-clock delta (NOT the clamped dt) - clamping would
 *   hide exactly the long frames we want to find.
 */
export function sampleFrame({ dt, rawFrameMs, state, speed, normalizedSpeed, hp, ropeBend = 0, ropeContacts = 0, ropeBumperContacts = 0, yanks = 0, vx = 0, stretch = null, pointer = null, hand = null }) {
  if (!run) return;
  // Hand speed (task 212): px per SECOND, so a 60 Hz and a 165 Hz run compare.
  // Held back = the hand is more than 1px from where the pointer asks it to be,
  // which only happens while handcap is limiting it.
  if (state === 'SWINGING' && pointer && hand && dt > 0) {
    if (run._prevPointer) {
      run._pointerSpeed.push(Math.hypot(pointer.x - run._prevPointer.x, pointer.y - run._prevPointer.y) / dt);
      run._handSpeed.push(Math.hypot(hand.x - run._prevHand.x, hand.y - run._prevHand.y) / dt);
      if (Math.hypot(pointer.x - hand.x, pointer.y - hand.y) > 1) run._handHeld++;
    }
    run._prevPointer = { x: pointer.x, y: pointer.y };
    run._prevHand = { x: hand.x, y: hand.y };
  }
  // Rope metrics: bend is total turning along the rope in radians, which is
  // what separates a real wrap from the rope merely touching something.
  if (state === 'SWINGING') {
    run._bend.push(ropeBend);
    run.ropeContacts = ropeContacts;
    run.ropeBumperContacts = ropeBumperContacts;
    run.yanks = yanks;
    if (stretch != null) run._stretch.push(stretch);
  }
  run._t += dt;
  run._frameMs.push(rawFrameMs);
  // Speed is only meaningful while swinging; sampling RESULT frames would
  // drag every percentile toward zero.
  if (state === 'SWINGING') {
    run._speeds.push(speed);
    // Same clock as hit times (run._t after this frame's dt), so recovery can
    // match each hit to the frames after it.
    run._swing.push({ t: run._t, vx, speed });
  }

  if (run._t - run._lastSampleT >= 1 / SERIES_HZ) {
    run._lastSampleT = run._t;
    if (run.series.t.length >= MAX_SERIES_POINTS) { noteDropped('series'); return; }
    run.series.t.push(round(run._t));
    run.series.speed.push(round(speed));
    run.series.hp.push(round(hp));
  }
  void normalizedSpeed; // derived at read time from speed + variant maximum
}

export function recordHit(hit) {
  if (!run) return;
  if (run.hits.length >= MAX_HITS_PER_RUN) { noteDropped('hits'); return; }
  run.hits.push({ t: round(run._t), ...mapValues(hit, round) });
}

/**
 * Count a record that a ceiling kept out of the run - here or in physics.js
 * (a blade's GRAZE_RECORD_CAP) - so a capped distribution is visibly capped.
 * @param {string} kind  'hits', 'series', 'grazes'
 */
export function noteDropped(kind) {
  if (!run) return;
  run.dropped[kind] = (run.dropped[kind] || 0) + 1;
}

function mapValues(obj, fn) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) out[k] = typeof v === 'number' ? fn(v) : v;
  return out;
}

/**
 * @param {boolean} [send=true]  post the run to the dev server's capture route.
 *   Pass false when the caller amends the run afterwards (calibration mode adds
 *   its calibration block via amendLastRun) and call sendRun once it is final -
 *   otherwise the server captures the run WITHOUT the amendment, which is what
 *   happened to every calibration run from 2026-09-26 to 2026-09-28.
 */
export function endRun({ outcome, score, hitCount, taut = null, send = true }) {
  if (!run) return null;
  run.outcome = outcome;
  run.score = score;
  run.durationS = round(run._t);

  const damaging = run.hits.filter(h => h.kind === 'damage');
  const longFrames = run._frameMs.filter(ms => ms > 33.4).length;

  // Recovery is written onto each damaging hit, so a hit and its cost read
  // together; the summary keeps the never-recovered count beside the stats.
  // The killing hit (hpAfter 0) is excluded: the run ends on it, so it can
  // never recover, and counting it would put a spurious "never" in every
  // cleared run - hiding the real ones. It is counted as `final` instead.
  const measurable = damaging.filter(h => !(h.hpAfter <= 0));
  const recoveryBy = {};
  for (const sp of RECOVERY_SPEEDS) {
    const rec = measureRecovery(run._swing, measurable.map(h => h.t), sp);
    measurable.forEach((h, i) => { (h.recovery ??= {})[sp] = rec[i]; });
    const ok = rec.filter(r => r !== null);
    // No recovered hits means no statistics - NOT summarise's zeros, which the
    // report would read as "every hit cost nothing" when every hit cost all.
    recoveryBy[sp] = { never: rec.length - ok.length, ...(ok.length ? summarise(ok) : { n: 0 }) };
  }
  const spin = measureSpinUp(run._swing, SPINUP_SPEEDS);

  run.summary = {
    outcome,
    score,
    hitCount,
    hitsToClear: outcome === 'SHATTER' ? hitCount : null,
    timeToClearS: outcome === 'SHATTER' ? round(run._t) : null,
    damagingHits: damaging.length,
    shieldBreaks: run.hits.filter(h => h.kind === 'shield-break').length,
    shieldBlocks: run.hits.filter(h => h.kind === 'shield-block').length,
    // Contacts refused rather than scored (audit 2026-12-24): a target hit the
    // shield-wins rule took because the rat met an intact shield on the way,
    // and contacts inside the 0.35s hit cooldown. Absent - not 0 - on older runs.
    shieldShadowed: run.hits.filter(h => h.kind === 'shield-shadowed').length,
    cooldownSkips: run.hits.filter(h => h.kind === 'cooldown-skip').length,
    glancingHits: damaging.filter(h => h.angleFactor < 0.55).length,
    cleanHits: damaging.filter(h => h.angleFactor > 0.88).length,
    maxCombo: run.hits.reduce((m, h) => Math.max(m, h.combo || 0), 0),
    speed: summarise(run._speeds),
    damage: summarise(damaging.map(h => h.damage)),
    // Uncapped, so the tail stays visible after applyDamageCap flattens `damage`
    // to a ceiling. The 2026-09-13 cap was derived from exactly this series.
    rawDamage: summarise(damaging.map(h => h.rawDamage ?? h.damage)),
    angleFactor: summarise(damaging.map(h => h.angleFactor)),
    frameMs: summarise(run._frameMs),
    ropeBend: summarise(run._bend),
    ropeContacts: run.ropeContacts,
    // Task 237: is a bumper in the way? The rat's bumper contacts (each also a
    // kind 'bumper' entry in hits) and the tail's (a subset of ropeContacts).
    // Absent - not 0 - on runs recorded before these existed.
    ratBumperHits: run.hits.filter(h => h.kind === 'bumper').length,
    ropeBumperContacts: run.ropeBumperContacts,
    yanks: run.yanks,
    longFrames,
    longFramePct: run._frameMs.length ? round((longFrames / run._frameMs.length) * 100) : 0,
    errors: capturedErrors.length + errorsDropped,
    // Records a ceiling kept out of this run, by kind (hits, series, grazes).
    // Absent when nothing was dropped, and on runs recorded before it existed.
    ...(Object.keys(run.dropped).length ? { dropped: { ...run.dropped } } : {}),
    // --- schema 2 ---
    // Tail length over rest, per swinging frame at draw time. null = no rope.
    stretch: run._stretch.length ? {
      ...summarise(run._stretch),
      over15Pct: round((run._stretch.filter(s => s > 1.5).length / run._stretch.length) * 100),
    } : null,
    // taut pass: steps examined, steps that tugged the rat, and the
    // away-from-tail velocity each tug removed. checks 0 = taut was off.
    tugs: taut ? {
      checks: taut.checks,
      count: taut.tugs.length,
      ratePct: taut.checks ? round((taut.tugs.length / taut.checks) * 100) : 0,
      cut: summarise(taut.tugs),
    } : null,
    spinUp: { reached: spin.reached, swings: spin.swings },
    // Pointer and hand speed in px/s (task 212), and the share of swinging
    // frames the hand was held back by handcap. null on runs with no samples.
    pointerSpeed: run._pointerSpeed.length ? summarise(run._pointerSpeed) : null,
    handSpeed: run._handSpeed.length ? summarise(run._handSpeed) : null,
    handHeldPct: run._pointerSpeed.length ? round((run._handHeld / run._pointerSpeed.length) * 100) : null,
    // Seconds from each damaging hit back up to each speed; the killing hit is
    // excluded (`final`), a hit that never got back is counted, not dropped.
    recovery: {
      hits: measurable.length,
      final: damaging.length - measurable.length,
      to: recoveryBy,
    },
  };
  run.errors = [...capturedErrors];

  delete run._speeds; delete run._frameMs; delete run._bend; delete run._lastSampleT; delete run._t;
  delete run._stretch; delete run._swing;
  delete run._pointerSpeed; delete run._handSpeed; delete run._handHeld; delete run._prevPointer; delete run._prevHand;

  const finished = run;
  run = null;
  store(finished);
  if (send) sendToServer(finished);
  logSummary(finished);
  return finished;
}

/** Post a finished (and fully amended) run to the capture route - see endRun's `send`. */
export function sendRun(doc) {
  if (doc) sendToServer(doc);
}

/**
 * Hand the run to the dev server's capture route (task 200), fire-and-forget.
 * Only `npm run serve` keeps it; the rigs' servers discard it, and any other
 * server (python -m http.server) simply fails the request - either way the run
 * is already in localStorage, so a failure here costs nothing and is ignored.
 */
function sendToServer(doc) {
  try {
    const body = JSON.stringify(doc);
    // The 64 KB keepalive limit is in bytes; body.length counts UTF-16 units,
    // which undercounts any non-ASCII text (an error message, a level name).
    const bytes = new TextEncoder().encode(body).length;
    fetch('/__telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      // Survives the page closing straight after a run - but browsers refuse a
      // keepalive body over 64 KB outright, and a long run can exceed that.
      keepalive: bytes < 60000,
    }).then(res => {
      // The capture server answers 400 (not a run), 413 (too large) or 500
      // (could not write). Other servers' refusals (404, 501) just mean no
      // capture route, which is expected and stays quiet.
      if ([400, 413, 500].includes(res.status)) {
        console.warn(`[telemetry] dev server refused the run: ${res.status} - it is still in localStorage`);
      }
    }).catch(() => {});
  } catch { /* fetch unavailable - nothing to do */ }
}

/** True while a run is being recorded - lets the harness wait for completion. */
export function isRecording() { return run !== null; }

/**
 * Live view of the run in progress. The bot polls this to steer, and it is
 * what distinguishes "instrumentation is dead" from "the run just hasn't
 * finished yet" - a distinction endRun-only reporting cannot make.
 */
export function snapshot() {
  if (!run) return null;
  return {
    t: round(run._t),
    frames: run._frameMs.length,
    swingFrames: run._speeds.length,
    hits: run.hits.length,
    damagingHits: run.hits.filter(h => h.kind === 'damage').length,
    peakSpeed: run._speeds.length ? round(Math.max(...run._speeds)) : 0,
    peakBend: run._bend.length ? round(Math.max(...run._bend)) : 0,
    ropeContacts: run.ropeContacts,
    ratBumperHits: run.hits.filter(h => h.kind === 'bumper').length,
    ropeBumperContacts: run.ropeBumperContacts,
    // Drift of each damaging hit on a moving target (task 237), so the gate can
    // check it on a run that has not finished.
    drifts: run.hits.filter(h => h.kind === 'damage' && 'drift' in h).map(h => h.drift),
    yanks: run.yanks,
    lastSpeed: run._speeds.length ? round(run._speeds[run._speeds.length - 1]) : 0,
    totalDamage: round(run.hits.reduce((a, h) => a + (h.damage || 0), 0)),
    errors: capturedErrors.length + errorsDropped,
  };
}

// --- persistence ---------------------------------------------------------

let lastRun = null;

function store(doc) {
  lastRun = doc;
  try {
    const all = getRuns();
    all.push(doc);
    // Quota is finite; keep the newest N, and drop the oldest until the store
    // fits MAX_STORE_CHARS too. See both constants for the sizing.
    while (all.length > MAX_STORED_RUNS) all.shift();
    const sizes = all.map(d => JSON.stringify(d).length);
    let total = sizes.reduce((a, n) => a + n, 0) + all.length + 1;
    while (all.length > 1 && total > MAX_STORE_CHARS) { total -= sizes.shift() + 1; all.shift(); }
    localStorage.setItem(RUN_STORE_KEY, JSON.stringify(all));
  } catch (err) {
    // A full or unavailable localStorage must never break a playtest.
    console.warn('[telemetry] could not persist run:', err.message);
  }
}

/**
 * Merge fields into the most recently finished run and re-persist it.
 * endRun serialises to localStorage immediately, so anything computed after
 * it returns (a calibration block, a note) is lost unless written back.
 */
export function amendLastRun(patch) {
  if (!lastRun) return null;
  Object.assign(lastRun, patch);
  try {
    const all = getRuns();
    if (all.length) {
      all[all.length - 1] = lastRun;
      localStorage.setItem(RUN_STORE_KEY, JSON.stringify(all));
    }
  } catch (err) {
    console.warn('[telemetry] could not persist amendment:', err.message);
  }
  return lastRun;
}

export function getRuns() {
  try {
    return JSON.parse(localStorage.getItem(RUN_STORE_KEY) || '[]');
  } catch {
    return [];
  }
}

export function getLastRun() { return lastRun; }

export function clearRuns() {
  lastRun = null;
  try { localStorage.removeItem(RUN_STORE_KEY); } catch { /* nothing to do */ }
}

/** Download every stored run as one JSON file (the human-run export path). */
export function exportRuns() {
  const blob = new Blob([JSON.stringify(getRuns(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ratsmash-runs-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// --- console reporting ---------------------------------------------------

export { describePhysics };

function logSummary(doc) {
  const s = doc.summary;
  const spin = (s.spinUp?.reached || []).map(r => `${r.speed}:${r.reached ? `${r.t}s/${r.swings}sw` : '-'}`).join('  ');
  console.log(
    `%c[run] L${doc.level} ${doc.levelName} - ${doc.variant} - ${doc.source} - ${describePhysics(doc.physics)}`,
    'font-weight:bold',
    `\n  outcome        ${s.outcome}  score ${s.score}`,
    `\n  hits           ${s.hitCount} total, ${s.damagingHits} damaging`
      + `, ${s.glancingHits} glancing, ${s.cleanHits} clean`,
    `\n  hits to clear  ${s.hitsToClear ?? '-'}   time ${s.timeToClearS ?? '-'}s   max combo ${s.maxCombo}`,
    `\n  speed          p50 ${s.speed.p50}  p90 ${s.speed.p90}  peak ${s.speed.max}`,
    `\n  damage/hit     p50 ${s.damage.p50}  max ${s.damage.max}`,
    `\n  spin-up        ${spin}`,
    `\n  recovery       ${RECOVERY_SPEEDS.map(sp => { const r = s.recovery.to[sp]; return `to ${sp}: p50 ${r.p50 ?? '-'}s max ${r.max ?? '-'}s never ${r.never}/${s.recovery.hits}`; }).join('   ')}`,
    `\n  tail stretch   ${s.stretch ? `p50 ${s.stretch.p50}  p95 ${s.stretch.p95}  max ${s.stretch.max}  >1.5x ${s.stretch.over15Pct}%` : '-'}`,
    `\n  taut tugs      ${s.tugs ? `${s.tugs.count}/${s.tugs.checks} steps (${s.tugs.ratePct}%)  cut p50 ${s.tugs.cut.p50} max ${s.tugs.cut.max}` : 'off'}`,
    `\n  hand px/s      ${s.pointerSpeed ? `pointer p50 ${Math.round(s.pointerSpeed.p50)} p90 ${Math.round(s.pointerSpeed.p90)}  hand p90 ${Math.round(s.handSpeed.p90)}  held back ${s.handHeldPct}% of frames` : '-'}`,
    `\n  frame ms       p50 ${s.frameMs.p50}  p95 ${s.frameMs.p95}  long ${s.longFrames} (${s.longFramePct}%)`,
    `\n  errors         ${s.errors}`,
    `\n  __ratsmashTelemetry.exportRuns() to download ${getRuns().length} stored run(s)`
  );
}

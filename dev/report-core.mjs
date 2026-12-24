// Playtest report - pure grouping and formatting (task 199).
//
// Takes run documents (telemetry schema 1 or 2), returns markdown. No file or
// network access here: dev/report.mjs (the CLI) and dev/serve.mjs (automatic
// capture) both call it, so the two can never disagree about a number.
//
// The rules it exists to enforce:
//  - Runs are grouped by source x layout x variant x SETTINGS x level. Pooling
//    across any of those silently measures neither (L0468) - settings most of
//    all, since they are what a heft/taut playtest varies.
//  - A schema-1 run recorded no settings; it goes under "settings unknown",
//    never under "shipped".
//  - A group under MIN_RUNS is flagged: ~5 runs of a rate is noise (the
//    act-signature finding, 2026-09-17).

import { describePhysics } from '../js/dev/settings.js';

export const MIN_RUNS = 5;

const median = values => {
  const v = values.filter(n => typeof n === 'number' && Number.isFinite(n)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};
const fmt = (n, dp = 1) => n == null ? '-' : String(Math.round(n * 10 ** dp) / 10 ** dp);

/** Spin-up time to `speed` for one run, or null if not reached / not recorded. */
const spinT = (run, speed) => {
  const r = run.summary?.spinUp?.reached?.find(x => x.speed === speed);
  return r && r.reached ? r.t : null;
};

/**
 * Recovery was re-defined in schema 3; schema-2 values read ~0 on every hit
 * and are not comparable, so they are left out rather than pooled.
 */
export const RECOVERY_MIN_SCHEMA = 3;

/** One row's numbers from a set of runs. Exported for tests. */
export function summariseGroup(runs) {
  const cleared = runs.filter(r => r.summary?.outcome === 'SHATTER');
  const rec = runs.filter(r => r.schemaVersion >= RECOVERY_MIN_SCHEMA).map(r => r.summary?.recovery).filter(Boolean);
  const recTo = sp => rec.map(x => x.to?.[sp]).filter(Boolean);
  const tugged = runs.map(r => r.summary?.tugs).filter(Boolean);
  return {
    n: runs.length,
    cleared: cleared.length,
    // A blade cut is the only losing outcome, recorded as FAILED (main.js).
    cut: runs.filter(r => r.summary?.outcome === 'FAILED').length,
    peak: median(runs.map(r => r.summary?.speed?.max)),
    p50: median(runs.map(r => r.summary?.speed?.p50)),
    hits: median(cleared.map(r => r.summary?.hitsToClear)),
    clearS: median(cleared.map(r => r.summary?.timeToClearS)),
    stretchP95: median(runs.map(r => r.summary?.stretch?.p95)),
    stretchMax: median(runs.map(r => r.summary?.stretch?.max)),
    tugRatePct: tugged.length ? median(tugged.map(t => t.ratePct)) : null,
    spin50: median(runs.map(r => spinT(r, 50))),
    spin100: median(runs.map(r => spinT(r, 100))),
    // Task 212: how fast the pointer moved (px/s, each run's p90) and how much
    // of the time handcap held the hand back. null on runs recorded before it.
    pointerP90: median(runs.map(r => r.summary?.pointerSpeed?.p90)),
    handHeldPct: median(runs.map(r => r.summary?.handHeldPct)),
    recovery50: median(recTo(50).map(x => x.p50)),
    recovery100: median(recTo(100).map(x => x.p50)),
    recoveryNever100: recTo(100).reduce((a, x) => a + (x.never || 0), 0),
    recoveryHits: rec.reduce((a, x) => a + (x.hits || 0), 0),
    // Task 237: of the runs that recorded bumper contacts, how many touched a
    // bumper at all - rat or tail. bumperRuns 0 = none recorded (older runs),
    // shown as '-', never as 0/0 or as "nobody touched it".
    ...bumperTouch(runs),
  };
}

const bumperTouch = runs => {
  const recorded = runs.filter(r => typeof r.summary?.ropeBumperContacts === 'number');
  return {
    bumperRuns: recorded.length,
    bumperTouched: recorded.filter(r => (r.summary.ratBumperHits || 0) + r.summary.ropeBumperContacts > 0).length,
  };
};

/**
 * A blade crossing is logged once per physics step while the tail touches the
 * blade, so one pass over it leaves a burst of 2-4 records a few ms apart.
 * Records on the same blade closer than this are the same pass.
 */
export const PASS_GAP_S = 0.1;

/**
 * Blade passes in one run: each is { blade, peakPct, cut }, where peakPct is
 * the pass's fastest touching speed as a percentage of that blade's cutSpeed.
 * Exported for tests.
 */
export function bladePasses(run) {
  const events = (run.hits || []).filter(h => h.kind === 'blade-graze' || h.kind === 'rope-cut');
  const open = new Map();   // blade -> the pass still being added to
  const passes = [];
  for (const h of events) {
    const pct = h.cutSpeed > 0 ? (h.speed / h.cutSpeed) * 100 : null;
    const cur = open.get(h.bladeIndex);
    if (cur && h.t - cur.lastT <= PASS_GAP_S) {
      cur.lastT = h.t;
      if (pct != null && (cur.peakPct == null || pct > cur.peakPct)) cur.peakPct = pct;
      cur.cut = cur.cut || h.kind === 'rope-cut';
    } else {
      const pass = { blade: h.bladeIndex, peakPct: pct, cut: h.kind === 'rope-cut', lastT: h.t };
      open.set(h.bladeIndex, pass);
      passes.push(pass);
    }
  }
  return passes.map(({ blade, peakPct, cut }) => ({ blade, peakPct, cut }));
}

/** One blade-table row from a set of runs. Exported for tests. */
export function summariseBlades(runs) {
  const perRun = runs.map(bladePasses);
  const grazes = perRun.flat().filter(p => !p.cut);
  const maxPct = grazes.reduce((m, p) => (p.peakPct != null && (m == null || p.peakPct > m) ? p.peakPct : m), null);
  return {
    n: runs.length,
    passesPerRun: median(perRun.map(p => p.length)),
    grazes: grazes.length,
    cuts: perRun.flat().filter(p => p.cut).length,
    grazeP50Pct: median(grazes.map(p => p.peakPct)),
    grazeMaxPct: maxPct,
  };
}

/** Group key parts for one run. Exported for tests. */
export function groupOf(run) {
  return {
    source: run.source ?? 'unknown',
    layout: run.layoutVersion ?? 1,
    variant: run.variant ?? '?',
    settings: run.schemaVersion >= 2 ? describePhysics(run.physics, run.layoutVersion ?? 1) : 'settings unknown',
    level: run.level,
  };
}

/** Bucket runs by the given key parts, in first-seen order. Exported for tests. */
export function groupBy(runs, parts) {
  const groups = new Map();
  for (const run of runs) {
    const g = groupOf(run);
    const key = parts.map(p => g[p]).join(' | ');
    if (!groups.has(key)) groups.set(key, { key: Object.fromEntries(parts.map(p => [p, g[p]])), runs: [] });
    groups.get(key).runs.push(run);
  }
  return [...groups.values()];
}

// ASCII flag on purpose: a non-ASCII marker read back through Windows
// PowerShell 5.1 (no BOM -> ANSI) rendered as mojibake.
export const FEW_FLAG = ' (few)';

const HEAD = '| runs | cleared | cut | peak | p50 speed | hits | clear s | stretch p95 | stretch max | tug % | spin-up to 50 s | to 100 s | recover to 50 s | to 100 s | never back to 100 | pointer p90 px/s | hand held % | bumper touched |';
const RULE = '|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|';
const cells = s => `| ${s.n}${s.n < MIN_RUNS ? FEW_FLAG : ''} | ${s.cleared} | ${s.cut} | ${fmt(s.peak)} | ${fmt(s.p50)} | ${fmt(s.hits)} | ${fmt(s.clearS, 2)} | `
  + `${fmt(s.stretchP95, 2)} | ${fmt(s.stretchMax, 2)} | ${fmt(s.tugRatePct)} | ${fmt(s.spin50, 2)} | ${fmt(s.spin100, 2)} | `
  + `${fmt(s.recovery50, 2)} | ${fmt(s.recovery100, 2)} | ${s.recoveryHits ? `${s.recoveryNever100}/${s.recoveryHits}` : '-'} | `
  + `${fmt(s.pointerP90, 0)} | ${fmt(s.handHeldPct)} | ${s.bumperRuns ? `${s.bumperTouched}/${s.bumperRuns}` : '-'} |`;

/**
 * @param {object[]} runs  run documents, any schema
 * @param {{ title?: string, generatedAt?: string }} opts
 * @returns {string} markdown
 */
export function buildReport(runs, { title = 'Playtest report', generatedAt = new Date().toISOString() } = {}) {
  const valid = (runs || []).filter(r => r && r.summary);
  const out = [`# ${title}`, '', `${valid.length} run(s). Generated ${generatedAt}.`, ''];
  if (!valid.length) return out.concat('No runs yet.', '').join('\n');

  out.push(
    `Medians across runs. "(few)" = fewer than ${MIN_RUNS} runs: too few to read. `
    + 'Speeds in px/step. Spin-up is from the grab. Recovery is seconds from a hit back up to 50 / 100 px/step '
    + 'after the speed it cost (0 = it cost none), excluding the killing hit; only runs from schema '
    + `${RECOVERY_MIN_SCHEMA} on, earlier recovery values are wrong. "settings unknown" = recorded before settings were `
    + '(schema 1), never assumed shipped. Pointer p90 is how fast the pointer moved (px/s); hand held % is the share '
    + 'of frames the handcap limit held the hand back from it (- = recorded before these existed). Bumper touched is '
    + 'runs in which the rat or the tail met a bumper, out of runs that recorded it.',
    '');

  // Section per source x layout: bot and human, or two layouts, never share a table.
  for (const top of groupBy(valid, ['source', 'layout'])) {
    out.push(`## ${top.key.source} runs - layout ${top.key.layout}`, '');

    out.push('### By settings (all levels)', '', `| variant | settings ${HEAD}`, `|---|---${RULE}`);
    for (const g of groupBy(top.runs, ['variant', 'settings'])) {
      out.push(`| ${g.key.variant} | ${g.key.settings} ${cells(summariseGroup(g.runs))}`);
    }
    out.push('');

    out.push('### By settings and level', '', `| variant | settings | level ${HEAD}`, `|---|---|---${RULE}`);
    const rows = groupBy(top.runs, ['variant', 'settings', 'level'])
      .sort((a, b) => a.key.variant.localeCompare(b.key.variant)
        || a.key.settings.localeCompare(b.key.settings) || (a.key.level - b.key.level));
    for (const g of rows) {
      out.push(`| ${g.key.variant} | ${g.key.settings} | L${g.key.level} ${cells(summariseGroup(g.runs))}`);
    }
    out.push('');

    // Only levels where the tail has met a blade: every run of such a level
    // counts, including runs that never crossed it.
    const bladeRows = rows.filter(g => g.runs.some(r => bladePasses(r).length));
    if (bladeRows.length) {
      out.push('### Blade passes', '',
        'A pass is one crossing of a blade by the tail; a graze is a pass too slow to cut. '
        + 'Speeds are the fastest touching segment in the pass, as % of that blade\'s cut speed (100 = cuts).', '',
        '| variant | settings | level | runs | passes / run | grazes | cuts | graze p50 % of cut | closest graze % of cut |',
        '|---|---|---|---:|---:|---:|---:|---:|---:|');
      for (const g of bladeRows) {
        const b = summariseBlades(g.runs);
        out.push(`| ${g.key.variant} | ${g.key.settings} | L${g.key.level} | ${b.n}${b.n < MIN_RUNS ? FEW_FLAG : ''} | `
          + `${fmt(b.passesPerRun)} | ${b.grazes} | ${b.cuts} | ${fmt(b.grazeP50Pct, 0)} | ${fmt(b.grazeMaxPct, 0)} |`);
      }
      out.push('');
    }
  }
  return out.join('\n');
}

/** Parse a .json export (array) or .jsonl capture (one run per line). Bad lines are counted, not fatal. */
export function parseRuns(text) {
  const trimmed = text.trim();
  if (!trimmed) return { runs: [], bad: 0 };
  if (trimmed.startsWith('[')) return { runs: JSON.parse(trimmed), bad: 0 };
  let bad = 0;
  const runs = [];
  for (const line of trimmed.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { runs.push(JSON.parse(line)); } catch { bad++; }
  }
  return { runs, bad };
}

/**
 * Drop repeats of the same run. Every run is both kept in localStorage and
 * POSTed to the capture route, so an exportRuns() file passed alongside the
 * .jsonl captures holds copies of runs already captured; pooled as they were,
 * each counted twice. A run is identified by its start time (ms resolution),
 * source, level and variant; a run with no startedAt cannot be matched and is
 * always kept.
 * @returns {{ runs: object[], dropped: number }}
 */
export function dedupeRuns(runs) {
  const seen = new Set();
  const kept = [];
  for (const r of runs) {
    if (r?.startedAt) {
      const key = `${r.startedAt}|${r.source}|${r.level}|${r.variant}`;
      if (seen.has(key)) continue;
      seen.add(key);
    }
    kept.push(r);
  }
  return { runs: kept, dropped: runs.length - kept.length };
}

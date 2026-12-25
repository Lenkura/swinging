import { describe, it, expect } from 'vitest'
import { buildReport, groupBy, groupOf, summariseGroup, parseRuns, dedupeRuns, bladePasses, summariseBlades, MIN_RUNS, FEW_FLAG } from '../dev/report-core.mjs'
import { describePhysics, SHIPPED_PHYSICS, SHIPPED_PHYSICS_BEFORE_12 } from '../js/dev/settings.js'

// Fixture runs default to layout 6, so they are built from what shipped up to
// layout 11; SHIPPED_PHYSICS itself is checked against layout 12 below.
const SHIPPED_L6 = SHIPPED_PHYSICS_BEFORE_12

// -------------------------------------------------------------------
// Playtest report (task 199). Fixture runs are minimal schema-1/2 docs.
// -------------------------------------------------------------------

const rec = (hits, never100, p50to100, p50to50 = 0.1) => ({ hits, final: 1, to: { 50: { never: 0, p50: p50to50 }, 100: { never: never100, p50: p50to100 } } })

const run = ({ level = 1, variant = 'standard', source = 'human', layout = 6, schema = 3, physics = { ...SHIPPED_L6 },
  outcome = 'SHATTER', peak = 100, hits = 4, clearS = 3, stretchP95 = 1.2, spin50 = 0.5, recovery = rec(3, 0, 0.2) } = {}) => ({
  schemaVersion: schema, source, layoutVersion: layout, variant, level,
  ...(schema >= 2 ? { physics } : {}),
  summary: {
    outcome, hitsToClear: outcome === 'SHATTER' ? hits : null, timeToClearS: outcome === 'SHATTER' ? clearS : null,
    speed: { max: peak, p50: peak / 2 },
    ...(schema >= 2 ? {
      stretch: { p95: stretchP95, max: stretchP95 * 1.5 },
      spinUp: { reached: [{ speed: 50, reached: spin50 != null, t: spin50, swings: 1 }, { speed: 100, reached: false, t: null, swings: null }] },
      recovery,
    } : {}),
  },
})

// An experiment on the current build: heavier still, taut off.
const heavy = { ...SHIPPED_L6, heft: 2, drag: 0.5, taut: 0 }

describe('describePhysics', () => {
  it('names only the knobs off their shipped value', () => {
    expect(describePhysics(heavy, 6)).toBe('heft 2 drag 0.5 taut 0')
  })
  it('labels a layout-4 run against what shipped THEN', () => {
    // Layout-4 runs never had a hand limit on.
    const l4 = { ...SHIPPED_L6, handcap: 0 }
    // The adopted setting, played before it became the default...
    expect(describePhysics({ ...l4, heft: 25, drag: 1.5, taut: 1.25 }, 4)).toBe('heft 25 drag 1.5 taut 1.25')
    // ...and the old shipped game: light rat, length limit off.
    expect(describePhysics({ ...l4, heft: 1, taut: 0 }, 4)).toBe('shipped')
  })
  it('labels a current-layout run against the current default', () => {
    expect(describePhysics({ ...SHIPPED_L6 }, 6)).toBe('shipped')
    expect(describePhysics({ ...SHIPPED_L6, taut: 0 }, 6)).toBe('taut 0')
    expect(describePhysics({ ...SHIPPED_L6, heft: 1, taut: 0 }, 6)).toBe('heft 1 taut 0')
    expect(describePhysics({ ...SHIPPED_L6, handcap: 0 }, 6)).toBe('handcap 0')
  })
  it('labels the taut clamp mode against what shipped for the run\'s layout (task 239)', () => {
    // Up to layout 11 'frame' shipped; a knob run on 'physical' is the experiment.
    expect(describePhysics({ ...SHIPPED_PHYSICS_BEFORE_12 }, 11)).toBe('shipped')
    expect(describePhysics({ ...SHIPPED_PHYSICS_BEFORE_12, tautvel: 'physical' }, 11)).toBe('tautvel physical')
    // From layout 12 'physical' ships and 'frame' is the A/B.
    expect(describePhysics({ ...SHIPPED_PHYSICS }, 12)).toBe('shipped')
    expect(describePhysics({ ...SHIPPED_PHYSICS, tautvel: 'frame' }, 12)).toBe('tautvel frame')
    // A run from before the knob existed carries no key and is never labelled by it.
    const { tautvel, ...noKey } = SHIPPED_PHYSICS_BEFORE_12
    expect(describePhysics(noKey, 9)).toBe('shipped')
  })
  it('labels a layout-5 run against what shipped THEN: the heavy feel with no hand limit', () => {
    // The adopted limit, played before it became the default...
    expect(describePhysics({ ...SHIPPED_L6 }, 5)).toBe('handcap 6000')
    // ...and the layout-5 game as shipped.
    expect(describePhysics({ ...SHIPPED_L6, handcap: 0 }, 5)).toBe('shipped')
    // A run from before handcap existed has no key, and was shipped.
    const { handcap, ...noKey } = SHIPPED_L6
    expect(describePhysics(noKey, 5)).toBe('shipped')
  })
  it('says shipped when nothing is changed', () => {
    expect(describePhysics({ ...SHIPPED_PHYSICS })).toBe('shipped')
  })
  it('never assumes a run without settings was shipped', () => {
    expect(describePhysics(null)).toBe('settings unknown')
  })
})

describe('grouping', () => {
  it('keeps different settings on the same level apart', () => {
    const groups = groupBy([run(), run({ physics: heavy }), run()], ['settings', 'level'])
    expect(groups.map(g => [g.key.settings, g.runs.length])).toEqual([['shipped', 2], ['heft 2 drag 0.5 taut 0', 1]])
  })

  it('puts schema-1 runs under settings unknown, even though they have no physics block', () => {
    expect(groupOf(run({ schema: 1 })).settings).toBe('settings unknown')
  })

  it('keeps layouts, variants and sources apart', () => {
    const runs = [run(), run({ layout: 3 }), run({ variant: 'heavy' }), run({ source: 'bot' })]
    expect(groupBy(runs, ['source', 'layout', 'variant']).length).toBe(4)
  })
})

describe('summariseGroup', () => {
  it('takes medians, counts clears and blade cuts, and sums never-recovered hits', () => {
    const s = summariseGroup([
      run({ peak: 100, hits: 3, recovery: rec(3, 1, 0.2) }),
      run({ peak: 200, hits: 5, recovery: rec(2, 0, 0.4) }),
      run({ peak: 300, outcome: 'FAILED', recovery: rec(1, 1, null) }),
    ])
    expect(s).toMatchObject({ n: 3, cleared: 2, cut: 1, peak: 200, hits: 4, recoveryNever100: 2, recoveryHits: 6 })
    expect(s.recovery100).toBeCloseTo(0.3, 6)
  })

  it('reports pointer speed and how often the hand was held back', () => {
    const withHand = (p90, held) => { const r = run(); r.summary.pointerSpeed = { p90 }; r.summary.handHeldPct = held; return r }
    const s = summariseGroup([withHand(1200, 10), withHand(1800, 30), withHand(3000, 20)])
    expect(s.pointerP90).toBe(1800)
    expect(s.handHeldPct).toBe(20)
  })

  it('shows hand columns as missing, not zero, for runs recorded before them', () => {
    const s = summariseGroup([run(), run()])
    expect(s.pointerP90).toBeNull()
    expect(s.handHeldPct).toBeNull()
  })

  it('does not read a run where no hit recovered as zero-cost', () => {
    // telemetry writes { never, n: 0 } with no p50 when nothing recovered
    const none = { hits: 3, final: 1, to: { 50: { never: 3, n: 0 }, 100: { never: 3, n: 0 } } }
    const s = summariseGroup([run({ recovery: none })])
    expect(s.recovery100).toBeNull()
    expect(s.recoveryNever100).toBe(3)
  })

  it('leaves schema-2 recovery out - it was measured wrongly', () => {
    const s = summariseGroup([run({ schema: 2, recovery: rec(3, 0, 0.9) }), run({ recovery: rec(2, 0, 0.3) })])
    expect(s.recovery100).toBeCloseTo(0.3, 6)
    expect(s.recoveryHits).toBe(2)
  })

  it('counts runs in which the rat or the tail touched a bumper (task 237)', () => {
    const withBumper = (rat, tail) => { const r = run(); r.summary.ratBumperHits = rat; r.summary.ropeBumperContacts = tail; return r }
    const s = summariseGroup([withBumper(2, 0), withBumper(0, 5), withBumper(0, 0), run()])
    // The run with no fields is left out of the denominator, not counted as untouched.
    expect(s).toMatchObject({ bumperRuns: 3, bumperTouched: 2 })
  })

  it('shows bumper contact as missing for runs recorded before it, and 0/n when recorded but untouched', () => {
    expect(summariseGroup([run(), run()])).toMatchObject({ bumperRuns: 0, bumperTouched: 0 })
    const row = buildReport([run()], { generatedAt: 'x' }).split('\n').find(l => l.startsWith('| standard | shipped | L1 '))
    expect(row.trimEnd().endsWith('| - |')).toBe(true)
    const untouched = run(); untouched.summary.ratBumperHits = 0; untouched.summary.ropeBumperContacts = 0
    const row2 = buildReport([untouched], { generatedAt: 'x' }).split('\n').find(l => l.startsWith('| standard | shipped | L1 '))
    expect(row2.trimEnd().endsWith('| 0/1 |')).toBe(true)
  })

  it('reports a spin-up nobody reached as missing, not zero', () => {
    const s = summariseGroup([run({ spin50: null }), run({ spin50: null })])
    expect(s.spin50).toBeNull()
  })
})

describe('blade passes', () => {
  const graze = (t, speed, bladeIndex = 0, cutSpeed = 100) => ({ t, kind: 'blade-graze', speed, cutSpeed, bladeIndex, cut: false })
  const cutAt = (t, speed, bladeIndex = 0, cutSpeed = 100) => ({ t, kind: 'rope-cut', speed, cutSpeed, bladeIndex, cut: true })
  const withHits = (hits, opts) => ({ ...run({ level: 12, ...opts }), hits })

  it('merges a burst of per-step records into one pass, at its fastest', () => {
    const p = bladePasses(withHits([graze(0.43, 16), graze(0.44, 72), graze(0.63, 32), graze(0.64, 98)]))
    expect(p).toEqual([{ blade: 0, peakPct: 72, cut: false }, { blade: 0, peakPct: 98, cut: false }])
  })

  it('keeps simultaneous passes over different blades apart, each against its own cut speed', () => {
    const p = bladePasses(withHits([graze(1, 40, 0, 150), graze(1, 40, 1, 50)]))
    expect(p.map(x => Math.round(x.peakPct))).toEqual([27, 80])
  })

  it('counts a pass that ends in a cut as a cut, not a graze', () => {
    const s = summariseBlades([withHits([graze(0.6, 90), cutAt(0.62, 120)], { outcome: 'FAILED' })])
    expect(s).toMatchObject({ passesPerRun: 1, grazes: 0, cuts: 1, grazeMaxPct: null })
  })

  it('counts runs that never touched a blade in passes per run', () => {
    const s = summariseBlades([withHits([graze(1, 50)]), withHits([graze(1, 60), graze(2, 70)]), withHits([])])
    expect(s).toMatchObject({ n: 3, passesPerRun: 1, grazes: 3, grazeP50Pct: 60, grazeMaxPct: 70 })
  })

  it('reports a blade table only for levels where the tail met a blade', () => {
    const md = buildReport([withHits([graze(1, 50)]), run({ level: 1 })], { generatedAt: 'T' })
    expect(md).toContain('### Blade passes')
    expect(md).toContain('| standard | shipped | L12 | 1 (few) | 1 | 1 | 0 | 50 | 50 |')
    expect(md).not.toMatch(/Blade passes[\s\S]*\| L1 \|/)
  })
})

describe('buildReport', () => {
  it('flags groups under the minimum run count', () => {
    const md = buildReport([run(), run({ physics: heavy })], { generatedAt: 'T' })
    expect(md).toContain(`| standard | shipped | 1${FEW_FLAG} |`)
  })

  it('does not flag a group that meets the minimum', () => {
    const md = buildReport(Array.from({ length: MIN_RUNS }, () => run()), { generatedAt: 'T' })
    expect(md).toContain(`| standard | shipped | ${MIN_RUNS} |`)
  })

  it('gives bot and human runs separate sections', () => {
    const md = buildReport([run(), run({ source: 'bot' })], { generatedAt: 'T' })
    expect(md).toContain('## human runs - layout 6')
    expect(md).toContain('## bot runs - layout 6')
  })

  it('is plain ASCII, so it reads correctly in any viewer', () => {
    const md = buildReport([run(), run({ physics: heavy }), run({ schema: 1 })], { generatedAt: 'T' })
    expect([...md].every(c => c.charCodeAt(0) < 128)).toBe(true)
  })

  it('says so when there is nothing to report', () => {
    expect(buildReport([], { generatedAt: 'T' })).toContain('No runs yet.')
  })
})

describe('parseRuns', () => {
  it('reads a JSON export array', () => {
    expect(parseRuns(JSON.stringify([run(), run()])).runs.length).toBe(2)
  })
  it('reads JSONL and counts bad lines instead of failing', () => {
    const text = [JSON.stringify(run()), '{not json', '', JSON.stringify(run())].join('\n')
    expect(parseRuns(text)).toMatchObject({ bad: 1, runs: [expect.any(Object), expect.any(Object)] })
  })
})

describe('dedupeRuns', () => {
  const at = (startedAt, o) => ({ ...run(o), startedAt })
  it('counts a run found in both an export and a capture once', () => {
    const a = at('2026-12-24T10:00:00.000Z'), b = at('2026-12-24T10:01:00.000Z')
    const { runs, dropped } = dedupeRuns([a, b, { ...a }])
    expect(runs).toEqual([a, b])
    expect(dropped).toBe(1)
  })
  it('keeps runs that share a start time but differ in source, level or variant', () => {
    const t = '2026-12-24T10:00:00.000Z'
    const all = [at(t), at(t, { source: 'bot' }), at(t, { level: 2 }), at(t, { variant: 'heavy' })]
    expect(dedupeRuns(all)).toEqual({ runs: all, dropped: 0 })
  })
  it('keeps every run with no startedAt, since it cannot be matched', () => {
    expect(dedupeRuns([run(), run()]).runs.length).toBe(2)
  })
})

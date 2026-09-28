import { describe, it, expect } from 'vitest'
import { buildReport, groupBy, groupOf, summariseGroup, parseRuns, MIN_RUNS, FEW_FLAG } from '../dev/report-core.mjs'
import { describePhysics, SHIPPED_PHYSICS } from '../js/dev/settings.js'

// -------------------------------------------------------------------
// Playtest report (task 199). Fixture runs are minimal schema-1/2 docs.
// -------------------------------------------------------------------

const rec = (hits, never100, p50to100, p50to50 = 0.1) => ({ hits, final: 1, to: { 50: { never: 0, p50: p50to50 }, 100: { never: never100, p50: p50to100 } } })

const run = ({ level = 1, variant = 'standard', source = 'human', layout = 5, schema = 3, physics = { ...SHIPPED_PHYSICS },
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
const heavy = { ...SHIPPED_PHYSICS, heft: 2, drag: 0.5, taut: 0 }

describe('describePhysics', () => {
  it('names only the knobs off their shipped value', () => {
    expect(describePhysics(heavy)).toBe('heft 2 drag 0.5 taut 0')
  })
  it('labels a layout-4 run against what shipped THEN', () => {
    // The adopted setting, played before it became the default...
    expect(describePhysics({ ...SHIPPED_PHYSICS, heft: 25, drag: 1.5, taut: 1.25 }, 4)).toBe('heft 25 drag 1.5 taut 1.25')
    // ...and the old shipped game: light rat, length limit off.
    expect(describePhysics({ ...SHIPPED_PHYSICS, heft: 1, taut: 0 }, 4)).toBe('shipped')
  })
  it('labels a current-layout run against the current default', () => {
    expect(describePhysics({ ...SHIPPED_PHYSICS }, 5)).toBe('shipped')
    expect(describePhysics({ ...SHIPPED_PHYSICS, taut: 0 }, 5)).toBe('taut 0')
    expect(describePhysics({ ...SHIPPED_PHYSICS, heft: 1, taut: 0 }, 5)).toBe('heft 1 taut 0')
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

  it('reports a spin-up nobody reached as missing, not zero', () => {
    const s = summariseGroup([run({ spin50: null }), run({ spin50: null })])
    expect(s.spin50).toBeNull()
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
    expect(md).toContain('## human runs - layout 5')
    expect(md).toContain('## bot runs - layout 5')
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

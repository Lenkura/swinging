import { describe, it, expect } from 'vitest'
import { buildReport, groupBy, groupOf, summariseGroup, parseRuns, MIN_RUNS } from '../dev/report-core.mjs'
import { describePhysics, SHIPPED_PHYSICS } from '../js/dev/settings.js'

// -------------------------------------------------------------------
// Playtest report (task 199). Fixture runs are minimal schema-1/2 docs.
// -------------------------------------------------------------------

const run = ({ level = 1, variant = 'standard', source = 'human', layout = 4, schema = 2, physics = { ...SHIPPED_PHYSICS },
  outcome = 'SHATTER', peak = 100, hits = 4, clearS = 3, stretchP95 = 1.2, spin50 = 0.5, recovery = { hits: 3, never: 0, p50: 0.2 } } = {}) => ({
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

const heavy = { ...SHIPPED_PHYSICS, heft: 25, drag: 1.5, taut: 1.25 }

describe('describePhysics', () => {
  it('names only the knobs off their shipped value', () => {
    expect(describePhysics(heavy)).toBe('heft 25 drag 1.5 taut 1.25')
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
    expect(groups.map(g => [g.key.settings, g.runs.length])).toEqual([['shipped', 2], ['heft 25 drag 1.5 taut 1.25', 1]])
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
      run({ peak: 100, hits: 3, recovery: { hits: 3, never: 1, p50: 0.2 } }),
      run({ peak: 200, hits: 5, recovery: { hits: 2, never: 0, p50: 0.4 } }),
      run({ peak: 300, outcome: 'FAILED', recovery: { hits: 1, never: 1, p50: null } }),
    ])
    expect(s).toMatchObject({ n: 3, cleared: 2, cut: 1, peak: 200, hits: 4, recoveryNever: 2, recoveryHits: 6 })
    expect(s.recoveryS).toBeCloseTo(0.3, 6)
  })

  it('reports a spin-up nobody reached as missing, not zero', () => {
    const s = summariseGroup([run({ spin50: null }), run({ spin50: null })])
    expect(s.spin50).toBeNull()
  })
})

describe('buildReport', () => {
  it('flags groups under the minimum run count', () => {
    const md = buildReport([run(), run({ physics: heavy })], { generatedAt: 'T' })
    expect(md).toContain('| standard | shipped | 1 ⚠ |')
  })

  it('does not flag a group that meets the minimum', () => {
    const md = buildReport(Array.from({ length: MIN_RUNS }, () => run()), { generatedAt: 'T' })
    expect(md).toContain(`| standard | shipped | ${MIN_RUNS} |`)
  })

  it('gives bot and human runs separate sections', () => {
    const md = buildReport([run(), run({ source: 'bot' })], { generatedAt: 'T' })
    expect(md).toContain('## human runs - layout 4')
    expect(md).toContain('## bot runs - layout 4')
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

import { describe, it, expect } from 'vitest'
import { measureSpinUp, VX_DEADBAND } from '../js/dev/spinup.js'

// -------------------------------------------------------------------
// measureSpinUp - the task 191 spin-up instrument.
// Synthetic pendulum: x = amp * sin(2*pi*hz*t), so vx reverses at
// t = 0.25, 0.75, 1.25 ... (for 1 Hz) while speed ramps linearly -
// the true cycle count at any moment is known exactly.
// -------------------------------------------------------------------

const DT = 1 / 60

function swing({ seconds, hz = 1, amp = 80, top = 200, rampS = 4 }) {
  const out = []
  for (let i = 0; i <= Math.round(seconds / DT); i++) {
    const t = i * DT
    out.push({
      t,
      vx: amp * 2 * Math.PI * hz * Math.cos(2 * Math.PI * hz * t) * DT,   // px/step
      speed: top * Math.min(t / rampS, 1),
    })
  }
  return out
}

describe('measureSpinUp', () => {
  it('counts one swing per full pendulum cycle (two direction reversals)', () => {
    // 1 Hz for 5.1s: reversals at 0.25 .. 4.75 -> 10 -> 5 swings
    const r = measureSpinUp(swing({ seconds: 5.1 }), [])
    expect(r.swings).toBe(5)
  })

  it('reports swings and time at the moment each threshold is first reached', () => {
    // Thresholds sit between reversals: a reversal only counts once vx clears
    // the deadband, so a threshold landing on the exact instant is ambiguous.
    // 110 at t = 2.2s: reversals 0.25..1.75 -> 4 -> 2 swings
    // 190 at t = 3.8s: reversals 0.25..3.75 -> 8 -> 4 swings
    const r = measureSpinUp(swing({ seconds: 6 }), [110, 190])
    expect(r.reached[0]).toMatchObject({ speed: 110, reached: true, swings: 2 })
    expect(r.reached[0].t).toBeCloseTo(2.2, 1)
    expect(r.reached[1]).toMatchObject({ speed: 190, reached: true, swings: 4 })
    expect(r.reached[1].t).toBeCloseTo(3.8, 1)
  })

  it('reports an unreached threshold as not reached, with nulls rather than numbers', () => {
    const r = measureSpinUp(swing({ seconds: 3, top: 90 }), [150])
    expect(r.reached[0]).toEqual({ speed: 150, reached: false, t: null, swings: null })
  })

  it('scores thresholds absolutely, never against the peak of the run', () => {
    // Low ceiling (60): reaches 80% of ITS peak early, but must not reach 100 at all.
    const r = measureSpinUp(swing({ seconds: 6, top: 60 }), [100])
    expect(r.peak).toBeCloseTo(60, 0)
    expect(r.reached[0].reached).toBe(false)
  })

  it('does not count jitter inside the deadband as swings', () => {
    // A hanging rat reads ~1 px/step in Matter at rest; its vx dithers near 0.
    const still = Array.from({ length: 300 }, (_, i) => ({
      t: i * DT, vx: (i % 2 ? 1 : -1) * (VX_DEADBAND - 0.1), speed: 1.2,
    }))
    expect(measureSpinUp(still, []).swings).toBe(0)
  })

  it('does not count motion that never reverses', () => {
    const steady = Array.from({ length: 300 }, (_, i) => ({ t: i * DT, vx: 3, speed: 3 }))
    expect(measureSpinUp(steady, []).swings).toBe(0)
  })

  it('carries direction across a pause inside the deadband', () => {
    // right, pause at the top of the arc, right again -> no reversal
    const s = [3, 3, 0.1, 0, -0.2, 3, 3].map((vx, i) => ({ t: i * DT, vx, speed: Math.abs(vx) }))
    expect(measureSpinUp(s, []).swings).toBe(0)
  })

  it('times from the first sample, not from zero', () => {
    const r = measureSpinUp(swing({ seconds: 6 }).map(s => ({ ...s, t: s.t + 10 })), [110])
    expect(r.reached[0].t).toBeCloseTo(2.2, 1)
    expect(r.durationS).toBeCloseTo(6, 1)
  })

  it('handles an empty series', () => {
    expect(measureSpinUp([], [100])).toEqual({
      peak: 0, durationS: 0, swings: 0,
      reached: [{ speed: 100, reached: false, t: null, swings: null }],
    })
  })
})

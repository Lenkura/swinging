import { describe, it, expect } from 'vitest'
import { tugShare, tuggedRadial } from '../js/tug.js'

// -------------------------------------------------------------------
// Partial tug (task 217). Radial speeds: positive = away from the hand.
// -------------------------------------------------------------------

describe('tugShare', () => {
  it('is the full tug when the knob is off', () => {
    expect(tugShare(6, 0)).toBe(1)
    expect(tugShare(6, undefined)).toBe(1)
  })

  it('is per second, not per step: the same tau hands over the same share in the same time at any refresh rate', () => {
    const after = (stepMs, totalMs, tau) => 1 - (1 - tugShare(stepMs, tau)) ** (totalMs / stepMs)
    expect(after(1000 / 165, 100, 120)).toBeCloseTo(after(1000 / 60, 100, 120), 10)
  })

  it('hands over about 63% of a pull in one time constant', () => {
    const steps = 20, tau = 120
    expect(1 - (1 - tugShare(tau / steps, tau)) ** steps).toBeCloseTo(1 - Math.exp(-1), 10)
  })
})

describe('tuggedRadial', () => {
  it('with share 1 returns exactly the tail speed - the shipped tug, bit for bit', () => {
    expect(tuggedRadial(3.7, -41.3, 1)).toBe(-41.3)
    expect(tuggedRadial(12.1, 5.2, 1)).toBe(5.2)
  })

  it('leaves a rat already moving in with the tail alone', () => {
    expect(tuggedRadial(-50, -20, 0.1)).toBe(-50)
  })

  it('always removes outward motion in full, even with a soft tug', () => {
    // tail not pulling in: no pull to soften, the rat just stops flying out
    expect(tuggedRadial(30, 0, 0.1)).toBe(0)
    expect(tuggedRadial(30, 4, 0.1)).toBe(4)
    // tail pulling in: outward speed goes, then only a share of the pull is added
    expect(tuggedRadial(30, -100, 0.1)).toBeCloseTo(-10, 10)
  })

  it('hands over only a share of the pull to a rat at rest', () => {
    expect(tuggedRadial(0, -100, 0.25)).toBeCloseTo(-25, 10)
  })

  it('closes a share of the remaining gap for a rat already moving in, slower than the tail', () => {
    expect(tuggedRadial(-40, -100, 0.5)).toBeCloseTo(-70, 10)
  })
})

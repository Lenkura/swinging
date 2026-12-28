import { describe, it, expect } from 'vitest';
import { damageState } from '../js/rat.js';

// The four looks of the rat (item 261). The boundaries are the documented ones
// (docs/mechanics.md, Damage states): each threshold belongs to the healthier
// side, so exactly 25% is injured, not critical.

describe('damageState', () => {
  it.each([
    [1, 'healthy'],
    [0.75, 'healthy'],
    [0.7499, 'dazed'],
    [0.5, 'dazed'],
    [0.4999, 'injured'],
    [0.25, 'injured'],
    [0.2499, 'critical'],
    [0, 'critical'],
  ])('HP fraction %f is %s', (hp, state) => {
    expect(damageState(hp)).toBe(state);
  });

  it('treats overkill below zero as critical', () => {
    expect(damageState(-0.3)).toBe('critical');
  });
});

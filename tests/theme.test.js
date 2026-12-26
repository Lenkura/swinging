import { describe, it, expect } from 'vitest';
import { ACT_THEMES, forAct, paintGround, GROUND_H, GROUND_DETAIL_H } from '../js/theme.js';
import { LEVELS, ACT_NAMES } from '../js/levels.js';

// The art style keys every colour by act (item 257): a level carries none of
// its own. These guards make a new act, or a level in an act with no palette,
// fail here instead of throwing at runtime the first time it is drawn.

const COLOR = /^(#[0-9a-f]{6}|rgba\(\d+,\d+,\d+,(0|1|0?\.\d+)\))$/i;

describe('theme: act palettes', () => {
  it('has a palette for every act a level is in', () => {
    const acts = [...new Set(LEVELS.map(l => l.act))].sort();
    for (const act of acts) expect(ACT_THEMES[act], `act ${act}`).toBeDefined();
  });

  it('has a palette for every named act, and no palette for an act that is not named', () => {
    expect(Object.keys(ACT_THEMES).sort()).toEqual(Object.keys(ACT_NAMES).sort());
  });

  it('gives every palette every colour, each a valid colour', () => {
    for (const [act, t] of Object.entries(ACT_THEMES)) {
      expect(t.sky, `act ${act} sky`).toHaveLength(2);
      for (const c of [...t.sky, t.ground, t.groundEdge, t.tuft]) {
        expect(c, `act ${act}`).toMatch(COLOR);
      }
    }
  });

  it('forAct returns the act palette and throws, naming the act, on one it lacks', () => {
    expect(forAct(1)).toBe(ACT_THEMES[1]);
    expect(() => forAct(99)).toThrow(/act 99/);
  });

  it('no level carries its own colours any more (they would be silently ignored)', () => {
    for (const l of LEVELS) {
      expect(l, `L${l.id}`).not.toHaveProperty('background');
      expect(l, `L${l.id}`).not.toHaveProperty('groundColor');
    }
  });
});

describe('theme: paintGround', () => {
  it('fills the ground strip below the detail headroom in the act ground colour', () => {
    const calls = [];
    const g = {
      set fillStyle(v) { calls.push(['fillStyle', v]); },
      set strokeStyle(v) { calls.push(['strokeStyle', v]); },
      set lineWidth(v) {},
      fillRect: (...a) => calls.push(['fillRect', ...a]),
      beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    };
    const t = ACT_THEMES[3];
    paintGround(g, 200, t);
    expect(calls[0]).toEqual(['fillStyle', t.ground]);
    expect(calls[1]).toEqual(['fillRect', 0, GROUND_DETAIL_H, 200, GROUND_H]);
    expect(calls).toContainEqual(['fillStyle', t.tuft]);
  });
});

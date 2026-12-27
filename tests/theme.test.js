import { describe, it, expect } from 'vitest';
import { ACT_THEMES, forAct, paintGround, GROUND_H, GROUND_DETAIL_H, MATERIAL_LOOKS, paintMaterial, shade } from '../js/theme.js';
import { LEVELS, ACT_NAMES } from '../js/levels.js';
import { MATERIALS, SHIELD_TIERS } from '../js/target.js';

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

describe('theme: material looks', () => {
  // Targets carry no text label since item 258: the look alone has to tell
  // materials, and so shield tiers, apart.
  it('gives every material a look, and no look to a material that does not exist', () => {
    expect(Object.keys(MATERIAL_LOOKS).sort()).toEqual(Object.keys(MATERIALS).sort());
  });

  it('gives each shield tier a material with a different pattern', () => {
    const patterns = Object.values(SHIELD_TIERS).map(t => MATERIAL_LOOKS[t.material].pattern);
    expect(new Set(patterns).size).toBe(patterns.length);
  });

  it('paintMaterial throws, naming the material, on one with no look', () => {
    expect(() => paintMaterial({ save() {}, restore() {} }, 'jelly', '#ffffff', { x: 0, y: 0, angle: 0, r: 10 }))
      .toThrow(/jelly/);
  });

  it('no material keeps a field the cartoon style stopped reading', () => {
    for (const [name, m] of Object.entries(MATERIALS)) {
      for (const dead of ['label', 'outlineColor', 'glowColor']) expect(m, name).not.toHaveProperty(dead);
    }
  });
});

describe('theme: shade', () => {
  it('darkens toward black and lightens toward white by the given share', () => {
    expect(shade('#808080', -1)).toBe('#000000');
    expect(shade('#808080', 1)).toBe('#ffffff');
    expect(shade('#808080', 0)).toBe('#808080');
    expect(shade('#ff0000', -0.5)).toBe('#800000');
    expect(shade('#00ff00', 0.5)).toBe('#80ff80');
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

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { ACT_THEMES, forAct, paintGround, GROUND_H, GROUND_DETAIL_H, GROUND_EDGES, BACKDROPS, INK, MATERIAL_LOOKS, paintMaterial, shade, UI } from '../js/theme.js';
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
      for (const c of [...t.sky, t.ground, t.accent]) {
        expect(c, `act ${act}`).toMatch(COLOR);
      }
    }
  });

  it('gives every act a floor and a backdrop painter that exist, and no act reuses another act\'s', () => {
    // Item 259: each act is a different place. A typo in a name would throw on
    // first draw; a shared name would quietly make two acts look the same.
    for (const [act, t] of Object.entries(ACT_THEMES)) {
      expect(GROUND_EDGES[t.edge], `act ${act} edge '${t.edge}'`).toBeTypeOf('function');
      expect(BACKDROPS[t.backdrop], `act ${act} backdrop '${t.backdrop}'`).toBeTypeOf('function');
    }
    const themes = Object.values(ACT_THEMES);
    expect(new Set(themes.map(t => t.edge)).size).toBe(themes.length);
    expect(new Set(themes.map(t => t.backdrop)).size).toBe(themes.length);
    expect(new Set(themes.map(t => t.sky.join())).size).toBe(themes.length);
  });

  it('keeps one painter per act and none spare (an unused painter is dead code)', () => {
    const themes = Object.values(ACT_THEMES);
    expect(Object.keys(GROUND_EDGES).sort()).toEqual(themes.map(t => t.edge).sort());
    expect(Object.keys(BACKDROPS).sort()).toEqual(themes.map(t => t.backdrop).sort());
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
  const mockContext = calls => ({
    set fillStyle(v) { calls.push(['fillStyle', v]); },
    set strokeStyle(v) { calls.push(['strokeStyle', v]); },
    set lineWidth(v) {},
    fillRect: (...a) => calls.push(['fillRect', ...a]),
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, stroke() {}, fill() {},
    arc() {}, ellipse() {}, rect() {}, clip() {}, save() {}, restore() {},
  });

  it.each(Object.keys(ACT_THEMES))('act %s: fills the ground strip in the act colour, paints its accent, ends in ink', act => {
    const calls = [];
    const t = ACT_THEMES[act];
    paintGround(mockContext(calls), 200, t);
    expect(calls[0]).toEqual(['fillStyle', t.ground]);
    expect(calls[1]).toEqual(['fillRect', 0, GROUND_DETAIL_H, 200, GROUND_H]);
    // The lab's accent is its grout, a stroke; the rest fill theirs.
    expect(calls.some(([k, v]) => (k === 'fillStyle' || k === 'strokeStyle') && v === t.accent), `act ${act} accent`).toBe(true);
    expect(calls.filter(([k]) => k === 'strokeStyle').at(-1)).toEqual(['strokeStyle', INK]);
  });

  it('throws, naming it, on a floor painter that does not exist', () => {
    expect(() => paintGround(mockContext([]), 200, { ...ACT_THEMES[1], edge: 'lava' })).toThrow(/lava/);
  });
});

// The palette is written twice: theme.js for the canvas HUD, style.css for the
// panels (so they are styled before any script runs). These hold the two equal.
describe('theme: UI palette in style.css (item 260)', () => {
  const css = readFileSync('css/style.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const vars = Object.fromEntries([...css.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6});/g)].map(m => [m[1], m[2]]));
  const cssName = key => key.replace(/[A-Z]/g, c => '-' + c.toLowerCase());

  it('declares every theme.js UI colour and INK with the same value, and no other but --page', () => {
    const expected = { ink: INK, page: vars.page };
    for (const [key, hex] of Object.entries(UI)) expected[cssName(key)] = hex;
    expect(vars.page).toMatch(/^#[0-9a-f]{6}$/);
    expect(vars).toEqual(expected);
  });

  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map(m => ({ selector: m[1].trim(), body: m[2] }))
    .filter(r => r.selector !== ':root');
  const varOf = (body, prop) => body.match(new RegExp(`(?:^|[;\\s])${prop}:\\s*var\\(--([a-z-]+)\\)`))?.[1];

  it('uses only the palette: no raw colour outside :root', () => {
    for (const { selector, body } of rules) {
      expect(body, selector).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|\b(white|black)\b(?!-)/i);
    }
  });

  // What each text colour sits on, where its own rule does not say. A new rule
  // that sets a colour and neither sets a background nor is listed here fails.
  const TEXT_ON = {
    '.picker-label': ['paper'],
    '.rat-desc': ['card'],
    '.rat-btn.active .rat-desc': ['gold'],
    '.outcome-shatter': ['paper'], '.outcome-gameclear': ['paper'], '.outcome-actclear': ['paper'],
    '.outcome-crack': ['paper'], '.outcome-survive': ['paper'], '.outcome-failed': ['paper'],
    '.star-off': ['paper', 'card'],
    '#result-score-label': ['paper'],
    '.ls-title': ['paper'],
    '.ls-num': ['card'],
    '.ls-card:disabled .ls-num': ['paper-dim'],
    '.ls-score': ['card'],
    '.ls-act-header': ['paper'],
  };
  const luminance = hex => [1, 3, 5]
    .map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  it('keeps every panel text at 4.5:1 or better (WCAG AA)', () => {
    const coloured = rules.filter(r => varOf(r.body, 'color'));
    expect(coloured.length).toBeGreaterThan(15);
    const low = [];
    for (const { selector, body } of coloured) {
      const fg = varOf(body, 'color');
      // Gold on paper is 1.3:1 by design; its ink outline carries it instead.
      if (selector === '.star-on') { expect(body).toMatch(/text-shadow:[^;]*var\(--ink\)/); continue; }
      const bg = varOf(body, 'background');
      const on = bg ? [bg] : TEXT_ON[selector];
      expect(on, `${selector} sets a colour: list its background in TEXT_ON`).toBeDefined();
      for (const b of on) {
        const ratio = contrast(vars[fg], vars[b]);
        if (ratio < 4.5) low.push(`${selector}: ${fg} on ${b} ${ratio.toFixed(2)}`);
      }
    }
    expect(low).toEqual([]);
  });

  it('keeps the button text at 4.5:1 on every button fill', () => {
    // `button` sets ink; these rules change only the fill under it.
    const fills = rules.filter(r => varOf(r.body, 'background') && !varOf(r.body, 'color')
      && /btn/.test(r.selector)).map(r => varOf(r.body, 'background'));
    expect(fills.length).toBeGreaterThanOrEqual(3);
    for (const f of fills) expect(contrast(vars.ink, vars[f]), f).toBeGreaterThanOrEqual(4.5);
  });
});

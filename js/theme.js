/**
 * The game's look, in one place (art-style decision 2026-12-26, items 257-260).
 *
 * Presentation only: nothing here is read by physics, damage, scoring or
 * telemetry, so changing a colour never changes how a level plays and never
 * needs a LAYOUT_VERSION bump (L0120).
 *
 * One palette per act, not per level: a level takes its act's sky and ground.
 * Until 2026-12-26 every level carried its own `background` and `groundColor`,
 * so "one look per act" was enforced by nothing. Acts 2-4 still carry the
 * colours of one of their own levels (L8, L12, L14) until item 259 dresses
 * them; Act 1 takes L1's and gets its dressing in item 258.
 */

/**
 * @typedef {Object} ActTheme
 * @property {[string, string]} sky  top and bottom of the background gradient
 * @property {string} ground         fill of the ground strip
 * @property {string} groundEdge     the line along the top of the ground
 * @property {string} tuft           ground-edge detail colour
 * @property {'tufts'|'slime'} edge  what lines the top of the ground
 * @property {'sewer'|null} backdrop set dressing painted over the sky, or none
 */

/** The one outline colour (style rules below). */
export const INK = '#1b1216';

/** Keyed by act number; the act's display name is ACT_NAMES in levels.js. @type {Record<number, ActTheme>} */
export const ACT_THEMES = Object.freeze({
  1: Object.freeze({
    sky: ['#3d2b1f', '#1e1208'],
    ground: '#2a2119',
    groundEdge: INK,
    tuft: '#6d9a2c',
    edge: 'slime',
    backdrop: 'sewer',
  }),
  2: Object.freeze({
    sky: ['#3c2c1c', '#22180e'],
    ground: '#1a120a',
    groundEdge: 'rgba(0,0,0,0.5)',
    tuft: '#3a8f3a',
    edge: 'tufts',
    backdrop: null,
  }),
  3: Object.freeze({
    sky: ['#b8ccd8', '#849ab4'],
    ground: '#607080',
    groundEdge: 'rgba(0,0,0,0.5)',
    tuft: '#3a8f3a',
    edge: 'tufts',
    backdrop: null,
  }),
  4: Object.freeze({
    sky: ['#2c1a26', '#160c14'],
    ground: '#100810',
    groundEdge: 'rgba(0,0,0,0.5)',
    tuft: '#3a8f3a',
    edge: 'tufts',
    backdrop: null,
  }),
});

/**
 * The theme of an act. Throws on an act with no theme rather than drawing a
 * level in undefined colours: tests/theme.test.js checks every act in LEVELS
 * has one, so this fires only for a level added without its act's palette.
 * @param {number} act
 * @returns {ActTheme}
 */
export function forAct(act) {
  const t = ACT_THEMES[act];
  if (!t) throw new Error(`theme: no palette for act ${act} - add it to ACT_THEMES in js/theme.js`);
  return t;
}

// ---------------------------------------------------------------------------
// Style rules (item 258): bold cartoon - one ink colour for every outline,
// flat colour with one highlight and one shadow tone, no blur.
// ---------------------------------------------------------------------------

/** Outline weights, px: a whole body, a part of one (head, ear), fine detail. */
export const LINE = Object.freeze({ body: 3.5, part: 2.5, detail: 1.75 });

/**
 * Move a #rrggbb colour toward black (amt < 0) or white (amt > 0), |amt| <= 1.
 * @param {string} hex
 * @param {number} amt
 */
export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const to = amt < 0 ? 0 : 255, k = Math.min(1, Math.abs(amt));
  const ch = s => Math.round(((n >> s) & 255) + (to - ((n >> s) & 255)) * k);
  return '#' + ((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1);
}

/**
 * The local-space vector that moves a point by (dx, dy) on SCREEN, whatever
 * the current rotation and scale: the light comes from the top left of the
 * screen, not of a spinning rat.
 */
function screenDelta(g, dx, dy) {
  const m = g.getTransform();
  const inv = m.invertSelf();
  const a = inv.transformPoint({ x: 0, y: 0 });
  const b = inv.transformPoint({ x: dx, y: dy });
  return { x: b.x - a.x, y: b.y - a.y };
}

/**
 * The cartoon fill of one closed shape: a highlight rim toward the top left,
 * a shadow rim toward the bottom right, the base between, an ink outline.
 * `trace(g)` builds the shape's path (beginPath included, no fill or stroke);
 * it is called several times. `size` is the shape's rough radius in px, which
 * sets the rim width. `inside(g)`, if given, paints within the shape (a
 * material pattern) before the outline.
 */
export function cartoonFill(g, trace, base, size, { line = LINE.body, alpha = 1, inside = null } = {}) {
  const rim = Math.max(1.5, Math.min(size * 0.14, 5));
  g.save();
  g.globalAlpha *= alpha;
  trace(g);
  g.fillStyle = shade(base, 0.35);
  g.fill();
  g.clip();
  // Shape shifted down-right: everything but the top-left rim goes shadow;
  // then clipped to it too, the shape shifted up-left fills base everywhere
  // but the bottom-right rim. Translations are undone by hand, not by
  // save/restore, because restore would also drop the clip.
  const d = screenDelta(g, rim * 0.5, rim * 0.5);
  g.translate(d.x, d.y);
  trace(g);
  g.fillStyle = shade(base, -0.3);
  g.fill();
  g.clip();
  g.translate(-2 * d.x, -2 * d.y);
  trace(g);
  g.fillStyle = base;
  g.fill();
  g.translate(d.x, d.y);
  if (inside) inside(g);
  g.restore();
  if (line > 0) {
    g.save();
    trace(g);
    g.strokeStyle = INK;
    g.lineWidth = line;
    g.lineJoin = 'round';
    g.stroke();
    g.restore();
  }
}

/**
 * What tells each material apart once targets carry no text label (item 258).
 * Keyed by MATERIALS name in target.js; tests/theme.test.js checks every
 * material has one. The colours themselves stay in MATERIALS, which main.js
 * also reads for hit debris.
 *   glass - two glints across the top left: brittle, shiny
 *   wood  - planks with grain: the crate
 *   steel - rivets set in from the corners: plating
 */
export const MATERIAL_LOOKS = Object.freeze({
  glass: Object.freeze({ pattern: 'glint' }),
  wood: Object.freeze({ pattern: 'planks' }),
  steel: Object.freeze({ pattern: 'rivets' }),
});

/**
 * Paint a material's pattern inside a shape already clipped to. `shape` gives
 * the centre, angle, a radius that covers the shape, and the outline vertices
 * (world space) when it has corners.
 * @param {CanvasRenderingContext2D} g
 * @param {string} name   a MATERIALS key
 * @param {string} base   the material's colour
 * @param {{x:number,y:number,angle:number,r:number,verts?:{x:number,y:number}[]}} shape
 */
export function paintMaterial(g, name, base, shape) {
  const look = MATERIAL_LOOKS[name];
  if (!look) throw new Error(`theme: no look for material ${name} - add it to MATERIAL_LOOKS in js/theme.js`);
  const { x, y, angle, r } = shape;
  g.save();
  if (look.pattern === 'planks') {
    g.translate(x, y);
    g.rotate(angle);
    g.strokeStyle = shade(base, -0.45);
    g.lineWidth = 2;
    const gap = Math.max(10, r * 0.38);
    for (let py = -r + gap; py < r; py += gap) {
      g.beginPath(); g.moveTo(-r, py); g.lineTo(r, py); g.stroke();
    }
    g.lineWidth = 1;
    g.strokeStyle = shade(base, -0.25);
    for (let py = -r + gap / 2; py < r; py += gap) {
      g.beginPath(); g.moveTo(-r * 0.6, py); g.lineTo(-r * 0.1, py - 1.5); g.stroke();
      g.beginPath(); g.moveTo(r * 0.15, py + 1); g.lineTo(r * 0.55, py); g.stroke();
    }
  } else if (look.pattern === 'glint') {
    g.translate(x, y);
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineCap = 'round';
    g.lineWidth = Math.max(2, r * 0.12);
    g.beginPath(); g.moveTo(-r * 0.55, -r * 0.05); g.lineTo(-r * 0.05, -r * 0.55); g.stroke();
    g.lineWidth = Math.max(1.5, r * 0.06);
    g.beginPath(); g.moveTo(-r * 0.4, r * 0.2); g.lineTo(r * 0.2, -r * 0.4); g.stroke();
  } else if (look.pattern === 'rivets') {
    const pts = shape.verts && shape.verts.length <= 8
      ? shape.verts.map(v => {
          const dx = x - v.x, dy = y - v.y, d = Math.hypot(dx, dy) || 1;
          const inset = Math.min(8, d * 0.4);
          return { x: v.x + dx / d * inset, y: v.y + dy / d * inset };
        })
      : Array.from({ length: 6 }, (_, i) => {
          const a = angle + i * Math.PI / 3;
          return { x: x + Math.cos(a) * r * 0.72, y: y + Math.sin(a) * r * 0.72 };
        });
    const rr = Math.max(1.8, Math.min(3, r * 0.08));
    for (const p of pts) {
      g.beginPath(); g.arc(p.x, p.y, rr, 0, Math.PI * 2);
      g.fillStyle = shade(base, -0.4); g.fill();
      g.beginPath(); g.arc(p.x - rr * 0.35, p.y - rr * 0.35, rr * 0.45, 0, Math.PI * 2);
      g.fillStyle = shade(base, 0.5); g.fill();
    }
  }
  g.restore();
}

/** Height of the ground strip and the headroom above it for edge detail, px. */
export const GROUND_H = 40;
export const GROUND_DETAIL_H = 9;

/**
 * Paint an act's ground strip into a 2D context of width w and height
 * GROUND_DETAIL_H + GROUND_H. Called once per act and width; the renderer
 * caches the result offscreen, so this costs nothing per frame.
 * @param {CanvasRenderingContext2D} g
 * @param {number} w
 * @param {ActTheme} t
 */
export function paintGround(g, w, t) {
  g.fillStyle = t.ground;
  g.fillRect(0, GROUND_DETAIL_H, w, GROUND_H);

  g.strokeStyle = t.groundEdge;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0, GROUND_DETAIL_H);
  g.lineTo(w, GROUND_DETAIL_H);
  g.stroke();

  if (t.edge === 'slime') {
    // Sewer: a wet stone lip with slime hanging DOWN over it - nothing grows
    // up out of a sewer floor. Seams between paving stones below.
    g.strokeStyle = shade(t.ground, -0.35);
    g.lineWidth = 2;
    for (let x = 30; x < w; x += 64) {
      g.beginPath(); g.moveTo(x, GROUND_DETAIL_H + 2); g.lineTo(x - 4, GROUND_DETAIL_H + GROUND_H); g.stroke();
    }
    g.fillStyle = t.tuft;
    g.fillRect(0, GROUND_DETAIL_H - 2, w, 5);
    for (let x = 6; x < w; x += 17) {
      const len = 4 + ((Math.sin(x * 0.7) + 1) * 4.5);
      g.beginPath();
      g.ellipse(x, GROUND_DETAIL_H + 2 + len / 2, 2.6, len / 2, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = shade(t.tuft, 0.35);
    g.fillRect(0, GROUND_DETAIL_H - 2, w, 1.5);
    g.strokeStyle = INK;
    g.lineWidth = LINE.part;
    g.beginPath(); g.moveTo(0, GROUND_DETAIL_H - 2); g.lineTo(w, GROUND_DETAIL_H - 2); g.stroke();
    return;
  }

  g.fillStyle = t.tuft;
  for (let x = 10; x < w; x += 22) {
    const h = 6 + Math.sin(x * 0.3) * 3;
    g.fillRect(x, GROUND_DETAIL_H - h, 4, h);
  }
}

/**
 * Paint an act's set dressing over its sky, once per act and canvas size (the
 * renderer caches it). Kept low-contrast and behind everything: it must never
 * read as something to hit (L0118).
 * @param {CanvasRenderingContext2D} g
 * @param {number} w
 * @param {number} h
 * @param {ActTheme} t
 */
export function paintBackdrop(g, w, h, t) {
  if (t.backdrop !== 'sewer') return;
  const floor = h - GROUND_H;
  const mortar = shade(t.sky[1], -0.4);
  const brick = shade(t.sky[0], 0.06);

  // Brickwork, faint: alternate rows offset by half a brick.
  g.save();
  g.globalAlpha = 0.35;
  g.strokeStyle = mortar;
  g.lineWidth = 2;
  const bw = 56, bh = 24;
  for (let row = 0, y = 0; y < floor; row++, y += bh) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
    for (let x = (row % 2) * bw / 2; x < w; x += bw) {
      g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + bh); g.stroke();
    }
  }
  g.restore();

  // Two tunnel mouths: dark arches standing on the floor.
  for (const [cx, aw] of [[w * 0.3, 150], [w * 0.78, 120]]) {
    const top = floor - aw * 1.15;
    const arch = gg => {
      gg.beginPath();
      gg.moveTo(cx - aw / 2, floor);
      gg.lineTo(cx - aw / 2, top + aw / 2);
      gg.arc(cx, top + aw / 2, aw / 2, Math.PI, 0);
      gg.lineTo(cx + aw / 2, floor);
      gg.closePath();
    };
    g.save();
    arch(g);
    g.fillStyle = shade(t.sky[1], -0.55);
    g.globalAlpha = 0.75;
    g.fill();
    g.globalAlpha = 0.5;
    g.strokeStyle = brick;
    g.lineWidth = 10;
    g.stroke();
    g.restore();
  }

  // A run of pipe along the top with a joint collar, in the flat style.
  const py = h * 0.12, pr = 11;
  g.save();
  g.globalAlpha = 0.7;
  const pipeCol = '#4f5a3c';
  g.fillStyle = pipeCol;
  g.fillRect(0, py - pr, w, pr * 2);
  g.fillStyle = shade(pipeCol, 0.3);
  g.fillRect(0, py - pr, w, 4);
  g.fillStyle = shade(pipeCol, -0.35);
  g.fillRect(0, py + pr - 5, w, 5);
  g.strokeStyle = INK;
  g.lineWidth = LINE.part;
  g.strokeRect(-2, py - pr, w + 4, pr * 2);
  for (const x of [w * 0.18, w * 0.62]) {
    g.fillStyle = shade(pipeCol, -0.1);
    g.fillRect(x - 9, py - pr - 4, 18, pr * 2 + 8);
    g.strokeRect(x - 9, py - pr - 4, 18, pr * 2 + 8);
  }
  g.restore();
}

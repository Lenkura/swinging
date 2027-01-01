/**
 * The game's look, in one place (art-style decision 2026-12-26, items 257-260).
 *
 * Presentation only: nothing here is read by physics, damage, scoring or
 * telemetry, so changing a colour never changes how a level plays and never
 * needs a LAYOUT_VERSION bump (L0120).
 *
 * One palette per act, not per level: a level takes its act's sky and ground.
 * Until 2026-12-26 every level carried its own `background` and `groundColor`,
 * so "one look per act" was enforced by nothing. Each act names a floor
 * (GROUND_EDGES) and a backdrop (BACKDROPS) painter; tests/theme.test.js checks
 * every name has one.
 *
 * Set dressing rules (L0118): backdrops stay faint (20-50% alpha, lowest where
 * they reach target height), take no ink
 * outline, and draw nothing red and no blade or saw shape - Act 4 has real
 * blades, whose red edge is the one danger signal.
 */

/**
 * @typedef {Object} ActTheme
 * @property {[string, string]} sky  top and bottom of the background gradient
 * @property {string} ground         fill of the ground strip
 * @property {string} accent         the floor's detail colour (slime, nails, grout, hazard stripe)
 * @property {'slime'|'boards'|'tiles'|'hazard'} edge  the floor painter, a GROUND_EDGES key
 * @property {'sewer'|'warehouse'|'lab'|'gauntlet'} backdrop  the set dressing, a BACKDROPS key
 */

/** The one outline colour (style rules below). */
export const INK = '#1b1216';

/**
 * The HUD and menu colours (item 260), the same in every act. css/style.css
 * declares each again as a variable (`paperDim` is `--paper-dim`) so the panels
 * are styled before any script runs; tests/theme.test.js holds the two equal.
 */
export const UI = Object.freeze({
  paper: '#f6ead0',     // panels
  card: '#fffaee',      // buttons and cards on a panel
  paperDim: '#d9cbb0',  // a locked level
  muted: '#6b5648',     // secondary text on paper
  cream: '#fff4dc',     // text over play, always with an ink outline or on ink
  track: '#5b4a44',     // the empty part of a bar
  gold: '#f9c74f',      // main buttons, earned stars
  win: '#a84300',       // result headings, dark enough for paper
  actClear: '#0f6b57',
  crack: '#1f6378',
  survive: '#5c5560',
  fail: '#b3202c',
});

/** Keyed by act number; the act's display name is ACT_NAMES in levels.js. @type {Record<number, ActTheme>} */
export const ACT_THEMES = Object.freeze({
  // The Sewer: dark brown brick, tunnel mouths, slime over a paved floor.
  1: Object.freeze({
    sky: ['#3d2b1f', '#1e1208'],
    ground: '#2a2119',
    accent: '#6d9a2c',
    edge: 'slime',
    backdrop: 'sewer',
  }),
  // The Warehouse: dusty ochre, lighter and warmer than the sewer so the two
  // acts read as different places; shelving behind, a board floor.
  2: Object.freeze({
    sky: ['#7a6440', '#463520'],
    ground: '#5a4026',
    accent: '#a9adb2',
    edge: 'boards',
    backdrop: 'warehouse',
  }),
  // The Lab: the one light act - tile wall, a bench of glassware, white floor tiles.
  3: Object.freeze({
    sky: ['#c4d2dc', '#93a7bc'],
    ground: '#d6dde3',
    accent: '#8a97a5',
    edge: 'tiles',
    backdrop: 'lab',
  }),
  // The Gauntlet: dark plum machine hall - girders, amber lamps, a hazard-striped floor.
  4: Object.freeze({
    sky: ['#2c1a26', '#160c14'],
    ground: '#1e161b',
    accent: '#e0b030',
    edge: 'hazard',
    backdrop: 'gauntlet',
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
  const edge = GROUND_EDGES[t.edge];
  if (!edge) throw new Error(`theme: no floor painter '${t.edge}' - add it to GROUND_EDGES in js/theme.js`);
  g.fillStyle = t.ground;
  g.fillRect(0, GROUND_DETAIL_H, w, GROUND_H);
  edge(g, w, t, GROUND_DETAIL_H);
  // Every floor ends in the same ink line, so the surface the rat lies on reads
  // the same in every act.
  g.strokeStyle = INK;
  g.lineWidth = LINE.part;
  g.beginPath(); g.moveTo(0, GROUND_DETAIL_H); g.lineTo(w, GROUND_DETAIL_H); g.stroke();
}

/** Line from (x1,y1) to (x2,y2) in the current stroke style. */
function seg(g, x1, y1, x2, y2) {
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
}

/**
 * Floor painters, keyed by ActTheme.edge. Each paints inside the ground strip
 * (top at y0, GROUND_H tall) and, for overhanging detail, the GROUND_DETAIL_H
 * above it; paintGround has already filled the strip and draws the top line.
 */
export const GROUND_EDGES = Object.freeze({
  // Sewer: slime hanging DOWN over a wet stone lip - nothing grows up out of a
  // sewer floor. Seams between paving stones below.
  slime(g, w, t, y0) {
    g.strokeStyle = shade(t.ground, -0.35);
    g.lineWidth = 2;
    for (let x = 30; x < w; x += 64) seg(g, x, y0 + 2, x - 4, y0 + GROUND_H);
    g.fillStyle = t.accent;
    g.fillRect(0, y0, w, 3);
    for (let x = 6; x < w; x += 17) {
      const len = 4 + ((Math.sin(x * 0.7) + 1) * 4.5);
      g.beginPath();
      g.ellipse(x, y0 + 2 + len / 2, 2.6, len / 2, 0, 0, Math.PI * 2);
      g.fill();
    }
  },
  // Warehouse: two courses of floorboards with staggered butt joints, a nail
  // head either side of each joint, and a lit top edge.
  boards(g, w, t, y0) {
    const course = GROUND_H / 2;
    g.fillStyle = shade(t.ground, 0.18);
    g.fillRect(0, y0, w, 4);
    g.strokeStyle = shade(t.ground, -0.4);
    g.lineWidth = 2;
    seg(g, 0, y0 + course, w, y0 + course);
    g.fillStyle = t.accent;
    for (let row = 0; row < 2; row++) {
      const top = y0 + row * course;
      for (let x = row ? 70 : 20; x < w; x += 110) {
        g.strokeStyle = shade(t.ground, -0.4);
        g.lineWidth = 2;
        seg(g, x, top, x, top + course);
        for (const nx of [x - 6, x + 6]) {
          g.beginPath(); g.arc(nx, top + course / 2, 1.6, 0, Math.PI * 2); g.fill();
        }
      }
    }
    // A little grain on each board.
    g.strokeStyle = shade(t.ground, -0.18);
    g.lineWidth = 1;
    for (let x = 40; x < w; x += 55) {
      const y = y0 + 6 + ((x * 7) % 26);
      seg(g, x, y, x + 22, y + 1);
    }
  },
  // Lab: square white tiles with grout lines, a steel skirting strip on top.
  tiles(g, w, t, y0) {
    const tile = 20;
    g.strokeStyle = t.accent;
    g.lineWidth = 1.5;
    for (let y = y0 + tile; y < y0 + GROUND_H; y += tile) seg(g, 0, y, w, y);
    for (let x = tile; x < w; x += tile) seg(g, x, y0 + 5, x, y0 + GROUND_H);
    g.fillStyle = '#9aa7b3';
    g.fillRect(0, y0, w, 5);
    g.fillStyle = shade('#9aa7b3', 0.4);
    g.fillRect(0, y0, w, 1.5);
  },
  // Gauntlet: a yellow-and-ink hazard band along the edge over dark plate with
  // rivets at the plate seams.
  hazard(g, w, t, y0) {
    const band = 9;
    g.save();
    g.beginPath(); g.rect(0, y0, w, band); g.clip();
    g.fillStyle = t.accent;
    g.fillRect(0, y0, w, band);
    g.fillStyle = INK;
    for (let x = -band; x < w + band; x += 18) {
      g.beginPath();
      g.moveTo(x, y0 + band); g.lineTo(x + 9, y0); g.lineTo(x + 18, y0); g.lineTo(x + 9, y0 + band);
      g.closePath(); g.fill();
    }
    g.restore();
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    seg(g, 0, y0 + band, w, y0 + band);
    g.strokeStyle = shade(t.ground, -0.45);
    g.lineWidth = 2;
    g.fillStyle = shade(t.ground, 0.25);
    for (let x = 60; x < w; x += 120) {
      seg(g, x, y0 + band, x, y0 + GROUND_H);
      for (const ry of [y0 + band + 8, y0 + GROUND_H - 8]) {
        for (const rx of [x - 7, x + 7]) {
          g.beginPath(); g.arc(rx, ry, 1.8, 0, Math.PI * 2); g.fill();
        }
      }
    }
  },
});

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
  const paint = BACKDROPS[t.backdrop];
  if (!paint) throw new Error(`theme: no backdrop '${t.backdrop}' - add it to BACKDROPS in js/theme.js`);
  paint(g, w, h, t, h - GROUND_H);
}

/** Set dressing painters, keyed by ActTheme.backdrop; `floor` is the y the ground starts at. */
export const BACKDROPS = Object.freeze({
  sewer: paintSewer,
  warehouse: paintWarehouse,
  lab: paintLab,
  gauntlet: paintGauntlet,
});

// Warehouse: pallet racking - pairs of uprights with shelves, crates and
// sacks on them as flat dark silhouettes (no planks: they must not read as
// the wooden targets), and a hanging lamp's pool of light.
function paintWarehouse(g, w, h, t, floor) {
  const dark = shade(t.sky[1], -0.45);
  g.save();
  // Light pools from two hanging lamps, before the racking so it stands in them.
  for (const lx of [w * 0.25, w * 0.72]) {
    const pool = g.createRadialGradient(lx, h * 0.08, 10, lx, h * 0.45, h * 0.55);
    pool.addColorStop(0, 'rgba(255,220,150,0.16)');
    pool.addColorStop(1, 'rgba(255,220,150,0)');
    g.fillStyle = pool;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 0.5;
    g.strokeStyle = dark; g.lineWidth = 2;
    seg(g, lx, 0, lx, h * 0.06);
    g.fillStyle = dark;
    g.beginPath(); g.moveTo(lx - 16, h * 0.08); g.lineTo(lx - 6, h * 0.06); g.lineTo(lx + 6, h * 0.06); g.lineTo(lx + 16, h * 0.08); g.closePath(); g.fill();
    g.globalAlpha = 1;
  }
  // 0.22, not the sewer's 0.35-0.5: these sit at target height, and at 0.4 the
  // crates behind L10's shields competed with them (screenshots, item 259).
  g.globalAlpha = 0.22;
  g.fillStyle = dark;
  const bayW = 170, shelfGap = 105, top = floor - shelfGap * 3 - 10;
  for (let bx = 30; bx < w; bx += bayW + 90) {
    g.fillRect(bx, top, 8, floor - top);
    g.fillRect(bx + bayW, top, 8, floor - top);
    for (let s = 0; s < 3; s++) {
      const sy = floor - shelfGap * (s + 1);
      g.fillRect(bx, sy, bayW + 8, 6);
      // Two or three loads on each shelf, sizes picked from the position so
      // the pattern repeats exactly on every load.
      let cx = bx + 14;
      for (let k = 0; k < 3; k++) {
        const seed = (bx * 13 + s * 37 + k * 71) % 97;
        const cw = 34 + (seed % 22), ch = 30 + (seed % 40);
        if (cx + cw > bx + bayW) break;
        if (seed % 3 === 0) {
          g.beginPath(); g.ellipse(cx + cw / 2, sy - ch * 0.4, cw / 2, ch * 0.4, 0, 0, Math.PI * 2); g.fill();
        } else {
          g.fillRect(cx, sy - ch, cw, ch);
        }
        cx += cw + 10;
      }
    }
  }
  g.restore();
}

// Lab: a white-tiled wall, a bench along the back with glassware on it.
function paintLab(g, w, h, t, floor) {
  g.save();
  g.globalAlpha = 0.3;
  g.strokeStyle = shade(t.sky[1], -0.2);
  g.lineWidth = 1.5;
  for (let y = 0; y < floor; y += 44) seg(g, 0, y, w, y);
  for (let x = 0; x < w; x += 44) seg(g, x, 0, x, floor);
  g.globalAlpha = 0.4;
  const dark = shade(t.sky[1], -0.4);
  g.fillStyle = dark;
  const benchY = floor - 70;
  g.fillRect(0, benchY, w, 8);
  for (let x = 40; x < w; x += 220) { g.fillRect(x, benchY, 8, 70); g.fillRect(x + 150, benchY, 8, 70); }
  // Glassware: a conical flask, a beaker and a tall cylinder, repeated.
  for (let x = 90; x < w; x += 260) {
    g.beginPath();
    g.moveTo(x - 4, benchY - 40); g.lineTo(x + 4, benchY - 40); g.lineTo(x + 4, benchY - 26);
    g.lineTo(x + 18, benchY); g.lineTo(x - 18, benchY); g.lineTo(x - 4, benchY - 26);
    g.closePath(); g.fill();
    g.fillRect(x + 40, benchY - 28, 22, 28);
    g.fillRect(x + 80, benchY - 54, 9, 54);
  }
  g.restore();
}

// Gauntlet: steel trusses up into the dark, amber warning lamps on them.
// Amber, never red: red is the sharp blade's danger edge (L0118).
function paintGauntlet(g, w, h, t, floor) {
  const steel = shade(t.sky[0], 0.18);
  g.save();
  g.globalAlpha = 0.3;
  g.fillStyle = steel;
  g.strokeStyle = steel;
  g.lineWidth = 4;
  for (let x = 70; x < w; x += 300) {
    g.fillRect(x, 0, 10, floor);
    g.fillRect(x + 60, 0, 10, floor);
    for (let y = 0; y < floor - 60; y += 90) {
      seg(g, x + 5, y, x + 65, y + 90);
      seg(g, x + 65, y, x + 5, y + 90);
    }
  }
  // A cross beam high up.
  g.fillRect(0, h * 0.06, w, 12);
  g.restore();
  for (let x = 70; x < w; x += 300) {
    const ly = h * 0.06 + 30, lx = x + 35;
    const halo = g.createRadialGradient(lx, ly, 2, lx, ly, 60);
    halo.addColorStop(0, 'rgba(255,176,48,0.35)');
    halo.addColorStop(1, 'rgba(255,176,48,0)');
    g.fillStyle = halo;
    g.fillRect(lx - 60, ly - 60, 120, 120);
    g.globalAlpha = 0.85;
    g.fillStyle = '#e8a83a';
    g.beginPath(); g.arc(lx, ly, 5, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
  }
}

// Sewer: faint brickwork, two tunnel mouths, a pipe along the top.
function paintSewer(g, w, h, t, floor) {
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

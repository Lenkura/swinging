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
 */

/** Keyed by act number; the act's display name is ACT_NAMES in levels.js. @type {Record<number, ActTheme>} */
export const ACT_THEMES = Object.freeze({
  1: Object.freeze({
    sky: ['#3d2b1f', '#1e1208'],
    ground: '#1a1008',
    groundEdge: 'rgba(0,0,0,0.5)',
    tuft: '#3a8f3a',
  }),
  2: Object.freeze({
    sky: ['#3c2c1c', '#22180e'],
    ground: '#1a120a',
    groundEdge: 'rgba(0,0,0,0.5)',
    tuft: '#3a8f3a',
  }),
  3: Object.freeze({
    sky: ['#b8ccd8', '#849ab4'],
    ground: '#607080',
    groundEdge: 'rgba(0,0,0,0.5)',
    tuft: '#3a8f3a',
  }),
  4: Object.freeze({
    sky: ['#2c1a26', '#160c14'],
    ground: '#100810',
    groundEdge: 'rgba(0,0,0,0.5)',
    tuft: '#3a8f3a',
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

  g.fillStyle = t.tuft;
  for (let x = 10; x < w; x += 22) {
    const h = 6 + Math.sin(x * 0.3) * 3;
    g.fillRect(x, GROUND_DETAIL_H - h, 4, h);
  }
}

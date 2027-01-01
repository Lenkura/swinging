import { RAT_VARIANTS, tailBaseWorld, tailBaseLocal, damageState } from './rat.js';
import { MATERIALS } from './target.js';
import * as Particles from './particles.js';
import { GROUND_TOP_INSET } from './physics.js';
import * as Theme from './theme.js';

let canvas, ctx;
let canvasW, canvasH;

// Trail ring buffer
const TRAIL_MAX = 30;
const trail = [];

// Per-level render caches (invalidated when level identity changes)
let cachedBackdrop = null;
let cachedBackdropKey = '';
let cachedGroundCanvas = null;
let cachedGroundKey = '';

// Persistent ground decal layer — blood splats accumulate across the whole
// attempt and are cleared on level restart.
let decalCanvas = null;
let decalCtx = null;

export function paintSplat(x, intensity, scale = 1) {
  if (!decalCanvas) {
    decalCanvas = document.createElement('canvas');
    decalCanvas.width = canvasW;
    decalCanvas.height = canvasH;
    decalCtx = decalCanvas.getContext('2d');
  }
  const groundTop = canvasH - GROUND_TOP_INSET; // surface line drawn by drawGround
  const count = Math.round((3 + intensity * 5) * scale);
  for (let i = 0; i < count; i++) {
    const sx = x + (Math.random() - 0.5) * (70 + intensity * 90) * scale;
    const sy = groundTop + 4 + Math.random() * 26;
    const r = (2 + Math.random() * 3.5 * (0.5 + intensity)) * scale;
    decalCtx.beginPath();
    decalCtx.ellipse(sx, sy, r * (1.3 + Math.random() * 0.8), r * 0.55, 0, 0, Math.PI * 2);
    decalCtx.fillStyle = `rgba(${110 + Math.floor(Math.random() * 40)},8,14,${0.45 + Math.random() * 0.3})`;
    decalCtx.fill();
  }
}

export function clearDecals() {
  if (decalCtx) decalCtx.clearRect(0, 0, decalCanvas.width, decalCanvas.height);
}

export function init(canvasEl) {
  canvas = canvasEl;
  ctx = canvas.getContext('2d');
  canvasW = canvas.width;
  canvasH = canvas.height;
}

export function updateTrail(x, y, maxLen = TRAIL_MAX) {
  trail.push({ x, y });
  if (trail.length > maxLen) trail.shift();
}

export function clearTrail() { trail.length = 0; }

export function draw({
  state,
  level,
  pivot,
  yoyoBody,
  targetBodies,
  bumperBodies = [],
  bladeBodies = [],
  fragmentBodies,
  stringConstraint,
  ropeBodies = null,
  grabTip = null,
  handZone = null,
  angularSpeed,
  hpFraction = 1.0,
  hitCount = 0,
  hitLabel = null,
  shake = 0,
  flash = false,
  squash = 0,
}) {
  ctx.clearRect(0, 0, canvasW, canvasH);
  ctx.save();
  if (shake > 0) {
    ctx.translate(
      (Math.random() - 0.5) * 2 * shake,
      (Math.random() - 0.5) * 2 * shake
    );
  }

  drawBackground(level);
  drawGround(level);
  if (decalCanvas) ctx.drawImage(decalCanvas, 0, 0);
  // Drawn early so it reads as part of the arena rather than an overlay, and
  // never covers a target. A zone the player cannot see cannot guide anyone -
  // the same lesson the shield tiers taught when all three drew one colour.
  if (handZone) drawHandZone(handZone);

  const ratVariant = yoyoBody ? RAT_VARIANTS[yoyoBody.plugin?.variantKey || 'standard'] : null;

  // In READY the rope exists but nothing holds it - the tail lies on the ground
  // waiting to be grabbed - so it has to draw despite there being no anchor.
  const showTail = yoyoBody && (
    (stringConstraint && state === 'SWINGING') ||
    (state === 'READY' && !!ropeBodies?.length)
  );
  // A drawn tail sits behind the scenery; a physical rope must sit in front of
  // it, or a rope caught on a bumper renders as a straight line disappearing
  // behind the very obstacle it is snagged on.
  if (showTail && !ropeBodies?.length) {
    drawTail(pivot, yoyoBody, angularSpeed, stringConstraint, ratVariant, null);
  }

  drawBlades(bladeBodies);
  drawTrail(yoyoBody, level);
  drawFragments(fragmentBodies);
  drawBumpers(bumperBodies);
  drawTargets(targetBodies);

  if (showTail && ropeBodies?.length) {
    drawTail(pivot, yoyoBody, angularSpeed, stringConstraint, ratVariant, ropeBodies);
  }

  if (yoyoBody) {
    drawRat(yoyoBody, ratVariant, hpFraction, flash, squash);
    if (yoyoBody.plugin.cracked && yoyoBody.plugin.crackPattern) {
      drawCracks(yoyoBody, yoyoBody.plugin.crackPattern);
    }
  }

  Particles.draw(ctx);

  drawSpeedMeter(angularSpeed);
  if (stringConstraint) drawPivotHand(pivot, state);
  if (state === 'READY' && grabTip) drawGrabHint(grabTip);
  drawHpBar(hpFraction);
  drawHitCounter(hitCount);
  if (hitLabel && hitLabel.alpha > 0) drawHitLabel(hitLabel);
  ctx.restore();
}

// The act's sky and ground come from js/theme.js: a level carries no colours
// of its own (item 257). Both are cached per act and canvas size.
function drawBackground(level) {
  const key = level.act + '|' + canvasW + '|' + canvasH;
  if (!cachedBackdrop || cachedBackdropKey !== key) {
    const t = Theme.forAct(level.act);
    const oc = document.createElement('canvas');
    oc.width = canvasW;
    oc.height = canvasH;
    const g = oc.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, canvasH);
    grad.addColorStop(0, t.sky[0]);
    grad.addColorStop(1, t.sky[1]);
    g.fillStyle = grad;
    g.fillRect(0, 0, canvasW, canvasH);
    Theme.paintBackdrop(g, canvasW, canvasH, t);
    cachedBackdrop = oc;
    cachedBackdropKey = key;
  }
  ctx.drawImage(cachedBackdrop, 0, 0);
}

function drawGround(level) {
  const key = level.act + '|' + canvasW;
  if (!cachedGroundCanvas || cachedGroundKey !== key) {
    const oc = document.createElement('canvas');
    oc.width = canvasW;
    oc.height = Theme.GROUND_DETAIL_H + Theme.GROUND_H;
    Theme.paintGround(oc.getContext('2d'), canvasW, Theme.forAct(level.act));
    cachedGroundCanvas = oc;
    cachedGroundKey = key;
  }
  ctx.drawImage(cachedGroundCanvas, 0, canvasH - Theme.GROUND_DETAIL_H - Theme.GROUND_H);
}

/**
 * Catmull-Rom through the given control points, so a 10-segment rope reads as
 * a curve rather than a polygon. Returns a densified polyline the tapered
 * stroker can walk.
 */
function smoothPolyline(pts, samplesPerSpan = 4) {
  if (pts.length < 3) return pts;
  const at = i => pts[Math.max(0, Math.min(pts.length - 1, i))];
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    for (let s = 0; s < samplesPerSpan; s++) {
      const t = s / samplesPerSpan, t2 = t * t, t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Tapered stroke: thin at the hand, thickening toward the body. */
function strokeTaperedTail(pts, r, variant) {
  // Two passes (dark underlay, then colour) instead of shadowBlur: a shadowed
  // stroke per span would mean 40+ blurred draws a frame, and task 86 is
  // already about getting shadowBlur out of the per-frame path.
  // Underlay kept narrow: at +1.9 the rope read as a thick stick next to the
  // old thin drawn tail, which is a visual regression even though the
  // geometry is now honest. Since item 261 the underlay is the ink outline of
  // the cartoon style, at +1.4 (0.7 px a side), not a 28% black shadow.
  for (const [color, widen] of [[Theme.INK, 1.4], [variant.tailColor, 0]]) {
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < pts.length - 1; i++) {
      const t = i / (pts.length - 1);
      ctx.lineWidth = r * (0.08 + 0.22 * t) + widen;
      ctx.beginPath();
      ctx.moveTo(pts[i].x, pts[i].y);
      ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
      ctx.stroke();
    }
  }
}

function drawTail(pivot, body, normalizedSpeed, constraint, variant, ropeBodies) {
  const r = body.plugin.radius;
  const angle = body.angle;
  // Tail base in world space - the rope's anchor (rat.js tailBaseWorld)
  const { x: ex, y: ey } = tailBaseWorld(body.position, angle, r);

  const px = pivot.x, py = pivot.y;

  // Segmented rope: the tail IS the physics. Draw where the bodies actually
  // are, so a rope draped over a bumper looks draped instead of tracing a
  // clean parabola through it.
  if (ropeBodies && ropeBodies.length) {
    // With no constraint there is no hand yet, so the tail starts at its own
    // free tip; prepending the stale level pivot would draw a line to nowhere.
    const control = constraint ? [{ x: px, y: py }] : [];
    for (const seg of ropeBodies) control.push({ x: seg.position.x, y: seg.position.y });
    control.push({ x: ex, y: ey });
    strokeTaperedTail(smoothPolyline(control), r, variant);
    return;
  }

  const dx = ex - px;
  const dy = ey - py;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist < 1) return;

  const perpX = -dy / dist;
  const perpY = dx / dist;

  // Gravity sag: stronger when the tail is horizontal, zero when vertical
  const horizontalFraction = Math.abs(dx) / dist;
  const gravSag = horizontalFraction * dist * 0.18;

  // Extra sag when the tail is slack (rat closer than constraint length)
  const slack = Math.max(0, (constraint?.length ?? dist) - dist);
  const slackSag = slack * 0.4;

  const totalSag = gravSag + slackSag;

  // Lateral bow from swing speed
  const speedBow = normalizedSpeed * 16;

  // Build 8 tail points with parabolic gravity + speed bow
  const N = 8;
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const s = Math.sin(t * Math.PI); // 0 at ends, peak at midpoint
    pts.push({
      x: px + dx * t + perpX * speedBow * s,
      y: py + dy * t + perpY * speedBow * s + totalSag * s,
    });
  }

  // Thin at the hand (t=0), thick where it meets the body (t=1)
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 3;
  ctx.strokeStyle = variant.tailColor;
  ctx.lineCap = 'round';
  for (let i = 0; i < pts.length - 1; i++) {
    const t = i / (pts.length - 1);
    ctx.lineWidth = r * (0.08 + 0.22 * t);
    ctx.beginPath();
    ctx.moveTo(pts[i].x, pts[i].y);
    ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
}

function drawTrail(yoyo, level) {
  if (!yoyo || trail.length < 2) return;
  const v = RAT_VARIANTS[yoyo.plugin?.variantKey || 'standard'];
  for (let i = 1; i < trail.length; i++) {
    const alpha = (i / trail.length) * 0.25;
    const r = v.radius * (i / trail.length) * 0.7;
    ctx.beginPath();
    ctx.arc(trail[i].x, trail[i].y, Math.max(1, r), 0, Math.PI * 2);
    ctx.fillStyle = v.trailColor + alpha + ')';
    ctx.fill();
  }
}

/**
 * Blades - the only thing in the game that can make you lose, drawn by TIER
 * (bladeTier, see BLADE_TIERS in target.js) so a blade's danger reads before
 * it is met (rule 9). The player's rule (2026-10-05): different thresholds must
 * look different, and the more dangerous must LOOK it. Danger is inverse to the
 * threshold - 'sharp' cuts at a far lower speed than 'dull'.
 *
 *  - dull:  matte grey bar, low rounded scallops, dark outline, no red. Reads
 *           as a hazard you can brush past if the tail is not whipping.
 *  - sharp: bright polished steel, long jagged teeth on both edges and a red
 *           edge that pulses. Reads as "never let the tail touch this".
 *
 * Both are drawn along the blade's long axis whatever its w/h orientation.
 */
function drawBlades(blades) {
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 1000 * 5);
  for (const b of blades) {
    const { w, h, tier } = b.plugin;
    const len = Math.max(w, h), thick = Math.min(w, h);
    ctx.save();
    ctx.translate(b.position.x, b.position.y);
    ctx.rotate(b.angle + (h > w ? Math.PI / 2 : 0));
    if (tier === 'sharp') drawSharpBlade(len, thick, pulse);
    else drawDullBlade(len, thick);
    ctx.restore();
  }
}

function drawDullBlade(len, thick) {
  const x0 = -len / 2, y0 = -thick / 2;
  // Blunt scallops on both edges, inside the body's silhouette plus a little,
  // so the outline stays soft and nothing points outward.
  const n = Math.max(3, Math.floor(len / 18));
  const r = thick * 0.35;
  ctx.fillStyle = '#6f767d';
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const cx = x0 + (i + 0.5) * (len / n);
    ctx.moveTo(cx + r, y0); ctx.arc(cx, y0, r, 0, Math.PI, true);
    ctx.moveTo(cx + r, -y0); ctx.arc(cx, -y0, r, 0, Math.PI);
  }
  ctx.fill();
  ctx.fillStyle = '#8a9198';
  ctx.fillRect(x0, y0, len, thick);
  ctx.strokeStyle = Theme.INK;
  ctx.lineWidth = Theme.LINE.detail;
  ctx.strokeRect(x0, y0, len, thick);
}

function drawSharpBlade(len, thick, pulse) {
  const x0 = -len / 2, y0 = -thick / 2;
  const n = Math.max(4, Math.floor(len / 11));
  const step = len / n, tooth = thick * 0.8;
  // Long jagged teeth on both edges - the silhouette itself says "cuts".
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  for (let i = 0; i < n; i++) {
    ctx.lineTo(x0 + (i + 0.3) * step, y0 - tooth);
    ctx.lineTo(x0 + (i + 1) * step, y0);
  }
  ctx.lineTo(-x0, -y0);
  for (let i = n - 1; i >= 0; i--) {
    ctx.lineTo(x0 + (i + 0.7) * step, -y0 + tooth);
    ctx.lineTo(x0 + i * step, -y0);
  }
  ctx.closePath();
  // Pulsing red edge: a wide translucent stroke under a thin solid one. No
  // shadowBlur - it is per-frame cost the perf pass (task 86) is removing.
  ctx.strokeStyle = `rgba(255,60,60,${0.25 + 0.35 * pulse})`;
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = '#eef4fa';
  ctx.fill();
  ctx.strokeStyle = '#ff3c3c';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // A polished highlight down the spine.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(x0 + 2, -1, len - 4, 2);
}

/**
 * The region the hand is confined to. Deliberately quiet - a dashed boundary and
 * a barely-there wash - because it is present for the whole level and must read
 * as the shape of the arena rather than as a warning.
 */
function drawHandZone(zone) {
  const x = zone.x * canvasW;
  const y = zone.y * canvasH;
  const w = zone.w * canvasW;
  const h = zone.h * canvasH;

  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  ctx.fillRect(x, y, w, h);

  ctx.setLineDash([9, 7]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.32)';
  ctx.strokeRect(x, y, w, h);

  // Corner ticks: the dashes alone read as decorative at a glance, and the
  // corners are what tell the player this is a bounded region.
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 2.5;
  const t = Math.min(18, w * 0.18, h * 0.18);
  for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * t, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + sy * t);
    ctx.stroke();
  }
  ctx.restore();
}

/** Mix two #rrggbb colours: t = 0 gives a, 1 gives b. */
function blendHexColors(hexA, hexB, t) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const ar = (a >> 16) & 0xff, ag = (a >> 8) & 0xff, ab = a & 0xff;
  const br = (b >> 16) & 0xff, bg = (b >> 8) & 0xff, bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  // #rrggbb, not rgb(): Theme.cartoonFill shades it, and shade() reads hex.
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
}

function drawRat(body, variant, hpFraction, flash = false, squash = 0, time = Date.now()) {
  const { x, y } = body.position;
  const r = variant.radius;
  const look = damageState(hpFraction);
  const bodyColor = blendHexColors(variant.color, variant.wornColor, 1 - hpFraction);
  ctx.save();
  ctx.translate(x, y);

  // Squash-and-stretch along the travel direction: subtle stretch with
  // speed, compression pulse on impact while squash outweighs it.
  const vx = body.velocity.x, vy = body.velocity.y;
  const speed = Math.hypot(vx, vy);
  const stretch = Math.min(speed / 120, 1) * 0.14;
  const net = stretch - squash * 0.3;
  if (speed > 0.5 && Math.abs(net) > 0.005) {
    const va = Math.atan2(vy, vx);
    ctx.rotate(va);
    ctx.scale(1 + net, 1 - net * 0.7);
    ctx.rotate(-va);
  }

  ctx.rotate(body.angle);

  // Body: the cartoon fill - rims lit from the top left of the screen, ink
  // outline - in place of the old blurred drop shadow (item 258).
  Theme.cartoonFill(ctx, g => {
    g.beginPath();
    g.ellipse(0, 0, r * 0.92, r * 0.65, 0, 0, Math.PI * 2);
  }, bodyColor, r * 0.65, { line: Theme.LINE.body });

  // Belly patch, its edge a darker trim rather than ink: an ink ring inside the
  // body read as a second outline at play size.
  ctx.beginPath();
  ctx.ellipse(r * 0.05, r * 0.14, r * 0.44, r * 0.27, 0, 0, Math.PI * 2);
  ctx.fillStyle = variant.trimColor;
  ctx.fill();
  ctx.strokeStyle = Theme.shade(variant.trimColor, -0.3);
  ctx.lineWidth = Theme.LINE.detail * 0.8;
  ctx.stroke();

  // Head (right side). Ears are drawn first so they sit behind it and only
  // their tops show - circles stacked on top read as buttons, not ears.
  const hx = r * 0.68, hy = -r * 0.08, hr = r * 0.46;
  const torn = look === 'injured' || look === 'critical';
  for (const [ex, ey, er] of ratEars(r, hx, hy, hr)) {
    // The back ear (first) takes a notch from injured on (item 261).
    const notch = torn && ex < hx ? -2.3 : null;
    const trace = scale => {
      ctx.beginPath();
      if (notch === null) {
        ctx.arc(ex, ey, er * scale, 0, Math.PI * 2);
      } else {
        ctx.arc(ex, ey, er * scale, notch + 0.4, notch - 0.4 + Math.PI * 2);
        ctx.lineTo(ex + Math.cos(notch) * er * 0.45, ey + Math.sin(notch) * er * 0.45);
        ctx.closePath();
      }
    };
    trace(1);
    ctx.fillStyle = bodyColor;
    ctx.fill();
    ctx.strokeStyle = Theme.INK;
    ctx.lineWidth = Theme.LINE.detail;
    ctx.lineJoin = 'round';
    ctx.stroke();
    trace(0.6);
    ctx.fillStyle = variant.earColor;
    ctx.fill();
  }
  Theme.cartoonFill(ctx, g => {
    g.beginPath();
    g.arc(hx, hy, hr, 0, Math.PI * 2);
  }, bodyColor, hr, { line: Theme.LINE.part });

  // Eye: big enough to carry the damage state at play size (~6 px across).
  drawRatEye(look, hx + r * 0.18, hy - r * 0.12, r);

  // Snout, inked, with the nose at its tip
  const sx = hx + hr * 0.82, sy = hy + r * 0.05;
  if (look === 'critical') {
    // Tongue out: lolls from under the snout, drawn first so the snout overlaps it
    ctx.beginPath();
    ctx.ellipse(sx - r * 0.04, sy + r * 0.2, r * 0.09, r * 0.15, 0.15, 0, Math.PI * 2);
    ctx.fillStyle = '#e86a7a';
    ctx.fill();
    ctx.strokeStyle = Theme.INK;
    ctx.lineWidth = Theme.LINE.detail * 0.8;
    ctx.stroke();
  }
  // Whiskers fan forward from under the snout, which covers their roots; the
  // old backward strokes crossed the eye, the feature that now carries state.
  ctx.lineCap = 'round';
  ctx.lineWidth = 1;
  for (let i = -1; i <= 1; i++) {
    const wy = sy + i * r * 0.07;
    ctx.strokeStyle = `rgba(220,215,200,${0.85 - Math.abs(i) * 0.2})`;
    ctx.beginPath();
    ctx.moveTo(sx, wy);
    ctx.lineTo(sx + r * 0.55, wy + i * r * 0.14 - r * 0.04);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.ellipse(sx, sy, r * 0.15, r * 0.11, 0.2, 0, Math.PI * 2);
  ctx.fillStyle = variant.snoutColor;
  ctx.fill();
  ctx.strokeStyle = Theme.INK;
  ctx.lineWidth = Theme.LINE.detail;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(sx + r * 0.1, sy - r * 0.01, r * 0.065, 0, Math.PI * 2);
  ctx.fillStyle = Theme.INK;
  ctx.fill();

  // Damage state overlays
  if (look !== 'healthy') drawRatDamage(look, hx, hy - hr * 0.6, r, time);

  // Impact flash — white blink over the rat silhouette for a couple frames
  if (flash) {
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.92, r * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(hx, hy, hr, 0, Math.PI * 2);
    ctx.fill();
    for (const [ex, ey, er] of ratEars(r, hx, hy, hr)) {
      ctx.beginPath();
      ctx.arc(ex, ey, er, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

/** The two ears as [x, y, radius], back ear first, for the head at (hx, hy). */
function ratEars(r, hx, hy, hr) {
  return [
    [hx - r * 0.2, hy - hr * 1.2, r * 0.25],
    [hx + r * 0.16, hy - hr * 1.12, r * 0.21],
  ];
}

/**
 * The eye carries the damage state (item 261): bright with a glint, spiralled
 * when dazed, squeezed shut when injured, crossed out when critical.
 */
function drawRatEye(look, x, y, r) {
  const er = r * 0.15;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = Theme.INK;
  if (look === 'injured' || look === 'critical') {
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.beginPath();
    if (look === 'injured') {
      // A wince: a chevron pointing at the snout, the eye squeezed shut
      ctx.moveTo(x - er * 0.8, y - er * 0.8);
      ctx.lineTo(x + er * 0.6, y);
      ctx.lineTo(x - er * 0.8, y + er * 0.8);
    } else {
      ctx.moveTo(x - er, y - er); ctx.lineTo(x + er, y + er);
      ctx.moveTo(x + er, y - er); ctx.lineTo(x - er, y + er);
    }
    ctx.stroke();
    return;
  }
  // The white, inked
  ctx.beginPath();
  ctx.ellipse(x, y, er, er * 1.15, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#f4efe4';
  ctx.fill();
  ctx.lineWidth = Theme.LINE.detail * 0.8;
  ctx.stroke();
  if (look === 'dazed') {
    // A spiral of about two turns, from the centre out
    ctx.lineWidth = Math.max(1, r * 0.045);
    ctx.beginPath();
    const turns = 2, steps = 24;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * turns * Math.PI * 2;
      const d = (i / steps) * er * 0.85;
      const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 1.1;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    return;
  }
  // Healthy: the pupil looks ahead, toward the snout, with a glint
  ctx.beginPath();
  ctx.arc(x + er * 0.3, y + er * 0.05, er * 0.6, 0, Math.PI * 2);
  ctx.fillStyle = Theme.INK;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + er * 0.45, y - er * 0.25, er * 0.22, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
}

function drawRatDamage(look, headX, headTopY, r, time) {
  // Orbiting stars, drawn as inked paths (item 261) - the old text glyph came
  // out in whatever font the system had. The orbit sits a quarter radius above
  // the old one so the stars no longer cover the eye, which carries the state.
  const orbitY = headTopY - r * 0.25;
  const stars = (color, period) => {
    const t = time / period;
    for (let i = 0; i < 3; i++) {
      const a = t + (i * Math.PI * 2 / 3);
      drawInkStar(headX + Math.cos(a) * r * 0.62, orbitY + Math.sin(a) * r * 0.22, r * 0.27, color);
    }
  };
  if (look === 'dazed') {
    stars('#FFD700', 500);
    return;
  }
  // Injured / Critical: gashes + blood drips
  const critical = look === 'critical';
  const woundCount = critical ? 4 : 2;
  const woundPositions = [
    [-r * 0.35, -r * 0.18, 0.5],
    [r * 0.06, r * 0.28, -0.3],
    [-r * 0.52, r * 0.12, 0.9],
    [r * 0.22, -r * 0.32, -0.7],
  ];
  // A gash: a thin lens, dark red inside, inked
  for (let i = 0; i < woundCount; i++) {
    const [wx, wy, rot] = woundPositions[i];
    const s = r * 0.17, w = r * 0.06;
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(-s, 0);
    ctx.quadraticCurveTo(0, -w * 2, s, 0);
    ctx.quadraticCurveTo(0, w * 2, -s, 0);
    ctx.closePath();
    ctx.fillStyle = '#7a0d16';
    ctx.fill();
    ctx.strokeStyle = Theme.INK;
    ctx.lineWidth = Theme.LINE.detail * 0.7;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // Blood drips — in local space so they fling outward as the rat spins.
  // A teardrop, inked, with one highlight.
  const dripPositions = critical
    ? [[-r*0.28, r*0.58, r*0.42], [r*0.12, r*0.62, r*0.32], [-r*0.58, r*0.42, r*0.28], [r*0.32, r*0.54, r*0.38]]
    : [[-r*0.28, r*0.58, r*0.22], [r*0.12, r*0.62, r*0.18]];
  for (const [dx, dy, len] of dripPositions) {
    // Fat at the bottom, pointed at the body: a drop about to fall
    const dr = r * 0.12;
    const by = dy + len - dr;
    ctx.beginPath();
    ctx.moveTo(dx, dy - dr * 0.3);
    ctx.quadraticCurveTo(dx + dr * 0.3, by - dr * 0.8, dx + dr, by);
    ctx.arc(dx, by, dr, 0, Math.PI);
    ctx.quadraticCurveTo(dx - dr * 0.3, by - dr * 0.8, dx, dy - dr * 0.3);
    ctx.closePath();
    ctx.fillStyle = '#b3121f';
    ctx.fill();
    ctx.strokeStyle = Theme.INK;
    ctx.lineWidth = Theme.LINE.detail * 0.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(dx - dr * 0.35, by - dr * 0.1, dr * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,200,200,0.7)';
    ctx.fill();
  }

  if (critical) stars('#FF3333', 380);
}

/** A five-point star at (x, y), outer radius `R`, filled and inked. */
function drawInkStar(x, y, R, color) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const d = i % 2 ? R * 0.45 : R;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    else ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = Theme.INK;
  ctx.lineWidth = Theme.LINE.detail * 0.6;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawTargets(targets) {
  for (const body of targets) {
    const key = body.plugin.materialKey;
    const mat = MATERIALS[key];
    const isShield = body.plugin.isShield;
    const { x, y } = body.position;
    const verts = body.plugin.isCircle ? null : body.vertices;
    const r = body.plugin.isCircle
      ? body.plugin.radius
      : Math.max(...verts.map(v => Math.hypot(v.x - x, v.y - y)));
    const trace = g => {
      g.beginPath();
      if (verts) {
        g.moveTo(verts[0].x, verts[0].y);
        for (let i = 1; i < verts.length; i++) g.lineTo(verts[i].x, verts[i].y);
        g.closePath();
      } else {
        g.arc(x, y, r, 0, Math.PI * 2);
      }
    };
    // The material's look (glints, planks, rivets) says what it is - the text
    // label it replaced is gone (item 258). A shield takes its TIER's material,
    // so a light shield reads as glass and a heavy one as steel, drawn
    // see-through so the target it guards stays visible behind it.
    const base = !isShield && body.plugin.cracked ? mat.crackedColor : mat.color;
    Theme.cartoonFill(ctx, trace, base, r, {
      line: isShield ? Theme.LINE.part : Theme.LINE.body,
      alpha: isShield ? 0.7 : 1,
      inside: g => Theme.paintMaterial(g, key, base, { x, y, angle: body.angle, r, verts }),
    });

    if (!isShield && body.plugin.cracked && body.plugin.crackPattern) drawCracks(body, body.plugin.crackPattern);
  }
}

function drawBumpers(bumpers) {
  for (const body of bumpers) {
    const { x, y } = body.position;
    const r = body.plugin.radius;

    // A flat steel disc in the cartoon fill, with an ink bullseye: it bounces
    // the rat, it is not a target, so it carries no material look (item 258).
    Theme.cartoonFill(ctx, g => {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
    }, '#8a96a3', r);
    ctx.beginPath();
    ctx.arc(x, y, r * 0.45, 0, Math.PI * 2);
    ctx.strokeStyle = Theme.INK;
    ctx.lineWidth = Theme.LINE.detail;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, r * 0.15, 0, Math.PI * 2);
    ctx.fillStyle = Theme.INK;
    ctx.fill();
  }
}

function drawCracks(body, pattern) {
  const { x, y } = body.position;
  const maxR = body.plugin.isCircle
    ? body.plugin.radius * 0.85
    : Math.min(body.plugin.width, body.plugin.height) * 0.45;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(body.angle);
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 1.5;
  for (const { angle, len } of pattern) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(angle) * len * maxR * 2, Math.sin(angle) * len * maxR * 2);
    ctx.stroke();
  }
  ctx.restore();
}

// Meat, not paint (item 261): the old pure reds (#ff1111..) read as neon
// against the act backdrops.
const GIBLET_COLORS = ['#b8323c', '#c4414a', '#a82a35', '#cf4f57', '#b13a3f'];

// Trace the smoothed blob outline (quadratic curve toward each edge midpoint)
// and return the projected vertices so callers can decorate the outline.
function traceBlobPath(blobVerts, r) {
  const verts = blobVerts.map(v => ({
    angle: v.angle,
    x: Math.cos(v.angle) * r * v.radiusMul,
    y: Math.sin(v.angle) * r * v.radiusMul,
  }));
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  ctx.beginPath();
  const startMid = mid(verts[verts.length - 1], verts[0]);
  ctx.moveTo(startMid.x, startMid.y);
  for (let i = 0; i < verts.length; i++) {
    const next = verts[(i + 1) % verts.length];
    const m = mid(verts[i], next);
    ctx.quadraticCurveTo(verts[i].x, verts[i].y, m.x, m.y);
  }
  ctx.closePath();
  return verts;
}

// Piece painters draw in local body space (translated + rotated by the
// caller); all jitter comes from the spawn-time piece geometry.
function drawFleshPiece(piece, r, furColor) {
  // Ragged fur edge first, so the meat's outline sits over the tuft roots:
  // each tuft an ink stroke under a fur-coloured one.
  const verts = piece.blobVerts.map(v => ({
    angle: v.angle,
    x: Math.cos(v.angle) * r * v.radiusMul,
    y: Math.sin(v.angle) * r * v.radiusMul,
  }));
  ctx.lineCap = 'round';
  for (const [color, width] of [[Theme.INK, 4], [furColor, 2.5]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    let t = 0;
    for (const v of verts) {
      const rel = (v.angle - piece.furStart + Math.PI * 4) % (Math.PI * 2);
      if (rel > piece.furSpan) continue;
      const len = piece.tufts[t % piece.tufts.length] * r;
      t++;
      ctx.beginPath();
      ctx.moveTo(v.x, v.y);
      ctx.lineTo(v.x + Math.cos(v.angle) * len, v.y + Math.sin(v.angle) * len);
      ctx.stroke();
    }
  }
  ctx.lineCap = 'butt';

  const base = GIBLET_COLORS[Math.floor(piece.colorRoll * GIBLET_COLORS.length)];
  traceBlobPath(piece.blobVerts, r);
  ctx.fillStyle = base;
  ctx.fill();
  // One shade step: a light patch toward the top left, in piece space (a
  // screen-space rim per giblet per frame is more than 8 pieces are worth).
  ctx.beginPath();
  ctx.ellipse(-r * 0.25, -r * 0.25, r * 0.3, r * 0.18, -0.6, 0, Math.PI * 2);
  ctx.fillStyle = Theme.shade(base, 0.3);
  ctx.fill();
  traceBlobPath(piece.blobVerts, r);
  ctx.strokeStyle = Theme.INK;
  ctx.lineWidth = Theme.LINE.detail;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawBonePiece(piece, r) {
  const len = r * piece.lenMul;
  const wid = r * piece.widMul;
  const knob = r * piece.knobMul;
  // The shaft and four lobes as one outline: each shape is first painted ink,
  // grown by the line width, then all of them cream - so the ink shows only
  // round the outside of the union, never across the joins.
  const shapes = () => {
    const out = [g => g.rect(-len + knob * 0.5, -wid, (len - knob * 0.5) * 2, wid * 2)];
    for (const side of [-1, 1]) {
      for (const off of [-0.55, 0.55]) {
        out.push(g => g.arc(side * len, off * knob, knob * 0.75, 0, Math.PI * 2));
      }
    }
    return out;
  };
  ctx.lineJoin = 'round';
  for (const s of shapes()) {
    ctx.beginPath(); s(ctx);
    ctx.strokeStyle = Theme.INK;
    ctx.lineWidth = Theme.LINE.detail * 1.2;
    ctx.stroke();
  }
  ctx.fillStyle = '#efe6cf';
  for (const s of shapes()) {
    ctx.beginPath(); s(ctx);
    ctx.fill();
  }
  // Single shading line sells the cylinder without per-frame gradients
  ctx.strokeStyle = '#c4b68f';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-len * 0.6, wid * 0.35);
  ctx.lineTo(len * 0.6, wid * 0.35);
  ctx.stroke();
}

function drawOrganPiece(piece, r) {
  traceBlobPath(piece.blobVerts, r);
  // Liver-dark, but lighter than the old #5e1220, which vanished on the
  // dark act backdrops once it had an ink edge
  ctx.fillStyle = '#8a2438';
  ctx.fill();
  ctx.strokeStyle = Theme.INK;
  ctx.lineWidth = Theme.LINE.detail;
  ctx.lineJoin = 'round';
  ctx.stroke();
  // Baked gloss highlight — position fixed at spawn, reads as wet sheen
  ctx.beginPath();
  ctx.ellipse(
    Math.cos(piece.hiAngle) * r * piece.hiDist,
    Math.sin(piece.hiAngle) * r * piece.hiDist,
    r * 0.3, r * 0.16, piece.hiAngle, 0, Math.PI * 2
  );
  ctx.fillStyle = 'rgba(255,235,235,0.4)';
  ctx.fill();
}

function drawGutPiece(piece, r) {
  const len = r * piece.lenMul;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Three passes: ink casing, the tube, a lighter core = a tube read in ink
  const tube = Math.max(1.5, r * piece.tubeMul * 2);
  for (const [color, w] of [[Theme.INK, tube + Theme.LINE.detail * 2], ['#c4606c', tube], ['#e8a3ab', tube * 0.45]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    for (let i = 0; i < piece.segs.length; i++) {
      const s = piece.segs[i];
      const x = (s.t - 0.5) * len;
      const y = s.wobble * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
}

function drawFragments(frags) {
  const now = Date.now();
  for (const body of frags) {
    const age = (now - body.plugin.born) / 4000;
    const alpha = Math.max(0, 1 - age);
    const r = (body.circleRadius || 6) * 2.2;
    const piece = body.plugin.piece;
    ctx.globalAlpha = alpha;
    ctx.save();
    ctx.translate(body.position.x, body.position.y);
    ctx.rotate(body.angle);
    drawPiece(piece, r, body.plugin.variantKey);
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}

function drawPiece(piece, r, variantKey) {
  if (piece.type === 'bone') {
    drawBonePiece(piece, r);
  } else if (piece.type === 'organ') {
    drawOrganPiece(piece, r);
  } else if (piece.type === 'gut') {
    drawGutPiece(piece, r);
  } else {
    drawFleshPiece(piece, r, RAT_VARIANTS[variantKey || 'standard'].color);
  }
}

/**
 * Draw rats and giblets at any scale onto `g` with the very painters the game
 * uses, so none of them can drift from play: the dev review sheet (item 261) and
 * the picker's rats (item 260). Each cell
 * is { x, y, scale } plus either
 *   { variantKey, hpFraction, time }  - a rat at rest, angle 0, with a tail stub
 *   { piece, r, variantKey }          - one giblet, `r` its draw radius
 * The painters draw on the module ctx, so it is pointed at `g` for the call
 * and restored however the call ends.
 */
export function paintRatSheet(g, cells) {
  const saved = ctx;
  ctx = g;
  try {
    for (const c of cells) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(c.scale, c.scale);
      if (c.piece) {
        drawPiece(c.piece, c.r, c.variantKey);
      } else {
        const v = RAT_VARIANTS[c.variantKey];
        const r = v.radius;
        // A tail stub drooping from the real tail base, through the stroke the
        // rope uses, so the tail's look is on the sheet too.
        const b = tailBaseLocal(r);
        const stub = [
          { x: b.x - r * 2.2, y: b.y - r * 1.4 },
          { x: b.x - r * 1.5, y: b.y + r * 0.5 },
          { x: b.x - r * 0.7, y: b.y + r * 0.4 },
          b,
        ];
        strokeTaperedTail(smoothPolyline(stub), r, v);
        const body = { position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 }, angle: 0, plugin: { radius: r } };
        drawRat(body, v, c.hpFraction, false, 0, c.time);
      }
      ctx.restore();
    }
  } finally {
    ctx = saved;
  }
}

/**
 * Dev review sheet (item 260): one act's sky and ground with the HUD on it,
 * drawn by the painters the game uses. `rows` are { hp, spin, hits }: the first
 * sits where play puts it, each further one 130 px higher, so one image shows
 * several values and the text over more of the sky. `labels` are hit labels
 * ({ text, x, y, alpha, color }); `tip` and `hands` place the grab hint and the
 * hand marker. Points the module ctx at `g` for the call, as paintRatSheet does.
 */
export function paintHudSheet(g, { act, rows, labels = [], tip = null, hands = [] }) {
  const saved = ctx;
  ctx = g;
  try {
    drawBackground({ act });
    drawGround({ act });
    rows.forEach((row, i) => {
      ctx.save();
      ctx.translate(0, -130 * i);
      drawSpeedMeter(row.spin);
      drawHpBar(row.hp);
      drawHitCounter(row.hits);
      ctx.restore();
    });
    for (const h of hands) drawPivotHand(h, h.state);
    if (tip) drawGrabHint(tip);
    for (const l of labels) drawHitLabel(l);
  } finally {
    ctx = saved;
  }
}

/**
 * Text over play (item 260): light letters with an ink outline, no backing
 * plate, so it reads on the dark acts and on the light Lab sky alike.
 */
function drawHudText(text, x, y, { size = 14, color = Theme.UI.cream, align = 'left' } = {}) {
  ctx.save();
  ctx.font = `900 ${size}px system-ui`;
  ctx.textAlign = align;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = Theme.INK;
  ctx.lineWidth = Math.max(3.5, size * 0.26);
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawSpeedMeter(normalizedSpeed) {
  const cx = 60, cy = canvasH - 55, r = 38, band = 10;
  const start = Math.PI;
  const end = start + normalizedSpeed * Math.PI;
  const arc = (radius, to, color, width) => {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, start, to);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  ctx.save();
  ctx.lineCap = 'round';
  arc(r, Math.PI * 2, Theme.INK, band + Theme.LINE.part * 2);
  arc(r, Math.PI * 2, Theme.UI.track, band);
  if (normalizedSpeed > 0) {
    const hue = 120 - normalizedSpeed * 120; // green→red
    arc(r, end, `hsl(${hue},85%,50%)`, band);
    arc(r + 2.5, end, `hsl(${hue},90%,72%)`, 2);
  }

  // needle
  const tipX = cx + Math.cos(end) * (r - 8), tipY = cy + Math.sin(end) * (r - 8);
  for (const [color, width] of [[Theme.INK, 4 + Theme.LINE.detail * 2], [Theme.UI.cream, 4]]) {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(tipX, tipY);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  ctx.restore();

  drawHudText('SPIN', cx, cy + 14, { size: 12, align: 'center' });
}

/**
 * Marks the tail tip in READY. Not decoration: the grab is mandatory and the
 * game cannot start without it, so an unfound tip is a dead game (L0364). The
 * solid core stays fully opaque through the pulse so the target never fades
 * out, and the ring only breathes around it.
 */
function drawGrabHint(tip) {
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 1000 * 4);
  ctx.save();

  // The ring is inked too: gold alone is lost on the Lab sky.
  ctx.globalAlpha = 1 - pulse * 0.4;
  for (const [color, width] of [[Theme.INK, 3 + Theme.LINE.detail * 2], [Theme.UI.gold, 3]]) {
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 16 + pulse * 11, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  ctx.beginPath();
  ctx.arc(tip.x, tip.y, 7, 0, Math.PI * 2);
  ctx.fillStyle = Theme.UI.gold;
  ctx.fill();
  ctx.strokeStyle = Theme.INK;
  ctx.lineWidth = Theme.LINE.part;
  ctx.stroke();
  ctx.restore();

  drawHudText('Grab the tail!', tip.x, tip.y - 36, { size: 16, align: 'center' });
}

function drawPivotHand(pivot, state) {
  ctx.save();
  ctx.translate(pivot.x, pivot.y);

  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.fillStyle = state === 'SWINGING' ? Theme.UI.gold : Theme.UI.cream;
  ctx.fill();
  ctx.strokeStyle = Theme.INK;
  ctx.lineWidth = Theme.LINE.part;
  ctx.stroke();

  // little grip lines
  ctx.lineCap = 'round';
  ctx.lineWidth = Theme.LINE.detail;
  for (let i = 0; i < 3; i++) {
    const y = -3.5 + i * 3.5;
    ctx.beginPath();
    ctx.moveTo(-4, y);
    ctx.lineTo(4, y);
    ctx.stroke();
  }

  ctx.restore();
}

function drawHpBar(fraction) {
  const barW = 160, barH = 12;
  const x = canvasW - barW - 20;
  const y = canvasH - 68;
  const midY = y + barH / 2;
  // A capsule is one thick round-capped line.
  const capsule = (color, width, yy = midY) => {
    ctx.beginPath();
    ctx.moveTo(x + barH / 2, yy);
    ctx.lineTo(x + barW - barH / 2, yy);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  ctx.save();
  ctx.lineCap = 'round';
  capsule(Theme.INK, barH + Theme.LINE.part * 2);
  capsule(Theme.UI.track, barH);
  if (fraction > 0) {
    const hue = fraction * 120; // green → red as HP drops
    ctx.beginPath();
    ctx.rect(x, y, barW * fraction, barH);
    ctx.clip();
    capsule(`hsl(${hue},75%,45%)`, barH);
    capsule(`hsl(${hue},85%,68%)`, 3, y + 3.5);
  }
  ctx.restore();

  drawHudText('HP', x - 8, y + barH - 1, { align: 'right' });
}

function drawHitCounter(hitCount) {
  drawHudText(`Hits: ${hitCount}`, canvasW - 20, canvasH - 80, { align: 'right' });
}

function drawHitLabel({ text, x, y, alpha, color }) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);
  drawHudText(text, x, y - 30, { size: 20, color, align: 'center' });
  ctx.restore();
}

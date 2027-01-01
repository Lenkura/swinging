// Dev harness - the window.__ratsmash surface the Playwright runners drive.
//
// main.js injects its own internals here rather than this module reaching for
// globals (L0105, L0133): main.js holds gameState and startLevel in module
// scope, and passing them in keeps that boundary explicit.

import * as Physics from '../physics.js';
import * as Telemetry from './telemetry.js';
import { POLICIES, sendPointer, sendYank } from './bot.js';
import { calibrate } from './calibrate.js';
import { paintRatSheet, paintHudSheet } from '../renderer.js';
import { RAT_VARIANTS } from '../rat.js';
import * as Theme from '../theme.js';

let deps = null;

/** Mulberry32 - small, fast, and reproducible from a 32-bit seed. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let seededRandom = null;
const nativeRandom = Math.random;

/**
 * Replace Math.random with a seeded generator so fragment scatter, crack
 * patterns and particles repeat exactly. Global on purpose - physics.js and
 * renderer.js call Math.random directly and are not to be modified for this.
 *
 * Matter.js keeps its OWN generator (Common._seed / Common.random) which this
 * does not touch; it is seeded separately below where the build exposes it.
 */
export function setSeed(seed) {
  if (seed === null || seed === undefined) {
    Math.random = nativeRandom;
    seededRandom = null;
    return { mathRandom: false, matterSeeded: false };
  }
  seededRandom = mulberry32(seed);
  Math.random = () => seededRandom();

  let matterSeeded = false;
  const Common = globalThis.Matter && globalThis.Matter.Common;
  if (Common && typeof Common._seed === 'number') {
    Common._seed = seed % 1000000;
    matterSeeded = true;
  }
  return { mathRandom: true, matterSeeded };
}

function ratState() {
  const b = Physics.getRatBody();
  if (!b) return null;
  return { x: b.position.x, y: b.position.y, vx: b.velocity.x, vy: b.velocity.y, angle: b.angle };
}

/** Nearest surviving target, preferring damageable ones over shields. */
function pickTarget() {
  const bodies = Physics.getTargetBodies();
  if (!bodies || !bodies.length) return null;
  const rat = ratState();
  const damageable = bodies.filter(b => !b.plugin.isShield);
  const pool = damageable.length ? damageable : bodies;
  if (!rat) return { x: pool[0].position.x, y: pool[0].position.y };
  let best = pool[0];
  let bestD = Infinity;
  for (const b of pool) {
    const d = Math.hypot(b.position.x - rat.x, b.position.y - rat.y);
    if (d < bestD) { bestD = d; best = b; }
  }
  return { x: best.position.x, y: best.position.y, isShield: Boolean(best.plugin.isShield) };
}

export function initDev(injected) {
  deps = injected;

  const api = {
    version: 1,
    telemetry: Telemetry,
    physics: Physics,
    setSeed,

    /** Full state snapshot - what the gate asserts against. */
    state() {
      return {
        ...deps.getState(),
        rat: ratState(),
        // The live hand, taken from the constraint anchor. getState()'s `pivot`
        // is main.js's module value, written at spawn and at the grab and never
        // again - keep both, but this is the one that tracks the pointer.
        hand: Physics.getPivot(),
        world: Physics.getWorldBounds(),
        targets: (Physics.getTargetBodies() || []).map(b => ({
          x: b.position.x, y: b.position.y, isShield: Boolean(b.plugin.isShield),
          // Exposed so shield tiers are inspectable: a tier resolves to these two
          // values, and without them a mis-resolved tier is invisible to any rig.
          material: b.plugin.materialKey, breakSpeed: b.plugin.breakSpeed,
        })),
        rope: (Physics.getRopeBodies() || []).map(b => ({
          x: Math.round(b.position.x), y: Math.round(b.position.y),
        })),
        fragments: (Physics.getFragmentBodies() || []).length,
        // Piece types let the gate regression-check the giblet roster
        // (tasks 101-102) rather than only counting bodies.
        fragmentPieces: (Physics.getFragmentBodies() || [])
          .map(b => b.plugin?.piece?.type ?? 'none'),
        fragmentsLanded: (Physics.getFragmentBodies() || [])
          .filter(b => b.plugin?.landed).length,
        recording: Telemetry.isRecording(),
        run: Telemetry.snapshot(),
      };
    },

    /**
     * Fixed timestep in seconds, or null for real frame timing.
     * Reproducibility vs. real-time fidelity - see main.js devFixedDt.
     */
    setFixedDt(seconds) { deps.setFixedDt(seconds); },

    /** 0 = the old single constraint; N > 0 = an N-segment rope (task 117). */
    setRopeSegments(n) { deps.setRopeSegments(n); },
    getRopeSegments() { return deps.getRopeSegments(); },
    /** Rope tunables, so they can be swept and measured rather than guessed. */
    setRopeConfig(cfg) { deps.setRopeConfig(cfg); },
    /** Physics sub-steps per frame - the anti-tunneling knob. */
    setSubSteps(n) { deps.setSubSteps(n); },
    /** Max px per SECOND the hand may travel toward the pointer; 0 = none. */
    setHandCap(n) { deps.setHandCap(n); },
    getHandCap() { return deps.getHandCap(); },

    /** Start a level directly, bypassing the menus. */
    beginRun({ level = 1, variant = 'standard', seed = null, source = 'bot', autoGrab = true } = {}) {
      const seeding = setSeed(seed);
      deps.beginRun({ level, variant, source, seed, autoGrab });
      return { level, variant, seed, source, seeding };
    },

    /**
     * Drive one full run and resolve with its telemetry document.
     * Bounded by wall-clock time, never by iteration count (L0062).
     */
    async runBot({
      level = 1, variant = 'standard', seed = 1, policy = 'pump',
      timeoutMs = 60000, policyOpts = {}, source = 'bot', fixedDt = null,
      yankEvery = 0,   // simulated seconds between yanks; 0 = never. Used by the exploit check.
      // Max hand speed, px per SECOND, until it first reaches its target; 0 = old
      // teleport. 1440 is the old 24 px per frame at 60 Hz, so 60 Hz runs are
      // unchanged. It was per frame until 2026-12-25 (task 239): at 1/165 s that
      // was 3960 px/s, and the faster opening read as a frame-rate-dependent yank.
      openingGlidePerS = 1440,
      // A rect {left, top, right, bottom} in canvas px - the level's movement
      // zone, passed by the caller so this stays level-agnostic. When given, the
      // live hand is checked against it on every swinging frame from the first
      // one where it is inside (the grab can start it outside, and the opening
      // glide brings it in). The result's `zone` says how often it was outside.
      trackZone = null,
    } = {}) {
      deps.setFixedDt(fixedDt);
      // getLastRun() keeps returning the PREVIOUS run's document while a run is
      // still recording, so a timed-out run would otherwise report an earlier
      // run's success as its own. Capture the identity to compare against.
      const priorDoc = Telemetry.getLastRun();
      const started = api.beginRun({ level, variant, seed, source });
      const rng = seededRandom || nativeRandom;
      const step = POLICIES[policy](policyOpts);
      if (!step) throw new Error(`unknown policy: ${policy}`);

      const canvas = deps.canvas;
      const t0 = performance.now();
      let lastYankAt = -Infinity;
      // Opening glide (2026-09-27). beginRun auto-grabs at the tail tip, and the
      // policy's first target is usually far from it, so the bot's first pointer
      // move used to TELEPORT the hand hundreds of px - something no player does,
      // since a player picks the tail up where the pointer already is. With the
      // tail held taut (taut 1.25, shipped) that jump drags the tail through
      // whatever is in the way at hand speed: the gate's L12 case was cut on its
      // first frame at 413 px/step against a 280 blade. Until the hand first
      // reaches the policy's target it travels at most openingGlidePerS px per
      // second; after that the policy drives it exactly as before. 0 = off.
      let glide = openingGlidePerS > 0 ? Physics.getPivot() : null;
      // The step this frame's physics will take: the fixed dt, or - like
      // main.js's game loop - the frame's own elapsed time, capped at 0.05 s.
      let lastFrameAt = null;
      // The bot's clock: the sum of those steps, so the yank schedule and the
      // policy's `t` advance with the simulation, not the wall. Until 2026-12-26
      // (task 176) both read performance.now(), so at a fixed dt the frame a yank
      // landed on depended on how fast the page ran: the gate's L12 seed 7 case
      // yanked on frame 92 on a fresh page and 91 on one that had run the earlier
      // cases, and flipped FAILED -> SHATTER (CPU throttling alone reproduces it).
      // It counts hit-stop frames too, as the old clock did; only the deadline
      // below stays on the wall, because it bounds a run rather than steering it.
      let botClock = 0;
      // 1px of slack: the clamp puts the hand exactly ON the edge, and float
      // round-off must not count as leaving.
      const ZONE_SLACK = 1;
      const zone = trackZone ? { entered: false, frames: 0, outside: 0, worstPx: 0 } : null;
      const trackHand = () => {
        const h = Physics.getPivot();
        const r = trackZone;
        const out = Math.max(r.left - h.x, h.x - r.right, r.top - h.y, h.y - r.bottom, 0);
        if (!zone.entered) { if (out === 0) zone.entered = true; else return; }
        zone.frames++;
        if (out > ZONE_SLACK) { zone.outside++; zone.worstPx = Math.max(zone.worstPx, Math.round(out)); }
      };

      await new Promise(resolve => {
        function frame() {
          const now = performance.now();
          const frameDt = fixedDt !== null ? fixedDt
            : lastFrameAt === null ? 1 / 60 : Math.min((now - lastFrameAt) / 1000, 0.05);
          lastFrameAt = now;
          botClock += frameDt;
          const elapsedS = botClock;
          const st = deps.getState();

          // The run is over when telemetry stops recording (showResult fired)
          // or we blow the deadline.
          if (!Telemetry.isRecording() || performance.now() - t0 > timeoutMs) {
            resolve();
            return;
          }
          if (st.gameState === 'SWINGING') {
            if (zone) trackHand();
            const target = pickTarget();
            const move = step({
              rat: ratState(), target, t: elapsedS,
              stringLength: st.stringLength, rng, state: st,
            });
            if (move) {
              let to = move;
              if (glide) {
                const maxStep = openingGlidePerS * frameDt;
                const dx = move.x - glide.x, dy = move.y - glide.y;
                const d = Math.hypot(dx, dy);
                if (d <= maxStep) {
                  glide = null;   // arrived: the policy has the hand from here
                } else {
                  glide = { x: glide.x + (dx / d) * maxStep, y: glide.y + (dy / d) * maxStep };
                  to = glide;
                }
              }
              sendPointer(canvas, to.x, to.y);
              if (yankEvery > 0 && elapsedS - lastYankAt >= yankEvery) {
                lastYankAt = elapsedS;
                sendYank(canvas, to.x, to.y);
              }
            }
          }
          requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      });

      const timedOut = performance.now() - t0 > timeoutMs;
      const latest = Telemetry.getLastRun();
      // Only a document that did not exist before this run belongs to it.
      const doc = latest && latest !== priorDoc ? latest : null;
      return {
        ...started,
        policy,
        fixedDt,
        timedOut,
        // A timeout leaves the run un-ended and produces no document; report
        // the live snapshot rather than a stale one from an earlier run.
        document: doc,
        liveSnapshot: doc ? null : Telemetry.snapshot(),
        zone,
      };
    },
  };

  /**
   * Close-up review sheet (item 261), drawn by the game's own painters onto an
   * offscreen canvas; resolves to a PNG data URL. `sheet` is a variant key
   * (that rat at each damage state, tail stub included) or 'giblets' (three of
   * each piece type, from the real generator under a fixed seed). The ground
   * is the Act 1 sky, where the rat is first seen.
   */
  api.ratSheet = ({ sheet = 'standard', scale = 4 } = {}) => {
    const STATES = [['healthy', 1], ['dazed', 0.62], ['injured', 0.38], ['critical', 0.12]];
    const cells = [];
    const labels = [];
    let w, h;
    if (sheet === 'giblets') {
      // Typical draw radii: spawn radius 18 * 0.32 * SIZE_MULS, times the 2.2
      // that drawFragments applies.
      const rows = [
        ['flesh', 16.5, 'standard'], ['flesh', 16.5, 'heavy'], ['gut', 12.7, 'standard'],
        ['bone', 8.2, 'standard'], ['organ', 8.2, 'standard'],
      ];
      const colW = 70 * scale, rowH = 52 * scale;
      w = colW * 3 + 160; h = rowH * rows.length;
      setSeed(2026);
      try {
        rows.forEach(([type, r, variantKey], i) => {
          labels.push({ text: `${type}${type === 'flesh' ? ' / ' + variantKey : ''}`, x: 12, y: rowH * i + rowH / 2 });
          for (let k = 0; k < 3; k++) {
            cells.push({ x: 160 + colW * k + colW / 2, y: rowH * i + rowH / 2, scale, piece: Physics.generatePiece(type), r, variantKey });
          }
        });
      } finally {
        setSeed(null);
      }
    } else {
      const v = RAT_VARIANTS[sheet];
      if (!v) throw new Error(`ratSheet: no variant ${sheet}`);
      const cellW = v.radius * 5.2 * scale, cellH = v.radius * 4.2 * scale;
      w = cellW * STATES.length; h = cellH + 40;
      STATES.forEach(([name, hp], i) => {
        // Rat centred a little right of the cell centre: the tail stub hangs left.
        cells.push({ x: cellW * i + cellW * 0.6, y: 40 + cellH * 0.55, scale, variantKey: sheet, hpFraction: hp, time: 1000 });
        labels.push({ text: `${v.label} - ${name} (${Math.round(hp * 100)}%)`, x: cellW * i + 12, y: 24 });
      });
    }
    const c = document.createElement('canvas');
    c.width = Math.ceil(w); c.height = Math.ceil(h);
    const g = c.getContext('2d');
    const sky = Theme.forAct(1).sky;
    const grad = g.createLinearGradient(0, 0, 0, c.height);
    grad.addColorStop(0, sky[0]); grad.addColorStop(1, sky[1]);
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
    paintRatSheet(g, cells);
    g.fillStyle = '#e8dcc8';
    g.font = '16px system-ui';
    g.textBaseline = 'middle';
    for (const l of labels) g.fillText(l.text, l.x, l.y);
    return c.toDataURL('image/png');
  };

  /**
   * HUD review sheet for one act (item 260), drawn by the game's own painters at
   * the game's canvas size; returns a PNG data URL. Label texts and colours are
   * copies of main.js's hitLabel values.
   */
  api.hudSheet = ({ act = 1 } = {}) => {
    const c = document.createElement('canvas');
    c.width = deps.canvas.width; c.height = deps.canvas.height;
    const at = (text, color, i, alpha = 1) =>
      ({ text, color, alpha, x: 330 + (i % 3) * 200, y: 110 + Math.floor(i / 3) * 70 });
    paintHudSheet(c.getContext('2d'), {
      act,
      rows: [
        { hp: 1, spin: 0, hits: 0 },
        { hp: 0.55, spin: 0.5, hits: 4 },
        { hp: 0.15, spin: 1, hits: 12 },
        { hp: 0, spin: 0.25, hits: 128 },
      ],
      labels: [
        at('CLEAN HIT!', '#80ffdb', 0), at('GLANCING!', '#f4a261', 1), at('SPIKED!', '#ffd166', 2),
        at('SHIELD BREAK!', '#ffd166', 3), at('TOO SLOW!', '#e07070', 4), at('TAIL CUT!', '#ff5d5d', 5),
        at('CLEAN HIT!', '#80ffdb', 6, 0.5),
      ],
      tip: { x: 335, y: 480 },
      hands: [{ x: 550, y: 480, state: 'READY' }, { x: 650, y: 480, state: 'SWINGING' }],
    });
    return c.toDataURL('image/png');
  };

  /** Timed free-swing measurement in an empty arena. */
  api.calibrate = opts => calibrate({ ...opts, api });

  window.__ratsmash = api;

  // ?dev=1&calibrate auto-starts, so a calibration session needs no console.
  // Deferred a beat so the level-select DOM is settled first.
  if (new URLSearchParams(location.search).has('calibrate')) {
    const params = new URLSearchParams(location.search);
    setTimeout(() => api.calibrate({
      seconds: Number(params.get('seconds')) || 30,
      variant: params.get('variant') || 'standard',
    }), 250);
  }

  return api;
}

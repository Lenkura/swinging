// Calibration mode - measure the human swing ceiling.
//
//   /?dev=1&calibrate      auto-starts a 30s run
//   __ratsmash.calibrate({ seconds: 45, variant: 'heavy' })
//
// An empty arena (no targets, no bumpers) so nothing interrupts the swing and
// the rat cannot die mid-measurement. A live readout is deliberate here: this
// is a measurement, not a feel test, and seeing the number helps you push
// against it. Never enable this during perceptual review.
//
// Why this exists: pushMaxSpeed (140 standard / 165 heavy, js/rat.js) and the speed
// meter have never been validated against a real swing, and DAMAGE_SCALE was
// once "recalibrated" from a guessed operating range and had to be reverted.
// This produces the measured range that work should have started from.

import * as Physics from '../physics.js';
import * as Telemetry from './telemetry.js';
import { RAT_VARIANTS } from '../rat.js';
import { measureSpinUp } from './spinup.js';
import * as UI from '../ui.js';

// The arena is emptied on purpose, but calibration borrows Level 1 to set up,
// so the hint bar used to show Level 1's "swing the rat into the glass" over a
// stage with no glass (player report, 2026-09-28). Set every frame while
// running, because main.js re-writes the level hint on the grab.
const CALIBRATION_HINT = 'Calibration: nothing to hit - swing freely, as hard as you can.';

// Spin-up (task 191): swings and seconds from the start of the run to each of
// these speeds. ABSOLUTE speeds, so runs at different heft/drag settings are
// compared on the same bar - see spinup.js for why never a fraction of peak.
const SPINUP_SPEEDS = [50, 100, 200, 400];

const spinLine = r => `to ${String(r.speed).padStart(3)}    `
  + (r.reached ? `${r.swings.toFixed(1).padStart(4)} swings  ${r.t.toFixed(1).padStart(5)}s` : '   -');

let overlay = null;
let running = false;

function buildOverlay() {
  const el = document.createElement('div');
  el.id = 'calibration-overlay';
  el.style.cssText = [
    'position:fixed', 'top:12px', 'left:12px', 'z-index:9999',
    'font:12px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace',
    'background:rgba(8,10,16,0.86)', 'color:#e8eef8',
    'border:1px solid rgba(255,255,255,0.18)', 'border-radius:8px',
    'padding:10px 14px', 'min-width:240px', 'pointer-events:none',
    'white-space:pre',
  ].join(';');
  document.body.appendChild(el);
  return el;
}

const bar = (frac, width = 22) => {
  const n = Math.max(0, Math.min(width, Math.round(frac * width)));
  return '#'.repeat(n) + '.'.repeat(width - n);
};

/**
 * Run a timed free-swing measurement.
 * @returns {Promise<object>} the telemetry document, with a calibration block.
 */
export async function calibrate({ seconds = 30, variant = 'standard', level = 1, api } = {}) {
  if (running) { console.warn('[calibrate] already running'); return null; }
  running = true;

  const maxSpeed = RAT_VARIANTS[variant].pushMaxSpeed;
  overlay = overlay || buildOverlay();

  // No auto-grab: you pick the tail up yourself, so the pointer is already the
  // hand when the swing starts. An auto-grab left the hand at the tail tip and
  // the first mouse move teleported it to the cursor - measured 95-129 px/step
  // in the first 0.3s, swamping the slow build the spin-up readout exists for.
  api.beginRun({ level, variant, source: 'calibration', seed: null, autoGrab: false });

  // Empty the arena. spawnTargets/spawnBumpers clear existing bodies before
  // spawning, so passing [] leaves a bare stage - no change to main.js.
  Physics.spawnTargets([]);
  Physics.spawnBumpers([]);

  const heft = Physics.getHeft();
  const drag = Physics.getDrag();
  const taut = Physics.getTaut();
  const samples = [];
  let spin = measureSpinUp([], SPINUP_SPEEDS);

  let t0 = null;   // both clocks start at the grab, not at page load
  const doc = await new Promise(resolve => {
    function tick() {
      // Telemetry starts recording at the grab, so no snapshot is normal until
      // then; only after it does a missing one mean the run ended.
      if (t0 === null) {
        if (api.state().gameState !== 'SWINGING') {
          overlay.textContent =
            `CALIBRATION  ${variant}   heft ${heft}  drag ${drag}\n`
            + `\n`
            + `click the glowing tail tip to pick the rat up.\n`
            + `the ${seconds}s clock starts when you grab it.\n`
            + `nothing to hit here - air swings are the point.`;
          requestAnimationFrame(tick);
          return;
        }
        t0 = performance.now();
      }
      const snap = Telemetry.snapshot();
      if (!snap) { resolve(null); return; }   // run ended unexpectedly
      const elapsed = (performance.now() - t0) / 1000;
      UI.setHint(CALIBRATION_HINT);

      const rat = Physics.getRatBody();
      if (rat) {
        samples.push({ t: snap.t, vx: rat.velocity.x, speed: Math.hypot(rat.velocity.x, rat.velocity.y) });
        spin = measureSpinUp(samples, SPINUP_SPEEDS);
      }

      const remaining = Math.max(0, seconds - elapsed);
      overlay.textContent =
        `CALIBRATION  ${variant}   heft ${heft}  drag ${drag}\n`
        + `\n`
        + `time      ${elapsed.toFixed(1)}s / ${seconds}s\n`
        + `now       ${String(Math.round(snap.lastSpeed)).padStart(4)}  ${bar(snap.lastSpeed / maxSpeed)}\n`
        + `peak      ${String(Math.round(snap.peakSpeed)).padStart(4)}  ${bar(snap.peakSpeed / maxSpeed)}\n`
        + `\n`
        + `spin-up (from the grab)\n`
        + spin.reached.map(spinLine).join('\n') + `\n`
        + `\n`
        + `meter     ${(snap.peakSpeed / maxSpeed * 100).toFixed(1)}% of pushMaxSpeed ${maxSpeed}\n`
        + `frames    ${snap.frames}\n`
        + (remaining > 0 ? `\nswing as hard as you can` : `\nfinishing...`);

      if (elapsed >= seconds) {
        // send:false - the calibration block is added below, and the capture
        // server must receive the run WITH it (see endRun). Sent after amending.
        const finished = Telemetry.endRun({ outcome: 'CALIBRATION', score: 0, hitCount: 0, send: false });
        resolve(finished);
        return;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });

  running = false;
  if (!doc) { overlay.textContent = 'CALIBRATION aborted'; return null; }

  const s = doc.summary;
  // amendLastRun, not a plain assignment: endRun has already serialised the
  // document to localStorage, so a direct mutation would never persist.
  Telemetry.amendLastRun({
    calibration: {
      variant,
      pushMaxSpeed: maxSpeed,
      peakSpeed: s.speed.max,
      peakAsFractionOfMax: Math.round((s.speed.max / maxSpeed) * 1000) / 1000,
      p50AsFractionOfMax: Math.round((s.speed.p50 / maxSpeed) * 1000) / 1000,
      windowSeconds: seconds,
      // Task 189/191: which weight this run measured, and how fast it wound up.
      heft,
      drag,
      taut,
      spinUp: spin.reached,
      swings: spin.swings,
    },
  });
  // Now final - hand it to the capture route (held back by send:false above).
  Telemetry.sendRun(Telemetry.getLastRun());
  UI.setHint('Calibration complete - reload the page for another run.');

  overlay.textContent =
    `CALIBRATION COMPLETE  ${variant}   heft ${heft}  drag ${drag}\n`
    + `\n`
    + `peak      ${Math.round(s.speed.max)}\n`
    + `p90       ${Math.round(s.speed.p90)}\n`
    + `p50       ${Math.round(s.speed.p50)}\n`
    + `\n`
    + spin.reached.map(spinLine).join('\n') + `\n`
    + `\n`
    + `pushMaxSpeed is ${maxSpeed}\n`
    + `your peak reached ${(doc.calibration.peakAsFractionOfMax * 100).toFixed(1)}% of it\n`
    + `\n`
    + `saved to dev/runs/playtests (under npm run serve)\n`
    + `reload the page for another run`;

  console.log(
    `%c[calibration] ${variant}  heft ${heft}  drag ${drag}`, 'font-weight:bold',
    `\n  peak            ${s.speed.max}`,
    ...spin.reached.map(r => `\n  spin-up ${spinLine(r)}`),
    `\n  p90 / p50       ${s.speed.p90} / ${s.speed.p50}`,
    `\n  pushMaxSpeed    ${maxSpeed}`,
    `\n  peak reached    ${(doc.calibration.peakAsFractionOfMax * 100).toFixed(1)}% of pushMaxSpeed`,
    `\n  p50 sat at      ${(doc.calibration.p50AsFractionOfMax * 100).toFixed(1)}% of pushMaxSpeed`,
    `\n  samples         ${s.speed.n} frames`,
    `\n\n  This is the measured operating range. Tune against it, not against`,
    `\n  an assumed fraction of the theoretical maximum.`
  );

  return doc;
}

export function isRunning() { return running; }

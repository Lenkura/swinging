// Spin-up measurement - how much swinging it takes to bring the rat up to speed.
//
// Task 191. The heavier-rat experiment (task 189) is about ACCELERATION, not
// peak: the player wants ~4-5 full swings from standstill to top speed. Peak
// speed, the only number the heft table recorded, cannot see that.
//
// Pure: takes samples, returns numbers. Calibration mode feeds it from a
// person's swing. Not from a bot: a free-swing bot rig was built and dropped
// (2026-09-25) because top speed here is mostly HAND speed - at heft 1 the rat
// locks onto a circling hand within ~1s - so spin-up is how long the rat lags
// the hand, and a fixed-rhythm bot that cannot adapt to a heavy rat measures
// its own rigidity instead. See the decision log.
//
// Two rules that are easy to get wrong:
//  - Thresholds are ABSOLUTE speeds, never a fraction of the run's own peak.
//    A heavy rat with a low ceiling reaches 80% of that ceiling quickly, which
//    would score the slowest setting as the fastest.
//  - A swing is one full pendulum cycle, counted as TWO reversals of the rat's
//    horizontal direction. Not as passes under the hand: a pumping hand moves
//    in phase with the rat, so side-of-hand flips with the hand's own motion
//    (a first version counted 43 "swings" in 12s on a ~2.3s pendulum). A
//    reversal is the rat's own motion, whoever moves the hand, and a loop over
//    the top still reverses twice per revolution. The deadband keeps a hanging
//    rat - which reads ~1 px/step in Matter even at rest - from counting.

export const VX_DEADBAND = 0.5;   // px/step

/**
 * @param {Array<{t:number, vx:number, speed:number}>} samples
 *   in time order: sim time (s), rat horizontal velocity and speed (px/step)
 * @param {number[]} thresholds  absolute speeds (px/step)
 * @returns {{ peak:number, durationS:number, swings:number,
 *             reached: Array<{speed:number, reached:boolean, t:number|null, swings:number|null}> }}
 *   `t` is seconds from the first sample; `swings` may be a half (3.5 = seven
 *   reversals). A threshold never reached reports reached:false and nulls -
 *   never a number that could be mistaken for a measurement.
 */
export function measureSpinUp(samples, thresholds = []) {
  const out = thresholds.map(speed => ({ speed, reached: false, t: null, swings: null }));
  if (!samples || !samples.length) return { peak: 0, durationS: 0, swings: 0, reached: out };

  const t0 = samples[0].t;
  let dir = 0;
  let reversals = 0;
  let peak = 0;

  for (const s of samples) {
    const now = s.vx > VX_DEADBAND ? 1 : s.vx < -VX_DEADBAND ? -1 : 0;
    if (now !== 0) {
      if (dir !== 0 && now !== dir) reversals++;
      dir = now;
    }
    if (s.speed > peak) peak = s.speed;
    for (const r of out) {
      if (!r.reached && s.speed >= r.speed) {
        r.reached = true;
        r.t = round(s.t - t0);
        r.swings = reversals / 2;
      }
    }
  }

  return {
    peak: round(peak),
    durationS: round(samples[samples.length - 1].t - t0),
    swings: reversals / 2,
    reached: out,
  };
}

/** How long after a hit its speed loss can still be arriving (s). */
export const RECOVERY_DIP_WINDOW_S = 0.5;

/**
 * Speed recovery after each hit (task 198) - the "speed is something you
 * spend" measure: how long until the swing is back up to `speed` again.
 *
 * The loss is not instant. On the frame of contact the rat still carries its
 * approach speed; the bounce takes it away over the next few frames. So the
 * low point is looked for across RECOVERY_DIP_WINDOW_S, and recovery is timed
 * from the hit to the first sample back at `speed` AFTER that low. The first
 * version read "first sample after the hit is still fast" as "no cost", and
 * scored all 60 hits of the first human playtest 0 when 52 of them had dropped
 * below 50 (median low 17, from a median 160 before the hit).
 *
 * @param {Array<{t:number, speed:number}>} samples  in time order
 * @param {number[]} hitTimes  sim times of the hits, same clock as samples
 * @param {number} speed  ABSOLUTE threshold (px/step), for the same reason as
 *   measureSpinUp's thresholds
 * @returns {Array<number|null>}  one per hit: seconds from the hit back to
 *   `speed`; 0 when speed never fell below it inside the window (the hit cost
 *   the swing nothing); null when there is no sample after the hit, or the run
 *   ends before it recovers - reported, never dropped, because a hit that
 *   killed the swing for good is the most expensive kind.
 */
export function measureRecovery(samples, hitTimes, speed = 50, dipWindowS = RECOVERY_DIP_WINDOW_S) {
  return hitTimes.map(h => {
    const after = samples.filter(s => s.t > h);
    if (!after.length) return null;
    const inWindow = after.filter(s => s.t <= h + dipWindowS);
    let low = inWindow.length ? inWindow[0] : after[0];
    for (const s of inWindow) if (s.speed < low.speed) low = s;
    if (low.speed >= speed) return 0;
    const back = after.find(s => s.t > low.t && s.speed >= speed);
    return back ? round(back.t - h) : null;
  });
}

const round = n => Math.round(n * 100) / 100;

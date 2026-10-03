// The partial tug (task 217) - pure, so it can be tested without Matter.
//
// When the taut tail pulls the rat in, enforceTautRope used to replace the
// rat's away-from-tail velocity with the tail's own in a single step: a hand
// flick handed its full speed to the rat at once, so 50 and 100 px/step took
// no effort (playtest 2026-10-03). With a time constant tau, the PULL is handed
// over gradually instead - a jerk shorter than tau transfers only part of its
// speed, sustained circling transfers all of it. tau is in ms and the share is
// derived from the step's dt, so a value means the same at 60 Hz and 165 Hz
// (the lesson of the per-frame hand limit).
//
// Motion carrying the rat AWAY from the hand is still removed in full: that
// keeps the tail at length and the reported speed honest. Only the pull toward
// the hand is softened. Accepted consequence (player, 2026-10-03): a yank-drag
// moves the rat visibly fast but hits softly - damage reads momentum.

/** Share of the pull handed over in one step of dtMs; 1 when tauMs is 0 (off). */
export function tugShare(dtMs, tauMs) {
  if (!(tauMs > 0)) return 1;
  return 1 - Math.exp(-dtMs / tauMs);
}

/**
 * The rat's new radial velocity along the tail (positive = away from the hand)
 * after a tug. `away` is the rat's, `tailAway` the last segment's.
 * With share 1 this returns exactly `tailAway`, which is the original tug.
 */
export function tuggedRadial(away, tailAway, share) {
  if (away <= tailAway) return away;              // already moving in with the tail
  if (share >= 1 || tailAway >= 0) return tailAway;  // no pull to soften
  const base = Math.min(away, 0);                  // outward motion removed in full
  return base + share * (tailAway - base);
}

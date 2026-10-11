// parHits is the variant's expected hit count (RAT_VARIANTS[...].parHits): meeting par
// scores 3000, beating it scores above. Defaults to 1 so the unparameterised call is
// identical to the original curve.
export function calcPushScore(hits, parHits = 1) {
  return Math.max(200, 3000 - (hits - parHits) * 500);
}

// comboMultiplier was removed on 2026-10-11: it paid ~3x for rapid taps, and
// the game now rewards fewer, bigger hits (hitDamage in target.js).

/**
 * No single hit may remove more than this fraction of the rat's HP.
 *
 * Damage goes as speed squared and swing speed varies about 4x within a run, so
 * the damage distribution has a very long tail: measured 2026-09-13 over 61
 * human hits, p50 was 41 but p75 was 113 and the max 426 against a 100 HP rat -
 * 34% of all hits ended the level outright, including 60% of steel hits. The
 * medians were already right; only the tail was broken, so the fix is a bound
 * rather than a rescale. This is the explicit bound a one-sided knob needs
 * (L0250): more damage per hit is purely good in this game, so nothing else
 * stops it climbing.
 *
 * The clamp applies to the HP subtraction ONLY. Screen shake, hit-stop and the
 * particle burst all read the raw uncapped value, so a monster hit still feels
 * enormous while removing 40 HP - and the feedback constants in main.js stay
 * tuned against raw damage, exactly as they were.
 *
 * 0.40 -> 0.50 on 2026-10-11 with the speed-cubed curve (hitDamage): the game
 * now asks for fewer, bigger hits, so a big hit is worth half the rat and two
 * clear a level. The bound is still needed - cubing lengthens the tail.
 */
export const MAX_HIT_DAMAGE_FRACTION = 0.50;

/**
 * The per-hit ceiling for a hit that lands on a wedge's SPIKE.
 *
 * A weak point had to reward the player with something the cap does not
 * swallow. 54.5% of measured hits already clamp at MAX_HIT_DAMAGE_FRACTION, so
 * a damage MULTIPLIER would have been invisible on more than half of all hits -
 * and invisible precisely on the hardest ones, which is backwards. Raising the
 * ceiling for an earned hit is visible every time, and leaves the cap as the
 * safety rail it was added to be for every other hit (2026-09-20 design).
 */
export const SPIKE_CAP_FRACTION = 0.65;

/** How far off the spike direction a hit may land and still count, in radians.
 *  Deliberately generous to start (a quarter turn either side); it is a tuning
 *  number to settle on human play, like every threshold here. */
export const SPIKE_WINDOW = Math.PI / 4;

/** The eight directions a wedge's SPIKE can face, as compass points -> radians,
 *  in canvas space where +y is DOWN: 'n' therefore points to -y. A level writes
 *  the compass point; nothing outside this file deals in angles. */
export const SPIKE_DIRECTIONS = {
  n:  -Math.PI / 2,
  ne: -Math.PI / 4,
  e:   0,
  se:  Math.PI / 4,
  s:   Math.PI / 2,
  sw:  3 * Math.PI / 4,
  w:   Math.PI,
  nw: -3 * Math.PI / 4,
};

/**
 * Vertices for a wedge whose SPIKE points in `spikeDir` - a point on the
 * rewarding side and a blunt back face opposite, so the silhouette alone says
 * where to hit from (rule 9: legible before it is encountered).
 *
 * The reward sat on the FLAT face first, and a player called that out at once
 * (2026-09-20): a spike should hurt more than a slab, especially in a game
 * where the damage lands on your own rat. It measured fine either way - 38% of
 * human hits found the flat face - but an affordance the shape argues against
 * is one the player has to memorise instead of read.
 *
 * Returned in canvas orientation, centred on (0,0), for `Bodies.fromVertices`.
 * Convex on purpose: Matter decomposes concave vertex sets with poly-decomp,
 * which this project deleted in task 100 (2026-09-19) as a dead CDN tag.
 */
export function wedgeVerts(size, spikeDir) {
  const a = SPIKE_DIRECTIONS[spikeDir];
  if (a === undefined) {
    throw new Error(`Unknown spikeDir "${spikeDir}" - expected one of ${Object.keys(SPIKE_DIRECTIONS).join(', ')}`);
  }
  const h = size / 2;
  // Local space: the SPIKE is at +x, the blunt back face at -x.
  const local = [
    { x: -h, y: -h },
    { x: -h, y: h },
    { x: h, y: h * 0.45 },
    { x: h * 1.25, y: 0 },
    { x: h, y: -h * 0.45 },
  ];
  const ca = Math.cos(a), sa = Math.sin(a);
  return local.map(v => ({ x: v.x * ca - v.y * sa, y: v.x * sa + v.y * ca }));
}

/**
 * Did a hit land on the spike? `approach` is the direction the rat was
 * TRAVELLING in (radians). A rat moving east runs onto a west-facing spike, so
 * the two are compared after flipping one of them.
 */
export function isSpikeHit(approach, spikeDir, window = SPIKE_WINDOW) {
  const a = SPIKE_DIRECTIONS[spikeDir];
  if (a === undefined) return false;
  // Angle between the incoming direction reversed (i.e. where the rat came
  // FROM) and the spike's direction, wrapped to [-PI, PI].
  let diff = (approach + Math.PI) - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff) <= window;
}

/**
 * Shield strength tiers. A level names a tier; the tier supplies both the speed
 * needed to break it AND the material it is drawn in, so a player can read the
 * cost before swinging. That coupling is free: main.js returns from the shield
 * branch before the damage path, so a shield's material is purely visual.
 *
 * Speeds are derived from measured contact speed, not chosen by feel. Over 106
 * human shield contacts (2026-09-13) the speed a player actually ARRIVES with
 * was p25 38, p50 50, p75 61, max 151 - far below free-swing speed, because
 * shield placement constrains the approach. The old thresholds of 100 and 180
 * sat at 2x and 3.6x the median arrival: 100 was broken in 33% of runs and 180
 * in 0 of 13, so an entire tier promised "TOO SLOW!" and never delivered.
 *
 * Projected per-run success at ~5 attempts per encounter, which is what fits
 * the observed 8% per-contact against 33% per-run: light ~99%, medium ~74%,
 * heavy ~44%. Every tier stays reachable on purpose - see the suite, which
 * asserts it rather than trusting it.
 *
 * RE-MEASURED 2026-09-17 on the re-laid levels, 132 contacts across 32 runs.
 * Light and medium had already landed on their intent once the zones and
 * shieldSpeedScale were in - light 94% of runs against 99% intended, medium 77%
 * against 74%. Only heavy was adrift: 75% against 44%, i.e. barely separated
 * from medium, which is what task 150 had been seeing from the other end.
 * Heavy's arrival distribution over 45 contacts was p50 54.9, p90 78.6, max
 * 98.5, so 71.25 (95 x the 0.75 zone scale) sat at the median and broke in one
 * contact in five. Raised to 105, putting the scaled threshold at 78.75 - on
 * heavy's own p90, with 19.8 px/step of headroom under the fastest heavy
 * contact ever seen.
 *
 * That is a DELIBERATE UNDERSHOOT, ~55% per run against the 44% intent. The
 * per-contact-to-per-run model is only good to a factor here (it predicts
 * 99.8% for light where 94% was observed), and the two failure directions are
 * not symmetric: too easy is a tier that reads soft, too hard is the
 * unreachable-180 bug that cost two tuning passes. Re-measure on human runs
 * before pushing it further.
 *
 * Only Long Reach (L6) uses heavy, and no unzoned level does, so this moves one
 * level. Light and medium are left alone on purpose - they are on target, and
 * medium's 20% per-run on unzoned L9 rests on 5 runs, too thin to tune against.
 *
 * PROVISIONAL x0.70 on 2026-09-27 (45/70/105 -> 32/49/74), for the heavy feel
 * (heft 25). A heavier rat arrives at shields ~0.72x as fast - 86 contacts at
 * the new physics, arrival median 35-37 against the 50 above - and at the old
 * thresholds light broke on 17% of contacts and medium on 9%. The physics
 * slowed every approach alike, so the table is scaled as a whole: the scale
 * moved, not the shape (L0542), and each level's shieldSpeedScale keeps meaning
 * what its layout allows. Scaled a little past 0.72 so it errs easy (rule 8).
 *
 * CONFIRMED on the task-205 playtest (2026-09-27, 137 human contacts, 157 runs
 * at the heavy feel): every light shield broke in 100% of runs (L8 10/10, L10
 * 9/9, L13 10/10), L9's medium in 9/9 - at or a little easier than the
 * pre-change aims (light ~94%, medium ~77%), which rule 8 prefers. Light and
 * medium are kept. One flag, not acted on: L10's medium broke in only 3 of 5
 * runs (36.75 scaled, arrival p50 36) - below rule 6's 80% if it gates the
 * level, but 5 runs is too thin to tune; re-check it first next playtest.
 *
 * HEAVY 74 -> 56, because no heavy contact exists at the new physics and the
 * fastest contact of ANY tier is now 62.94 - so 74 would be the unreachable
 * tier this comment opens with, waiting for the first level to place one. No
 * level uses heavy today; 56 keeps the ordering and stays reachable. Measure
 * it on human play before any level places a heavy shield.
 *
 * ALL x1.25 (32/49/56 -> 40/61/70, layout 13, 2026-12-26, task 244). After
 * tautvel 'physical' the player's 54 layout-12 runs (heavy rat, 165 Hz) broke
 * 28 of 30 shield contacts, mostly at 1.5-2x breakSpeed: light p25/p50 46/57
 * against 32, medium p25/p50 39/50 against 49 (36.75 scaled). Replaying those
 * contacts at x1.25 breaks 25/30 (83%) and 13 of 14 runs - above rule 6's 80%;
 * x1.4 dropped to 70%. One factor for all three because the arrival scale
 * moved; 11-12 contacts a tier is too thin to re-fit the shape. Heavy moves
 * with them to keep the ordering; it is still unused and unmeasured.
 * Provisional until task 253 plays the shield levels at these values.
 */
export const SHIELD_TIERS = {
  light:  { breakSpeed: 40, material: 'glass' },
  medium: { breakSpeed: 61, material: 'wood'  },
  heavy:  { breakSpeed: 70, material: 'steel' },
};

/** The fastest shield contact recorded at the current physics. A tier above
 *  this is unreachable rather than hard, which is the bug that produced the
 *  180 tier; the suite guards every tier against it. 62.94 on 2026-09-27 (120
 *  unzoned contacts at the heavy feel, L13). Was 150.8 at the old physics
 *  (2026-09-13, 106 contacts) - a ceiling from other physics guards nothing.
 *  197.82 on 2026-12-26 (layout 12, tautvel 'physical': 24 unzoned contacts,
 *  L9's medium; L8's light reached 168) - 62.94 was two physics changes old. */
export const MAX_OBSERVED_CONTACT_SPEED = 197.82;

/** The same figure for contacts inside a movement zone: 65.94 on 2026-09-27
 *  (L10, only 17 contacts - thin, and higher than the unzoned figure only
 *  because of that). Was 104.6 at the old physics (2026-09-17, 132 contacts).
 *  Zoned levels are guarded against this number, with the hardest tier the
 *  level actually places. */
export const MAX_OBSERVED_ZONED_CONTACT_SPEED = 65.94;

/**
 * Fill in a shield's material and breakSpeed from its tier. Returns a shallow
 * copy - level data stays immutable. Non-shield entries pass through untouched.
 * Throws on an unknown tier rather than defaulting, because a silent default
 * would mean breakSpeed 0 and a shield that shatters on contact.
 *
 * `shieldSpeedScale` is the level's own factor for what it physically permits.
 * An ABSOLUTE speed threshold does not survive a change of level layout: adding
 * movement zones to Act 2 halved swing speed, which halved arrival speed at the
 * shields, and the heavy tier went from breaking in 57% of runs to 2% of
 * contacts - the unreachable-180 failure returning by another route. Measured
 * over both layouts, the tier ORDERING stayed right and only the scale was
 * wrong: zoned levels needed 0.74-0.81x this table across all three tiers and
 * unzoned needed 1.07-1.18x, each internally consistent. So the table keeps the
 * relative ordering and the level supplies one number (L0409).
 *
 * Note what does NOT work: expressing tiers as a fraction of the level's swing
 * speed. The fractions differ by group - zoned 0.56/0.86/1.08 against unzoned
 * 0.41/0.58/0.79 - because in a confined space contacts land nearer peak speed,
 * so the SHAPE of the arrival distribution changes rather than just its scale.
 */
export function resolveShieldTier(td, shieldSpeedScale = 1) {
  if (!td || !td.isShield) return td;
  // A shield with no tier used to pass through untouched, with no breakSpeed -
  // a shield that breaks on any contact or never, depending on who reads it.
  // The suite rejects it in level data; this stops it at runtime too.
  if (!td.shieldTier) {
    throw new Error('A shield must name a shieldTier (light, medium, heavy) - never a raw breakSpeed or material');
  }
  const tier = SHIELD_TIERS[td.shieldTier];
  if (!tier) {
    throw new Error(`Unknown shieldTier "${td.shieldTier}" - expected one of ${Object.keys(SHIELD_TIERS).join(', ')}`);
  }
  return {
    ...td,
    material: tier.material,
    breakSpeed: tier.breakSpeed * shieldSpeedScale,
  };
}

/**
 * Blade tiers (2026-10-05): a level writes `bladeTier`, never a raw cutSpeed -
 * one dial, and the tier also decides how the blade is DRAWN, so its danger can
 * be read before it is met (rule 9; shield tiers were pointless until they were
 * tinted). Danger is inverse to the threshold: a SHARP blade cuts at a lower
 * speed and must look the more dangerous; a DULL one lets the tail through
 * unless it is whipped.
 *
 * dull 130: L12 was 165 at the heavy feel but could not fire with the hand
 * limit (layout 6: 6 runs, max crossing 152, p90 128, 0 cut). 140 then cut 1
 * of 5 runs (layout 7), every run's fastest crossing falling in 120-142, and
 * the player judged it still too generous; 130 would have cut 3 of those 5,
 * and rule 7 was rewritten to match (a teaching blade bites; the cut rate
 * falls as the player learns). L13's overhead blade (never crossed at the hand
 * limit) shares the tier. sharp 50: L13's floor blade, deliberately brutal by
 * the player's choice.
 */
export const BLADE_TIERS = {
  dull:  { cutSpeed: 130 },
  sharp: { cutSpeed: 50 },
};

/**
 * Fill in a blade's cutSpeed from its tier. Returns a shallow copy. Throws on a
 * missing or unknown tier rather than defaulting: a silent default would draw
 * a blade whose look says nothing about what it does.
 */
export function resolveBladeTier(bd) {
  const tier = BLADE_TIERS[bd?.bladeTier];
  if (!tier) {
    throw new Error(`Unknown bladeTier "${bd?.bladeTier}" - expected one of ${Object.keys(BLADE_TIERS).join(', ')}`);
  }
  return { ...bd, cutSpeed: tier.cutSpeed };
}

/**
 * The damage curve (2026-10-11, task 227): fewer, bigger hits. Damage goes as
 * speed CUBED, so a tap does little and a built-up swing does a lot, and there
 * is no longer a combo multiplier - it paid ~3x for rapid taps at the same
 * speed (332 human hits, layouts 6-8), and with the 40% cap a 40 px/step tap
 * at x2 combo reached the ceiling, so building speed bought nothing.
 *
 * DAMAGE_EXPONENT and DAMAGE_SCALE are ONE dial: change one, re-derive the
 * other. 2160 anchors a 36 px/step contact at ~22 HP, a 25 px/step tap at ~7,
 * and ~48 px/step at the 50 HP cap, before angle, material and rat factors.
 * It was 4320 (cap at 60 px/step) until 2026-10-12: of 345 layout-9 human hits
 * none reached 60 and only 3 reached 50 (p90 46), so levels took 7-18 hits.
 * Halving the scale (x2 damage) replays those same hits at 3-9 a level.
 * The feedback constants in main.js (SHAKE_GATE, damageIntensity's divisor,
 * the shake divisor) are in raw-damage units and are derived from this curve.
 */
export const DAMAGE_EXPONENT = 3;
export const DAMAGE_SCALE = 2160;

/** Raw (uncapped) damage for one hit. Pure. */
export function hitDamage(speed, angleFactor = 1, yoyoDamage = 1, impactMultiplier = 1) {
  return Math.pow(speed, DAMAGE_EXPONENT) * angleFactor * yoyoDamage * impactMultiplier / DAMAGE_SCALE;
}

/** Clamp a raw damage value to the per-hit ceiling. Pure; maxHp is passed in.
 *  `fraction` defaults to the ordinary cap, so every existing call is
 *  unchanged; a spike hit passes SPIKE_CAP_FRACTION instead. */
export function applyDamageCap(rawDamage, maxHp, fraction = MAX_HIT_DAMAGE_FRACTION) {
  return Math.min(rawDamage, maxHp * fraction);
}

/**
 * Campaign materials are COSMETIC plus exactly one dial.
 *
 * `yoyoDamage` scales how much hitting this material hurts your own rat, which
 * is how you win; `restitution` is read by physics; `color` is drawn and
 * `crackedColor` colours hit debris. How a material LOOKS beyond its colour
 * (glints, planks, rivets) is MATERIAL_LOOKS in js/theme.js; `label`,
 * `outlineColor` and `glowColor` went on 2026-12-26 (item 258) when the cartoon
 * style made every outline ink and dropped the text labels and the glow. That
 * is the whole list - nothing else here affects play,
 * because targets in the campaign levels are indestructible.
 *
 * Six fields were removed on 2026-09-14 after an audit found no reader for any
 * of them: `strength` and `crackThreshold` fed evaluateImpact, whose result was
 * destructured and discarded; `fragmentCount`, `fragmentSpread` and `density`
 * were read by nothing at all; and `hardnessFactor` was worse than dead - it
 * still held 0.6/1.0/1.6, the pre-rebalance yoyoDamage values, so a stale
 * duplicate of a live dial sat next to it inviting a misread. The values live
 * on in git history and in the destructible-targets design, which needs its own
 * material table anyway.
 *
 * The spread is deliberately narrow (0.85 / 1.0 / 1.15, was 0.6 / 1.0 / 1.6).
 * Because damage is purely good here, a wide spread made steel strictly better
 * than glass and inverted the difficulty curve - the tougher material damaged
 * your own rat more, so the hard levels were the easy ones to score on. Keep
 * overall pace on DAMAGE_SCALE, the single pace dial; scaling every yoyoDamage
 * by the same factor is that same dial under another name (L0409).
 */
export const MATERIALS = {
  glass: {
    restitution: 0.1,
    yoyoDamage: 0.85,   // was 0.6; see the narrowed spread note above MATERIALS
    color: '#a8d8ea',
    crackedColor: '#6ba3be',
  },
  wood: {
    restitution: 0.2,
    yoyoDamage: 1.0,
    color: '#c4a265',
    crackedColor: '#8b6914',
  },
  steel: {
    restitution: 0.55,
    yoyoDamage: 1.15,   // was 1.6; steel one-shot the rat on 60% of hits
    color: '#8a9ba8',
    crackedColor: '#5a6b78',
  },
};

// Pre-computed fragment vertex sets (relative coords, normalized to [-0.5, 0.5])
// Each entry is an array of polygons (vertex arrays) that tile a unit rectangle.
const RECT_FRAGMENTS_10 = [
  [[-0.5,-0.5],[-0.1,-0.5],[-0.15,0.0],[-0.5,0.05]],
  [[-0.1,-0.5],[0.25,-0.5],[0.2,-0.1],[-0.05,-0.15]],
  [[0.25,-0.5],[0.5,-0.5],[0.5,-0.15],[0.28,-0.05]],
  [[-0.5,0.05],[-0.15,0.0],[-0.1,0.3],[-0.45,0.35]],
  [[-0.15,0.0],[0.2,-0.1],[0.15,0.25],[-0.1,0.3]],
  [[0.2,-0.1],[0.28,-0.05],[0.5,0.1],[0.5,0.4],[0.15,0.25]],
  [[-0.5,0.35],[-0.1,0.3],[-0.12,0.5],[-0.5,0.5]],
  [[-0.1,0.3],[0.15,0.25],[0.1,0.5],[-0.12,0.5]],
  [[0.15,0.25],[0.5,0.4],[0.5,0.5],[0.1,0.5]],
  [[0.28,-0.05],[0.5,-0.15],[0.5,0.1]],
];

const RECT_FRAGMENTS_6 = [
  [[-0.5,-0.5],[0.05,-0.5],[0.0,-0.17],[-0.5,-0.2]],
  [[0.05,-0.5],[0.5,-0.5],[0.5,-0.15],[0.0,-0.17]],
  [[-0.5,-0.2],[0.0,-0.17],[0.05,0.18],[-0.5,0.15]],
  [[0.0,-0.17],[0.5,-0.15],[0.5,0.2],[0.05,0.18]],
  [[-0.5,0.15],[0.05,0.18],[0.0,0.5],[-0.5,0.5]],
  [[0.05,0.18],[0.5,0.2],[0.5,0.5],[0.0,0.5]],
];

export function getFragmentVerts(count) {
  return count >= 10 ? RECT_FRAGMENTS_10 : RECT_FRAGMENTS_6;
}

// evaluateImpact was removed on 2026-09-14. It computed SHATTER/CRACK/SURVIVE
// from `impulse = speed * mass * impactMultiplier` and physics.js passed the
// result in the hit event, where main.js destructured and discarded it - so it
// had never done anything. It is NOT being kept for the destructible-targets
// work either: measurement showed that formula gives heavy 3.58x standard's
// impulse at identical speed (mass 11.5 vs 4.5, which is otherwise inert since
// the hand drives the pivot), leaving standard unable to shatter steel in 25
// recorded hits while heavy managed it 23% of the time. That design rejects
// this formula, so leaving the function here would only invite wiring up the
// wrong model.

export function generateCrackPattern(count = 5) {
  const lines = [];
  for (let i = 0; i < count; i++) {
    const angle = (Math.random() * Math.PI * 2);
    const len = 0.2 + Math.random() * 0.35;
    lines.push({ angle, len });
  }
  return lines;
}

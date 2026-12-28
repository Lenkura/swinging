export const RAT_VARIANTS = {
  standard: {
    label: 'Brown Rat',
    radius: 18,
    mass: 4.5,
    restitution: 0.05,
    friction: 0.05,
    // x1.5 with the heavy feel (2026-09-27, was 0.025) - drag 1.5 in the heft
    // experiment. Written as the product so it is bit-identical to ?drag=1.5 on
    // the old value: 0.025 * 1.5 is not the same double as 0.0375.
    frictionAir: 0.025 * 1.5,
    impactMultiplier: 1.0,
    // 5 for the heavy feel (2026-09-27, was 4). Set provisionally from the L1
    // median of 9 runs, then CONFIRMED on the task-205 playtest: median 5 hits
    // over 76 cleared runs across all 13 levels (L1 alone read 6, on 5 runs).
    // (4 was the measured L1 median at the old physics, 2026-09-13.)
    // Kept at 5 under fewer, bigger hits (layout 10, 2026-10-12): L1 median 5.5
    // on 6 runs - L1 read one above par last time too.
    parHits: 5,
    blastBonus: 1.0,
    // 140 for the heavy feel with the hand limit (2026-10-08, was 750 - measured
    // peak 720 at the old physics). Human free-swing calibration, layout 7: peaks
    // 134 and 134, so the peak sits at 96% of the meter as before. At 750 the
    // meter and the whoosh topped out at ~18%.
    pushMaxSpeed: 140,
    color: '#8B5E3C',
    trimColor: '#C8A882',
    earColor: '#E8A0A0',
    snoutColor: '#D47878',
    tailColor: '#6A3018',
    wornColor: '#5C4028',
    chunkColor: '#9C7050',
    trailColor: 'rgba(139,94,60,',
    trailLength: 20,
  },
  heavy: {
    label: 'Sewer Rat',
    radius: 22,
    mass: 11.5,
    restitution: 0.02,
    friction: 0.08,
    frictionAir: 0.015 * 1.5,   // x1.5 with the heavy feel (2026-09-27, was 0.015); see standard
    impactMultiplier: 1.4,   // was 2.2; see the 2026-09-13 variant-difficulty decision
    // 4 for the heavy feel (2026-09-27, was 3). Set provisionally one below
    // standard with no data, then CONFIRMED on the task-205 playtest: median 4
    // hits over 70 cleared runs across all 13 levels, L1 also 4 (6 runs).
    // (3 was the measured L1 median at the old physics, 2026-09-13.)
    // Kept at 4 under fewer, bigger hits (layout 10, 2026-10-12): median 4 hits
    // over 32 cleared runs across 9 levels, L1 3.5 (6 runs).
    // 4 -> 3 after tautvel 'physical' (layout 13, 2026-12-26, task 244): median
    // 3 hits over 49 cleared layout-12 runs across all 16 levels; 13 of 16
    // levels read 2-3, only L12, L13 and L16 read 4-5. RULES_VERSION 3.
    parHits: 3,
    blastBonus: 1.4,
    // 165 for the heavy feel with the hand limit (2026-10-08, was 785 - the
    // measured peak at the old physics). Calibration peaks 165 and 164 (layout 5,
    // handcap 6000) and 139 and 154 (layout 7, the same physics): median 159,
    // which sits at 96% of 165, the same ratio as standard.
    pushMaxSpeed: 165,
    color: '#4A5240',
    trimColor: '#7A8A6A',
    earColor: '#8A7A70',
    snoutColor: '#7A6A6A',
    tailColor: '#2A2E22',
    wornColor: '#33392C',
    chunkColor: '#6E7A60',
    trailColor: 'rgba(74,82,64,',
    trailLength: 12,
  },
};

/**
 * The rat's look by HP fraction (item 261): healthy (>= 75%), dazed (50-75%),
 * injured (25-50%), critical (< 25%). One definition for the face, the damage
 * overlays and the review sheet - the thresholds were written out three times
 * before, and the X eyes showed at exactly 25% while the red stars did not.
 * @param {number} hpFraction  0..1
 * @returns {'healthy'|'dazed'|'injured'|'critical'}
 */
export function damageState(hpFraction) {
  if (hpFraction >= 0.75) return 'healthy';
  if (hpFraction >= 0.5) return 'dazed';
  if (hpFraction >= 0.25) return 'injured';
  return 'critical';
}

/**
 * Where the tail joins the rat, in rat-local space as a fraction of its radius:
 * behind (-x) and a little below (+y) the centre. One definition for the rope's
 * anchor, the spawn layout, the drawing, the bleed and the rigs - it was copied
 * into about eight places before (audit 2026-12-24).
 */
export const TAIL_BASE = Object.freeze({ x: -0.85, y: 0.22 });

/** The tail base in rat-local space for radius `r`. */
export function tailBaseLocal(r) {
  return { x: TAIL_BASE.x * r, y: TAIL_BASE.y * r };
}

/** The tail base in world space for a rat at `pos`, turned by `angle`. */
export function tailBaseWorld(pos, angle, r) {
  const { x, y } = tailBaseLocal(r);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return { x: pos.x + x * cos - y * sin, y: pos.y + x * sin + y * cos };
}

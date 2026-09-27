export const RAT_VARIANTS = {
  standard: {
    label: 'Brown Rat',
    desc: 'Quick & nimble',
    radius: 18,
    mass: 4.5,
    restitution: 0.05,
    friction: 0.05,
    // x1.5 with the heavy feel (2026-09-27, was 0.025) - drag 1.5 in the heft
    // experiment. Written as the product so it is bit-identical to ?drag=1.5 on
    // the old value: 0.025 * 1.5 is not the same double as 0.0375.
    frictionAir: 0.025 * 1.5,
    impactMultiplier: 1.0,
    // PROVISIONAL 5 (2026-09-27, was 4): the L1 median at the heavy feel, 9 human
    // runs. Replace from the task-205 playtest. (4 was the measured L1 median at
    // the old physics, 2026-09-13; 5 before that was a bad prediction.)
    parHits: 5,
    blastBonus: 1.0,
    maxSpeed: 1800,
    pushMaxSpeed: 750,   // measured human free-swing peak 720 (96%), 2026-09-12
    color: '#8B5E3C',
    trimColor: '#C8A882',
    outlineColor: '#4A2C14',
    earColor: '#E8A0A0',
    snoutColor: '#D47878',
    tailColor: '#6A3018',
    wornColor: '#5C4028',
    chunkColor: '#9C7050',
    trailColor: 'rgba(139,94,60,',
    trailLength: 20,
    spikes: 0,
  },
  heavy: {
    label: 'Sewer Rat',
    desc: 'Heavy & mean',
    radius: 22,
    mass: 11.5,
    restitution: 0.02,
    friction: 0.08,
    frictionAir: 0.015 * 1.5,   // x1.5 with the heavy feel (2026-09-27, was 0.015); see standard
    impactMultiplier: 1.4,   // was 2.2; see the 2026-09-13 variant-difficulty decision
    // PROVISIONAL 4 (2026-09-27, was 3): NO runs of this rat at the heavy feel
    // yet, so kept one below standard, as measured at the old physics (3 was
    // that L1 median, 2026-09-13). Replace from the task-205 playtest.
    parHits: 4,
    blastBonus: 1.4,
    maxSpeed: 1200,
    pushMaxSpeed: 785,   // measured human free-swing peak, 2026-09-12
    color: '#4A5240',
    trimColor: '#7A8A6A',
    outlineColor: '#1E221A',
    earColor: '#8A7A70',
    snoutColor: '#7A6A6A',
    tailColor: '#2A2E22',
    wornColor: '#33392C',
    chunkColor: '#6E7A60',
    trailColor: 'rgba(74,82,64,',
    trailLength: 12,
    spikes: 0,
  },
};

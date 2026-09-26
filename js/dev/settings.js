// The dev physics knobs and their shipped values - one definition, shared by
// the in-page telemetry (browser) and dev/report-core.mjs (Node), so the label
// a run is recorded under and the group the report puts it in cannot drift
// apart (L0525). Pure: no DOM, no Matter.

/** Shipped value of every knob recorded in a run's `physics` block. */
export const SHIPPED_PHYSICS = Object.freeze({
  heft: 1, drag: 1, taut: 0, rope: 10, subs: 1, hand: 0, segcap: 0, ccd: true,
});

/**
 * "heft 25 drag 1.5 taut 1.25" - only the knobs off their shipped value, in a
 * fixed order; "shipped" when none are; "settings unknown" for a schema-1 run,
 * which recorded no settings and must never be assumed to be the defaults.
 */
export function describePhysics(p) {
  if (!p) return 'settings unknown';
  const parts = Object.keys(SHIPPED_PHYSICS)
    .filter(k => p[k] !== undefined && p[k] !== SHIPPED_PHYSICS[k])
    .map(k => `${k} ${p[k]}`);
  return parts.length ? parts.join(' ') : 'shipped';
}

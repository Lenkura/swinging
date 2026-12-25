// The dev physics knobs and their shipped values - one definition, shared by
// the in-page telemetry (browser) and dev/report-core.mjs (Node), so the label
// a run is recorded under and the group the report puts it in cannot drift
// apart (L0525). Pure: no DOM, no Matter.

/** Shipped value of every knob recorded in a run's `physics` block. */
export const SHIPPED_PHYSICS = Object.freeze({
  heft: 25, drag: 1, taut: 1.25, rope: 10, subs: 1, handcap: 6000, segcap: 0, ccd: true, tug: 0,
  tautvel: 'physical',
});
// `tautvel` (task 239): 'physical' shipped in layout 12 (2026-12-25). Up to
// layout 11 the shipped value was 'frame' - see SHIPPED_PHYSICS_BEFORE_12.
// `tug` (task 217, 2026-10-03) was a partial-tug knob, rejected and removed the
// same day. It stays here only so runs recorded with it are labelled "tug N"
// instead of being pooled with the full-tug runs (tug 0, the only kind played
// before or since, whose documents carry no key or tug 0).
// `hand` (px per FRAME) was replaced by `handcap` (px per second) on
// 2026-09-28. A run that recorded `hand` has no `handcap` key and is labelled
// as before; `hand` was 0 in every run ever recorded, so nothing is lost.

/**
 * What "shipped" meant up to LAYOUT_VERSION 4. The heavy feel became the
 * default in 5 (2026-09-27): heft 25 and taut 1.25 became the knob defaults, and
 * drag 1.5 was baked into rat.js's frictionAir, so the drag knob reads 1 again.
 * A layout-4 run is labelled against these values, or its "heft 25 drag 1.5
 * taut 1.25" - the very setting that was adopted - would be mislabelled, and a
 * shipped layout-4 run would read as "heft 1 taut 0".
 */
export const SHIPPED_PHYSICS_BEFORE_5 = Object.freeze({ ...SHIPPED_PHYSICS, heft: 1, taut: 0, handcap: 0, tautvel: 'frame' });

/**
 * What "shipped" meant on LAYOUT_VERSION 5: the heavy feel with no hand speed
 * limit. handcap 6000 became the default in 6 (2026-10-05), so a layout-5 run
 * played at handcap 6000 reads "handcap 6000" and a shipped one stays "shipped".
 */
export const SHIPPED_PHYSICS_LAYOUT_5 = Object.freeze({ ...SHIPPED_PHYSICS, handcap: 0, tautvel: 'frame' });

/**
 * What "shipped" meant on LAYOUT_VERSIONs 6-11: the clamped tail kept its move
 * at a frame-rate-dependent share (tautvel 'frame'). 'physical' became the
 * default in 12 (2026-12-25, task 239), so a layout-11 run played with
 * ?tautvel=physical reads "tautvel physical" and a shipped one stays "shipped".
 */
export const SHIPPED_PHYSICS_BEFORE_12 = Object.freeze({ ...SHIPPED_PHYSICS, tautvel: 'frame' });

/**
 * "heft 25 drag 1.5 taut 1.25" - only the knobs off their shipped value FOR
 * THAT RUN'S LAYOUT, in a fixed order; "shipped" when none are; "settings
 * unknown" for a schema-1 run, which recorded no settings and must never be
 * assumed to be the defaults.
 * @param {object|null} p  a run's `physics` block
 * @param {number} [layoutVersion]  the run's layout; omitted = current
 */
export function describePhysics(p, layoutVersion = Infinity) {
  if (!p) return 'settings unknown';
  const shipped = layoutVersion < 5 ? SHIPPED_PHYSICS_BEFORE_5
    : layoutVersion === 5 ? SHIPPED_PHYSICS_LAYOUT_5
    : layoutVersion < 12 ? SHIPPED_PHYSICS_BEFORE_12
    : SHIPPED_PHYSICS;
  const parts = Object.keys(shipped)
    .filter(k => p[k] !== undefined && p[k] !== shipped[k])
    .map(k => `${k} ${p[k]}`);
  return parts.length ? parts.join(' ') : 'shipped';
}

# TEST_SPEC.md — Rat Smash

**Framework:** Vitest (vanilla JS, ESM)
**Run command:** `npm test` (runs `vitest run`)
**Environment:** jsdom (for localStorage and DOM event simulation)

---

## Impact Evaluation — REMOVED 2026-09-14

`evaluateImpact` and its ten rows were deleted. The function computed
SHATTER/CRACK/SURVIVE from `impulse = speed x mass x impactMultiplier` and
physics.js passed the result in the hit event, where main.js destructured and
discarded it — so it had never affected play. It was not retained for the
destructible-targets work either: that formula gives the heavy rat 3.58x the
standard rat's impulse at identical speed, because it folds in `mass`, which is
otherwise inert since the player drives the pivot directly. Measured over real
hits, standard could not shatter steel at all while heavy managed 23%.

See `docs/mechanics.md` → **Materials** for what a campaign material does now.

---

## Fragment Vertices

**Source:** `js/target.js` → `getFragmentVerts(count)`
**Priority:** Medium

### Expected behaviours

| # | Behaviour | Test type | Priority |
|---|---|---|---|
| 1 | Returns 10-polygon set when count ≥ 10 | Happy path | Medium |
| 2 | Returns 6-polygon set when count < 10 | Happy path | Medium |
| 3 | Returns 6-polygon set at count = 6 (exact match) | Boundary | Medium |
| 4 | Returns 6-polygon set at count = 9 (just below 10) | Boundary | Medium |
| 5 | Returns 6-polygon set at count = 0 | Unhappy path | Medium |
| 6 | Each polygon is an array of [x, y] vertex pairs | Structure | Medium |

### Edge cases and unhappy paths

- count = 0 — must not crash; returns 6-frag set (materials no longer carry a fragment count)
- count = 11 — returns 10-frag set (threshold is ≥ 10, not exact)

---

## Crack Pattern Generation

**Source:** `js/target.js` → `generateCrackPattern(count)`
**Priority:** Medium

### Expected behaviours

| # | Behaviour | Test type | Priority |
|---|---|---|---|
| 1 | Returns array of exactly `count` lines | Happy path | High |
| 2 | Each line has `angle` (number) and `len` (number) | Structure | High |
| 3 | `len` is within [0.2, 0.55] for all lines | Boundary | High |
| 4 | `angle` is within [0, 2π] for all lines | Boundary | Medium |
| 5 | count = 0 returns empty array | Unhappy path | High |
| 6 | Default call `generateCrackPattern(6)` returns 6 lines | Happy path | Medium |

### Setup requirements

- Use `vi.spyOn(Math, 'random')` to control randomness for deterministic boundary checks

---

## Level Lookup

**Source:** `js/levels.js` → `getLevel(id)`
**Priority:** High

### Expected behaviours

| # | Behaviour | Test type | Priority |
|---|---|---|---|
| 1 | Returns level object for valid id = 1 | Happy path | High |
| 2 | Returns level object for valid id = 2 | Happy path | High |
| 3 | Returns LEVELS[0] (fallback) for unknown id = 99 | Unhappy path | High |
| 4 | Returns LEVELS[0] (fallback) for id = 0 | Boundary | High |
| 5 | Every level has required fields: id, name, pivot, non-empty targets, parScore, stringLength | Structure | High |
| 6 | Every pivot has x and y fields (both numbers in 0–1 range) | Structure | Medium |
| 7 | Each target has shape, x, y, and exactly one appearance source (`material`, or `shieldTier` for shields) | Structure | Medium |

### Edge cases and unhappy paths

- id = 0 — not a real level, falls through to fallback
- id = 999 — unknown id, falls through to fallback
- Negative id — falls through to fallback

---

## Progress Save / Load

**Source:** `js/levels.js` → `saveProgress(levelId, score)`, `loadProgress()`
**Priority:** High

### Expected behaviours

| # | Behaviour | Test type | Priority |
|---|---|---|---|
| 1 | `loadProgress` returns `{}` when localStorage is empty | Happy path | High |
| 2 | `saveProgress` stores a high score for a level | Happy path | High |
| 3 | `loadProgress` retrieves a previously saved score | Happy path | High |
| 4 | `saveProgress` overwrites when new score > existing | Happy path | High |
| 5 | `saveProgress` does NOT overwrite when new score ≤ existing | Unhappy path | High |
| 6 | `saveProgress` advances `unlockedLevel` to levelId + 1 | Happy path | High |
| 7 | `saveProgress` does not reduce `unlockedLevel` below current | Unhappy path | High |
| 8 | `loadProgress` returns `{}` on corrupt (non-JSON) localStorage | Unhappy path | High |
| 9 | A failed run (`completed: false`) neither scores nor unlocks | Unhappy path | High |
| 10 | A score survives only while its `scoreKeys` entry equals the level's `scoreKey` (per-level versions, 2026-12-24); a layout-11 save without keys keeps its scores | Boundary | High |
| 11 | Unlock progress survives any version change, capped at the level count | Boundary | High |
| 12 | A malformed save (not an object, wrong-typed or negative scores, unknown levels, out-of-range or non-numeric unlock) degrades to the nearest sane result - one table-driven case each | Unhappy path | High |

### Setup requirements

- Clear `localStorage` in `beforeEach` to isolate tests
- To simulate corrupt data: `localStorage.setItem('yoyo_progress', 'NOT_JSON')`

---

## Damage Curve

**Source:** `js/target.js` — `hitDamage`, `DAMAGE_EXPONENT`, `DAMAGE_SCALE`, `MAX_HIT_DAMAGE_FRACTION`
**Priority:** High

The combo system was removed on 2026-10-11: it paid ~3× for rapid taps at the same speed.
Damage now goes as speed cubed, so the game rewards fewer, bigger hits.

### Expected behaviours

| # | Behaviour | Test type | Priority |
|---|---|---|---|
| 1 | A slow 25 px/step tap does a little damage (5–10 HP); a 36 px/step contact does ~22 HP — before angle, material and rat factors | Happy path | High |
| 2 | A 48 px/step contact (the top tenth of human contacts) reaches the 50 HP ordinary cap; 44 does not | Boundary | High |
| 3 | Damage rises with the cube of speed: doubling speed multiplies it by 8 | Happy path | High |
| 4 | angleFactor, yoyoDamage and impactMultiplier each scale damage linearly | Happy path | Medium |
| 5 | The cap clamps the HP taken, not the raw value (feedback reads raw) | Boundary | High |

### Edge cases and unhappy paths

- A zero-speed contact does no damage
- A spike hit uses `SPIKE_CAP_FRACTION` (0.65) instead of the ordinary 0.50 cap

---

## Input — Push Mode Behaviour

**Source:** `js/input.js` — `init(canvasEl, pivot)`, `onPivotMove`, `attachToCanvas`, `detachFromCanvas`
**Priority:** High

Push mode is the only input mode. The pivot follows the pointer at all times (mouse or touch); no button hold required, no release mechanic. Pointer events (`pointermove`, `pointerdown`) handle both mouse and touch in a single codepath.

### Expected behaviours

| # | Behaviour | Test type | Priority |
|---|---|---|---|
| 1 | `onPivotMove` fires on `pointermove` with correct x, y coordinates | Happy path | High |
| 2 | `onPivotMove` fires on every `pointermove` event | Happy path | High |
| 3 | `onPivotMove` fires without a prior `pointerdown` (no hold required) | Unhappy path | High |
| 4 | `onPivotMove` fires on `pointerdown` | Happy path | High |
| 5 | `detachFromCanvas` stops `pointermove` callbacks | Unhappy path | High |
| 6 | `detachFromCanvas` stops `pointerdown` callbacks | Unhappy path | High |
| 7 | Can `attachToCanvas` again after `detachFromCanvas` | Recovery | Medium |
| 8 | `clientX`/`Y` are scaled to canvas coordinates when the canvas is CSS-scaled | Boundary | High |

### Setup requirements

- Create a mock canvas: `document.createElement('canvas')` with mocked `getBoundingClientRect`
- `init(canvas, pivot)` — no mode, no stringLength, no variant key
- Fire synthetic `PointerEvent` events via `dispatchEvent`

---

## Push Mode Scoring

**Source:** `js/scoring.js` — `calcPushScore(hits, parHits = 1)`; `ratHp` drain and `hitCooldown` in `js/main.js`
**Priority:** High

### Expected behaviours

| # | Behaviour | Test type | Priority |
|---|---|---|---|
| 1 | `calcPushScore(1)` returns 3000 | Happy path | High |
| 2 | `calcPushScore(2)` returns 2500 | Happy path | High |
| 3 | `calcPushScore(6)` returns 500 | Boundary | High |
| 4 | `calcPushScore(7)` returns 200 (floor) | Boundary | High |
| 5 | `calcPushScore(100)` returns 200 (floor holds) | Unhappy path | High |

### Notes

- `calcPushScore` is a pure function: `Math.max(200, 3000 - (hits - parHits) * 500)`; the rows above use the default `parHits = 1`
- Damage formula: `hitDamage` in `target.js` — `speed³ × angleFactor × material.yoyoDamage × impactMultiplier / DAMAGE_SCALE`, then capped; HP floor is 0 (see **Damage Curve**)
- Hit cooldown (browser gate, not Vitest): 0.35s; a second collision within the window must not decrement `ratHp` or increment `hitCount` (it is recorded as a `cooldown-skip` under `?dev=1`)

---

## Level Data Rules

**Source:** `js/levels.js` (`LEVELS`, `levelMechanics`), checked in `tests/levels.test.js`
**Priority:** High

The level data is checked as data, because a bad level fails only when played:

- Level ids are unique positive integers; every wedge names a known `spikeDir`.
- Shields name a known `shieldTier`; blades a known `bladeTier`; every target resolves to a known material.
- A level with a `handZone` and shields declares `shieldSpeedScale`; no blade lies over the starting tail.
- The tail-grab point is inside the movement zone for every rat variant; every target is within two-dimensional reach of the zone.
- The level design rules of `docs/level-design.md`, as derived by `levelMechanics`.
- Each level's data matches its fingerprint unless its `version` was bumped (per-level score versions).

---

## Tiers, Spikes and Pure Helpers

**Source:** `js/target.js` — `resolveShieldTier` (incl. `shieldSpeedScale`), `resolveBladeTier`, `SHIELD_TIERS`, `wedgeVerts`, `isSpikeHit`, spike cap; `js/input.js` — `isGrabHit`, `clampToZone`
**Priority:** High

- A tier resolves to its own values; an unknown or missing tier throws rather than defaulting.
- A wedge is convex; a spike hit is one within `SPIKE_WINDOW` of `spikeDir`.

---

## Dev Instruments

**Source:** `js/dev/spinup.js` (`measureSpinUp`, `measureRecovery`); `dev/report-core.mjs` (`describePhysics`, grouping, `summariseGroup`, blade passes, `buildReport`, `parseRuns`, `dedupeRuns`)
**Priority:** Medium

Pure functions over recorded runs, so a tuning number is computed the same way in the browser, the report and the tests.

---

## Physics & Renderer (Browser Gate)

**Source:** `js/physics.js`, `js/renderer.js`, and the wiring in `js/main.js`
**Priority:** High

These modules depend on the `Matter` global (loaded from CDN) and the Canvas 2D API, so Vitest does not load them. They are covered by the Playwright regression gate, `npm run gate` (`dev/gate.mjs`): seeded fixed-timestep bot runs that assert spawn invariants, hits and damage, the shield, blade, zone and moving-target rules, arena containment, that the defaults match `SHIPPED_PHYSICS`, and that every page resource loads with no errors.

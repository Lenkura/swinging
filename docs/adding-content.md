<!-- Moved verbatim from CLAUDE.md on 2026-10-12 to keep CLAUDE.md small (it is re-sent with every request).
     Cross-references in the text still use the old section names: Key Concepts = docs/mechanics.md,
     Level Design = docs/level-design.md, Adding Content = docs/adding-content.md, Dev Tooling = docs/dev-tooling.md. -->

## Adding Content

**New level**: add an entry to `LEVELS` in `levels.js`.

Required fields: `id`, `act`, `name`, `kind`, `pivot`, `targets[]`, `parScore`, `stringLength`. A level has no colours of its own: its sky and ground come from its act's palette in `js/theme.js` (since 2026-12-26, item 257), so a level in a **new act** needs that act added to `ACT_THEMES` there too, with its own floor (`GROUND_EDGES`) and backdrop (`BACKDROPS`) painter - `tests/theme.test.js` fails until it is, and fails if two acts share a painter or sky. Backdrops stay faint, take no ink outline, and never draw anything red or blade-shaped: that is the sharp blade's danger signal (item 259).

**`kind`** — `'teaching'` or `'mixed'`, and a teaching level also sets **`teaches`**: one of `'swing'` (no new mechanic — the level varies pivot and placement only) or a mechanic from `MECHANICS` in `levels.js`. The suite checks the level against the **Level design rules** using its *derived* mechanics, so a teaching level that contains anything beyond what it declares fails — declare what the level is for, and the data has to agree. Read the rules before placing a level.

Optional fields: `hint`, `pushStringLength` (overrides `stringLength`), `pushParScore` (default 1500), `bumpers[]`, `handZone`.

**`blades`** — `[{ x, y, w, h, angle, bladeTier }]`, position as canvas fractions and size in px, `angle` in degrees (default 0), `bladeTier` `'dull'` or `'sharp'` (`BLADE_TIERS` in `target.js`: cut speeds 130 / 50 px/step). Cuts the tail when it crosses **above the tier's speed** and **fails the level**. The tier also decides how the blade is drawn, so **never write a raw `cutSpeed`** — the suite fails it, since a blade could then cut at one speed while looking like another; a missing or unknown tier throws. **No blade may lie over the starting tail** — the tail's resting span on the floor (both rats, plus a margin) up to one tail length above it — because the pick-up would drag the tail through it before the player has done anything; the suite enforces it (L13's floor blade did exactly this until 2026-10-11). Act 3 vocabulary; see **Blades and the fail state** in Key Concepts before placing one. **Placement is a weak lever here** — measured across 24 runs, moving blades around barely changed how often they killed; the tier is the dial that matters.

**`shieldSpeedScale`** — one number (default 1.0) multiplying every shield tier's break speed for this level, expressing what speed the level physically permits. **A level with both a `handZone` and shields must declare one**, and the suite enforces it: zones roughly halve arrival speed, and leaving shields at the unscaled table is what made the heavy tier unbreakable. Measure it; do not guess.

**`handZone`** — `{ x, y, w, h }` as canvas fractions, `x`/`y` being the top-left corner. Confines the hand to that rectangle: the pivot keeps following the pointer inside it and stops at the boundary. A level without one is unaffected. Two things to get right when you add one:

- **The tail-grab point must lie inside the zone**, or the level cannot be started at all — a level opens with the grab target - the tail tip - at `pivot.x + TAIL_BASE.x × radius + pushStringLength` on the ground (`js/rat.js`; about 15px left of `pivot.x + pushStringLength`), and the grab takes the raw pointer, not a zone-clamped one, and if that falls outside the zone the player cannot reach it.
- It bounds **where** the hand may be, not how fast it may move. A per-frame speed cap was tried in 2026-09-11 and rejected for capping the skill ceiling; limiting position is meant to do the opposite, by making placement matter.

Target fields: `shape` (`'rectangle'`, `'circle'` or `'wedge'`), `x`, `y`, `material`, and for rectangles `w`/`h`, for circles `r`, for wedges `size` plus **`spikeDir`** (one of `n, ne, e, se, s, sw, w, nw`, the direction the point faces) — see **Spikes** in Key Concepts, and note that a downward-facing spike is reached only by a slow upward swing, so it rewards nothing. Shield targets add `isShield: true` and `shieldTier` (`'light'`, `'medium'` or `'heavy'`) **instead of** `material` — the tier supplies both the break speed and the colour, and writing a raw `breakSpeed` or `material` on a shield fails the suite. Optional `movement: { axis: 'x'|'y', range, period }` makes the target oscillate — `range` is a fraction of canvas width (`axis: 'x'`) or height (`axis: 'y'`), `period` is the full oscillation in seconds.

Bumper fields: `x`, `y`, `radius`.

**New rat variant**: add to `RAT_VARIANTS` in `rat.js` and add a picker button in `index.html` with class `rat-btn`, its `data-type` the variant key and a `<canvas class="rat-icon" width="228" height="100">` inside: `main.js` paints the rat on it with the game's own painter. Color fields `wornColor` (body-wear blend target) and `chunkColor` (fur-debris particle color) are required — `renderer.js`'s `blendHexColors` and `main.js`'s `emitImpactBurst` read them unconditionally. `parHits` is also required: `main.js` reads it unconditionally when scoring a shatter, and a variant without one scores as though its par were `undefined`.

> **Before tuning a variant, read this.** `impactMultiplier` is the only field that
> changes how fast a rat dies, and raising it is *purely* an advantage: the goal is to
> destroy your own rat in few hits, so more damage is always better and there is nothing
> to trade against. A variant's `mass` does **not** act as a counterweight *as the system
> is wired*: rope segments weigh `massFrac` of the rat's base mass, so raising it scales
> the whole pendulum and very nearly cancels out — the two variants clocked near-identical
> in-play speed (114.1 vs 114.4) despite masses of 11.5 and 4.5. (Nearly, not exactly —
> see **`mass`** under Variants.) Decoupling the tail is what makes mass bite, and that is
> campaign-wide rather than a variant knob — which is what `heft` does, for both rats
> alike, since 2026-09-27. `pushMaxSpeed` is presentation only (speed meter and whoosh).
>
> This is why variants are a **feel choice**, settled on 88 human runs (2026-09-13,
> task 126). Differentiate a new variant on what a player can see and hear —
> `radius`, `blastBonus`, `trailLength`, colour, sound — and give it a `parHits`
> matching the hit count it actually measures at, so it scores 3000 like the others.
> Do not reach for `impactMultiplier` to make a variant "better": there is no cost
> anywhere in the game for it to trade against, so it only re-creates the imbalance
> task 126 removed. And do not assume `radius` buys difficulty either — that was
> tried, on a claimed 31% vs 15% glancing split, and measurement came back 19.4%
> vs 20.3%. Whatever axis you think you have added, measure it before labelling it.

**New material**: add to `MATERIALS` in `target.js` with exactly the four live fields — `yoyoDamage`, `restitution`, `color` and `crackedColor` — and give it a look in `MATERIAL_LOOKS` in `js/theme.js` (the pattern that tells it apart, since targets carry no text label; `tests/theme.test.js` fails until it has one). **Do not add a field the code does not read.** Six such fields (`strength`, `crackThreshold`, `hardnessFactor`, `density`, `fragmentCount`, `fragmentSpread`) accumulated here and survived months of work without affecting anything; `hardnessFactor` was the worst of them, still holding the pre-rebalance `yoyoDamage` values so a stale copy of a live dial sat inches from the real one. Keep `yoyoDamage` inside the existing narrow band — the suite asserts no material deals more than 1.5× another, because a wide spread makes the highest-damage material strictly better and inverts the difficulty curve. The other fields are currently decorative (see **Materials** in Key Concepts), so a new material differs in look and sound, not in play: targets are indestructible, and `evaluateImpact`, which once judged them, was removed on 2026-09-14.

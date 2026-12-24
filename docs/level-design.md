<!-- Moved verbatim from CLAUDE.md on 2026-10-12 to keep CLAUDE.md small (it is re-sent with every request).
     Cross-references in the text still use the old section names: Key Concepts = docs/mechanics.md,
     Level Design = docs/level-design.md, Adding Content = docs/adding-content.md, Dev Tooling = docs/dev-tooling.md. -->

## Level Design

### Why this section exists

Measured 2026-09-14 across all nine levels: the pivot sits at x **0.20–0.24** in every one
of them (a 4% band) and y 0.44–0.50, everything else sits at x **0.48–0.86**, and rope
length spans only 120–150. Hand on the left at mid-height, targets on the right, nine times.

**The nine levels are one level with different furniture.** That single fact explains four
symptoms that had been investigated separately over weeks:

| symptom | why |
|---|---|
| flat difficulty curve (act means 3.60 / 3.68 / 3.81 hits) | the spatial problem never changes, so only furniture varies — and furniture is a weak lever |
| a shield-avoiding bot cleared 24/24 runs across L4–L9 | there is always open space to swing into |
| shield *placement* dominated shield *tier* | placement is the only real variable and is barely used |
| nothing lasts beyond 3–4 hits | no arrangement forces a longer engagement |

Tuning content cannot fix sameness of structure. Three balance passes each found this
independently before the cause was located.

### Campaign structure: teaching levels, then mixed levels

Agreed 2026-09-19 after a playtest in which the early levels felt cluttered and the zone and
shields arrived tangled together. **Each act opens with teaching levels that introduce one
mechanic apiece, and closes with a mixed level that combines them.** After Act 3 comes a
fourth section of miscellaneous mixed levels that recombine everything already taught.

| act | intent | the question | teaches, in order |
|---|---|---|---|
| **1 — The Sewer** | open | *can you build and aim speed?* | the grab and the swing; swinging from above; swinging upward; a moving target; the spike — then a mixed level, **Wind-Up** (L6, 2026-10-11): one bobbing spike low on the right, reached at speed by a big downswing out of open space |
| **2 — The Warehouse** | constrained | *can you do it in a confined space?* | the movement zone; the shield gate (light); a stronger shield (medium) — then a mixed level combining zone and shield |
| **3 — The Lab** | hazardous | *can you do it without getting cut?* | bumpers, and yanking a snagged rope free; blades and the fail state — then a mixed finale |
| **4 — The Gauntlet** | recombination | *can you read an unfamiliar arrangement?* | nothing new — nine all-mixed levels (Phase 2, designed 2026-10-14): six **pair levels**, each one target and one pairing no earlier level combined — L14 spike + shield, L15 moving + bumper, L16 zone + blade, L17 zone + moving, L18 spike + blade, L19 zone + bumper — then a three-level **ramp**, L20–22, designed from the pairs' measurements: two targets, the first heavy shield (never on a lone target, rule 6), and an epilogue |

**How Act 4 is judged, stated before it is measured.** The pair levels are not a curve:
each is judged by the number in its own rule-11 comment. The ramp is: clear time and cut
rate rise from L20 to L22, and L22 measures harder than L13 on at least one of them. Adding
a level id changes nothing about L1–13, so it needs no `LAYOUT_VERSION` bump; retuning an
Act 4 level after its playtest does.

The ordering is freedom → constraint → danger. An obstacle belongs to the act whose question
it sharpens: if it restricts where you may be, it is Act 2; if it punishes what you do, it is
Act 3. An obstacle that does neither is decoration. Moving targets sit in Act 1 because they
change *when* you swing, not where you may be or what punishes you.

**Materials are not a mechanic.** Their damage spread is deliberately narrow (0.85 / 1.0 /
1.15 — see Materials in Key Concepts), so a glass level and a wood level play the same. The
Act 1 material levels teach the *swing*, through pivot position and target placement, and
the material is flavour. Making materials behave differently would reopen the 2026-09-13
balance decision and is a separate design pass, not something a level can do on its own.

### Level design rules

Each rule is tagged with what enforces it. **[test]** rules are checked by the named test in
`tests/levels.test.js`, derived from the level data rather than from a hand-kept list, so a
new level is checked without anyone remembering to add it. **[playtest]** rules can only be
judged from human runs, and each names the number that judges it.

The mechanics a level uses are read from its data by `levelMechanics` in `levels.js`:
`movement` on any target → *moving*; a `wedge` target → *spike*; `handZone` → *zone*;
any shield → *shield*, plus *shield-strong* if one is medium or heavy; `bumpers` → *bumper*;
`blades` → *blade*.
**Not mechanics:** materials, pivot position, and the number of targets — multiple targets
are what mixed levels build up to, governed by rule 2. Shield tiers are deliberately two
mechanics rather than three: a stronger shield is taught once, with a medium, and heavy
only ever appears in mixed levels, so a separate *heavy* mechanic would have no teaching
level and every mixed level using it would fail rule 3.

**Structure**

1. **A teaching level introduces exactly one new mechanic.** Everything else in it has
   already been taught by an earlier level. A level with `teaches: 'swing'` introduces none —
   it varies pivot and placement only. *[test: "a teaching level introduces exactly its
   teaches mechanic"]*
2. **One target, unless several targets are the point.** A teaching level has exactly one
   target to hit the rat against; multiple targets are built up to in mixed levels. Shields,
   bumpers and blades are obstacles, not targets. *[test: "a teaching level has exactly one
   target"]*
3. **A mechanic is taught before it is mixed.** A mixed level uses only mechanics some
   earlier level has taught. *[test: "a mixed level uses only mechanics already taught"]*
4. **Acts keep their order and their shape** — freedom → constraint → danger, each act that
   teaches opening with a teaching level and closing with a mixed one. An all-mixed act (the
   planned fourth section) teaches nothing and is exempt. *[test: "each act opens with a
   teaching level and closes with a mixed one"]*

**Fairness**

5. **A teaching level is won the obvious way.** The new mechanic is the only thing in the
   player's way. *[playtest: at least 90% of runs clear each teaching level — except the
   blade level, which rule 7 judges]*
6. **A shield guarding the only target must be reliably breakable.** With one target, every
   shield in the level is a gate — the level cannot be won without breaking it — so a
   shield there turns from "denies a surface" into a hard progression gate, and an
   unbreakable one soft-locks the level. Light is always allowed; medium only where it has
   been measured breakable; **heavy never guards the only target.** This is not hypothetical:
   the unzoned medium shield on the old L9 broke in 0 of 4 runs on 2026-09-19, its fastest
   arrival 69 against a threshold of 70. *[test: "no heavy shield in a single-target level";
   playtest: each gate shield breaks in at least 80% of runs]*
7. **A teaching blade bites, and the player learns from it.** It uses the forgiving `dull`
   tier — forgiving next to `sharp`, not harmless — and lethality still ramps up across the
   mixed levels rather than peaking at the introduction. Rewritten 2026-10-08 by the player:
   the old wording ("hazards arrive gently", at most ~20% of runs cut) produced a blade that
   cut 1 run in 5 and read as too generous, and a hazard that rarely fires teaches nothing.
   The old L7 shows the other edge — 45% cut, with the introduction harsher than anything
   after it. *[playtest: about a third to half of a player's first attempts at the blade
   teaching level are cut, and the cut rate falls across their attempts]*
8. **New shield and blade values start deliberately easy and are tuned from human play,
   never from bot runs.** The two error directions are not symmetric: too easy is a soft
   level, too hard is an unreachable one, which has now happened three times (the 180 tier,
   heavy after the zones, the L9 medium). The bot also does not approach a blade the way a
   person does — see Blades and the fail state. *[playtest]*

**Craft** — carried over from the 2026-09-14 findings above

9. **Every obstacle is legible before it is encountered.** A constraint the player cannot see
   cannot guide anyone: shield tiers were pointless until they were tinted per tier, and this
   applies to movement zones with particular force. A teaching level's `hint` names its
   mechanic — there is no tutorial layer, so the hint is how a level teaches. *[playtest:
   screenshot every level; a hint that the player has to be told about has failed]*
10. **Difficulty comes from arrangement first, furniture second.** If a level is hard only
    because of what is in it, it will measure like every other level — that is what happened
    to all nine originals. Rope length and target placement are the cheapest levers available
    and use code that already exists, so every level states *why* its `pushStringLength` and
    target positions are what they are, rather than copying the previous level's.
    **`pivot` is only a lever inside a zone.** Once the tail is grabbed, the pointer *is* the
    hand, and without a `handZone` nothing constrains it (`clampToZone` is a no-op) — so in
    an open level `pivot` sets where the rat starts and nothing more. The 2026-09-14 analysis
    that called the near-constant pivot "the mechanism behind the sameness" was half right:
    the sameness was real, but in the open levels it lived in target placement, not in the
    pivot. *[playtest]*
11. **Every level states what it teaches or tests, and the number that would show it
    working** — in a comment above the level, written *before* it is measured. A level
    measured first and justified afterwards will always look justified. *[review]*

### How to measure whether the acts actually differ

**Do not use hits-to-clear.** The per-hit damage cap makes 2 hits the physical
minimum (100 HP ÷ 50 since 2026-10-11; it was 3 under the old 0.40 cap, when 44%
of measured runs sat exactly on that floor) — so
the metric cannot express "this act is harder" below about 4 hits. Task 128 was
originally written against a *rising hits-to-clear curve*, and the cap, which
fixed a real and severe bug, made that criterion unmeasurable rather than merely
unmet. It was restated on 2026-09-17.

What each act is measured on instead is the thing its intent actually predicts,
and each act has a distinct signature (96 human runs, 2026-09-17):

| act | intent | signature | measured |
|---|---|---|---|
| 1 — open | build and aim speed | **highest glancing**, fastest clears | 18.7% glancing, 3.05 s |
| 2 — constrained | deliberate placement | **slowest clears**, glancing falls | 12.5% glancing, 4.97 s |
| 3 — hazardous | risk under pressure | **the only act that can kill you** | 11.7% glancing, 21% of runs cut |

All three pairs of acts are distinguishable on at least one metric, and each
act's signature is the one its stated intent predicts — which is what "the acts
differ" was always meant to mean. A future act, or a re-lay of one of these,
should be held to the same bar: state the intent, then name the metric that
would show it is working, *before* measuring.

Those figures describe the nine-level layout. **The 13-level campaign clears the
same bar** (73 runs, layouts 3–4, L5 excluded because it changed between them):

| act | intent | measured | n |
|---|---|---|---|
| 1 — open | highest glancing | **27.9%** glancing, 2.9 s | 24 |
| 2 — constrained | slowest clears | 18.4%, **4.7 s** | 17 |
| 3 — hazardous | the only act that can kill you | 20.8%, 3.7 s, **24% cut** | 21 |

Two corrections came out of checking it, and both are about the instrument
rather than the levels:

- **About 20 runs per act, or it reads as flat.** One 68-run playtest measured
  28.1 / 27.2 / 28.3 and looked like proof that teaching levels had erased act
  character. They had not: spread over 12 levels that is ~5 runs an act, and
  glancing rate on 5 runs is noise. The restructure was nearly rewritten on the
  strength of it (task 182).
- **Act character lives in the TEACHING levels as much as the mixed ones.** The
  obvious repair — "measure act character on the mixed levels only, since
  teaching levels are deliberately simple" — is contradicted by the data: on
  mixed levels alone Act 1 glances *less* than Act 2 (17.4% against 20.0%, the
  wrong way round), while on teaching levels alone the signature is at its
  strongest (31.7% against 17.6%). That follows from how the acts are built:
  a teaching level is made of its act's vocabulary, so an Act 2 teaching level
  is zoned and an Act 1 one is open. Three mixed levels could not carry this
  check anyway.

Runs recorded under different `layoutVersion`s must never be pooled — level 4 in
one layout and level 4 in another are different levels with the same id.

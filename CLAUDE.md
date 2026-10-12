# CLAUDE.md â€” swinging (Rat Smash)
Created: 2026-05-20

<!-- Behavioural rules for Claude in this project (frameworklite).
     Project definition (what/why/scope/success criteria) lives in spec.md, in this
     same directory. Read spec.md directly when you need motivation or scope â€” this
     template uses NO @ imports, so spec.md is not auto-included.
     To graduate this project to the full framework later, add a line that is exactly
     `@spec.md` below this comment; nothing else needs to change. -->

---

## Tech Stack

| Layer | Technology |
|---|---|
| Language | Vanilla JS â€” ES6 modules (`"type": "module"`) |
| Rendering | Canvas 2D |
| Physics | Matter.js 0.19.0 via CDN |
| Audio | Web Audio API (built-in, no library) |
| Test framework | Vitest ^2.0.0 + jsdom |
| Build system | None |

---

## Key Files

```
swinging/
â”œâ”€â”€ CLAUDE.md              â† this file (behavioural rules)
â”œâ”€â”€ spec.md                â† project definition (overview, motivation, scope, success criteria)
â”œâ”€â”€ project-state.json     â† session state and action plan
â”œâ”€â”€ history/               â† session transcripts and summaries
â”œâ”€â”€ README.md              â† player-facing instructions (how to run, gameplay, controls)
â”œâ”€â”€ TEST_SPEC.md           â† test specification (behaviours, priorities, edge cases)
â”œâ”€â”€ docs/                  â† mechanics, level design, adding content, dev tooling (read on demand)
â”œâ”€â”€ index.html             â† entry point â€” canvas, UI panels, CDN script tags (SRI-pinned)
â”œâ”€â”€ css/style.css          â† styling
â”œâ”€â”€ js/
â”‚   â”œâ”€â”€ main.js            â† game loop, state machine, event wiring
â”‚   â”œâ”€â”€ physics.js         â† Matter.js wrapper â€” bodies, constraints, collisions, fragments
â”‚   â”œâ”€â”€ renderer.js        â† Canvas 2D drawing
â”‚   â”œâ”€â”€ input.js           â† Pointer Events input â€” pivot follows pointer
â”‚   â”œâ”€â”€ ui.js               â† DOM panel management (picker, result, level select)
â”‚   â”œâ”€â”€ levels.js           â† level data, localStorage progress save/load
â”‚   â”œâ”€â”€ rat.js              â† rat variant definitions (Brown Rat, Sewer Rat)
â”‚   â”œâ”€â”€ target.js           â† material definitions, impact evaluation, fragments
â”‚   â”œâ”€â”€ particles.js        â† particle system
â”‚   â”œâ”€â”€ audio.js            â† Web Audio sound synthesis
â”‚   â”œâ”€â”€ scoring.js          â† calcPushScore
â”‚   â””â”€â”€ dev/                â† ?dev=1 only; never fetched by a normal player
â”‚       â”œâ”€â”€ telemetry.js    â† run recording and the summary schema
â”‚       â”œâ”€â”€ bot.js          â† swing policies + pointer dispatch
â”‚       â”œâ”€â”€ harness.js      â† window.__ratsmash (state, runBot, seeds, knobs)
â”‚       â”œâ”€â”€ calibrate.js    â† timed free-swing measurement in an empty arena
â”‚       â”œâ”€â”€ spinup.js       â† spin-up and hit-recovery measurement (pure)
â”‚       â””â”€â”€ settings.js     â† dev knobs' shipped values, describePhysics
â”œâ”€â”€ dev/                    â† Node-side rigs (not served to the game)
â”‚   â”œâ”€â”€ serve.mjs           â† dependency-free static server + playtest capture
â”‚   â”œâ”€â”€ report.mjs          â† playtest report CLI (npm run report)
â”‚   â”œâ”€â”€ report-core.mjs     â† report grouping/formatting (pure)
â”‚   â”œâ”€â”€ runs/playtests/     â† captured human runs + report.md (gitignored)
â”‚   â”œâ”€â”€ gate.mjs            â† regression gate (npm run gate)
â”‚   â”œâ”€â”€ run-batch.mjs       â† batch playtest runner
â”‚   â”œâ”€â”€ ab.mjs              â† A/B two configs at identical seeds
â”‚   â”œâ”€â”€ shots.mjs           â† perceptual screenshot capture
â”‚   â””â”€â”€ smoke.mjs           â† Playwright platform check
â”œâ”€â”€ history/
â”‚   â”œâ”€â”€ session-*.md        â† session summaries
â”‚   â”œâ”€â”€ screenshots/        â† committed perceptual-review images
â”‚   â”œâ”€â”€ calibration/        â† human-runs-log.csv, the durable telemetry record
â”‚   â””â”€â”€ action-plan-archive.json
â”œâ”€â”€ tests/                  â† Vitest test files
â”œâ”€â”€ vitest.config.js
â””â”€â”€ package.json
```

---

## Architecture

| File | Responsibility |
|---|---|
| `js/main.js` | Game loop, state machine, event wiring |
| `js/physics.js` | Matter.js wrapper â€” bodies, constraints, collisions, fragments |
| `js/renderer.js` | Canvas 2D drawing |
| `js/input.js` | Pointer Events input â€” pivot-follow on `pointermove`/`pointerdown`, mouse and touch unified |
| `js/ui.js` | DOM panel management (picker, result, level select) |
| `js/levels.js` | Level data, localStorage progress save/load |
| `js/rat.js` | Rat variant definitions (Brown Rat, Sewer Rat) |
| `js/target.js` | Material definitions, impact evaluation, crack/fragment generation |
| `js/particles.js` | Particle system |
| `js/audio.js` | Web Audio API sound synthesis â€” hit, shatter, shield tones |
| `js/scoring.js` | `calcPushScore` |

**State machine** (in `main.js`): `PICKER â†’ READY â†’ SWINGING â†’ IMPACT â†’ RESULT`

**External deps (CDN, no install, SRI-pinned):**
- Matter.js 0.19.0 â€” physics engine

poly-decomp was listed here until 2026-09-19. It was never used â€” Matter only calls it from
`Bodies.fromVertices`, which nothing in the game calls â€” and its cdnjs URL had 404'd on every
page load since at least July. If concave bodies are ever needed (task 151 might), add it back
from a CDN that actually serves it, with a freshly generated SRI hash. The gate now fails on
any resource that does not load, so a dead tag cannot sit unnoticed again.

---

## Session Briefing

At the start of every session in this project directory, before doing any work:

1. **Skip flag:** If the user's first message contains `--skip`, bypass the briefing
   entirely and proceed directly to their request.

2. Get `current_activity`, `action_plan`, and `open_questions` by running the
   **session-briefing command** from the "frameworklite on this machine" block in your user
   memory (the installer writes it with this machine's literal path). Run it with the
   PowerShell tool, from this directory, exactly as written there, with no arguments added and
   no `$env:` substituted in: the tool refuses commands containing `$env:`, so any rewrite
   brings back a permission prompt.

   It prints at most 15 live items (in-progress first, with a count of the rest), the 5 most
   recently finished ones and the open questions, so the briefing costs the same however large
   `project-state.json` or its backlog grows. Do **not** Read
   `project-state.json` instead â€” whatever is read here stays in context all session. Only if
   the command fails (a `BRIEFING-SCRIPT:` line), or no such block is in your memory, fall back
   to reading the file, and show the failure in the briefing so it gets fixed (a missing block
   means: re-run `Install-FrameworkLite.ps1`).

3. Read the **Motivation** (first sentence of the Overview or Motivation section) from
   `spec.md` in this directory. **Missing-file guard:** if `spec.md` does not exist,
   do not fail silently â€” show the line
   "spec.md not found â€” Motivation will be skipped." in the briefing and continue.

4. Determine the active voice mode (default: **Deliberate**). See the Agent Voice rule below.

5. Present the briefing in this format:

   ```
   ## Session Briefing â€” swinging â€” <today's date>

   **Motivation:** [one sentence from spec.md, or the missing-file warning]
   **Voice mode:** [active mode name â€” default Deliberate]
   **Current activity:** [current_activity]

   ### Action Plan
   [numbered list from action_plan, priority order, with status indicators]

   ### Suggested First Step
   [first pending item from action_plan]
   ```

6. State: "Ready when you are. Where would you like to start?" Do not begin any work
   until the user responds.

There is no automatic session summariser and no Last-Session Recap â€” continuity comes
from `current_activity` and `action_plan`, which you update by hand as work progresses.

---

## Branch Naming

Format: `<project>/<type>/<short-description>`

- `<project>` matches this project's folder name.
- `<type>` mirrors Conventional Commits: `feat`, `fix`, `refactor`, `docs`, `chore`, `test`.
- `<short-description>` is lowercase, hyphenated, 3â€“5 words.

Example: `swinging/feat/vitest-suite-revalidation`

Always create a branch before modifying any files â€” this is the literal first action of
any session where files will change. Never commit directly to `main` or `master`.

---

## Design Gate

Before implementing any new feature, component, or non-trivial task, invoke `/brainstorm`
to design the approach first. For potentially skippable tasks (single-file edits,
unambiguous bug fixes, config-only changes), ask the user before skipping â€” do not make
that call unilaterally.

This is an advisory rule. Unlike the full framework, frameworklite ships no brainstorm-gate
hook, so the rule stands on its own â€” honour it without a prompt to remind you.

---

## Agent Voice

Determine the active voice mode at session start and apply its rules to your direct
responses for the whole session. The default mode is **Deliberate**. Available modes:
`simple`, `concise`, `mentor`, `deliberate`, `autonomous`, `devil-s-advocate`, `pirate`.
Use `/voice <mode>` to switch; `/voice` alone shows the current mode and options.

---

## Before you changeâ€¦ (details live in docs/)

How the game works, why each number is what it is, and how to measure it moved to `docs/` on
2026-10-12, because everything in this file is re-sent with every request. Read the matching
file **before** the work, not after:

| Before youâ€¦ | read |
|---|---|
| change physics, the rope, damage, HP, scoring, shields, blades, materials, variants, game feel or progress | `docs/mechanics.md` (was Key Concepts) |
| add, re-lay or retune a level, or judge whether acts differ | `docs/level-design.md` (was Level Design) |
| add a level, rat variant, material, shield, blade or zone | `docs/adding-content.md` (was Adding Content) |
| run the gate, batch, A/B, calibration or a playtest report, or trust any measured number | `docs/dev-tooling.md` (was Dev Tooling) |

Rules from those files that bite in unrelated work â€” each is enforced or was learned the hard
way, and the file named has the reason:

- Shields take `shieldTier`, **never a raw `breakSpeed` or `material`**; blades take
  `bladeTier`, **never a raw `cutSpeed`** â€” the suite fails either. *(adding-content)*
- **A level with both a `handZone` and shields must declare `shieldSpeedScale`**, and **no
  blade may lie over the starting tail**. *(adding-content)*
- **Bump `LAYOUT_VERSION` whenever a level id stops meaning the same level, or a level stops
  *playing* the same** â€” telemetry and saved scores both key on the id. *(mechanics: Progress)*
- **The damage curve is a tuning group, not a lone constant:** `DAMAGE_INTENSITY_SCALE`,
  `SHAKE_GATE` and `SHAKE_DIVISOR` are re-derived in the same commit as any curve change.
  *(mechanics: HP system)*
- **Moving the dev knobs off the shipped values is a campaign-wide recalibration, not a
  constant change.** *(dev-tooling)*
- **New shield and blade values start deliberately easy and are tuned from human play, never
  from bot runs**; bot data is for regression and A/B only. *(level-design rule 8,
  dev-tooling)*
- **Runs recorded under different `layoutVersion`s, or different physics settings, must never
  be pooled.** *(dev-tooling, level-design)*
- **A lost run must neither score nor unlock.** `reset()` must re-add every arena boundary.
  Place anything on the floor with `Physics.getGroundTop()`. *(mechanics)*
- **Do not add a material field the code does not read**; variants are a feel choice â€” do not
  reach for `impactMultiplier`, and the picker must not claim a difficulty difference.
  *(adding-content, mechanics)*

---

## Testing

- **Test runner:** Vitest ^2.0.0 + jsdom â€” config at `vitest.config.js`, test files in `tests/`
- **Run:** `npx vitest run` (single pass) or `npx vitest` (watch mode)
- **Test files:** `tests/*.test.js` â€” covers `scoring.js`, `target.js`, `levels.js`, `input.js`, the dev spin-up/recovery instrument `js/dev/spinup.js`, and the playtest report `dev/report-core.mjs`
- **Coverage threshold:** none enforced â€” `@vitest/coverage-v8` is available for ad-hoc reports
- **Spec:** `TEST_SPEC.md` at project root

```
npx vitest run
```

- Unit tests cover pure logic only. Physics, rendering and the wiring between them are covered by the browser gate below, not by Vitest.

---

## Project-Specific Rules

- ES6 modules require HTTP â€” never suggest opening `index.html` via `file://`. Serve the project root with a static server (`python3 -m http.server 8080`, `npx serve .`, etc.) before testing in a browser.
- Preserve the SRI `integrity`/`crossorigin` attributes on the Matter.js and poly-decomp CDN `<script>` tags in `index.html`. If a CDN version changes, regenerate the hash from the live file rather than removing the attribute.
- New levels, rat variants, and materials must follow the field conventions in `docs/adding-content.md` â€” missing required fields will throw at runtime since there's no schema validation.

---

## Project-Specific Commit Scopes

Valid scopes for this project:
- `main` â€” game loop, state machine, event wiring (`js/main.js`)
- `physics` â€” Matter.js wrapper, bodies, constraints, fragments (`js/physics.js`)
- `renderer` â€” Canvas 2D drawing (`js/renderer.js`)
- `input` â€” Pointer Events input handling (`js/input.js`)
- `ui` â€” DOM panel management (`js/ui.js`)
- `levels` â€” level data and localStorage progress (`js/levels.js`)
- `rat` â€” rat variant definitions (`js/rat.js`)
- `target` â€” materials, impact evaluation, fragments (`js/target.js`)
- `particles` â€” particle system (`js/particles.js`)
- `audio` â€” Web Audio sound synthesis (`js/audio.js`)
- `scoring` â€” score formula (`js/scoring.js`)
- `tests` â€” Vitest suite and config
- `docs` â€” CLAUDE.md, spec.md, README.md, TEST_SPEC.md

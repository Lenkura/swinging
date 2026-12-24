# CLAUDE.md — swinging (Rat Smash)
Created: 2026-05-20

<!-- Behavioural rules for Claude in this project (frameworklite).
     Project definition (what/why/scope/success criteria) lives in spec.md, in this
     same directory. Read spec.md directly when you need motivation or scope — this
     template uses NO @ imports, so spec.md is not auto-included.
     To graduate this project to the full framework later, add a line that is exactly
     `@spec.md` below this comment; nothing else needs to change. -->

---

## Tech Stack

| Layer | Technology |
|---|---|
| Language | Vanilla JS — ES6 modules (`"type": "module"`) |
| Rendering | Canvas 2D |
| Physics | Matter.js 0.19.0 via CDN |
| Audio | Web Audio API (built-in, no library) |
| Test framework | Vitest ^2.0.0 + jsdom |
| Build system | None |

---

## Key Files

```
swinging/
├── CLAUDE.md              ← this file (behavioural rules)
├── spec.md                ← project definition (overview, motivation, scope, success criteria)
├── project-state.json     ← session state and action plan
├── history/               ← session transcripts and summaries
├── README.md              ← player-facing instructions (how to run, gameplay, controls)
├── TEST_SPEC.md           ← test specification (behaviours, priorities, edge cases)
├── docs/                  ← mechanics, level design, adding content, dev tooling (read on demand)
├── index.html             ← entry point — canvas, UI panels, CDN script tags (SRI-pinned)
├── css/style.css          ← styling
├── js/
│   ├── main.js            ← game loop, state machine, event wiring
│   ├── physics.js         ← Matter.js wrapper — bodies, constraints, collisions, fragments
│   ├── renderer.js        ← Canvas 2D drawing
│   ├── input.js           ← Pointer Events input — pivot follows pointer
│   ├── ui.js               ← DOM panel management (picker, result, level select)
│   ├── levels.js           ← level data, localStorage progress save/load
│   ├── rat.js              ← rat variant definitions (Brown Rat, Sewer Rat)
│   ├── target.js           ← material definitions, impact evaluation, fragments
│   ├── particles.js        ← particle system
│   ├── audio.js            ← Web Audio sound synthesis
│   ├── scoring.js          ← calcPushScore
│   └── dev/                ← ?dev=1 only; never fetched by a normal player
│       ├── telemetry.js    ← run recording and the summary schema
│       ├── bot.js          ← swing policies + pointer dispatch
│       ├── harness.js      ← window.__ratsmash (state, runBot, seeds, knobs)
│       ├── calibrate.js    ← timed free-swing measurement in an empty arena
│       ├── spinup.js       ← spin-up and hit-recovery measurement (pure)
│       └── settings.js     ← dev knobs' shipped values, describePhysics
├── dev/                    ← Node-side rigs (not served to the game)
│   ├── serve.mjs           ← dependency-free static server + playtest capture
│   ├── report.mjs          ← playtest report CLI (npm run report)
│   ├── report-core.mjs     ← report grouping/formatting (pure)
│   ├── runs/playtests/     ← captured human runs + report.md (gitignored)
│   ├── gate.mjs            ← regression gate (npm run gate)
│   ├── run-batch.mjs       ← batch playtest runner
│   ├── ab.mjs              ← A/B two configs at identical seeds
│   ├── shots.mjs           ← perceptual screenshot capture
│   └── smoke.mjs           ← Playwright platform check
├── history/
│   ├── session-*.md        ← session summaries
│   ├── screenshots/        ← committed perceptual-review images
│   ├── calibration/        ← human-runs-log.csv, the durable telemetry record
│   └── action-plan-archive.json
├── tests/                  ← Vitest test files
├── vitest.config.js
└── package.json
```

---

## Architecture

| File | Responsibility |
|---|---|
| `js/main.js` | Game loop, state machine, event wiring |
| `js/physics.js` | Matter.js wrapper — bodies, constraints, collisions, fragments |
| `js/renderer.js` | Canvas 2D drawing |
| `js/input.js` | Pointer Events input — pivot-follow on `pointermove`/`pointerdown`, mouse and touch unified |
| `js/ui.js` | DOM panel management (picker, result, level select) |
| `js/levels.js` | Level data, localStorage progress save/load |
| `js/rat.js` | Rat variant definitions (Brown Rat, Sewer Rat) |
| `js/target.js` | Material definitions, impact evaluation, crack/fragment generation |
| `js/particles.js` | Particle system |
| `js/audio.js` | Web Audio API sound synthesis — hit, shatter, shield tones |
| `js/scoring.js` | `calcPushScore` |

**State machine** (in `main.js`): `PICKER → READY → SWINGING → IMPACT → RESULT`

**External deps (CDN, no install, SRI-pinned):**
- Matter.js 0.19.0 — physics engine

poly-decomp was listed here until 2026-09-19. It was never used — Matter only calls it from
`Bodies.fromVertices`, which nothing in the game calls — and its cdnjs URL had 404'd on every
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
   `project-state.json` instead — whatever is read here stays in context all session. Only if
   the command fails (a `BRIEFING-SCRIPT:` line), or no such block is in your memory, fall back
   to reading the file, and show the failure in the briefing so it gets fixed (a missing block
   means: re-run `Install-FrameworkLite.ps1`).

3. Read the **Motivation** (first sentence of the Overview or Motivation section) from
   `spec.md` in this directory. **Missing-file guard:** if `spec.md` does not exist,
   do not fail silently — show the line
   "spec.md not found — Motivation will be skipped." in the briefing and continue.

4. Determine the active voice mode (default: **Deliberate**). See the Agent Voice rule below.

5. Present the briefing in this format:

   ```
   ## Session Briefing — swinging — <today's date>

   **Motivation:** [one sentence from spec.md, or the missing-file warning]
   **Voice mode:** [active mode name — default Deliberate]
   **Current activity:** [current_activity]

   ### Action Plan
   [numbered list from action_plan, priority order, with status indicators]

   ### Suggested First Step
   [first pending item from action_plan]
   ```

6. State: "Ready when you are. Where would you like to start?" Do not begin any work
   until the user responds.

There is no automatic session summariser and no Last-Session Recap — continuity comes
from `current_activity` and `action_plan`, which you update by hand as work progresses.

---

## Work-Item Close-Out

After every completed action-plan item, before starting the next — without being asked:

1. Run the test suite and confirm green (see Testing, when this project has one).
2. Commit the work.
3. Update `project-state.json`: set the item's status, and prepend a dated entry to
   `current_activity` (` || `-separated, newest first; keep 2-3, trail the rest to `history/`).
4. State what remains.

There is no automatic session summariser or Last-Session Recap: continuity comes only from
`current_activity` and `action_plan`, so this close-out is what makes a session resumable.

---

## Session Hygiene

- `/clear` between unrelated tasks, and after two failed corrections on one problem.
- Pick model and effort at session start; switching mid-session invalidates the prompt cache.
- `/compact <focus>` only at natural breaks; `/rewind` past a dead end instead of compacting it.
- Exception: a deep single-problem session keeps its history. Why: `docs/claude-md-rationale.md`.

### Compact Instructions

When compacting, keep the active action-plan item, files changed, test status, decisions made
and their reasons, and any unresolved error verbatim.

---

## Branch Naming

Format: `<project>/<type>/<short-description>`

- `<project>` matches this project's folder name.
- `<type>` mirrors Conventional Commits: `feat`, `fix`, `refactor`, `docs`, `chore`, `test`.
- `<short-description>` is lowercase, hyphenated, 3–5 words.

Example: `swinging/feat/vitest-suite-revalidation`

Always create a branch before modifying any files — this is the literal first action of
any session where files will change. Never commit directly to `main` or `master`.

---

## Design Gate

Before implementing any new feature, component, or non-trivial task, invoke `/brainstorm`
to design the approach first. For potentially skippable tasks (single-file edits,
unambiguous bug fixes, config-only changes), ask the user before skipping — do not make
that call unilaterally.

This is an advisory rule. Unlike the full framework, frameworklite ships no brainstorm-gate
hook, so the rule stands on its own — honour it without a prompt to remind you.

---

## Agent Voice

Determine the active voice mode at session start and apply its rules to your direct
responses for the whole session. The default mode is **Deliberate**. Available modes:
`simple`, `concise`, `mentor`, `deliberate`, `autonomous`, `devil-s-advocate`, `pirate`.
Use `/voice <mode>` to switch; `/voice` alone shows the current mode and options.

---

## Before you change… (details live in docs/)

How the game works, why each number is what it is, and how to measure it moved to `docs/` on
2026-10-12, because everything in this file is re-sent with every request. Read the matching
file **before** the work, not after:

| Before you… | read |
|---|---|
| change physics, the rope, damage, HP, scoring, shields, blades, materials, variants, game feel or progress | `docs/mechanics.md` (was Key Concepts) |
| add, re-lay or retune a level, or judge whether acts differ | `docs/level-design.md` (was Level Design) |
| add a level, rat variant, material, shield, blade or zone | `docs/adding-content.md` (was Adding Content) |
| run the gate, batch, A/B, calibration or a playtest report, or trust any measured number | `docs/dev-tooling.md` (was Dev Tooling) |

Rules from those files that bite in unrelated work — each is enforced or was learned the hard
way, and the file named has the reason:

- Shields take `shieldTier`, **never a raw `breakSpeed` or `material`**; blades take
  `bladeTier`, **never a raw `cutSpeed`** — the suite fails either. *(adding-content)*
- **A level with both a `handZone` and shields must declare `shieldSpeedScale`**, and **no
  blade may lie over the starting tail**. *(adding-content)*
- **Bump `LAYOUT_VERSION` whenever a level id stops meaning the same level, or a level stops
  *playing* the same** — telemetry keys on the id. Saved scores key per level: also bump that
  level's `version`, or `RULES_VERSION` for a game-wide change. *(mechanics: Progress)*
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
- **Do not add a material field the code does not read**; variants are a feel choice — do not
  reach for `impactMultiplier`, and the picker must not claim a difficulty difference.
  *(adding-content, mechanics)*

---

## Testing

- **Test runner:** Vitest ^2.0.0 + jsdom — config at `vitest.config.js`, test files in `tests/`
- **Run:** `npx vitest run` (single pass) or `npx vitest` (watch mode)
- **Test files:** `tests/*.test.js` — covers `scoring.js`, `target.js`, `levels.js`, `input.js`, the dev spin-up/recovery instrument `js/dev/spinup.js`, and the playtest report `dev/report-core.mjs`
- **Coverage threshold:** none enforced — `@vitest/coverage-v8` is available for ad-hoc reports
- **Spec:** `TEST_SPEC.md` at project root

```
npx vitest run
```

- Unit tests cover pure logic only. Physics, rendering and the wiring between them are covered by the browser gate below, not by Vitest.

---

## Project-Specific Rules

- ES6 modules require HTTP — never suggest opening `index.html` via `file://`. Serve the project root with a static server (`python3 -m http.server 8080`, `npx serve .`, etc.) before testing in a browser.
- Preserve the SRI `integrity`/`crossorigin` attributes on the Matter.js and poly-decomp CDN `<script>` tags in `index.html`. If a CDN version changes, regenerate the hash from the live file rather than removing the attribute.
- New levels, rat variants, and materials must follow the field conventions in `docs/adding-content.md` — missing required fields will throw at runtime since there's no schema validation.

---

## Project-Specific Commit Scopes

Valid scopes for this project:
- `main` — game loop, state machine, event wiring (`js/main.js`)
- `physics` — Matter.js wrapper, bodies, constraints, fragments (`js/physics.js`)
- `renderer` — Canvas 2D drawing (`js/renderer.js`)
- `input` — Pointer Events input handling (`js/input.js`)
- `ui` — DOM panel management (`js/ui.js`)
- `levels` — level data and localStorage progress (`js/levels.js`)
- `rat` — rat variant definitions (`js/rat.js`)
- `target` — materials, impact evaluation, fragments (`js/target.js`)
- `particles` — particle system (`js/particles.js`)
- `audio` — Web Audio sound synthesis (`js/audio.js`)
- `scoring` — score formula (`js/scoring.js`)
- `tests` — Vitest suite and config
- `docs` — CLAUDE.md, spec.md, README.md, TEST_SPEC.md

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
| Dev tooling | Node.js (dev server, report, rigs) + Playwright (gate, batch, A/B, shots) — `npm install` |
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
│   ├── theme.js           ← the look: style rules, per-act palettes, floor and backdrop painters, material looks, HUD and menu palette (presentation only)
│   ├── input.js           ← Pointer Events input — pivot follows pointer
│   ├── ui.js               ← DOM panel management (picker, result, level select)
│   ├── levels.js           ← level data, localStorage progress save/load
│   ├── rat.js              ← rat variant definitions (Brown Rat, Sewer Rat)
│   ├── target.js           ← materials, damage curve, shield/blade tiers, crack/fragment shapes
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
│   └── action-plan-archive.json  ← the live archive (the .md is a frozen 2026-07-03 table)
├── tests/                  ← Vitest test files
├── vitest.config.js
└── package.json
```

---

## Architecture

Each file's job is in the Key Files tree above. `js/input.js` unifies mouse and touch through
Pointer Events; `js/audio.js` synthesises hit, shatter, shield, blade-graze and swing-whoosh sounds.

**State machine** (in `main.js`): `PICKER → READY → SWINGING → IMPACT → RESULT`

**External deps (CDN, no install, SRI-pinned):**
- Matter.js 0.19.0 — physics engine

poly-decomp was removed on 2026-09-19 (task 100): its cdnjs URL 404'd on every load, and Matter
needs it only for CONCAVE `Bodies.fromVertices` shapes - the wedge target is convex on purpose.
If concave bodies are ever needed, add it back from a CDN that serves it, with a fresh SRI hash.
The gate fails on any resource that does not load.

---

## Session Briefing

At the start of every session in this project directory, before doing any work:

1. **Skip flag:** if the user's first message contains `--skip`, go straight to their request.

2. Get `current_activity`, `action_plan`, and `open_questions` by running the
   **session-briefing command** from the "frameworklite on this machine" block in your user
   memory (the installer writes it with this machine's literal path). Run it with the
   PowerShell tool, from this directory, exactly as written there, with no arguments added and
   no `$env:` substituted in: the tool refuses commands containing `$env:`, so any rewrite
   brings back a permission prompt.

   It prints at most 15 workable items (in-progress first, with a count of the rest), one
   `blocked (N)` line of reasons, one `on hold (N)` line of ids, the 5 most recently finished
   items and the open questions, so the briefing costs the same however large the file grows;
   show any `WARNING:` or `INSTALL:` line it prints. Do **not** Read `project-state.json`
   instead — whatever is read here stays in context all session. Only if the command fails (a
   `BRIEFING-SCRIPT:` line), or no such block is in your memory, fall back to reading the file
   and show the failure so it gets fixed (a missing block means: re-run `Install-FrameworkLite.ps1`).

3. Read the **Motivation** (first sentence of Overview or Motivation) from `spec.md`. If it
   is missing, show "spec.md not found — Motivation will be skipped." and continue.

4. Determine the active voice mode (default: **Deliberate**). See the Agent Voice rule below.

5. Present the briefing in this format:

   ```
   ## Session Briefing — swinging — <today's date>

   **Motivation:** [one sentence from spec.md, or the missing-file warning]
   **Voice mode:** [active mode name — default Deliberate]
   **Current activity:** [the newest entries of current_activity, as the command prints them]

   ### Action Plan
   [numbered list from action_plan, in id order, with status indicators]

   [Open question blocking [task]: [question] — only if one blocks the suggested step]

   ### Suggested First Step
   [first outstanding item from action_plan — in_progress before pending]
   ```

   List items in **id order**, annotating priority rather than sorting by it; "outstanding"
   means `in_progress` before `pending`, never a blocked or on-hold item; show an open question
   only if it **blocks** the suggested step. Why: `docs/claude-md-rationale.md`, Session briefing.

6. State: "Ready when you are. Where would you like to start?" Then wait for the user.

---

## Work-Item Close-Out

After every completed action-plan item, before starting the next — without being asked:

1. Run the test suite and confirm green (see Testing, when this project has one).
2. Update `project-state.json`: the item `in_progress` until its branch merges, what was done as
   a dated line in its `notes`, and a dated `current_activity` entry of only the next step, what
   is unverified and what is blocked (` || `-separated, newest first; keep 2-3: the briefing flags more).
3. Commit the work **and** that update together - one commit, not a work and a state commit.
4. State what remains.

`/finish-branch` marks items `completed` on the branch before the merge (`completed` = on main)
and checks it. Closed any other way: fetch, `git merge-base --is-ancestor <fix commit> origin/main` exits 0.

No session summariser runs: this close-out is the only thing that makes a session resumable.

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
- Preserve the SRI `integrity`/`crossorigin` attributes on the Matter.js CDN `<script>` tag in `index.html`. If a CDN version changes, regenerate the hash from the live file rather than removing the attribute.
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

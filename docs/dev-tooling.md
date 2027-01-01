<!-- Moved verbatim from CLAUDE.md on 2026-10-12 to keep CLAUDE.md small (it is re-sent with every request).
     Cross-references in the text still use the old section names: Key Concepts = docs/mechanics.md,
     Level Design = docs/level-design.md, Adding Content = docs/adding-content.md, Dev Tooling = docs/dev-tooling.md. -->

## Dev Tooling — Playtest Bot & Telemetry

A `?dev=1`-gated instrumentation layer inside the game, plus Playwright rigs
outside it. All of it is dev-only: without the flag no `js/dev/*` file is ever
fetched, and no dev global is defined.

### Entry points

| Command | What it does |
|---|---|
| `npm run gate` | Regression gate — seven seeded fixed-timestep cases (L1 both rats, L4, L7, L8, L11, L12), asserting positive invariants, plus a narrow-window check that the picker, the mute button and every level hint fit on phone-sized screens (task 272). Exits 0/1. ~2.5 min. Cases whose clear is the point (L1 both rats, L8's shield break, L12's blade rule) must end; **`clearOptional` cases** (L11 bumper, L7 zone, since 2026-10-12; L4 moving target, task 237) assert the mechanic on either outcome — hits land, no errors, the yank registers, and for L7 the hand never leaves the zone (`runBot`'s `trackZone`) — because whether a tapping bot clears them is luck: a feedback constant like the shake gate changes the bot's whole trajectory through hit-stop. |
| `npm run batch -- --runs 20` | Batch playtest — N seeded bot games in parallel headless contexts, aggregated. Results to `dev/runs/<timestamp>/` (gitignored). ~1.5s/run. |
| `npm run shots` | Perceptual capture — drives to each damage state and the shatter, writing PNGs to `history/screenshots/` (committed). Once the rat shatters the sim slows to 1/240 s steps, then 1/120 s for the fall, and both shatter frames are timed in simulated seconds, so the giblets are caught before the result panel. Do not slow it further: giblets fade over 4 s of wall time. `--scene ready --levels 1,3` gives one ready frame per level; `--scene sheet` a 4× close-up of each variant at each damage state and of the giblets, drawn by the game's own painters (`Renderer.paintRatSheet`); `--scene hud` the HUD at four values, every hit label, the grab hint and the hand marker, one image per act (`Renderer.paintHudSheet`); `--scene menus` every panel at desktop and two phone sizes, results raised through the real `showResult`. All but the shatter scene refuse a folder that already holds PNGs. |
| `npm run serve` | Static server on :8080. Play at `/?dev=1` to record your own runs — each finished run is **captured automatically** to `dev/runs/playtests/<date>.jsonl` and `report.md` there is rewritten. |
| `npm run report` | Playtest report over every captured run (or `node dev/report.mjs <export.json>`), grouped by source × layout × variant × **physics settings** × level. |
| `node dev/ab.mjs` | A/B two physics configurations at identical seeds on one page — how the rope was measured against the old constraint. |
| `node dev/smoke.mjs` | Platform check — confirms Playwright still drives the game on this machine. |
| `/?dev=1&calibrate` | Timed free-swing measurement, both variants — the only source of real human speed data. You pick the tail up yourself and the clock starts at the grab. Reports **spin-up**: swings and seconds to 50 / 100 / 200 / 400 px/step (`js/dev/spinup.js`), and records `heft`/`drag` with the run. Combine with the knobs: `?dev=1&calibrate&heft=5&drag=0.5`. |

`--headed` on the gate or batch shows the browser; `--help` on the batch lists
its options. `node dev/ab.mjs` A/Bs two physics configurations at identical
seeds on one page — it is how the rope was measured against the old constraint.

### Dev-only URL knobs

All default to shipped behaviour; they exist for tuning and A/B, not for play.

| Param | Default | Effect |
|---|---|---|
| `rope=N` | 10 | Rope segment count; `0` restores the pre-rope single constraint |
| `handcap=N` | **6000** | Max px **per second** the hand may travel toward the pointer; `0` = none. Beyond it the hand glides after the pointer, so a flick becomes a sweep and off-canvas re-entry becomes a glide. **Shipped at 6000** since 2026-10-05 (`LAYOUT_VERSION` 6), the player's pick by feel over 4000 and 2500; it cuts level peaks ~286 → ~178 and barely slows spin-up. Replaced the per-frame `hand=N`, whose meaning changed with the screen: on a 165 Hz display it allowed a third of the speed it did at 60 Hz |
| `subs=N` | 1 | Physics sub-steps per frame, capped at 8 (a huge value froze the tab) |
| `segcap=N` | 0 | Max px a rope segment may move per sub-step; `0` = unclamped |
| `ccd=0` | on | Disables the rope's swept collision |
| `heft=N` | **25** | The rat's mass multiplier against a tail that stays at 5% of base mass. **Absolute**: 25 is shipped (the heavy feel), `heft=1` is the pre-2026-09-27 light rat |
| `drag=N` | 1 | Multiplies the rat's `frictionAir`, which already carries the heavy feel's ×1.5; `0` = no air drag |
| `taut=N` | **1.25** | Maximum tail length: no rope link may exceed rest × N (`enforceTautRope` in `physics.js`). A taut last link tugs the rat along, giving it the tail's velocity. **Shipped on**; `taut=0` turns it off, for A/B only |
| `tautvel=frame` | **physical** | How a clamped tail segment keeps its move as velocity. **Shipped `physical`** since layout 12 (2026-12-25, task 239): the 60 Hz share at every frame rate. `frame` is the old behaviour, for A/B only: a frame-rate-dependent share (1x at 60 Hz, 0.36x at 165 Hz, 2x at 30 fps) |
| `calibrate` | off | Timed free-swing measurement in an empty arena |

`subs` and `segcap` (and the hand limit's per-frame predecessor) were explored as
fixes for rope tunneling and are **not** the fix — see the 2026-09-11 decision entry.
They remain because they are useful tuning levers. The hand limit came back on
2026-09-28 for a different reason: the heavy feel's two snaps (see `handcap`).

**Slower spin-up was explored on 2026-10-03 and dropped** — the player wanted the same top
speed with more effort to reach 50/100 px/step, and every lever traded something away:
`handcap` cost top speed (calibration peak 273 → 146 at 6000), a looser `taut` (1.5/2.0)
felt floaty, and a partial tug (`tug`, handing the hand's pull over across N ms; removed)
crippled the swing — peak 178 → 40–72 and 100 px/step never reached, because the tug is
the swing's main drive, not only a flick's. Don't re-run any of the three for this goal.

`heft` was built to answer "should the rat feel heavier?" by letting a player feel it
before anything was recalibrated around it — and it did: heft 25 (with drag 1.5 and
taut 1.25) became the game on 2026-09-27 (see **The heavy feel**). Bot runs on the old
light rat, 12 seeded runs per setting, for scale:

| heft | peak speed | median | hits | clear |
|---|---|---|---|---|
| 1 (the old game) | 174 | 61 | 3 | 2.4 s |
| 2 | 130 | 47 | 4 | 3.3 s |
| 3 | 109 | 46 | 4 | 3.3 s |
| 5 | 85 | 37 | 5 | 5.9 s |

(The peak column is the weakest number here: a bot's peak is dominated by its opening
move — see Things to know.)

**Moving the knobs off the shipped values is a campaign-wide recalibration, not a
constant change.** Damage goes as speed³, and the shield tiers, the blade cut speeds,
`parHits` and the speed meter's `pushMaxSpeed` are all keyed to the speeds the current
build produces. Halving swing speed is the movement-zone breakage again — the one that
made a shield tier unbreakable twice — but campaign-wide. The 2026-09-27 recalibration
is the worked example: `project-state.json` tasks 202–206.

### Recording your own runs

`npm run serve` and open `/?dev=1` (plus any knobs, e.g. `&heft=25&drag=1.5&taut=1.25`).
Every completed level prints a summary to the console, stores the full document
in `localStorage` (`yoyo_dev_runs`, last 100 runs and at most 1.5 M characters, oldest
dropped first - it shares the quota with `yoyo_progress`, so an unbounded store could
make the player's own save fail)
**and is posted to the dev server**, which appends it to
`dev/runs/playtests/<date>.jsonl` and rewrites `dev/runs/playtests/report.md`.
Nothing to export: at the end of a session, read `report.md`. The folder is
gitignored by choice — machine-local, so a cleanup loses it; copy anything worth
keeping into `history/calibration/human-runs-log.csv`. Every row there carries
`layout_version` and `physics` (the run's `layoutVersion` and its
`describePhysics` label), so rows from different layouts or settings are never
pooled by accident. The rows before 2026-12-24 all date from 2026-09-07 to
09-17: layout 1, recorded before runs stored their settings (`settings unknown`),
so they say nothing about any level or tuning since. The next rows are the 54
layout-12 runs of 2026-12-26 (heavy rat, `shipped`), the evidence for task 244's
retune, then the 133 layout-13 runs of the same day (heavy, `shipped`) that
confirmed it (task 253); layouts 2-11 were never copied in.

- **Only a person's runs touch your progress.** A run the harness starts with any
  source but `calibration` (a bot, the gate, batch, A/B, shots, a console call)
  records telemetry but never writes `yoyo_progress`, so testing on your own
  browser cannot raise your scores or unlocks.
- **Ceilings are counted, not silent.** A run keeps at most 5000 hit records, 10
  minutes of the 20 Hz series, 250 grazes per blade and 200 captured errors
  (`summary.errors` stays the full count).
  Anything past a ceiling is counted in `summary.dropped` (`hits`, `series`,
  `grazes`), which is absent when nothing was dropped. A run the capture route
  refuses (400, 413, 500) logs a console warning; it is still in `localStorage`.
- **Capture is on only for `npm run serve`.** The gate, batch and A/B rigs start
  the same server with capture off — their runs are accepted and discarded, so bot
  runs can never land in a human playtest. Served any other way (`python -m
  http.server`), the post just fails and the run is still in `localStorage`;
  `__ratsmashTelemetry.exportRuns()` downloads those, and `node dev/report.mjs
  <file>` reports on them. Pass the captures alongside an export and any run found
  in both is counted once.
- **The dev server answers only `127.0.0.1:<port>` and `localhost:<port>`** (a
  DNS-rebinding guard), never serves a dot path (`.git`, `.gitignore`), and takes a
  capture only as `application/json` from its own origin (since 2026-12-24). Open
  it by one of those two names. If a stored run breaks the report, captures still
  save but the console says `REPORT NOT UPDATED` until the bad line is removed.
- A run is only recorded end-to-end if you reach the result screen — abandoning
  to the level select discards it.
- **Schema 2 (2026-09-26)** adds, per run: `physics` (every dev knob's value),
  and in the summary `stretch` (tail length ÷ rest at draw time), `tugs` (the
  `taut` pass — steps checked, tugs, velocity removed), `spinUp` (from the grab
  to 50/100/200/400 px/step) and `recovery`. Bot spin-up is meaningless — the bot
  auto-grabs and its first move teleports the hand.
- **Schema 3 (same day)** re-defined `recovery`: seconds from each damaging hit
  back up to 50 and to 100 px/step, timed from the **low point in the 0.5 s after
  the hit** (0 = speed never fell below the mark). The killing hit is excluded
  and counted as `final`; a hit that never got back is counted as `never`, not
  dropped. Schema 2 read "first frame after the hit is still fast" as "no cost",
  but the rat carries its approach speed on the contact frame and loses it over
  the next few, so it scored all 60 hits of the first playtest 0 when 52 had
  fallen below 50. **Schema-2 recovery values are wrong**; the report skips them.

**Filter by settings, as well as by `layoutVersion`, before comparing anything.**
A heft-25 run and a shipped run of the same level are different experiments.
A schema-1 run recorded no settings — treat it as *unknown*, never as shipped
(`heft` existed from 2026-09-22). The report does both.

**Filter by `layoutVersion` before grouping by level.** Every run document
carries it (`LAYOUT_VERSION` in `levels.js`); a run without the field is layout
1, the nine-level campaign. Level ids are reused across re-lays, so "L4" in
layout 1 (Low Ceiling) and "L4" in layout 2 (Drifter) are different levels, and
an export that spans the change holds both. Grouping by `level` alone pools them
silently and measures neither.

### Layout

| File | Responsibility |
|---|---|
| `js/dev/telemetry.js` | Run recording and the summary schema. Reads state, never writes it. |
| `js/dev/bot.js` | Swing policies (`pump`, `sweep`) and pointer dispatch. |
| `js/dev/harness.js` | `window.__ratsmash` — state, `beginRun`, `runBot`, `setSeed`, `setFixedDt`, rope knobs. |
| `js/dev/calibrate.js` | Free-swing calibration mode and its on-screen readout. |
| `js/dev/spinup.js` | Pure spin-up and hit-recovery measurement, shared by calibration and run telemetry. |
| `js/dev/settings.js` | The dev knobs' shipped values and `describePhysics` — one definition for telemetry and the report. |
| `dev/serve.mjs` | Dependency-free static server (correct ES-module MIME types); in standalone mode, the `/__telemetry` capture route. |
| `dev/report-core.mjs`, `dev/report.mjs` | Pure playtest grouping/formatting, and its CLI (`npm run report`). |
| `dev/gate.mjs`, `dev/run-batch.mjs`, `dev/ab.mjs`, `dev/shots.mjs`, `dev/smoke.mjs` | The Node-side rigs (Playwright, `npm install`). `ab.mjs` and `smoke.mjs` have no npm script: run them with `node`. |
| `dev/rate-probe.mjs` | Frame-rate probe (task 239): 12 hand paths defined in seconds at 1/60 s and 1/165 s, paired, with a verdict; `--target off` removes contacts. Run with `node`. One path moves ~2x with its start - read the paired verdict, never one path. |
| `dev/pace-probe.mjs` | Pace probe (task 176): plays gate cases on a normal and a CPU-throttled page and checks they match frame for frame; `--history` runs the gate's earlier cases first. Run with `node`; exits 1 on any difference. |

`main.js` holds the seam: the dev flag, a dynamic import, no-op telemetry call
sites, and an `initDev({...})` at the bottom that **injects** its module-scope
internals into the harness rather than leaking them onto `window`.

### Things to know before trusting a number

- **A bot's swing profile is not a human's.** Bot data is valid for regression
  detection and for A/B-ing one constant against another. Absolute calibration
  — `DAMAGE_SCALE`, `pushMaxSpeed`, the speed meter — must rest on human-run
  telemetry. Calibrating on bot swings would repeat the mistake that produced
  the 30–40-hit Level 1.
- **Real frame timing makes runs diverge**, even on the same seed, because
  physics steps on the real `dt`. Pass `--fixed-dt` (or `fixedDt: 1/60`) for
  exact reproducibility, at the cost of no longer measuring real-time
  behaviour. The gate uses fixed dt; the batch defaults to real.
- **At fixed dt, nothing that steers a run may read the wall clock.** `runBot`
  timed its yanks (`yankEvery`) and the policy's `t` by `performance.now()` until
  2026-12-26 (task 176), so the frame a yank landed on followed how fast the page
  ran: the gate's L12 seed 7 case yanked a frame earlier after the earlier cases
  and flipped FAILED → SHATTER, moving the gate between 145 and 151 checks (the 6
  shatter-only checks). Both now read the bot's clock, the sum of its frame steps.
  Only the run deadline stays on the wall. `node dev/pace-probe.mjs` (the
  `pace-probe` instrument) guards it: the same case at normal speed and
  CPU-throttled must match frame for frame. A run that ends by timing out (the
  gate's L11 case can) still depends on machine speed - read it as a timeout, not
  a result.
- **The gate asserts positive invariants, not the absence of crashes.** Stubbing
  out target spawning throws no error at all and still fails 9 checks — a
  crash-only smoke run would pass it.
- **Bounds in the gate are deliberately wide.** It catches regressions; it does
  not enforce balance. Tightening them into balance assertions would make every
  intentional tuning change look like a failure.
- **Screenshots go to `history/screenshots/`, committed.** An earlier set was
  written to a session temp directory and lost.
- **Top speed here is mostly hand speed, so no bot measures spin-up.** At heft 1 the
  rat locks onto a circling hand within ~1 s and its speed tracks the hand's; a
  pendulum-style pump that respects a hand speed limit never gets past ~16 px/step.
  Spin-up is how long the rat lags the hand, and a fixed-rhythm bot that cannot adapt
  to a heavy rat measures its own rigidity instead. A free-swing bot rig was built for
  this and dropped (2026-09-25); spin-up comes from calibration runs by a person.
- **Calibration runs before 2026-09-25 auto-grabbed the tail**, so the first mouse
  move teleported the hand from the tail tip to the cursor — measured 95–129 px/step
  in the first 0.3 s of a heft-5 run. Their `peakSpeed` is retired rather than
  audited: `pushMaxSpeed` was re-measured at the heavy feel with the hand limit on
  2026-10-08 (task 206).
- **A bot's opening move used to teleport the hand, and its peak speed still says
  little.** `beginRun` auto-grabs at the tail tip and the policy's first target is far
  away, so the first pointer move jumped hundreds of px. With the taut tail that jump
  dragged the tail through L12's blade at 413 px/step on frame 1. `runBot` now glides
  the hand (`openingGlide`, 24 px/frame) until it first reaches its target; `0`
  restores the old jump. Bot runs from before 2026-09-27 are not comparable with
  later ones. And a bot's **peak** was that opening jump in every configuration
  measured — prefer p50 speed, hits and clear time when comparing bot runs.
- **`?variant=` is read only by calibration mode.** In level play the rat comes from
  the picker; `&variant=heavy` in the URL is silently ignored. A whole playtest was
  played on the standard rat that way (2026-09-27).

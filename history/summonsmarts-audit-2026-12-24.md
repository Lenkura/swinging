## /summonsmarts Audit — swinging — 2026-12-24 — at b97f2ad

**Deployed:** not recorded (no tags)
**Files reviewed:** 60 (git manifest; 62 excluded). Stage 2 deep pass on 6 approved slices.
**Agents run:** stage 1: solution-architect, release-readiness, design-reviewer, accessibility-reviewer, future-maintainer, motivation-alignment, project-auditor, test-reviewer, minimalist, documentation-reviewer. Stage 2: skeptic, operator, efficiency-checker, security-compliance, code-reviewer, downstream-tracer, limits-auditor.
**Baseline:** none (first audit). Every finding is New.
**Dropped at verification:** 3
- limits-auditor: "every speed threshold is in px per step, so a 60 Hz player sees blades cut at a third of the speed." Refuted. Matter 0.19 normalises `body.velocity` to a 16.67 ms base step (`Body.updateVelocities`, matter.js 0.19.0, lines 2370-2380 of the CDN file), so the thresholds do not depend on refresh rate.
- skeptic: "bumper telemetry is inflated by contacts outside a swing." Refuted. `js/main.js:389-392` returns unless `gameState === 'SWINGING'`.
- minimalist cut 2 (delete `getFragmentVerts` / `RECT_FRAGMENTS_*`). Does not hold: pinned by `tests/target.test.js:11-45`.
**Coverage gaps:**
- minimalist, documentation-reviewer, motivation-alignment each claimed 35/35 files but used 52-60K tokens, under the 130K floor for ~520 KB. Their coverage is unverified.
- security-compliance did not run in stage 1 (no route or handler files matched). It ran in stage 2 on the dev server slice.
**Checks:** 1 run, 0 failed. `npx vitest run` exited 0: 6 files, 200/200 tests.
**Policies:** web-app-security.md. Mostly N/A, because there is no backend. Requirements 5 and 8 are not met for the dev server (Low). Requirement 15 is partly met.
**Saved:** this file. Raw agent outputs are in `history/summonsmarts-audit-2026-12-24-raw/`, which is scratch: delete it when done and do not commit it.

| Tier | Groups | New | Known |
|---|---|---|---|
| Blocker | 0 | 0 | 0 |
| High | 4 | 9 | 0 |
| Medium | 7 | 40 | 0 |
| Low | 2 | 23 | 0 |
| **Total** | **13** | **72** | **0** |

**Against the baseline:** first audit, nothing to compare.

**Go-live:** GO WITH RISKS. There are no Blockers. The top risk is player-facing: on a 1366×768 screen the level select runs off the top and bottom of the window, and it cannot scroll (Group 1).

**Before you deploy, check by hand:**
1. Level select on a real 1366×768 laptop and on a phone in landscape. Can every card from L1 to L16 be clicked? Headless measurement says it cannot.
2. Browser zoom at 200%. Does any UI text actually get bigger? (`main.js:65-70` scales the UI back down.)
3. Block cdnjs in DevTools and reload. What does a player see when Matter.js fails to load?
4. Dev server, cross-origin write: from a page on another origin, POST `text/plain` to `http://127.0.0.1:<port>/__telemetry`. Does the run land in `dev/runs/playtests/`?
5. Dev server, Host check: `curl -H "Host: evil.example" http://127.0.0.1:<port>/.gitignore`. Is it served?
6. Captures: count `"source":"calibration"` lines with `"outcome":"SHATTER"`. Those are human runs mislabelled by the sticky source.
7. Captures: find runs with rope 0 whose `summary.tugs.checks > 0`. Those carry stale tug stats.
8. Was a `.json` export ever passed to `npm run report` together with the `.jsonl` captures? If so, those runs were counted twice.
9. The player's own browser: has `yoyo_progress` been raised by bot or console runs on the same origin?
10. Group existing captures by `summary.frameMs.p50` and compare cut and shield-break rates. This is the runtime check on the `physics.js:599` setVelocity finding.
11. Fill `yoyo_dev_runs` with large runs near the cap, then win a level. Does the progress save persist?
12. Is the game hosted anywhere public? If so, every LAYOUT_VERSION bump wipes real players' high scores.

**Candidates for the action plan** (all new):
1. Make the level select fit the screen, with a denser grid or a scrolling list inside the 620 px container.
   context: `#level-select` measures 1005 px tall. At 1366×768 the last row ends at y=857 and the first starts at y=−6. See `css/style.css:253-267` and `body{overflow:hidden}`.
2. Detect blade cuts from each segment's speed before the sweeps zero it.
   context: `js/physics.js:674` calls `detectBladeCuts` after `sweepRopeSegments`/`resolveRopeLinks`, and those set velocity to 0 at `:453` and `:495-496`.
3. Make the velocity the taut clamp keeps independent of frame rate.
   context: `js/physics.js:599` adds a sub-step displacement to Matter's velocity, which is normalised to 16.67 ms. The fix is to scale the displacement by `_baseDelta / deltaTime`, which matches matter.js 0.19's `setVelocity`.
4. Stop telemetry mislabelling and miscounting runs.
   context: reset `devSource`/`devSeed` on the UI start path (`main.js:25-26, 776-777`); zero `tautChecks`/`tautTugs` in `reset()` (`physics.js:951-952`); de-duplicate in `dev/report.mjs:39-45`; change `>` to `>=` in `dev/gate.mjs:334`.
5. Harden `dev/serve.mjs`.
   context: decode inside the try and answer 400 (`:102`); add Origin, Content-Type and Host checks (`:55-79`, `:101-121`); keep a report rebuild failure from failing every later capture (`:34-42`).
6. Add level-data integrity tests and `loadProgress` sanitising tests.
   context: test-reviewer found no checks for id uniqueness or for material and spikeDir resolution, required fields are checked on L1 only, and the sanitising branches in `js/levels.js:717-750` are untested.
7. Bring spec.md, docs and docstrings back in line with the code.
   context: spec says 9 levels / 3 acts, the code has 16 / 4. The `spawnBlades` doc at `physics.js:1167-1171` is wrong, `mechanics.md` gives the cap as 0.40 where the code has 0.50, and documentation-reviewer listed 30 mismatches.
8. Decide whether saved scores should key per level and not on the global LAYOUT_VERSION.
   context: any retune of one level wipes every high score, and unlocks survive a reorder. See future-maintainer and skeptic.

**Below the line** (unfiled Medium, by lens): operator 4, skeptic 2, code-reviewer 1, future-maintainer 3, accessibility-reviewer 6, design-reviewer 2, release-readiness 2, project-auditor 4, solution-architect 2, test-reviewer 2.

---

**Groups:**
  1. High — Level select does not fit common screens — 2 findings
  2. High — Blade-cut rule weakened by velocity handling — 2 findings
  3. High — Downstream effects: telemetry mislabelled or miscounted — 4 findings
  4. High — Dev server crashes on a malformed URL — 1 finding
  5. Medium — Dev server hardening — 5 findings
  6. Medium — Gameplay rule edges and silent drops — 6 findings
  7. Medium — LAYOUT_VERSION and duplicated "shipped" definitions — 5 findings
  8. Medium — Spec, docs and docstrings contradict the code — 6 findings
  9. Medium — Missing tests for level data and progress loading — 4 findings
  10. Medium — Accessibility and UI consistency — 8 findings
  11. Medium — Release, repo and calibration-record hygiene — 6 findings
  12. Low — Boundary limits, efficiency and hardening notes — 14 findings
  13. Low — Simplification cuts (net about −300 lines) — 9 findings

---

### Group 1 — Level select does not fit common screens [Tier: High]
(2 findings)

1. **[BLOCKS]** design-reviewer
   `#level-select` has no max-height or overflow. With 16 cards in 3 columns it measures 1005 px, inside a 620 px container on a page with `overflow:hidden`. Headless Chromium at 1366×768 puts the panel at y −118 to 886, with the last card row ending at 857. At 1100×620 the panel runs from −192 to 812. Cards fall off the top and the bottom and cannot be reached.
   evidence: `css/style.css:253-267`; measured with Playwright (probe in the session scratch folder)
   → Cap the panel at the container height and scroll the grid inside it, or lay the cards out 5–6 per row.
2. **[BARRIER]** accessibility-reviewer
   All DOM UI sits in a container scaled by `min(innerWidth/1100, innerHeight/620, 1)`, with `body overflow:hidden`. Browser zoom shrinks `innerWidth`, so the scale drops by the same factor and text never gets bigger. Reflow at 320 px is impossible (WCAG 1.4.4, 1.4.10).
   evidence: `js/main.js:65-70` (verified)
   → Scale only the canvas, and let the DOM panels lay out in CSS pixels with their own responsive rules.

### Group 2 — Blade-cut rule weakened by velocity handling [Tier: High]
(2 findings)

1. **[SHOULD FIX]** code-reviewer
   `detectBladeCuts(prev)` runs after the rope sweeps, which rewind a segment that hit a target or bumper and set its velocity to 0. A fast whip through a blade into an obstacle within one sub-step is then judged at speed 0: it records a graze with `speed: 0`, not a cut. The only fail state is skipped, and the cutSpeed calibration data is polluted.
   evidence: `js/physics.js:674`, `:452-453`, `:495-496`, `:342` (verified). Whether a current layout puts a blade that close to an obstacle is unchecked.
   → Record each segment's speed before the sweeps and pass it to `fastEnoughToCut`.
2. **[SHOULD FIX]** code-reviewer
   The taut clamp adds the clamp displacement `mx,my` (one sub-step's movement) straight to `seg.velocity`. Matter 0.19 velocity is normalised to 16.67 ms, and `setVelocity` multiplies by `deltaTime/_baseDelta`. On a 144–165 Hz display the momentum kept is about 2.4–2.75× too small; at 30 fps it is 2× too large. `fastEnoughToCut` reads this velocity, and taut ships at 1.25.
   evidence: `js/physics.js:597-599` (verified); matter.js 0.19.0 `Body.setVelocity` (CDN file, lines 2118-2124)
   → Add `mx * _baseDelta/deltaTime`, or rebuild velocity from `positionPrev`. Check with hand-check 10.

### Group 3 — Downstream effects: telemetry mislabelled or miscounted [Tier: High]
(4 findings)

1. **[MISMATCH]** downstream-tracer
   `devSource`/`devSeed` are set by `harness.beginRun` and never put back. After a `?calibrate` run or a console `runBot`, every later human run on that page is captured as 'calibration' or 'bot' with a stale seed. The report then files those runs outside the human tables and pools them with another experiment, which breaks the never-pool rule.
   evidence: `js/main.js:25-26, 520, 776-777` (verified)
   → Reset to `'human'`/`null` on the UI start paths (level select, Retry, Next) or after `endRun`.
2. **[MISMATCH]** downstream-tracer
   `tautChecks`/`tautTugs` are zeroed only in `anchorRope`, never in `reset()`. A rope=0 run after a rope run reports the earlier run's tug stats in `summary.tugs` and in the report's tug % column.
   evidence: `js/physics.js:752-753, 951-952` (verified)
   → Zero both in `reset()`.
3. **[MISMATCH]** downstream-tracer
   `npm run report` takes `.json` exports and `.jsonl` captures in any mix and never de-duplicates. Every run is both stored locally and POSTed, so mixing them counts those runs twice and skews medians and the "(few)" flags.
   evidence: `dev/report.mjs:39-45` (verified); `js/dev/telemetry.js:296-297`
   → De-duplicate on `startedAt` + `source` + `level` in `parseRuns` or in the CLI.
4. **[MISMATCH]** downstream-tracer
   The gate asserts `speed > cutSpeed` for cuts, but the rule is `>=` and `recordHit` rounds speed to 2 dp. A cut within 0.005 of the threshold fails the gate on a correct run.
   evidence: `dev/gate.mjs:334` (verified); `js/physics.js:398`
   → Use `>=`.

### Group 4 — Dev server crashes on a malformed URL [Tier: High]
(1 finding)

1. **[SHOULD FIX]** operator, code-reviewer, efficiency-checker, security-compliance
   `decodeURIComponent(req.url…)` runs outside any try in an async request handler. `GET /%` throws a URIError, the rejection goes unhandled, and Node 15+ exits. The server dies mid-playtest and stops capturing runs, and the client never notices.
   evidence: `dev/serve.mjs:102` (verified)
   → Decode inside the try and answer 400.

### Group 5 — Dev server hardening [Tier: Medium]
(5 findings)

1. **[MEDIUM]** security-compliance — The capture route has no Origin or Content-Type check, so any web page the player visits can POST a `text/plain` run into the playtest record (CSRF write). evidence: `dev/serve.mjs:55-79` (read). Probe: hand-check 4. → Require `Content-Type: application/json` and a same-origin `Origin`.
2. **[MEDIUM]** security-compliance — There is no Host check, so DNS rebinding can read the whole project root over 127.0.0.1, dotfiles included. evidence: `dev/serve.mjs:101-121` (read). Probe: hand-check 5. → Reject any Host other than `127.0.0.1:<port>`/`localhost:<port>`, and refuse dotfiles.
3. **[SUGGESTION]** operator, code-reviewer — A run that passes `looksLikeRun` but makes `buildReport` throw stays in the jsonl, so every later capture returns 500 and `report.md` stops updating. evidence: `dev/serve.mjs:34-42, 52-53`. → Catch report errors apart from the append, and validate more strictly.
4. **[NOTE]** efficiency-checker, security-compliance — Every capture re-reads every `.jsonl` and rebuilds the report. The cost grows with history. evidence: `dev/serve.mjs:36-42`. → Rebuild on demand or debounce.
5. **[SUGGESTION]** code-reviewer — There is no `'error'` listener on `req`, so an aborted upload might crash the server, depending on the Node version. evidence: `dev/serve.mjs:55-79` (unverified). → Add `req.on('error', …)`.

### Group 6 — Gameplay rule edges and silent drops [Tier: Medium]
(6 findings)

1. **[SHOULD FIX]** code-reviewer — `Query.ray(bladeBodies, …)[0]` tests only the first blade hit. With two blades of different tiers inside one step, a cut on the lower-tier blade is recorded as a graze. evidence: `js/physics.js:340, 352` (read). → Test every hit.
2. **[CONCERN]** skeptic — The shield-wins rule silently drops a fair target hit and records no telemetry, so the drop is invisible in tuning data. evidence: `js/physics.js:214-215`. → Record a `shield-blocked` event.
3. **[CONCERN]** operator — Hits that land during the 0.35 s cooldown go unrecorded. evidence: `js/main.js:233, 270`. → Count them in telemetry.
4. **[CONCERN]** operator — A level whose material id does not resolve throws inside the Matter collision callback, mid-swing. evidence: operator report (judgment plus a `target.js` lookup). → Validate at level load (see Group 9).
5. **[CONCERN]** operator — A shield missing `breakSpeed` makes every hit "TOO SLOW" forever. The suite enforces `shieldTier`, but nothing checks at runtime. evidence: operator report. → Assert on spawn.
6. **[CONCERN]** operator — A rope cut during READY is ignored (`main.js:394-397`). Only the level-design rule "no blade over the starting tail" prevents a player starting with a cut rope. evidence: `js/main.js:394-397` (read). → Add a gate check, or handle the cut in READY.

### Group 7 — LAYOUT_VERSION and duplicated "shipped" definitions [Tier: Medium]
(5 findings)

1. **[RISK]** future-maintainer, skeptic — One global LAYOUT_VERSION keys saved scores, telemetry grouping and dev physics labels, so retuning any one level wipes every player's high scores. evidence: `js/levels.js:739-744`. → Key scores per level, with a per-level version.
2. **[RISK]** skeptic, downstream-tracer — Unlocks survive a layout change (capped at LEVELS.length), so re-laying levels can let a player skip a newly inserted level. evidence: `js/levels.js:739-744`. This is the documented choice. → Re-decide alongside 7.1.
3. **[RISK]** future-maintainer — "Shipped physics" is defined in 3 places (`main.js` defaults, `js/dev/settings.js`, docs) with no test that they agree. evidence: future-maintainer report. → Add one agreement test.
4. **[RISK]** future-maintainer — The tail-base geometry is duplicated in about 8 places. evidence: future-maintainer report; `js/physics.js:604` comment. → Extract one helper.
5. **[RISK]** future-maintainer — Calibration is not reproducible: `history/calibration/human-runs-log.csv` was last appended 2026-09-17 and has no layoutVersion or settings column. evidence: file inspection by future-maintainer. → Add the columns, or note in the log which layouts each section covers.

### Group 8 — Spec, docs and docstrings contradict the code [Tier: Medium]
(6 findings)

1. **[REVIEW NEEDED]** motivation-alignment — spec.md describes 9 levels in 3 acts, a combo mechanic and 61/61 tests; the code has 16 levels in 4 acts, no combo and 200 tests. The localStorage keys are not listed. evidence: `spec.md` vs `js/levels.js`. → Update spec.md.
2. **[MISMATCH]** documentation-reviewer, code-reviewer, minimalist — The `spawnBlades` docstring says blades kill on any contact; they cut only above `cutSpeed`. evidence: `js/physics.js:1167-1171` vs `:396-399` (verified). → Rewrite the docstring.
3. **[SHOULD FIX]** code-reviewer — An orphan doc block at `js/physics.js:367-377` attaches to `maxTailSpeed`, and `fastEnoughToCut` has no doc. → Move it onto `fastEnoughToCut`.
4. **[MISMATCH]** documentation-reviewer — The `main.js:53` comment says taut is "off, shipped", but it ships at 1.25. `mechanics.md` gives a 0.40 cap where the code has 0.50, and `level-design.md` gives a 3-hit minimum. Plus 26 more mismatches (raw report). → One docs pass.
5. **[SHOULD FIX]** solution-architect — CLAUDE.md still tells you to preserve SRI on a poly-decomp tag that was removed, and omits Playwright and Node from the Tech Stack. evidence: CLAUDE.md Project-Specific Rules. → Edit both.
6. **[CONCERN]** project-auditor, test-reviewer — CLAUDE.md is 306 lines with stale Close-Out and Session Briefing sections, and TEST_SPEC.md is stale. → Trim and refresh both.

### Group 9 — Missing tests for level data and progress loading [Tier: Medium]
(4 findings)

1. **[SHOULD FIX]** test-reviewer — There are no level-data integrity tests: id uniqueness, material and spikeDir resolution, and required fields are checked on L1 only. → One loop over LEVELS.
2. **[SHOULD FIX]** test-reviewer — The sanitising branches of `loadProgress` (bad JSON, wrong types, out-of-range unlock) are untested. evidence: `js/levels.js:717-750`. → Table-driven tests.
3. **[SUGGESTION]** test-reviewer — Tests copy constants (rat radii [18,22], W/H) and do not import them. → Import from source.
4. **[SUGGESTION]** test-reviewer — Weak assertions on the SPIKE_WINDOW edge and on zone reachability. → Assert exact boundaries.

### Group 10 — Accessibility and UI consistency [Tier: Medium]
(8 findings)

1. **[SHOULD FIX]** accessibility-reviewer — Contrast is below 4.5:1: `.ls-act-header` ~3.2:1, `.ls-num` ~3.75:1, `#result-score-label` ~4.4:1. evidence: `css/style.css`.
2. **[SHOULD FIX]** accessibility-reviewer, design-reviewer — Targets become tiny once the UI is scaled down (under 24 px on small windows).
3. **[SHOULD FIX]** accessibility-reviewer — The rat picker and mute buttons have no `aria-pressed`.
4. **[SHOULD FIX]** accessibility-reviewer — The result panel is not announced (no live region and no focus move).
5. **[SHOULD FIX]** accessibility-reviewer — No `prefers-reduced-motion` handling for the shake, slide-in or particles.
6. **[SHOULD FIX]** accessibility-reviewer — Hint text sits on the canvas with no backing, so it is unreadable over bright frames.
7. **[INCONSISTENT]** design-reviewer — `outcome-failed` has no CSS rule; the other outcomes are styled.
8. **[INCONSISTENT]** design-reviewer — The picker has no back control to the level select.

### Group 11 — Release, repo and calibration-record hygiene [Tier: Medium]
(6 findings)

1. **[SHOULD FIX]** release-readiness — Matter.js is CDN-only. If it fails to load, the page is dead and shows no message (see hand-check 3). → Show a load-failure message.
2. **[SHOULD FIX]** release-readiness, solution-architect, security-compliance — `package-lock.json` is gitignored, so dev-tool versions float. → Commit the lockfile.
3. **[SHOULD FIX]** release-readiness — There are no deploy or publish docs. → A README section.
4. **[CONCERN]** project-auditor — This branch is 53 commits ahead of main and 38 days old, and `heavier-rat` is 73 days old. → Merge or close.
5. **[CONCERN]** project-auditor — There are 21 live action-plan items and undated open questions. → Prune and date them.
6. **[CONCERN]** project-auditor — The install is stale: 22 frameworklite source files have changed since the install (briefing INSTALL warning). → Re-run the installer.

### Group 12 — Boundary limits, efficiency and hardening notes [Tier: Low]
(14 findings)

1. limits-auditor — A target contact at any speed, including 0, counts as a hit and costs 500 points (`physics.js:199-233`).
2. limits-auditor — After 250 graze records on one blade, later passes go unrecorded and nothing flags it, so bladePasses over-weights the cut (`physics.js:306-320`).
3. limits-auditor, operator — The `yoyo_dev_runs` store evicts by count, not size. Progress shares the quota and fails silently (`telemetry.js:362-374`, `levels.js:765`).
4. limits-auditor — The keepalive threshold is in UTF-16 units against a byte limit, and the client ignores 400/413 (`telemetry.js:322-323`).
5. limits-auditor — The arrays series, capturedErrors and bumper contacts have no count cap.
6. downstream-tracer — Bot or console runs in the player's own `?dev=1` browser write the real `yoyo_progress` (`main.js:726`).
7. code-reviewer — The sweeps rewind bodies after the taut clamp, so stretch telemetry above `taut` can come from the rewinds (`physics.js:673-675`).
8. efficiency-checker — `Query.ray` allocates on every call and has no bounds pre-check.
9. efficiency-checker — `?subs` has no upper clamp.
10. release-readiness — No cache-busting on JS and CSS.
11. release-readiness — `?dev=1` is reachable in a shipped build.
12. release-readiness — No CI and no error reporting.
13. security-compliance — The static route accepts every method and sends no `nosniff`.
14. security-compliance — `.gitignore` lacks `*.env.*`.

### Group 13 — Simplification cuts (net about −300 lines) [Tier: Low]
(9 findings; cut 2 dropped, see above. All unverified.)

1. The rope=0 single-constraint path (`attachString`, non-rope tail draw). Does not hold until checked: `dev/ab.mjs` runs rope=0, and old captures carry the label.
3. The audio node chain is repeated in about 15 sounds. One `layer()` helper.
4. `spawnTargets` has three near-identical shape branches (`physics.js:1072-1133`).
5. Tombstone notes and detached docstrings (overlaps with Group 8).
6. The `subs`/`segcap` knobs. Does not hold until checked: `js/dev/harness.js` calls `setSubSteps`, and old runs' describePhysics labels use it.
7. The `initDev` setter wrappers that harness never reads (`main.js:765-770`).
8. Dead code: `spinAccum`, `resize`, `'IDLE_ARMED'`, rat `maxSpeed`/`spikes`/`desc`, `getRatSweepCount`. Check: `js/dev/calibrate.js` has its own `maxSpeed`; confirm it is not the rat field.
9. The CRACK/SURVIVE outcome classes and the `maxCombo` metric. Does not hold until checked: `dev/run-batch.mjs` and the telemetry summary schema read `maxCombo`.
10. `calibrate.js:31` redefines `SPINUP_SPEEDS`; import it from telemetry.js.

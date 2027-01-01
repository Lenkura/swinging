# Project Spec — swinging
Created: 2026-05-20

---

## Overview

**Rat Smash** is a browser-based physics game. The pivot follows the mouse/touch; the
player swings a rat repeatedly into targets to deplete its HP and shatter it in as few
hits as possible. Nineteen levels across four acts (Sewer → Warehouse → Lab → Gauntlet),
each introducing new mechanics: moving and spiked targets in Act 1, movement zones and
shields in Act 2, bumpers and blades in Act 3, and all of them mixed in Act 4.

---

## Motivation

Originally prototyped as "Yoyo Smash," the project was deliberately retheme'd to
"Rat Smash" — same core constraint-swing mechanic, now with a procedurally-drawn rat
(4 damage states, giblet shatter on death) for more personality. Vanilla JS + Matter.js
with zero build step keeps it instantly playable via any static file server.

---

## What This Project Is Not

- Not a build-tooled project — ES6 modules + CDN-loaded Matter.js, no
  bundler or framework
- Not multiplayer or networked — single-player, localStorage-only progress
  (`yoyo_progress`; also `yoyo_muted`, and `yoyo_dev_runs` under `?dev=1` only)
- Not a native app — runs in any modern browser via Pointer Events; no packaging
  or wrapper
- Not endless or procedural — a fixed, hand-laid campaign (19 levels in 4 acts)

---

## Success Criteria

- [x] All 19 levels across 4 acts implemented (`js/levels.js`), with zones and shields
      (Act 2), bumpers and blades (Act 3) and a mixed Act 4
- [x] Push-mode swing mechanic — HP-based shatter with damage as speed cubed and a
      per-hit cap (the combo multiplier was removed 2026-10-11), giblet fragments —
      fully retheme'd to Rat Smash
- [x] Mobile/touch support via Pointer Events + `fitToViewport`, which scales the canvas only (menus keep their CSS size so browser zoom works; since 2026-12-24)
- [x] Vitest suite passing (`npx vitest run`) and the browser regression gate passing
      (`npm run gate`) - counts change as tests are added, so none is pinned here
- [ ] Full 19-level playthrough smoke-tested end-to-end, including localStorage
      progress persistence

---

## Non-Functional Requirements

- **Performance:** N/A — no formal budget beyond smooth 60fps Matter.js simulation
- **Security:** N/A — static client-side game; CDN deps pinned via SRI hashes
- **Scale:** Single-player; per-level high scores (with their per-level score keys),
  `unlockedLevel` and `layoutVersion` persist in localStorage, plus the mute setting
- **Platform / environment:** Any modern browser (Canvas 2D, Pointer Events, Web
  Audio, ES6 modules); must be served over HTTP — `file://` breaks ES modules
- **Other constraints:** No build system; Matter.js 0.19.0 via
  CDN with SRI

---

## Key Users

- Player — single user playing through the 19-level campaign in a browser
- Developer — extends levels/rat variants/materials per the guidance in
  `docs/adding-content.md`

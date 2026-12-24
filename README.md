# Rat Smash

A browser-based physics game. Swing a rat by its tail into targets to smash them. Chain hits to build a combo multiplier and beat the par score.

## How to run

ES6 modules require HTTP — you can't open `index.html` directly via `file://`. Serve the project root with any static file server:

```bash
# Python (built-in, no install needed)
python3 -m http.server 8080

# Node (if you have npx)
npx serve .

# Caddy, nginx, or any other static server also works
```

Then open **http://localhost:8080** in your browser.

## Gameplay

- **Move the mouse** to swing the rat. The pivot follows your cursor.
- **Click** to yank the tail. The rat's tail is a rope that can snag on bumpers
  and targets; a yank pulls it free. It never speeds you up, so there is no
  reason to spam it - but some levels are hard to finish without it.
- **Chain hits** within one second to build a combo multiplier (up to 3×).
- The rat has HP — each hit drains it. When HP hits zero the rat shatters and the round ends.
- **Fewer hits = higher score.** A one-hit smash scores 3000; each extra hit costs 500.

### Acts and mechanics

| Act | Setting | New mechanic |
|-----|---------|--------------|
| 1 — The Sewer | Dark, grimy | None — learn the swing |
| 2 — The Warehouse | Industrial | **Shields** — hit fast enough to break through |
| 3 — The Lab | Clinical | **Bumpers** — deflect the rat around obstacles |

## Publishing

The game is static files, so any static host works (GitHub Pages, Netlify, an S3
bucket, nginx). Publish `index.html`, `css/` and `js/` and nothing else is needed;
`js/dev/` is loaded only with `?dev=1` and can be left out. Leave out `dev/`, `tests/`,
`history/`, `docs/` and `node_modules/` - they are development files.

- Serve it over HTTP(S): ES modules do not load from `file://`.
- Players must be able to reach `cdnjs.cloudflare.com`, which serves Matter.js. If it
  is blocked the page says so instead of starting.
- Progress lives in each player's browser (`localStorage`), so there is no server state
  to migrate; a release that changes how a level plays bumps that level's `version`
  (see `docs/mechanics.md`, Progress).

## Running tests

```bash
npx vitest run        # single pass
npx vitest            # watch mode
```

## Tech

Vanilla JS · ES6 modules · Canvas 2D · [Matter.js 0.19.0](https://brm.io/matter-js/) · Web Audio API · [Vitest](https://vitest.dev/)

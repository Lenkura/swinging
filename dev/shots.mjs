// Perceptual capture rig - drive the game to specific moments and screenshot
// them for human review.
//
//   node dev/shots.mjs                    both variants, shatter sequence
//   node dev/shots.mjs --level 4
//   node dev/shots.mjs --out some/dir
//   node dev/shots.mjs --scene ready --levels 1,3,5 --out history/screenshots/x
//                                         one ready-state frame per level
//   node dev/shots.mjs --scene sheet --out history/screenshots/x
//                                         close-up model sheet: each variant at
//                                         each damage state, and the giblets
//
// --scene ready writes only into a folder that holds no PNG yet, so an image
// left by an earlier run can never pass for this one's (L1035). It is the
// before/after rig for the art style (items 256-258): capture main, change the
// look, capture again at the same levels, seed and timestep.
//
// Writes into history/screenshots/ (committed on purpose). The previous set
// was captured to a session temp directory and lost; anything meant for
// sign-off belongs in the repo.
//
// Automated tests verify the mechanism, never the experience (L0069) - these
// images exist to be looked at by a person, not asserted on.

import { mkdir, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { execSync } from 'node:child_process';
import { chromium } from 'playwright';
import { startServer, PROJECT_ROOT } from './serve.mjs';

const argv = process.argv.slice(2);
const arg = (flag, dflt) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : dflt;
};
const level = Number(arg('--level', 1));
const outDir = join(PROJECT_ROOT, arg('--out', join('history', 'screenshots')));
const variants = arg('--variants', 'standard,heavy').split(',');
const scene = arg('--scene', 'shatter');
const levels = arg('--levels', String(level)).split(',').map(Number);
if (!['shatter', 'ready', 'sheet'].includes(scene)) {
  console.error(`unknown --scene ${scene} (shatter | ready | sheet)`);
  process.exit(2);
}
if (levels.some(n => !Number.isInteger(n) || n < 1)) {
  console.error(`--levels must be level ids, e.g. 1,3,5 (got ${arg('--levels', '')})`);
  process.exit(2);
}

await mkdir(outDir, { recursive: true });
if (scene === 'ready' || scene === 'sheet') {
  const stale = (await readdir(outDir)).filter(f => f.endsWith('.png'));
  if (stale.length) {
    console.error(`${outDir} already holds ${stale.length} PNG(s): use a fresh folder`);
    process.exit(2);
  }
}

let gitCommit = 'unknown';
try {
  gitCommit = execSync('git rev-parse --short HEAD', { cwd: PROJECT_ROOT }).toString().trim();
} catch { /* fine */ }

const { base, close } = await startServer();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(e.message));

await page.goto(`${base}/?dev=1`, { waitUntil: 'load' });
await page.waitForSelector('#ls-grid', { state: 'visible' });

const shot = async name => {
  const file = join(outDir, name);
  // Clip to the canvas: page chrome is not what anyone is reviewing.
  const box = await page.locator('#game-canvas').boundingBox();
  await page.screenshot({ path: file, clip: box });
  console.log(`  ${name}`);
  return file;
};

const captured = [];

if (scene === 'ready') {
  for (const variant of variants) {
    for (const lv of levels) {
      // Same seed and timestep as the shatter scene, so main and a branch
      // render the same frame of the same level.
      await page.evaluate(
        o => window.__ratsmash.beginRun(o),
        { level: lv, variant, seed: 2026, source: 'shots' }
      );
      await page.evaluate(() => window.__ratsmash.setFixedDt(1 / 60));
      await page.waitForTimeout(400);
      captured.push(await shot(`L${String(lv).padStart(2, '0')}-${variant}-ready.png`));
    }
  }
}

if (scene === 'sheet') {
  // Close-up (item 261): at play size the rat is ~36 px and the giblets live
  // for a second under the impact burst, too small and too brief to judge. The
  // harness draws them with the game's own painters at 4x; this only saves it.
  for (const sheet of [...variants, 'giblets']) {
    const url = await page.evaluate(o => window.__ratsmash.ratSheet(o), { sheet });
    const name = `sheet-${sheet}.png`;
    await writeFile(join(outDir, name), Buffer.from(url.split(',')[1], 'base64'));
    console.log(`  ${name}`);
    captured.push(join(outDir, name));
  }
}

for (const variant of (scene === 'shatter' ? variants : [])) {
  console.log(`\n[${variant}] level ${level}`);

  // Fixed dt + fixed seed so a re-run produces a comparable image rather
  // than a different scatter every time.
  await page.evaluate(
    o => window.__ratsmash.beginRun(o),
    { level, variant, seed: 2026, source: 'shots' }
  );
  await page.evaluate(() => window.__ratsmash.setFixedDt(1 / 60));
  await page.waitForTimeout(400);
  captured.push(await shot(`L${level}-${variant}-01-start.png`));

  // Drive with the pump policy until HP crosses each damage-state threshold,
  // capturing on the way down - the four states are the thing under review.
  const thresholds = [
    { at: 0.70, name: '02-dazed' },
    { at: 0.45, name: '03-injured' },
    { at: 0.20, name: '04-critical' },
  ];

  const runPromise = page.evaluate(
    o => window.__ratsmash.runBot(o),
    { level, variant, seed: 2026, policy: 'pump', fixedDt: 1 / 60, timeoutMs: 90000, source: 'shots' }
  );

  for (const th of thresholds) {
    const reached = await page
      .waitForFunction(
        frac => {
          const s = window.__ratsmash.state();
          return s.hp / s.maxHp <= frac || !s.recording;
        },
        th.at,
        { timeout: 60000, polling: 16 }
      )
      .then(() => true)
      .catch(() => false);
    if (!reached) { console.log(`  (never reached ${th.name})`); continue; }
    const stillRunning = await page.evaluate(() => window.__ratsmash.state().recording);
    if (!stillRunning) { console.log(`  (run ended before ${th.name})`); break; }
    captured.push(await shot(`L${level}-${variant}-${th.name}.png`));
  }

  // The shatter itself: catch it while the giblets are still in the air, then
  // again once they have landed and painted their splats.
  await page.waitForFunction(() => window.__ratsmash.state().fragments > 0, null, { timeout: 60000, polling: 16 })
    .catch(() => console.log('  (no fragments observed)'));
  // Slow motion from the shatter on (item 261): at 1/60 the giblets fly for
  // about a second and the result panel covers them. 1/480 stretches the
  // flight and the IMPACT timer before the panel ~8x in wall time. Nothing
  // measured comes after this point, so the changed step costs no data.
  await page.evaluate(() => window.__ratsmash.setFixedDt(1 / 480));
  await page.waitForTimeout(500);
  captured.push(await shot(`L${level}-${variant}-05-shatter-airborne.png`));

  await page.waitForFunction(
    () => {
      const s = window.__ratsmash.state();
      return s.fragments > 0 && s.fragmentsLanded >= Math.ceil(s.fragments / 2);
    },
    null,
    { timeout: 10000, polling: 16 }
  ).catch(() => console.log('  (giblets did not all land in time)'));
  captured.push(await shot(`L${level}-${variant}-06-giblets-landed.png`));
  await page.evaluate(() => window.__ratsmash.setFixedDt(1 / 60));

  const res = await runPromise;
  const s = res.document?.summary;
  console.log(`  run: ${s?.outcome} in ${s?.hitsToClear} hits`
    + `, ${res.document?.series.t.length ?? 0} series points`);

  const state = await page.evaluate(() => window.__ratsmash.state());
  console.log(`  giblets: ${state.fragments} pieces [${[...new Set(state.fragmentPieces)].join(', ')}]`
    + `, ${state.fragmentsLanded} landed`);

  await page.waitForTimeout(400);
  captured.push(await shot(`L${level}-${variant}-07-result.png`));
  await page.evaluate(() => window.__ratsmash.state());
}

await browser.close();
await close();

await writeFile(join(outDir, 'README.md'),
  `# Screenshots\n\nGenerated by \`node dev/shots.mjs\` at commit \`${gitCommit}\` `
  + `on ${new Date().toISOString().slice(0, 10)}.\n\n`
  + (scene === 'ready'
    ? `Ready state, levels ${levels.join(', ')}, variants: ${variants.join(', ')}. `
    : scene === 'sheet'
    ? `Close-up sheet, variants: ${variants.join(', ')}, plus giblets. `
    : `Level ${level}, variants: ${variants.join(', ')}. `)
  + `Seed 2026, fixed 1/60 timestep, `
  + `so a re-run is comparable image-for-image.\n\n`
  + `These are for human perceptual review - automated tests verify the mechanism, `
  + `not the experience.\n\n`
  + captured.map(f => `- ${f.split(/[\\/]/).pop()}`).join('\n') + '\n');

console.log(`\nwrote ${captured.length} screenshots to ${outDir}`);
if (pageErrors.length) {
  console.log(`page errors (${pageErrors.length}):\n  ${pageErrors.join('\n  ')}`);
  process.exit(1);
}

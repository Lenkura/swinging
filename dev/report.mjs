// Playtest report CLI (task 199).
//
//   npm run report                          every capture in dev/runs/playtests/
//   node dev/report.mjs export.json         a console exportRuns() download
//   node dev/report.mjs a.jsonl b.json --out report.md
//
// Accepts .json exports (an array) and .jsonl captures (one run per line), in
// any mix; a run found in more than one file is counted once. The numbers come from dev/report-core.mjs, the same code the dev
// server uses to rewrite dev/runs/playtests/report.md after every run.

import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PLAYTEST_DIR } from './serve.mjs';
import { buildReport, parseRuns, dedupeRuns } from './report-core.mjs';

const argv = process.argv.slice(2);
const outIdx = argv.indexOf('--out');
const outPath = outIdx >= 0 ? argv[outIdx + 1] : null;
let files = argv.filter((a, i) => !a.startsWith('--') && !(outIdx >= 0 && i === outIdx + 1));

if (argv.includes('--help')) {
  console.log('usage: node dev/report.mjs [files.json|files.jsonl ...] [--out report.md]\n'
    + `with no files, reads every .jsonl in ${PLAYTEST_DIR}`);
  process.exit(0);
}

if (!files.length) {
  try {
    files = (await readdir(PLAYTEST_DIR)).filter(f => f.endsWith('.jsonl')).sort().map(f => join(PLAYTEST_DIR, f));
  } catch {
    files = [];
  }
  if (!files.length) {
    console.log(`No captured runs in ${PLAYTEST_DIR} yet - play with npm run serve and ?dev=1, or pass an export file.`);
    process.exit(0);
  }
}

const runs = [];
let bad = 0;
for (const f of files) {
  const parsed = parseRuns(await readFile(f, 'utf8'));
  runs.push(...parsed.runs);
  bad += parsed.bad;
}

// An export and the captures hold copies of the same runs (see dedupeRuns).
const { runs: unique, dropped } = dedupeRuns(runs);
const md = buildReport(unique, { title: `Playtest report - ${files.length} file(s)` })
  + (bad ? `\n${bad} unreadable line(s) skipped.\n` : '')
  + (dropped ? `\n${dropped} duplicate run(s) skipped (the same run in more than one file).\n` : '');
if (outPath) {
  await writeFile(outPath, md);
  console.log(`wrote ${outPath} (${runs.length} runs)`);
} else {
  console.log(md);
}

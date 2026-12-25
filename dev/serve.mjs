// Dependency-free static server for the dev tooling.
//
// Used as a module by the Playwright runners, or standalone:
//   node dev/serve.mjs [port]
//
// The game is ES modules over HTTP, so a correct Content-Type on .js is not
// optional - a wrong MIME type makes the browser refuse the module outright.

import { createServer } from 'node:http';
import { readFile, readdir, appendFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildReport, parseRuns, groupOf } from './report-core.mjs';

export const PROJECT_ROOT = fileURLToPath(new URL('..', import.meta.url));

// Automatic playtest capture (task 200). Gitignored on purpose - the player
// chose to keep raw runs out of the repo, so they are machine-local.
export const PLAYTEST_DIR = join(PROJECT_ROOT, 'dev', 'runs', 'playtests');
const MAX_RUN_BYTES = 512 * 1024;   // a stored run is 2-4 KB; anything near this is not a run

const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// One write at a time: two runs finishing together must not interleave lines
// or race the report rewrite.
let captureQueue = Promise.resolve();

// Parsed runs per capture file, keyed by path and kept while the file's size is
// unchanged, so a capture re-reads only the file it appended to (today's)
// rather than the whole history (audit 2026-12-24). A file edited by hand to
// the same size would be missed until a restart - acceptable for a dev tool.
const parsedFiles = new Map();   // path -> { size, runs }

async function readAllRuns(dir) {
  const files = (await readdir(dir)).filter(f => f.endsWith('.jsonl')).sort();
  const runs = [];
  for (const f of files) {
    const path = join(dir, f);
    const { size } = await stat(path);
    let entry = parsedFiles.get(path);
    if (!entry || entry.size !== size) {
      entry = { size, runs: parseRuns(await readFile(path, 'utf8')).runs };
      parsedFiles.set(path, entry);
    }
    runs.push(...entry.runs);
  }
  return runs;
}

/**
 * Append one run to today's capture file and rewrite report.md from every
 * capture file. The path is chosen here, never by the page.
 *
 * The append is the capture; the report is derived from it. A report that
 * fails to build is logged and the capture still succeeds - before, one stored
 * run that broke buildReport turned every later capture into a 500.
 * @returns {Promise<string>} a one-line console summary
 */
async function captureRun(doc, dir) {
  await mkdir(dir, { recursive: true });
  await appendFile(join(dir, `${localDate()}.jsonl`), JSON.stringify(doc) + '\n');

  const g = groupOf(doc);
  const saved = `saved L${g.level} ${g.variant} - ${g.settings} - ${doc.summary?.outcome ?? '?'}`;
  try {
    const runs = await readAllRuns(dir);
    await writeFile(join(dir, 'report.md'),
      buildReport(runs, { title: `Playtest report - ${runs.length} captured run(s)` }));
    const same = keys => runs.filter(r => { const o = groupOf(r); return keys.every(k => o[k] === g[k]); }).length;
    return `${saved} - this setting now ${same(['source', 'layout', 'variant', 'settings'])} run(s),`
      + ` ${same(['source', 'layout', 'variant', 'settings', 'level'])} on this level`;
  } catch (err) {
    // npm run report reads the same files and would fail the same way, so say
    // what actually restores the report.
    return `${saved} - REPORT NOT UPDATED: a stored run breaks buildReport (${err.message}).`
      + ` The run is saved; find and remove the bad line in ${dir} to restore report.md.`;
  }
}

/** Minimal shape check - enough to refuse anything that is not a run document. */
const looksLikeRun = d => d && typeof d === 'object' && !Array.isArray(d)
  && typeof d.schemaVersion === 'number' && d.summary && typeof d.summary === 'object' && d.level != null;

function handleTelemetry(req, res, capture, dir) {
  // A page on another origin can POST here without a preflight only with a
  // "simple" content type (text/plain, form), so requiring JSON makes the
  // browser preflight it - and this server answers no preflight. The game's
  // own fetch sends application/json (telemetry.js).
  if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    res.writeHead(415).end('expected application/json');
    req.resume();
    return;
  }
  let size = 0;
  const chunks = [];
  let refused = false;
  // An upload aborted mid-body emits 'error'; unheard, it could take the server down.
  req.on('error', err => {
    refused = true;
    console.warn(`capture upload failed: ${err.message}`);
  });
  req.on('data', c => {
    size += c.length;
    if (size > MAX_RUN_BYTES && !refused) {
      refused = true;
      res.writeHead(413).end('too large');
      req.destroy();
    } else if (!refused) chunks.push(c);
  });
  req.on('end', () => {
    if (refused) return;
    // The rigs start this server too; their runs must never reach the player's
    // playtest folder. Accept and discard, so the page logs no failed request.
    if (!capture) { res.writeHead(204).end(); return; }
    let doc;
    try { doc = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { doc = null; }
    if (!looksLikeRun(doc)) { res.writeHead(400).end('not a run document'); return; }
    captureQueue = captureQueue
      .then(() => captureRun(doc, dir))
      .then(line => { console.log(line); res.writeHead(204).end(); })
      .catch(err => { console.warn(`capture failed: ${err.message}`); res.writeHead(500).end(); });
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

/**
 * Start a static server rooted at the project directory.
 * @param {number} port - 0 picks a free port, which is what the runners want
 *   so parallel batches never collide.
 * @returns {Promise<{server: import('node:http').Server, port: number, base: string, close: () => Promise<void>}>}
 */
export function startServer(port = 0, root = PROJECT_ROOT, { capture = false, captureDir = PLAYTEST_DIR } = {}) {
  const server = createServer(async (req, res) => {
    // DNS rebinding: a hostile site can point its own name at 127.0.0.1, and the
    // browser then treats this server as that site and lets its page read every
    // response. Binding to 127.0.0.1 does not stop it; checking Host does.
    const listening = server.address()?.port;
    const host = String(req.headers.host || '').toLowerCase();
    if (host !== `127.0.0.1:${listening}` && host !== `localhost:${listening}`) {
      res.writeHead(421, { 'Content-Type': 'text/plain' }).end('unknown host');
      return;
    }
    // A malformed escape (GET /%) makes decodeURIComponent throw; outside a try
    // it was an unhandled rejection that exited Node mid-playtest.
    let urlPath;
    try { urlPath = decodeURIComponent(req.url.split('?')[0]); } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain' }).end('bad url');
      return;
    }
    if (urlPath === '/__telemetry') {
      if (req.method !== 'POST') { res.writeHead(405).end(); return; }
      // Cross-origin writes: a browser always sends Origin on a POST, so a
      // mismatch means another site's page. Absent = not a browser (curl).
      const origin = req.headers.origin;
      if (origin && origin.toLowerCase() !== `http://${host}`) {
        res.writeHead(403).end('cross-origin');
        req.resume();
        return;
      }
      handleTelemetry(req, res, capture, captureDir);
      return;
    }
    // The game only ever reads files. Any other method on a static path is a
    // mistake or a probe, and answering it as a GET would hide either.
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      req.resume();
      return;
    }
    const rel = normalize(urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, ''));
    // normalize() collapses traversal; anything still climbing out is refused.
    // So is any dot segment (.git, .gitignore, .claude): the game serves none,
    // and the project's dotfiles are not the page's business.
    if (rel.startsWith('..') || rel.split(/[\\/]/).some(s => s.startsWith('.'))) {
      res.writeHead(403).end('forbidden');
      return;
    }
    try {
      const body = await readFile(join(root, rel));
      res.writeHead(200, {
        'Content-Type': MIME[extname(rel).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store',  // a stale module between runs would be a nightmare to debug
        'X-Content-Type-Options': 'nosniff',  // serve each file only as its own type
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const actual = server.address().port;
      resolve({
        server,
        port: actual,
        base: `http://127.0.0.1:${actual}`,
        close: () => new Promise(done => server.close(done)),
      });
    });
  });
}

// Standalone mode. pathToFileURL, not a hand-built string: on Windows
// import.meta.url is file:///D:/... (three slashes) while 'file://' + a
// slash-swapped path gives two, so the comparison silently never matched and
// running this directly exited 0 without ever listening.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.argv[2]) || 8080;
  // Only a person playing uses standalone mode, so only here are runs captured.
  const { base } = await startServer(port, PROJECT_ROOT, { capture: true });
  console.log(`serving ${PROJECT_ROOT}`);
  console.log(`  ${base}          play normally`);
  console.log(`  ${base}/?dev=1   telemetry on - run summary in the console`);
  console.log(`\ncapturing ?dev=1 runs to ${PLAYTEST_DIR}`);
  console.log('  <date>.jsonl per day, report.md rewritten after every run');
  console.log('\nCtrl+C to stop.');
}

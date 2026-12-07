// Golden Boot Cup hand-in program (Node 22, standard library only).
//
// The entry is the game/ folder beside this file: plain static files
// a desktop browser loads offline (game/index.html plus its ES
// modules, no library, no network request). This program copies
// game/ and screenshots/ into the output directory and writes
// dossier.json there with the vendored make.fun library, as the kit
// contract asks.
//
// In the grader the output directory is /output. Locally, stand in:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// To play the game itself: node serve.ts, then http://localhost:8080

import {
  cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

// The entry, named once so log lines and checks agree with each other.
const ENTRY = {
  title: 'GOLDEN BOOT CUP — 4 cup rounds, 8 opponent states, 12 match quests, 3 talents',
  competition: 'best-soccer-game-20261207-1600',
  gameDir: 'game',
  shotsDir: 'screenshots',
  entryPage: 'game/index.html',
  vendorLib: 'vendor/makefun-game.ts',
  expectedShots: ['1-cover.jpg', '2-match.jpg', '3-goal.jpg', '4-results.jpg'],
  maxShotBytes: 262144,
};

// The scorer's caps. Only text_max_bytes shapes the dossier bytes;
// the rest refuse an entry the scorer would refuse anyway.
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const startedAt = Date.now();

function log(step: string, detail = ''): void {
  const stamp = new Date().toISOString();
  console.error(`[golden-boot-cup ${stamp}] ${step}${detail ? ' — ' + detail : ''}`);
}

interface TreeMeasure {
  files: number;
  bytes: number;
}

function measureTree(dir: string): TreeMeasure {
  const total: TreeMeasure = { files: 0, bytes: 0 };
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = measureTree(path);
      total.files += sub.files;
      total.bytes += sub.bytes;
    } else if (entry.isFile()) {
      total.files += 1;
      total.bytes += statSync(path).size;
    }
  }
  return total;
}

function screenshotProblems(): string[] {
  const problems: string[] = [];
  const shotsPath = join(here, ENTRY.shotsDir);
  if (!existsSync(shotsPath)) {
    problems.push(`${ENTRY.shotsDir}/ is missing — the judge reads screenshots first`);
    return problems;
  }
  const shots = readdirSync(shotsPath)
    .filter((name) => !name.startsWith('.'))
    .sort();
  if (shots.length < 3 || shots.length > 4) {
    problems.push(`${ENTRY.shotsDir}/ holds ${shots.length} images, the gate wants 3 or 4`);
  }
  for (const name of shots) {
    const size = statSync(join(shotsPath, name)).size;
    if (size > ENTRY.maxShotBytes) {
      problems.push(`${ENTRY.shotsDir}/${name} is ${size} bytes, over the ${ENTRY.maxShotBytes} cap`);
    }
    if (!/\.(png|jpe?g)$/i.test(name)) {
      problems.push(`${ENTRY.shotsDir}/${name} is not a PNG or JPEG`);
    }
  }
  for (const expected of ENTRY.expectedShots) {
    if (!shots.includes(expected)) {
      log('preflight note', `expected screenshot ${expected} not present`);
    }
  }
  return problems;
}

// Fail loudly here, with names, rather than inside the grader where
// nobody reads the output. Each check mirrors a known gate rule.
function preflight(): string[] {
  const problems: string[] = [];
  if (!existsSync(join(here, ENTRY.entryPage))) {
    problems.push(`${ENTRY.entryPage} is missing — the browser would have nothing to open`);
  }
  if (!existsSync(join(here, ENTRY.vendorLib))) {
    problems.push(`${ENTRY.vendorLib} is missing — buildDossier cannot run without the kit library`);
  }
  problems.push(...screenshotProblems());
  return problems;
}

function copyEntry(): TreeMeasure {
  mkdirSync(out, { recursive: true });
  cpSync(join(here, ENTRY.gameDir), join(out, ENTRY.gameDir), { recursive: true });
  mkdirSync(join(out, ENTRY.shotsDir), { recursive: true });
  cpSync(join(here, ENTRY.shotsDir), join(out, ENTRY.shotsDir), { recursive: true });
  const gameStats = measureTree(join(here, ENTRY.gameDir));
  const shotStats = measureTree(join(here, ENTRY.shotsDir));
  log('copied game/', `${gameStats.files} files, ${gameStats.bytes} bytes`);
  log('copied screenshots/', `${shotStats.files} files, ${shotStats.bytes} bytes`);
  return {
    files: gameStats.files + shotStats.files,
    bytes: gameStats.bytes + shotStats.bytes,
  };
}

function writeDossier(copied: TreeMeasure): void {
  const dossier = buildDossier(out, CAPS);
  writeFileSync(join(out, 'dossier.json'), dossier);
  log('dossier written', `${Buffer.byteLength(dossier)} bytes to ${join(out, 'dossier.json')}`);
  log(
    'hand-in complete',
    `${ENTRY.title} · ${copied.files} files · ${Date.now() - startedAt} ms`,
  );
}

log('hand-in started', ENTRY.title);
log('competition', ENTRY.competition);

const problems = preflight();
if (problems.length > 0) {
  for (const problem of problems) log('preflight FAILED', problem);
  console.error(`main.ts: refusing to hand in — ${problems.length} preflight problem(s) above.`);
  process.exit(1);
}
log('preflight passed', 'entry page, vendor library and screenshots all present');

try {
  writeDossier(copyEntry());
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: buildDossier refuses this entry: ${err.message}`);
  console.error('Fix the named file, then run: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts');
  process.exitCode = 1;
}

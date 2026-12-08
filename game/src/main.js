// Golden Boot Cup entry point: screen state machine, the fixed-step
// loop, translation of raw input into match input, sound cues, cup
// progression and localStorage records. Screens dispatch through
// tables so adding one is adding a row, not another branch.
import { CUP_ROUNDS, DIFFICULTIES, OTHER_FIXTURES, STEP, TALENTS, VIEW } from './config.js';
import { clamp, makeRng } from './rng.js';
import { createInput, held, moveVector, tapped } from './input.js';
import { createAudio } from './audio.js';
import { createMatch, doSub, matchGrade, stepMatch } from './match.js';
import { drawMatchScene, unproject } from './render.js';
import {
  drawCupTable, drawHalftimeSubs, drawHowTo, drawPaused, drawResults,
  drawShootout, drawTalentPick, drawTitle,
} from './screens.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW.width;
canvas.height = VIEW.height;
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const input = createInput(canvas);
const audio = createAudio();

// ------------------------------------------------------------ saved state

const SAVE_KEY = 'golden-boot-cup-v1';
const GRADE_RANK = { S: 4, A: 3, B: 2, C: 1 };
const freshRecords = () => ({ cups: 0, wins: 0, goals: 0, bestGrade: '', quests: 0 });
const freshTableRow = () => ({ p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 });
const freshTable = () => ({
  HAR: freshTableRow(), DOC: freshTableRow(), MIL: freshTableRow(),
  KIN: freshTableRow(), AUR: freshTableRow(),
});

function loadSave() {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}');
    return {
      records: { ...freshRecords(), ...(raw.records || {}) },
      cupRound: clamp(raw.cupRound ?? 0, 0, 3),
      talents: Array.isArray(raw.talents) ? raw.talents : [],
      difficulty: clamp(raw.difficulty ?? 1, 0, 2),
      cupResults: Array.isArray(raw.cupResults) ? raw.cupResults : [],
      cupScorers: raw.cupScorers && typeof raw.cupScorers === 'object' ? raw.cupScorers : {},
      cupTable: raw.cupTable && raw.cupTable.HAR ? raw.cupTable : freshTable(),
    };
  } catch {
    return {
      records: freshRecords(), cupRound: 0, talents: [], difficulty: 1,
      cupResults: [], cupScorers: {}, cupTable: freshTable(),
    };
  }
}

const save = loadSave();
function persist() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Private browsing: the cup run simply will not be remembered.
  }
}

const ui = {
  menuIndex: 0,
  difficulty: save.difficulty,
  cupRound: save.cupRound,
  records: save.records,
  cupResults: save.cupResults,
  cupScorers: save.cupScorers,
  cupTable: save.cupTable,
  resultsPrompt: 'Press ENTER to continue',
  talentChoices: [],
  talentIndex: 0,
};

// Mutable shell state in one object, so handlers share it explicitly.
const shell = {
  screen: 'title',
  paused: false,
  cupMode: true,
  resultRecorded: false,
  shootWasHeld: false,
  match: null,
};
shell.match = demoMatch();

function announce(text) {
  if (statusLine) statusLine.textContent = text;
}

/** The attract-mode match behind the title screen. */
function demoMatch() {
  const m = createMatch({
    seed: (Date.now() % 100000) + 11,
    round: CUP_ROUNDS[ui.cupRound],
    difficulty: DIFFICULTIES[ui.difficulty],
    cup: false,
    talents: save.talents,
  });
  m.demo = true;
  return m;
}

function startMatch(cup) {
  shell.cupMode = cup;
  shell.resultRecorded = false;
  shell.match = createMatch({
    seed: (Date.now() % 1000000) + 7,
    round: CUP_ROUNDS[cup ? ui.cupRound : Math.floor(Math.random() * 4)],
    difficulty: DIFFICULTIES[ui.difficulty],
    cup,
    talents: save.talents,
  });
  shell.screen = 'match';
  shell.paused = false;
  audio.unlock();
  audio.whistle();
  announce(`${shell.match.round.round}: Harbour City versus ${shell.match.round.name}. Kick off!`);
}

function toTitle() {
  shell.screen = 'title';
  shell.match = demoMatch();
}

// --------------------------------------------------------- cup progression

function recordResult() {
  if (shell.resultRecorded) return;
  shell.resultRecorded = true;
  const { match } = shell;
  save.records.goals += match.score[0];
  save.records.quests += match.quests.filter((q) => q.done).length;
  if (match.winner === 0) save.records.wins += 1;
  const grade = matchGrade(match);
  if ((GRADE_RANK[grade] ?? 0) > (GRADE_RANK[save.records.bestGrade] ?? 0)) {
    save.records.bestGrade = grade;
  }
  ui.records = save.records;
  if (shell.cupMode) {
    // Cup run bookkeeping: road scores, boot race, league table.
    const roundIndex = ui.cupRound;
    save.cupResults[roundIndex] = { us: match.score[0], them: match.score[1] };
    for (const scorer of match.scorers) {
      if (scorer.team !== 0) continue;
      save.cupScorers[scorer.num] = (save.cupScorers[scorer.num] ?? 0) + 1;
    }
    updateCupTable(match, roundIndex);
  }
  persist();
}

/** One table row after a match: played, goals, win/draw/loss. */
function applyTableResult(row, gf, ga) {
  row.p += 1;
  row.gf += gf;
  row.ga += ga;
  if (gf > ga) row.w += 1;
  else if (gf < ga) row.l += 1;
  else row.d += 1;
}

/**
 * Harbour's row from the real match; the other clubs' fixture is a
 * seeded simulation, so the table is identical on every replay of a
 * run and never touches the match rng stream.
 */
function updateCupTable(m, roundIndex) {
  const table = save.cupTable;
  applyTableResult(table.HAR, m.score[0], m.score[1]);
  const fixture = OTHER_FIXTURES[roundIndex];
  if (!fixture) return;
  const rng = makeRng(m.seed * 31 + roundIndex * 17 + 5);
  const aGoals = rng.int(0, 3);
  const bGoals = rng.int(0, 3);
  applyTableResult(table[fixture[0]], aGoals, bGoals);
  applyTableResult(table[fixture[1]], bGoals, aGoals);
}

function resetCupRun() {
  save.cupRound = 0;
  save.talents = [];
  save.cupResults = [];
  save.cupScorers = {};
  save.cupTable = freshTable();
  ui.cupRound = 0;
  ui.cupResults = save.cupResults;
  ui.cupScorers = save.cupScorers;
  ui.cupTable = save.cupTable;
  ui.records = save.records;
  persist();
  toTitle();
}

function shuffledCopy(items) {
  const deck = [...items];
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function afterResults() {
  recordResult();
  if (!shell.cupMode) return toTitle();
  if (shell.match.winner !== 0) return resetCupRun(); // knocked out
  if (ui.cupRound >= 3) {
    save.records.cups += 1; // champions
    return resetCupRun();
  }
  ui.cupRound += 1;
  save.cupRound = ui.cupRound;
  persist();
  // Draft: three talents the run does not already hold.
  const pool = TALENTS.filter((t) => !save.talents.includes(t.id));
  ui.talentChoices = shuffledCopy(pool).slice(0, 3);
  ui.talentIndex = 0;
  shell.screen = 'table'; // standings first, then the draft
  return undefined;
}

function pickTalent(index) {
  const talent = ui.talentChoices[index];
  if (talent) {
    save.talents.push(talent.id);
    persist();
    audio.cheer();
  }
  startMatch(true);
}

// ----------------------------------------------------------- input shaping

/** Translate raw devices into the shape stepMatch() understands. */
function matchInput() {
  const shootHeld = held(input, ' ', 'l') || input.mouse.rightDown;
  const shaped = {
    move: moveVector(input),
    sprint: held(input, 'shift'),
    passPressed: tapped(input, 'j', 'z') || input.click?.button === 0,
    throughPressed: tapped(input, 'k', 'x'),
    shootHeld,
    shootReleased: shell.shootWasHeld && !shootHeld,
    switchPressed: tapped(input, 'q', 'tab'),
    aimWorld: unproject(input.mouse.x, input.mouse.y),
    // Penalty aim, normalised to -1..1 across the goal mouth.
    aimNorm: {
      x: clamp(((input.mouse.x - 290) / 700) * 2 - 1, -1.15, 1.15),
      y: clamp(1 - ((input.mouse.y - 210) / 330) * 2, -1.15, 1.15),
    },
    shootPressed: tapped(input, ' ') || input.click?.button === 0,
    divePressed: tapped(input, 'a', 'arrowleft')
      ? -1
      : tapped(input, 'd', 'arrowright') ? 1 : null,
  };
  shell.shootWasHeld = shootHeld;
  return shaped;
}

// Simulation event name -> sound. Argument after ':' refines a few.
const SOUND_CUES = {
  whistle: (arg) => audio.whistle(arg === 'long'),
  kick: (arg) => audio.kick(Number(arg) || 0.5),
  cheer: (arg) => audio.cheer(arg === 'big'),
  groan: () => audio.groan(),
  post: () => audio.post(),
  bounce: () => audio.bounce(),
  tackle: () => audio.tackle(),
  card: () => audio.card(),
  net: () => audio.net(),
  save: () => audio.save(),
};

/** Play the sound cues the simulation queued this step. */
function drainAudio() {
  for (const event of shell.match.events) {
    const [name, arg] = event.split(':');
    SOUND_CUES[name]?.(arg);
  }
  shell.match.events.length = 0;
  audio.setCrowd(shell.screen === 'match' ? shell.match.crowd : 0.2);
}

// ------------------------------------------------------------- screen logic

function titleStep() {
  stepMatch(shell.match, { move: { x: 0, y: 0 }, sprint: false }, STEP);
  shell.match.events.length = 0;
  if (shell.match.phase === 'fulltime') shell.match = demoMatch();

  if (tapped(input, 'arrowdown', 's')) {
    ui.menuIndex = (ui.menuIndex + 1) % 4;
    audio.click();
  }
  if (tapped(input, 'arrowup', 'w')) {
    ui.menuIndex = (ui.menuIndex + 3) % 4;
    audio.click();
  }
  let chosen = tapped(input, 'enter', ' ') ? ui.menuIndex : -1;
  if (input.click) {
    const { x, y } = input.click;
    if (x > 440 && x < 840 && y > 340 && y < 556) {
      chosen = clamp(Math.floor((y - 356) / 46), 0, 3);
    }
  }
  const actions = [
    () => startMatch(true),
    () => startMatch(false),
    () => {
      ui.difficulty = (ui.difficulty + 1) % 3;
      save.difficulty = ui.difficulty;
      persist();
      audio.click();
    },
    () => { shell.screen = 'howto'; },
  ];
  actions[chosen]?.();
}

function resultsPromptFor() {
  const { match } = shell;
  if (!shell.cupMode) return 'Press ENTER to return to the title';
  if (match.winner === 0 && ui.cupRound >= 3) return 'Press ENTER — CHAMPIONS!';
  if (match.winner === 0) return 'Press ENTER — see the cup table';
  return 'Press ENTER — the cup run ends here';
}

function matchStep() {
  if (tapped(input, 'p')) shell.paused = !shell.paused;
  if (shell.paused) {
    if (tapped(input, 'escape')) {
      shell.paused = false;
      toTitle();
    }
    return;
  }
  if (shell.match.phase === 'halftime') {
    for (const [index, key] of ['1', '2', '3'].entries()) {
      if (tapped(input, key)) doSub(shell.match, index);
    }
  }
  stepMatch(shell.match, matchInput(), STEP);
  drainAudio();
  if (shell.match.phase !== 'fulltime') return;
  recordResult();
  ui.resultsPrompt = resultsPromptFor();
  shell.screen = 'results';
  announce(
    `Full time. Harbour City ${shell.match.score[0]}, `
    + `${shell.match.round.name} ${shell.match.score[1]}.`,
  );
}

function resultsStep() {
  if (tapped(input, 'enter', ' ') || input.click) afterResults();
}

function tableStep() {
  if (tapped(input, 'enter', ' ') || input.click) shell.screen = 'talent';
}

function talentStep() {
  if (tapped(input, 'arrowright', 'd')) ui.talentIndex = (ui.talentIndex + 1) % 3;
  if (tapped(input, 'arrowleft', 'a')) ui.talentIndex = (ui.talentIndex + 2) % 3;
  const direct = ['1', '2', '3'].findIndex((key) => tapped(input, key));
  if (direct >= 0) return pickTalent(direct);
  if (tapped(input, 'enter', ' ')) return pickTalent(ui.talentIndex);
  if (!input.click) return undefined;
  const { x, y } = input.click;
  if (y <= 280 || y >= 580) return undefined;
  const index = Math.floor((x - 215) / 300);
  return index >= 0 && index < 3 ? pickTalent(index) : undefined;
}

function howtoStep() {
  if (tapped(input, 'escape', 'enter')) {
    shell.screen = 'title';
    return;
  }
  titleStep();
}

const SCREEN_STEPS = {
  title: titleStep,
  howto: howtoStep,
  match: matchStep,
  results: resultsStep,
  table: tableStep,
  talent: talentStep,
};

const SCREEN_PAINTERS = {
  title: () => drawTitle(ctx, shell.match, ui),
  howto: () => drawHowTo(ctx, shell.match),
  results: () => drawResults(ctx, shell.match, ui),
  table: () => drawCupTable(ctx, shell.match, ui),
  talent: () => drawTalentPick(ctx, shell.match, ui),
  match: () => {
    if (shell.match.phase === 'shootout') {
      drawShootout(ctx, shell.match, shell.match.time);
    } else {
      drawMatchScene(ctx, shell.match);
      if (shell.match.phase === 'halftime') drawHalftimeSubs(ctx, shell.match);
      if (shell.paused) drawPaused(ctx);
    }
  },
};

function draw() {
  SCREEN_PAINTERS[shell.screen]?.();
}

// ------------------------------------------------------------------- boot

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');

if (shotName) {
  // Screenshot mode: stage one deterministic frame and hold it.
  const staged = stageShot(shotName, Number(params.get('seed') || 7));
  shell.match = staged.match;
  shell.screen = staged.screen;
  Object.assign(ui, staged.ui);
  draw();
  window.__shotReady = true;
  window.__game = { match: shell.match, ui, get screen() { return shell.screen; } };
} else {
  window.__game = {
    get match() { return shell.match; },
    ui,
    get screen() { return shell.screen; },
  };
  // Losing the tab mid-match pauses instead of conceding while away.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && shell.screen === 'match') shell.paused = true;
  });

  let last = performance.now();
  let accumulator = 0;
  const frame = (now) => {
    requestAnimationFrame(frame);
    input.now = now / 1000;
    accumulator += Math.min(0.1, (now - last) / 1000);
    last = now;
    if (tapped(input, 'm')) audio.toggleMute();
    while (accumulator >= STEP) {
      accumulator -= STEP;
      SCREEN_STEPS[shell.screen]?.();
      input.pressed.clear();
      input.click = null;
    }
    draw();
  };
  requestAnimationFrame(frame);
}

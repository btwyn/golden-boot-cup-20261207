// Golden Boot Cup entry point: screen state machine, the fixed-step
// loop, translation of raw input into match input, sound cues, cup
// progression and localStorage records.
import { CUP_ROUNDS, DIFFICULTIES, STEP, TALENTS, VIEW } from './config.js';
import { clamp } from './rng.js';
import { createInput, held, moveVector, tapped } from './input.js';
import { createAudio } from './audio.js';
import { createMatch, matchGrade, stepMatch } from './match.js';
import { drawMatchScene, unproject } from './render.js';
import {
  drawHowTo, drawPaused, drawResults, drawShootout, drawTalentPick, drawTitle,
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
const freshRecords = () => ({ cups: 0, wins: 0, goals: 0, bestGrade: '', quests: 0 });

function loadSave() {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}');
    return {
      records: { ...freshRecords(), ...(raw.records || {}) },
      cupRound: clamp(raw.cupRound ?? 0, 0, 3),
      talents: Array.isArray(raw.talents) ? raw.talents : [],
      difficulty: clamp(raw.difficulty ?? 1, 0, 2),
    };
  } catch {
    return { records: freshRecords(), cupRound: 0, talents: [], difficulty: 1 };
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
  resultsPrompt: 'Press ENTER to continue',
  talentChoices: [],
  talentIndex: 0,
};

let screen = 'title';
let paused = false;
let cupMode = true;
let resultRecorded = false;
let match = demoMatch();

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
  cupMode = cup;
  resultRecorded = false;
  match = createMatch({
    seed: (Date.now() % 1000000) + 7,
    round: CUP_ROUNDS[cup ? ui.cupRound : Math.floor(Math.random() * 4)],
    difficulty: DIFFICULTIES[ui.difficulty],
    cup,
    talents: save.talents,
  });
  screen = 'match';
  paused = false;
  audio.unlock();
  audio.whistle();
  announce(`${match.round.round}: Harbour City versus ${match.round.name}. Kick off!`);
}

function toTitle() {
  screen = 'title';
  match = demoMatch();
}

// --------------------------------------------------------- cup progression

function recordResult() {
  if (resultRecorded) return;
  resultRecorded = true;
  save.records.goals += match.score[0];
  save.records.quests += match.quests.filter((q) => q.done).length;
  if (match.winner === 0) save.records.wins += 1;
  const grade = matchGrade(match);
  const rank = { S: 4, A: 3, B: 2, C: 1 };
  if ((rank[grade] ?? 0) > (rank[save.records.bestGrade] ?? 0)) {
    save.records.bestGrade = grade;
  }
  ui.records = save.records;
  persist();
}

function resetCupRun() {
  save.cupRound = 0;
  save.talents = [];
  ui.cupRound = 0;
  ui.records = save.records;
  persist();
  toTitle();
}

function afterResults() {
  recordResult();
  if (!cupMode) {
    toTitle();
    return;
  }
  if (match.winner !== 0) {
    resetCupRun(); // knocked out: the road restarts next time
    return;
  }
  if (ui.cupRound >= 3) {
    save.records.cups += 1; // champions
    resetCupRun();
    return;
  }
  ui.cupRound += 1;
  save.cupRound = ui.cupRound;
  persist();
  // Draft: three talents the run does not already hold.
  const pool = TALENTS.filter((t) => !save.talents.includes(t.id));
  ui.talentChoices = [];
  while (ui.talentChoices.length < 3 && pool.length) {
    ui.talentChoices.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  ui.talentIndex = 0;
  screen = 'talent';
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

let shootWasHeld = false;

/** Translate raw devices into the shape stepMatch() understands. */
function matchInput() {
  const shootHeld = held(input, ' ', 'l') || input.mouse.rightDown;
  const shaped = {
    move: moveVector(input),
    sprint: held(input, 'shift'),
    passPressed: tapped(input, 'j', 'z') || input.click?.button === 0,
    throughPressed: tapped(input, 'k', 'x'),
    shootHeld,
    shootReleased: shootWasHeld && !shootHeld,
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
  shootWasHeld = shootHeld;
  return shaped;
}

/** Play the sound cues the simulation queued this step. */
function drainAudio() {
  for (const event of match.events) {
    const [name, arg] = event.split(':');
    if (name === 'whistle') audio.whistle(arg === 'long');
    else if (name === 'kick') audio.kick(Number(arg) || 0.5);
    else if (name === 'cheer') audio.cheer(arg === 'big');
    else if (name === 'groan') audio.groan();
    else if (name === 'post') audio.post();
    else if (name === 'bounce') audio.bounce();
    else if (name === 'tackle') audio.tackle();
    else if (name === 'card') audio.card();
  }
  match.events.length = 0;
  audio.setCrowd(screen === 'match' ? match.crowd : 0.2);
}

// ------------------------------------------------------------- screen logic

function titleStep() {
  stepMatch(match, { move: { x: 0, y: 0 }, sprint: false }, STEP);
  match.events.length = 0;
  if (match.phase === 'fulltime') match = demoMatch();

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
  if (chosen === 0) startMatch(true);
  else if (chosen === 1) startMatch(false);
  else if (chosen === 2) {
    ui.difficulty = (ui.difficulty + 1) % 3;
    save.difficulty = ui.difficulty;
    persist();
    audio.click();
  } else if (chosen === 3) {
    screen = 'howto';
  }
}

function matchStep() {
  if (tapped(input, 'p')) paused = !paused;
  if (paused) {
    if (tapped(input, 'escape')) {
      paused = false;
      toTitle();
    }
    return;
  }
  stepMatch(match, matchInput(), STEP);
  drainAudio();
  if (match.phase === 'fulltime') {
    recordResult();
    ui.resultsPrompt = !cupMode
      ? 'Press ENTER to return to the title'
      : match.winner === 0 && ui.cupRound >= 3
        ? 'Press ENTER — CHAMPIONS!'
        : match.winner === 0
          ? 'Press ENTER for the talent draft'
          : 'Press ENTER — the cup run ends here';
    screen = 'results';
    announce(`Full time. Harbour City ${match.score[0]}, ${match.round.name} ${match.score[1]}.`);
  }
}

function resultsStep() {
  if (tapped(input, 'enter', ' ') || input.click) afterResults();
}

function talentStep() {
  if (tapped(input, 'arrowright', 'd')) ui.talentIndex = (ui.talentIndex + 1) % 3;
  if (tapped(input, 'arrowleft', 'a')) ui.talentIndex = (ui.talentIndex + 2) % 3;
  if (tapped(input, '1')) pickTalent(0);
  else if (tapped(input, '2')) pickTalent(1);
  else if (tapped(input, '3')) pickTalent(2);
  else if (tapped(input, 'enter', ' ')) pickTalent(ui.talentIndex);
  else if (input.click) {
    const { x, y } = input.click;
    if (y > 280 && y < 580) {
      const index = Math.floor((x - 215) / 300);
      if (index >= 0 && index < 3) pickTalent(index);
    }
  }
}

function draw() {
  if (screen === 'title') drawTitle(ctx, match, ui);
  else if (screen === 'howto') drawHowTo(ctx, match);
  else if (screen === 'results') drawResults(ctx, match, ui);
  else if (screen === 'talent') drawTalentPick(ctx, match, ui);
  else if (match.phase === 'shootout') drawShootout(ctx, match, match.time);
  else {
    drawMatchScene(ctx, match);
    if (paused) drawPaused(ctx);
  }
}

// ------------------------------------------------------------------- boot

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');

if (shotName) {
  // Screenshot mode: stage one deterministic frame and hold it.
  const staged = stageShot(shotName, Number(params.get('seed') || 7));
  match = staged.match;
  screen = staged.screen;
  Object.assign(ui, staged.ui);
  draw();
  window.__shotReady = true;
  window.__game = { match, ui, get screen() { return screen; } };
} else {
  window.__game = {
    get match() { return match; },
    ui,
    get screen() { return screen; },
  };
  // Losing the tab mid-match pauses instead of conceding while away.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'match') paused = true;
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
      if (screen === 'title' || screen === 'howto') {
        if (screen === 'howto' && tapped(input, 'escape', 'enter')) screen = 'title';
        else titleStep();
      } else if (screen === 'match') matchStep();
      else if (screen === 'results') resultsStep();
      else if (screen === 'talent') talentStep();
      input.pressed.clear();
      input.click = null;
    }
    draw();
  };
  requestAnimationFrame(frame);
}

// Menu screens painted over the live stadium: title, how to play,
// results with the stat tally, grade breakdown and quests, the talent
// draft between cup matches, the penalty shootout and the pause card.
import { CUP_ROUNDS, DIFFICULTIES, PLAYER_TEAM, VIEW } from './config.js';
import { clamp, clockText } from './rng.js';
import {
  card, drawMatchScene, drawMomentum, drawScoreboard, font,
} from './render.js';
import { matchGrade, matchGradeBreakdown, tiredestOutfield } from './match.js';

const TAU = Math.PI * 2;
const INK = '#1c2b1e';
const FADED = '#5a7260';

function dim(ctx, alpha) {
  ctx.fillStyle = `rgba(20,40,25,${alpha})`;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}

function centred(ctx, value, x, y, size, weight, colour, maxWidth) {
  ctx.font = font(size, weight);
  ctx.fillStyle = colour;
  ctx.textAlign = 'center';
  if (maxWidth) ctx.fillText(value, x, y, maxWidth);
  else ctx.fillText(value, x, y);
}

function outlinedTitle(ctx, value, y, size, fill) {
  ctx.font = font(size, 900);
  ctx.textAlign = 'center';
  ctx.lineWidth = Math.max(6, size / 8);
  ctx.strokeStyle = 'rgba(20,60,30,0.88)';
  ctx.strokeText(value, 640, y);
  ctx.fillStyle = fill;
  ctx.fillText(value, 640, y);
}

// ------------------------------------------------------------------- title

export function drawTitle(ctx, m, ui) {
  drawMatchScene(ctx, m, { bare: true, hideActive: true });
  drawScoreboard(ctx, m);
  drawMomentum(ctx, m);

  // A cream wash rising from the bottom so type reads over grass.
  const wash = ctx.createLinearGradient(0, 120, 0, 800);
  wash.addColorStop(0, 'rgba(255,250,238,0)');
  wash.addColorStop(0.45, 'rgba(255,250,238,0.28)');
  wash.addColorStop(1, 'rgba(255,250,238,0.62)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 120, VIEW.width, 680);

  const gold = ctx.createLinearGradient(0, 180, 0, 260);
  gold.addColorStop(0, '#ffe066');
  gold.addColorStop(1, '#f08c00');
  outlinedTitle(ctx, 'GOLDEN BOOT CUP', 252, 92, gold);
  centred(ctx, PLAYER_TEAM.motto, 640, 288, 21, 800, INK);
  centred(
    ctx,
    '4 cup rounds · 8 readable opponent states · 12 match quests · 3 talents to draft',
    640, 314, 15, 700, '#3d5a3d',
  );

  drawMenuCard(ctx, ui);
  drawRecordsCard(ctx, ui);
  drawRoadCard(ctx, ui);
  drawBootRace(ctx, ui);

  centred(
    ctx,
    'WASD move · SHIFT sprint · J pass / tackle · K through-ball / slide · hold SPACE to shoot · Q switch · mouse aims',
    640, 614, 14.5, 700, '#33502f',
  );
  centred(ctx, 'Enter or click to choose · M mute · P pause', 640, 640, 13, 600, FADED);
}

function menuItems(ui) {
  return [
    ui.cupRound > 0 ? `CONTINUE CUP — ${CUP_ROUNDS[ui.cupRound].round}` : 'PLAY THE CUP',
    'QUICK MATCH',
    `DIFFICULTY: ${DIFFICULTIES[ui.difficulty].name}`,
    'HOW TO PLAY',
  ];
}

function drawMenuCard(ctx, ui) {
  // Row geometry must stay in step with click handling in main.js
  // (rows start at y=356, each 46px tall).
  card(ctx, 440, 340, 400, 216);
  menuItems(ui).forEach((label, i) => {
    const y = 386 + i * 46;
    const selected = i === ui.menuIndex;
    if (selected) {
      ctx.fillStyle = PLAYER_TEAM.shirt;
      ctx.beginPath();
      ctx.roundRect(462, y - 30, 356, 40, 10);
      ctx.fill();
    }
    centred(ctx, (selected ? '▶ ' : '') + label, 640, y, 21, 900, selected ? '#ffffff' : INK);
  });
}

function drawRecordsCard(ctx, ui) {
  card(ctx, 36, 340, 330, 216);
  ctx.textAlign = 'left';
  ctx.font = font(14, 900);
  ctx.fillStyle = INK;
  ctx.fillText('CLUB RECORDS', 58, 372);
  const rows = [
    ['Cups lifted', ui.records.cups],
    ['Matches won', ui.records.wins],
    ['Goals scored', ui.records.goals],
    ['Best grade', ui.records.bestGrade || '—'],
    ['Quests done', ui.records.quests],
  ];
  rows.forEach(([label, value], i) => {
    const y = 404 + i * 30;
    ctx.font = font(15, 600);
    ctx.fillStyle = '#4a5a4a';
    ctx.textAlign = 'left';
    ctx.fillText(label, 58, y);
    ctx.font = font(16, 900);
    ctx.fillStyle = INK;
    ctx.textAlign = 'right';
    ctx.fillText(String(value), 344, y);
  });
}

function drawRoadCard(ctx, ui) {
  card(ctx, 914, 340, 330, 216);
  ctx.textAlign = 'left';
  ctx.font = font(14, 900);
  ctx.fillStyle = INK;
  ctx.fillText('THE ROAD TO THE FINAL', 936, 372);
  drawTrophy(ctx, 1214, 362, 1);
  CUP_ROUNDS.forEach((round, i) => {
    const y = 404 + i * 40;
    const result = ui.cupResults?.[i];
    const beaten = Boolean(result) || i < ui.cupRound;
    ctx.fillStyle = round.shirt;
    ctx.beginPath();
    ctx.roundRect(936, y - 17, 30, 24, 5);
    ctx.fill();
    centred(ctx, round.short, 951, y, 10.5, 900, round.shirt === '#f2f2f2' ? '#20242c' : '#ffffff');
    ctx.textAlign = 'left';
    ctx.fillStyle = beaten ? '#0e9f6e' : INK;
    ctx.font = font(15, 800);
    ctx.fillText(`${beaten ? '✓ ' : ''}${round.name}`, 976, y - 2);
    ctx.font = font(11, 600);
    ctx.fillStyle = '#6a7a6a';
    ctx.fillText(round.round, 976, y + 13);
    if (result) {
      ctx.textAlign = 'right';
      ctx.font = font(15, 900);
      ctx.fillStyle = result.us > result.them ? '#0e9f6e' : '#c0392b';
      ctx.fillText(`${result.us}–${result.them}`, 1224, y);
    } else if (i === ui.cupRound) {
      ctx.textAlign = 'right';
      ctx.font = font(11, 800);
      ctx.fillStyle = PLAYER_TEAM.shirtDark;
      ctx.fillText('NEXT', 1224, y);
    }
  });
}

/** Small gold cup for the road card header, drawn, never emoji. */
function drawTrophy(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = '#ffd23f';
  ctx.strokeStyle = '#b97f10';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-11, -12);
  ctx.lineTo(11, -12);
  ctx.lineTo(8, 2);
  ctx.quadraticCurveTo(0, 8, -8, 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-12, -6, 5, Math.PI * 0.5, Math.PI * 1.5, true);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(12, -6, 5, Math.PI * 1.5, Math.PI * 0.5, true);
  ctx.stroke();
  ctx.fillRect(-2, 6, 4, 6);
  ctx.fillRect(-9, 12, 18, 4);
  ctx.restore();
}

/** The Golden Boot race: who is leading the cup's scoring charts. */
function drawBootRace(ctx, ui) {
  card(ctx, 36, 562, 1208, 32);
  const entries = Object.entries(ui.cupScorers ?? {})
    .map(([num, goals]) => ({ num: Number(num), goals }))
    .sort((a, b) => b.goals - a.goals || a.num - b.num)
    .slice(0, 3);
  let line = '★  GOLDEN BOOT RACE';
  if (!entries.length) {
    line += '   —   no goals yet. The boot is up for grabs.';
  } else {
    line += '   —   ' + entries
      .map((entry, i) => `${i === 0 ? '★ ' : ''}No.${entry.num}  ${entry.goals}`)
      .join('      ·      ');
  }
  centred(ctx, line, 640, 587, 15, 900, INK);
}

// ----------------------------------------------------------------- how to

const HOW_TO_LINES = [
  ['Move', 'WASD or arrow keys — the ringed player is yours'],
  ['Sprint', 'Hold SHIFT. Watch the stamina bar; tired legs slow down'],
  ['Pass', 'J or left-click. Aims at the team-mate nearest your mouse'],
  ['Through-ball', 'K slips it into space for a runner to chase'],
  ['Shoot', 'Hold SPACE (or right mouse) to charge, release to strike'],
  ['', 'Shots rise with power — overcharge and you sky it'],
  ['Tackle', 'J lunges for the ball when defending'],
  ['Slide tackle', 'K slides in: longer reach, real foul risk'],
  ['Switch', 'Q hands control to the team-mate nearest the ball'],
  ['Mouse', 'Aims passes and picks your corner when shooting'],
];

export function drawHowTo(ctx, m) {
  drawMatchScene(ctx, m, { bare: true, hideActive: true });
  dim(ctx, 0.45);
  card(ctx, 290, 120, 700, 560);
  centred(ctx, 'HOW TO PLAY', 640, 182, 38, 900, INK);

  ctx.textAlign = 'left';
  HOW_TO_LINES.forEach(([key, text], i) => {
    const y = 232 + i * 36;
    ctx.font = font(16, 900);
    ctx.fillStyle = PLAYER_TEAM.shirtDark;
    ctx.fillText(key, 350, y);
    ctx.font = font(15.5, 600);
    ctx.fillStyle = '#2c3e2c';
    ctx.fillText(text, 490, y);
  });

  centred(
    ctx,
    'Arcade rules: no offside. Throw-ins, corners, goal kicks and free kicks all apply.',
    640, 612, 15, 700, FADED,
  );
  centred(
    ctx,
    'Two 75-second halves. Level in the cup? Penalties. Press ESC to go back.',
    640, 638, 15, 700, FADED,
  );
}

// ----------------------------------------------------------------- results

function resultHeadline(m) {
  if (m.shootout) return m.winner === 0 ? 'WON ON PENALTIES!' : 'OUT ON PENALTIES';
  if (m.winner === 0) return 'VICTORY!';
  return m.winner === 1 ? 'DEFEAT' : 'DRAW';
}

function statRows(m) {
  const total = m.stats[0].possession + m.stats[1].possession || 1;
  const share = (team) => Math.round((m.stats[team].possession / total) * 100) + '%';
  const pair = (key) => [m.stats[0][key], m.stats[1][key]];
  return [
    ['Shots', ...pair('shots')],
    ['On target', ...pair('onTarget')],
    ['Possession', share(0), share(1)],
    ['Passes', `${m.stats[0].passOk}/${m.stats[0].passes}`, `${m.stats[1].passOk}/${m.stats[1].passes}`],
    ['Tackles won', ...pair('tackles')],
    ['Saves', ...pair('saves')],
    ['Fouls', ...pair('fouls')],
    ['Corners', ...pair('corners')],
  ];
}

export function drawResults(ctx, m, ui) {
  drawMatchScene(ctx, m, { bare: true, hideActive: true, noBanner: true });
  dim(ctx, 0.38);
  card(ctx, 330, 108, 620, 584);

  const headlineColour = m.winner === 0 ? '#0e9f6e' : m.winner === 1 ? '#c0392b' : INK;
  centred(ctx, resultHeadline(m), 640, 176, 46, 900, headlineColour);
  centred(
    ctx, `${PLAYER_TEAM.name}  ${m.score[0]} — ${m.score[1]}  ${m.round.name}`,
    640, 220, 30, 900, INK,
  );
  if (m.scorers.length) {
    const text = m.scorers
      .map((s) => `${s.team === 0 ? 'HAR' : m.round.short} No.${s.num} ${Math.floor(s.clock / 60)}'`)
      .join('   ·   ');
    centred(ctx, text, 640, 248, 14, 700, FADED, 580);
  }
  if (m.weather) {
    centred(ctx, m.weather.label, 640, 268, 12, 700, '#8a9484');
  }

  statRows(m).forEach(([label, ours, theirs], i) => {
    const y = 298 + i * 30;
    ctx.font = font(17, 900);
    ctx.fillStyle = PLAYER_TEAM.shirtDark;
    ctx.textAlign = 'right';
    ctx.fillText(String(ours), 560, y);
    centred(ctx, label.toUpperCase(), 640, y, 14.5, 700, FADED);
    ctx.font = font(17, 900);
    ctx.fillStyle = '#8a3b2e';
    ctx.textAlign = 'left';
    ctx.fillText(String(theirs), 720, y);
  });

  drawResultsQuests(ctx, m);
  drawGradePanel(ctx, m);
  centred(ctx, ui.resultsPrompt, 640, 674, 16, 800, INK);
}

function drawResultsQuests(ctx, m) {
  ctx.textAlign = 'left';
  ctx.font = font(14, 900);
  ctx.fillStyle = INK;
  ctx.fillText('QUESTS', 386, 552);
  m.quests.forEach((quest, i) => {
    const y = 578 + i * 24;
    ctx.font = font(14, 800);
    ctx.fillStyle = quest.done ? '#0e9f6e' : '#b0a696';
    ctx.fillText(quest.done ? '✓' : '✗', 386, y);
    ctx.fillStyle = quest.done ? INK : '#9a917f';
    ctx.font = font(14, 600);
    ctx.fillText(`${quest.name} — ${quest.text}`, 408, y, 300);
  });
}

/** Grade letter with the itemised points that produced it. */
function drawGradePanel(ctx, m) {
  const { rows, points } = matchGradeBreakdown(m);
  const grade = matchGrade(m);
  centred(ctx, 'MATCH GRADE', 838, 552, 15, 800, FADED);
  const gradeColour = grade === 'S' ? '#f08c00' : grade === 'A' ? '#0e9f6e' : '#14619f';
  centred(ctx, grade, 806, 628, 76, 900, gradeColour);
  ctx.textAlign = 'left';
  rows.forEach(([label, value], i) => {
    const y = 578 + i * 17;
    ctx.font = font(11.5, 600);
    ctx.fillStyle = '#6a7a6a';
    ctx.fillText(label, 848, y);
    ctx.font = font(11.5, 900);
    ctx.fillStyle = value > 0 ? '#0e9f6e' : value < 0 ? '#c0392b' : '#9a917f';
    ctx.textAlign = 'right';
    ctx.fillText((value > 0 ? '+' : '') + Math.round(value), 930, y);
    ctx.textAlign = 'left';
  });
  centred(ctx, `${Math.round(points)} pts`, 806, 650, 13, 800, FADED);
}

// ---------------------------------------------------------------- cup table

const TABLE_CLUBS = [PLAYER_TEAM, ...CUP_ROUNDS];
const TABLE_COLS = [
  ['P', 700], ['W', 748], ['D', 796], ['L', 844],
  ['GF', 892], ['GA', 940], ['GD', 988], ['PTS', 1036],
];

const tablePoints = (row) => row.w * 3 + row.d;

/** Standings after the round just played, best first, Harbour in blue. */
export function drawCupTable(ctx, m, ui) {
  drawMatchScene(ctx, m, { bare: true, hideActive: true, noBanner: true });
  dim(ctx, 0.42);
  card(ctx, 220, 84, 840, 632);

  const played = ui.cupRound - 1;
  const last = ui.cupResults?.[played];
  centred(ctx, 'CUP TABLE', 640, 148, 40, 900, INK);
  if (last && played >= 0) {
    centred(
      ctx,
      `After ${CUP_ROUNDS[played].round} — Harbour City ${last.us}–${last.them} ${CUP_ROUNDS[played].name}`,
      640, 178, 15, 700, FADED,
    );
  }

  const rows = TABLE_CLUBS.map((club) => {
    const row = ui.cupTable?.[club.short] ?? { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
    return { club, ...row, gd: row.gf - row.ga, pts: tablePoints(row) };
  }).sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf);

  ctx.font = font(13, 900);
  ctx.fillStyle = FADED;
  ctx.textAlign = 'left';
  ctx.fillText('CLUB', 300, 216);
  for (const [label, x] of TABLE_COLS) {
    ctx.textAlign = 'right';
    ctx.fillText(label, x, 216);
  }

  rows.forEach((row, i) => {
    const y = 252 + i * 42;
    if (row.club.short === PLAYER_TEAM.short) {
      ctx.fillStyle = 'rgba(29,127,214,0.12)';
      ctx.beginPath();
      ctx.roundRect(268, y - 26, 784, 36, 8);
      ctx.fill();
    }
    ctx.fillStyle = row.club.shirt;
    ctx.beginPath();
    ctx.roundRect(276, y - 22, 30, 24, 5);
    ctx.fill();
    centred(ctx, row.club.short, 291, y, 10.5, 900, row.club.shirt === '#f2f2f2' ? '#20242c' : '#ffffff');
    ctx.textAlign = 'left';
    ctx.font = font(16, 800);
    ctx.fillStyle = INK;
    ctx.fillText(`${i + 1}.  ${row.club.name}`, 316, y);
    const values = [row.p, row.w, row.d, row.l, row.gf, row.ga, row.gd, row.pts];
    ctx.font = font(16, 900);
    values.forEach((value, j) => {
      ctx.textAlign = 'right';
      ctx.fillStyle = j === values.length - 1 ? PLAYER_TEAM.shirtDark : INK;
      ctx.fillText(String(value), TABLE_COLS[j][1], y);
    });
  });

  const scorers = Object.entries(ui.cupScorers ?? {})
    .map(([num, goals]) => ({ num: Number(num), goals }))
    .sort((a, b) => b.goals - a.goals || a.num - b.num)
    .slice(0, 3);
  centred(ctx, 'GOLDEN BOOT RACE', 640, 500, 14, 900, FADED);
  const race = scorers.length
    ? scorers.map((s, i) => `${i === 0 ? '★ ' : ''}No.${s.num} — ${s.goals}`).join('      ·      ')
    : 'No goals yet — the boot is up for grabs.';
  centred(ctx, race, 640, 528, 17, 800, INK);

  const next = CUP_ROUNDS[ui.cupRound];
  if (next) {
    centred(ctx, `NEXT — ${next.round}: Harbour City v ${next.name}`, 640, 580, 17, 900, PLAYER_TEAM.shirtDark);
    centred(ctx, next.blurb, 640, 606, 14, 700, FADED, 780);
  }
  centred(ctx, 'Press ENTER for the talent draft', 640, 690, 16, 800, INK);
}

// ------------------------------------------------------- half-time subs

export function drawHalftimeSubs(ctx, m) {
  if (m.phase !== 'halftime') return;
  card(ctx, 340, 420, 600, 196);
  centred(ctx, 'HALF-TIME SUBS', 640, 458, 22, 900, INK);
  const tired = tiredestOutfield(m);
  if (tired) {
    centred(
      ctx,
      `No.${tired.num} is running on ${Math.round(tired.stamina * 100)}% stamina — fresh legs are waiting.`,
      640, 488, 15, 700, FADED,
    );
  }
  m.subs.forEach((sub, i) => {
    const y = 522 + i * 26;
    ctx.textAlign = 'left';
    ctx.font = font(15, 800);
    ctx.fillStyle = sub.used ? '#9a917f' : INK;
    ctx.fillText(`${i + 1} · No.${sub.num}  ${sub.role}`, 400, y);
    ctx.textAlign = 'right';
    ctx.font = font(13, 700);
    ctx.fillStyle = sub.used ? '#b0a696' : '#0e9f6e';
    ctx.fillText(sub.used ? 'USED' : 'READY', 880, y);
  });
  centred(ctx, 'Press 1 / 2 / 3 to make a change — or wait for the whistle', 640, 592, 14, 700, FADED);
}

// ------------------------------------------------------------------ talent

export function drawTalentPick(ctx, m, ui) {
  drawMatchScene(ctx, m, { bare: true, hideActive: true });
  dim(ctx, 0.42);
  outlinedTitle(ctx, 'PICK A TALENT', 190, 44, '#ffd23f');
  const next = CUP_ROUNDS[ui.cupRound];
  centred(ctx, `Next up: ${next.name} — ${next.blurb}`, 640, 226, 17, 700, '#ffffff');

  // Card geometry must stay in step with click handling in main.js
  // (cards at x = 215 + i*300, y 280..580).
  ui.talentChoices.forEach((talent, i) => drawTalentCard(ctx, talent, i, i === ui.talentIndex));

  centred(
    ctx, 'Talents stack for the whole cup run. Arrow keys + Enter, or click.',
    640, 640, 15, 700, '#ffffff',
  );
}

function drawTalentCard(ctx, talent, index, selected) {
  const x = 215 + index * 300;
  card(ctx, x, 280, 270, 300, selected ? '#fff3cf' : 'rgba(255,250,238,0.94)');
  if (selected) {
    ctx.strokeStyle = '#f08c00';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(x, 280, 270, 300, 12);
    ctx.stroke();
  }
  centred(ctx, talent.icon, x + 135, 392, 64, 900, PLAYER_TEAM.shirt);
  centred(ctx, talent.name, x + 135, 452, 24, 900, INK);
  ctx.font = font(15.5, 600);
  ctx.fillStyle = '#4a5a4a';
  ctx.textAlign = 'center';
  wrapText(ctx, talent.text, x + 135, 490, 220, 22);
  centred(ctx, `PRESS ${index + 1}`, x + 135, 552, 13, 800, '#8a9484');
}

function wrapText(ctx, text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      ctx.fillText(line, cx, yy);
      yy += lineHeight;
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) ctx.fillText(line, cx, yy);
}

// ------------------------------------------------------------- shootout

const GOAL = { x: 290, y: 210, w: 700, h: 330 };
const aimPointX = (s) => GOAL.x + ((s.aimX + 1) / 2) * GOAL.w;
const aimPointY = (s) => GOAL.y + (1 - (s.aimY + 1) / 2) * GOAL.h;

export function drawShootout(ctx, m, time) {
  const s = m.shootout;
  const myTurn = s.turn % 2 === 0;
  paintShootoutBackdrop(ctx, m);
  paintGoalFrame(ctx);
  paintShootoutKeeper(ctx, m, s, myTurn);
  paintShootoutBall(ctx, s, time);
  if (s.phase === 'aim' && myTurn) paintAimReticle(ctx, s);
  paintShootoutCard(ctx, m, s);
  paintShootoutPrompt(ctx, s, myTurn);
}

function paintShootoutBackdrop(ctx, m) {
  // Behind-the-spot view: sky, stand, then grass. Sky follows weather.
  const sky = ctx.createLinearGradient(0, 0, 0, 800);
  sky.addColorStop(0, m.weather?.skyTop ?? '#7ec8f7');
  sky.addColorStop(0.42, m.weather?.skyBottom ?? '#cdeffd');
  sky.addColorStop(0.43, m.weather?.grassB ?? '#43aa52');
  sky.addColorStop(1, '#35853f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = '#2c4356';
  ctx.fillRect(0, 60, VIEW.width, 120);
  centred(ctx, '★ PENALTY SHOOTOUT ★', 640, 100, 20, 900, '#f4d35e');
  // Penalty-box lines converging toward the goal.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(120, 800);
  ctx.lineTo(330, 545);
  ctx.lineTo(950, 545);
  ctx.lineTo(1160, 800);
  ctx.stroke();
}

function paintGoalFrame(ctx) {
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(GOAL.x, GOAL.y, GOAL.w, GOAL.h);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 14; i += 1) {
    const x = GOAL.x + (GOAL.w / 14) * i;
    ctx.beginPath();
    ctx.moveTo(x, GOAL.y);
    ctx.lineTo(x, GOAL.y + GOAL.h);
    ctx.stroke();
  }
  for (let i = 1; i < 7; i += 1) {
    const y = GOAL.y + (GOAL.h / 7) * i;
    ctx.beginPath();
    ctx.moveTo(GOAL.x, y);
    ctx.lineTo(GOAL.x + GOAL.w, y);
    ctx.stroke();
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(GOAL.x, GOAL.y, GOAL.w, GOAL.h);
}

function paintShootoutKeeper(ctx, m, s, myTurn) {
  const diving = s.phase === 'flight' || s.phase === 'result';
  const progress = diving ? clamp(s.t / 0.45, 0, 1) : 0;
  const kit = myTurn ? m.round.keeper : PLAYER_TEAM.keeper;
  drawBigKeeper(
    ctx,
    640 + s.keeperDive * 250 * progress,
    GOAL.y + GOAL.h - 60 - Math.abs(s.keeperDive) * 90 * progress,
    kit,
    s.keeperDive * progress,
  );
}

function paintShootoutBall(ctx, s, time) {
  const spot = { x: 640, y: 700 };
  const diving = s.phase === 'flight' || s.phase === 'result';
  let bx = spot.x;
  let by = spot.y;
  let br = 26;
  if (diving) {
    const t = clamp(s.t / 0.5, 0, 1);
    bx = spot.x + (aimPointX(s) - spot.x) * t;
    by = spot.y + (aimPointY(s) - spot.y) * t - Math.sin(t * Math.PI) * 30;
    br = 26 - t * 13;
  }
  ctx.fillStyle = 'rgba(15,50,20,0.35)';
  ctx.beginPath();
  ctx.ellipse(bx, by + br * 0.9, br * 0.9, br * 0.3, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(bx, by, br, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#20242c';
  ctx.beginPath();
  ctx.arc(bx, by, br * 0.36, 0, TAU);
  ctx.fill();
  for (let i = 0; i < 4; i += 1) {
    const a = time * 2 + (i * TAU) / 4;
    ctx.beginPath();
    ctx.arc(bx + Math.cos(a) * br * 0.62, by + Math.sin(a) * br * 0.62, br * 0.24, 0, TAU);
    ctx.fill();
  }
}

function paintAimReticle(ctx, s) {
  const ax = aimPointX(s);
  const ay = aimPointY(s);
  ctx.strokeStyle = '#e23b3b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(ax, ay, 18, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  for (const [x1, y1, x2, y2] of [
    [ax - 26, ay, ax - 8, ay], [ax + 8, ay, ax + 26, ay],
    [ax, ay - 26, ax, ay - 8], [ax, ay + 8, ax, ay + 26],
  ]) {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
}

function paintShootoutCard(ctx, m, s) {
  card(ctx, 440, 16, 400, 54);
  const scored = s.kicks.map((kicks) => kicks.filter(Boolean).length);
  centred(
    ctx, `${PLAYER_TEAM.short} ${scored[0]} — ${scored[1]} ${m.round.short}`,
    640, 40, 17, 900, INK,
  );
  drawPips(ctx, s.kicks[0], 520, 58);
  drawPips(ctx, s.kicks[1], 760, 58);
}

function paintShootoutPrompt(ctx, s, myTurn) {
  const prompt = s.result
    || (myTurn
      ? 'Aim with the mouse — click or SPACE to shoot'
      : 'Pick a side: A / D to dive, keeper!');
  ctx.font = font(19, 800);
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(20,60,30,0.8)';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.strokeText(prompt, 640, 772);
  ctx.fillText(prompt, 640, 772);
  if (s.result) outlinedTitle(ctx, s.result, 160, 72, '#ffd23f');
}

function drawPips(ctx, kicks, cx, y) {
  for (let i = 0; i < Math.max(5, kicks.length); i += 1) {
    const x = cx + (i - 2) * 22;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, TAU);
    if (i < kicks.length) {
      ctx.fillStyle = kicks[i] ? '#37b24d' : '#e23b3b';
      ctx.fill();
    } else {
      ctx.strokeStyle = '#b0a696';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}

function drawBigKeeper(ctx, x, y, kit, lean) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(lean * 0.9);
  ctx.lineCap = 'round';

  // Legs, socks and shorts.
  ctx.strokeStyle = '#f2c79b';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(-16, 30); ctx.lineTo(-34, 84);
  ctx.moveTo(16, 30); ctx.lineTo(34, 84);
  ctx.stroke();
  ctx.strokeStyle = '#20242c';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(-28, 66); ctx.lineTo(-34, 84);
  ctx.moveTo(28, 66); ctx.lineTo(34, 84);
  ctx.stroke();
  ctx.fillStyle = '#20242c';
  ctx.beginPath();
  ctx.roundRect(-30, 6, 60, 34, 8);
  ctx.fill();

  // Arms spread wide with gloves, ready to dive either way.
  ctx.strokeStyle = '#f2c79b';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(-26, -38); ctx.lineTo(-78, -12);
  ctx.moveTo(26, -38); ctx.lineTo(78, -12);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  for (const gx of [-82, 82]) {
    ctx.beginPath();
    ctx.arc(gx, -10, 11, 0, TAU);
    ctx.fill();
  }

  // Shirt with a chest stripe, head, hair.
  ctx.fillStyle = kit;
  ctx.beginPath();
  ctx.roundRect(-34, -58, 68, 68, 12);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(-34, -34, 68, 10);
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath();
  ctx.arc(0, -78, 19, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#2b2118';
  ctx.beginPath();
  ctx.arc(0, -86, 18, Math.PI, TAU);
  ctx.fill();
  ctx.restore();
  ctx.lineCap = 'butt';
}

export function drawPaused(ctx) {
  dim(ctx, 0.5);
  card(ctx, 490, 320, 300, 150);
  centred(ctx, 'PAUSED', 640, 386, 36, 900, INK);
  centred(ctx, 'P to resume · ESC to quit to title', 640, 424, 15, 700, FADED);
}

export { clockText };

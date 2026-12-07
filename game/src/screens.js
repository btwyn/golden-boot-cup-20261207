// Menu screens painted over the live stadium: title, how to play,
// results with the stat tally and grade, the talent draft between cup
// matches, the penalty shootout and the pause card.
import { CUP_ROUNDS, DIFFICULTIES, PLAYER_TEAM, VIEW } from './config.js';
import { clamp, clockText } from './rng.js';
import {
  card, drawMatchScene, drawMomentum, drawScoreboard, font,
} from './render.js';
import { matchGrade } from './match.js';

const TAU = Math.PI * 2;
const INK = '#1c2b1e';
const FADED = '#5a7260';

function dim(ctx, alpha) {
  ctx.fillStyle = `rgba(20,40,25,${alpha})`;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}

export function drawTitle(ctx, m, ui) {
  drawMatchScene(ctx, m, { bare: true, hideActive: true });
  drawScoreboard(ctx, m);
  drawMomentum(ctx, m);

  // A cream wash rising from the bottom so the type reads over grass.
  const wash = ctx.createLinearGradient(0, 120, 0, 800);
  wash.addColorStop(0, 'rgba(255,250,238,0)');
  wash.addColorStop(0.45, 'rgba(255,250,238,0.28)');
  wash.addColorStop(1, 'rgba(255,250,238,0.62)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 120, VIEW.width, 680);

  ctx.textAlign = 'center';
  ctx.font = font(92, 900);
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(20,60,30,0.9)';
  ctx.strokeText('GOLDEN BOOT CUP', 640, 252);
  const gold = ctx.createLinearGradient(0, 180, 0, 260);
  gold.addColorStop(0, '#ffe066');
  gold.addColorStop(1, '#f08c00');
  ctx.fillStyle = gold;
  ctx.fillText('GOLDEN BOOT CUP', 640, 252);

  ctx.font = font(21, 800);
  ctx.fillStyle = INK;
  ctx.fillText(PLAYER_TEAM.motto, 640, 288);
  ctx.font = font(15, 700);
  ctx.fillStyle = '#3d5a3d';
  ctx.fillText(
    '4 cup rounds · 8 readable opponent states · 12 match quests · 3 talents to draft',
    640, 314,
  );

  // Menu card. Row geometry must stay in step with the click handling in
  // main.js (rows start at y=356, each 46px tall).
  const items = [
    ui.cupRound > 0 ? `CONTINUE CUP — ${CUP_ROUNDS[ui.cupRound].round}` : 'PLAY THE CUP',
    'QUICK MATCH',
    `DIFFICULTY: ${DIFFICULTIES[ui.difficulty].name}`,
    'HOW TO PLAY',
  ];
  card(ctx, 440, 340, 400, 216);
  items.forEach((label, i) => {
    const y = 386 + i * 46;
    if (i === ui.menuIndex) {
      ctx.fillStyle = PLAYER_TEAM.shirt;
      ctx.beginPath();
      ctx.roundRect(462, y - 30, 356, 40, 10);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
    } else {
      ctx.fillStyle = INK;
    }
    ctx.font = font(21, 900);
    ctx.fillText((i === ui.menuIndex ? '▶ ' : '') + label, 640, y);
  });

  drawRecordsCard(ctx, ui);
  drawRoadCard(ctx, ui);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#33502f';
  ctx.font = font(14.5, 700);
  ctx.fillText(
    'WASD move · SHIFT sprint · J pass / tackle · K through-ball / slide · hold SPACE to shoot · Q switch · mouse aims',
    640, 606,
  );
  ctx.font = font(13, 600);
  ctx.fillStyle = FADED;
  ctx.fillText('Enter or click to choose · M mute · P pause', 640, 632);
}

function drawRecordsCard(ctx, ui) {
  card(ctx, 36, 340, 330, 216);
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = font(14, 900);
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
  ctx.fillStyle = INK;
  ctx.font = font(14, 900);
  ctx.fillText('THE ROAD TO THE FINAL', 936, 372);
  CUP_ROUNDS.forEach((round, i) => {
    const y = 404 + i * 40;
    const beaten = i < ui.cupRound;
    ctx.fillStyle = round.shirt;
    ctx.beginPath();
    ctx.roundRect(936, y - 17, 30, 24, 5);
    ctx.fill();
    ctx.fillStyle = round.shirt === '#f2f2f2' ? '#20242c' : '#ffffff';
    ctx.font = font(10.5, 900);
    ctx.textAlign = 'center';
    ctx.fillText(round.short, 951, y);
    ctx.textAlign = 'left';
    ctx.fillStyle = beaten ? '#0e9f6e' : INK;
    ctx.font = font(15, 800);
    ctx.fillText(`${beaten ? '✓ ' : ''}${round.name}`, 976, y - 2);
    ctx.font = font(11, 600);
    ctx.fillStyle = '#6a7a6a';
    ctx.fillText(round.round, 976, y + 13);
  });
}

export function drawHowTo(ctx, m) {
  drawMatchScene(ctx, m, { bare: true, hideActive: true });
  dim(ctx, 0.45);
  card(ctx, 290, 120, 700, 560);
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = font(38, 900);
  ctx.fillText('HOW TO PLAY', 640, 182);

  const lines = [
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
  ctx.textAlign = 'left';
  lines.forEach(([key, text], i) => {
    const y = 232 + i * 36;
    ctx.font = font(16, 900);
    ctx.fillStyle = PLAYER_TEAM.shirtDark;
    ctx.fillText(key, 350, y);
    ctx.font = font(15.5, 600);
    ctx.fillStyle = '#2c3e2c';
    ctx.fillText(text, 490, y);
  });

  ctx.textAlign = 'center';
  ctx.font = font(15, 700);
  ctx.fillStyle = FADED;
  ctx.fillText('Arcade rules: no offside. Throw-ins, corners, goal kicks and free kicks all apply.', 640, 612);
  ctx.fillText('Two 75-second halves. Level in the cup? Penalties. Press ESC to go back.', 640, 638);
}

export function drawResults(ctx, m, ui) {
  drawMatchScene(ctx, m, { bare: true, hideActive: true, noBanner: true });
  dim(ctx, 0.38);
  card(ctx, 330, 108, 620, 584);
  ctx.textAlign = 'center';

  const won = m.winner === 0;
  ctx.font = font(46, 900);
  ctx.fillStyle = won ? '#0e9f6e' : m.winner === 1 ? '#c0392b' : INK;
  ctx.fillText(
    m.shootout
      ? (won ? 'WON ON PENALTIES!' : 'OUT ON PENALTIES')
      : won ? 'VICTORY!' : m.winner === 1 ? 'DEFEAT' : 'DRAW',
    640, 176,
  );
  ctx.font = font(30, 900);
  ctx.fillStyle = INK;
  ctx.fillText(`${PLAYER_TEAM.name}  ${m.score[0]} — ${m.score[1]}  ${m.round.name}`, 640, 220);
  if (m.scorers.length) {
    ctx.font = font(14, 700);
    ctx.fillStyle = FADED;
    const text = m.scorers
      .map((s) => `${s.team === 0 ? 'HAR' : m.round.short} No.${s.num} ${Math.floor(s.clock / 60)}'`)
      .join('   ·   ');
    ctx.fillText(text, 640, 248, 580);
  }

  // Stat tally: Harbour left, visitors right, labels down the middle.
  const possessionTotal = m.stats[0].possession + m.stats[1].possession || 1;
  const share = (team) => Math.round((m.stats[team].possession / possessionTotal) * 100) + '%';
  const rows = [
    ['Shots', m.stats[0].shots, m.stats[1].shots],
    ['On target', m.stats[0].onTarget, m.stats[1].onTarget],
    ['Possession', share(0), share(1)],
    ['Passes', `${m.stats[0].passOk}/${m.stats[0].passes}`, `${m.stats[1].passOk}/${m.stats[1].passes}`],
    ['Tackles won', m.stats[0].tackles, m.stats[1].tackles],
    ['Fouls', m.stats[0].fouls, m.stats[1].fouls],
    ['Corners', m.stats[0].corners, m.stats[1].corners],
  ];
  rows.forEach(([label, ours, theirs], i) => {
    const y = 292 + i * 34;
    ctx.font = font(17, 900);
    ctx.fillStyle = PLAYER_TEAM.shirtDark;
    ctx.textAlign = 'right';
    ctx.fillText(String(ours), 560, y);
    ctx.textAlign = 'center';
    ctx.font = font(14.5, 700);
    ctx.fillStyle = FADED;
    ctx.fillText(label.toUpperCase(), 640, y);
    ctx.textAlign = 'left';
    ctx.font = font(17, 900);
    ctx.fillStyle = '#8a3b2e';
    ctx.fillText(String(theirs), 720, y);
  });

  // Quests on the left, the match grade on the right.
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
    ctx.fillText(`${quest.name} — ${quest.text}`, 408, y);
  });
  const grade = matchGrade(m);
  ctx.textAlign = 'center';
  ctx.font = font(15, 800);
  ctx.fillStyle = FADED;
  ctx.fillText('MATCH GRADE', 838, 552);
  ctx.font = font(76, 900);
  ctx.fillStyle = grade === 'S' ? '#f08c00' : grade === 'A' ? '#0e9f6e' : '#14619f';
  ctx.fillText(grade, 838, 628);
  ctx.font = font(16, 800);
  ctx.fillStyle = INK;
  ctx.fillText(ui.resultsPrompt, 640, 674);
}

export function drawTalentPick(ctx, m, ui) {
  drawMatchScene(ctx, m, { bare: true, hideActive: true });
  dim(ctx, 0.42);
  ctx.textAlign = 'center';
  ctx.font = font(44, 900);
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(20,60,30,0.85)';
  ctx.strokeText('PICK A TALENT', 640, 190);
  ctx.fillStyle = '#ffd23f';
  ctx.fillText('PICK A TALENT', 640, 190);
  ctx.font = font(17, 700);
  ctx.fillStyle = '#ffffff';
  const next = CUP_ROUNDS[ui.cupRound];
  ctx.fillText(`Next up: ${next.name} — ${next.blurb}`, 640, 226);

  // Card geometry must stay in step with the click handling in main.js
  // (cards at x = 215 + i*300, y 280..580).
  ui.talentChoices.forEach((talent, i) => {
    const x = 215 + i * 300;
    const selected = i === ui.talentIndex;
    card(ctx, x, 280, 270, 300, selected ? '#fff3cf' : 'rgba(255,250,238,0.94)');
    if (selected) {
      ctx.strokeStyle = '#f08c00';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(x, 280, 270, 300, 12);
      ctx.stroke();
    }
    ctx.font = font(64, 900);
    ctx.fillStyle = PLAYER_TEAM.shirt;
    ctx.fillText(talent.icon, x + 135, 392);
    ctx.font = font(24, 900);
    ctx.fillStyle = INK;
    ctx.fillText(talent.name, x + 135, 452);
    ctx.font = font(15.5, 600);
    ctx.fillStyle = '#4a5a4a';
    wrapText(ctx, talent.text, x + 135, 490, 220, 22);
    ctx.font = font(13, 800);
    ctx.fillStyle = '#8a9484';
    ctx.fillText(`PRESS ${i + 1}`, x + 135, 552);
  });

  ctx.font = font(15, 700);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Talents stack for the whole cup run. Arrow keys + Enter, or click.', 640, 640);
}

function wrapText(ctx, text, cx, y, maxWidth, lineHeight) {
  let line = '';
  let yy = y;
  for (const word of text.split(' ')) {
    if (line && ctx.measureText(line + word).width > maxWidth) {
      ctx.fillText(line.trim(), cx, yy);
      yy += lineHeight;
      line = '';
    }
    line += word + ' ';
  }
  ctx.fillText(line.trim(), cx, yy);
}

// ------------------------------------------------------------- shootout

const GOAL = { x: 290, y: 210, w: 700, h: 330 };

export function drawShootout(ctx, m, time) {
  const s = m.shootout;
  const myTurn = s.turn % 2 === 0;

  // Behind-the-spot view: sky, stand, then grass.
  const sky = ctx.createLinearGradient(0, 0, 0, 800);
  sky.addColorStop(0, '#7ec8f7');
  sky.addColorStop(0.42, '#cdeffd');
  sky.addColorStop(0.43, '#43aa52');
  sky.addColorStop(1, '#35853f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = '#2c4356';
  ctx.fillRect(0, 60, VIEW.width, 120);
  ctx.fillStyle = '#f4d35e';
  ctx.font = font(20, 900);
  ctx.textAlign = 'center';
  ctx.fillText('★ PENALTY SHOOTOUT ★', 640, 100);

  // Goal mouth and net.
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(GOAL.x, GOAL.y, GOAL.w, GOAL.h);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 14; i++) {
    const x = GOAL.x + (GOAL.w / 14) * i;
    ctx.beginPath();
    ctx.moveTo(x, GOAL.y);
    ctx.lineTo(x, GOAL.y + GOAL.h);
    ctx.stroke();
  }
  for (let i = 1; i < 7; i++) {
    const y = GOAL.y + (GOAL.h / 7) * i;
    ctx.beginPath();
    ctx.moveTo(GOAL.x, y);
    ctx.lineTo(GOAL.x + GOAL.w, y);
    ctx.stroke();
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(GOAL.x, GOAL.y, GOAL.w, GOAL.h);

  // Keeper, diving as the kick flies.
  const diving = s.phase === 'flight' || s.phase === 'result';
  const diveProgress = diving ? clamp(s.t / 0.45, 0, 1) : 0;
  const keeperKit = myTurn ? m.round.keeper : PLAYER_TEAM.keeper;
  drawBigKeeper(
    ctx,
    640 + s.keeperDive * 250 * diveProgress,
    GOAL.y + GOAL.h - 60 - Math.abs(s.keeperDive) * 90 * diveProgress,
    keeperKit,
    s.keeperDive * diveProgress,
  );

  // Ball: on the spot, then shrinking toward the aim point.
  const spot = { x: 640, y: 700 };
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
  for (let i = 0; i < 4; i++) {
    const a = time * 2 + (i * TAU) / 4;
    ctx.beginPath();
    ctx.arc(bx + Math.cos(a) * br * 0.62, by + Math.sin(a) * br * 0.62, br * 0.24, 0, TAU);
    ctx.fill();
  }

  // Aim reticle while the player is the taker.
  if (s.phase === 'aim' && myTurn) {
    const ax = aimPointX(s);
    const ay = aimPointY(s);
    ctx.strokeStyle = '#e23b3b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ax, ay, 18, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ax - 26, ay); ctx.lineTo(ax - 8, ay);
    ctx.moveTo(ax + 8, ay); ctx.lineTo(ax + 26, ay);
    ctx.moveTo(ax, ay - 26); ctx.lineTo(ax, ay - 8);
    ctx.moveTo(ax, ay + 8); ctx.lineTo(ax, ay + 26);
    ctx.stroke();
  }

  // Score card with kick pips.
  card(ctx, 440, 16, 400, 54);
  ctx.font = font(17, 900);
  ctx.fillStyle = INK;
  ctx.fillText(
    `${PLAYER_TEAM.short} ${s.kicks[0].filter(Boolean).length} — ${s.kicks[1].filter(Boolean).length} ${m.round.short}`,
    640, 40,
  );
  drawPips(ctx, s.kicks[0], 520, 58);
  drawPips(ctx, s.kicks[1], 760, 58);

  // Prompt, and the big result word when a kick lands.
  const prompt = s.result
    || (myTurn
      ? 'Aim with the mouse — click or SPACE to shoot'
      : 'Pick a side: A / D to dive, keeper!');
  ctx.font = font(19, 800);
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(20,60,30,0.8)';
  ctx.fillStyle = '#ffffff';
  ctx.strokeText(prompt, 640, 772);
  ctx.fillText(prompt, 640, 772);
  if (s.result) {
    ctx.font = font(72, 900);
    ctx.lineWidth = 10;
    ctx.strokeText(s.result, 640, 160);
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(s.result, 640, 160);
  }
}

const aimPointX = (s) => GOAL.x + ((s.aimX + 1) / 2) * GOAL.w;
const aimPointY = (s) => GOAL.y + (1 - (s.aimY + 1) / 2) * GOAL.h;

function drawPips(ctx, kicks, cx, y) {
  for (let i = 0; i < Math.max(5, kicks.length); i++) {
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

  // Legs and shorts.
  ctx.strokeStyle = '#f2c79b';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(-16, 30); ctx.lineTo(-34, 84);
  ctx.moveTo(16, 30); ctx.lineTo(34, 84);
  ctx.stroke();
  ctx.fillStyle = '#20242c';
  ctx.beginPath();
  ctx.roundRect(-30, 6, 60, 34, 8);
  ctx.fill();

  // Arms spread wide, ready to dive either way.
  ctx.strokeStyle = '#f2c79b';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(-26, -38); ctx.lineTo(-78, -12);
  ctx.moveTo(26, -38); ctx.lineTo(78, -12);
  ctx.stroke();

  // Shirt, head, hair.
  ctx.fillStyle = kit;
  ctx.beginPath();
  ctx.roundRect(-34, -58, 68, 68, 12);
  ctx.fill();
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
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = font(36, 900);
  ctx.fillText('PAUSED', 640, 386);
  ctx.font = font(15, 700);
  ctx.fillStyle = FADED;
  ctx.fillText('P to resume · ESC to quit to title', 640, 424);
}

export { clockText };

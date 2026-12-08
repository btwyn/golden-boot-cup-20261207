// The match simulation: possession, ball physics, tackles and fouls,
// set pieces, goals, the clock, quests, momentum, commentary, weather
// and the penalty shootout. Rendering only reads this state; ai.js
// supplies wishes; main.js feeds human input in and drains sound
// events out. Everything random flows through the seeded rng.
import {
  BENCH, CLOCK_RATE, FORMATION, HALF_SECONDS, PITCH, PLAYER_TEAM, QUEST_POOL,
  TUNING, WEATHER,
} from './config.js';
import { angleDiff, angleLerp, angleTo, clamp, dist, makeRng } from './rng.js';
import {
  bestPassTarget, carrierDecision, computeIntent, goalX, nearestOf, offBallWish,
} from './ai.js';

const SKIN_TONES = ['#f2c79b', '#e0a878', '#c68642', '#8d5524', '#ffdbac'];
const HAIR_COLOURS = ['#2b2118', '#4a3220', '#151312', '#7a4a21', '#d9b36a', '#3a3a3a'];
const CONFETTI_COLOURS = ['#ffd23f', '#1d7fd6', '#ffffff', '#ff7a1a', '#37b24d'];
const MID_Y = PITCH.width / 2;

// Commentary phrasebook. Lines are picked with the seeded rng so a
// replayed scene narrates itself identically every time.
const LINES = {
  shot: [
    (who) => `${who} lets fly!`,
    (who) => `${who} pulls the trigger!`,
    (who) => `${who} goes for glory!`,
    (who) => `Struck by ${who}!`,
  ],
  tackle: [
    (num, slide) => `Crunching ${slide ? 'slide ' : ''}tackle by No.${num}!`,
    (num) => `No.${num} wins it cleanly. The crowd loved that.`,
    (num) => `Pocket picked by No.${num}!`,
  ],
  save: [
    'What a save! Tipped away!',
    'Strong wrists from the keeper!',
    'Somehow kept out! The away end gasps.',
  ],
  held: [
    (name) => `Held by the ${name} keeper.`,
    (name) => `Straight at the ${name} keeper. Gathered safely.`,
  ],
  post: [
    'Off the woodwork!',
    'Clang! The frame of the goal does its job.',
    'Inches away — off the post!',
  ],
  intercept: [
    (num) => `Intercepted by No.${num}!`,
    (num) => `Read all the way by No.${num}.`,
  ],
  corner: [
    'Corner swung into the mixer!',
    'In it comes, bodies everywhere!',
  ],
};

function pickLine(m, pool, ...args) {
  const entry = m.rng.pick(pool);
  return typeof entry === 'function' ? entry(...args) : entry;
}

function makePlayer(rng, team, slot) {
  const home = {
    x: team === 0 ? slot.x : PITCH.length - slot.x,
    y: slot.y,
  };
  return {
    team,
    role: slot.role,
    num: slot.num,
    home,
    x: home.x,
    y: home.y,
    vx: 0,
    vy: 0,
    face: team === 0 ? 0 : Math.PI,
    stamina: 1,
    anim: rng.range(0, 6),
    speedNow: 0,
    tackleCd: 0,
    stunT: 0,
    lungeT: 0,
    decisionT: rng.range(0, 0.3),
    passCd: 0,
    skin: rng.pick(SKIN_TONES),
    hair: rng.pick(HAIR_COLOURS),
    goals: 0,
    celebrating: 0,
  };
}

const freshStats = () => ({
  shots: 0, onTarget: 0, passes: 0, passOk: 0,
  tackles: 0, fouls: 0, possession: 0, corners: 0,
  saves: 0, blocks: 0,
});

/** Bend an opponent's base brain by the chosen difficulty. */
function scaleAi(ai, scale) {
  return {
    speed: ai.speed * (0.94 + scale * 0.06),
    press: clamp(ai.press * scale, 0, 1),
    passErr: ai.passErr / scale,
    shotSkill: clamp(ai.shotSkill * scale, 0, 1),
    keeper: clamp(ai.keeper * scale, 0, 1),
  };
}

/** Three distinct quests drawn from the pool of twelve. */
function drawQuests(rng) {
  return rng.sample(QUEST_POOL, 3)
    .map((quest) => ({ ...quest, done: false, failed: false }));
}

function freshBall() {
  return {
    x: 50, y: MID_Y, z: 0, vx: 0, vy: 0, vz: 0,
    owner: null, lastTouch: 0, spin: 0,
    passFrom: null, passTeam: undefined, intended: null,
    shooter: null, shotFromX: 0,
  };
}

/**
 * Build a fresh match. `round` is a CUP_ROUNDS entry (the opponent),
 * `difficulty` a DIFFICULTIES entry, `talents` the drafted talent ids.
 * Weather derives from the seed without consuming the rng stream, so
 * adding it never reshuffles an existing replay's decisions.
 */
export function createMatch(opts) {
  const seed = opts.seed ?? 1;
  const rng = makeRng(seed);
  const weather = WEATHER[Math.abs(Math.floor(seed)) % WEATHER.length];
  const m = {
    rng,
    seed,
    dt: 1 / 60,
    round: opts.round,
    difficulty: opts.difficulty,
    talents: new Set(opts.talents ?? []),
    cup: Boolean(opts.cup),
    demo: false,
    weather,
    phase: 'kickoff',
    phaseT: 0,
    half: 1,
    halfElapsed: 0,
    clock: 0,
    score: [0, 0],
    players: [],
    ball: freshBall(),
    ballTrail: [],
    active: null,
    charge: 0,
    charging: false,
    momentum: 0,
    crowd: 0.25,
    intent: 'SETTLING',
    possessionAge: 0,
    lastPossessionTeam: 0,
    banner: null,
    commentary: [],
    confetti: [],
    netRipple: 0,
    shake: 0,
    stats: [freshStats(), freshStats()],
    scorers: [],
    quests: drawQuests(rng),
    trailed: false,
    lastScorerTeam: -1,
    setpiece: null,
    shootout: null,
    shotRead: false,
    // The bench: fixed shirts and hair, no rng draw, so adding subs
    // never reshuffles an existing replay's decisions.
    subs: BENCH.map((slot, i) => ({
      ...slot,
      skin: SKIN_TONES[i % SKIN_TONES.length],
      hair: HAIR_COLOURS[(i + 2) % HAIR_COLOURS.length],
      stamina: 1,
      goals: 0,
      used: false,
    })),
    subsUsed: 0,
    subLog: [],
    events: [],
    timers: [],
    finished: false,
    winner: -1,
    oppAi: scaleAi(opts.round.ai, opts.difficulty.aiScale),
    time: 0,
    humanInput: null,
    lastTackleSay: -99,
  };
  for (const team of [0, 1]) {
    for (const slot of FORMATION) m.players.push(makePlayer(rng, team, slot));
  }
  resetForKickoff(m, 0);
  say(m, `${opts.round.round} — Harbour City v ${opts.round.name}. ${weather.line}`);
  return m;
}

/** Push a commentary line; the newest four are kept for the HUD card. */
export function say(m, text) {
  m.commentary = [{ text, clock: m.clock }, ...m.commentary].slice(0, 4);
}

function showBanner(m, text, sub = '', seconds = 2.2) {
  m.banner = { text, sub, t: seconds, total: seconds };
}

const scoreline = (m) => `${PLAYER_TEAM.short} ${m.score[0]} — ${m.score[1]} ${m.round.short}`;

/** Everyone back to their spots, ball with the given team's striker. */
export function resetForKickoff(m, teamWithBall) {
  for (const p of m.players) {
    p.x = p.home.x;
    p.y = p.home.y;
    p.vx = 0;
    p.vy = 0;
    p.face = p.team === 0 ? 0 : Math.PI;
    p.stunT = 0;
    p.celebrating = 0;
  }
  const taker = m.players.find((p) => p.team === teamWithBall && p.role === 'FW');
  taker.x = 50;
  taker.y = MID_Y;
  // The kickoff taker plays it at once — otherwise the nearest
  // opponent is on them before they have looked up.
  taker.decisionT = 0;
  Object.assign(m.ball, freshBall(), { owner: taker, lastTouch: teamWithBall });
  m.ballTrail.length = 0;
  m.possessionAge = 0;
  m.lastPossessionTeam = teamWithBall;
  m.active = teamWithBall === 0 ? taker : nearestOf(m, 0, 50, MID_Y);
  m.phase = 'kickoff';
  m.phaseT = 1.6;
}

// ------------------------------------------------------------------ actions

const talentBoost = (m, team, id, amount) =>
  (team === 0 && m.talents.has(id) ? amount : 0);

/** Common launch bookkeeping for passes and shots. */
function launchBall(m, p, angle, speed, vz) {
  const ball = m.ball;
  ball.owner = null;
  ball.x = p.x + Math.cos(angle) * 0.9;
  ball.y = p.y + Math.sin(angle) * 0.9;
  ball.vx = Math.cos(angle) * speed;
  ball.vy = Math.sin(angle) * speed;
  ball.vz = vz;
  ball.lastTouch = p.team;
}

/** Strike a pass (or through-ball) from `p` toward a target point. */
export function doPass(m, p, tx, ty, speed, through = false) {
  launchBall(m, p, angleTo(p.x, p.y, tx, ty), speed, through ? 1.6 : 0);
  m.ball.z = 0;
  m.ball.passFrom = p;
  m.ball.passTeam = p.team;
  m.ball.shooter = null;
  m.stats[p.team].passes += 1;
  const power = clamp(dist(p.x, p.y, tx, ty) / 40, 0.2, 0.7);
  m.events.push('kick:' + power);
}

/** Strike a shot. Power lifts the ball; overcharge skies it. */
export function doShoot(m, p, tx, ty, power) {
  const golden = talentBoost(m, p.team, 'golden', 0.12);
  const charge = clamp(power, 0, 1);
  const speed = (TUNING.shotSpeedMin
    + (TUNING.shotSpeedMax - TUNING.shotSpeedMin) * charge) * (1 + golden);
  launchBall(m, p, angleTo(p.x, p.y, tx, ty), speed, 2 + charge * charge * 7.5);
  m.ball.z = 0.1;
  m.ball.shooter = p;
  m.ball.shotFromX = p.x;
  m.ball.passTeam = undefined;
  m.ball.intended = null;
  m.stats[p.team].shots += 1;
  m.momentum = clamp(m.momentum + (p.team === 0 ? 0.18 : -0.18), -1, 1);
  m.events.push('kick:' + (0.5 + charge * 0.5));
  const who = `${p.team === 0 ? 'Harbour' : m.round.name} No.${p.num}`;
  say(m, pickLine(m, LINES.shot, who));
  // The defending keeper reads some shots and dives for the corner;
  // the rest are beaten by the placement. Decided once per shot so
  // the keeper commits instead of flip-flopping every step.
  const defendingSkill = p.team === 0
    ? m.oppAi.keeper
    : 0.62 + talentBoost(m, 0, 'wall', 0.18);
  m.shotRead = m.rng.chance(0.25 + defendingSkill * 0.75);
}

/**
 * A tackle (or slide). Winning it needs range and a decent angle;
 * clipping the carrier instead risks a foul, a card and a free kick.
 */
function doTackle(m, p, slide) {
  const owner = m.ball.owner;
  p.tackleCd = slide ? 1.1 : 0.7;
  p.lungeT = 0.28;
  m.events.push('tackle');
  if (!owner || owner.team === p.team) return;
  const range = slide ? TUNING.slideRange : TUNING.tackleRange;
  const gap = dist(p.x, p.y, owner.x, owner.y);
  const squareOn = Math.abs(angleDiff(p.face, angleTo(p.x, p.y, owner.x, owner.y))) < 0.9;
  if (gap < range && squareOn && m.rng.chance(slide ? 0.62 : 0.55)) {
    winBall(m, p);
    m.stats[p.team].tackles += 1;
    owner.stunT = Math.max(owner.stunT, 0.35);
    m.momentum = clamp(m.momentum + (p.team === 0 ? 0.12 : -0.12), -1, 1);
    if (m.time - m.lastTackleSay > 9) {
      m.lastTackleSay = m.time;
      say(m, pickLine(m, LINES.tackle, p.num, slide));
    }
    return;
  }
  if (gap < range + 0.7 && m.rng.chance(slide ? 0.3 : 0.14)) {
    commitFoul(m, p, owner);
  }
}

/** Hand possession to `p` and tidy the ball's bookkeeping. */
function winBall(m, p) {
  m.ball.owner = p;
  m.ball.lastTouch = p.team;
  m.ball.passTeam = undefined;
  m.ball.intended = null;
  m.ball.shooter = null;
  if (p.team === 0) m.active = p;
}

function commitFoul(m, offender, victim) {
  m.stats[offender.team].fouls += 1;
  m.events.push('whistle', 'card');
  showBanner(m, 'FOUL', `Free kick — No.${offender.num} goes in the book`, 1.8);
  say(m, `Foul by No.${offender.num}. The referee reaches for a card.`);
  startSetpiece(m, 'freekick', victim.team, clamp(victim.x, 6, 94), clamp(victim.y, 5, 59));
}

// ------------------------------------------------------------ substitutions

/** The most tired outfield Harbour player — the one a sub replaces. */
export function tiredestOutfield(m) {
  let tired = null;
  for (const p of m.players) {
    if (p.team !== 0 || p.role === 'GK') continue;
    if (!tired || p.stamina < tired.stamina) tired = p;
  }
  return tired;
}

/**
 * Bring on a bench player at half-time, like for like: the substitute
 * takes the most tired outfield player's slot, shirt and place in the
 * shape, with fresh legs; the departing player takes the bench slot.
 * Only at half-time, at most three a match. Returns false when the
 * bench slot is spent or the whistle has already gone.
 */
export function doSub(m, benchIndex) {
  if (m.phase !== 'halftime') return false;
  const sub = m.subs?.[benchIndex];
  if (!sub || sub.used || m.subsUsed >= 3) return false;
  const off = tiredestOutfield(m);
  if (!off) return false;
  const offNum = off.num;
  sub.used = true;
  m.subsUsed += 1;
  m.subs[benchIndex] = {
    num: offNum, role: off.role, skin: off.skin, hair: off.hair,
    stamina: off.stamina, goals: off.goals, used: true,
  };
  off.num = sub.num;
  off.skin = sub.skin;
  off.hair = sub.hair;
  off.stamina = 1;
  off.goals = 0;
  m.subLog.push({ off: offNum, on: sub.num });
  say(m, `Substitution — No.${sub.num} on for the tiring No.${offNum}. Fresh legs!`);
  m.events.push('cheer');
  return true;
}

// -------------------------------------------------------------- set pieces

function startSetpiece(m, kind, team, x, y) {
  m.phase = 'setpiece';
  m.phaseT = kind === 'corner' ? 1.5 : 1.3;
  Object.assign(m.ball, freshBall(), { x, y, lastTouch: team });
  const taker = kind === 'goalkick'
    ? m.players.find((p) => p.team === team && p.role === 'GK')
    : nearestOf(m, team, x, y);
  taker.x = x + (team === 0 ? -1 : 1) * 0.8;
  taker.y = y;
  m.setpiece = { kind, team, x, y, taker };
  if (team === 0 && kind !== 'goalkick') m.active = taker;
}

// One delivery routine per set-piece kind; deliverSetpiece dispatches.
const SETPIECE_DELIVERY = {
  corner(m, sp) {
    const gx = goalX(sp.team);
    doPass(m, sp.taker, gx + (sp.team === 0 ? -7 : 7), MID_Y + m.rng.range(-5, 5), 17);
    m.ball.vz = 6.5; // whipped cross, dropping into the mixer
    say(m, pickLine(m, LINES.corner));
  },
  goalkick(m, sp) {
    const mate = bestPassTarget(m, sp.taker, m.oppAi) || nearestOf(m, sp.team, 50, MID_Y);
    doPass(m, sp.taker, mate.x, mate.y, 24);
    m.ball.vz = 7;
    m.ball.intended = mate;
  },
  throwin(m, sp) {
    const mate = nearestOf(m, sp.team, sp.x, sp.y, sp.taker);
    doPass(m, sp.taker, mate.x, mate.y, 11);
    m.ball.vz = 3;
    m.ball.intended = mate;
  },
  freekick(m, sp) {
    const gx = goalX(sp.team);
    if (dist(sp.x, sp.y, gx, MID_Y) < 30) {
      doShoot(m, sp.taker, gx, MID_Y + m.rng.range(-3.4, 3.4), 0.75);
      return;
    }
    const mate = bestPassTarget(m, sp.taker, m.oppAi) || nearestOf(m, sp.team, 50, MID_Y);
    doPass(m, sp.taker, mate.x, mate.y, TUNING.passSpeed);
    m.ball.intended = mate;
  },
};

function deliverSetpiece(m) {
  const sp = m.setpiece;
  m.phase = 'play';
  m.setpiece = null;
  SETPIECE_DELIVERY[sp.kind](m, sp);
}

// ------------------------------------------------------------------- goals

function completeQuest(m, id) {
  const quest = m.quests.find((q) => q.id === id);
  if (!quest || quest.done) return;
  quest.done = true;
  quest.failed = false;
  m.events.push('cheer');
  say(m, `Quest complete: ${quest.name}!`);
}

function failQuest(m, id) {
  const quest = m.quests.find((q) => q.id === id);
  if (quest && !quest.done) quest.failed = true;
}

function spawnConfetti(m, count) {
  for (let i = 0; i < count; i += 1) {
    m.confetti.push({
      x: m.rng.range(8, 92),
      y: m.rng.range(2, 30),
      vx: m.rng.range(-2, 2),
      vy: m.rng.range(1, 4),
      rot: m.rng.range(0, 6.28),
      vr: m.rng.range(-6, 6),
      color: m.rng.pick(CONFETTI_COLOURS),
      life: m.rng.range(1.6, 3.2),
    });
  }
}

function goalScored(m, team) {
  m.score[team] += 1;
  m.lastScorerTeam = team;
  const shooter = m.ball.shooter;
  if (shooter && shooter.team === team) {
    shooter.goals += 1;
    shooter.celebrating = 2.6;
    const fromDist = Math.abs(goalX(team) - (m.ball.shotFromX ?? goalX(team)));
    const flavour = fromDist > PITCH.boxDepth ? 'from downtown' : 'buries it';
    say(m, `GOAL! No.${shooter.num} ${flavour} — ${m.score[0]}-${m.score[1]}!`);
    if (team === 0 && fromDist > PITCH.boxDepth) completeQuest(m, 'longrange');
  }
  m.scorers.push({ team, num: shooter ? shooter.num : 0, clock: m.clock });
  if (m.score[0] < m.score[1]) m.trailed = true;
  m.stats[team].onTarget += 1;
  m.phase = 'goal';
  m.phaseT = 3.0;
  m.netRipple = 1;
  m.shake = team === 0 ? 0.5 : 0.25;
  m.momentum = clamp(m.momentum + (team === 0 ? 0.55 : -0.55), -1, 1);
  showBanner(m, team === 0 ? 'GOAL!' : 'GOAL', scoreline(m), 2.8);
  m.events.push('whistle', 'net', team === 0 ? 'cheer:big' : 'groan');
  spawnConfetti(m, team === 0 ? 160 : 50);
  if (team !== 0) return;
  if (m.score[0] >= 2) completeQuest(m, 'two');
  if (m.half === 1) completeQuest(m, 'early');
  if (m.players.some((p) => p.team === 0 && p.goals >= 3)) completeQuest(m, 'hat');
}

// ------------------------------------------------------------------ stepping

const EMPTY_INPUT = { move: { x: 0, y: 0 }, sprint: false };

/**
 * Advance the simulation one fixed step. Phases: kickoff / goal /
 * halftime idle briefly, setpiece delivers itself, play is live,
 * shootout and fulltime end the match.
 */
export function stepMatch(m, input = EMPTY_INPUT, dt = 1 / 60) {
  m.dt = dt;
  m.humanInput = input;
  m.time += dt;
  runTimers(m);
  tickAmbient(m, dt);

  if (m.phase === 'shootout') return stepShootout(m, input, dt);
  if (m.phase === 'fulltime') return;
  if (m.phase === 'setpiece') return stepSetpiece(m, dt);
  if (m.phase !== 'play') return stepIntermission(m, dt);
  return stepLivePlay(m, input, dt);
}

/** Banner, confetti, net, shake and per-player cooldowns. */
function tickAmbient(m, dt) {
  if (m.banner) {
    m.banner.t -= dt;
    if (m.banner.t <= 0) m.banner = null;
  }
  m.netRipple = Math.max(0, m.netRipple - dt * 1.4);
  m.shake = Math.max(0, m.shake - dt * 1.8);
  for (const piece of m.confetti) {
    piece.x += piece.vx * dt;
    piece.y += piece.vy * dt;
    piece.rot += piece.vr * dt;
    piece.life -= dt;
  }
  m.confetti = m.confetti.filter((piece) => piece.life > 0);
  for (const p of m.players) {
    p.tackleCd = Math.max(0, p.tackleCd - dt);
    p.stunT = Math.max(0, p.stunT - dt);
    p.lungeT = Math.max(0, p.lungeT - dt);
    p.celebrating = Math.max(0, p.celebrating - dt);
  }
}

function stepIntermission(m, dt) {
  m.phaseT -= dt;
  idlePlayers(m, dt);
  if (m.phaseT > 0) return;
  if (m.phase === 'goal') {
    resetForKickoff(m, 1 - m.lastScorerTeam);
  } else if (m.phase === 'halftime') {
    m.half = 2;
    m.halfElapsed = 0;
    resetForKickoff(m, 1);
  } else {
    m.phase = 'play';
    m.events.push('whistle');
  }
}

function stepSetpiece(m, dt) {
  m.phaseT -= dt;
  idlePlayers(m, dt);
  retreatOpponents(m, dt);
  if (m.phaseT <= 0) deliverSetpiece(m);
}

function stepLivePlay(m, input, dt) {
  m.halfElapsed += dt;
  m.clock = (m.half - 1) * 45 * 60 + m.halfElapsed * CLOCK_RATE;
  trackPossession(m, dt);
  m.momentum *= Math.pow(0.92, dt);
  const latePush = m.half === 2 && m.halfElapsed > 60 ? 0.15 : 0;
  m.crowd = clamp(0.3 + Math.abs(m.momentum) * 0.45 + latePush, 0, 1);
  m.intent = computeIntent(m);

  handleHuman(m, input, dt);
  updatePlayers(m, dt);
  updateBall(m, dt);
  evaluateQuests(m);

  if (m.halfElapsed < HALF_SECONDS) return;
  if (m.half === 1) {
    m.phase = 'halftime';
    m.phaseT = 8; // long enough to read the bench and make a sub
    showBanner(m, 'HALF TIME', scoreline(m), 2.8);
    m.events.push('whistle:long');
    say(m, 'Half time. Oranges all round.');
  } else {
    finishMatch(m);
  }
}

function trackPossession(m, dt) {
  const ownerTeam = m.ball.owner ? m.ball.owner.team : -1;
  if (ownerTeam < 0) return;
  m.stats[ownerTeam].possession += dt;
  if (ownerTeam === m.lastPossessionTeam) {
    m.possessionAge += dt;
  } else {
    m.lastPossessionTeam = ownerTeam;
    m.possessionAge = 0;
  }
}

function finishMatch(m) {
  m.events.push('whistle:long');
  if (m.score[0] === m.score[1] && m.cup) {
    showBanner(m, 'FULL TIME — LEVEL', 'Penalties decide it', 2.6);
    say(m, 'Level at full time. Penalties. Deep breaths.');
    m.phase = 'shootout';
    m.shootout = {
      kicks: [[], []], turn: 0, phase: 'aim', t: 0,
      aimX: 0, aimY: 0, dive: 0, keeperDive: 0, result: '', ballT: 0,
    };
    return;
  }
  m.phase = 'fulltime';
  m.finished = true;
  m.winner = m.score[0] > m.score[1] ? 0 : m.score[1] > m.score[0] ? 1 : -1;
  showBanner(m, 'FULL TIME', scoreline(m), 3);
  if (m.winner === 0) {
    m.events.push('cheer:big');
    spawnConfetti(m, 200);
  }
  finalQuests(m);
}

// Quest checks as data: [questId, predicate] pairs evaluated live.
const LIVE_QUEST_CHECKS = [
  ['barrage', (m) => m.stats[0].shots >= 6],
  ['passing', (m) => m.stats[0].passOk >= 10],
  ['ballwinner', (m) => m.stats[0].tackles >= 4],
  ['possession', (m) => {
    const total = m.stats[0].possession + m.stats[1].possession;
    return total > 20 && m.stats[0].possession / total >= 0.55;
  }],
];

/** Quests that can tick over (or fail) while the ball is live. */
function evaluateQuests(m) {
  if (m.stats[0].fouls > 0) failQuest(m, 'cleanhands');
  for (const [id, satisfied] of LIVE_QUEST_CHECKS) {
    if (satisfied(m)) completeQuest(m, id);
  }
}

/** Quests only settled by the final whistle. */
function finalQuests(m) {
  const settled = [
    ['clean', m.score[1] === 0],
    ['margin', m.score[0] - m.score[1] >= 2],
    ['cleanhands', m.stats[0].fouls === 0],
    ['comeback', m.trailed && m.winner === 0],
  ];
  const total = m.stats[0].possession + m.stats[1].possession;
  if (total > 0) settled.push(['possession', m.stats[0].possession / total >= 0.55]);
  for (const [id, satisfied] of settled) if (satisfied) completeQuest(m, id);
  for (const quest of m.quests) if (!quest.done) quest.failed = true;
}

/**
 * Grade arithmetic, itemised so the results screen can show its
 * working: result, margin, quests, attacking intent, clean sheet.
 */
export function matchGradeBreakdown(m) {
  const rows = [
    ['Result', m.winner === 0 ? 50 : m.winner === -1 ? 22 : 0],
    ['Goal margin', clamp((m.score[0] - m.score[1]) * 7, -14, 21)],
    ['Quests', m.quests.filter((q) => q.done).length * 9],
    ['Attack', clamp(m.stats[0].shots * 1.2, 0, 8)],
    ['Clean sheet', m.score[1] === 0 ? 6 : 0],
  ];
  const points = rows.reduce((sum, [, value]) => sum + value, 0);
  const grade = points >= 82 ? 'S' : points >= 64 ? 'A' : points >= 44 ? 'B' : 'C';
  return { rows, points, grade };
}

/** S/A/B/C from result, margin, quests and attacking intent. */
export function matchGrade(m) {
  return matchGradeBreakdown(m).grade;
}

/** Drift and celebrate while play is stopped. */
function idlePlayers(m, dt) {
  for (const p of m.players) {
    const celebrating = p.celebrating > 0;
    p.vx *= 0.8;
    p.vy *= 0.8;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.anim += dt * (celebrating ? 14 : 2);
    p.speedNow = Math.hypot(p.vx, p.vy);
    if (celebrating) p.face = angleLerp(p.face, Math.PI / 2, dt * 4);
  }
  if (m.ball.owner) stickBallToOwner(m);
}

/** Opponents must give a set piece its ten yards (seven, arcade). */
function retreatOpponents(m, dt) {
  const sp = m.setpiece;
  if (!sp) return;
  for (const p of m.players) {
    if (p.team === sp.team || p.role === 'GK') continue;
    const gap = dist(p.x, p.y, sp.x, sp.y);
    if (gap >= 7 || gap <= 0.01) continue;
    p.x += ((p.x - sp.x) / gap) * 4 * dt;
    p.y += ((p.y - sp.y) / gap) * 4 * dt;
  }
}

// -------------------------------------------------------------------- human

function handleHuman(m, input, dt) {
  const me = m.active;
  if (!me) return;
  const owner = m.ball.owner;
  const weHaveIt = Boolean(owner && owner.team === 0);

  if (input.switchPressed && !weHaveIt) {
    const next = nearestOf(m, 0, m.ball.x, m.ball.y, me);
    if (next) m.active = next;
  }

  if (owner !== me) {
    m.charging = false;
    m.charge = 0;
    if (!weHaveIt) {
      if (input.passPressed) doTackle(m, me, false);
      if (input.throughPressed) doTackle(m, me, true);
    }
    return;
  }

  if (input.passPressed) humanPass(m, me, input, false);
  else if (input.throughPressed) humanPass(m, me, input, true);
  humanShot(m, me, input, dt);
}

function humanPass(m, me, input, through) {
  const target = aimTeammate(m, me, input);
  if (!target) return;
  if (through) {
    // Into the channel ahead of the runner, away from the middle.
    doPass(
      m, me,
      target.x + 7,
      target.y + (target.y < MID_Y ? -2.5 : 2.5),
      TUNING.throughSpeed,
      true,
    );
  } else {
    // Lead the runner more on longer passes; weight short ones softly.
    const gap = dist(me.x, me.y, target.x, target.y);
    const lead = clamp(0.18 + gap * 0.008, 0.22, 0.42);
    const speed = clamp(11 + gap * 0.45, 13, TUNING.passSpeed + 3);
    doPass(m, me, target.x + target.vx * lead, target.y + target.vy * lead, speed);
  }
  m.ball.intended = target;
}

function humanShot(m, me, input, dt) {
  if (input.shootHeld) {
    m.charging = true;
    m.charge = clamp(m.charge + dt * 1.9, 0, 1.15);
  }
  if (!input.shootReleased || !m.charging) return;
  const aim = input.aimWorld;
  const ty = aim ? clamp(aim.y, MID_Y - 6, MID_Y + 6) : MID_Y + (me.y < MID_Y ? 3.2 : -3.2);
  // Only overcharging sprays the shot; a clean charge goes where aimed.
  const spray = (m.charge > 1 ? (m.charge - 1) * 26 : 0) * (m.rng.next() - 0.5);
  doShoot(m, me, PITCH.length, ty + spray, clamp(m.charge, 0.25, 1));
  m.charging = false;
  m.charge = 0;
}

/** The team-mate a pass finds: nearest the aim line, else best option. */
function aimTeammate(m, me, input) {
  if (input.aimWorld) {
    const aimAngle = angleTo(me.x, me.y, input.aimWorld.x, input.aimWorld.y);
    let best = null;
    let bestScore = -Infinity;
    for (const mate of m.players) {
      if (mate.team !== 0 || mate === me || mate.role === 'GK') continue;
      const gap = dist(me.x, me.y, mate.x, mate.y);
      const offLine = Math.abs(angleDiff(aimAngle, angleTo(me.x, me.y, mate.x, mate.y)));
      const score = -offLine * 30 - gap * 0.25 + (mate.x - me.x) * 0.4;
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    if (best) return best;
  }
  return bestPassTarget(m, me, { shotSkill: 0.8 }) || nearestOf(m, 0, me.x, me.y, me);
}

// ------------------------------------------------------------------ players

function topSpeed(m, p, sprint, carrying) {
  const table = carrying
    ? [TUNING.carrierSpeed, TUNING.carrierSprint]
    : [TUNING.playerSpeed, TUNING.sprintSpeed];
  let base = table[sprint ? 1 : 0];
  if (p.team === 1) base *= m.oppAi.speed;
  if (p.team === 0 && m.talents.has('boots')) base *= 1.08;
  if (sprint) base *= m.weather.sprintKeep;
  if (p.stamina < 0.25) base *= 0.82; // heavy legs
  return base;
}

function movePlayer(m, p, wish, dt, carrying) {
  const frozen = p.stunT > 0;
  const heading = frozen ? p.face : wish.moveAngle;
  const effort = frozen ? 0 : (wish.speedFactor ?? 1);
  const sprint = !frozen && wish.sprint && p.stamina > 0.03;
  const top = topSpeed(m, p, sprint, carrying) * effort;
  const accelStep = 26 * dt;
  p.vx += clamp(Math.cos(heading) * top - p.vx, -accelStep, accelStep);
  p.vy += clamp(Math.sin(heading) * top - p.vy, -accelStep, accelStep);
  p.x = clamp(p.x + p.vx * dt, 1.2, 98.8);
  p.y = clamp(p.y + p.vy * dt, 1.2, 62.8);
  p.speedNow = Math.hypot(p.vx, p.vy);
  if (p.speedNow > 0.6) {
    p.face = angleLerp(p.face, Math.atan2(p.vy, p.vx), dt * 10);
  }
  p.anim += dt * (2 + p.speedNow * 1.9);
  updateStamina(m, p, sprint, dt);
}

function updateStamina(m, p, sprint, dt) {
  if (sprint && p.speedNow > 5) {
    const talentRelief = p.team === 0 && m.talents.has('lungs') ? 0.5 : 1;
    const difficultyCost = p.team === 0 ? m.difficulty.staminaDrain : 1;
    p.stamina = clamp(p.stamina - dt * 0.09 * talentRelief * difficultyCost, 0, 1);
  } else {
    p.stamina = clamp(p.stamina + dt * 0.045, 0, 1);
  }
}

function skillFor(m, p) {
  if (p.team === 1) return m.oppAi;
  return {
    speed: 1, press: 0.6, passErr: 0.09, shotSkill: 0.62,
    keeper: 0.62 + talentBoost(m, 0, 'wall', 0.18),
  };
}

function pressRanks(m) {
  const ranks = new Map();
  for (const team of [0, 1]) {
    m.players
      .filter((p) => p.team === team && p.role !== 'GK')
      .sort((a, b) => dist(a.x, a.y, m.ball.x, m.ball.y)
        - dist(b.x, b.y, m.ball.x, m.ball.y))
      .forEach((p, i) => ranks.set(p, i));
  }
  return ranks;
}

function updatePlayers(m, dt) {
  const owner = m.ball.owner;
  const ranks = pressRanks(m);
  for (const p of m.players) {
    const carrying = owner === p;
    if (p === m.active && p.team === 0 && m.humanInput && !m.demo) {
      const mv = m.humanInput.move;
      const wish = (mv.x || mv.y)
        ? { moveAngle: Math.atan2(mv.y, mv.x), speedFactor: 1, sprint: m.humanInput.sprint }
        : { moveAngle: p.face, speedFactor: 0, sprint: false };
      movePlayer(m, p, wish, dt, carrying);
      continue;
    }
    const skill = skillFor(m, p);
    if (carrying) {
      const decision = carrierDecision(m, p, skill);
      if (decision.action) {
        executeAiAction(m, p, decision.action, skill);
        movePlayer(m, p, { moveAngle: p.face, speedFactor: 0.4, sprint: false }, dt, false);
      } else {
        movePlayer(m, p, decision, dt, true);
      }
      continue;
    }
    const wish = offBallWish(m, p, ranks.get(p) ?? 5, skill, m.talents);
    movePlayer(m, p, wish, dt, false);
    maybeAiTackle(m, p, wish);
  }
  separatePlayers(m);
}

/** AI tackles are occasional lunges, not a guaranteed steal button. */
function maybeAiTackle(m, p, wish) {
  if (!wish.tackle || !m.rng.chance(0.03)) return;
  if (p.team === 1) doTackle(m, p, m.rng.chance(0.3));
  else if (p !== m.active) doTackle(m, p, false);
}

function executeAiAction(m, p, action, skill) {
  if (action.type === 'shoot') {
    doShoot(m, p, action.tx, action.ty, action.power);
    return;
  }
  const mate = action.to;
  const err = m.rng.range(-1, 1) * skill.passErr * 22;
  const tx = mate.x + mate.vx * 0.32 + (action.through ? (p.team === 0 ? 6 : -6) : 0);
  const ty = mate.y + mate.vy * 0.32 + err;
  doPass(m, p, tx, ty, action.through ? TUNING.throughSpeed : TUNING.passSpeed, action.through);
  m.ball.intended = mate;
}

/** Soft body-checks so players never share one patch of grass. */
function separatePlayers(m) {
  for (let i = 0; i < m.players.length; i += 1) {
    for (let j = i + 1; j < m.players.length; j += 1) {
      const a = m.players[i];
      const b = m.players[j];
      const gap = dist(a.x, a.y, b.x, b.y);
      if (gap <= 0.01 || gap >= 1.1) continue;
      const push = ((1.1 - gap) / gap) * 0.5;
      const dx = (b.x - a.x) * push;
      const dy = (b.y - a.y) * push;
      a.x -= dx;
      a.y -= dy;
      b.x += dx;
      b.y += dy;
    }
  }
}

function stickBallToOwner(m) {
  const owner = m.ball.owner;
  // Dribbling at pace knocks the ball a little further ahead; Magnet
  // Touch keeps it glued even then.
  const magnet = owner.team === 0 && m.talents.has('magnet');
  const reach = owner.speedNow > 7.5 && !magnet ? 1.35 : 0.9;
  m.ball.x = owner.x + Math.cos(owner.face) * reach;
  m.ball.y = owner.y + Math.sin(owner.face) * reach;
  m.ball.z = 0;
  m.ball.vx = owner.vx;
  m.ball.vy = owner.vy;
  m.ball.vz = 0;
}

// --------------------------------------------------------------------- ball

function updateBall(m, dt) {
  const ball = m.ball;
  if (ball.owner) {
    stickBallToOwner(m);
    ball.spin += dt * 6;
    m.ballTrail.length = 0;
    return;
  }
  flyBall(m, dt);
  if (checkWoodwork(m, dt)) return;
  if (checkGoalLines(m)) return;
  if (checkTouchlines(m)) return;
  if (checkKeepers(m)) return;
  checkPossessionGain(m);
}

/** Gravity, a bounce or two, rolling friction, and the speed trail. */
function flyBall(m, dt) {
  const ball = m.ball;
  ball.vz -= TUNING.gravity * dt;
  ball.z += ball.vz * dt;
  if (ball.z <= 0) {
    ball.z = 0;
    if (ball.vz < -2.5) {
      ball.vz = -ball.vz * 0.45;
      m.events.push('bounce');
    } else {
      ball.vz = 0;
    }
  }
  const airborne = ball.z > 0.2;
  const surface = airborne ? TUNING.ballAirFriction : TUNING.ballFriction;
  // A wet surface (ballKeep > 1) stretches the friction time constant,
  // so a rolling ball skids a touch further before settling.
  const keep = Math.pow(surface, dt / (airborne ? 1 : m.weather.ballKeep));
  ball.vx *= keep;
  ball.vy *= keep;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const speed = Math.hypot(ball.vx, ball.vy);
  ball.spin += dt * speed * 0.8;

  if (speed > 14) {
    m.ballTrail.unshift({ x: ball.x, y: ball.y, z: ball.z, life: 0.22 });
    if (m.ballTrail.length > 10) m.ballTrail.length = 10;
  }
  for (const ghost of m.ballTrail) ghost.life -= dt;
  m.ballTrail = m.ballTrail.filter((ghost) => ghost.life > 0);
}

function checkWoodwork(m, dt) {
  const ball = m.ball;
  const postYs = [MID_Y - PITCH.goalWidth / 2, MID_Y + PITCH.goalWidth / 2];
  for (const gx of [0, PITCH.length]) {
    for (const postY of postYs) {
      if (dist(ball.x, ball.y, gx, postY) >= 0.45 || ball.z >= 2.8) continue;
      ball.vx = -ball.vx * 0.62;
      ball.vy += (ball.y - postY) * 6;
      ball.x += ball.vx * dt * 2;
      m.events.push('post');
      say(m, pickLine(m, LINES.post));
      m.crowd = clamp(m.crowd + 0.2, 0, 1);
      return true;
    }
  }
  return false;
}

/** Goal lines: goal, corner or goal kick. True when play stops. */
function checkGoalLines(m) {
  const ball = m.ball;
  if (ball.x > 0 && ball.x < PITCH.length) return false;
  const inMouth = Math.abs(ball.y - MID_Y) < PITCH.goalWidth / 2;
  if (inMouth && ball.z < 2.6) {
    goalScored(m, ball.x >= PITCH.length ? 0 : 1);
    return true;
  }
  if (inMouth) say(m, 'Over the bar!');
  const attackingTeam = ball.x >= PITCH.length ? 0 : 1;
  if (ball.lastTouch === attackingTeam) {
    showBanner(m, 'GOAL KICK', '', 1.2);
    startSetpiece(m, 'goalkick', 1 - attackingTeam, attackingTeam === 0 ? 94 : 6, MID_Y);
  } else {
    m.stats[attackingTeam].corners += 1;
    showBanner(m, 'CORNER', '', 1.2);
    m.events.push('cheer');
    startSetpiece(
      m, 'corner', attackingTeam,
      attackingTeam === 0 ? 98.6 : 1.4,
      ball.y < MID_Y ? 1.4 : 62.6,
    );
  }
  return true;
}

/** Touchlines: throw-in against whoever touched it last. */
function checkTouchlines(m) {
  const ball = m.ball;
  if (ball.y > 0 && ball.y < PITCH.width) return false;
  showBanner(m, 'THROW-IN', '', 1.0);
  startSetpiece(
    m, 'throwin', 1 - ball.lastTouch,
    clamp(ball.x, 4, 96),
    ball.y <= 0 ? 1.6 : 62.4,
  );
  return true;
}

/** Keepers hold the tame ones and tip the fierce ones away. */
function checkKeepers(m) {
  const ball = m.ball;
  const speed = Math.hypot(ball.vx, ball.vy);
  for (const keeper of m.players) {
    if (keeper.role !== 'GK') continue;
    const skill = keeper.team === 1
      ? m.oppAi.keeper
      : 0.62 + talentBoost(m, 0, 'wall', 0.18);
    const reach = 1.05 + skill * 0.75;
    const reachable = dist(keeper.x, keeper.y, ball.x, ball.y) < reach
      && ball.z < 2.5 && ball.lastTouch !== keeper.team;
    if (!reachable) continue;
    const headingIn = (keeper.team === 0 && ball.vx < -4)
      || (keeper.team === 1 && ball.vx > 4);
    if (headingIn) {
      m.stats[1 - keeper.team].onTarget += 1;
      m.stats[keeper.team].saves += 1;
    }
    if (speed < 11.5) holdByKeeper(m, keeper);
    else tipAway(m, keeper, speed);
    return true;
  }
  return false;
}

function holdByKeeper(m, keeper) {
  const ball = m.ball;
  ball.owner = keeper;
  ball.lastTouch = keeper.team;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.z = 0;
  ball.passTeam = undefined;
  ball.intended = null;
  ball.shooter = null;
  say(m, pickLine(m, LINES.held, keeper.team === 0 ? 'Harbour' : m.round.name));
  m.events.push('cheer');
  queueTimer(m, () => distributeFromKeeper(m, keeper), 0.9);
}

function tipAway(m, keeper, speed) {
  const ball = m.ball;
  const away = angleTo(goalX(1 - keeper.team), MID_Y, ball.x, ball.y);
  ball.vx = Math.cos(away) * speed * 0.42 + m.rng.range(-3, 3);
  ball.vy = Math.sin(away) * speed * 0.42 + (ball.y < MID_Y ? -5 : 5);
  ball.vz = 3.5;
  ball.lastTouch = keeper.team;
  say(m, pickLine(m, LINES.save));
  m.events.push('cheer', 'save');
  m.crowd = clamp(m.crowd + 0.25, 0, 1);
}

/** Control a slow ball; ricochet off a fast one. */
function checkPossessionGain(m) {
  const ball = m.ball;
  const speed = Math.hypot(ball.vx, ball.vy);
  // A pass still in flight can't bounce straight back to the passer:
  // the ball starts a boot's length from their feet, inside the
  // control radius, so without this every short pass was reclaimed on
  // the next step and the pass count ran into the thousands. Once the
  // ball has slowed to a walk it is fair game again.
  const passLive = ball.passTeam !== undefined && speed > 3;
  let closest = null;
  let closestDist = Infinity;
  for (const p of m.players) {
    if (p.stunT > 0) continue;
    if (passLive && p === ball.passFrom) continue;
    const gap = dist(p.x, p.y, ball.x, ball.y);
    if (gap < closestDist) {
      closestDist = gap;
      closest = p;
    }
  }
  if (!closest || closestDist >= TUNING.controlRadius || ball.z >= 1.6) return;

  const magnetBonus = closest.team === 0 && m.talents.has('magnet') ? 4 : 0;
  if (speed >= 15 + magnetBonus && ball.intended !== closest) {
    if (closestDist < 0.85) {
      // Blocked: the ball cannons off the body.
      ball.vx = -ball.vx * 0.35 + m.rng.range(-2, 2);
      ball.vy = -ball.vy * 0.35 + m.rng.range(-3, 3);
      ball.lastTouch = closest.team;
      m.stats[closest.team].blocks += 1;
      m.events.push('bounce');
    }
    return;
  }
  if (ball.passTeam !== undefined && ball.passTeam === closest.team
    && ball.passFrom !== closest) {
    m.stats[closest.team].passOk += 1;
  }
  if (ball.passTeam !== undefined && ball.passTeam !== closest.team) {
    say(m, pickLine(m, LINES.intercept, closest.num));
    m.momentum = clamp(m.momentum + (closest.team === 0 ? 0.15 : -0.15), -1, 1);
  }
  winBall(m, closest);
  closest.face = angleTo(closest.x, closest.y, goalX(closest.team), MID_Y);
  if (closest.team !== 0) m.active = nearestOf(m, 0, ball.x, ball.y);
}

// Simulation timers (keeper distribution) run on match time, not the
// wall clock, so screenshot replays stay deterministic.
function queueTimer(m, fn, seconds) {
  m.timers.push({ at: m.time + seconds, fn });
}

export function runTimers(m) {
  if (!m.timers || m.timers.length === 0) return;
  const due = m.timers.filter((timer) => m.time >= timer.at);
  m.timers = m.timers.filter((timer) => m.time < timer.at);
  for (const timer of due) if (m.phase === 'play') timer.fn();
}

function distributeFromKeeper(m, keeper) {
  if (m.ball.owner !== keeper) return;
  const mate = bestPassTarget(m, keeper, { shotSkill: 0.7 })
    || nearestOf(m, keeper.team, 50, MID_Y);
  doPass(m, keeper, mate.x, mate.y, 23);
  m.ball.vz = 6.5;
  m.ball.intended = mate;
}

// ----------------------------------------------------------------- shootout

function stepShootout(m, input, dt) {
  const s = m.shootout;
  s.t += dt;
  if (s.phase === 'aim') shootoutAim(m, s, input);
  else if (s.phase === 'flight' && s.t > 0.55) shootoutResolve(m, s);
  else if (s.phase === 'result' && s.t > 1.5) shootoutAdvance(m, s);
}

function shootoutAim(m, s, input) {
  const myTurn = s.turn % 2 === 0;
  if (myTurn) {
    if (input.aimNorm) {
      s.aimX = input.aimNorm.x;
      s.aimY = input.aimNorm.y;
    }
    if (!input.shootPressed) return;
    // The keeper reads the shot sometimes, guesses the rest.
    const readsIt = m.rng.chance(0.25 + m.oppAi.keeper * 0.4);
    s.keeperDive = m.rng.pick([-1, 0, 1]) * (readsIt ? Math.sign(s.aimX || 1) : 1);
  } else {
    if (input.divePressed !== undefined && input.divePressed !== null) {
      s.dive = input.divePressed;
    }
    if (s.t <= 1.6) return;
    s.aimX = m.rng.pick([-0.85, -0.45, 0.45, 0.85]);
    s.aimY = m.rng.range(-0.8, 0.6);
    s.keeperDive = s.dive;
  }
  s.phase = 'flight';
  s.t = 0;
  m.events.push('kick:0.8');
}

function shootoutResolve(m, s) {
  const myTurn = s.turn % 2 === 0;
  const team = myTurn ? 0 : 1;
  const offTarget = Math.abs(s.aimX) > 1 || s.aimY > 1;
  const saved = !offTarget
    && Math.sign(s.aimX) === Math.sign(s.keeperDive)
    && Math.abs(s.aimX) < 0.92
    && m.rng.chance(myTurn ? 0.55 + m.oppAi.keeper * 0.35 : 0.62);
  const scored = !offTarget && !saved;
  s.kicks[team].push(scored);
  s.result = offTarget ? 'WIDE!' : saved ? 'SAVED!' : 'GOAL!';
  m.events.push(scored === (team === 0) ? 'cheer:big' : 'groan');
  if (scored) {
    m.events.push('net');
    spawnConfetti(m, team === 0 ? 120 : 30);
  }
  s.phase = 'result';
  s.t = 0;
}

function shootoutAdvance(m, s) {
  s.turn += 1;
  s.dive = 0;
  s.aimX = 0;
  s.aimY = 0;
  s.result = '';
  const tally = s.kicks.map((kicks) => ({
    scored: kicks.filter(Boolean).length,
    taken: kicks.length,
  }));
  const [a, b] = tally;
  const decided = (a.taken >= 5 && b.taken >= 5 && a.scored !== b.scored)
    || (a.taken < 5 && a.scored > b.scored + (5 - b.taken))
    || (b.taken < 5 && b.scored > a.scored + (5 - a.taken))
    || (a.taken >= 5 && a.taken === b.taken && a.scored !== b.scored);
  if (!decided) {
    s.phase = 'aim';
    s.t = 0;
    return;
  }
  m.winner = a.scored > b.scored ? 0 : 1;
  m.phase = 'fulltime';
  m.finished = true;
  showBanner(
    m,
    m.winner === 0 ? 'HARBOUR WIN ON PENS!' : 'OUT ON PENS',
    `${a.scored} — ${b.scored} in the shootout`,
    3,
  );
  finalQuests(m);
}

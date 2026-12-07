// Screenshot scenes behind ?shot=cover|match|goal|results. Each scene
// plays the real simulation forward with an autopilot steering Harbour
// City, so every frame is a moment a real match produced — and the
// same seed always produces the same frame.
import { CUP_ROUNDS, DIFFICULTIES, STEP } from './config.js';
import { angleTo, clamp, dist } from './rng.js';
import { createMatch, stepMatch } from './match.js';

// Autopilot memory across steps: how long the shot button has been
// held while charging. One object so scenes can reset it cleanly.
const pilot = { chargeFrames: 0 };

const blankInput = () => ({
  move: { x: 0, y: 0 },
  sprint: false,
  passPressed: false,
  throughPressed: false,
  shootHeld: false,
  shootReleased: false,
  switchPressed: false,
  aimWorld: null,
});

const toward = (from, tx, ty) => {
  const angle = angleTo(from.x, from.y, tx, ty);
  return { x: Math.cos(angle), y: Math.sin(angle) };
};

function nearestOpponentGap(m, me) {
  let gap = 99;
  for (const p of m.players) {
    if (p.team === 1) gap = Math.min(gap, dist(p.x, p.y, me.x, me.y));
  }
  return gap;
}

/**
 * A decent player's hands: dribble at goal, pass out of pressure,
 * charge a shot in range, support a team-mate carrier, hunt the ball
 * otherwise. Also used by the balance probe, so it plays honestly.
 */
export function autopilotInput(m) {
  const me = m.active;
  const input = blankInput();
  if (!me || m.phase !== 'play') return input;
  const owner = m.ball.owner;
  if (owner === me) return carrierHands(m, me, input);
  pilot.chargeFrames = 0;
  if (owner && owner.team === 0) return supportHands(me, owner, input);
  return huntingHands(m, me, owner, input);
}

function carrierHands(m, me, input) {
  const goalDist = dist(me.x, me.y, 100, 32);
  const pressure = nearestOpponentGap(m, me);
  if (goalDist < 26 && Math.abs(me.y - 32) < 19) {
    // Charge a little longer from further out, then let fly at a corner.
    const wanted = goalDist > 19 ? 24 : 17;
    pilot.chargeFrames += 1;
    input.shootHeld = pilot.chargeFrames < wanted;
    input.shootReleased = pilot.chargeFrames >= wanted;
    if (input.shootReleased) pilot.chargeFrames = 0;
    input.aimWorld = { x: 100, y: 32 + (me.y < 32 ? 3.4 : -3.4) };
    return input;
  }
  pilot.chargeFrames = 0;
  if (pressure < 3.6) {
    input.passPressed = true;
    input.aimWorld = { x: me.x + 18, y: me.y + (me.y < 32 ? 8 : -8) };
    return input;
  }
  input.move = toward(me, 100, 32 + (me.y - 32) * 0.35);
  input.sprint = pressure > 7;
  return input;
}

function supportHands(me, owner, input) {
  // Offer the carrier an outlet ahead of the ball.
  const tx = clamp(owner.x + 10, 5, 95);
  const ty = clamp(me.home.y, 5, 59);
  if (dist(me.x, me.y, tx, ty) > 3) input.move = toward(me, tx, ty);
  return input;
}

function huntingHands(m, me, owner, input) {
  // Defending or chasing a loose ball: close it down, tackle in range.
  input.move = toward(me, m.ball.x, m.ball.y);
  input.sprint = dist(me.x, me.y, m.ball.x, m.ball.y) > 6;
  if (owner && owner.team === 1 && dist(me.x, me.y, owner.x, owner.y) < 1.9) {
    input.passPressed = true; // the tackle button
  }
  return input;
}

/** Run the simulation; stop early when `stopWhen` or the match ends. */
function simulate(m, seconds, stopWhen = null) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    stepMatch(m, autopilotInput(m), STEP);
    m.events.length = 0;
    if (stopWhen && stopWhen(m)) return true;
    if (m.phase === 'fulltime' || m.phase === 'shootout') return true;
  }
  return false;
}

const baseUi = () => ({
  menuIndex: 0,
  difficulty: 1,
  cupRound: 2,
  records: { cups: 1, wins: 7, goals: 19, bestGrade: 'A', quests: 11 },
  resultsPrompt: 'Press ENTER to continue',
  talentChoices: [],
  talentIndex: 0,
});

const stagedMatch = (seed, roundIndex, cup, talents) => createMatch({
  seed,
  round: CUP_ROUNDS[roundIndex],
  difficulty: DIFFICULTIES[1],
  cup,
  talents,
});

// One staging routine per scene name; stageShot dispatches by table.
const SCENES = {
  cover(seed, ui) {
    const m = stagedMatch(seed, 2, true, ['boots']);
    simulate(m, 5);
    return { match: m, screen: 'title', ui };
  },

  goal(seed, ui) {
    // Try a few seeds and keep the first where Harbour score, so the
    // frame always shows a real celebration.
    for (let s = seed; s < seed + 8; s += 1) {
      const m = stagedMatch(s, 0, true, ['golden']);
      const hit = simulate(
        m, 300,
        (mm) => mm.phase === 'goal' && mm.lastScorerTeam === 0 && mm.phaseT < 2.35,
      );
      if (hit && m.phase === 'goal') return { match: m, screen: 'match', ui };
    }
    const m = stagedMatch(seed, 0, true, ['golden']);
    simulate(m, 60);
    return { match: m, screen: 'match', ui };
  },

  results(seed, ui) {
    let best = null;
    for (let s = seed; s < seed + 6; s += 1) {
      const m = stagedMatch(s, 0, false, ['boots', 'golden']);
      simulate(m, 420, (mm) => mm.phase === 'fulltime');
      if (!best || m.score[0] - m.score[1] > best.score[0] - best.score[1]) best = m;
      if (best.winner === 0 && best.score[0] >= 2) break;
    }
    ui.resultsPrompt = 'Press ENTER for the talent draft';
    return { match: best, screen: 'results', ui };
  },

  match(seed, ui) {
    // An attacking moment, first half, HUD alive.
    const m = stagedMatch(seed, 1, true, ['boots', 'lungs']);
    simulate(m, 30);
    simulate(
      m, 38,
      (mm) => mm.phase === 'play' && !mm.banner
        && mm.ball.owner && mm.ball.owner.team === 0 && mm.ball.x > 58,
    );
    return { match: m, screen: 'match', ui };
  },
};

/** Stage one named scene; returns {match, screen, ui} for main.js. */
export function stageShot(name, seed = 7) {
  pilot.chargeFrames = 0;
  const scene = SCENES[name] ?? SCENES.match;
  return scene(seed, baseUi());
}

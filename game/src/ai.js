// Team brains. Every export returns a *wish* — where to run, and for
// the carrier what to do with the ball — while match.js carries wishes
// out. Decisions stay separate from movement, which is what lets
// team-mates, opponents, the title demo and the screenshot autopilot
// all share one simulation.
import { PITCH, TUNING } from './config.js';
import { angleDiff, angleTo, clamp, dist } from './rng.js';

/** Goal line a team attacks (team 0 attacks +x). */
export const goalX = (team) => (team === 0 ? PITCH.length : 0);
/** Goal line a team defends. */
export const ownGoalX = (team) => (team === 0 ? 0 : PITCH.length);

const attackDir = (team) => (team === 0 ? 1 : -1);
const MID_Y = PITCH.width / 2;

// How each role's home spot shifts with possession, in metres along
// the attacking direction. Data, not branches: [withBall, withoutBall].
const ROLE_SHIFT = {
  GK: [0, 0],
  DF: [2, -5],
  MF: [6, -2],
  FW: [10, -2],
};

/**
 * A formation spot dragged around by the ball, so the block breathes
 * up and down the pitch instead of standing on painted crosses. The
 * side in possession steps up; the side without drops goal-side.
 */
export function formationSpot(m, p) {
  const dir = attackDir(p.team);
  const ours = Boolean(m.ball.owner && m.ball.owner.team === p.team);
  const [shiftWith, shiftWithout] = ROLE_SHIFT[p.role] ?? [4, -2];
  const blockPull = (m.ball.x - PITCH.length / 2) * 0.34;
  const x = p.home.x + blockPull + dir * (ours ? shiftWith : shiftWithout);
  const y = p.home.y + (m.ball.y - MID_Y) * 0.22;
  return { x: clamp(x, 3, 97), y: clamp(y, 4, 60) };
}

/** Closest outfield player of `team` to a point, optionally skipping one. */
export function nearestOf(m, team, x, y, skip = null) {
  let champion = null;
  let championDist = Infinity;
  for (const candidate of m.players) {
    if (candidate.team !== team || candidate.role === 'GK' || candidate === skip) continue;
    const gap = dist(candidate.x, candidate.y, x, y);
    if (gap < championDist) {
      championDist = gap;
      champion = candidate;
    }
  }
  return champion;
}

/** Gap from a point to the segment a->b, with the projection clamped. */
function segmentGap(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy || 1;
  const t = clamp(((px - ax) * vx + (py - ay) * vy) / len2, 0, 1);
  return { t, gap: dist(px, py, ax + vx * t, ay + vy * t) };
}

/** How shut the passing lane p -> mate is: 0 clear, 1 blocked. */
function laneBlockage(m, p, mate) {
  let worst = 0;
  for (const opp of m.players) {
    if (opp.team === p.team || opp.role === 'GK') continue;
    const { t, gap } = segmentGap(opp.x, opp.y, p.x, p.y, mate.x, mate.y);
    if (t < 0.12 || t > 0.92) continue; // hugging an endpoint: harmless
    worst = Math.max(worst, clamp(1 - gap / 4.5, 0, 1));
  }
  return worst;
}

// Pass-target scoring weights, named so tuning reads as football.
const PASS_WEIGHTS = { forward: 1.4, openness: 1.1, distance: -0.35, blockedLane: -9 };

/**
 * The team-mate a pass should find: forward if possible, open, down a
 * lane that is not already shut. Seeded noise lets weaker sides pick
 * the second-best option now and then.
 */
export function bestPassTarget(m, p, skill) {
  const dir = attackDir(p.team);
  const scored = [];
  for (const mate of m.players) {
    if (mate.team !== p.team || mate === p || mate.role === 'GK') continue;
    const gap = dist(p.x, p.y, mate.x, mate.y);
    if (gap < 6 || gap > 42) continue;
    const marker = nearestOf(m, 1 - p.team, mate.x, mate.y);
    const openness = marker ? dist(marker.x, marker.y, mate.x, mate.y) : 20;
    const score = (mate.x - p.x) * dir * PASS_WEIGHTS.forward
      + openness * PASS_WEIGHTS.openness
      + gap * PASS_WEIGHTS.distance
      + laneBlockage(m, p, mate) * PASS_WEIGHTS.blockedLane
      + m.rng.range(0, 4) * (1.2 - skill.shotSkill);
    scored.push({ mate, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.length ? scored[0].mate : null;
}

/**
 * What an AI carrier does with the ball. Decisions re-roll a few times
 * a second rather than every step — a player glancing up — and between
 * decisions the carrier dribbles at goal, veering off the presser.
 * Returns {action} or a movement wish.
 */
export function carrierDecision(m, p, skill) {
  const gx = goalX(p.team);
  const goalDist = dist(p.x, p.y, gx, MID_Y);
  const presser = nearestOf(m, 1 - p.team, p.x, p.y);
  const pressDist = presser ? dist(presser.x, presser.y, p.x, p.y) : 99;

  p.decisionT -= m.dt;
  p.passCd = Math.max(0, (p.passCd ?? 0) - m.dt);

  if (p.decisionT <= 0) {
    p.decisionT = m.rng.range(0.2, 0.45);
    const action = pickCarrierAction(m, p, skill, { gx, goalDist, pressDist });
    if (action) return { action };
  }
  return dribbleWish(p, presser, pressDist, gx, goalDist);
}

function pickCarrierAction(m, p, skill, ctx) {
  // Shoot in range on a kind angle; better sides need less invitation.
  const shootRange = 24 + skill.shotSkill * 5;
  const inRange = ctx.goalDist < shootRange && Math.abs(p.y - MID_Y) < 20;
  if (inRange && m.rng.chance(0.4 + skill.shotSkill * 0.5)) {
    const farCorner = MID_Y + (p.y < MID_Y ? 3.4 : -3.4);
    const wobble = m.rng.range(-1, 1) * (1.6 - skill.shotSkill);
    return {
      type: 'shoot',
      tx: ctx.gx,
      ty: farCorner + wobble,
      power: clamp(ctx.goalDist / 30, 0.45, 1),
    };
  }
  // Release under pressure, or occasionally just to switch play.
  const wantsRelease = ctx.pressDist < 5.5 || m.rng.chance(0.22);
  if (wantsRelease && p.passCd <= 0) {
    const mate = bestPassTarget(m, p, skill);
    if (mate) {
      p.passCd = 0.7;
      return { type: 'pass', to: mate, through: m.rng.chance(0.35) };
    }
  }
  return null;
}

function dribbleWish(p, presser, pressDist, gx, goalDist) {
  // Aim a little inside the far side of goal, bend away from pressure —
  // harder the closer the presser gets.
  let heading = angleTo(p.x, p.y, gx, MID_Y + (p.y - MID_Y) * 0.4);
  if (presser && pressDist < 7) {
    const escape = angleTo(presser.x, presser.y, p.x, p.y);
    const urgency = clamp(1 - pressDist / 7, 0, 1);
    heading += Math.sin(angleDiff(heading, escape)) * (0.35 + urgency * 0.45);
  }
  const sprint = pressDist > 6 && goalDist > 18;
  return { moveAngle: heading, speedFactor: sprint ? 1 : 0.82, sprint };
}

/** Run-at-a-point wish that eases off on arrival instead of orbiting. */
function chase(p, tx, ty, sprint) {
  const gap = dist(p.x, p.y, tx, ty);
  const approach = gap > 6 ? 1 : gap > 2 ? 0.7 : 0.35;
  return {
    moveAngle: angleTo(p.x, p.y, tx, ty),
    speedFactor: approach,
    sprint: sprint && gap > 5,
    arrive: gap,
  };
}

function holdShape(m, p) {
  const spot = formationSpot(m, p);
  return chase(p, spot.x, spot.y, false);
}

/**
 * Off-ball wish for one player. `pressRank` ranks closeness to the
 * ball within the team (0 = closest): the closest presses, the second
 * screens if the side presses bravely, the rest mark or hold shape.
 * In possession, forwards and midfielders run beyond the carrier.
 */
export function offBallWish(m, p, pressRank, skill, talents) {
  if (p.role === 'GK') return keeperWish(m, p, skill);
  const owner = m.ball.owner;
  if (!owner) return looseBallWish(m, p, pressRank);
  if (owner.team !== p.team) return defendingWish(m, p, owner, pressRank, skill);
  return supportingWish(m, p, owner, talents);
}

function looseBallWish(m, p, pressRank) {
  // The two nearest from each side hunt it; everyone else shapes up.
  if (pressRank > 1) return holdShape(m, p);
  const leadX = m.ball.x + m.ball.vx * 0.25;
  const leadY = m.ball.y + m.ball.vy * 0.25;
  return chase(p, leadX, leadY, true);
}

function defendingWish(m, p, owner, pressRank, skill) {
  if (pressRank === 0) {
    // Press the carrier's front foot; flag a lunge when in reach.
    const wish = chase(p, owner.x + owner.vx * 0.35, owner.y + owner.vy * 0.35, true);
    wish.tackle = dist(p.x, p.y, owner.x, owner.y) < TUNING.tackleRange + 0.5
      && p.tackleCd <= 0;
    return wish;
  }
  if (pressRank === 1 && skill.press > 0.45) {
    // Second man screens the return pass, goal-side of the carrier.
    const screenX = (owner.x + ownGoalX(p.team)) / 2;
    const screenY = owner.y + (owner.y < MID_Y ? 6 : -6);
    return chase(p, screenX, screenY, false);
  }
  const mark = nearestOf(m, 1 - p.team, p.x, p.y, owner);
  if (mark && dist(p.x, p.y, mark.x, mark.y) < 22) {
    const goalSideX = mark.x + (ownGoalX(p.team) - mark.x) * 0.18;
    return chase(p, goalSideX, mark.y, false);
  }
  return holdShape(m, p);
}

function supportingWish(m, p, owner, talents) {
  const spot = formationSpot(m, p);
  const dir = attackDir(p.team);
  // Captain's Voice makes Harbour's support runs braver.
  const bravery = talents && talents.has('captain') && p.team === 0 ? 5 : 0;
  const isRunner = (p.role === 'FW' || p.role === 'MF') && owner !== p;
  if (isRunner && Math.abs(owner.x - p.x) < 34) {
    const runX = clamp(spot.x + dir * (7 + bravery), 4, 96);
    const runY = clamp(spot.y + (p.home.y < MID_Y ? -4 : 4), 4, 60);
    return chase(p, runX, runY, true);
  }
  return chase(p, spot.x, spot.y, false);
}

/**
 * Keeper positioning: an arc off the line that grows as the ball comes
 * closer, shaded toward the ball side; rush a loose ball in the box.
 * Better keepers start further out and read the angle sooner.
 */
export function keeperWish(m, p, skill) {
  const ball = m.ball;
  const gx = ownGoalX(p.team);
  const dir = attackDir(p.team);
  const ballDist = dist(ball.x, ball.y, gx, MID_Y);
  // A loose ball in the box is the keeper's to collect — but a ball
  // flying in at shot pace is not: chasing it abandons the line and
  // every shot scores. Fast balls are met from the arc instead.
  const ballSpeed = Math.hypot(ball.vx, ball.vy);
  const looseInBox = !ball.owner
    && Math.abs(ball.x - gx) < PITCH.boxDepth
    && Math.abs(ball.y - MID_Y) < 17
    && ballSpeed < 12;
  if (looseInBox && ballDist < 15) return chase(p, ball.x, ball.y, true);
  // The keeper read this shot: dive for where it crosses the line.
  const headingHere = (p.team === 0 && ball.vx < 0) || (p.team === 1 && ball.vx > 0);
  if (!ball.owner && ball.shooter && m.shotRead && headingHere && ballSpeed > 8) {
    const t = clamp((gx - ball.x) / (ball.vx || 1), 0, 2);
    const crossY = clamp(ball.y + ball.vy * t, MID_Y - 5, MID_Y + 5);
    return chase(p, gx + dir * 2.5, crossY, true);
  }
  const advance = clamp(14 - ballDist * 0.12, 2.2, 7) * (0.7 + skill.keeper * 0.5);
  const shade = 0.45 + skill.keeper * 0.2;
  const ty = MID_Y + clamp((ball.y - MID_Y) * shade, -5.5, 5.5);
  return chase(p, gx + dir * advance, ty, false);
}

// Intent rules, first match wins. Each rule reads a small context
// snapshot so the eight states stay auditable in one table.
const INTENT_RULES = [
  { state: 'CELEBRATING', when: (c) => c.phase === 'goal' && c.lastScorerTeam === 1 },
  { state: 'DESPERATE', when: (c) => c.late && c.diff < 0 && c.ownerTeam !== -1 },
  { state: 'COUNTER', when: (c) => c.ownerTeam === 1 && c.possessionAge < 2.2 && c.ownerX < 62 },
  { state: 'BUILDING', when: (c) => c.ownerTeam === 1 && c.ownerX < 50 },
  { state: 'CHASING', when: (c) => c.ownerTeam === 1 },
  { state: 'PRESSING', when: (c) => c.ownerTeam === 0 && c.press > 0.65 },
  { state: 'MARKING', when: (c) => c.ownerTeam === 0 },
  { state: 'DESPERATE', when: (c) => c.late && c.diff !== 0 },
  { state: 'SETTLING', when: () => true },
];

/**
 * The opponent's readable state for the intent panel — one of the
 * eight INTENT_STATES, derived from possession, scoreline and clock.
 */
export function computeIntent(m) {
  const owner = m.ball.owner;
  const context = {
    phase: m.phase,
    lastScorerTeam: m.lastScorerTeam,
    diff: m.score[1] - m.score[0],
    late: m.half === 2 && m.halfElapsed > 55,
    ownerTeam: owner ? owner.team : -1,
    ownerX: owner ? owner.x : 50,
    possessionAge: m.possessionAge,
    press: m.oppAi.press,
  };
  return INTENT_RULES.find((rule) => rule.when(context)).state;
}

// The brains. Every function here returns a *wish* — where a player wants
// to run, and for the carrier what to do with the ball — and match.js is
// responsible for carrying wishes out. Keeping decisions separate from
// movement is what lets team-mates, opponents and the demo all share one
// simulation.
import { PITCH, TUNING } from './config.js';
import { angleDiff, angleTo, clamp, dist } from './rng.js';

/** The goal line a team attacks (team 0 attacks +x). */
export const goalX = (team) => (team === 0 ? PITCH.length : 0);
/** The goal line a team defends. */
export const ownGoalX = (team) => (team === 0 ? 0 : PITCH.length);

const attackDir = (team) => (team === 0 ? 1 : -1);

/**
 * A formation spot dragged around by the ball, so the whole block breathes
 * up and down the pitch instead of standing on painted crosses. The side
 * in possession steps up; the side without drops off, defenders deepest.
 */
export function formationSpot(m, p) {
  const dir = attackDir(p.team);
  const weHaveIt = Boolean(m.ball.owner && m.ball.owner.team === p.team);
  // Ball position pulls the block toward it, scaled into this team's frame.
  const pull = (m.ball.x - 50) * 0.34;
  let x = p.home.x + pull + (weHaveIt ? dir * 4 : -dir * 2);
  const y = p.home.y + (m.ball.y - 32) * 0.22;
  if (p.role === 'FW' && weHaveIt) x += dir * 6; // stretch the last line
  if (p.role === 'DF' && !weHaveIt) x -= dir * 3; // stay goal-side
  if (p.role === 'MF' && weHaveIt) x += dir * 2; // offer the next pass
  return { x: clamp(x, 3, 97), y: clamp(y, 4, 60) };
}

/** Closest outfield player of `team` to a point, optionally skipping one. */
export function nearestOf(m, team, x, y, skip = null) {
  let best = null;
  let bestDist = Infinity;
  for (const p of m.players) {
    if (p.team !== team || p.role === 'GK' || p === skip) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

/** How blocked the passing lane from `p` to `mate` is, 0 clear .. 1 shut. */
function laneBlockage(m, p, mate) {
  let worst = 0;
  for (const opp of m.players) {
    if (opp.team === p.team || opp.role === 'GK') continue;
    // Project the opponent onto the pass segment and measure the gap.
    const vx = mate.x - p.x;
    const vy = mate.y - p.y;
    const len2 = vx * vx + vy * vy || 1;
    const t = clamp(((opp.x - p.x) * vx + (opp.y - p.y) * vy) / len2, 0, 1);
    if (t < 0.12 || t > 0.92) continue; // too close to either end to matter
    const gap = dist(opp.x, opp.y, p.x + vx * t, p.y + vy * t);
    worst = Math.max(worst, clamp(1 - gap / 4.5, 0, 1));
  }
  return worst;
}

/**
 * The team-mate a pass should find: forward if possible, open, with a lane
 * that is not already shut. A little seeded noise keeps weaker sides
 * picking the second-best option now and then.
 */
export function bestPassTarget(m, p, skill) {
  const dir = attackDir(p.team);
  let best = null;
  let bestScore = -Infinity;
  for (const mate of m.players) {
    if (mate.team !== p.team || mate === p || mate.role === 'GK') continue;
    const d = dist(p.x, p.y, mate.x, mate.y);
    if (d < 6 || d > 42) continue;
    const forward = (mate.x - p.x) * dir;
    const marker = nearestOf(m, 1 - p.team, mate.x, mate.y);
    const open = marker ? dist(marker.x, marker.y, mate.x, mate.y) : 20;
    const score = forward * 1.4
      + open * 1.1
      - d * 0.35
      - laneBlockage(m, p, mate) * 9
      + m.rng.range(0, 4) * (1.2 - skill.shotSkill);
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/**
 * What an AI carrier does with the ball. Decisions are re-rolled a few
 * times a second rather than every step, which reads as a player glancing
 * up; between decisions the carrier dribbles at goal, veering off the
 * nearest presser. Returns either {action} or a movement wish.
 */
export function carrierDecision(m, p, skill) {
  const gx = goalX(p.team);
  const goalDist = dist(p.x, p.y, gx, 32);
  const presser = nearestOf(m, 1 - p.team, p.x, p.y);
  const pressDist = presser ? dist(presser.x, presser.y, p.x, p.y) : 99;

  p.decisionT -= m.dt;
  p.passCd = Math.max(0, (p.passCd ?? 0) - m.dt);

  if (p.decisionT <= 0) {
    p.decisionT = m.rng.range(0.3, 0.55);
    // Shoot when in range and the angle is kind; better sides need less
    // invitation and pick a corner more precisely.
    const shootRange = 24 + skill.shotSkill * 5;
    if (goalDist < shootRange && Math.abs(p.y - 32) < 20
      && m.rng.chance(0.4 + skill.shotSkill * 0.5)) {
      const corner = 32 + (p.y < 32 ? 3.4 : -3.4)
        + m.rng.range(-1, 1) * (1.6 - skill.shotSkill);
      return {
        action: { type: 'shoot', tx: gx, ty: corner, power: clamp(goalDist / 30, 0.45, 1) },
      };
    }
    // Release the ball when pressed, or occasionally just to switch play.
    if ((pressDist < 5.5 || m.rng.chance(0.22)) && p.passCd <= 0) {
      const mate = bestPassTarget(m, p, skill);
      if (mate) {
        p.passCd = 1.1;
        return { action: { type: 'pass', to: mate, through: m.rng.chance(0.35) } };
      }
    }
  }

  // Dribble: aim a little inside the far side of goal, and bend away from
  // pressure — harder the closer the presser gets.
  let angle = angleTo(p.x, p.y, gx, 32 + (p.y - 32) * 0.4);
  if (presser && pressDist < 7) {
    const away = angleTo(presser.x, presser.y, p.x, p.y);
    const urgency = clamp(1 - pressDist / 7, 0, 1);
    angle += Math.sin(angleDiff(angle, away)) * (0.35 + urgency * 0.45);
  }
  const sprint = pressDist > 6 && goalDist > 18;
  return { moveAngle: angle, speedFactor: sprint ? 1 : 0.82, sprint };
}

function chase(p, tx, ty, sprint) {
  const d = dist(p.x, p.y, tx, ty);
  return {
    moveAngle: angleTo(p.x, p.y, tx, ty),
    // Ease off on arrival so players settle instead of orbiting their spot.
    speedFactor: d > 6 ? 1 : d > 2 ? 0.7 : 0.35,
    sprint: sprint && d > 5,
    arrive: d,
  };
}

const holdShape = (m, p) => {
  const spot = formationSpot(m, p);
  return chase(p, spot.x, spot.y, false);
};

/**
 * Off-ball wish for one player. `pressRank` is how close this player is
 * to the ball among their team (0 = closest): the closest presses, the
 * second cuts the return pass if the side presses bravely enough, and
 * everyone else marks or holds shape. In possession, forwards and
 * midfielders make runs beyond the carrier.
 */
export function offBallWish(m, p, pressRank, skill, talents) {
  if (p.role === 'GK') return keeperWish(m, p, skill);
  const owner = m.ball.owner;

  if (!owner) {
    // Loose ball: the two nearest from each side hunt it, the rest shape up.
    if (pressRank <= 1) {
      return chase(p, m.ball.x + m.ball.vx * 0.25, m.ball.y + m.ball.vy * 0.25, true);
    }
    return holdShape(m, p);
  }

  if (owner.team !== p.team) {
    if (pressRank === 0) {
      // Press the carrier's front foot and lunge when in reach.
      return {
        ...chase(p, owner.x + owner.vx * 0.35, owner.y + owner.vy * 0.35, true),
        tackle: dist(p.x, p.y, owner.x, owner.y) < TUNING.tackleRange + 0.5
          && p.tackleCd <= 0,
      };
    }
    if (pressRank === 1 && skill.press > 0.45) {
      // Second man screens the return pass, goal-side of the carrier.
      const gx = ownGoalX(p.team);
      return chase(p, (owner.x + gx) / 2, owner.y + (owner.y < 32 ? 6 : -6), false);
    }
    // Mark the nearest opponent from the goal side.
    const mark = nearestOf(m, 1 - p.team, p.x, p.y, owner);
    if (mark && dist(p.x, p.y, mark.x, mark.y) < 22) {
      const gx = ownGoalX(p.team);
      return chase(p, mark.x + (gx - mark.x) * 0.18, mark.y, false);
    }
    return holdShape(m, p);
  }

  // We have it: support angles and forward runs. Captain's Voice makes
  // Harbour's runs braver.
  const spot = formationSpot(m, p);
  const dir = attackDir(p.team);
  const brave = talents && talents.has('captain') && p.team === 0 ? 5 : 0;
  if ((p.role === 'FW' || p.role === 'MF') && owner !== p
    && Math.abs(owner.x - p.x) < 34) {
    return chase(
      p,
      clamp(spot.x + dir * (7 + brave), 4, 96),
      clamp(spot.y + (p.home.y < 32 ? -4 : 4), 4, 60),
      true,
    );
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
  const ballDist = dist(ball.x, ball.y, gx, 32);
  const looseInBox = !ball.owner
    && Math.abs(ball.x - gx) < PITCH.boxDepth
    && Math.abs(ball.y - 32) < 17;
  if (looseInBox && ballDist < 15) return chase(p, ball.x, ball.y, true);
  const out = clamp(14 - ballDist * 0.12, 2.2, 7) * (0.7 + skill.keeper * 0.5);
  const shade = 0.45 + skill.keeper * 0.2;
  const ty = 32 + clamp((ball.y - 32) * shade, -5.5, 5.5);
  return chase(p, gx + dir * out, ty, false);
}

/**
 * The opponent's readable state for the intent panel — one of the eight
 * INTENT_STATES, derived from possession, scoreline and the clock so the
 * player can see a press or a desperate late push coming.
 */
export function computeIntent(m) {
  const owner = m.ball.owner;
  const diff = m.score[1] - m.score[0];
  const late = m.half === 2 && m.halfElapsed > 55;
  if (m.phase === 'goal' && m.lastScorerTeam === 1) return 'CELEBRATING';
  if (owner && owner.team === 1) {
    if (late && diff < 0) return 'DESPERATE';
    if (m.possessionAge < 2.2 && owner.x < 62) return 'COUNTER';
    return owner.x < 50 ? 'BUILDING' : 'CHASING';
  }
  if (owner && owner.team === 0) {
    if (late && diff < 0) return 'DESPERATE';
    return m.oppAi.press > 0.65 ? 'PRESSING' : 'MARKING';
  }
  return late && diff !== 0 ? 'DESPERATE' : 'SETTLING';
}

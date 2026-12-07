// Canvas painting for a live match: weather-lit stadium, striped and
// worn pitch with full markings, kit-wearing players with shadows and
// sweat, the ball and its height, and the cream-card HUD. Painting
// reads match state and never mutates it.
import { INTENT_STATES, PITCH, PLAYER_TEAM, STAGE, VIEW } from './config.js';
import { clamp, clockText, easeOut } from './rng.js';

const FONT_STACK = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';
export const font = (size, weight = 700) => `${weight} ${size}px ${FONT_STACK}`;
const TAU = Math.PI * 2;
const INK = '#1c2b1e';
const CARD_FILL = 'rgba(255,250,238,0.94)';

/**
 * World metres to screen pixels. The far touchline is squeezed inward
 * and raised, so the pitch reads with a gentle broadcast perspective;
 * `scale` shrinks sprites toward the far side to match.
 */
export function project(x, y) {
  const t = clamp(y / PITCH.width, 0, 1);
  const inset = STAGE.farInset * (1 - t);
  const left = STAGE.left + inset;
  const width = (STAGE.right - STAGE.left) - inset * 2;
  return {
    x: left + (x / PITCH.length) * width,
    y: STAGE.top + Math.pow(t, 1.08) * (STAGE.bottom - STAGE.top),
    scale: 0.78 + t * 0.42,
  };
}

/** Screen pixels back to world metres (mouse aim); inverts project(). */
export function unproject(sx, sy) {
  // The y curve is monotonic, so bisect it instead of scanning.
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i += 1) {
    const mid = (lo + hi) / 2;
    const y = STAGE.top + Math.pow(mid, 1.08) * (STAGE.bottom - STAGE.top);
    if (y < sy) lo = mid;
    else hi = mid;
  }
  const t = clamp((lo + hi) / 2, 0, 1);
  const inset = STAGE.farInset * (1 - t);
  const left = STAGE.left + inset;
  const width = (STAGE.right - STAGE.left) - inset * 2;
  return {
    x: clamp(((sx - left) / width) * PITCH.length, 0, PITCH.length),
    y: clamp(t * PITCH.width, 0, PITCH.width),
  };
}

function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function fillRounded(ctx, x, y, w, h, r, colour) {
  rounded(ctx, x, y, w, h, r);
  ctx.fillStyle = colour;
  ctx.fill();
}

function disc(ctx, x, y, r, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function ellipse(ctx, x, y, rx, ry, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
}

function text(ctx, value, x, y, size, weight, colour, align = 'center', maxWidth) {
  ctx.font = font(size, weight);
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  if (maxWidth) ctx.fillText(value, x, y, maxWidth);
  else ctx.fillText(value, x, y);
}

/** The cream HUD card used by every panel and menu. */
export function card(ctx, x, y, w, h, fill = CARD_FILL) {
  ctx.save();
  ctx.shadowColor = 'rgba(20,40,20,0.35)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  fillRounded(ctx, x, y, w, h, 12, fill);
  ctx.restore();
  rounded(ctx, x, y, w, h, 12);
  ctx.strokeStyle = 'rgba(30,50,30,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

// Crowd dots and flags are generated once from a fixed seed so the
// stand looks identical in every frame and every screenshot.
const CROWD = (() => {
  const dots = [];
  let s = 1234567;
  const rnd = () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  const palette = ['#f4d35e', '#ee964b', '#faf0ca', '#0d3b66', '#e23b3b', '#ffffff', '#7fb069', '#f2c79b'];
  for (let row = 0; row < 7; row += 1) {
    for (let i = 0; i < 150; i += 1) {
      dots.push({
        x: 30 + rnd() * 1220,
        y: 52 + row * 13 + rnd() * 6,
        c: palette[Math.floor(rnd() * palette.length)],
        phase: rnd() * TAU,
      });
    }
  }
  return dots;
})();

const STAND_FLAGS = [
  { x: 150, colour: '#1d7fd6' }, { x: 430, colour: '#ffd23f' },
  { x: 700, colour: '#ffffff' }, { x: 1130, colour: '#e23b3b' },
];

const AD_BOARDS = [
  ['POPPY COLA', '#e23b3b'], ['HARBOUR AIR', '#14619f'], ['BOOT & CO', '#20242c'],
  ['SUNNY TEA', '#e8a013'], ['PIER PIES', '#7a1f2b'], ['GOLDEN BOOT', '#0e9f6e'],
];

const CLOUDS = [[180, 36, 1], [520, 24, 0.7], [900, 40, 0.85]];

export function drawStadium(ctx, m, time) {
  const weather = m?.weather;
  paintSky(ctx, weather, time);
  paintStand(ctx, m, time);
  paintBoardsAndLights(ctx, m, time);
  if (weather?.id === 'shower') paintRain(ctx, time);
}

function paintSky(ctx, weather, time) {
  const sky = ctx.createLinearGradient(0, 0, 0, 170);
  sky.addColorStop(0, weather?.skyTop ?? '#7ec8f7');
  sky.addColorStop(1, weather?.skyBottom ?? '#cdeffd');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  const golden = weather?.id === 'golden';
  const overcast = weather?.id === 'shower';
  if (!overcast) {
    // Sun with a soft halo, lower and warmer at golden hour.
    const sunY = golden ? 66 : 44;
    disc(ctx, 1180, sunY, golden ? 58 : 48, 'rgba(255,214,140,0.45)');
    disc(ctx, 1180, sunY, 30, golden ? 'rgba(255,190,90,0.95)' : 'rgba(255,236,160,0.9)');
  }
  ctx.fillStyle = overcast ? 'rgba(230,238,244,0.9)' : 'rgba(255,255,255,0.85)';
  const drift = weather?.id === 'breeze' ? (time * 14) % 1400 - 80 : 0;
  for (const [cx, cy, s] of CLOUDS) {
    const x = ((cx + drift) % 1400 + 1400) % 1400 - 60;
    ctx.beginPath();
    ctx.ellipse(x, cy, 52 * s, 15 * s, 0, 0, TAU);
    ctx.ellipse(x + 34 * s, cy + 4 * s, 38 * s, 12 * s, 0, 0, TAU);
    ctx.fill();
  }
}

function paintStand(ctx, m, time) {
  // Roof fascia with the club name, then the crowd bowl.
  ctx.fillStyle = '#274156';
  ctx.fillRect(0, 34, VIEW.width, 16);
  text(ctx, '★  GOLDEN BOOT CUP  ★  HARBOUR CITY  ★  EST. 1927  ★', 640, 47, 13, 800, '#f4d35e');
  const stand = ctx.createLinearGradient(0, 50, 0, 150);
  stand.addColorStop(0, '#3d5a73');
  stand.addColorStop(1, '#2c4356');
  ctx.fillStyle = stand;
  ctx.fillRect(0, 50, VIEW.width, 102);

  const bounce = m ? m.crowd * 3.2 : 1;
  for (const dot of CROWD) {
    const hop = Math.abs(Math.sin(time * 5 + dot.phase)) * bounce;
    disc(ctx, dot.x, dot.y - hop, 3.1, dot.c);
  }

  // Flags ripple above the crowd; harder when the crowd is roaring.
  for (const flag of STAND_FLAGS) {
    const wave = Math.sin(time * 6 + flag.x) * (2 + bounce);
    ctx.strokeStyle = 'rgba(240,240,240,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(flag.x, 96);
    ctx.lineTo(flag.x, 62);
    ctx.stroke();
    ctx.fillStyle = flag.colour;
    ctx.beginPath();
    ctx.moveTo(flag.x, 62);
    ctx.quadraticCurveTo(flag.x + 16, 58 + wave, flag.x + 30, 64 + wave);
    ctx.quadraticCurveTo(flag.x + 16, 70 + wave, flag.x, 74);
    ctx.closePath();
    ctx.fill();
  }

  ctx.font = font(15, 800);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(20,40,55,0.75)';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  const awayLabel = m ? m.round.name.toUpperCase() + ' AWAY END' : 'AWAY END';
  for (const [label, x] of [['COME ON HARBOUR!', 300], [awayLabel, 980]]) {
    ctx.strokeText(label, x, 140);
    ctx.fillText(label, x, 140);
  }
}

function paintBoardsAndLights(ctx, m, time) {
  AD_BOARDS.forEach(([label, colour], i) => {
    const x = 92 + i * 184;
    fillRounded(ctx, x, 148, 176, 20, 3, colour);
    text(ctx, label, x + 88, 162, 12, 800, '#ffffff');
  });
  for (const fx of [36, 1244]) {
    ctx.strokeStyle = '#5a6b7a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(fx, 168);
    ctx.lineTo(fx, 66);
    ctx.stroke();
    fillRounded(ctx, fx - 17, 44, 34, 24, 3, '#33424f');
    // Lamps glow a little harder under a grey sky.
    const lamp = m?.weather?.id === 'shower' ? '#fff2a8' : '#fff6c9';
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 3; col += 1) {
        disc(ctx, fx - 10 + col * 10, 51 + row * 10, 3.4, lamp);
      }
    }
  }
  void time;
}

/** Slanted rain streaks, purely cosmetic and time-driven. */
function paintRain(ctx, time) {
  ctx.strokeStyle = 'rgba(220,235,250,0.5)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let i = 0; i < 110; i += 1) {
    const seedX = (i * 173) % 1320;
    const fall = (time * 620 + i * 97) % 840;
    const x = seedX - fall * 0.18;
    ctx.moveTo(x, fall - 40);
    ctx.lineTo(x - 4, fall - 22);
  }
  ctx.stroke();
}

// Worn patches in the busy areas: centre, both boxes, both spots.
const WEAR_PATCHES = [
  [50, 32, 7], [12, 32, 6], [88, 32, 6], [50, 10, 4], [50, 54, 4],
  [25, 32, 4.5], [75, 32, 4.5],
];

export function drawPitch(ctx, m) {
  const weather = m?.weather;
  ctx.fillStyle = '#3f9e4d';
  ctx.fillRect(0, 168, VIEW.width, VIEW.height - 168);

  // Mowing stripes that follow the perspective; tint follows weather.
  for (let i = 0; i < 10; i += 1) {
    const corners = [
      project(i * 10, 0), project(i * 10 + 10, 0),
      project(i * 10 + 10, PITCH.width), project(i * 10, PITCH.width),
    ];
    ctx.fillStyle = i % 2
      ? (weather?.grassB ?? '#4cb85c')
      : (weather?.grassA ?? '#43aa52');
    tracePolygon(ctx, corners);
    ctx.fill();
  }

  for (const [wx, wy, wr] of WEAR_PATCHES) {
    const pos = project(wx, wy);
    ellipse(
      ctx, pos.x, pos.y, wr * 11 * pos.scale, wr * 4.4 * pos.scale,
      'rgba(214,196,130,0.16)',
    );
  }

  paintMarkings(ctx, m);
  paintCornerFlags(ctx);
}

function tracePolygon(ctx, points) {
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.closePath();
}

function paintLine(ctx, points, width = 2.4) {
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], index) => {
    const point = project(x, y);
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.stroke();
}

function paintMarkings(ctx, m) {
  const L = PITCH.length;
  const W = PITCH.width;
  paintLine(ctx, [[0, 0], [L, 0], [L, W], [0, W], [0, 0]], 3);
  paintLine(ctx, [[50, 0], [50, W]]);

  // Centre circle and spot.
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let a = 0; a <= TAU + 0.01; a += 0.15) {
    const point = project(50 + Math.cos(a) * PITCH.circleR, 32 + Math.sin(a) * PITCH.circleR);
    if (a === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  }
  ctx.stroke();
  paintSpot(ctx, 50, 32);

  for (const side of [0, 1]) {
    const gx = side === 0 ? 0 : L;
    const dir = side === 0 ? 1 : -1;
    const boxX = gx + dir * PITCH.boxDepth;
    paintLine(ctx, [
      [gx, 32 - PITCH.boxWidth / 2], [boxX, 32 - PITCH.boxWidth / 2],
      [boxX, 32 + PITCH.boxWidth / 2], [gx, 32 + PITCH.boxWidth / 2],
    ]);
    const sixX = gx + dir * PITCH.sixDepth;
    paintLine(ctx, [
      [gx, 32 - PITCH.sixWidth / 2], [sixX, 32 - PITCH.sixWidth / 2],
      [sixX, 32 + PITCH.sixWidth / 2], [gx, 32 + PITCH.sixWidth / 2],
    ]);
    // Penalty arc outside each box.
    ctx.beginPath();
    for (let a = -0.9; a <= 0.9; a += 0.15) {
      const px = gx + dir * PITCH.spotDist + Math.cos(a) * dir * PITCH.circleR;
      const py = 32 + Math.sin(a) * PITCH.circleR;
      if (Math.abs(px - gx) < PITCH.boxDepth) continue;
      const point = project(px, py);
      ctx.lineTo(point.x, point.y);
    }
    ctx.stroke();
    paintSpot(ctx, gx + dir * PITCH.spotDist, 32);
    drawGoal(ctx, m, gx, dir);
  }
}

function paintCornerFlags(ctx) {
  const corners = [[0, 0], [PITCH.length, 0], [0, PITCH.width], [PITCH.length, PITCH.width]];
  for (const [cx, cy] of corners) {
    const point = project(cx, cy);
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(point.x, point.y - 16 * point.scale);
    ctx.stroke();
    ctx.fillStyle = '#e23b3b';
    ctx.beginPath();
    ctx.moveTo(point.x, point.y - 16 * point.scale);
    ctx.lineTo(point.x + 10 * point.scale, point.y - 12.5 * point.scale);
    ctx.lineTo(point.x, point.y - 9 * point.scale);
    ctx.closePath();
    ctx.fill();
  }
}

function paintSpot(ctx, x, y) {
  const point = project(x, y);
  ellipse(ctx, point.x, point.y, 3.4 * point.scale, 2 * point.scale, 'rgba(255,255,255,0.95)');
}

function drawGoal(ctx, m, gx, dir) {
  const top = project(gx, 32 - PITCH.goalWidth / 2);
  const bottom = project(gx, 32 + PITCH.goalWidth / 2);
  const backTop = project(gx - dir * PITCH.goalDepth, 32 - PITCH.goalWidth / 2);
  const backBottom = project(gx - dir * PITCH.goalDepth, 32 + PITCH.goalWidth / 2);
  const height = 34 * top.scale;
  const scoredHere = m && ((gx === 0 && m.lastScorerTeam === 1)
    || (gx === PITCH.length && m.lastScorerTeam === 0));
  const ripple = scoredHere ? Math.sin(m.time * 22) * 5 * m.netRipple : 0;

  // Net, rippling for a moment after a goal.
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.moveTo(top.x, top.y - height);
  ctx.lineTo(backTop.x + ripple * dir, backTop.y - height * 0.8);
  ctx.lineTo(backBottom.x + ripple * dir, backBottom.y - height * 0.8);
  ctx.lineTo(bottom.x, bottom.y - height);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 5; i += 1) {
    const t = i / 5;
    ctx.beginPath();
    ctx.moveTo(top.x + (bottom.x - top.x) * t, top.y + (bottom.y - top.y) * t - height);
    ctx.lineTo(
      backTop.x + (backBottom.x - backTop.x) * t + ripple * dir,
      backTop.y + (backBottom.y - backTop.y) * t - height * 0.8,
    );
    ctx.stroke();
  }
  for (let i = 1; i < 3; i += 1) {
    const t = i / 3;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y - height * t);
    ctx.lineTo(bottom.x, bottom.y - height * t);
    ctx.stroke();
  }

  // Posts and crossbar.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(top.x, top.y - height);
  ctx.lineTo(bottom.x, bottom.y - height);
  ctx.lineTo(bottom.x, bottom.y);
  ctx.stroke();
  ctx.lineCap = 'butt';
}

export function drawPlayer(ctx, m, p, isActive) {
  const pos = project(p.x, p.y);
  const s = pos.scale;
  const run = clamp(p.speedNow / 8, 0, 1);
  const bob = Math.abs(Math.sin(p.anim)) * 3 * run * s;
  const celebrating = p.celebrating > 0;
  const jump = celebrating ? Math.abs(Math.sin(p.anim * 0.9)) * 9 * s : 0;
  const kit = p.team === 0 ? PLAYER_TEAM : m.round;
  const shirt = p.role === 'GK' ? kit.keeper : kit.shirt;
  const shirtDark = p.role === 'GK' ? kit.keeper : kit.shirtDark;
  const baseY = pos.y - bob - jump;

  paintPlayerShadow(ctx, m, pos, s);
  if (isActive) paintActiveMarker(ctx, m, p, pos, s);
  paintLegs(ctx, p, kit, pos, baseY, s, run);
  paintArms(ctx, p, pos, baseY, s, run, celebrating);
  paintTorso(ctx, p, shirt, shirtDark, pos, baseY, s);
  paintHead(ctx, p, pos, baseY, s);
  if (run > 0.72 && !celebrating) paintSweat(ctx, m, p, pos, baseY, s);
  ctx.lineCap = 'butt';
}

function paintPlayerShadow(ctx, m, pos, s) {
  // Shadows stretch away from the sun; longest at golden hour.
  const stretch = m?.weather?.id === 'golden' ? 12 : 3;
  ellipse(ctx, pos.x + stretch * s, pos.y + 2, 11 * s, 4 * s, 'rgba(15,50,20,0.35)');
}

function paintActiveMarker(ctx, m, p, pos, s) {
  // Pulsing ring, facing tick, and a bobbing arrow overhead.
  const pulse = 1 + Math.sin(m.time * 6) * 0.06;
  ctx.strokeStyle = '#ffd23f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(pos.x, pos.y + 2, 15 * s * pulse, 6 * s * pulse, 0, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,210,63,0.85)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(pos.x, pos.y + 2);
  ctx.lineTo(pos.x + Math.cos(p.face) * 19 * s, pos.y + 2 + Math.sin(p.face) * 8 * s);
  ctx.stroke();
  const arrowY = pos.y - 52 * s + Math.sin(m.time * 6) * 3;
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.moveTo(pos.x - 7, arrowY);
  ctx.lineTo(pos.x + 7, arrowY);
  ctx.lineTo(pos.x, arrowY + 9);
  ctx.closePath();
  ctx.fill();
}

function paintLegs(ctx, p, kit, pos, baseY, s, run) {
  const legSwing = Math.sin(p.anim) * 8 * run * s;
  const lunge = p.lungeT > 0 ? 6 * s : 0;
  const fx = Math.cos(p.face);
  const feet = [
    pos.x - 3 * s + legSwing + fx * lunge,
    pos.x + 3 * s - legSwing + fx * lunge,
  ];
  ctx.lineCap = 'round';
  // Skin first, socks over the lower half, boots at the ends.
  ctx.strokeStyle = p.skin;
  ctx.lineWidth = 4.4 * s;
  ctx.beginPath();
  ctx.moveTo(pos.x - 3 * s, baseY - 13 * s);
  ctx.lineTo(feet[0], baseY);
  ctx.moveTo(pos.x + 3 * s, baseY - 13 * s);
  ctx.lineTo(feet[1], baseY);
  ctx.stroke();
  ctx.strokeStyle = kit.socks;
  ctx.lineWidth = 4.6 * s;
  ctx.beginPath();
  ctx.moveTo(pos.x - 3 * s + legSwing * 0.75, baseY - 4.5 * s);
  ctx.lineTo(feet[0], baseY);
  ctx.moveTo(pos.x + 3 * s - legSwing * 0.75, baseY - 4.5 * s);
  ctx.lineTo(feet[1], baseY);
  ctx.stroke();
  disc(ctx, feet[0], baseY, 2.2 * s, '#20242c');
  disc(ctx, feet[1], baseY, 2.2 * s, '#20242c');
  fillRounded(ctx, pos.x - 7.5 * s, baseY - 19 * s, 15 * s, 8 * s, 2.5 * s, kit.shorts);
}

function paintArms(ctx, p, pos, baseY, s, run, celebrating) {
  ctx.strokeStyle = p.skin;
  ctx.lineCap = 'round';
  ctx.lineWidth = 3.8 * s;
  const armSwing = Math.sin(p.anim) * 6 * run * s;
  const hands = celebrating
    ? [[pos.x - 12 * s, baseY - 44 * s], [pos.x + 12 * s, baseY - 44 * s]]
    : p.role === 'GK'
      ? [[pos.x - 13 * s, baseY - 24 * s], [pos.x + 13 * s, baseY - 24 * s]]
      : [
        [pos.x - 9 * s - armSwing * 0.6, baseY - 19 * s],
        [pos.x + 9 * s + armSwing * 0.6, baseY - 19 * s],
      ];
  ctx.beginPath();
  ctx.moveTo(pos.x - 7 * s, baseY - 30 * s);
  ctx.lineTo(hands[0][0], hands[0][1]);
  ctx.moveTo(pos.x + 7 * s, baseY - 30 * s);
  ctx.lineTo(hands[1][0], hands[1][1]);
  ctx.stroke();
  if (p.role === 'GK') {
    // Keeper gloves.
    disc(ctx, hands[0][0], hands[0][1], 3.4 * s, '#ffffff');
    disc(ctx, hands[1][0], hands[1][1], 3.4 * s, '#ffffff');
  }
}

function paintTorso(ctx, p, shirt, shirtDark, pos, baseY, s) {
  fillRounded(ctx, pos.x - 8.5 * s, baseY - 34 * s, 17 * s, 16 * s, 4 * s, shirt);
  fillRounded(ctx, pos.x + 3.5 * s, baseY - 34 * s, 5 * s, 16 * s, 2.5 * s, shirtDark);
  text(ctx, String(p.num), pos.x - 1 * s, baseY - 22.5 * s, Math.max(8, 10.5 * s), 800, 'rgba(255,255,255,0.92)');
}

function paintHead(ctx, p, pos, baseY, s) {
  disc(ctx, pos.x, baseY - 40 * s, 6.2 * s, p.skin);
  ctx.fillStyle = p.hair;
  ctx.beginPath();
  ctx.arc(pos.x, baseY - 42.5 * s, 6 * s, Math.PI * 0.95, Math.PI * 2.05);
  ctx.fill();
}

/** Sweat flicks off a sprinting player, phase-locked to the stride. */
function paintSweat(ctx, m, p, pos, baseY, s) {
  for (let i = 0; i < 3; i += 1) {
    const phase = (m.time * 3 + i / 3 + p.num * 0.13) % 1;
    const dx = -Math.cos(p.face) * phase * 16 * s;
    const dy = -phase * 10 * s + phase * phase * 14 * s;
    disc(
      ctx, pos.x + dx, baseY - 38 * s + dy, 1.5 * s * (1 - phase * 0.5),
      `rgba(210,240,255,${0.75 * (1 - phase)})`,
    );
  }
}

export function drawBall(ctx, m) {
  const ball = m.ball;
  // Fading ghosts behind a struck ball.
  for (const ghost of m.ballTrail ?? []) {
    const pos = project(ghost.x, ghost.y);
    disc(
      ctx, pos.x, pos.y - 6.4 * pos.scale - ghost.z * 9 * pos.scale,
      5 * pos.scale, `rgba(255,255,255,${clamp(ghost.life * 1.6, 0, 0.35)})`,
    );
  }

  const pos = project(ball.x, ball.y);
  const s = pos.scale;
  const lift = ball.z * 9 * s;
  // Shadow stays on the grass and shrinks as the ball climbs.
  ellipse(
    ctx, pos.x + 2, pos.y + 2, (7 - clamp(ball.z, 0, 3)) * s, 2.8 * s,
    'rgba(15,50,20,0.4)',
  );
  const r = 6.4 * s;
  const cy = pos.y - r - lift;
  disc(ctx, pos.x, cy, r, '#ffffff');
  ctx.strokeStyle = 'rgba(30,40,50,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(pos.x, cy, r, 0, TAU);
  ctx.stroke();
  for (let i = 0; i < 3; i += 1) {
    const a = ball.spin + (i * TAU) / 3;
    disc(ctx, pos.x + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r * 0.55, r * 0.3, '#20242c');
  }
  disc(ctx, pos.x, cy, r * 0.34, '#20242c');
}

export function drawConfetti(ctx, m) {
  for (const piece of m.confetti) {
    const pos = project(piece.x, piece.y);
    ctx.save();
    ctx.translate(pos.x, pos.y - 60 - (3 - piece.life) * 26);
    ctx.rotate(piece.rot);
    ctx.globalAlpha = clamp(piece.life, 0, 1);
    ctx.fillStyle = piece.color;
    ctx.fillRect(-3.4, -2, 6.8, 4);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------- HUD

function kitBadge(ctx, x, short, shirt) {
  fillRounded(ctx, x, 28, 34, 34, 7, shirt);
  ctx.strokeStyle = 'rgba(30,50,30,0.35)';
  ctx.lineWidth = 1.4;
  rounded(ctx, x, 28, 34, 34, 7);
  ctx.stroke();
  text(ctx, short, x + 17, 50, 13, 800, shirt === '#f2f2f2' ? '#20242c' : '#ffffff');
}

export function drawScoreboard(ctx, m) {
  card(ctx, 22, 16, 330, 58);
  kitBadge(ctx, 34, PLAYER_TEAM.short, PLAYER_TEAM.shirt);
  kitBadge(ctx, 252, m.round.short, m.round.shirt);
  text(ctx, m.round.round, 160, 27, 10.5, 700, '#5a6b5a');
  text(ctx, `${m.score[0]} — ${m.score[1]}`, 160, 54, 30, 900, INK);
  const halfLabel = m.phase === 'shootout' ? 'PENS' : m.half === 1 ? '1ST' : '2ND';
  text(ctx, `${halfLabel}  ${clockText(m.clock)}`, 160, 70, 15, 800, '#c0392b');
}

export function drawMomentum(ctx, m) {
  card(ctx, 928, 16, 330, 58);
  text(ctx, 'MOMENTUM', 944, 34, 11, 800, INK, 'left');
  const mood = m.crowd > 0.72 ? 'ROARING' : m.crowd > 0.45 ? 'BUZZING' : 'MURMURING';
  text(ctx, 'CROWD ' + mood, 1242, 34, 11, 800, INK, 'right');
  if (m.weather) {
    text(ctx, m.weather.label.toUpperCase(), 1093, 34, 10, 700, '#5a7260');
  }

  // Blue pushes right for Harbour, red left for the visitors.
  fillRounded(ctx, 944, 44, 298, 14, 7, '#e6ddc8');
  const mid = 944 + 149;
  const width = Math.abs(m.momentum) * 145;
  if (width > 2) {
    const colour = m.momentum >= 0 ? PLAYER_TEAM.shirt : '#e23b3b';
    fillRounded(ctx, m.momentum >= 0 ? mid : mid - width, 44, width, 14, 7, colour);
  }
  ctx.fillStyle = INK;
  ctx.fillRect(mid - 1, 42, 2, 18);
}

export function drawQuests(ctx, m) {
  card(ctx, 16, 196, 196, 104);
  text(ctx, 'MATCH QUESTS', 30, 216, 11.5, 800, INK, 'left');
  m.quests.forEach((quest, i) => {
    const y = 240 + i * 21;
    const mark = quest.done ? '✓' : quest.failed ? '✗' : '○';
    const markColour = quest.done ? '#0e9f6e' : quest.failed ? '#b0a696' : '#e8a013';
    text(ctx, mark, 30, y, 13, 800, markColour, 'left');
    text(ctx, quest.name, 50, y, 12.5, 700, quest.failed ? '#9a917f' : INK, 'left');
  });
}

export function drawIntentPanel(ctx, m) {
  card(ctx, 1096, 196, 172, 196);
  text(ctx, m.round.short + ' INTENT', 1110, 216, 11.5, 800, INK, 'left');
  INTENT_STATES.forEach((state, i) => {
    const y = 226 + i * 20;
    const live = m.intent === state;
    if (live) fillRounded(ctx, 1106, y - 13, 152, 18, 5, m.round.shirtDark);
    text(
      ctx, (live ? '▶ ' : '   ') + state, 1114, y,
      12, live ? 900 : 700, live ? '#ffffff' : '#8a9484', 'left',
    );
  });
}

export function drawCommentary(ctx, m) {
  if (!m.commentary.length) return;
  card(ctx, 16, 640, 372, 96, 'rgba(28,43,30,0.82)');
  m.commentary.slice(0, 3).forEach((line, i) => {
    text(
      ctx, `${Math.floor(line.clock / 60)}'  ${line.text}`, 30, 668 + i * 22,
      12.5, i === 0 ? 800 : 600,
      i === 0 ? '#ffe9a8' : 'rgba(255,255,255,0.66)', 'left', 348,
    );
  });
}

function meter(ctx, x, y, w, fraction, colour) {
  fillRounded(ctx, x, y, w, 9, 4.5, '#e6ddc8');
  if (fraction > 0.01) fillRounded(ctx, x, y, w * clamp(fraction, 0, 1), 9, 4.5, colour);
}

export function drawPlayerBars(ctx, m) {
  const me = m.active;
  if (!me) return;
  card(ctx, 500, 748, 280, 40);
  text(ctx, `No.${me.num} ${me.role}`, 514, 764, 11, 800, INK, 'left');
  text(ctx, 'STAMINA', 514, 781, 11, 800, INK, 'left');
  meter(ctx, 578, 771, 120, me.stamina, me.stamina > 0.3 ? '#37b24d' : '#e23b3b');
  if (!m.charging) return;
  text(ctx, 'POWER', 708, 764, 11, 800, INK, 'left');
  // Red once the charge passes the sweet spot and starts to sky it.
  meter(ctx, 708, 771, 58, m.charge, m.charge > 1 ? '#e23b3b' : '#e8a013');
}

export function drawBanner(ctx, m) {
  if (!m.banner) return;
  const banner = m.banner;
  const age = banner.total - banner.t;
  const scale = 0.7 + 0.3 * easeOut(age * 5);
  ctx.save();
  ctx.globalAlpha = clamp(banner.t / 0.4, 0, 1);
  ctx.translate(640, 330);
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  ctx.font = font(84, 900);
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(20,60,30,0.85)';
  ctx.strokeText(banner.text, 0, 0);
  ctx.fillStyle = '#ffd23f';
  ctx.fillText(banner.text, 0, 0);
  if (banner.sub) {
    ctx.font = font(26, 800);
    ctx.lineWidth = 6;
    ctx.strokeText(banner.sub, 0, 42);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(banner.sub, 0, 42);
  }
  ctx.restore();
}

/** The whole match scene: stadium, pitch, depth-sorted players, HUD. */
export function drawMatchScene(ctx, m, opts = {}) {
  ctx.save();
  if (m.shake > 0) {
    ctx.translate((Math.random() - 0.5) * m.shake * 10, (Math.random() - 0.5) * m.shake * 7);
  }
  drawStadium(ctx, m, m.time);
  drawPitch(ctx, m);
  const sorted = [...m.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) drawPlayer(ctx, m, p, p === m.active && !opts.hideActive);
  drawBall(ctx, m);
  drawConfetti(ctx, m);
  ctx.restore();

  if (!opts.bare) {
    drawScoreboard(ctx, m);
    drawMomentum(ctx, m);
    drawQuests(ctx, m);
    drawIntentPanel(ctx, m);
    drawCommentary(ctx, m);
    drawPlayerBars(ctx, m);
  }
  if (!opts.noBanner) drawBanner(ctx, m);
}

// Golden Boot Cup tuning table. Pitch geometry, kits, the four cup
// opponents, difficulties, formation, talents, quests and the handful of
// physics numbers all live here so balance changes stay in one file.

export const VIEW = { width: 1280, height: 800 };
export const STEP = 1 / 60;

// Pitch coordinates are metres: x runs goal to goal (0..100), y runs
// touchline to touchline (0..64). The goal mouth is deliberately wide —
// this is arcade football, and goals are the point.
export const PITCH = {
  length: 100,
  width: 64,
  goalWidth: 9.6,
  goalDepth: 2.4,
  boxDepth: 15,
  boxWidth: 34,
  sixDepth: 5.5,
  sixWidth: 18,
  spotDist: 10,
  circleR: 9,
};

// Where the pitch is painted on the 1280x800 canvas: stands above the far
// touchline, a strip of apron below the near one. `farInset` is how much
// narrower the far touchline is drawn, for a gentle perspective squeeze.
export const STAGE = { top: 168, bottom: 748, left: 64, right: 1216, farInset: 84 };

// A half lasts 75 real seconds; the broadcast clock stretches that to 45
// match minutes so scorers get plausible-looking minutes.
export const HALF_SECONDS = 75;
export const CLOCK_RATE = (45 * 60) / HALF_SECONDS;

export const PLAYER_TEAM = {
  name: 'Harbour City',
  short: 'HAR',
  shirt: '#1d7fd6',
  shirtDark: '#14619f',
  shorts: '#ffffff',
  socks: '#1d7fd6',
  keeper: '#ffb400',
  motto: 'Four Sundays. One cup. Your name on the boot.',
};

// The road to the trophy. Each opponent is quicker, presses harder, passes
// cleaner, shoots straighter and keeps goal better than the one before.
// ai.speed multiplies top speed; press / shotSkill / keeper are 0..1;
// passErr is aim error in radians.
export const CUP_ROUNDS = [
  {
    round: 'GROUP GAME',
    name: 'Dockside Rovers',
    short: 'DOC',
    shirt: '#e23b3b', shirtDark: '#b02a2a', shorts: '#20242c', socks: '#e23b3b', keeper: '#37b24d',
    blurb: 'Ferry workers and fish-market lads. Honest, slow, easily rattled.',
    ai: { speed: 0.9, press: 0.35, passErr: 0.16, shotSkill: 0.45, keeper: 0.4 },
  },
  {
    round: 'QUARTER-FINAL',
    name: 'Milltown Athletic',
    short: 'MIL',
    shirt: '#f2f2f2', shirtDark: '#c9ccd4', shorts: '#7a1f2b', socks: '#7a1f2b', keeper: '#20242c',
    blurb: 'A drilled 7 who sit in two banks and spring the counter.',
    ai: { speed: 0.96, press: 0.55, passErr: 0.11, shotSkill: 0.58, keeper: 0.55 },
  },
  {
    round: 'SEMI-FINAL',
    name: 'Kingsport United',
    short: 'KIN',
    shirt: '#6d28c9', shirtDark: '#521e99', shorts: '#ffd23f', socks: '#6d28c9', keeper: '#ff7a1a',
    blurb: 'Pressing maniacs. They hunt in pairs and shoot on sight.',
    ai: { speed: 1.01, press: 0.8, passErr: 0.08, shotSkill: 0.7, keeper: 0.68 },
  },
  {
    round: 'THE FINAL',
    name: 'Real Aurora',
    short: 'AUR',
    shirt: '#0e9f6e', shirtDark: '#0a7a54', shorts: '#0b2e4f', socks: '#0e9f6e', keeper: '#e23b3b',
    blurb: 'Champions three years running. Calm, quick, merciless in the box.',
    ai: { speed: 1.05, press: 0.9, passErr: 0.055, shotSkill: 0.82, keeper: 0.8 },
  },
];

// Difficulty bends the opponent brain and the price of sprinting.
export const DIFFICULTIES = [
  { name: 'AMATEUR', aiScale: 0.88, staminaDrain: 0.75 },
  { name: 'PRO', aiScale: 1.0, staminaDrain: 1.0 },
  { name: 'LEGEND', aiScale: 1.1, staminaDrain: 1.2 },
];

// 7-a-side home spots for the side attacking +x; mirrored for the other
// team. Roles: GK, DF, MF, FW. Numbers are what the crowd reads.
export const FORMATION = [
  { role: 'GK', num: 1, x: 4, y: 32 },
  { role: 'DF', num: 4, x: 20, y: 20 },
  { role: 'DF', num: 5, x: 20, y: 44 },
  { role: 'MF', num: 8, x: 38, y: 16 },
  { role: 'MF', num: 10, x: 36, y: 32 },
  { role: 'MF', num: 7, x: 38, y: 48 },
  { role: 'FW', num: 9, x: 52, y: 32 },
];

// After each cup win the player drafts one of three of these; picks stack
// for the rest of the run, so a final side can carry three at once.
export const TALENTS = [
  { id: 'boots', name: 'Swift Boots', icon: '»', text: '+8% team pace, on and off the ball.' },
  { id: 'lungs', name: 'Iron Lungs', icon: '≈', text: 'Sprinting drains half the stamina.' },
  { id: 'golden', name: 'Golden Boot', icon: '★', text: 'Shots fly faster and bend truer.' },
  { id: 'magnet', name: 'Magnet Touch', icon: '◎', text: 'First touch sticks; dribbles stay close.' },
  { id: 'wall', name: 'The Wall', icon: '▦', text: 'Your keeper reads shots a beat earlier.' },
  { id: 'captain', name: "Captain's Voice", icon: '♪', text: 'Team-mates make braver forward runs.' },
];

// Three quests are drawn from this pool of twelve before every match and
// ticked off live on the left-hand card.
export const QUEST_POOL = [
  { id: 'clean', name: 'Clean sheet', text: 'Concede no goals' },
  { id: 'two', name: 'Two-goal hero', text: 'Score at least twice' },
  { id: 'margin', name: 'Win by two', text: 'Finish two goals clear' },
  { id: 'hat', name: 'Hat-trick hunt', text: 'One player scores three' },
  { id: 'cleanhands', name: 'Clean hands', text: 'Commit no fouls' },
  { id: 'possession', name: 'Keep-ball kings', text: 'Hold 55% possession' },
  { id: 'longrange', name: 'From downtown', text: 'Score from outside the box' },
  { id: 'comeback', name: 'Never say die', text: 'Win after trailing' },
  { id: 'early', name: 'Fast starters', text: 'Score in the first half' },
  { id: 'barrage', name: 'Shot barrage', text: 'Take six shots' },
  { id: 'passing', name: 'Passing game', text: 'Complete ten passes' },
  { id: 'ballwinner', name: 'Ball winners', text: 'Win four tackles' },
];

// The opponent's readable intent, one of eight states on the right panel.
export const INTENT_STATES = [
  'PRESSING', 'MARKING', 'COUNTER', 'BUILDING',
  'CHASING', 'SETTLING', 'DESPERATE', 'CELEBRATING',
];

// Movement and ball feel. Speeds are metres per second; the friction
// figures are the fraction of velocity kept after one second.
export const TUNING = {
  playerSpeed: 6.9,
  sprintSpeed: 9.4,
  carrierSpeed: 6.1,
  carrierSprint: 8.5,
  ballFriction: 0.68,
  ballAirFriction: 0.86,
  gravity: 18,
  passSpeed: 19,
  throughSpeed: 15.5,
  shotSpeedMin: 22,
  shotSpeedMax: 36,
  tackleRange: 1.75,
  slideRange: 2.6,
  controlRadius: 1.2,
};

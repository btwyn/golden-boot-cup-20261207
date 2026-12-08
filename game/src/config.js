// Golden Boot Cup data tables.
//
// Everything tunable is declared here as plain data: canvas and pitch
// geometry, both kits, the four cup opponents, difficulty bends, the
// 7-a-side formation, the talent draft pool, the twelve match quests,
// the eight readable opponent states, match-day weather, and the
// physics numbers. Logic modules read these tables; balance edits
// should never need to touch logic.

export const VIEW = { width: 1280, height: 800 };
export const STEP = 1 / 60;

// Pitch space is metres. x runs goal to goal (0..100), y touchline to
// touchline (0..64). The mouth is wider than regulation on purpose:
// arcade football lives or dies on goals.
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

// Screen rectangle the pitch is painted into, plus `farInset`: how far
// the far touchline is squeezed inward for broadcast perspective.
export const STAGE = { top: 168, bottom: 748, left: 64, right: 1216, farInset: 84 };

// A half is 75 real seconds stretched onto a 45-minute broadcast clock.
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

// The road to the trophy, easiest first. ai.speed scales top speed;
// press / shotSkill / keeper run 0..1; passErr is aim error in radians.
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

// Home spots for a side attacking +x; the other team mirrors them.
// Roles are GK / DF / MF / FW, numbers are what the crowd reads.
export const FORMATION = [
  { role: 'GK', num: 1, x: 4, y: 32 },
  { role: 'DF', num: 4, x: 20, y: 20 },
  { role: 'DF', num: 5, x: 20, y: 44 },
  { role: 'MF', num: 8, x: 38, y: 16 },
  { role: 'MF', num: 10, x: 36, y: 32 },
  { role: 'MF', num: 7, x: 38, y: 48 },
  { role: 'FW', num: 9, x: 52, y: 32 },
];

// Drafted one at a time after each cup win; picks stack all run long,
// so a final side can be carrying three at once.
export const TALENTS = [
  { id: 'boots', name: 'Swift Boots', icon: '»', text: '+8% team pace, on and off the ball.' },
  { id: 'lungs', name: 'Iron Lungs', icon: '≈', text: 'Sprinting drains half the stamina.' },
  { id: 'golden', name: 'Golden Boot', icon: '★', text: 'Shots fly faster and bend truer.' },
  { id: 'magnet', name: 'Magnet Touch', icon: '◎', text: 'First touch sticks; dribbles stay close.' },
  { id: 'wall', name: 'The Wall', icon: '▦', text: 'Your keeper reads shots a beat earlier.' },
  { id: 'captain', name: "Captain's Voice", icon: '♪', text: 'Team-mates make braver forward runs.' },
];

// The bench: three fresh legs waiting for half-time. A substitute
// takes the most tired outfield player's slot, like for like, so the
// shape never changes — only the legs do.
export const BENCH = [
  { num: 11, role: 'MF' },
  { num: 12, role: 'FW' },
  { num: 14, role: 'DF' },
];

// The background fixture played between the other clubs while
// Harbour City play their round: one club rests each round, and no
// club plays twice in a round. Scores are seeded simulations, so the
// cup table is the same every time a run is replayed.
export const OTHER_FIXTURES = [
  ['MIL', 'KIN'], // round 0 — Real Aurora rest
  ['DOC', 'AUR'], // round 1 — Kingsport United rest
  ['DOC', 'MIL'], // round 2 — Real Aurora rest
  ['DOC', 'KIN'], // round 3 — Milltown Athletic rest
];

// Three of these twelve are drawn before every match and ticked live.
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

// The opponent's readable intent: eight states on the right-hand panel.
export const INTENT_STATES = [
  'PRESSING', 'MARKING', 'COUNTER', 'BUILDING',
  'CHASING', 'SETTLING', 'DESPERATE', 'CELEBRATING',
];

// Match-day weather, picked from the seed so replays agree. Weather is
// presentation plus a whisper of physics: a wet ball skids a touch
// further, a heavy pitch takes a fraction off sprinting legs.
export const WEATHER = [
  {
    id: 'sun', label: 'Sunshine', skyTop: '#7ec8f7', skyBottom: '#cdeffd',
    grassA: '#43aa52', grassB: '#4cb85c', ballKeep: 1, sprintKeep: 1,
    line: 'The sun is out and the pitch looks a carpet.',
  },
  {
    id: 'breeze', label: 'Sea breeze', skyTop: '#8fd0f2', skyBottom: '#dff6ff',
    grassA: '#41a851', grassB: '#4db65e', ballKeep: 1, sprintKeep: 1,
    line: 'A sea breeze is tugging at the corner flags.',
  },
  {
    id: 'shower', label: 'Passing shower', skyTop: '#7fa8c9', skyBottom: '#cfdde8',
    grassA: '#3b9950', grassB: '#45a857', ballKeep: 1.06, sprintKeep: 0.99,
    line: 'A passing shower has greased the surface.',
  },
  {
    id: 'golden', label: 'Golden hour', skyTop: '#f7c873', skyBottom: '#ffe9c4',
    grassA: '#4aa24c', grassB: '#57b259', ballKeep: 1, sprintKeep: 1,
    line: 'Golden hour over the harbour. Long shadows, big occasion.',
  },
];

// Movement and ball feel. Speeds are metres per second; friction
// figures are the share of velocity surviving one second.
export const TUNING = {
  playerSpeed: 6.9,
  sprintSpeed: 9.4,
  carrierSpeed: 6.1,
  carrierSprint: 7.9,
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

// Harbor Kick — Street Cup: every number the match is tuned from.
// One job: constants. Nothing here moves, draws or decides; the other
// modules read these values so a tune is one edit in one place.
export const STEP = 1 / 60;
export const MATCH_SECONDS = 120;
export const GOLDEN_GOAL_SECONDS = 60;
export const GOAL_FREEZE_SECONDS = 2.2;
export const COUNTDOWN_SECONDS = 3;

export const PITCH = {
  length: 100, // x: -50 .. 50, goals on the x ends
  width: 64, // z: -32 .. 32
  goalWidth: 16, // z: -8 .. 8
  goalHeight: 5,
  goalDepth: 4,
  lineWidth: 0.35,
  centerRadius: 9.5,
  boxLength: 14,
  boxWidth: 30,
  sixYardLength: 5,
  sixYardWidth: 18,
};

export const BALL = {
  radius: 0.9,
  friction: 0.55, // ground drag per second
  airDrag: 0.12,
  bounce: 0.55,
  maxSpeed: 46,
  dribbleOffset: 1.9, // how far ahead of the carrier the ball sits
  controlRadius: 2.4, // a loose ball inside this is caught
  shootSpeed: 30,
  powerShotSpeed: 42,
  passSpeed: 18,
};

export const PLAYER = {
  radius: 1.1,
  walkSpeed: 13,
  sprintSpeed: 19,
  accel: 60,
  kickCooldown: 0.45,
  staminaMax: 100,
  sprintDrain: 20, // per second while sprinting
  staminaRegen: 14, // per second while not sprinting
  tiredBelow: 25, // under this, shots and speed fall off
  shotPowerAtZeroStamina: 0.55,
};

export const FLOW = {
  perPass: 20, // a completed pass lights one Harbor Flow lamp
  perShotOnTarget: 20, // a shot on target (save or goal) lights one lamp too
  max: 100,
  powerShotNeeds: 100, // a full meter unlocks one Power Shot
  pips: 5, // five lit lamps arm a Harbor Strike
};

// AI level (Pass 8-2, the pre-match menu): how sharp the AI shooters
// are. Pro is the current behaviour, byte for byte — rookie shoots
// only from close and aims wide (near the post, so more shots drift
// off), star shoots from further out and aims tight. The level bends
// only AI shooters (aimAtGoal's forAI flag); the human's aim never
// changes, and the autopilot stand-in shoots as the human.
export const AI_LEVELS = {
  rookie: { key: 'rookie', num: 1, label: 'ROOKIE', desc: 'loose shots, late passes', aimZ: 7.5, shootRange: 26 },
  pro: { key: 'pro', num: 2, label: 'PRO', desc: 'the usual street game', aimZ: 5.5, shootRange: 30 },
  star: { key: 'star', num: 3, label: 'STAR', desc: 'shoots from deep, aims tight', aimZ: 3.5, shootRange: 32 },
};
// LVL 2 from 1/3, LVL 3 from 2/3. Levels are presentation + effects
// only — the shot speed formula already scales with charge, so the
// level names the scaling that exists and never changes a number.
export const CHARGE = {
  lvl2At: 1 / 3,
  lvl3At: 2 / 3,
  trailLife: 1.5, // seconds a struck ball's trail stays visible
};

export const TACTICS = {
  // mods: the preset's own numbers, from tactics.js — the card in
  // the HUD prints exactly these, so the numbers are the behaviour,
  // not decoration. press: pressThresh 9 (carriers pass at first
  // pressure), defendRank 2 hunters, supportSpot +10 upfield push.
  // balanced: pressThresh 6, 2 hunters, carrierDecision stride 20.
  // counter: shootRange 34, 1 hunter, stride 30 on the break.
  press: { key: 'press', num: 1, label: 'HARBOR PRESS', desc: 'press high, win it back fast', mods: 'PRESS 9u · HUNT 2 · SHAPE +10' },
  balanced: { key: 'balanced', num: 2, label: 'BALANCED', desc: 'hold shape, play the game', mods: 'PRESS 6u · HUNT 2 · DRIBBLE 20u' },
  counter: { key: 'counter', num: 3, label: 'COUNTER', desc: 'sit deep, break fast', mods: 'SHOOT 34u · HUNT 1 · BREAK 30u' },
};

export const TEAMS = {
  home: {
    key: 'home',
    name: 'Ember United',
    short: 'EMB',
    kit: 0xe8483c, // ember red
    kitDark: 0x8f1d16,
    trim: 0xffd166,
    attackX: 1, // attacks the +x goal
  },
  away: {
    key: 'away',
    name: 'Tide Rovers',
    short: 'TID',
    kit: 0x1f9db4, // tide teal
    kitDark: 0x0d5c74,
    trim: 0xe8fff9,
    attackX: -1, // attacks the -x goal
  },
};

export const CAMERA = {
  height: 46,
  back: 34, // sits behind the ball, looking down the pitch
  lookAhead: 6,
  fov: 50,
  kickZoom: 0.86, // zoom punch factor on a kick
  goalZoom: 0.92, // zoom factor on a goal — loose enough to keep the stands in frame
  shakeDecay: 3.2,
  // Close cam (V key): lower and nearer the ball, for a follow-cam
  // view of a move. The wide cam is the default broadcast view.
  closeHeight: 30,
  closeBack: 20,
};

export const CROWD = {
  rows: 6,
  perRow: 56,
  jumpHeight: 1.6,
};

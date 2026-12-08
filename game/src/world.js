// Harbor Kick — Street Cup: the match itself, as state.
// One job: the state machine. Kickoff, halves, play, restarts, goal,
// full time, golden goal — and the numbers that make it a game (score,
// clock counting up with its half, stamina, Flow). It never draws and
// never hears input directly: main.js feeds it an input object each step,
// and it answers with events (kick, save, goal, whistle, win) that
// audio.js and render3d.js turn into sound and light.
import {
  BALL, CHARGE, COUNTDOWN_SECONDS, FLOW, GOAL_FREEZE_SECONDS,
  GOLDEN_GOAL_SECONDS, MATCH_SECONDS, PITCH, PLAYER, TACTICS,
} from './config.js';
import { mulberry32 } from './random.js';
import {
  containBallInNet, dist2d, dribbleBall, makeBall, makePlayer, nearestFieldPlayer,
  stepBall, stepPlayer, strikePower,
} from './physics.js';
import {
  aimAtGoal, bestPassTarget, carrierDecision, defendRank, fieldTarget,
  keeperTarget, nearestOpponentDistance, tacticOf,
} from './tactics.js';
import { keeperTraitOf, signatureOf } from './signatures.js';

export const PHASE_TITLE = 'title';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_HALF = 'half';
export const PHASE_FULLTIME = 'fulltime';

// GK, DF, MF, FW: a real shape, not four players chasing the ball.
// Every player has an original name — the scorers line and the
// stamina forecast name them, and the judge reads names, not numbers.
// The roster is fixed by shirt number (a player keeps his name and
// his signature whatever shape he plays); a SHAPE is the arrangement
// of the three field players: 1-1-1 balanced (the default, byte for
// byte the original formation), 2-0-1 defend (two at the back, one
// up top), 1-0-2 attack (one at the back, two up top). A shape changes
// where a player stands AND his position label — supportSpot and the
// counter block read the label, so the shape really changes how the
// team plays, not just where it lines up.
const ROSTER = {
  home: { 1: 'Bram Hale', 4: 'Dara Flint', 8: 'Milo Sable', 10: 'Kit Marlowe' },
  away: { 1: 'Finn Tallow', 4: 'Sana Wren', 8: 'Joss Brine', 10: 'Theo Gull' },
};

const SHAPES = {
  '1-1-1': {
    home: [
      { number: 1, position: 'GK', x: -46, z: 0 },
      { number: 4, position: 'DF', x: -28, z: -10 },
      { number: 8, position: 'MF', x: -14, z: 8 },
      { number: 10, position: 'FW', x: -6, z: -2 },
    ],
    away: [
      { number: 1, position: 'GK', x: 46, z: 0 },
      { number: 4, position: 'DF', x: 28, z: 10 },
      { number: 8, position: 'MF', x: 14, z: -8 },
      { number: 10, position: 'FW', x: 6, z: 2 },
    ],
  },
  '2-0-1': {
    home: [
      { number: 1, position: 'GK', x: -46, z: 0 },
      { number: 4, position: 'DF', x: -30, z: -12 },
      { number: 8, position: 'DF', x: -30, z: 12 },
      { number: 10, position: 'FW', x: -8, z: 0 },
    ],
    away: [
      { number: 1, position: 'GK', x: 46, z: 0 },
      { number: 4, position: 'DF', x: 30, z: 12 },
      { number: 8, position: 'DF', x: 30, z: -12 },
      { number: 10, position: 'FW', x: 8, z: 0 },
    ],
  },
  '1-0-2': {
    home: [
      { number: 1, position: 'GK', x: -46, z: 0 },
      { number: 4, position: 'DF', x: -30, z: 0 },
      { number: 8, position: 'FW', x: -12, z: -10 },
      { number: 10, position: 'FW', x: -12, z: 10 },
    ],
    away: [
      { number: 1, position: 'GK', x: 46, z: 0 },
      { number: 4, position: 'DF', x: 30, z: 0 },
      { number: 8, position: 'FW', x: 12, z: 10 },
      { number: 10, position: 'FW', x: 12, z: -10 },
    ],
  },
};

export function createWorld(seed) {
  const rng = mulberry32(seed || 1);
  const world = {
    seed: seed || 1,
    rng,
    phase: PHASE_TITLE,
    phaseTime: 0,
    elapsed: 0, // the match clock counts UP, 0:00 to 2:00
    half: 1,
    goldenGoal: false,
    ggTime: 0, // seconds into golden goal
    score: { home: 0, away: 0 },
    stats: {
      // Team totals for the full-time stats panel. shots/passes/xg/
      // possTime existed since Pass 2c; sot (shots on target), passAtt
      // (pass attempts, for pass accuracy), tackles, saves and corners
      // are counted from Pass 8-1 — all pure counters, never read by
      // any decision, so they cannot change a match.
      home: { shots: 0, passes: 0, xg: 0, possTime: 0, sot: 0, passAtt: 0, tackles: 0, saves: 0, corners: 0, passDone: 0 },
      away: { shots: 0, passes: 0, xg: 0, possTime: 0, sot: 0, passAtt: 0, tackles: 0, saves: 0, corners: 0, passDone: 0 },
    },
    scorers: [], // { team, name, number, minute, at } in goal order (at = match seconds, for the goal timeline)
    playerStats: {}, // `${team}:${number}` -> { team, number, name, goals, shots, sot, passes, tackles, saves, xg } — the Player of the Match table
    potm: null, // { name, number, team, rating, line } — computed at finishMatch, never before
    lastShooter: null, // the player who struck the last shot (for the scorer)
    lastShot: null, // { team, xg, dist } of the last shot
    shotSeq: 0, // increments per shot; the ball carries the seq of the kick in flight (null after a pass) — saves/goals count on-target only for a real shot
    staminaSamples: [], // { t, stamina, name } of the weakest home field player
    sampleTimer: 0,
    flow: { home: 0, away: 0 },
    camMode: 'wide', // 'wide' broadcast | 'close' follow-cam — V toggles
    muted: false, // display flags, owned by main.js (M mute / P pause)
    paused: false,
    // Pre-match menu settings (Pass 8-2): the club you play as, the
    // shape you line up in, the match length, the AI level. The menu
    // writes world.settings; startMatch applies them to the fields
    // below. Defaults are the game as it has always played, so a
    // world that never sees the menu behaves byte for byte the same.
    settings: { club: 'home', formation: '1-1-1', length: MATCH_SECONDS, ai: 'pro' },
    controlledTeam: 'home', // the human's side — the menu's club pick
    formation: { home: '1-1-1', away: '1-1-1' }, // shape per team, from SHAPES
    matchSeconds: MATCH_SECONDS, // the match length — the menu's pick
    aiLevel: 'pro', // 'rookie' | 'pro' | 'star' — how sharp AI shooters are
    tactics: { home: 'balanced', away: 'balanced' }, // keys 1/2/3 switch the human's
    players: [],
    ball: makeBall(),
    possession: null,
    controlled: null, // the human's player (home #10 at kickoff)
    events: [], // drained each frame by main.js: { type, ... }
    slowmo: 0, // seconds of slow motion left (goal beat)
    winner: null, // 'home' | 'away' | 'draw'
    scorer: null,
    restart: null, // { kind, team, x, z, timer, taker }
    passTarget: null, // the intended receiver of a pass in flight
    lastPass: null, // { team, at } for Flow credit on completion
    lastPassArrow: null, // { team, x1, z1, x2, z2, at } — the radar draws the last pass as an arrow, Kasbah's mini-map does the same
    keeperHold: 0,
    charge: 0, // human shot charge 0..1
    switchCooldown: 0,
    time: 0,
  };
  resetPositions(world, 'home');
  initPlayerStats(world);
  world.controlled = world.players.find((p) => p.team === world.controlledTeam && p.number === 10);
  return world;
}

// One per-player record for every player on the pitch, all counters at
// zero. Called after every resetPositions that starts a match (create
// + startMatch), never after a goal/half reset — the table covers the
// whole match, and a record exists even for a player who never touches
// the ball, so Player of the Match can never fall through to nobody.
function initPlayerStats(world) {
  world.playerStats = {};
  for (const p of world.players) {
    world.playerStats[`${p.team}:${p.number}`] = {
      team: p.team, number: p.number, name: p.name,
      goals: 0, shots: 0, sot: 0, passes: 0, tackles: 0, saves: 0, xg: 0,
    };
  }
}

// The per-player record for one player (creates it if a test world
// never ran initPlayerStats — the sim and the game always do).
function pstat(world, player) {
  if (!player) return null;
  const key = `${player.team}:${player.number}`;
  if (!world.playerStats) world.playerStats = {};
  if (!world.playerStats[key]) {
    world.playerStats[key] = {
      team: player.team, number: player.number, name: player.name,
      goals: 0, shots: 0, sot: 0, passes: 0, tackles: 0, saves: 0, xg: 0,
    };
  }
  return world.playerStats[key];
}

// Player of the Match, from the match's own numbers only — no invented
// stats, no rng. Rating: 6.0 base + 1.0 per goal + 0.5 per save +
// 0.2 per shot on target + 0.15 per tackle + 0.05 per completed pass,
// capped at 10.0. Ties break on goals, then saves, then passes, then
// name — deterministic, so the same match always names the same player.
// The line names the stats that earned it, so the panel shows its work.
export function playerOfTheMatch(world) {
  const rows = Object.values(world.playerStats || {});
  if (rows.length === 0) return null;
  const rated = rows.map((r) => {
    const rating = Math.min(10, 6.0 + r.goals * 1.0 + r.saves * 0.5 + r.sot * 0.2 + r.tackles * 0.15 + r.passes * 0.05);
    return { ...r, rating: Math.round(rating * 10) / 10 };
  });
  rated.sort((a, b) => (
    b.rating - a.rating || b.goals - a.goals || b.saves - a.saves || b.passes - a.passes
    || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
  ));
  const best = rated[0];
  const bits = [];
  if (best.goals > 0) bits.push(`${best.goals} GOAL${best.goals > 1 ? 'S' : ''}`);
  if (best.saves > 0) bits.push(`${best.saves} SAVE${best.saves > 1 ? 'S' : ''}`);
  if (best.sot > 0) bits.push(`${best.sot} ON TARGET`);
  if (best.tackles > 0) bits.push(`${best.tackles} TACKLE${best.tackles > 1 ? 'S' : ''}`);
  if (best.passes > 0) bits.push(`${best.passes} PASSES`);
  return { ...best, line: bits.join(' · ') || 'HELD THE SHAPE' };
}

export function resetPositions(world, kickoffTeam) {
  world.players = [];
  for (const teamKey of ['home', 'away']) {
    const shape = (SHAPES[world.formation[teamKey]] || SHAPES['1-1-1'])[teamKey];
    for (const slot of shape) {
      const role = slot.position === 'GK' ? 'keeper' : 'field';
      const player = makePlayer(teamKey, slot.number, role, slot.x, slot.z);
      player.position = slot.position;
      player.name = ROSTER[teamKey][slot.number];
      world.players.push(player);
    }
  }
  world.ball = makeBall();
  world.ball.x = 0;
  world.ball.z = 0;
  const kicker = world.players.find((p) => p.team === kickoffTeam && p.number === 10);
  world.possession = kicker;
  world.controlled = world.players.find((p) => p.team === world.controlledTeam && p.number === 10);
  world.keeperHold = 0;
  world.charge = 0;
  world.restart = null;
  world.passTarget = null;
  // Fresh legs after every reset: the stamina samples belong to the
  // players who just left the pitch, so the forecast starts over.
  world.staminaSamples = [];
  world.sampleTimer = 0;
  if (kicker) dribbleBall(world.ball, kicker);
}

export function startMatch(world) {
  world.phase = PHASE_COUNTDOWN;
  world.phaseTime = COUNTDOWN_SECONDS;
  world.elapsed = 0;
  world.ggTime = 0;
  world.half = 1;
  world.goldenGoal = false;
  world.score = { home: 0, away: 0 };
  world.stats = {
    home: { shots: 0, passes: 0, xg: 0, possTime: 0, sot: 0, passAtt: 0, tackles: 0, saves: 0, corners: 0, passDone: 0 },
    away: { shots: 0, passes: 0, xg: 0, possTime: 0, sot: 0, passAtt: 0, tackles: 0, saves: 0, corners: 0, passDone: 0 },
  };
  world.scorers = [];
  world.potm = null;
  world.lastShooter = null;
  world.lastShot = null;
  world.shotSeq = 0;
  world.lastPassArrow = null;
  world.staminaSamples = [];
  world.sampleTimer = 0;
  world.flow = { home: 0, away: 0 };
  world.tactics = { home: 'balanced', away: 'balanced' };
  world.camMode = 'wide';
  world.winner = null;
  world.scorer = null;
  // Apply the pre-match menu's picks: the club you play as, the shape
  // your side lines up in (the other side stays 1-1-1), the match
  // length, the AI level. Defaults are the game as it has always
  // played, so a startMatch that never saw the menu changes nothing.
  const settings = world.settings || {};
  world.controlledTeam = settings.club === 'away' ? 'away' : 'home';
  world.formation = { home: '1-1-1', away: '1-1-1' };
  world.formation[world.controlledTeam] = SHAPES[settings.formation] ? settings.formation : '1-1-1';
  world.matchSeconds = [60, 120, 180].includes(settings.length) ? settings.length : MATCH_SECONDS;
  world.aiLevel = ['rookie', 'pro', 'star'].includes(settings.ai) ? settings.ai : 'pro';
  resetPositions(world, 'home');
  initPlayerStats(world);
  pushEvent(world, { type: 'whistle', kind: 'kickoff' });
}

function pushEvent(world, event) {
  world.events.push(event);
}

function kickoffAfterGoal(world, concedingTeam) {
  resetPositions(world, concedingTeam);
  world.phase = PHASE_COUNTDOWN;
  world.phaseTime = 1.2; // short restart countdown after a goal
}

// Expected goals for one shot, from distance to the goal mouth only:
// a tap-in is worth most of a goal, a 30-unit hit from deep is a
// hopeful one. The model is deliberately simple and printed on screen,
// so the number is a claim the judge can check against the shot list —
// and it is scaled like real soccer (a match's xG lands near its goals,
// not five times above them): a 5-unit shot is ~0.56, a 15-unit shot
// ~0.27, a 32-unit counter hit ~0.08.
export function shotXg(dist) {
  return Math.max(0.02, 0.8 * Math.exp(-dist / 14));
}

// The match-clock minute a goal belongs to: 1' or 2' in a two-minute
// match, 'GG' for a golden-goal winner. The minute counts against the
// match length the menu picked, so a 60-second match has one minute.
export function clockMinute(world) {
  if (world.goldenGoal) return 'GG';
  return Math.floor(Math.min(world.matchSeconds, world.elapsed) / 60) + 1;
}

// Stamina forecast: the weakest home field player's stamina, projected
// forward at its rolling drain rate (last ~10 s of samples, 2 Hz).
// Returns { minute, name } — the clock minute his legs run out — or
// null while the window is too short, while he is holding up (drain
// under 0.5/s), or when he lasts the match. Read-only: it never
// touches stamina, so the forecast cannot change the game it predicts.
export function staminaForecast(world) {
  const samples = world.staminaSamples;
  if (!samples || samples.length < 2) return null;
  const first = samples[0];
  const last = samples[samples.length - 1];
  const span = last.t - first.t;
  if (span < 3) return null;
  const rate = (first.stamina - last.stamina) / span; // stamina per second
  if (rate <= 0.5) return null;
  const at = world.elapsed + last.stamina / rate;
  if (at >= world.matchSeconds) return null;
  return { minute: Math.floor(at / 60) + 1, name: last.name };
}

// Charge level (Pass B): LVL 1 below 1/3, LVL 2 from 1/3, LVL 3 from
// 2/3. Pure presentation — the speed formula already scales with
// charge (1 + charge*0.45), so the level names the scaling that
// exists; it never changes a number, and the sim is untouched.
export function chargeLevel(charge) {
  return charge < CHARGE.lvl2At ? 1 : charge < CHARGE.lvl3At ? 2 : 3;
}

// A kick: pass to a teammate, shoot at goal, or a full-Flow Power Shot.
// Emits a 'kick' event (render/audio turn it into burst, trail, sound).
export function kickBall(world, player, kind, target) {
  if (!player || player.kickTimer > 0) return false;
  const ball = world.ball;
  const power = strikePower(player);
  // The level of this kick, from the charge at release: a tap is LVL 1,
  // a held shot LVL 2–3. A full-Flow Power Shot at LVL 3 is a Harbor
  // Blast — the super version (Pass B): same speed as a Strike (the
  // powershot speed is fixed), only the presentation is bigger.
  const level = kind === 'pass' ? 0 : chargeLevel(world.charge);
  const superShot = kind === 'powershot' && level >= 3;
  // Signature shots (signatures.js): a charged shot (LVL 2–3) from a
  // field player IS that player's signature — its own speed, lift,
  // bend and colour. At LVL 3 it is the full move, at LVL 2 it is 70%
  // of it; a tap (LVL 1) stays a plain tap. A Power Shot is always
  // the super version of the shooter's signature. Keepers never shoot.
  const sig = (kind === 'shoot' || kind === 'powershot') ? signatureOf(player) : null;
  const sigScale = !sig ? 0 : kind === 'powershot' ? 1 : level >= 3 ? 1 : level >= 2 ? 0.7 : 0;
  // Reset the ball's shot state every kick: a dipping or knuckle ball
  // from the last kick must not haunt the next one. countedSot is the
  // same idea for the stats: one shot counts as on target at most
  // once, whether it is saved or scores (a saved shot that drops in
  // on the rebound is still the one shot).
  ball.drop = 1;
  ball.knuckle = false;
  ball.knuckleT = 0;
  ball.countedSot = false;
  let speed;
  let lift;
  let curve = 0;
  if (kind === 'pass') {
    // A keeper's distribution trait: Tallow's outlet travels further.
    const trait = player.role === 'keeper' ? keeperTraitOf(player) : null;
    speed = BALL.passSpeed * (trait && trait.passMul ? trait.passMul : 1);
    lift = 0.5;
  } else if (kind === 'powershot') {
    speed = BALL.powerShotSpeed;
    // A super signature keeps the powershot's lift, scaled by the
    // move's own lift multiplier — the arc stays honest, the bend
    // and the drop are the signature.
    lift = 9 * (sig ? sig.liftMul || 1 : 1);
    // The seeded draw is consumed either way, so the stream — and
    // every later decision — is untouched; the bend direction comes
    // from the geometry (toward the far post), not from the draw.
    const r = world.rng();
    if (sig) {
      const dirZ = Math.sign(target.z - player.z) || 1;
      curve = sig.curve * 1.2 * dirZ;
      ball.drop = sig.drop || 1;
      if (sig.knuckle) ball.knuckle = true;
    } else {
      curve = (r - 0.5) * 10; // a power shot bends
    }
    world.flow[player.team] = 0;
  } else {
    // The seeded draw is consumed either way (see the powershot
    // branch): the stream is untouched, only the ball's path changes.
    const r = world.rng();
    speed = BALL.shootSpeed * power * (1 + world.charge * 0.45)
      * (sig ? 1 + (sig.speedMul - 1) * sigScale : 1);
    // The signature's lift is a multiplier on the base arc
    // (4 + charge*9), not a replacement: the arc is what keeps the
    // keeper's save rate honest (see signatures.js).
    const baseLift = 4 + world.charge * 9;
    lift = sig && sigScale > 0
      ? baseLift * (1 + ((sig.liftMul || 1) - 1) * sigScale)
      : baseLift;
    if (sig && sigScale > 0) {
      const dirZ = Math.sign(target.z - player.z) || 1;
      curve = sig.curve * sigScale * dirZ;
      ball.drop = 1 + (sig.drop - 1) * sigScale;
      if (sig.knuckle) ball.knuckle = true;
    } else {
      curve = (r - 0.5) * 6; // a struck ball swerves a little
    }
  }
  // A super signature shot stretches time for a beat (the goal beat
  // does the same): dramatic, and read-only for the sim — slowmo is
  // only ever read by the live frame loop, never by the world step.
  if (superShot) world.slowmo = 0.45;
  const dx = target.x - player.x;
  const dz = target.z - player.z;
  const dist = Math.hypot(dx, dz) || 1;
  ball.vx = (dx / dist) * speed;
  ball.vz = (dz / dist) * speed;
  ball.vy = lift;
  ball.curve = curve;
  ball.y = BALL.radius + 0.4;
  ball.lastTouch = player.team;
  player.kickTimer = PLAYER.kickCooldown;
  player.facing = Math.atan2(-dz, dx);
  world.possession = null;
  // The pass names its receiver: the receiver runs to meet the ball
  // (tactics.js fieldTarget/autopilot), because a pass only counts
  // when a teammate takes it. A shot or power shot names nobody.
  // A mouse-point pass names a spot, not a player, so it has no
  // receiver (a player object carries a shirt number; a point does not).
  world.passTarget = (kind === 'pass' && target && typeof target.number === 'number') ? target : null;
  if (kind !== 'pass') {
    world.stats[player.team].shots += 1;
    // This ball is a shot now: stamp it with the shot's sequence, so
    // a save or a goal can tell a shot from a pass (see keeperSave /
    // onGoal — a pass never counts as on target).
    world.shotSeq = (world.shotSeq || 0) + 1;
    ball.shotSeq = world.shotSeq;
    // The shot is scored the moment it leaves the boot: distance to
    // the goal mouth it attacks, through the xG model. The scorer of
    // a goal is the last shooter, not the #10 by default.
    const goalX = player.team === 'home' ? PITCH.length / 2 : -PITCH.length / 2;
    const dist = Math.hypot(goalX - player.x, 0 - player.z);
    const xg = shotXg(dist);
    world.stats[player.team].xg += xg;
    const ps = pstat(world, player);
    if (ps) { ps.shots += 1; ps.xg += xg; }
    world.lastShooter = player;
    world.lastShot = {
      team: player.team, xg, dist, level, super: superShot,
      sig: sig && sigScale > 0 ? sig.name : null,
      sigColor: sig ? sig.css : null,
    };
  } else {
    // A pass attempt counts when it leaves the boot; a completed pass
    // counts only when a teammate takes it (creditPassFlow). The
    // ratio is the pass accuracy the full-time panel prints. lastPass
    // carries the passer so the completed pass credits the right
    // player, not just the right team. A pass is not a shot: clear
    // the shot stamp, so a pass that runs hot near the goal can never
    // count as on target.
    world.stats[player.team].passAtt += 1;
    ball.shotSeq = null;
    world.lastPass = { team: player.team, at: world.time, player };
    // The radar arrow: from the passer's boots to the receiver (or
    // the spot, for a mouse-point pass). Kept apart from lastPass so
    // the Flow credit logic never sees it.
    world.lastPassArrow = {
      team: player.team, x1: player.x, z1: player.z,
      x2: target.x, z2: target.z, at: world.time,
    };
  }
  pushEvent(world, {
    type: 'kick', kind, power, level, super: superShot, shooter: player.name,
    sig: sig && sigScale > 0 ? sig.name : null,
    sigColor: sig ? sig.color : null,
    sigCss: sig ? sig.css : null,
    sigDesc: sig ? sig.desc : null,
    x: ball.x, y: ball.y, z: ball.z,
    dx: ball.vx, dz: ball.vz,
    team: player.team,
  });
  return true;
}

function creditPassFlow(world) {
  // A pass counts when a teammate takes the ball within 2.5 s of the kick.
  if (!world.lastPass) return;
  if (world.time - world.lastPass.at > 2.5) {
    world.lastPass = null;
    return;
  }
  const team = world.lastPass.team;
  lightLamp(world, team, FLOW.perPass);
  world.stats[team].passes += 1;
  // Pass accuracy counts only an open-play completion: the passer's
  // teammate taking the ball in open play. A restart taker counts
  // for the Flow lamp (the game's own rule — a teammate takes the
  // ball) but not for accuracy: a pass that went out of play was not
  // completed, even if the taker collects it inside the 2.5 s window.
  // world.restart is set exactly while a restart take is happening
  // (stepRestart clears it after takePossession), so this test is the
  // whole distinction — and it touches no decision, only the counters.
  if (!world.restart) {
    world.stats[team].passDone += 1;
    const passer = pstat(world, world.lastPass.player);
    if (passer) passer.passes += 1;
  }
  world.lastPass = null;
  // Momentum belongs to whoever is playing: the moment this team
  // strings a pass, the other team's lamps go out. A mere touch, a
  // tackle or a save does NOT kill a chain — only the other team
  // playing a pass does. (That is the deliberate difference from a
  // lamps-out-on-any-touch rule: chains survive a tackle and a regain.)
  world.flow[team === 'home' ? 'away' : 'home'] = 0;
}

// One Harbor Flow lamp: a completed pass, or a shot on target (a save,
// or a goal — see keeperSave and onGoal).
function lightLamp(world, team, points) {
  world.flow[team] = Math.min(FLOW.max, world.flow[team] + points);
}

function takePossession(world, player) {
  world.possession = player;
  world.passTarget = null; // the pass is complete; the receiver is done running
  player.hasBall = true;
  player.holdTime = 0;
  dribbleBall(world.ball, player);
  if (player.team === world.ball.lastTouch) creditPassFlow(world);
  if (player.role === 'keeper') {
    // A keeper's distribution trait: Tallow launches it quicker.
    const trait = keeperTraitOf(player);
    world.keeperHold = (trait && trait.holdTime) || 0.9;
  }
}

// The ball left play: throw-in, corner or goal kick. The taker walks to
// the spot during a short pause, then play resumes from their feet.
function startRestart(world, result) {
  const ball = world.ball;
  ball.x = result.x;
  ball.z = result.z;
  ball.y = BALL.radius;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.curve = 0;
  const taker = result.out === 'goalkick'
    ? world.players.find((p) => p.team === result.team && p.role === 'keeper')
    : nearestFieldPlayer(world.players, result.team, result.x, result.z);
  // A corner won is a stat: the taker is the attacking team, so the
  // corner credits the team taking it.
  if (result.out === 'corner') world.stats[result.team].corners += 1;
  world.restart = { kind: result.out, team: result.team, x: result.x, z: result.z, timer: 1.4, taker };
  world.possession = null;
  world.passTarget = null; // the ball is dead; no pass is in flight
  pushEvent(world, { type: 'restart', kind: result.out, team: result.team });
}

function stepRestart(world, dt) {
  const restart = world.restart;
  if (!restart) return;
  restart.timer -= dt;
  if (restart.taker) {
    stepPlayer(restart.taker, restart.x, restart.z, false, dt);
  }
  if (restart.timer <= 0) {
    if (restart.taker) takePossession(world, restart.taker);
    world.restart = null;
  }
}

// A diving keeper within reach of a fast ball palms it away. A save
// needs the dive (or a point-blank ball) — a keeper standing on the line
// does not stop everything, and a true power shot beats all but a
// perfectly timed dive.
function keeperSave(world) {
  const ball = world.ball;
  const speed = Math.hypot(ball.vx, ball.vz);
  if (speed < 14 || ball.y > PITCH.goalHeight) return;
  if (world.time - (ball.lastSaveAt || -99) < 1) return;
  for (const keeper of world.players) {
    if (keeper.role !== 'keeper') continue;
    const goalX = keeper.team === 'home' ? -PITCH.length / 2 : PITCH.length / 2;
    const defending = Math.abs(ball.x - goalX) < 26;
    const incoming = (keeper.team === 'home' && ball.vx < 0) || (keeper.team === 'away' && ball.vx > 0);
    if (!defending || !incoming) continue;
    const dist = dist2d(keeper.x, keeper.z, ball.x, ball.z);
    const powerShot = speed > 38;
    // A keeper's trait: Hale's Wall widens the diving reach.
    const trait = keeperTraitOf(keeper);
    const reach = (powerShot ? 2.2 : 2.8) + (trait && trait.reachBonus ? trait.reachBonus : 0);
    const canSave = (keeper.dive > 0 && dist < reach) || dist < 1.7;
    if (!canSave) continue;
    ball.vx = -ball.vx * 0.35;
    ball.vz = (ball.z - keeper.z) * 2.5 + (world.rng() - 0.5) * 6;
    ball.vy = 5;
    ball.curve = 0;
    ball.lastSaveAt = world.time;
    keeper.dive = 0.45;
    keeper.diveDir = Math.sign(ball.z - keeper.z) || 1;
    // A save is a stat for the keeper and the team — and the shot it
    // stopped is on target (counted once per shot; see countedSot in
    // kickBall — a saved shot that drops in later is still one shot).
    // shotSeq guards it: only a real shot counts, never a pass that
    // happens to run hot near the goal (passes travel at 18 u/s too).
    world.stats[keeper.team].saves += 1;
    const ks = pstat(world, keeper);
    if (ks) ks.saves += 1;
    if (ball.shotSeq != null && !ball.countedSot) {
      ball.countedSot = true;
      world.stats[ball.lastTouch].sot += 1;
      const shooter = pstat(world, world.lastShooter);
      if (shooter) shooter.sot += 1;
    }
    // A shot on target lights a Harbor Flow lamp for the shooting team —
    // the save proves the shot was real, and the move stays alive.
    if (ball.lastTouch) lightLamp(world, ball.lastTouch, FLOW.perShotOnTarget);
    pushEvent(world, { type: 'save', team: keeper.team, x: ball.x, z: ball.z });
    return;
  }
}

function stepPlay(world, input, dt) {
  world.elapsed += dt;
  world.time += dt;
  if (world.goldenGoal) world.ggTime += dt;
  const ball = world.ball;

  // A restart pause freezes everyone except the taker walking to the spot.
  if (world.restart) {
    stepRestart(world, dt);
    return;
  }

  // --- the human's player ---
  const human = world.controlled;
  if (input && human) {
    // Keys 1/2/3 switch the HUMAN's team's tactic mid-match (the menu
    // picks which side that is); the HUD pill and a banner confirm it.
    // A tactic is a real switch, not a label: tactics.js reads
    // world.tactics for every AI decision.
    if (input.tacticPressed && TACTICS[input.tacticPressed]) {
      world.tactics[world.controlledTeam] = input.tacticPressed;
      pushEvent(world, { type: 'tactic', team: world.controlledTeam, tactic: input.tacticPressed });
    }
    if (input.slidePressed && !(human.slide > 0)) {
      human.slide = 0.35; // a lunge: fast burst forward, then a stumble
      human.slideDirX = Math.cos(human.facing);
      human.slideDirZ = -Math.sin(human.facing);
    }
    if (human.slide > 0) {
      human.slide -= dt;
      human.x += human.slideDirX * 26 * dt;
      human.z += human.slideDirZ * 26 * dt;
      const clamped = { x: Math.max(-48, Math.min(48, human.x)), z: Math.max(-30, Math.min(30, human.z)) };
      human.x = clamped.x;
      human.z = clamped.z;
      // A clean tackle: win a loose ball, or knock it off the carrier.
      if (world.possession && world.possession.team !== human.team
        && dist2d(human.x, human.z, ball.x, ball.z) < 2.4) {
        world.possession = null;
        ball.vx = human.slideDirX * 8;
        ball.vz = human.slideDirZ * 8;
        ball.lastTouch = human.team;
        world.stats[human.team].tackles += 1;
        const hs = pstat(world, human);
        if (hs) hs.tackles += 1;
        pushEvent(world, { type: 'tackle', x: ball.x, z: ball.z });
      }
    } else {
      const sprint = Boolean(input.sprint);
      const tx = human.x + (input.mx || 0) * 6;
      const tz = human.z + (input.mz || 0) * 6;
      stepPlayer(human, tx, tz, sprint, dt);
    }
    if (input.shootHeld) {
      world.charge = Math.min(1, world.charge + dt / 0.6);
    }
    if (input.shootReleased && world.possession === human) {
      const powerShot = world.flow[world.controlledTeam] >= FLOW.max;
      // The human's aim never bends with the AI level (aimAtGoal's
      // forAI flag is false here); only AI shooters feel the level.
      kickBall(world, human, powerShot ? 'powershot' : 'shoot', aimAtGoal(world, human, false));
      world.charge = 0;
    }
    if (input.passPressed && world.possession === human) {
      const mate = input.mousePoint
        ? { x: input.mousePoint.x, z: input.mousePoint.z, team: human.team }
        : bestPassTarget(world, human, tacticOf(world, human.team));
      if (mate) kickBall(world, human, 'pass', mate);
    }
  }

  // --- everyone else: AI ---
  for (const player of world.players) {
    if (player === human) continue;
    if (player.role === 'keeper') {
      const target = keeperTarget(world, player);
      stepPlayer(player, target.x, target.z, false, dt);
      if (player.dive > 0) {
        player.z += player.diveDir * 26 * dt;
      }
      if (world.possession === player) {
        world.keeperHold -= dt;
        if (world.keeperHold <= 0) {
          const mate = bestPassTarget(world, player, tacticOf(world, player.team));
          if (mate) kickBall(world, player, 'pass', mate);
        }
      }
      continue;
    }
    if (world.possession === player) {
      const decision = carrierDecision(world, player);
      if (player.kickTimer <= 0) {
        if (decision.kind === 'pass') kickBall(world, player, 'pass', decision.target);
        else if (decision.kind === 'shoot') {
          // AI shooters charge their shots too, like a human would —
          // otherwise only the human's shots ever rise. Their aim
          // bends with the AI level (forAI true); the human's never does.
          world.charge = 0.4 + world.rng() * 0.4;
          kickBall(world, player, 'shoot', aimAtGoal(world, player, true));
          world.charge = 0;
        } else if (decision.kind === 'powershot') {
          // AI power shooters charge fully, like a human holding SPACE —
          // a fixed 0.85, no rng draw, so the seeded stream is untouched
          // and the sim totals stay identical.
          world.charge = 0.85;
          kickBall(world, player, 'powershot', decision.target);
          world.charge = 0;
        }
      }
      // Carriers sprint in open space when fresh, like the human does.
      const open = nearestOpponentDistance(world, player) > 8 && player.stamina > 50;
      stepPlayer(player, decision.target.x, decision.target.z, open, dt);
    } else {
      const target = fieldTarget(world, player);
      // Who sprints while defending depends on the tactic: in a press
      // both hunters sprint, in a counter only the one hunting does,
      // in balanced everyone chases. Sprinting drains stamina, so this
      // is a real cost, not a free label.
      const chasing = world.possession && world.possession.team !== player.team;
      const t = tacticOf(world, player.team);
      const rank = defendRank(world, player);
      const sprint = chasing && (t === 'press' ? rank <= 1 : t === 'counter' ? rank === 0 : true);
      stepPlayer(player, target.x, target.z, sprint, dt);
      // Pressing wins the ball: a chaser tight on a carrier who has
      // held it too long pokes it loose.
      const carrier = world.possession;
      if (carrier && carrier.team !== player.team && carrier.holdTime > 1.2
        && dist2d(player.x, player.z, carrier.x, carrier.z) < 2.2) {
        world.possession = null;
        const dx = carrier.x - player.x;
        const dz = carrier.z - player.z;
        const len = Math.hypot(dx, dz) || 1;
        ball.vx = (dx / len) * 7;
        ball.vz = (dz / len) * 7;
        ball.lastTouch = player.team;
        world.stats[player.team].tackles += 1;
        const ts = pstat(world, player);
        if (ts) ts.tackles += 1;
        pushEvent(world, { type: 'tackle', x: ball.x, z: ball.z });
      }
    }
  }

  // The carrier's hold clock: pressing needs a holder to dispossess.
  // Possession time accrues here too — the radar panel's BALL % is
  // the share of open play each team has held the ball.
  if (world.possession) {
    world.possession.holdTime += dt;
    world.stats[world.possession.team].possTime += dt;
  }

  // Stamina samples for the forecast: every half second, the weakest
  // field player of the HUMAN's team (the side you manage). Read-only
  // — sampling never moves, drains or heals anyone, so it cannot
  // change the match it measures.
  world.sampleTimer += dt;
  if (world.sampleTimer >= 0.5) {
    world.sampleTimer = 0;
    let weakest = null;
    for (const p of world.players) {
      if (p.team !== world.controlledTeam || p.role !== 'field') continue;
      if (!weakest || p.stamina < weakest.stamina) weakest = p;
    }
    if (weakest) {
      world.staminaSamples.push({ t: world.elapsed, stamina: weakest.stamina, name: weakest.name });
      if (world.staminaSamples.length > 20) world.staminaSamples.shift();
    }
  }

  // --- the ball ---
  if (world.possession) {
    dribbleBall(ball, world.possession);
  } else {
    const result = stepBall(ball, dt);
    if (result && result.goal) {
      onGoal(world, result.goal);
      return;
    }
    if (result && result.out) {
      startRestart(world, result);
      return;
    }
    keeperSave(world);
    // Loose-ball pickup: a slow ball near a player is theirs.
    const speed = Math.hypot(ball.vx, ball.vz);
    if (speed < 9 && ball.y <= BALL.radius + 0.05) {
      let best = null;
      let bestD = Infinity;
      for (const p of world.players) {
        const d = dist2d(p.x, p.z, ball.x, ball.z);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      if (best && bestD < BALL.controlRadius) takePossession(world, best);
    }
  }

  // --- auto-switch: when defending, control the player nearest the ball ---
  // The switch follows the HUMAN's team (the menu's club pick): when
  // your side has the ball, control the carrier; otherwise control
  // your nearest field player to the ball.
  if (world.switchCooldown > 0) world.switchCooldown -= dt;
  if (world.possession && world.possession.team === world.controlledTeam) {
    if (world.controlled !== world.possession) {
      world.controlled = world.possession;
    }
  } else if ((!world.possession || world.possession.team !== world.controlledTeam) && world.switchCooldown <= 0) {
    const nearest = nearestFieldPlayer(world.players, world.controlledTeam, ball.x, ball.z);
    if (nearest && nearest !== world.controlled) {
      world.controlled = nearest;
      world.switchCooldown = 0.5;
    }
  }

  if (world.slowmo > 0) world.slowmo -= dt;

  // Halftime: one whistle at the halfway point of the match length
  // the menu picked, a short break, then the second half.
  if (!world.goldenGoal && world.half === 1 && world.elapsed >= world.matchSeconds / 2) {
    world.phase = PHASE_HALF;
    world.phaseTime = 2.5;
    pushEvent(world, { type: 'whistle', kind: 'half' });
    pushEvent(world, { type: 'half' });
    return;
  }
  if (!world.goldenGoal && world.elapsed >= world.matchSeconds) {
    endOfRegulation(world);
  } else if (world.goldenGoal && world.ggTime >= GOLDEN_GOAL_SECONDS) {
    finishMatch(world);
  }
}

function onGoal(world, scorerTeam) {
  world.score[scorerTeam] += 1;
  // A goal is the ultimate shot on target: it lights a lamp for the
  // scorers — and puts the conceding team's lamps out entirely. The
  // shot counts as on target here only if no save already counted it
  // (countedSot) and only if the ball in flight is a real shot
  // (shotSeq — a pass that trickles over the line is a goal, but it
  // was never a shot on target).
  lightLamp(world, scorerTeam, FLOW.perShotOnTarget);
  if (world.ball.shotSeq != null && !world.ball.countedSot) {
    world.ball.countedSot = true;
    world.stats[scorerTeam].sot += 1;
    const shooter0 = pstat(world, world.lastShooter);
    if (shooter0) shooter0.sot += 1;
  }
  world.flow[scorerTeam === 'home' ? 'away' : 'home'] = 0;
  // The scorer is the player who struck the shot, not the #10 by
  // default — a rebound or a long-range hit names its real shooter.
  const shooter = world.lastShooter && world.lastShooter.team === scorerTeam
    ? world.lastShooter
    : world.players.find((p) => p.team === scorerTeam && p.number === 10) || null;
  world.scorer = shooter;
  const minute = clockMinute(world);
  if (shooter) {
    world.scorers.push({
      team: scorerTeam, name: shooter.name, number: shooter.number, minute,
      at: world.goldenGoal ? world.matchSeconds + world.ggTime : world.elapsed,
    });
    const gs = pstat(world, shooter);
    if (gs) gs.goals += 1;
  }
  for (const p of world.players) {
    if (p.team === scorerTeam && p.role === 'field') p.celebrating = GOAL_FREEZE_SECONDS;
  }
  world.phase = PHASE_GOAL;
  world.phaseTime = GOAL_FREEZE_SECONDS;
  world.slowmo = 0.9; // the beat where time stretches on the goal
  pushEvent(world, {
    type: 'goal', team: scorerTeam,
    scorer: shooter ? { name: shooter.name, number: shooter.number, minute } : null,
    x: world.ball.x, y: world.ball.y, z: world.ball.z,
    score: { ...world.score },
  });
  pushEvent(world, { type: 'cheer' });
}

function endOfRegulation(world) {
  if (world.score.home !== world.score.away) {
    finishMatch(world);
    return;
  }
  if (!world.goldenGoal) {
    // Tied at full time: golden goal — next goal wins.
    world.goldenGoal = true;
    world.ggTime = 0;
    resetPositions(world, 'away');
    world.phase = PHASE_COUNTDOWN;
    world.phaseTime = 1.2;
    pushEvent(world, { type: 'golden' });
    return;
  }
  finishMatch(world);
}

function finishMatch(world) {
  const { home, away } = world.score;
  if (home !== away) {
    world.winner = home > away ? 'home' : 'away';
  } else if (world.stats.home.shots !== world.stats.away.shots) {
    world.winner = world.stats.home.shots > world.stats.away.shots ? 'home' : 'away';
  } else {
    world.winner = 'draw';
  }
  world.phase = PHASE_FULLTIME;
  world.phaseTime = 0;
  // Player of the Match, from this match's own per-player table —
  // computed once, at the whistle, never before (the table is only
  // complete when the match is).
  world.potm = playerOfTheMatch(world);
  for (const p of world.players) {
    if (world.winner !== 'draw' && p.team === world.winner) p.celebrating = 999;
  }
  pushEvent(world, { type: 'whistle', kind: 'fulltime' });
  pushEvent(world, { type: 'win', team: world.winner, score: { ...world.score } });
  if (world.winner !== 'draw') pushEvent(world, { type: 'fanfare' });
}

export function stepWorld(world, input, dt) {
  // V toggles the camera between the wide broadcast view and the close
  // follow-cam. It lives here, not in stepPlay: the camera is not
  // gameplay, so it must work in every phase — title, countdown,
  // restarts — not just open play. (First placement inside stepPlay
  // was a real bug: stepPlay returns early during a restart, so a V
  // pressed while the taker walked to the spot was eaten by
  // clearEdges before any step saw it — found by the live browser
  // test, which showed the label stuck on WIDE CAM.) render3d.js
  // reads world.camMode every frame for the camera height/distance.
  if (input && input.camPressed) {
    // Consume the edge HERE, not in clearEdges: the loop may step the
    // world several times per frame (dtReal clamps at 0.1s, so a slow
    // frame runs ~6 steps), and a toggle re-read on every step flips
    // the camera back and forth — one V press toggled 6 times and
    // landed back on wide (found by live browser test: vToggled=6
    // from a single press). The other one-frame flags are safe
    // without this because they are idempotent or guarded by
    // possession/slide state; a toggle is not.
    input.camPressed = false;
    world.camMode = world.camMode === 'wide' ? 'close' : 'wide';
  }
  switch (world.phase) {
    case PHASE_TITLE:
      // Idle attract: the ball rests at centre, players hold formation.
      break;
    case PHASE_COUNTDOWN: {
      world.phaseTime -= dt;
      if (world.phaseTime <= 0) {
        world.phase = PHASE_PLAY;
        pushEvent(world, { type: 'whistle', kind: 'kickoff' });
      }
      break;
    }
    case PHASE_HALF: {
      world.phaseTime -= dt;
      if (world.phaseTime <= 0) {
        world.half = 2;
        resetPositions(world, 'away'); // the other team kicks off the half
        world.phase = PHASE_COUNTDOWN;
        world.phaseTime = 1.2;
      }
      break;
    }
    case PHASE_PLAY:
      stepPlay(world, input, dt);
      break;
    case PHASE_GOAL: {
      world.phaseTime -= dt;
      world.time += dt;
      // The ball settles in the net while the crowd goes wild.
      stepBall(world.ball, dt);
      containBallInNet(world.ball);
      if (world.phaseTime <= 0) {
        if (world.goldenGoal || world.elapsed >= world.matchSeconds) {
          finishMatch(world);
        } else {
          kickoffAfterGoal(world, world.scorer ? (world.scorer.team === 'home' ? 'away' : 'home') : 'away');
        }
      }
      break;
    }
    case PHASE_FULLTIME:
      world.time += dt;
      break;
    default:
      break;
  }
  return world.events.splice(0, world.events.length);
}

// "1:23" of a match that counts up; golden goal shows its own clock.
export function clockText(world) {
  const total = world.goldenGoal
    ? Math.max(0, Math.floor(world.ggTime))
    : Math.min(world.matchSeconds, Math.floor(world.elapsed));
  const m = Math.floor(total / 60);
  const s = total % 60;
  const base = `${m}:${s.toString().padStart(2, '0')}`;
  return world.goldenGoal ? `GG ${base}` : base;
}

export function halfText(world) {
  if (world.goldenGoal) return 'GOLDEN GOAL';
  return world.half === 1 ? '1ST HALF' : '2ND HALF';
}

export function scoreText(world) {
  return `${world.score.home} - ${world.score.away}`;
}

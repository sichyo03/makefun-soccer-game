// Harbor Kick — Street Cup: who runs where, and when to kick.
// One job: decisions. Every player the human is not controlling asks here
// what to do; the human's own player asks here too when the screenshots
// stage themselves (autopilot). The module never moves a body — it returns
// a target point and, for the ball carrier, a kick decision; physics.js
// and world.js do the rest.
import { AI_LEVELS, BALL, PITCH, PLAYER } from './config.js';
import { dist2d, nearestFieldPlayer, strikePower } from './physics.js';

function attackDir(teamKey) {
  return teamKey === 'home' ? 1 : -1;
}

function ownGoalX(teamKey) {
  return teamKey === 'home' ? -PITCH.length / 2 : PITCH.length / 2;
}

function targetGoalX(teamKey) {
  return teamKey === 'home' ? PITCH.length / 2 : -PITCH.length / 2;
}

// Which tactic a team plays: 'press' | 'balanced' | 'counter'.
// The human switches the home team's tactic with keys 1/2/3; the away
// team always plays balanced, so the sim has a clean control.
export function tacticOf(world, teamKey) {
  return (world.tactics && world.tactics[teamKey]) || 'balanced';
}

// Where a player without the ball should stand: a home position shifted
// toward the ball, so the team keeps its shape instead of chasing.
// Defenders hold deeper, forwards stay high, midfielders link the two.
// A tactic bends the shape: press pushes everyone ten up and wide,
// counter drops the block deep and narrow.
export function supportSpot(player, ball, index, tactic) {
  const dir = attackDir(player.team);
  const lane = [-18, 0, 18][index % 3];
  const push = Math.max(-18, Math.min(18, (ball.x - player.x) * 0.25));
  const depth = player.position === 'DF' ? -14 : player.position === 'FW' ? 16 : 2;
  let x;
  let z;
  if (tactic === 'press') {
    x = player.x * 0.3 + (ball.x * 0.45 + dir * (10 + depth + 10)) + push * 0.4;
    z = lane * 0.9 + ball.z * 0.35;
  } else if (tactic === 'counter') {
    // Sit deep — but keep a link and an outlet, or the team cannot
    // advance: the forward stays high on the shoulder of the last
    // defender, the midfielder holds the middle as the link, only the
    // defender drops to the box. (First version dropped all three deep
    // and the carrier's only options were backwards — the ball walked
    // into its own net.)
    const ownX = ownGoalX(player.team);
    if (player.position === 'FW') {
      x = player.x * 0.3 + (ball.x * 0.3 + dir * (10 + depth + 4)) + push * 0.3;
      z = lane * 0.8 + ball.z * 0.3;
    } else if (player.position === 'MF') {
      x = player.x * 0.4 + (ball.x * 0.35 + dir * (10 + depth)) + push * 0.3;
      z = lane * 0.7 + ball.z * 0.3;
    } else {
      x = player.x * 0.4 + (ownX + dir * 22) * 0.4 + ball.x * 0.2 + dir * (depth - 12) * 0.3;
      z = lane * 0.5 + ball.z * 0.2;
    }
  } else {
    x = player.x * 0.4 + (ball.x * 0.35 + dir * (10 + depth)) + push * 0.3;
    z = lane * 0.7 + ball.z * 0.3;
  }
  return {
    x: Math.max(-PITCH.length / 2 + 4, Math.min(PITCH.length / 2 - 4, x)),
    z: Math.max(-PITCH.width / 2 + 4, Math.min(PITCH.width / 2 - 4, z)),
  };
}

// The best teammate to pass to: the one furthest upfield who is not
// tightly marked, preferring the side the carrier faces. A counter
// team looks long (forward counts double, distance barely matters); a
// pressing team keeps it short and safe.
export function bestPassTarget(world, carrier, tactic) {
  const mates = world.players.filter((p) => p.team === carrier.team && p.role === 'field' && p !== carrier);
  const fwdW = tactic === 'counter' ? 2.4 : tactic === 'press' ? 0.8 : 1.2;
  const distW = tactic === 'counter' ? 0.15 : 0.4;
  let best = null;
  let bestScore = -Infinity;
  for (const mate of mates) {
    const forward = (mate.x - carrier.x) * attackDir(carrier.team);
    const open = nearestOpponentDistance(world, mate);
    const d = dist2d(carrier.x, carrier.z, mate.x, mate.z);
    // A little seeded jitter: no two seeds play the same match.
    let score = forward * fwdW + open * 2 - d * distW + world.rng() * 2;
    // A pass is a ground ball at 18 u/s against 0.55/s friction: it
    // can never travel more than ~33 units. A target beyond that is
    // not a pass, it is a turnover — the ball dies halfway and the
    // other team collects it. (The counter exposed this: the keeper
    // launched a 60-unit hail-mary to the high forward every time, so
    // the counter completed zero passes in six matches.) Penalise
    // unreachable targets hard, whatever the tactic.
    if (d > 28) score -= (d - 28) * 3;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

function nearestOpponentDistance(world, player) {
  let best = Infinity;
  for (const p of world.players) {
    if (p.team === player.team) continue;
    best = Math.min(best, dist2d(p.x, p.z, player.x, player.z));
  }
  return best;
}

export { nearestOpponentDistance };

function nearestOpponent(world, player) {
  let best = null;
  let bestD = Infinity;
  for (const p of world.players) {
    if (p.team === player.team) continue;
    const d = dist2d(p.x, p.z, player.x, player.z);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

// The carrier's decision: { kind: 'dribble'|'pass'|'shoot'|'powershot',
// target } — shoot when close, pass when pressed, dribble otherwise.
// A tactic bends it: press passes at the first touch of pressure,
// counter shoots from further out and dribbles long on the break.
export function carrierDecision(world, carrier) {
  const goalX = targetGoalX(carrier.team);
  const distGoal = Math.hypot(goalX - carrier.x, 0 - carrier.z);
  const press = nearestOpponentDistance(world, carrier);
  const dir = attackDir(carrier.team);
  const tactic = tacticOf(world, carrier.team);
  if (world.flow[carrier.team] >= 100 && distGoal < 34) {
    return { kind: 'powershot', target: { x: goalX, z: (carrier.z * 0.3) } };
  }
  // AI level (Pass 8-2, the menu): how far out an AI carrier shoots.
  // Pro is the current behaviour (30, 34 on the counter); rookie only
  // shoots from close, star tries it from deep. The range bends only
  // for AI carriers — the controlled player is the human (and the
  // autopilot stand-in shoots as the human), so it always keeps the
  // current range and the staged frames never change with the level.
  const ai = (world.aiLevel && AI_LEVELS[world.aiLevel]) || AI_LEVELS.pro;
  const shootRange = tactic === 'counter' ? 34
    : (world.controlled === carrier ? 30 : ai.shootRange);
  if (distGoal < shootRange && Math.abs(carrier.z) < 22) {
    return { kind: 'shoot', target: { x: goalX, z: carrier.z > 0 ? -4 : 4 } };
  }
  const pressThresh = tactic === 'press' ? 9 : 6;
  if (press < pressThresh) {
    const mate = bestPassTarget(world, carrier, tactic);
    if (mate) return { kind: 'pass', target: mate };
  }
  const stride = tactic === 'counter' ? 30 : tactic === 'press' ? 12 : 20;
  return { kind: 'dribble', target: { x: carrier.x + dir * stride, z: carrier.z * 0.5 } };
}

// Rank among a team's field players by distance to the ball, 0 = the
// nearest. -1 when the team has the ball or it is loose. The press and
// the counter both read this rank: two chase in a press, one in a
// counter, and the rest hold their shape.
export function defendRank(world, player) {
  if (!world.possession || world.possession.team === player.team) return -1;
  const chasers = world.players
    .filter((p) => p.team === player.team && p.role === 'field')
    .sort((a, b) => dist2d(a.x, a.z, world.ball.x, world.ball.z) - dist2d(b.x, b.z, world.ball.x, world.ball.z));
  return chasers.indexOf(player);
}

// One AI field player's target point for this step.
export function fieldTarget(world, player) {
  const ball = world.ball;
  const carrier = world.possession;
  const dir = attackDir(player.team);
  const tactic = tacticOf(world, player.team);
  // The pass receiver runs to MEET the ball: a pass is only completed
  // if a teammate takes the ball, and a receiver who waits at their
  // support spot lets the other team's presser collect it first.
  // (The counter completed zero passes in six matches before this:
  // every long ball died in no-man's land and the away forward
  // collected it.) The receiver chases the ball's lead point; the
  // target clears the moment anyone takes possession.
  if (world.passTarget === player) {
    return { x: ball.x + ball.vx * 0.35, z: ball.z + ball.vz * 0.35 };
  }
  if (carrier && carrier.team === player.team) {
    if (carrier === player) {
      const decision = carrierDecision(world, player);
      return decision.target;
    }
    return supportSpot(player, ball, player.number, tactic);
  }
  if (carrier && carrier.team !== player.team) {
    const rank = defendRank(world, player);
    if (tactic === 'press') {
      // Two hunt the carrier: the nearest takes the ball, the second
      // cuts the passing lane AHEAD of him — ahead in the carrier's
      // own attack direction, which is the opposite of ours (dir), so
      // the lane-cutter stands at carrier.x - dir*6. (A sign error
      // here once put both hunters BEHIND the carrier, and the press
      // conceded 10 goals a match: the carrier ran free at goal.)
      if (rank === 0) return { x: carrier.x, z: carrier.z };
      if (rank === 1) return { x: carrier.x - dir * 6, z: carrier.z + (carrier.z > 0 ? -6 : 6) };
      return { x: ownGoalX(player.team) + dir * 20, z: ball.z * 0.5 };
    }
    if (tactic === 'counter') {
      // One hunts; the other two hold a deep, narrow block by the box.
      if (rank === 0) return { x: carrier.x, z: carrier.z };
      return { x: ownGoalX(player.team) + dir * (12 + (rank === 1 ? 4 : 0)), z: rank === 1 ? -8 : 8 };
    }
    // Balanced: the nearest two chase the carrier, the third covers the
    // lane to our goal so a pass does not walk straight through.
    const chasers = world.players
      .filter((p) => p.team === player.team && p.role === 'field')
      .sort((a, b) => dist2d(a.x, a.z, ball.x, ball.z) - dist2d(b.x, b.z, ball.x, ball.z));
    const balRank = chasers.indexOf(player);
    if (balRank === 0) return { x: carrier.x, z: carrier.z };
    if (balRank === 1) return { x: carrier.x - dir * 4, z: carrier.z + (carrier.z > 0 ? -6 : 6) };
    return { x: ownGoalX(player.team) + dir * 16, z: ball.z * 0.5 };
  }
  // Loose ball: nearest player hunts it, the others hold shape.
  const nearest = nearestFieldPlayer(world.players, player.team, ball.x, ball.z);
  if (nearest === player) return { x: ball.x, z: ball.z };
  return supportSpot(player, ball, player.number, tactic);
}

// The keeper: hold the line, shuffle with the ball, and lunge (dive) at
// a fast ball heading for the mouth.
export function keeperTarget(world, keeper) {
  const ball = world.ball;
  const goalX = ownGoalX(keeper.team);
  const dir = attackDir(keeper.team);
  const ballSpeed = Math.hypot(ball.vx, ball.vz);
  const headingHere = (dir === 1 && ball.vx < -14) || (dir === -1 && ball.vx > 14);
  if (headingHere && ballSpeed > 16 && Math.abs(ball.x - goalX) < 30 && keeper.dive <= 0) {
    keeper.dive = 0.45;
    keeper.diveDir = Math.sign(ball.z - keeper.z) || 1;
  }
  const z = Math.max(-6, Math.min(6, ball.z * 0.55));
  return { x: goalX + dir * 2.5, z };
}

// The human player's stand-in: chase the ball when defending, and when
// we have it, play like the AI carrier — dribble, pass under pressure,
// shoot in range. Used by shots.js to stage real frames. The stand-in
// plays the home team's tactic too: in a counter it holds the deep
// block instead of chasing, and only the nearest man hunts.
export function autopilot(world, controlled) {
  const ball = world.ball;
  const carrier = world.possession;
  const tactic = tacticOf(world, controlled.team);
  if (carrier === controlled) {
    const decision = carrierDecision(world, controlled);
    // Sprint in bursts: only with stamina to spare, so the carrier
    // arrives at the box fresh instead of gassed.
    const fresh = controlled.stamina > 55;
    return {
      move: decision.target,
      sprint: fresh && dist2d(controlled.x, controlled.z, targetGoalX(controlled.team), 0) > 26,
      kick: decision,
    };
  }
  // The pass receiver runs to meet the ball (see fieldTarget).
  if (world.passTarget === controlled) {
    return {
      move: { x: ball.x + ball.vx * 0.35, z: ball.z + ball.vz * 0.35 },
      sprint: true, kick: null,
    };
  }
  if (carrier && carrier.team === controlled.team) {
    return { move: supportSpot(controlled, ball, controlled.number, tactic), sprint: false, kick: null };
  }
  if (tactic === 'counter') {
    const rank = defendRank(world, controlled);
    if (rank === 0) return { move: { x: ball.x, z: ball.z }, sprint: true, kick: null };
    return {
      move: { x: ownGoalX(controlled.team) + 12, z: rank === 1 ? -8 : 8 },
      sprint: false, kick: null,
    };
  }
  return { move: { x: ball.x, z: ball.z }, sprint: true, kick: null };
}

// Shot placement: pick the far corner from the keeper's position.
// forAI bends the aim with the menu's AI level (Pass 8-2): a rookie
// aims wide, near the post, so more shots drift off; a star aims
// tight, so more stay on target. Pro is the current ±5.5, byte for
// byte. The human's aim (forAI false — including the autopilot
// stand-in, which shoots as the human) never bends.
export function aimAtGoal(world, shooter, forAI) {
  const goalX = targetGoalX(shooter.team);
  const keeper = world.players.find((p) => p.team !== shooter.team && p.role === 'keeper');
  const keeperZ = keeper ? keeper.z : 0;
  const ai = forAI ? ((world.aiLevel && AI_LEVELS[world.aiLevel]) || AI_LEVELS.pro) : AI_LEVELS.pro;
  const z = ai.aimZ;
  return { x: goalX, z: keeperZ > 0 ? -z : z };
}

export { strikePower };

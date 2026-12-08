// Harbor Kick — Street Cup: the ball and the bodies, as numbers.
// One job: movement and collisions on the 3D pitch (x along the pitch,
// z across it, y up). No decisions live here — tactics.js decides where
// to go, world.js decides what a kick means; this file only moves things
// and answers what happened (goal, out of bounds, who can reach the ball).
import { BALL, PITCH, PLAYER } from './config.js';

export function makeBall() {
  return {
    x: 0, y: BALL.radius, z: 0,
    vx: 0, vy: 0, vz: 0,
    curve: 0, // Magnus bend on shots: lateral accel while airborne
    drop: 1, // gravity multiplier: a dipping shot falls faster
    knuckle: false, // a knuckleball's bend flips sign as it flies
    knuckleT: 0,
    lastTouch: null, // team key of the last player to kick it
    rolling: false,
  };
}

export function makePlayer(teamKey, number, role, x, z) {
  return {
    team: teamKey,
    number,
    name: '', // set from the formation slot in world.js resetPositions
    role, // 'keeper' | 'field'
    x, z,
    vx: 0, vz: 0,
    facing: teamKey === 'home' ? 0 : Math.PI, // radians, 0 = +x
    stamina: PLAYER.staminaMax,
    kickTimer: 0,
    holdTime: 0, // seconds this player has held the ball (pressing needs it)
    hasBall: false,
    celebrating: 0, // seconds left of a goal celebration jump
    dive: 0, // keeper lunge: seconds left
    diveDir: 0,
  };
}

export function dist2d(ax, az, bx, bz) {
  const dx = ax - bx;
  const dz = az - bz;
  return Math.sqrt(dx * dx + dz * dz);
}

export function clampToPitch(x, z, margin) {
  return {
    x: Math.max(-PITCH.length / 2 - margin, Math.min(PITCH.length / 2 + margin, x)),
    z: Math.max(-PITCH.width / 2 - margin, Math.min(PITCH.width / 2 + margin, z)),
  };
}

// Step the ball one fixed step. Real soccer outs, not walls: the ball
// leaves play over a touchline (throw-in) or a goal line outside the
// mouth (corner when the attackers touched it last, goal kick when the
// defenders did). Returns null, { goal: team } when it crosses a goal
// line inside the mouth, or { out, team, x, z } for a restart.
// The net dampening (below) also keeps steep-angled shots inside the
// mouth on their way to the back of the net; the dead-ball restart
// covers the slow ball that dies there instead of freezing the match.
export function stepBall(ball, dt) {
  // Knuckleball (Marlowe's signature): the bend flips sign every
  // 0.12 s in flight, so the ball wobbles instead of curving one way.
  // Pure ball state, no rng draw — the seeded stream is untouched.
  if (ball.knuckle && ball.y > BALL.radius + 0.05 && ball.curve !== 0) {
    ball.knuckleT = (ball.knuckleT || 0) + dt;
    if (ball.knuckleT >= 0.12) {
      ball.knuckleT = 0;
      ball.curve = -ball.curve;
    }
  }
  // Curve: a spinning shot bends sideways while it flies.
  if (ball.y > BALL.radius + 0.05 && ball.curve !== 0) {
    ball.vz += ball.curve * dt;
  }
  ball.x += ball.vx * dt;
  ball.z += ball.vz * dt;
  ball.y += ball.vy * dt;
  const drag = Math.max(0, 1 - (ball.y <= BALL.radius + 0.01 ? BALL.friction : BALL.airDrag) * dt);
  ball.vx *= drag;
  ball.vz *= drag;
  if (ball.y > BALL.radius) {
    // A dipping shot (Wren's signature) falls faster: drop > 1 pulls
    // a high ball back down steeply under the bar.
    ball.vy -= 22 * (ball.drop || 1) * dt;
  } else if (ball.vy < 0) {
    ball.y = BALL.radius;
    ball.vy = -ball.vy * BALL.bounce;
    if (Math.abs(ball.vy) < 1.2) ball.vy = 0;
  }
  if (ball.y < BALL.radius) ball.y = BALL.radius;
  const speed = Math.hypot(ball.vx, ball.vz);
  if (speed > BALL.maxSpeed) {
    const k = BALL.maxSpeed / speed;
    ball.vx *= k;
    ball.vz *= k;
  }
  ball.rolling = speed > 0.5;

  const halfLen = PITCH.length / 2;
  const halfGoal = PITCH.goalWidth / 2;
  const inMouth = Math.abs(ball.z) < halfGoal && ball.y < PITCH.goalHeight;
  // A goal: across the line, inside the mouth, under the bar, all the
  // way to the back of the net. The back-of-the-net rule is load-bearing:
  // the keeper's save window is the ball's travel from the line to the
  // back (a goal at the line let through twice as many goals in the
  // sim — the keeper lost the steps it used to close the last metres).
  if (ball.x > halfLen + PITCH.goalDepth && inMouth) return { goal: 'home' };
  if (ball.x < -halfLen - PITCH.goalDepth && inMouth) return { goal: 'away' };
  // Inside the net, kill the ball so it settles instead of rattling.
  // The dampening is what keeps a steep-angled shot inside the mouth
  // while it travels to the back of the net: without it the ball drifts
  // out of the mouth sideways before reaching the goal.
  if (Math.abs(ball.x) > halfLen && inMouth) {
    ball.vx *= Math.max(0, 1 - 6 * dt);
    ball.vz *= Math.max(0, 1 - 6 * dt);
    // Dead ball in the side netting: the dampening is geometric, so
    // the ball's total further travel from here is speed/6. If that
    // cannot carry it to the back of the net, it will sit here forever
    // — a ball behind the goal line is out of every player's reach
    // (players are clamped to the pitch) and the match freezes. (The
    // counter's backward passes died here every game.) Restart it
    // like the ball going over the goal line. A plain speed threshold
    // was tried and reverted: it killed balls that would creep to the
    // back of the net and score — this keeps every goal, because a
    // ball that CAN reach the back is left alone to creep there.
    const speed = Math.hypot(ball.vx, ball.vz);
    const toBack = halfLen + PITCH.goalDepth - Math.abs(ball.x);
    if (speed / 6 < toBack) {
      const attacking = ball.x > 0 ? 'home' : 'away';
      const last = ball.lastTouch;
      const restartTeam = last === attacking ? (attacking === 'home' ? 'away' : 'home') : attacking;
      const kind = last === attacking ? 'goalkick' : 'corner';
      const gx = Math.sign(ball.x) * halfLen;
      const gz = kind === 'corner'
        ? Math.sign(ball.z || 1) * (PITCH.width / 2 - 1)
        : Math.sign(ball.z || 1) * 8;
      return { out: kind, team: restartTeam, x: gx, z: gz };
    }
    return null;
  }
  // Over a goal line but outside the mouth: corner or goal kick.
  if (Math.abs(ball.x) > halfLen + 0.5) {
    const attacking = ball.x > 0 ? 'home' : 'away'; // home attacks +x
    const last = ball.lastTouch;
    const restartTeam = last === attacking ? (attacking === 'home' ? 'away' : 'home') : attacking;
    const kind = last === attacking ? 'goalkick' : 'corner';
    const gx = Math.sign(ball.x) * halfLen;
    const gz = kind === 'corner'
      ? Math.sign(ball.z || 1) * (PITCH.width / 2 - 1)
      : Math.sign(ball.z || 1) * 8;
    return { out: kind, team: restartTeam, x: gx, z: gz };
  }
  // Over a touchline: throw-in for the team that did NOT touch it last.
  if (Math.abs(ball.z) > PITCH.width / 2 + 0.5) {
    const throwTeam = ball.lastTouch === 'home' ? 'away' : 'home';
    return {
      out: 'throwin', team: throwTeam,
      x: Math.max(-halfLen + 2, Math.min(halfLen - 2, ball.x)),
      z: Math.sign(ball.z) * (PITCH.width / 2 - 1),
    };
  }
  return null;
}

// Hold a scored ball inside the net. Called ONLY after a goal has
// fired (the PHASE_GOAL branch in world.js): during open play the
// back-of-the-net rule and the net dampening in stepBall own the ball,
// and clamping there would stop a goal from ever registering. After
// the goal, the ball's leftover speed used to carry it straight
// through the back plane (probe: seed 1 ended at x -64.6, seed 2 at
// z 9.6, both outside the net box) — the net must catch it. The ball
// is pinned inside the box (goal line to back net, mouth to mouth,
// ground to bar) with its outward velocity killed, so it visibly
// settles in the netting instead of rolling through it.
export function containBallInNet(ball) {
  const halfLen = PITCH.length / 2;
  const halfGoal = PITCH.goalWidth / 2;
  const depth = PITCH.goalDepth;
  const r = BALL.radius;
  const inMouth = Math.abs(ball.z) < halfGoal && ball.y < PITCH.goalHeight;
  if (Math.abs(ball.x) <= halfLen || !inMouth) return;
  const back = halfLen + depth - r;
  if (ball.x > back) { ball.x = back; if (ball.vx > 0) ball.vx = 0; }
  if (ball.x < -back) { ball.x = -back; if (ball.vx < 0) ball.vx = 0; }
  const side = halfGoal - r;
  if (ball.z > side) { ball.z = side; if (ball.vz > 0) ball.vz = 0; }
  if (ball.z < -side) { ball.z = -side; if (ball.vz < 0) ball.vz = 0; }
  const top = PITCH.goalHeight - r;
  if (ball.y > top) { ball.y = top; if (ball.vy > 0) ball.vy = 0; }
}

// Move one player toward a target point. `sprint` drains stamina;
// a tired player (below PLAYER.tiredBelow) moves and shoots weaker.
// Returns the stamina actually spent this step.
export function stepPlayer(player, targetX, targetZ, sprint, dt) {
  const dx = targetX - player.x;
  const dz = targetZ - player.z;
  const dist = Math.hypot(dx, dz);
  const tired = player.stamina < PLAYER.tiredBelow;
  const top = (sprint && !tired ? PLAYER.sprintSpeed : PLAYER.walkSpeed) * (tired ? 0.82 : 1);
  let spent = 0;
  if (dist > 0.05) {
    const want = Math.min(top, dist / dt);
    const tx = (dx / dist) * want;
    const tz = (dz / dist) * want;
    player.vx += (tx - player.vx) * Math.min(1, PLAYER.accel * dt / top);
    player.vz += (tz - player.vz) * Math.min(1, PLAYER.accel * dt / top);
    player.facing = Math.atan2(-dz, dx); // facing angle: 0 = +x
  } else {
    player.vx *= Math.max(0, 1 - 8 * dt);
    player.vz *= Math.max(0, 1 - 8 * dt);
  }
  player.x += player.vx * dt;
  player.z += player.vz * dt;
  const clamped = clampToPitch(player.x, player.z, -PLAYER.radius);
  player.x = clamped.x;
  player.z = clamped.z;
  if (sprint && dist > 0.05) {
    spent = PLAYER.sprintDrain * dt;
    player.stamina = Math.max(0, player.stamina - spent);
  } else {
    player.stamina = Math.min(PLAYER.staminaMax, player.stamina + PLAYER.staminaRegen * dt);
  }
  if (player.kickTimer > 0) player.kickTimer -= dt;
  if (player.celebrating > 0) player.celebrating -= dt;
  if (player.dive > 0) player.dive -= dt;
  return spent;
}

// How hard this player strikes the ball right now: 1 fresh, falling to
// PLAYER.shotPowerAtZeroStamina when exhausted.
export function strikePower(player) {
  const fresh = player.stamina / PLAYER.staminaMax;
  return PLAYER.shotPowerAtZeroStamina + (1 - PLAYER.shotPowerAtZeroStamina) * fresh;
}

// Glue a dribbled ball just ahead of its carrier, facing where they face.
export function dribbleBall(ball, player) {
  const fx = Math.cos(player.facing);
  const fz = -Math.sin(player.facing);
  ball.x = player.x + fx * BALL.dribbleOffset;
  ball.z = player.z + fz * BALL.dribbleOffset;
  ball.y = BALL.radius;
  ball.vx = player.vx;
  ball.vz = player.vz;
  ball.vy = 0;
}

// The nearest field player of a team to a point (keepers excluded unless
// asked for): used for auto-switching and for pressing decisions.
export function nearestFieldPlayer(players, teamKey, x, z) {
  let best = null;
  let bestD = Infinity;
  for (const p of players) {
    if (p.team !== teamKey || p.role !== 'field') continue;
    const d = dist2d(p.x, p.z, x, z);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

// Harbor Kick — Street Cup: the four screenshots, staged for real.
// One job: freeze the frames the judge sees. Each scene plays the real
// rules forward from a fresh world for a fixed number of steps, steered
// by the same autopilot that plays the game, so every frame is what a
// real match looks like — and the same seed always gives the same frame.
// The cover is a signature-shot moment (the move's banner up, the
// trail arcing), never a menu.
import { GOAL_FREEZE_SECONDS, STEP } from './config.js';
import { recordTrail } from './ball.js';
import { dribbleBall } from './physics.js';
import { aimAtGoal, autopilot } from './tactics.js';
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_PLAY, createWorld, kickBall, startMatch, stepWorld } from './world.js';
import { handleEvent, syncScene } from './render3d.js';
import { hudEvent, syncHud } from './hud.js';

// The cover searches the whole match for its moment: the Harbor Flow
// chain builds slowly (a full match holds ~4 home passes), so a 40 s
// window almost never sees two lit lamps. 115 s covers both halves.
const MAX_PLAY_SECONDS = 115;
const MAX_GOAL_SECONDS = 150;
const MAX_MATCH_SECONDS = 300;

// The autopilot's decision, translated into the input object the world
// reads. A pass is pressed at once; a shot is charged hard first, so it
// rises with a trail — the cover frame wants a shot that reads.
function autopilotInput(world) {
  const input = {
    mx: 0, mz: 0, sprint: false, shootHeld: false, shootReleased: false,
    passPressed: false, slidePressed: false, mousePoint: null,
    pausePressed: false, mutePressed: false, restartPressed: false, startPressed: false,
  };
  const controlled = world.controlled;
  if (!controlled) return input;
  const auto = autopilot(world, controlled);
  if (!auto) return input;
  const dx = auto.move.x - controlled.x;
  const dz = auto.move.z - controlled.z;
  const len = Math.hypot(dx, dz) || 1;
  input.mx = dx / len;
  input.mz = dz / len;
  input.sprint = Boolean(auto.sprint);
  if (auto.kick && auto.kick.kind === 'pass') {
    input.passPressed = true;
  } else if (auto.kick && (auto.kick.kind === 'shoot' || auto.kick.kind === 'powershot')) {
    world.charge = 0.85;
    input.shootReleased = true;
  }
  return input;
}

// Step the world once and route every event to the scene and the HUD,
// exactly as the live loop does. The ball trail is recorded here too:
// the staged freeze renders a single frame, so the trail must already
// be built by the time the freeze happens.
function stepStaged(world, scene, hud, input) {
  const events = stepWorld(world, input, STEP);
  const speed = Math.hypot(world.ball.vx, world.ball.vz);
  // Stamped with render time (scene.time), the same clock syncBall
  // ages the points on — world.time runs ahead during the search.
  recordTrail(scene.ball, world.ball, speed > 12, scene.time);
  for (const event of events) {
    handleEvent(scene, world, event);
    hudEvent(hud, world, event);
  }
  // The live loop decays the banner every frame; the staged search must
  // too. syncHud is the only place that does it, and the search loop
  // never calls syncHud — so a banner set early in the match read as
  // up forever, and every freeze candidate spoiled on it. Decay the
  // timer here (cheap, no DOM writes); the full HUD sync still happens
  // in settleRender before the frame renders.
  if (hud.bannerTimer > 0) {
    hud.bannerTimer -= STEP;
    if (hud.bannerTimer <= 0) hud.banner.classList.remove('show');
  }
  return events;
}

// Let the render catch up with the sim: crowd, confetti, camera settle.
function settleRender(scene, world, hud, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    syncScene(scene, world, STEP);
    syncHud(hud, world, STEP);
  }
}

function freshMatch(seed) {
  const world = createWorld(seed);
  startMatch(world);
  return world;
}

// The cover: mid-action, a pass in flight — with the Harbor Flow chain
// already burning, so the lamps read in the frame. Play until the home
// chain holds at least two lamps, then freeze on the next open-play
// pass (never a restart pass, never near a goal line) and let it travel
// ~0.5 s, so the trail streak is long. If a seed never chains, try the
// next one; the cover must show the hook, not a goal kick.
function stagePlay(seed, scene, hud) {
  const dbg = [];
  let lastWorld = null;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const trySeed = seed + attempt;
    const world = freshMatch(trySeed);
    lastWorld = world;
    let steps = 0;
    const limit = Math.round(MAX_PLAY_SECONDS / STEP);
    // First, play through the countdown into open play.
    while (steps < limit && world.phase !== PHASE_PLAY) {
      stepStaged(world, scene, hud, autopilotInput(world));
      steps += 1;
    }
    let froze = false;
    let maxFlow = 0;
    let spoiled = 0;
    let kicks = 0;
    let openKicks = 0;
    let bannerFreeKicks = 0;
    let flowKicks = 0;
    let lastScore = world.score.home + world.score.away;
    // A goal flips the phase to GOAL mid-loop: that must not end the
    // attempt, or every seed dies on the first goal before any chain
    // builds. Keep stepping through celebrations and restarts.
    while (steps < limit) {
      const events = stepStaged(world, scene, hud, autopilotInput(world));
      steps += 1;
      if (world.flow.home > maxFlow) maxFlow = world.flow.home;
      if (world.score.home + world.score.away !== lastScore) lastScore = world.score.home + world.score.away;
      if (world.phase !== PHASE_PLAY) continue;
      // The pass must be OURS: an away pass can be received in the box
      // and finished inside the settle window, and the frame would show
      // their goal with our lamps reset to zero.
      // The open-play check reads the kick event's own coordinates
      // (where the pass started), not the ball now — it has already
      // flown a step by the time the condition is read.
      // No banner check here: most passes follow a restart, and the
      // restart banner is still up when the taker passes — but it has
      // ~0.4 s left, so it is gone by the time the frame renders after
      // the 0.5 s settle. The post-settle re-check below is the real
      // guard: a goal or fresh restart banner still up then spoils it.
      // Projection check: the ball must still be in bounds 0.6 s after
      // the kick (pitch x ±50, z ±32), or it goes out during the settle
      // and a restart banner spoils the frame — that was every spoil
      // in the last run (seeds 1/3/5/6, fallback 6/6).
      const homePass = events.some((e) => {
        if (e.type !== 'kick' || e.kind !== 'pass' || e.team !== 'home') return false;
        kicks += 1;
        const openPlay = !world.restart && Math.abs(e.x) < 30 && Math.abs(e.z) < 24;
        if (openPlay) openKicks += 1;
        if (hud.bannerTimer <= 0) bannerFreeKicks += 1;
        if (world.flow.home >= 40) flowKicks += 1;
        const px = e.x + e.dx * 0.6;
        const pz = e.z + e.dz * 0.6;
        const staysIn = Math.abs(px) < 46 && Math.abs(pz) < 28;
        return openPlay && world.flow.home >= 40 && staysIn;
      });
      if (homePass) {
        const scoreBefore = world.score.home + world.score.away;
        // Let the pass travel: ~0.5 s of flight before the freeze.
        for (let i = 0; i < 30; i += 1) stepStaged(world, scene, hud, autopilotInput(world));
        steps += 30;
        // Validate the frame as it will be captured: settleRender first
        // (it decays the banner another 0.4 s), then check. A banner
        // still up then, a goal in the window, or a cleared trail (the
        // ball was received already and the streak aged out) all spoil
        // the moment: keep playing.
        settleRender(scene, world, hud, 0.4);
        if (hud.bannerTimer <= 0 && world.score.home + world.score.away === scoreBefore && scene.ball.trail.length >= 3) {
          froze = true;
          break;
        }
        spoiled += 1;
      }
    }
    dbg.push(`seed${trySeed}: froze=${froze} maxFlow=${maxFlow} spoiled=${spoiled} kicks=${kicks} open=${openKicks} noBanner=${bannerFreeKicks} flowOK=${flowKicks} score=${world.score.home}-${world.score.away} t=${world.time.toFixed(1)}`);
    if (froze) {
      if (typeof window !== 'undefined') window.__coverDebug = dbg.join(' | ');
      return { world, seed: trySeed };
    }
  }
  // No seed chained in time: fall back to the first open-play home kick
  // (a pass, or a shot in flight with its trail) after 10 s in the
  // first seed — a mid-action frame, lamps or not, beats a goal
  // celebration as the cover.
  const world = freshMatch(seed);
  let steps = 0;
  const limit = Math.round(MAX_PLAY_SECONDS / STEP);
  while (steps < limit && world.phase !== PHASE_PLAY) {
    stepStaged(world, scene, hud, autopilotInput(world));
    steps += 1;
  }
  let fbFroze = false;
  let fbSpoiled = 0;
  while (steps < limit) {
    const events = stepStaged(world, scene, hud, autopilotInput(world));
    steps += 1;
    if (world.phase !== PHASE_PLAY) continue;
    // Same projection check as the main loop (see above): the ball must
    // still be in bounds 0.6 s after the kick, or a restart banner
    // spoils the frame during the settle.
    const homeKick = events.some((e) => {
      if (e.type !== 'kick' || e.team !== 'home') return false;
      const openPlay = !world.restart && Math.abs(e.x) < 30 && Math.abs(e.z) < 24;
      const px = e.x + e.dx * 0.6;
      const pz = e.z + e.dz * 0.6;
      return openPlay && Math.abs(px) < 46 && Math.abs(pz) < 28;
    });
    // No banner check at freeze time: the post-settle validation below
    // is the guard (see the main loop's comment).
    if (steps > Math.round(10 / STEP) && homeKick) {
      const scoreBefore = world.score.home + world.score.away;
      for (let i = 0; i < 30; i += 1) stepStaged(world, scene, hud, autopilotInput(world));
      steps += 30;
      // Validate the frame as it will be captured (see the main loop).
      settleRender(scene, world, hud, 0.4);
      if (hud.bannerTimer <= 0 && world.score.home + world.score.away === scoreBefore && scene.ball.trail.length >= 3) {
        fbFroze = true;
        break;
      }
      fbSpoiled += 1;
    }
  }
  dbg.push(`fallback: froze=${fbFroze} spoiled=${fbSpoiled} score=${world.score.home}-${world.score.away} t=${world.time.toFixed(1)} flow=${world.flow.home}`);
  if (typeof window !== 'undefined') window.__coverDebug = dbg.join(' | ');
  if (!fbFroze) settleRender(scene, world, hud, 0.4);
  return { world, seed };
}

// The cover: a signature-shot moment — the dramatic beat. Play until
// a HOME field player fires a charged signature shot in open play,
// then freeze ~0.35 s later: banner up, trail still arcing, ball in
// flight. The frame must show the move's name, not just a kick. The
// search prefers a moment at or after `minElapsed` seconds of match
// time (see stageSignature below); if no seed gives one, the caller
// retries without the floor rather than losing the signature cover.
function trySignature(seed, scene, hud, minElapsed) {
  const dbg = [];
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const trySeed = seed + attempt;
    const world = freshMatch(trySeed);
    let steps = 0;
    const limit = Math.round(MAX_PLAY_SECONDS / STEP);
    while (steps < limit && world.phase !== PHASE_PLAY) {
      stepStaged(world, scene, hud, autopilotInput(world));
      steps += 1;
    }
    let froze = false;
    let shooter = '';
    let spoiled = 0;
    while (steps < limit) {
      const events = stepStaged(world, scene, hud, autopilotInput(world));
      steps += 1;
      if (world.phase !== PHASE_PLAY) continue;
      const sigShot = events.find((e) => e.type === 'kick' && e.sig && e.team === 'home'
        && (e.kind === 'shoot' || e.kind === 'powershot')
        && !world.restart && Math.abs(e.x) < 40 && Math.abs(e.z) < 26
        && world.elapsed >= minElapsed);
      if (sigShot) {
        shooter = sigShot.shooter || '';
        const scoreBefore = world.score.home + world.score.away;
        // ~0.35 s of flight: the banner is up, the trail is long,
        // the ball is still on its way to the goal.
        for (let i = 0; i < 21; i += 1) stepStaged(world, scene, hud, autopilotInput(world));
        steps += 21;
        settleRender(scene, world, hud, 0.4);
        if (hud.bannerTimer > 0 && world.score.home + world.score.away === scoreBefore && scene.ball.trail.length >= 3) {
          froze = true;
          break;
        }
        spoiled += 1;
      }
    }
    dbg.push(`seed${trySeed}: froze=${froze} shooter=${shooter} spoiled=${spoiled} score=${world.score.home}-${world.score.away} t=${world.time.toFixed(1)} minElapsed=${minElapsed}`);
    if (froze) {
      if (typeof window !== 'undefined') window.__coverDebug = dbg.join(' | ');
      return { world, seed: trySeed };
    }
  }
  return null;
}

// The signature frame (frame 2 in the dossier): a signature moment
// LATER than the goal cover's minute (0:34), so the frame order reads
// goal 0:34, then a mid-match signature, then kickoff 0:00 (the start,
// by nature 0:00), then full-time. Two-phase search: first for a late
// moment (elapsed >= 40 s), then for any signature moment; only if
// neither comes up does the pass cover take over.
function stageSignature(seed, scene, hud) {
  const late = trySignature(seed, scene, hud, 40);
  if (late) return late;
  const any = trySignature(seed, scene, hud, 0);
  if (any) return any;
  return stagePlay(seed, scene, hud);
}

// The menu: a fresh world at title phase — both teams in formation,
// ball at centre, scoreboard 0-0, clock 0:00 — with the pre-match
// menu over the pitch. The menu DOM itself is shown by main.js's
// staged path (showMenu); this function only stages the world behind
// it. No match is started, so the settings stay at their defaults.
function stageMenu(seed, scene, hud) {
  const world = createWorld(seed);
  settleRender(scene, world, hud, 0.4);
  return { world, seed };
}

// Kickoff: both teams in formation, scoreboard 0-0, clock 0:00, 1ST HALF.
function stageKickoff(seed, scene, hud) {
  const world = freshMatch(seed);
  for (let i = 0; i < Math.round(1.5 / STEP); i += 1) {
    stepStaged(world, scene, hud, autopilotInput(world));
  }
  settleRender(scene, world, hud, 0.4);
  return { world, seed };
}

// The goal: play until the net ripples, then freeze mid-celebration —
// GOAL! banner up, confetti in the air, crowd on its feet, scorer jumping.
// Prefer a signature goal, so the frame is also the super-shot frame
// (the move's trail into the net, its name in the sub-line). A Harbor
// Blast goal is a signature goal too, so it is covered by the same
// preference. Six seeds are tried for a signature goal; if none scores
// one, the first seed that scored any goal is replayed and frozen on it.
function stageGoal(seed, scene, hud) {
  let firstGoalSeed = -1;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const trySeed = seed + attempt;
    const world = freshMatch(trySeed);
    let steps = 0;
    const limit = Math.round(MAX_GOAL_SECONDS / STEP);
    let scored = false;
    let sigGoal = false;
    while (steps < limit && world.phase !== PHASE_FULLTIME) {
      const events = stepStaged(world, scene, hud, autopilotInput(world));
      steps += 1;
      if (events.some((e) => e.type === 'goal')) {
        scored = true;
        sigGoal = Boolean(world.lastShot && world.lastShot.sig);
        break;
      }
    }
    if (scored) {
      if (firstGoalSeed < 0) firstGoalSeed = trySeed;
      if (sigGoal) {
        // 0.8 s into the 2.2 s celebration: confetti mid-air, banner up.
        const hold = Math.round(0.8 / STEP);
        for (let i = 0; i < hold; i += 1) {
          stepStaged(world, scene, hud, autopilotInput(world));
        }
        settleRender(scene, world, hud, 0.5);
        return { world, seed: trySeed };
      }
      // A goal, but not a signature one: keep looking in the next seed.
    }
  }
  if (firstGoalSeed >= 0) {
    // Replay the first seed that scored and freeze on its goal — the
    // search is deterministic, so the same goal comes up again.
    const world = freshMatch(firstGoalSeed);
    let steps = 0;
    const limit = Math.round(MAX_GOAL_SECONDS / STEP);
    while (steps < limit && world.phase !== PHASE_FULLTIME) {
      const events = stepStaged(world, scene, hud, autopilotInput(world));
      steps += 1;
      if (events.some((e) => e.type === 'goal')) break;
    }
    const hold = Math.round(0.8 / STEP);
    for (let i = 0; i < hold; i += 1) {
      stepStaged(world, scene, hud, autopilotInput(world));
    }
    settleRender(scene, world, hud, 0.5);
    return { world, seed: firstGoalSeed };
  }
  // No goal in six seeds: fall back to a late mid-play frame.
  return stagePlay(seed, scene, hud);
}

// Full time: play the whole match, then freeze on the winner — trophy
// out, confetti raining, winners jumping, final score on the screen.
function stageEnd(seed, scene, hud) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const trySeed = seed + attempt;
    const world = freshMatch(trySeed);
    let steps = 0;
    const limit = Math.round(MAX_MATCH_SECONDS / STEP);
    while (steps < limit && world.phase !== PHASE_FULLTIME) {
      stepStaged(world, scene, hud, autopilotInput(world));
      steps += 1;
    }
    if (world.phase === PHASE_FULLTIME && world.winner && world.winner !== 'draw') {
      settleRender(scene, world, hud, 1.5);
      return { world, seed: trySeed };
    }
  }
  // Every seed drew: take the last match as it stands.
  const world = freshMatch(seed + 5);
  let steps = 0;
  while (steps < Math.round(MAX_MATCH_SECONDS / STEP) && world.phase !== PHASE_FULLTIME) {
    stepStaged(world, scene, hud, autopilotInput(world));
    steps += 1;
  }
  settleRender(scene, world, hud, 1.5);
  return { world, seed: seed + 5 };
}

// A set-piece demonstration of one player's signature shot: the
// shooter is placed with the ball 24 units out and fires on purpose.
// The shot itself is the real code path (kickBall, same physics,
// same banner and trail) — only the setup is arranged, so a defender
// who never shoots in a real match can still show their move. Used
// for evidence frames sent to Sichyo, NOT for the dossier.
function stageSignatureDemo(seed, scene, hud, key) {
  const world = freshMatch(seed);
  world.phase = PHASE_PLAY;
  world.elapsed = 45; // 0:45, 1ST HALF
  const shooter = world.players.find((p) => `${p.team}:${p.number}` === key);
  if (!shooter) return stagePlay(seed, scene, hud);
  const goalX = shooter.team === 'home' ? 50 : -50;
  const dir = shooter.team === 'home' ? 1 : -1;
  shooter.x = goalX - dir * 24;
  shooter.z = 6;
  shooter.facing = dir === 1 ? 0 : Math.PI;
  world.controlled = shooter;
  world.possession = shooter;
  dribbleBall(world.ball, shooter);
  world.charge = 0.85;
  kickBall(world, shooter, 'shoot', aimAtGoal(world, shooter));
  world.charge = 0;
  // Drain the kick event into the scene and HUD (banner, trail, burst).
  stepStaged(world, scene, hud, autopilotInput(world));
  // ~0.35 s of flight, then settle: banner up, trail arcing.
  for (let i = 0; i < 21; i += 1) stepStaged(world, scene, hud, autopilotInput(world));
  settleRender(scene, world, hud, 0.4);
  return { world, seed };
}

export function stageShot(name, scene, hud, seed, extra) {
  const useSeed = seed || 1;
  if (name === 'menu') return stageMenu(useSeed, scene, hud);
  if (name === 'kickoff') return stageKickoff(useSeed, scene, hud);
  if (name === 'goal') return stageGoal(useSeed, scene, hud);
  if (name === 'end') return stageEnd(useSeed, scene, hud);
  if (name === 'sig') return stageSignatureDemo(useSeed, scene, hud, extra && extra.player);
  return stageSignature(useSeed, scene, hud);
}

export { GOAL_FREEZE_SECONDS };

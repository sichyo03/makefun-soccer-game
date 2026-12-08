// Harbor Kick — Street Cup: boot, loop, and the shot freezer.
// One job: run the game. It builds the world, the 3D scene, the HUD and
// the input, then steps the match at a fixed 60 Hz with a real-time
// accumulator (slow motion stretches the goal beat), drains the world's
// events into sound, picture and HUD, and renders. With ?shot= in the
// URL it stages one screenshot scene instead and renders a single frozen
// frame — the same code path the live game takes, no special cases.
import { STEP } from './config.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createScene, handleEvent, resize, syncScene } from './render3d.js';
import { buildHud, hideOverlay, hudEvent, showOverlay, syncHud } from './hud.js';
import { PHASE_FULLTIME, PHASE_PLAY, PHASE_TITLE, createWorld, startMatch, stepWorld } from './world.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || 1) || 1;

const canvas = document.getElementById('scene');
const world = createWorld(seed);
const scene = createScene(canvas, world);
const hud = buildHud();
const audio = createAudio();
const { input, clearEdges } = createInput(canvas, (px, py) => mouseToPitch(px, py));

// A click on the canvas: raycast the click through the camera onto the
// pitch plane (y = 0) and return the pitch point, or null off the pitch.
function mouseToPitch(px, py) {
  const rect = canvas.getBoundingClientRect();
  const nx = (px / rect.width) * 2 - 1;
  const ny = -(py / rect.height) * 2 + 1;
  const { camera } = scene;
  const origin = camera.position.clone();
  const dir = new THREE.Vector3(nx, ny, 0.5).unproject(camera).sub(origin).normalize();
  if (Math.abs(dir.y) < 0.0001) return null;
  const t = -origin.y / dir.y;
  if (t < 0) return null;
  const x = origin.x + dir.x * t;
  const z = origin.z + dir.z * t;
  if (Math.abs(x) > 52 || Math.abs(z) > 34) return null;
  return { x, z };
}

function drainEvents(events) {
  for (const event of events) {
    handleEvent(scene, world, event);
    hudEvent(hud, world, event);
    if (event.type === 'kick') audio.kick(event.kind === 'powershot' ? 1 : event.power || 0.7);
    if (event.type === 'cheer') audio.cheer();
    if (event.type === 'whistle') audio.whistle(event.kind);
    if (event.type === 'fanfare') audio.fanfare();
    if (event.type === 'save') audio.kick(0.5);
  }
}

function showTitle() {
  showOverlay(
    hud,
    'HARBOR KICK',
    'Street Cup · Ember United vs Tide Rovers · passes + shots on target light Harbor Flow — 5 lamps arm a Harbor Strike · every player has a signature shot — hold SPACE to charge it · 1/2/3 switch tactics (Harbor Press / Balanced / Counter) · V switches camera (Wide / Close) · press ENTER to kick off',
  );
}

window.addEventListener('resize', () => resize(scene));
window.addEventListener('keydown', () => audio.unlock(), { once: true });
window.addEventListener('pointerdown', () => audio.unlock(), { once: true });

if (shotName) {
  // Staged screenshot: build the scene, freeze it, render once.
  hideOverlay(hud);
  const staged = stageShot(shotName, scene, hud, seed, { player: params.get('player') });
  syncScene(scene, staged.world, 0);
  syncHud(hud, staged.world, 0);
  document.title = 'SHOT_READY';
} else {
  showTitle();
  let last = performance.now();
  let acc = 0;
  let paused = false;

  function frame(now) {
    requestAnimationFrame(frame);
    let dtReal = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (input.pausePressed) {
      paused = !paused;
      world.paused = paused;
      showBannerPause(paused);
    }
    if (input.mutePressed) {
      world.muted = audio.toggleMute();
    }
    if (input.restartPressed) {
      startMatch(world);
      hideOverlay(hud);
      paused = false;
      world.paused = false;
    }
    if (input.startPressed && world.phase === PHASE_TITLE) {
      startMatch(world);
      hideOverlay(hud);
      world.paused = false;
    }
    if (input.startPressed && world.phase === PHASE_FULLTIME) {
      startMatch(world);
      hideOverlay(hud);
      world.paused = false;
    }
    if (!paused) {
      // Slow motion stretches the goal beat: the world steps slower
      // than real time while slowmo lasts.
      const scale = world.slowmo > 0 ? 0.35 : 1;
      acc += dtReal * scale;
      let guard = 0;
      while (acc >= STEP && guard < 8) {
        const events = stepWorld(world, input, STEP);
        drainEvents(events);
        acc -= STEP;
        guard += 1;
      }
      if (guard >= 8) acc = 0;
      clearEdges();
      syncScene(scene, world, dtReal);
      syncHud(hud, world, dtReal);
    } else {
      clearEdges();
    }
  }

  function showBannerPause(isPaused) {
    if (isPaused) {
      showOverlay(hud, 'PAUSED', 'Press P to resume · R to restart');
    } else if (world.phase !== PHASE_TITLE && world.phase !== PHASE_FULLTIME) {
      hideOverlay(hud);
    }
  }

  requestAnimationFrame(frame);
}

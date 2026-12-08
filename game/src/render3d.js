// Harbor Kick — Street Cup: the 3D scene and the camera.
// One job: conduct. It builds the renderer, lights and sky, assembles
// pitch.js, players.js, ball.js, crowd.js and effects.js into one scene,
// and each frame syncs every mesh from the world state — plus the camera
// that follows the ball, shakes on a kick, punches in on a shot and
// pushes close on the scorer when a goal goes in.
import { CAMERA } from './config.js';
import { buildPitch } from './pitch.js';
import { buildPlayers, syncPlayers } from './players.js';
import { buildBall, recordTrail, setTrail, syncBall } from './ball.js';
import { buildConfetti, buildCrowd, spawnConfetti, startConfettiRain, syncConfetti, syncCrowd } from './crowd.js';
import { buildEffects, playGoalNet, playKick, showTrophy, syncEffects } from './effects.js';

export function createScene(canvas, world) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d1b2e);
  scene.fog = new THREE.Fog(0x0d1b2e, 120, 220);

  // Dusk sky: a big gradient dome behind everything.
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 4;
  skyCanvas.height = 256;
  const sctx = skyCanvas.getContext('2d');
  const grad = sctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#0d1b2e');
  grad.addColorStop(0.55, '#274b73');
  grad.addColorStop(0.8, '#e07a4f');
  grad.addColorStop(1, '#f7b267');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 4, 256);
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(240, 16, 12),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }),
  );
  scene.add(sky);

  // Floodlights: one key light with shadows, plus warm fill. The
  // dusk balance is warm key light against a cool ambient: the
  // floodlights do the work, the dusk sky is only a backdrop.
  const sun = new THREE.DirectionalLight(0xfff2d0, 2.2);
  sun.position.set(30, 60, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -70;
  sun.shadow.camera.right = 70;
  sun.shadow.camera.top = 70;
  sun.shadow.camera.bottom = -70;
  sun.shadow.camera.far = 180;
  scene.add(sun);
  scene.add(new THREE.AmbientLight(0x8899bb, 0.65));
  // Hemisphere: cool dusk sky above, dark grass below — the ambient
  // alone washes the scene flat; this gives the shadows a cold floor.
  scene.add(new THREE.HemisphereLight(0x2a4a6b, 0x1d3a24, 0.5));
  const fill = new THREE.DirectionalLight(0xbfd4ff, 0.5);
  fill.position.set(-40, 30, -30);
  scene.add(fill);

  const camera = new THREE.PerspectiveCamera(CAMERA.fov, 16 / 10, 0.1, 500);
  camera.position.set(0, CAMERA.height, CAMERA.back);

  const pitch = buildPitch(scene);
  const players = buildPlayers(scene, world.players);
  const ball = buildBall(scene);
  const crowd = buildCrowd(scene, world.seed);
  const confetti = buildConfetti(scene);
  const effects = buildEffects(scene);

  const state = {
    renderer, scene, camera,
    pitch, players, ball, crowd, confetti, effects,
    camX: 0, camZ: 0, // smoothed camera anchor
    goalZoom: 0, // 1 while the camera holds on the scorer
    goalZoomTimer: 0,
    time: 0,
  };
  resize(state);
  return state;
}

export function resize(state) {
  const w = state.renderer.domElement.clientWidth || window.innerWidth;
  const h = state.renderer.domElement.clientHeight || window.innerHeight;
  state.renderer.setSize(w, h, false);
  state.camera.aspect = w / h;
  state.camera.updateProjectionMatrix();
}

// One world event: kick, goal, save, whistle, win, restart, half, golden.
export function handleEvent(state, world, event) {
  const { effects, crowd, confetti } = state;
  switch (event.type) {
    case 'kick': {
      const power = event.power || 0.7;
      // The trail colour follows the charge level (Pass B): white tap,
      // gold LVL 2, fire LVL 3, brightest fire for the Harbor Blast.
      // A LVL 3 or super strike also leaves the ball glowing. A
      // signature shot leaves its own colour instead, and the ball
      // burns in that colour while the trail is fresh.
      const level = event.level || 1;
      const color = event.sigColor != null ? event.sigColor : event.super ? 0xff3d00 : level >= 3 ? 0xff7a1a : level >= 2 ? 0xffd166 : 0xffffff;
      setTrail(state.ball, color, level >= 3 || Boolean(event.sig), event.sigColor != null ? event.sigColor : 0xff6a00);
      playKick(effects, event.x, event.y, event.z, event.dx, event.dz, power, event.kind, { level, super: event.super, signature: event.sig, sigColor: event.sigColor });
      if (event.super || event.sig) {
        // Keeper stagger (visual only): the defending keeper braces
        // as the Blast — or a signature shot — leaves the boot. The
        // save logic is untouched. A signature braces less than a
        // Blast: a 0.45 s tremble at 0.6 amplitude instead of 0.6 s
        // at full amplitude.
        const defending = event.team === 'home' ? 'away' : 'home';
        effects.keeperStagger = {
          team: defending,
          t: event.super ? 0.6 : 0.45,
          t0: event.super ? 0.6 : 0.45,
          amp: event.super ? 1 : 0.6,
        };
      }
      break;
    }
    case 'goal': {
      const side = event.x > 0 ? 1 : -1;
      playGoalNet(effects, side);
      spawnConfetti(confetti, event.x, 6, event.z, 260);
      crowd.excitement = 1;
      state.goalZoom = 1;
      state.goalZoomTimer = 1.6;
      break;
    }
    case 'save': {
      crowd.excitement = Math.max(crowd.excitement, 0.5);
      effects.shake = Math.max(effects.shake, 0.4);
      break;
    }
    case 'tackle': {
      // A slide tackle throws low dust, not a kick burst: the dust
      // hugs the turf and hangs a beat longer than kick dust.
      playKick(effects, event.x, 0.5, event.z, 0, 0, 0.4, 'slide');
      break;
    }
    case 'win': {
      if (event.team !== 'draw') {
        showTrophy(effects, true);
        startConfettiRain(confetti);
        crowd.excitement = 1;
      }
      break;
    }
    default:
      break;
  }
}

export function syncScene(state, world, dtReal) {
  const { renderer, scene, camera, effects } = state;
  state.time += dtReal;
  const time = state.time;
  const ball = world.ball;

  // Trail: record while the ball moves fast after a kick — passes and
  // shots alike, on the ground or in the air. Stamped with render
  // time, the same clock syncBall ages the points on.
  const speed = Math.hypot(ball.vx, ball.vz);
  recordTrail(state.ball, ball, speed > 12, time);

  syncPlayers(state.players, world, time);

  // Keeper stagger (Pass B): while the blast is fresh, the defending
  // keeper wobbles as if braced. Applied after syncPlayers (which
  // resets the figure's rotation each frame), so it never accumulates.
  if (effects.keeperStagger && effects.keeperStagger.t > 0) {
    const k = effects.keeperStagger;
    k.t -= dtReal;
    const keeper = state.players.get(`${k.team}:1`);
    if (keeper) {
      const amp = (k.amp || 1) * Math.max(0, k.t / (k.t0 || 0.6));
      keeper.group.rotation.z += Math.sin(time * 28) * 0.09 * amp;
      keeper.group.position.x += Math.sin(time * 34) * 0.12 * amp;
    }
  }

  syncBall(state.ball, ball, time, dtReal);
  syncCrowd(state.crowd, time, dtReal);
  syncConfetti(state.confetti, dtReal);
  syncEffects(effects, dtReal, time);

  // Net ripple: the scored net bulges and settles after a goal.
  if (effects.netPulse > 0) {
    const net = effects.netSide > 0 ? state.pitch.goalAway : state.pitch.goalHome;
    const pulse = Math.sin(effects.netPulse * Math.PI) * 0.35;
    net.scale.x = 1 + pulse * 0.12;
    net.scale.z = 1 + pulse * 0.12;
  } else {
    state.pitch.goalHome.scale.set(1, 1, 1);
    state.pitch.goalAway.scale.set(1, 1, 1);
  }

  // --- camera: follow the ball, punch in on kicks, hold the scorer ---
  if (state.goalZoomTimer > 0) state.goalZoomTimer -= dtReal;
  if (state.goalZoomTimer <= 0) state.goalZoom = Math.max(0, state.goalZoom - dtReal * 0.5);
  const focusX = world.scorer && state.goalZoom > 0 ? world.scorer.x : ball.x;
  const focusZ = world.scorer && state.goalZoom > 0 ? world.scorer.z : ball.z;
  const anchorX = focusX * 0.55;
  const anchorZ = focusZ * 0.45;
  state.camX += (anchorX - state.camX) * Math.min(1, dtReal * 3);
  state.camZ += (anchorZ - state.camZ) * Math.min(1, dtReal * 3);
  const zoom = 1 - effects.zoomPunch * (1 - CAMERA.kickZoom) - state.goalZoom * (1 - CAMERA.goalZoom);
  // Camera mode: wide is the broadcast view; close drops lower and
  // nearer the ball for a follow-cam. V toggles (world.camMode).
  const close = world.camMode === 'close';
  const height = (close ? CAMERA.closeHeight : CAMERA.height) * zoom;
  const back = (close ? CAMERA.closeBack : CAMERA.back) * zoom;
  const shakeX = effects.shake > 0 ? (Math.random() - 0.5) * effects.shake * 1.6 : 0;
  const shakeY = effects.shake > 0 ? (Math.random() - 0.5) * effects.shake * 1.2 : 0;
  camera.position.set(state.camX + shakeX, height + shakeY, state.camZ + back);
  camera.lookAt(state.camX + CAMERA.lookAhead * 0.15, 0, state.camZ * 0.6);

  renderer.render(scene, camera);
}

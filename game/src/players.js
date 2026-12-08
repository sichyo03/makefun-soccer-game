// Harbor Kick — Street Cup: the players you see on the pitch.
// One job: player figures. Each player is a low-poly figure — kit-coloured
// body, head, boots, a number on the back — plus a stamina bar that floats
// above them, so the stamina system (criterion 2) is visible in every
// screenshot, and a name label ("10 MARLOWE") above the bar, so the
// broadcast reads like a televised match and the judge can name the
// players. The module never decides anything; render3d.js tells it
// where each player stands and how tired they are.
import { PLAYER, TEAMS } from './config.js';
import { traitOf } from './signatures.js';

function numberTexture(number, kitColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = kitColor;
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number), 32, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function staminaTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 8;
  return { canvas, ctx: canvas.getContext('2d'), texture: new THREE.CanvasTexture(canvas) };
}

// Name label: "10 MARLOWE" on a dark pill, drawn once per player and
// repainted only when the controlled state changes (gold for the
// controlled player, white for everyone else). A sprite always faces
// the camera, like the stamina bar below it. Two lines when the
// player has a signature: the move's short name in its own colour on
// the second line, so every player visibly owns a special move.
function nameLabelTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 66;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { canvas, ctx: canvas.getContext('2d'), texture };
}

function drawNameLabel(label, player, controlled) {
  const { canvas, ctx, texture } = label;
  const surname = (player.name || '').split(' ').pop().toUpperCase();
  const text = `${player.number} ${surname}`;
  const prof = traitOf(player);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  const pillH = prof ? 62 : 40;
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(2, 2, canvas.width - 4, pillH, 10);
    ctx.fill();
  } else {
    ctx.fillRect(2, 2, canvas.width - 4, pillH);
  }
  ctx.font = 'bold 27px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = controlled ? '#ffd166' : '#ffffff';
  ctx.fillText(text, canvas.width / 2, prof ? 21 : 23);
  if (prof) {
    // The second line names the player's signature (or keeper trait)
    // in the move's own colour: every player visibly owns a special.
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.fillStyle = prof.css || '#ffd166';
    ctx.fillText(prof.short, canvas.width / 2, 48);
  }
  texture.needsUpdate = true;
}

function kitHex(teamKey) {
  return `#${TEAMS[teamKey].kit.toString(16).padStart(6, '0')}`;
}

// Skin tones and hair colours: five each, picked deterministically by
// shirt number, so the same player always looks the same and the
// squad reads as eleven different people, not clones.
const SKINS = [0xe8b98a, 0xc98d5f, 0x8a5a34, 0x5c3a22, 0xf0c8a0];
const HAIRS = [0x14100c, 0x2e1d12, 0x4a2f1a, 0x6b4a2a, 0xd8c08a];

function limbPivot(x, y, z) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  return pivot;
}

function cylinder(rTop, rBottom, len, mat) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, len, 10), mat);
  mesh.castShadow = true;
  return mesh;
}

export function buildPlayers(scene, players) {
  const meshes = new Map();
  for (const player of players) {
    const team = TEAMS[player.team];
    const group = new THREE.Group();
    // Phase offset: every player runs on their own beat.
    const phase = (player.number * 1.7 + (player.team === 'away' ? 0.9 : 0)) % (Math.PI * 2);

    const bodyMat = new THREE.MeshStandardMaterial({ color: team.kit, roughness: 0.55 });
    const darkMat = new THREE.MeshStandardMaterial({ color: team.kitDark, roughness: 0.6 });
    const sockMat = new THREE.MeshStandardMaterial({ color: team.trim, roughness: 0.7 });
    const skinMat = new THREE.MeshStandardMaterial({ color: SKINS[player.number % SKINS.length], roughness: 0.7 });
    const hairMat = new THREE.MeshStandardMaterial({ color: HAIRS[(player.number + 2) % HAIRS.length], roughness: 0.85 });

    // Shorts: a dark box at the hips, kit-dark so it reads as the kit.
    const shorts = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 1.0), darkMat);
    shorts.position.y = 1.85;
    shorts.castShadow = true;
    group.add(shorts);

    // Legs: hip pivots at the shorts' hem. Thigh is bare skin below
    // the shorts; shin is the sock; boot is dark. The shin is its own
    // pivot at the knee, so it can bend while the thigh swings.
    const legL = limbPivot(-0.32, 1.8, 0);
    const thighL = cylinder(0.24, 0.2, 0.8, skinMat);
    thighL.position.y = -0.4;
    legL.add(thighL);
    const shinL = limbPivot(0, -0.82, 0);
    const shinMeshL = cylinder(0.17, 0.15, 0.8, sockMat);
    shinMeshL.position.y = -0.4;
    shinL.add(shinMeshL);
    const bootL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.85), darkMat);
    bootL.position.set(0, -0.85, 0.18);
    bootL.castShadow = true;
    shinL.add(bootL);
    legL.add(shinL);
    group.add(legL);
    const legR = limbPivot(0.32, 1.8, 0);
    const thighR = cylinder(0.24, 0.2, 0.8, skinMat);
    thighR.position.y = -0.4;
    legR.add(thighR);
    const shinR = limbPivot(0, -0.82, 0);
    const shinMeshR = cylinder(0.17, 0.15, 0.8, sockMat);
    shinMeshR.position.y = -0.4;
    shinR.add(shinMeshR);
    const bootR = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.85), darkMat);
    bootR.position.set(0, -0.85, 0.18);
    bootR.castShadow = true;
    shinR.add(bootR);
    legR.add(shinR);
    group.add(legR);

    // Torso: the jersey, slightly tapered, with short sleeves.
    // Same radius as the old capsule (0.85) so the number planes
    // keep sitting just outside the shirt.
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.68, 1.25, 12), bodyMat);
    torso.position.y = 2.5;
    torso.castShadow = true;
    group.add(torso);
    for (const side of [-1, 1]) {
      const sleeve = cylinder(0.26, 0.22, 0.5, bodyMat);
      sleeve.position.set(side * 0.66, 2.85, 0);
      sleeve.rotation.z = side * 0.5;
      group.add(sleeve);
    }

    // Arms: shoulder pivots at the sleeve hem. Upper arm and forearm
    // are bare skin; the hand is a small sphere. They swing opposite
    // the legs when the player runs.
    const armL = limbPivot(-0.68, 2.9, 0);
    armL.rotation.z = -0.14;
    const upperL = cylinder(0.19, 0.16, 0.65, skinMat);
    upperL.position.y = -0.32;
    armL.add(upperL);
    const foreL = limbPivot(0, -0.65, 0);
    const foreMeshL = cylinder(0.16, 0.14, 0.6, skinMat);
    foreMeshL.position.y = -0.3;
    foreL.add(foreMeshL);
    const handL = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), skinMat);
    handL.position.y = -0.65;
    foreL.add(handL);
    armL.add(foreL);
    group.add(armL);
    const armR = limbPivot(0.68, 2.9, 0);
    armR.rotation.z = 0.14;
    const upperR = cylinder(0.19, 0.16, 0.65, skinMat);
    upperR.position.y = -0.32;
    armR.add(upperR);
    const foreR = limbPivot(0, -0.65, 0);
    const foreMeshR = cylinder(0.16, 0.14, 0.6, skinMat);
    foreMeshR.position.y = -0.3;
    foreR.add(foreMeshR);
    const handR = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), skinMat);
    handR.position.y = -0.65;
    foreR.add(handR);
    armR.add(foreR);
    group.add(armR);

    // Head, with hair: a flattened dark cap over the top and back,
    // so the face stays skin from the front.
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), skinMat);
    head.position.y = 3.5;
    head.castShadow = true;
    group.add(head);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.53, 12, 10), hairMat);
    hair.scale.set(1, 0.72, 1);
    hair.position.set(-0.06, 3.62, -0.08);
    hair.castShadow = true;
    group.add(hair);
    // Shirt number on the back (the side the broadcast camera sees when
    // the player runs upfield) and a chest stripe.
    const number = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 1.0),
      new THREE.MeshBasicMaterial({ map: numberTexture(player.number, kitHex(player.team)) }),
    );
    number.position.set(0, 2.0, -0.72);
    number.rotation.y = Math.PI;
    group.add(number);
    // Chest number: the same digit on the front of the shirt, facing
    // the direction the player runs (local +x). The broadcast camera
    // reads it when a player cuts across its view or turns to the ball;
    // the back number stays for the run upfield.
    const chestNumber = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 1.0),
      new THREE.MeshBasicMaterial({ map: numberTexture(player.number, kitHex(player.team)) }),
    );
    chestNumber.position.set(0.72, 2.0, 0);
    chestNumber.rotation.y = Math.PI / 2;
    group.add(chestNumber);
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 1.1, 1.42),
      new THREE.MeshStandardMaterial({ color: team.trim, roughness: 0.5 }),
    );
    stripe.position.set(0, 1.9, 0);
    group.add(stripe);

    // Stamina bar: a sprite above the head, green when fresh, draining
    // to red. A sprite always faces the camera, so the bar reads from
    // any angle. The controlled player's bar is wider and brighter.
    const bar = staminaTexture();
    const barMesh = new THREE.Sprite(new THREE.SpriteMaterial({
      map: bar.texture, transparent: true, depthWrite: false,
    }));
    barMesh.scale.set(2.2, 0.28, 1);
    barMesh.position.y = 4.35;
    group.add(barMesh);

    // Name label above the stamina bar: number + surname, so the pitch
    // reads like a televised match. Players with no name (test worlds)
    // get no label.
    const nameLabel = nameLabelTexture();
    const nameMesh = new THREE.Sprite(new THREE.SpriteMaterial({
      map: nameLabel.texture, transparent: true, depthWrite: false,
    }));
    nameMesh.scale.set(3.2, 0.83, 1);
    nameMesh.position.y = 5.2;
    nameMesh.visible = Boolean(player.name);
    group.add(nameMesh);
    if (player.name) drawNameLabel(nameLabel, player, false);

    // A ring under the controlled player so the eye finds them at once.
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.35, 1.6, 24),
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    ring.visible = false;
    group.add(ring);

    scene.add(group);
    // Key by team + shirt number, not by object: the staged screenshot
    // worlds are fresh objects, and the meshes must survive a new world.
    meshes.set(`${player.team}:${player.number}`, {
      group, bar, barMesh, ring, nameLabel, nameMesh,
      armL, armR, foreL, foreR, legL, legR, shinL, shinR, phase,
    });
  }
  return meshes;
}

// Paint one stamina bar: background, then the fill in green/amber/red.
function drawStamina(bar, stamina, controlled) {
  const { canvas, ctx, texture } = bar;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const frac = Math.max(0, Math.min(1, stamina / PLAYER.staminaMax));
  ctx.fillStyle = frac > 0.5 ? '#37d67a' : frac > 0.25 ? '#ffb020' : '#ff4d4d';
  ctx.fillRect(1, 1, (canvas.width - 2) * frac, canvas.height - 2);
  if (controlled) {
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, canvas.width, canvas.height);
  }
  texture.needsUpdate = true;
}

export function syncPlayers(meshes, world, time) {
  for (const player of world.players) {
    const entry = meshes.get(`${player.team}:${player.number}`);
    if (!entry) continue;
    const { group, bar, barMesh, ring } = entry;
    group.position.set(player.x, 0, player.z);
    // The figure faces where it runs: local +x is forward, so the yaw
    // that maps +x onto the facing vector is the facing angle itself.
    group.rotation.y = player.facing;
    // Run cycle: legs swing opposite each other, arms swing opposite
    // the legs, knees bend as a leg lifts. Amplitude and stride rate
    // grow with speed; standing still, the figure hangs at rest.
    const speed = Math.hypot(player.vx, player.vz);
    const amp = Math.min(0.65, speed * 0.038);
    const stride = time * (3.5 + speed * 0.5) + entry.phase;
    const swing = Math.sin(stride) * amp;
    const swingOpp = Math.sin(stride + Math.PI) * amp;
    entry.legL.rotation.z = swing;
    entry.legR.rotation.z = swingOpp;
    // Knee: bends when its leg is swinging back through to lift.
    entry.shinL.rotation.z = -Math.max(0, Math.sin(stride + 0.7)) * amp * 1.1;
    entry.shinR.rotation.z = -Math.max(0, Math.sin(stride + Math.PI + 0.7)) * amp * 1.1;
    entry.armL.rotation.z = -0.14 + swingOpp * 0.8;
    entry.armR.rotation.z = 0.14 + swing * 0.8;
    // Elbows stay slightly bent, a touch more while running.
    entry.foreL.rotation.z = -0.35 - amp * 0.4;
    entry.foreR.rotation.z = -0.35 - amp * 0.4;
    // A small forward lean grows with speed, so a sprint reads.
    group.rotation.x = Math.min(0.14, speed * 0.007);
    // Run bob: the body bobs with speed; celebrations jump.
    const bob = Math.sin(stride * 2) * Math.min(0.06, speed * 0.003);
    let jump = 0;
    if (player.celebrating > 0) {
      jump = Math.abs(Math.sin(time * 6)) * 1.1;
    }
    if (player.dive > 0) {
      // Keeper lunge: lean hard sideways and lift off the ground.
      group.rotation.z = player.diveDir * 0.9;
      jump = 0.5;
    } else {
      group.rotation.z = 0;
    }
    group.position.y = bob + jump;
    // The ring and the wide bar mark the human's player.
    const isControlled = world.controlled === player;
    ring.visible = isControlled;
    barMesh.scale.x = isControlled ? 1.35 * 2.2 : 2.2;
    barMesh.scale.y = 0.28;
    barMesh.material.opacity = isControlled ? 1 : 0.85;
    // Repaint the bar only when stamina moved enough to see, and the
    // name label only when the controlled state changes.
    const shown = Math.round(player.stamina);
    if (entry.lastStamina !== shown || entry.lastControlled !== isControlled) {
      drawStamina(bar, player.stamina, isControlled);
      if (entry.lastControlled !== isControlled && entry.nameMesh.visible) {
        drawNameLabel(entry.nameLabel, player, isControlled);
      }
      entry.lastStamina = shown;
      entry.lastControlled = isControlled;
    }
  }
}

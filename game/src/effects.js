// Harbor Kick — Street Cup: the moments you feel.
// One job: kick, goal and win effects. A kick bursts dust and a ring at
// the boot, shakes the camera and punches the zoom; a goal ripples the
// net and throws confetti; a win raises the trophy. The module owns no
// game state — world.js fires the events, and this module plays them.
import { PITCH } from './config.js';

export function buildEffects(scene) {
  // Kick burst: one Points cloud of dust, reused for every kick.
  const max = 120;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(max * 3), 3));
  const burst = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.8, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false,
  }));
  burst.visible = false;
  burst.frustumCulled = false;
  scene.add(burst);

  // Ring flash: an expanding flat ring at the impact point.
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 0.75, 32),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  scene.add(ring);

  // Trophy: a gold cup on a plinth, hidden until a team wins it.
  const gold = new THREE.MeshStandardMaterial({
    color: 0xffc93c, metalness: 0.85, roughness: 0.25, emissive: 0x664d00, emissiveIntensity: 0.4,
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.5, metalness: 0.3 });
  const trophy = new THREE.Group();
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 2.2), dark);
  plinth.position.y = 0.4;
  trophy.add(plinth);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 1.6, 12), gold);
  stem.position.y = 1.6;
  trophy.add(stem);
  const cupPoints = [];
  for (let i = 0; i <= 10; i += 1) {
    const t = i / 10;
    cupPoints.push(new THREE.Vector2(0.35 + Math.sin(t * Math.PI * 0.85) * 1.05, t * 1.8));
  }
  const cup = new THREE.Mesh(new THREE.LatheGeometry(cupPoints, 18), gold);
  cup.position.y = 2.4;
  trophy.add(cup);
  for (const side of [-1, 1]) {
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.16, 8, 16, Math.PI), gold);
    handle.position.set(side * 1.25, 3.3, 0);
    handle.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    trophy.add(handle);
  }
  const star = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10), gold);
  star.position.y = 4.6;
  trophy.add(star);
  trophy.position.set(0, 0, 0);
  trophy.visible = false;
  scene.add(trophy);

  return {
    burst, burstPieces: [], burstMax: max, burstColor: new THREE.Color(),
    ring, ringT: 1, // 1 = idle, 0 = just fired
    trophy,
    shake: 0, // camera shake left, decays
    zoomPunch: 0, // 1 just after a kick, decays to 0
    zoomTarget: 1,
    netPulse: 0, // net ripple left after a goal
    netSide: 1,
  };
}

// A kick at (x, y, z) going (dx, dz): dust flies down the kick, the ring
// flashes, the camera shakes and punches in. A Harbor Strike hits
// harder: more pieces, all gold, a gold ring — it must read as special.
// A slide tackle ('slide') throws low dust that hugs the turf instead.
// A hard strike (powershot, or a shot over 0.8 power) also kicks up
// green grass flecks with the dust.
export function playKick(effects, x, y, z, dx, dz, power, kind, opts) {
  const strike = kind === 'powershot';
  const slide = kind === 'slide';
  // Burst size and palette follow the charge level (Pass B): a tap
  // pops small, LVL 2 bigger, LVL 3 bigger still with fire; the
  // Harbor Blast is the biggest burst in the game. A signature shot
  // bursts in its own colour, bigger than a plain shot — it is a
  // moment, and the frame must show it.
  const level = (opts && opts.level) || 1;
  const superShot = Boolean(opts && opts.super);
  const sig = opts && opts.signature;
  const sigColor = opts && opts.sigColor;
  const strength = superShot ? 2.0 : strike ? 1.6 : sig ? 1.5 : 0.7 + power * 0.6;
  const count = superShot ? 110 : strike ? 80 : slide ? 26 : sig ? 60 : 26 + level * 10;
  const pos = effects.burst.geometry.attributes.position;
  const col = effects.burst.geometry.attributes.color;
  for (let i = 0; i < count; i += 1) {
    if (slide) {
      // Dust, not a burst: wide, low, slow, hanging in the air.
      effects.burstPieces.push({
        x: x + (Math.random() - 0.5) * 5, y: 0.2 + Math.random() * 0.6, z: z + (Math.random() - 0.5) * 5,
        vx: (Math.random() - 0.5) * 3, vy: 0.5 + Math.random() * 1.3, vz: (Math.random() - 0.5) * 3,
        life: 0.6 + Math.random() * 0.35,
        col: [0xcbb98a, 0x9be15d, 0xd8cfae][i % 3],
      });
      continue;
    }
    const along = Math.random() * 2 - 0.5;
    const side = (Math.random() - 0.5) * 3;
    const px = x + dx * along * 0.4 - dz * side * 0.2;
    const pz = z + dz * along * 0.4 + dx * side * 0.2;
    effects.burstPieces.push({
      x: px, y: Math.max(0.2, y + Math.random() * 0.8), z: pz,
      vx: dx * (0.4 + Math.random() * 0.6) + (Math.random() - 0.5) * 4,
      vy: 1 + Math.random() * 4,
      vz: dz * (0.4 + Math.random() * 0.6) + (Math.random() - 0.5) * 4,
      life: 0.4 + Math.random() * 0.35,
      col: sig
        ? [sigColor, 0xffffff, 0xffd166][i % 3]
        : strike
          ? (superShot ? [0xff6a00, 0xffb020, 0xff3d00, 0xffd166, 0xffffff][i % 5] : [0xffd166, 0xffb020, 0xffffff][i % 3])
          : level >= 3
            ? [0xff7a1a, 0xffb020, 0xffd166, 0xffffff][i % 4]
            : level >= 2
              ? [0xffd166, 0xffe9a8, 0xffffff][i % 3]
              : [0xffffff, 0xffe9a8, 0x9be15d][i % 3],
    });
  }
  if (!slide && (strike || power > 0.8)) {
    for (let i = 0; i < (superShot ? 20 : 14); i += 1) {
      effects.burstPieces.push({
        x: x + (Math.random() - 0.5) * 1.5, y: 0.2 + Math.random() * 0.5, z: z + (Math.random() - 0.5) * 1.5,
        vx: dx * (0.3 + Math.random() * 0.5) + (Math.random() - 0.5) * 3,
        vy: 3 + Math.random() * 4,
        vz: dz * (0.3 + Math.random() * 0.5) + (Math.random() - 0.5) * 3,
        life: 0.5 + Math.random() * 0.3,
        col: [0x4da34d, 0x2f7a33, 0x6fbf5a][i % 3],
      });
    }
  }
  for (let i = 0; i < effects.burstPieces.length; i += 1) {
    const p = effects.burstPieces[i];
    pos.setXYZ(i, p.x, p.y, p.z);
    effects.burstColor.setHex(p.col || 0xffffff);
    col.setXYZ(i, effects.burstColor.r, effects.burstColor.g, effects.burstColor.b);
  }
  effects.burst.geometry.setDrawRange(0, effects.burstPieces.length);
  effects.burst.visible = true;
  effects.ring.position.set(x, 0.08, z);
  // The ring rides the burst (Pass B): fire for the Blast, the
  // signature colour for a signature shot, gold for LVL 3, white for
  // a tap. Render-only.
  effects.ring.material.color.setHex(superShot ? 0xff3d00 : sig ? sigColor : strike ? 0xffd166 : slide ? 0xcbb98a : level >= 3 ? 0xff7a1a : 0xffffff);
  effects.ringT = 0;
  effects.shake = Math.min(1.2, 0.35 * strength);
  effects.zoomPunch = Math.min(1, 0.55 * strength);
}

// A goal on `side` (+1 the +x goal, -1 the -x goal): ripple that net.
export function playGoalNet(effects, side) {
  effects.netPulse = 1;
  effects.netSide = side;
}

export function showTrophy(effects, visible) {
  effects.trophy.visible = visible;
}

export function syncEffects(effects, dt, time) {
  // Dust: rise, drift, fade.
  const pos = effects.burst.geometry.attributes.position;
  for (let i = effects.burstPieces.length - 1; i >= 0; i -= 1) {
    const p = effects.burstPieces[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vy -= 6 * dt;
    if (p.life <= 0 || p.y < 0) effects.burstPieces.splice(i, 1);
  }
  for (let i = 0; i < effects.burstPieces.length; i += 1) {
    const p = effects.burstPieces[i];
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  effects.burst.geometry.setDrawRange(0, effects.burstPieces.length);
  pos.needsUpdate = true;
  effects.burst.geometry.attributes.color.needsUpdate = true;
  if (effects.burstPieces.length === 0) effects.burst.visible = false;

  // Ring: expands and fades over 0.45 s.
  if (effects.ringT < 1) {
    effects.ringT = Math.min(1, effects.ringT + dt / 0.45);
    const s = 1 + effects.ringT * 5;
    effects.ring.scale.setScalar(s);
    effects.ring.material.opacity = 0.85 * (1 - effects.ringT);
  } else {
    effects.ring.material.opacity = 0;
  }

  // Shake and zoom punch decay back to calm.
  effects.shake = Math.max(0, effects.shake - dt * 3.2);
  effects.zoomPunch = Math.max(0, effects.zoomPunch - dt * 2.2);
  effects.netPulse = Math.max(0, effects.netPulse - dt * 1.4);

  // The trophy turns slowly in the light when it is out. Driven by sim
  // time, not the wall clock, so a staged frame is reproducible.
  if (effects.trophy.visible) {
    effects.trophy.rotation.y += dt * 0.6;
    effects.trophy.position.y = Math.sin(time * 2) * 0.15;
  }
}

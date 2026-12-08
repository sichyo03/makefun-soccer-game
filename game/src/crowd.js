// Harbor Kick — Street Cup: the crowd and the confetti.
// One job: the stadium's people. Two stands of instanced crowd dots that
// sit, sway and — when a goal goes in — jump together; and the confetti
// that rains on a goal and on the winner. The crowd is the third
// criterion made visible: it reacts to the ball crossing the line.
import { CROWD, PITCH } from './config.js';
import { mulberry32 } from './random.js';

const CONFETTI_COLORS = [0xffd166, 0xe8483c, 0x1f9db4, 0x37d67a, 0xff7ad9, 0xffffff];

export function buildCrowd(scene, seed) {
  const rng = mulberry32((seed || 1) * 7919 + 13);
  const group = new THREE.Group();
  const standMat = new THREE.MeshStandardMaterial({ color: 0x3a4356, roughness: 0.9 });
  const stepMat = new THREE.MeshStandardMaterial({ color: 0x2c3444, roughness: 0.9 });
  const crowdGeo = new THREE.SphereGeometry(0.7, 6, 5);
  const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  const seats = [];
  const palette = [0xff6b6b, 0xffd166, 0x4ecdc4, 0xf7fff7, 0xff9f1c, 0x8ecae6, 0xffffff, 0xef476f];

  // One row of dots along a line: `at(i, count)` gives [x, z] for the
  // i-th seat. Rows are what make a stand read as a stand instead of
  // a flat wall of dots.
  const addRow = (count, y, at) => {
    for (let i = 0; i < count; i += 1) {
      const [x, z] = at(i, count);
      seats.push({ x, y, z, phase: rng() * Math.PI * 2, speed: 1.5 + rng() * 1.5 });
    }
  };
  const touchX = (i, n) => [-((PITCH.length + 20) / 2) + (i + 0.5) * ((PITCH.length + 20) / n), 0];
  const endZ = (i, n) => [0, -((PITCH.width + 12) / 2) + (i + 0.5) * ((PITCH.width + 12) / n)];

  // Two main stands, one behind each touchline, rising in rows — plus
  // an upper tier set back and raised behind each one, so the bowl
  // has depth instead of one flat wall. The broadcast camera sees
  // the far stand and the tier above it in every wide frame.
  for (const side of [-1, 1]) {
    const stand = new THREE.Mesh(new THREE.BoxGeometry(PITCH.length + 24, 2.2, 12), standMat);
    stand.position.set(0, 1.1, side * (PITCH.width / 2 + 13));
    group.add(stand);
    for (let row = 0; row < CROWD.rows; row += 1) {
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(PITCH.length + 24, 0.9, 2.2),
        stepMat,
      );
      step.position.set(0, 2.2 + row * 0.9, side * (PITCH.width / 2 + 9 + row * 2.1));
      group.add(step);
      const z = side * (PITCH.width / 2 + 9.4 + row * 2.1);
      const y = 2.9 + row * 0.9;
      addRow(CROWD.perRow, y, (i, n) => { const [x] = touchX(i, n); return [x, z]; });
    }
    // Upper tier: a second wall behind the first, three rows higher.
    const tier = new THREE.Mesh(new THREE.BoxGeometry(PITCH.length + 24, 1.6, 10), standMat);
    tier.position.set(0, 8.6, side * (PITCH.width / 2 + 25));
    group.add(tier);
    for (let row = 0; row < 3; row += 1) {
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(PITCH.length + 24, 0.9, 2.2),
        stepMat,
      );
      step.position.set(0, 9.4 + row * 0.9, side * (PITCH.width / 2 + 21 + row * 2.1));
      group.add(step);
      const z = side * (PITCH.width / 2 + 21.4 + row * 2.1);
      const y = 10.1 + row * 0.9;
      addRow(CROWD.perRow, y, (i, n) => { const [x] = touchX(i, n); return [x, z]; });
    }
  }
  // End stands behind both goals, three rows each — the wide camera
  // catches their edges, and a goal celebration reads against a wall
  // of people instead of empty dark.
  for (const side of [-1, 1]) {
    const stand = new THREE.Mesh(new THREE.BoxGeometry(12, 2.2, PITCH.width + 16), standMat);
    stand.position.set(side * (PITCH.length / 2 + 13), 1.1, 0);
    group.add(stand);
    for (let row = 0; row < 3; row += 1) {
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.9, PITCH.width + 16),
        stepMat,
      );
      step.position.set(side * (PITCH.length / 2 + 9 + row * 2.1), 2.2 + row * 0.9, 0);
      group.add(step);
      const x = side * (PITCH.length / 2 + 9.4 + row * 2.1);
      const y = 2.9 + row * 0.9;
      addRow(28, y, (i, n) => { const [, z] = endZ(i, n); return [x, z]; });
    }
  }

  // One instanced mesh for every seat in the bowl: 672 touchline +
  // 336 upper tier + 168 end stands.
  const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, seats.length);
  crowd.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < seats.length; i += 1) {
    const seat = seats[i];
    dummy.position.set(seat.x, seat.y, seat.z);
    dummy.updateMatrix();
    crowd.setMatrixAt(i, dummy.matrix);
    color.setHex(palette[Math.floor(rng() * palette.length)]);
    crowd.setColorAt(i, color);
  }
  crowd.instanceMatrix.needsUpdate = true;
  if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true;
  group.add(crowd);
  scene.add(group);
  return { group, crowd, seats, dummy: new THREE.Object3D(), excitement: 0 };
}

// The crowd's mood: 0 calm sway, 1 full jumping celebration. It decays
// back to calm on its own; a goal sets it to 1.
export function syncCrowd(crowdState, time, dt) {
  crowdState.excitement = Math.max(0, crowdState.excitement - dt * 0.25);
  const { crowd, seats, dummy } = crowdState;
  for (let i = 0; i < seats.length; i += 1) {
    const seat = seats[i];
    const jump = crowdState.excitement * Math.abs(Math.sin(time * 7 + seat.phase)) * CROWD.jumpHeight;
    const sway = Math.sin(time * seat.speed + seat.phase) * 0.12;
    dummy.position.set(seat.x + sway, seat.y + jump, seat.z);
    dummy.updateMatrix();
    crowd.setMatrixAt(i, dummy.matrix);
  }
  crowd.instanceMatrix.needsUpdate = true;
}

// Confetti: one Points cloud, reused for goals and for the winner.
// spawnConfetti drops `count` pieces over a point; rainConfetti keeps a
// steady fall over the whole pitch for the win celebration.
export function buildConfetti(scene) {
  const max = 900;
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(max * 3);
  const colors = new Float32Array(max * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.55, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.visible = false;
  points.frustumCulled = false;
  scene.add(points);
  return { points, max, pieces: [], raining: false, color: new THREE.Color() };
}

function addPiece(state, x, y, z) {
  if (state.pieces.length >= state.max) return;
  const color = CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)];
  state.color.setHex(color);
  const i = state.pieces.length;
  state.pieces.push({
    x, y, z,
    vx: (Math.random() - 0.5) * 10,
    vy: 2 + Math.random() * 6,
    vz: (Math.random() - 0.5) * 10,
    life: 3 + Math.random() * 2,
  });
  const pos = state.points.geometry.attributes.position;
  const col = state.points.geometry.attributes.color;
  pos.setXYZ(i, x, y, z);
  col.setXYZ(i, state.color.r, state.color.g, state.color.b);
}

export function spawnConfetti(state, x, y, z, count) {
  for (let i = 0; i < count; i += 1) {
    addPiece(state, x + (Math.random() - 0.5) * 4, y + Math.random() * 3, z + (Math.random() - 0.5) * 4);
  }
  state.points.visible = true;
}

export function startConfettiRain(state) {
  state.raining = true;
  state.points.visible = true;
}

export function syncConfetti(state, dt) {
  const { points, pieces } = state;
  if (state.raining && pieces.length < state.max - 10) {
    for (let i = 0; i < 6; i += 1) {
      // Rain over the far and middle pitch only: pieces spawned in the
      // camera lane (near touchline) balloon into huge squares.
      addPiece(state, (Math.random() - 0.5) * 80, 26 + Math.random() * 6, -28 + Math.random() * 36);
    }
  }
  const pos = points.geometry.attributes.position;
  for (let i = pieces.length - 1; i >= 0; i -= 1) {
    const p = pieces[i];
    p.life -= dt;
    p.vy -= 9 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vx *= 0.98;
    p.vz *= 0.98;
    if (p.life <= 0 || p.y < 0) pieces.splice(i, 1);
  }
  // Rewrite the buffer in order after removals, so no stale piece shows.
  for (let i = 0; i < pieces.length; i += 1) {
    const p = pieces[i];
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  // Compact the buffer: dead pieces at the end are hidden by count.
  points.geometry.setDrawRange(0, pieces.length);
  pos.needsUpdate = true;
  points.geometry.attributes.color.needsUpdate = true;
  if (pieces.length === 0) points.visible = false;
}

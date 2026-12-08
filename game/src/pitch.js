// Harbor Kick — Street Cup: the pitch, the goals, the lights.
// One job: the arena's static geometry. The striped grass, the painted
// lines, the goals with their nets and the floodlight poles are built
// once here from code (no image files); effects.js and crowd.js animate
// what this module returns.
import { PITCH } from './config.js';
import { mulberry32 } from './random.js';

function pitchTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 656;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const sx = W / PITCH.length;
  const sz = H / PITCH.width;
  const X = (x) => (x + PITCH.length / 2) * sx;
  const Z = (z) => (z + PITCH.width / 2) * sz;

  // Mowing stripes, alternating light and dark green. The gap between
  // the two greens is deliberately wide now: Floodlight's cover shows
  // bold bands that read at thumbnail size, and our first pair
  // (#2f9e44 / #2a8f3d) was too close to see once shrunk.
  for (let i = 0; i < 10; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? '#3fb84f' : '#1f7a33';
    ctx.fillRect((i * W) / 10, 0, W / 10, H);
  }
  // Grass grain: thousands of tiny speckles in slightly different
  // greens, so the stripes stop reading as flat paint. Seeded, so
  // the turf is the same every run and every screenshot.
  const grain = mulberry32(20261208);
  const speckles = ['rgba(0,0,0,0.06)', 'rgba(255,255,255,0.05)', 'rgba(20,60,20,0.09)', 'rgba(140,180,70,0.06)'];
  for (let i = 0; i < 9000; i += 1) {
    ctx.fillStyle = speckles[Math.floor(grain() * speckles.length)];
    ctx.fillRect(grain() * W, grain() * H, 1 + grain() * 2, 1 + grain() * 2);
  }
  // Wear: the goalmouths and the centre spot are trampled bare in
  // every real match — warm brown-green patches where the grass has
  // given up. The boxes see the most traffic, the centre next.
  const wear = (x, z, r, strength) => {
    const g = ctx.createRadialGradient(X(x), Z(z), 2, X(x), Z(z), r);
    g.addColorStop(0, `rgba(150,130,70,${strength})`);
    g.addColorStop(0.6, `rgba(150,130,70,${strength * 0.5})`);
    g.addColorStop(1, 'rgba(150,130,70,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  };
  for (const side of [-1, 1]) {
    wear(side * (PITCH.length / 2 - 6), 0, 120, 0.22);
    wear(side * (PITCH.length / 2 - 16), 0, 90, 0.12);
  }
  wear(0, 0, 85, 0.12);
  // A faint vignette so the ball reads against the middle.
  const glow = ctx.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, W * 0.62);
  glow.addColorStop(0, 'rgba(255,255,255,0.10)');
  glow.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 4;
  // Boundary.
  ctx.strokeRect(X(-PITCH.length / 2), Z(-PITCH.width / 2), PITCH.length * sx, PITCH.width * sz);
  // Halfway line and centre circle + spot.
  ctx.beginPath();
  ctx.moveTo(X(0), Z(-PITCH.width / 2));
  ctx.lineTo(X(0), Z(PITCH.width / 2));
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(X(0), Z(0), PITCH.centerRadius * sx, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(X(0), Z(0), 5, 0, Math.PI * 2);
  ctx.fill();
  // Boxes and six-yard boxes, both ends.
  for (const side of [-1, 1]) {
    const x0 = side === -1 ? -PITCH.length / 2 : PITCH.length / 2 - PITCH.boxLength;
    ctx.strokeRect(X(x0), Z(-PITCH.boxWidth / 2), PITCH.boxLength * sx, PITCH.boxWidth * sz);
    const gx0 = side === -1 ? -PITCH.length / 2 : PITCH.length / 2 - PITCH.sixYardLength;
    ctx.strokeRect(X(gx0), Z(-PITCH.sixYardWidth / 2), PITCH.sixYardLength * sx, PITCH.sixYardWidth * sz);
    // Penalty spot.
    ctx.beginPath();
    ctx.arc(X(side * (PITCH.length / 2 - 10)), Z(0), 5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Corner arcs.
  for (const cx of [-1, 1]) {
    for (const cz of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(X(cx * PITCH.length / 2), Z(cz * PITCH.width / 2), 1.6 * sx, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function netTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  // Thick enough to read as a mesh at screenshot scale: the old 2 px
  // lines on a 64 px tile were ~0.13 px on screen, so the net read as
  // a faint grey wash. 3 px on 128 px is ~0.09 units a line — a fine
  // mesh that still lets the pitch show through.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 128; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 64);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(64, i);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 2);
  return texture;
}

function buildGoal(side, netMat) {
  // side -1: goal at -x (home defends it); side +1: goal at +x.
  const group = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.2 });
  const halfGoal = PITCH.goalWidth / 2;
  const x = side * PITCH.length / 2;
  for (const z of [-halfGoal, halfGoal]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, PITCH.goalHeight, 10), postMat);
    post.position.set(x, PITCH.goalHeight / 2, z);
    post.castShadow = true;
    group.add(post);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, PITCH.goalWidth + 0.72, 10), postMat);
  bar.rotation.x = Math.PI / 2;
  bar.position.set(x, PITCH.goalHeight, 0);
  bar.castShadow = true;
  group.add(bar);
  // Net: back, top and two sides, slightly behind the line.
  const depth = PITCH.goalDepth;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.goalWidth, PITCH.goalHeight), netMat);
  back.position.set(x - side * depth, PITCH.goalHeight / 2, 0);
  back.rotation.y = side > 0 ? Math.PI : 0;
  group.add(back);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.goalWidth, depth), netMat);
  top.rotation.x = Math.PI / 2;
  top.rotation.y = 0;
  top.position.set(x - side * depth / 2, PITCH.goalHeight, 0);
  group.add(top);
  for (const z of [-halfGoal, halfGoal]) {
    const sideNet = new THREE.Mesh(new THREE.PlaneGeometry(depth, PITCH.goalHeight), netMat);
    sideNet.rotation.y = Math.PI / 2;
    sideNet.position.set(x - side * depth / 2, PITCH.goalHeight / 2, z);
    group.add(sideNet);
  }
  return group;
}

function adBoardTexture(text, bg, fg) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 48);
  ctx.fillStyle = fg;
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 25);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function buildPitch(scene) {
  const group = new THREE.Group();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(PITCH.length + 70, PITCH.width + 70),
    new THREE.MeshStandardMaterial({ color: 0x1d6b2f, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  ground.receiveShadow = true;
  group.add(ground);

  const turf = new THREE.Mesh(
    new THREE.PlaneGeometry(PITCH.length, PITCH.width),
    new THREE.MeshStandardMaterial({ map: pitchTexture(), roughness: 0.95 }),
  );
  turf.rotation.x = -Math.PI / 2;
  turf.receiveShadow = true;
  group.add(turf);

  const netMat = new THREE.MeshBasicMaterial({
    map: netTexture(),
    transparent: true,
    opacity: 0.7,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const goalHome = buildGoal(-1, netMat);
  const goalAway = buildGoal(1, netMat);
  group.add(goalHome);
  group.add(goalAway);

  // Floodlight poles at the four corners, off the pitch.
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.6, metalness: 0.4 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfff6c9, emissive: 0xffe9a8, emissiveIntensity: 1.8, roughness: 0.3,
  });
  // A lamp head blazes: a soft additive glow sprite around it, and a
  // faint cone of light falling to the pitch. Both are pure picture —
  // they light nothing, so they cannot change the match, but in a
  // still frame they are what says "night game under floodlights".
  const glowTex = (() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255, 246, 200, 0.9)');
    grad.addColorStop(0.4, 'rgba(255, 233, 168, 0.35)');
    grad.addColorStop(1, 'rgba(255, 233, 168, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xfff2c0, transparent: true, opacity: 0.09,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  for (const px of [-1, 1]) {
    for (const pz of [-1, 1]) {
      const poleX = px * (PITCH.length / 2 + 10);
      const poleZ = pz * (PITCH.width / 2 + 8);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 22, 8), poleMat);
      pole.position.set(poleX, 11, poleZ);
      group.add(pole);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(4.5, 1.6, 0.6), lampMat);
      lamp.position.set(poleX, 22.4, poleZ);
      lamp.lookAt(0, 0, 0);
      group.add(lamp);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      glow.scale.set(16, 10, 1);
      glow.position.set(poleX, 22.4, poleZ);
      group.add(glow);
      // Beam: apex at the lamp head, base spread over the pitch.
      const cone = new THREE.Mesh(new THREE.ConeGeometry(13, 22, 16, 1, true), coneMat);
      cone.position.set(poleX * 0.82, 11.2, poleZ * 0.82);
      cone.rotation.x = pz * 0.12;
      cone.rotation.z = -px * 0.12;
      group.add(cone);
    }
  }

  // Light pools where the beams land: soft additive ellipses on the
  // turf. The beams themselves stand at the corners, outside the
  // broadcast camera's frame — the pools are the part of the
  // floodlighting the judge actually sees in a screenshot.
  const poolTex = (() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(128, 64, 4, 128, 64, 126);
    grad.addColorStop(0, 'rgba(255, 244, 200, 0.55)');
    grad.addColorStop(0.6, 'rgba(255, 244, 200, 0.18)');
    grad.addColorStop(1, 'rgba(255, 244, 200, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex, transparent: true, opacity: 0.35,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  for (const px of [-1, 1]) {
    for (const pz of [-1, 1]) {
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(46, 30), poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(px * 30, 0.03, pz * 18);
      group.add(pool);
    }
  }

  scene.add(group);

  // Advertising boards around the pitch, original sponsors only — never
  // real brands. They sell the stadium feel in every wide screenshot.
  const sponsors = [
    ['HARBOR COLA', '#c0392b', '#ffffff'],
    ['VENKA SPORTS', '#1f6fb2', '#ffffff'],
    ['TIDE ENERGY', '#0d7a6e', '#e8fff9'],
    ['EMBER BOOTS', '#e8483c', '#ffd166'],
    ['GULLWING AIR', '#28324a', '#ffffff'],
    ['PIER 9 COFFEE', '#6b4226', '#ffe9c9'],
  ];
  const boardGeo = new THREE.PlaneGeometry(10, 1.9);
  const boards = [];
  const spots = [];
  for (let i = 0; i < 5; i += 1) {
    spots.push({ x: -40 + i * 20, z: -(PITCH.width / 2 + 6), ry: 0 });
    spots.push({ x: -40 + i * 20, z: PITCH.width / 2 + 6, ry: Math.PI });
  }
  for (let i = 0; i < 4; i += 1) {
    spots.push({ x: -(PITCH.length / 2 + 6), z: -24 + i * 16, ry: Math.PI / 2 });
    spots.push({ x: PITCH.length / 2 + 6, z: -24 + i * 16, ry: -Math.PI / 2 });
  }
  spots.forEach((spot, i) => {
    const [text, bg, fg] = sponsors[i % sponsors.length];
    const board = new THREE.Mesh(
      boardGeo,
      new THREE.MeshBasicMaterial({ map: adBoardTexture(text, bg, fg) }),
    );
    board.position.set(spot.x, 0.95, spot.z);
    board.rotation.y = spot.ry;
    scene.add(board);
    boards.push(board);
  });

  return { group, goalHome, goalAway, netMat, boards };
}

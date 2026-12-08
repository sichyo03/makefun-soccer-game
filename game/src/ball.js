// Harbor Kick — Street Cup: the ball itself.
// One job: the ball you watch. A white sphere with a painted panel
// texture, a soft blob shadow that shrinks as the ball rises (so a shot
// reads as rising, criterion 3), and a trail of fading ghosts behind a
// struck ball, so it reads at speed even in a still screenshot.
import { BALL, CHARGE } from './config.js';

function ballTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 512, 256);
  // A real ball is a truncated icosahedron: 12 black pentagons, one
  // at each pole and two rings of five around the belly, the lower
  // ring turned 36 degrees against the upper one. On an equirect
  // texture that layout wraps into a proper ball; the old five
  // scattered pentagons read as a spotted balloon.
  const pent = (x, y, r) => {
    ctx.beginPath();
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  };
  const upper = [];
  const lower = [];
  for (let i = 0; i < 5; i += 1) {
    upper.push([51.2 + i * 102.4, 82]);
    lower.push([i * 102.4, 174]);
  }
  // Panel seams: faint lines joining neighbouring pentagons, so the
  // white between them reads as hexagons.
  ctx.strokeStyle = 'rgba(40,40,40,0.35)';
  ctx.lineWidth = 2;
  const seam = (a, b) => {
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  };
  for (let i = 0; i < 5; i += 1) {
    seam([256, 14], upper[i]);
    seam([256, 242], lower[i]);
    seam(upper[i], lower[i]);
    seam(upper[i], lower[(i + 1) % 5]);
    // Wrap the seam around the texture edge for the first/last pair.
    if (i === 0) seam(upper[0], [lower[4][0] - 512, lower[4][1]]);
    if (i === 4) seam(upper[4], [lower[0][0] + 512, lower[0][1]]);
  }
  ctx.fillStyle = '#161616';
  pent(256, 14, 26);
  pent(256, 242, 26);
  for (const [x, y] of upper) pent(x, y, 24);
  for (const [x, y] of lower) pent(x, y, 24);
  // The lower ring has a pentagon centred on the wrap edge (u=0);
  // draw its other half at u=512, or the ball shows half a panel
  // where the texture joins.
  pent(512, 174, 24);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function buildBall(scene) {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(BALL.radius, 20, 14),
    new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.35 }),
  );
  mesh.castShadow = true;
  group.add(mesh);

  // Blob shadow: a dark disc glued to the turf under the ball. It
  // shrinks and fades as the ball climbs, which is what sells height.
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 64;
  shadowCanvas.height = 64;
  const sctx = shadowCanvas.getContext('2d');
  const grad = sctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0,0,0,0.45)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 64, 64);
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 3.2),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  // Trail: eight ghost balls that follow the real one and fade out.
  // Only the last kicks leave a trail; a dribbled ball leaves none.
  const ghosts = [];
  const ghostMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false,
  });
  for (let i = 0; i < 8; i += 1) {
    const ghost = new THREE.Mesh(new THREE.SphereGeometry(BALL.radius * (1 - i * 0.06), 10, 8), ghostMat.clone());
    ghost.visible = false;
    scene.add(ghost);
    ghosts.push(ghost);
  }

  scene.add(group);
  return { group, mesh, shadow, ghosts, trail: [], trailColor: 0xffffff, glow: 0, glowColor: 0xff6a00 };
}

// Push the ball's current spot onto the trail when it is flying fast.
// Points are spaced at least 1.2 units apart, so the eight ghosts span
// a visible streak instead of clustering on the ball. Points carry
// their time: when the ball slows, the streak is NOT wiped — it ages
// out over CHARGE.trailLife (Pass B), so a struck ball's trail is
// still in the goal frame when the celebration freezes.
export function recordTrail(ballState, ball, fast, time) {
  if (!fast) return;
  const last = ballState.trail[ballState.trail.length - 1];
  if (last && Math.hypot(ball.x - last.x, ball.y - last.y, ball.z - last.z) < 1.2) return;
  ballState.trail.push({ x: ball.x, y: ball.y, z: ball.z, at: time || 0 });
  if (ballState.trail.length > 8) ballState.trail.shift();
}

// The colour a struck ball leaves behind (Pass B): white for a tap,
// gold for LVL 2, fire for LVL 3 and the Harbor Blast. A signature
// shot leaves its own colour instead, and the glow burns in that
// colour too. The glow makes the ball itself burn while the trail is
// fresh. Render-only.
export function setTrail(ballState, colorHex, glow, glowColorHex) {
  ballState.trailColor = colorHex;
  ballState.glow = glow ? 1 : 0;
  ballState.glowColor = glowColorHex || 0xff6a00;
}

export function syncBall(ballState, ball, time, dt) {
  const { group, mesh, shadow, ghosts } = ballState;
  group.position.set(ball.x, ball.y, ball.z);
  // Spin: the ball rolls around the axis across its travel.
  const speed = Math.hypot(ball.vx, ball.vz);
  if (speed > 0.5) {
    mesh.rotation.z -= (speed * 0.016) / BALL.radius;
    mesh.rotation.y += 0.01;
  }
  // Shadow: smaller and fainter the higher the ball. It is a child of
  // the ball group, so its local height is the drop back to the turf.
  const height = Math.max(0, ball.y - BALL.radius);
  const shrink = Math.max(0.35, 1 - height * 0.09);
  shadow.scale.setScalar(shrink);
  shadow.material.opacity = Math.max(0.25, 1 - height * 0.08);
  shadow.position.set(0, -ball.y + 0.03, 0);
  // Ghosts trail behind, oldest faintest. Points older than the trail
  // life age out, so a streak fades instead of vanishing mid-flight —
  // and a goal-frame freeze still shows the shot's path into the net.
  while (ballState.trail.length > 0 && time - ballState.trail[0].at > CHARGE.trailLife) {
    ballState.trail.shift();
  }
  for (let i = 0; i < ghosts.length; i += 1) {
    const spot = ballState.trail[i];
    if (!spot) {
      ghosts[i].visible = false;
      continue;
    }
    ghosts[i].visible = true;
    ghosts[i].position.set(spot.x, spot.y, spot.z);
    ghosts[i].material.color.setHex(ballState.trailColor || 0xffffff);
    ghosts[i].material.opacity = 0.5 * ((i + 1) / ghosts.length);
  }
  // Ball glow: a LVL 3 / super strike leaves the ball burning, fading
  // over the trail life. Render-only; the mesh is MeshStandardMaterial,
  // so emissive is real light, not a tint. A signature shot burns in
  // its own colour.
  if (ballState.glow > 0) {
    ballState.glow = Math.max(0, ballState.glow - (dt || 0.016) / CHARGE.trailLife);
    mesh.material.emissive.setHex(ballState.glowColor || 0xff6a00);
    mesh.material.emissiveIntensity = ballState.glow * 0.7;
  } else if (mesh.material.emissiveIntensity !== 0) {
    mesh.material.emissiveIntensity = 0;
  }
}

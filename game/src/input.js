// Harbor Kick — Street Cup: hands on the game.
// One job: input. Keyboard (WASD/arrows to move, Space to shoot, X to
// pass, Shift to sprint, C to slide, P pause, M mute, R restart, Enter
// start) and mouse (click the pitch to pass toward that spot, or shoot
// when close to goal). It reports a plain object each frame; edge events
// (pass pressed, shot released, slide) are one-frame flags the loop
// clears after stepping the world.
export function createInput(canvas, onMousePoint) {
  const keys = new Set();
  const input = {
    mx: 0, mz: 0,
    sprint: false,
    shootHeld: false,
    shootReleased: false,
    passPressed: false,
    slidePressed: false,
    mousePoint: null,
    pausePressed: false,
    mutePressed: false,
    restartPressed: false,
    startPressed: false,
    tacticPressed: null, // 'press' | 'balanced' | 'counter' — keys 1/2/3
    camPressed: false, // V toggles the camera: wide broadcast / close follow
  };

  function moveFromKeys() {
    let mx = 0;
    let mz = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) mz -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) mz += 1;
    const len = Math.hypot(mx, mz) || 1;
    input.mx = mx / len;
    input.mz = mz / len;
    input.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
    input.shootHeld = keys.has('Space') || keys.has('KeyJ');
  }

  window.addEventListener('keydown', (event) => {
    if (event.repeat) {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
        event.preventDefault();
      }
      return;
    }
    keys.add(event.code);
    if (event.code === 'Space' || event.code === 'KeyJ') {
      event.preventDefault();
    }
    if (event.code === 'KeyX' || event.code === 'KeyK') input.passPressed = true;
    if (event.code === 'KeyC') input.slidePressed = true;
    if (event.code === 'Digit1') input.tacticPressed = 'press';
    if (event.code === 'Digit2') input.tacticPressed = 'balanced';
    if (event.code === 'Digit3') input.tacticPressed = 'counter';
    if (event.code === 'KeyV') input.camPressed = true;
    if (event.code === 'KeyP' || event.code === 'Escape') input.pausePressed = true;
    if (event.code === 'KeyM') input.mutePressed = true;
    if (event.code === 'KeyR') input.restartPressed = true;
    if (event.code === 'Enter') input.startPressed = true;
    moveFromKeys();
  });

  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
    if (event.code === 'Space' || event.code === 'KeyJ') {
      input.shootReleased = true;
    }
    moveFromKeys();
  });

  // Mouse: a click on the pitch is a pass toward that spot. The caller
  // (main.js) turns the pixel into a pitch point with the camera ray.
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const point = onMousePoint(event.clientX - rect.left, event.clientY - rect.top);
    if (point) {
      input.mousePoint = point;
      input.passPressed = true;
    }
  });

  window.addEventListener('blur', () => {
    keys.clear();
    moveFromKeys();
  });

  // One-frame flags are eaten by the loop after each step.
  function clearEdges() {
    input.shootReleased = false;
    input.passPressed = false;
    input.slidePressed = false;
    input.pausePressed = false;
    input.mutePressed = false;
    input.restartPressed = false;
    input.startPressed = false;
    input.tacticPressed = null;
    input.camPressed = false;
    input.mousePoint = null;
  }

  return { input, clearEdges };
}

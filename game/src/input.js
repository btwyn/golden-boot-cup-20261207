// Raw device state, sampled once per fixed step by the match loop.
//
// Three flavours of "pressed" live here on purpose:
//   down    — everything currently held
//   pressed — keys that went down since the previous step (edge)
//   click   — one mouse press waiting to be consumed
// The loop clears `pressed` and `click` after every step.

const PAGE_SCROLL_KEYS = new Set([
  'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'tab',
]);

// Movement axes as data: each entry lists the keys that push that way.
const AXES = [
  { dx: -1, dy: 0, keys: ['a', 'arrowleft'] },
  { dx: 1, dy: 0, keys: ['d', 'arrowright'] },
  { dx: 0, dy: -1, keys: ['w', 'arrowup'] },
  { dx: 0, dy: 1, keys: ['s', 'arrowdown'] },
];

export function createInput(canvas) {
  const state = {
    down: new Set(),
    pressed: new Set(),
    mouse: { x: 640, y: 400, down: false, rightDown: false, movedAt: -99 },
    click: null,
    now: 0,
  };

  // Pointer events arrive in CSS pixels; the game thinks in canvas
  // pixels, whatever size the canvas is displayed at.
  function trackPointer(event) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    state.mouse.x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    state.mouse.y = ((event.clientY - rect.top) / rect.height) * canvas.height;
    state.mouse.movedAt = state.now;
  }

  function setButton(button, isDown) {
    if (button === 0) state.mouse.down = isDown;
    if (button === 2) state.mouse.rightDown = isDown;
  }

  const onKeyDown = (event) => {
    const key = event.key.toLowerCase();
    if (PAGE_SCROLL_KEYS.has(key)) event.preventDefault();
    if (!event.repeat) state.pressed.add(key);
    state.down.add(key);
  };
  const onKeyUp = (event) => state.down.delete(event.key.toLowerCase());
  // Losing focus must never leave a phantom key held down.
  const onBlur = () => {
    state.down.clear();
    state.pressed.clear();
    state.mouse.down = false;
    state.mouse.rightDown = false;
  };
  const onMouseDown = (event) => {
    trackPointer(event);
    setButton(event.button, true);
    state.click = { x: state.mouse.x, y: state.mouse.y, button: event.button };
  };
  const onMouseUp = (event) => setButton(event.button, false);

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('mousemove', trackPointer);
  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return state;
}

/** The player's movement wish from WASD / arrows, normalised. */
export function moveVector(input) {
  let x = 0;
  let y = 0;
  for (const axis of AXES) {
    if (axis.keys.some((key) => input.down.has(key))) {
      x += axis.dx;
      y += axis.dy;
    }
  }
  if (x === 0 && y === 0) return { x: 0, y: 0 };
  const length = Math.sqrt(x * x + y * y);
  return { x: x / length, y: y / length };
}

/** True while any of `keys` is held. */
export function held(input, ...keys) {
  return keys.some((key) => input.down.has(key));
}

/** True on the step any of `keys` first went down. */
export function tapped(input, ...keys) {
  return keys.some((key) => input.pressed.has(key));
}

// Raw keyboard and mouse state. The match samples this once per fixed
// step: `down` is everything currently held, `pressed` only the keys that
// went down since the previous step, and `click` a single mouse press
// waiting to be consumed.

const SWALLOW = new Set([
  'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'tab',
]);

export function createInput(canvas) {
  const input = {
    down: new Set(),
    pressed: new Set(),
    mouse: { x: 640, y: 400, down: false, rightDown: false, movedAt: -99 },
    click: null,
    now: 0,
  };

  // Convert a pointer event into canvas coordinates, whatever size the
  // canvas happens to be displayed at.
  const trackPointer = (event) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    input.mouse.x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    input.mouse.y = ((event.clientY - rect.top) / rect.height) * canvas.height;
    input.mouse.movedAt = input.now;
  };

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (SWALLOW.has(key)) event.preventDefault();
    if (!event.repeat) input.pressed.add(key);
    input.down.add(key);
  });
  window.addEventListener('keyup', (event) => {
    input.down.delete(event.key.toLowerCase());
  });
  // Losing focus must never leave a phantom key held down.
  window.addEventListener('blur', () => {
    input.down.clear();
    input.pressed.clear();
    input.mouse.down = false;
    input.mouse.rightDown = false;
  });

  canvas.addEventListener('mousemove', trackPointer);
  canvas.addEventListener('mousedown', (event) => {
    trackPointer(event);
    if (event.button === 0) input.mouse.down = true;
    if (event.button === 2) input.mouse.rightDown = true;
    input.click = { x: input.mouse.x, y: input.mouse.y, button: event.button };
  });
  window.addEventListener('mouseup', (event) => {
    if (event.button === 0) input.mouse.down = false;
    if (event.button === 2) input.mouse.rightDown = false;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return input;
}

/** The player's movement wish from WASD / arrows, normalised. */
export function moveVector(input) {
  let x = 0;
  let y = 0;
  if (input.down.has('a') || input.down.has('arrowleft')) x -= 1;
  if (input.down.has('d') || input.down.has('arrowright')) x += 1;
  if (input.down.has('w') || input.down.has('arrowup')) y -= 1;
  if (input.down.has('s') || input.down.has('arrowdown')) y += 1;
  const length = Math.hypot(x, y);
  return length > 0 ? { x: x / length, y: y / length } : { x: 0, y: 0 };
}

export const held = (input, ...keys) => keys.some((key) => input.down.has(key));
export const tapped = (input, ...keys) => keys.some((key) => input.pressed.has(key));

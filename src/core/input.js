// Keyboard / mouse input with pointer lock.
export const Input = {
  keys: new Set(),
  pressed: new Set(), // keys pressed this frame
  mouseDX: 0,
  mouseDY: 0,
  mouseDown: [false, false, false],
  clicked: [false, false, false],
  wheel: 0,
  locked: false,
  canvas: null,
  enabled: true,
  init(canvas) {
    this.canvas = canvas;
    addEventListener('keydown', (e) => {
      if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('mousemove', (e) => {
      if (this.locked) {
        this.mouseDX += e.movementX;
        this.mouseDY += e.movementY;
      }
    });
    addEventListener('mousedown', (e) => {
      this.mouseDown[e.button] = true;
      this.clicked[e.button] = true;
    });
    addEventListener('mouseup', (e) => (this.mouseDown[e.button] = false));
    addEventListener('wheel', (e) => (this.wheel += Math.sign(e.deltaY)), { passive: true });
    addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
    });
  },
  lock() {
    if (!this.locked && this.canvas.requestPointerLock) {
      try {
        const p = this.canvas.requestPointerLock();
        if (p && p.catch) p.catch(() => {});
      } catch (e) {}
    }
  },
  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  },
  down(code) {
    return this.enabled && this.keys.has(code);
  },
  hit(code) {
    return this.enabled && this.pressed.has(code);
  },
  endFrame() {
    this.pressed.clear();
    this.mouseDX = this.mouseDY = 0;
    this.clicked[0] = this.clicked[1] = this.clicked[2] = false;
    this.wheel = 0;
  },
};

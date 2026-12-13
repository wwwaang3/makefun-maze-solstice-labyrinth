export class InputController {
  constructor(viewportCanvas, mapCanvas, handlers) {
    this.keys = new Set();
    this.handlers = handlers;
    this.dragging = false;
    this.lastPointerX = 0;

    this.onKeyDown = (ev) => {
      if (ev.repeat) {
        this.keys.add(ev.code);
        return;
      }
      this.keys.add(ev.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(ev.code)) {
        ev.preventDefault();
      }
      if (ev.code === 'Space') this.handlers.onCompass?.();
      else if (ev.code === 'KeyE') this.handlers.onPrism?.();
      else if (ev.code === 'KeyC') this.handlers.onChalk?.();
      else if (ev.code === 'KeyM' || ev.code === 'Escape') this.handlers.onToggleFolio?.(ev.code === 'Escape');
      else if (ev.code === 'KeyR') this.handlers.onRestart?.();
      else if (ev.code === 'KeyN') this.handlers.onNewSeed?.();
    };

    this.onKeyUp = (ev) => {
      this.keys.delete(ev.code);
    };

    this.onBlur = () => {
      this.keys.clear();
      this.dragging = false;
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);

    // Smooth horizontal mouse-drag look + right-click Chalk on 3D canvas.
    viewportCanvas.addEventListener('mousedown', (ev) => {
      if (ev.button === 0) {
        this.dragging = true;
        this.lastPointerX = ev.clientX;
      }
    });
    window.addEventListener('mousemove', (ev) => {
      if (this.dragging) {
        const dx = ev.clientX - this.lastPointerX;
        this.lastPointerX = ev.clientX;
        this.handlers.onMouseLook?.(dx * 0.0045);
      }
    });
    window.addEventListener('mouseup', () => {
      this.dragging = false;
    });
    viewportCanvas.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      this.handlers.onChalk?.();
    });

    // Interactive parchment map hover + click-to-step.
    mapCanvas.addEventListener('mousemove', (ev) => {
      this.handlers.onMapHover?.(ev.clientX, ev.clientY);
    });
    mapCanvas.addEventListener('mouseleave', () => {
      this.handlers.onMapHover?.(null, null);
    });
    mapCanvas.addEventListener('click', (ev) => {
      this.handlers.onMapClick?.(ev.clientX, ev.clientY);
    });
    mapCanvas.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      this.handlers.onChalk?.();
    });
  }

  /** Compute continuous forward/strafe/turn axis values from pressed keys. */
  getAxes() {
    let forward = 0;
    let strafe = 0;
    let turn = 0;
    const shift = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;

    if (shift) {
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) strafe -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) strafe += 1;
    } else {
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) turn -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) turn += 1;
    }

    if (this.keys.has('Comma')) strafe -= 1;
    if (this.keys.has('Period')) strafe += 1;
    return { forward, strafe, turn };
  }
}

// input.js — keyboard + pointer-lock mouse state (from the web-slinger reference).
export class Input {
  constructor(domElement) {
    this.domElement = domElement || null;
    this.keys = new Set();
    this.yaw = Math.PI;
    this.pitch = -0.12;
    this.sensitivity = 0.0023;
    this.locked = false;
    this.rmb = false;
    this.justPressed = new Set();
    this.disposed = false;

    this._onKeyDown = (e) => {
      if (this.disposed || e.repeat || e.target?.closest?.('#pause')) return; // OS auto-repeat would spam jumps/webs
      this.keys.add(e.code);
      this.justPressed.add(e.code);
      if (['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD',
           'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    };
    this._onKeyUp = (e) => {
      if (this.disposed) return;
      this.keys.delete(e.code);
    };
    this._onWindowBlur = () => {
      this.keys.clear();
      this.rmb = false;
    };

    this._onMouseMove = (e) => {
      if (this.disposed || !this.locked) return;
      this.yaw -= e.movementX * this.sensitivity;
      this.pitch -= e.movementY * this.sensitivity;
      this.pitch = Math.max(-1.25, Math.min(1.35, this.pitch));
    };
    this._onMouseDown = (e) => {
      if (this.disposed) return;
      if (e.button === 2) { this.rmb = true; this.justPressed.add('RMB'); }
      if (e.button === 0) this.justPressed.add('LMB');
    };
    this._onMouseUp = (e) => {
      if (e.button === 2) this.rmb = false;
    };
    this._onContextMenu = (e) => e.preventDefault();

    this._onPointerLockChange = () => {
      if (this.disposed) return;
      this.locked = document.pointerLockElement !== null;
      if (!this.locked) this.keys.clear();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('blur', this._onWindowBlur);
    }

    if (this.domElement && typeof this.domElement.addEventListener === 'function') {
      this.domElement.addEventListener('mousemove', this._onMouseMove);
      this.domElement.addEventListener('mousedown', this._onMouseDown);
      this.domElement.addEventListener('mouseup', this._onMouseUp);
      this.domElement.addEventListener('contextmenu', this._onContextMenu);
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('pointerlockchange', this._onPointerLockChange);
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;

    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keyup', this._onKeyUp);
      window.removeEventListener('blur', this._onWindowBlur);
    }

    if (this.domElement && typeof this.domElement.removeEventListener === 'function') {
      this.domElement.removeEventListener('mousemove', this._onMouseMove);
      this.domElement.removeEventListener('mousedown', this._onMouseDown);
      this.domElement.removeEventListener('mouseup', this._onMouseUp);
      this.domElement.removeEventListener('contextmenu', this._onContextMenu);
    }

    if (typeof document !== 'undefined') {
      document.removeEventListener('pointerlockchange', this._onPointerLockChange);
      if (this.domElement && document.pointerLockElement === this.domElement) {
        try {
          if (typeof document.exitPointerLock === 'function') {
            document.exitPointerLock();
          }
        } catch (_) {
          // Ignore pointer lock release errors when document is inactive
        }
      }
    }

    this.keys.clear();
    this.justPressed.clear();
    this.locked = false;
    this.rmb = false;
  }

  unbind() {
    this.dispose();
  }

  down(code) { return this.keys.has(code); }
  pressed(code) { return this.justPressed.has(code); }
  endFrame() { this.justPressed.clear(); }

  // arrow-key look: stands in for the mouse when pointer lock isn't available
  // (no mouse, or the browser/embedding refuses to grant the lock)
  updateLook(dt) {
    const yawSpeed = 1.8, pitchSpeed = 1.2;
    if (this.down('ArrowLeft')) this.yaw += yawSpeed * dt;
    if (this.down('ArrowRight')) this.yaw -= yawSpeed * dt;
    if (this.down('ArrowUp')) this.pitch += pitchSpeed * dt;
    if (this.down('ArrowDown')) this.pitch -= pitchSpeed * dt;
    this.pitch = Math.max(-1.25, Math.min(1.35, this.pitch));
  }

  // camera-relative movement vector from WASD, on the XZ plane
  moveVector(out) {
    let x = 0, z = 0;
    if (this.down('KeyW')) z += 1;
    if (this.down('KeyS')) z -= 1;
    if (this.down('KeyA')) x -= 1;
    if (this.down('KeyD')) x += 1;
    const len = Math.hypot(x, z);
    if (len > 0) { x /= len; z /= len; }
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    out.set(-sin * z + cos * x, 0, -cos * z - sin * x);
    return out;
  }
}

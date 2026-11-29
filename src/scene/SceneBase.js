/**
 * SceneBase.js
 *
 * Standardized lifecycle base class for all Cyberpunk Megapolis SPA environments.
 * Tracks per-scene Three.js objects, AnimationMixers, DOM/window event listeners,
 * Input instances, timers, RAF handles, CSM cascades, EffectComposers, and custom
 * disposables so unmounting a scene guarantees 0 leaked listeners or GPU buffers.
 */

import * as THREE from 'three';
import { SceneDisposer } from './SceneDisposer.js';

export class SceneBase {
  /**
   * @param {string} name Scene identifier (e.g. 'resort', 'beach', 'la', 'city')
   * @param {import('./SceneManager.js').SceneManager|null} [manager=null]
   */
  constructor(name, manager = null) {
    this.name = String(name || 'scene');
    this.manager = manager;
    this.scene = new THREE.Scene();
    this.camera = null;
    this.mixers = [];
    this.eventListeners = [];
    this.disposables = [];
    this.timers = [];
    this.rafIds = new Set();
    this.composer = null;
    this.csm = null;
    this.input = null;
    this.disposeOptions = {};
    this.disposed = false;
  }

  /**
   * Registers an AnimationMixer for automatic stopAllAction + uncacheRoot teardown on dispose.
   * @param {THREE.AnimationMixer} mixer
   * @returns {THREE.AnimationMixer}
   */
  registerMixer(mixer) {
    if (mixer && !this.mixers.includes(mixer)) {
      this.mixers.push(mixer);
    }
    return mixer;
  }

  /**
   * Attaches a DOM/EventTarget listener and records it for guaranteed removal on dispose.
   * @param {EventTarget} target
   * @param {string} event
   * @param {EventListenerOrEventListenerObject} handler
   * @param {boolean|AddEventListenerOptions} [options]
   * @returns {Function} Cleanup function to remove this specific listener early if needed
   */
  registerListener(target, event, handler, options) {
    if (!target || typeof target.addEventListener !== 'function') {
      return () => {};
    }
    target.addEventListener(event, handler, options);
    const record = { target, event, handler, options };
    this.eventListeners.push(record);
    return () => {
      target.removeEventListener(event, handler, options);
      const idx = this.eventListeners.indexOf(record);
      if (idx !== -1) this.eventListeners.splice(idx, 1);
    };
  }

  /**
   * Registers any object with a `.dispose()` method or a cleanup callback `( ) => void`.
   * @template T
   * @param {T} obj
   * @returns {T}
   */
  registerDisposable(obj) {
    if (obj && !this.disposables.includes(obj)) {
      this.disposables.push(obj);
    }
    return obj;
  }

  /**
   * Registers the scene's Input controller instance for automatic unbinding on dispose.
   * @param {import('../../input.js').Input} inputInstance
   * @returns {import('../../input.js').Input}
   */
  registerInput(inputInstance) {
    if (this.input && this.input !== inputInstance) {
      if (typeof this.input.dispose === 'function') {
        this.input.dispose();
      } else if (typeof this.input.unbind === 'function') {
        this.input.unbind();
      }
    }
    this.input = inputInstance;
    return inputInstance;
  }

  /**
   * Schedules a scene-scoped timeout that is automatically cleared if the scene disposes early.
   * @param {Function} fn
   * @param {number} ms
   * @param {...any} args
   * @returns {any} Timer ID
   */
  setTimeout(fn, ms, ...args) {
    if (this.disposed) return null;
    const entry = { type: 'timeout', id: null };
    entry.id = globalThis.setTimeout(() => {
      const idx = this.timers.indexOf(entry);
      if (idx !== -1) this.timers.splice(idx, 1);
      if (!this.disposed && typeof fn === 'function') {
        fn(...args);
      }
    }, ms);
    this.timers.push(entry);
    return entry.id;
  }

  /**
   * Clears a timeout previously scheduled via `this.setTimeout`.
   * @param {any} id
   */
  clearTimeout(id) {
    globalThis.clearTimeout(id);
    this.timers = this.timers.filter((t) => !(t.type === 'timeout' && t.id === id));
  }

  /**
   * Schedules a scene-scoped interval that is automatically cleared on dispose.
   * @param {Function} fn
   * @param {number} ms
   * @param {...any} args
   * @returns {any} Interval ID
   */
  setInterval(fn, ms, ...args) {
    if (this.disposed) return null;
    const entry = { type: 'interval', id: null };
    entry.id = globalThis.setInterval(() => {
      if (this.disposed) {
        globalThis.clearInterval(entry.id);
        return;
      }
      if (typeof fn === 'function') {
        fn(...args);
      }
    }, ms);
    this.timers.push(entry);
    return entry.id;
  }

  /**
   * Clears an interval previously scheduled via `this.setInterval`.
   * @param {any} id
   */
  clearInterval(id) {
    globalThis.clearInterval(id);
    this.timers = this.timers.filter((t) => !(t.type === 'interval' && t.id === id));
  }

  /**
   * Schedules a scene-scoped requestAnimationFrame tracked in `this.rafIds`.
   * @param {FrameRequestCallback} fn
   * @returns {number|null}
   */
  requestAnimationFrame(fn) {
    if (this.disposed || typeof globalThis.requestAnimationFrame !== 'function') {
      return null;
    }
    const id = globalThis.requestAnimationFrame((ts) => {
      this.rafIds.delete(id);
      if (!this.disposed && typeof fn === 'function') {
        fn(ts);
      }
    });
    this.rafIds.add(id);
    return id;
  }

  /**
   * Cancels a tracked animation frame.
   * @param {number} id
   */
  cancelAnimationFrame(id) {
    if (typeof globalThis.cancelAnimationFrame === 'function') {
      globalThis.cancelAnimationFrame(id);
    }
    this.rafIds.delete(id);
  }

  /**
   * Asynchronous scene setup hook invoked by SceneManager during `switchScene`.
   * @param {THREE.WebGLRenderer} _renderer
   * @param {import('../loaders/AssetManager.js').AssetManager} _assetManager
   * @param {Object} [_options]
   */
  async init(_renderer, _assetManager, _options = {}) {
    // Override in subclass
  }

  /**
   * Per-frame simulation & animation update hook.
   * @param {number} _delta Frame delta time in seconds
   * @param {number} _elapsed Total elapsed scene time in seconds
   */
  update(_delta, _elapsed) {
    // Override in subclass
  }

  /**
   * Per-frame render hook. Uses EffectComposer if configured, otherwise direct WebGLRenderer render.
   * @param {THREE.WebGLRenderer} renderer
   * @param {number} delta
   */
  render(renderer, delta) {
    if (this.disposed) return;

    if (this.composer && typeof this.composer.render === 'function') {
      this.composer.render(delta);
    } else if (renderer && this.scene && this.camera) {
      renderer.render(this.scene, this.camera);
    }
  }

  /**
   * Viewport resize hook invoked automatically by SceneManager.
   * @param {number} width
   * @param {number} height
   */
  onResize(width, height) {
    if (this.disposed || width <= 0 || height <= 0) return;

    if (this.camera) {
      if (this.camera.isPerspectiveCamera) {
        this.camera.aspect = width / height;
      }
      if (typeof this.camera.updateProjectionMatrix === 'function') {
        this.camera.updateProjectionMatrix();
      }
    }

    if (this.composer && typeof this.composer.setSize === 'function') {
      this.composer.setSize(width, height);
    }

    if (this.csm && typeof this.csm.updateFrustums === 'function') {
      this.csm.updateFrustums();
    }
  }

  /**
   * Idempotent teardown releasing all timers, RAFs, Input, DOM listeners, AnimationMixers,
   * CSM cascades, registered disposables, scene graph GPU resources, composer render targets,
   * and scene-scoped window globals.
   */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;

    // 1. Clear tracked timeouts and intervals
    for (let i = 0; i < this.timers.length; i++) {
      const entry = this.timers[i];
      if (!entry) continue;
      if (entry.type === 'interval') {
        globalThis.clearInterval(entry.id);
      } else {
        globalThis.clearTimeout(entry.id);
      }
    }
    this.timers = [];

    // 2. Cancel tracked requestAnimationFrame handles
    if (typeof globalThis.cancelAnimationFrame === 'function') {
      for (const rafId of this.rafIds) {
        globalThis.cancelAnimationFrame(rafId);
      }
    }
    this.rafIds.clear();

    // 3. Unbind Input controller listeners
    if (this.input) {
      if (typeof this.input.dispose === 'function') {
        this.input.dispose();
      } else if (typeof this.input.unbind === 'function') {
        this.input.unbind();
      }
      this.input = null;
    }

    // 4. Remove all registered DOM / window / document listeners
    for (let i = 0; i < this.eventListeners.length; i++) {
      const { target, event, handler, options } = this.eventListeners[i];
      if (target && typeof target.removeEventListener === 'function') {
        target.removeEventListener(event, handler, options);
      }
    }
    this.eventListeners = [];

    // 5. Stop and uncache all AnimationMixers
    for (let i = 0; i < this.mixers.length; i++) {
      const mixer = this.mixers[i];
      if (!mixer) continue;
      if (typeof mixer.stopAllAction === 'function') {
        mixer.stopAllAction();
      }
      const root = typeof mixer.getRoot === 'function' ? mixer.getRoot() : null;
      if (root && typeof mixer.uncacheRoot === 'function') {
        mixer.uncacheRoot(root);
      }
    }
    this.mixers = [];

    // 6. Dispose Cascaded Shadow Maps (CSM) if present
    if (this.csm) {
      if (typeof this.csm.dispose === 'function') {
        this.csm.dispose();
      }
      this.csm = null;
    }

    // 7. Dispose registered disposables / cleanup callbacks (LIFO order)
    for (let i = this.disposables.length - 1; i >= 0; i--) {
      const item = this.disposables[i];
      if (!item) continue;
      try {
        if (typeof item === 'function') {
          item();
        } else if (typeof item.dispose === 'function') {
          item.dispose();
        }
      } catch (err) {
        console.warn(`[SceneBase:${this.name}] Disposable cleanup warning:`, err);
      }
    }
    this.disposables = [];

    // 8. Recursively dispose Three.js scene graph & EffectComposer targets
    SceneDisposer.disposeScene(this.scene, this.composer, this.disposeOptions);
    this.composer = null;
    this.camera = null;

    // 9. Clean up scene-scoped window globals
    if (typeof window !== 'undefined') {
      const key = '__' + this.name.toLowerCase();
      if (key in window) {
        delete window[key];
      }
      if ('__activeScene' in window) {
        delete window.__activeScene;
      }
    }
  }
}

export default SceneBase;

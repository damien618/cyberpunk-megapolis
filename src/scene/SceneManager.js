/**
 * SceneManager.js
 *
 * Centralized SPA Engine Shell & Persistent Renderer Lifecycle Manager for Cyberpunk Megapolis.
 *
 * Architectural Guarantees:
 *   1. Owns a SINGLE persistent THREE.WebGLRenderer & HTMLCanvasElement across all scene hops.
 *   2. Intercepts and neutralizes accidental `renderer.dispose()` / `renderer.forceContextLoss()`
 *      calls from legacy scene teardown routines (converting them into safe `renderLists.dispose()`
 *      flushes) unless `destroyEngine()` is explicitly invoked.
 *   3. Supports both `SceneBase` subclasses and legacy module/adapter factory functions.
 *   4. Coordinates RAF loop cancellation, deterministic scene disposal, AssetManager loader warmup,
 *      HTML5 History API (`pushState` + `popstate`), viewport resizing, and GPU memory telemetry.
 */

import * as THREE from 'three';
import { AssetManager, initAssetLoaders } from '../loaders/AssetManager.js';
import { SceneBase } from './SceneBase.js';
import { SceneDisposer } from './SceneDisposer.js';

const DEFAULT_WORLD_TITLES = {
  menu: 'Cyberpunk Megapolis — Web-Swing Edition',
  city: 'Cyberpunk Megapolis — Web-Swing Edition',
  la: 'Cyberpunk Megapolis — Villa LA',
  zoo: 'Cyberpunk Megapolis — A Trip to the Zoo',
  airport: 'Cyberpunk Megapolis — Heading to the Airport',
  shinto: 'Cyberpunk Megapolis — Visit to a Shinto shrine (Japan)',
  beach: 'Cyberpunk Megapolis — Aller à la plage de L.A.',
  cruise: 'Cyberpunk Megapolis — Croisière de luxe',
  resort: 'Cyberpunk Megapolis — Village touristique polynésien',
  jungle: 'Cyberpunk Megapolis — Promenade tropicale — la cascade',
};

let activeManagerInstance = null;

function isSceneBaseSubclass(fn) {
  if (typeof fn !== 'function') return false;
  return Boolean(fn.prototype && (fn.prototype instanceof SceneBase || fn === SceneBase));
}

function normalizeConstructorOptions(arg1, arg2) {
  if (typeof HTMLElement !== 'undefined' && arg1 instanceof HTMLElement) {
    const base = arg2 && typeof arg2 === 'object' ? { ...arg2 } : {};
    if (typeof HTMLCanvasElement !== 'undefined' && arg1 instanceof HTMLCanvasElement) {
      base.canvas = arg1;
    } else {
      base.container = arg1;
    }
    return base;
  }
  return arg1 && typeof arg1 === 'object' ? { ...arg1 } : {};
}

export class SceneManager {
  /**
   * @param {Object|HTMLElement} [optionsOrElement={}]
   * @param {Object} [maybeOptions]
   */
  constructor(optionsOrElement = {}, maybeOptions = undefined) {
    const options = normalizeConstructorOptions(optionsOrElement, maybeOptions);

    this.options = options;
    this.registry = new Map(); // id -> { factory, meta }
    this.currentScene = null;
    this.currentSceneId = null;
    this.defaultSceneId = options.defaultSceneId || 'menu';
    this.enableHistory = options.enableHistory !== false;
    this.maxDelta = options.maxDelta ?? 0.1;

    this._rafId = null;
    this._loopRunning = false;
    this._clock = new THREE.Clock(false);
    this._elapsedTime = 0;
    this._transitionPromise = Promise.resolve();
    this._destroyingEngine = false;
    this._destroyed = false;
    this.blockedDisposeCalls = 0;
    this.hopCount = 0;

    // Resolve container & canvas
    this.container =
      options.container ||
      (typeof document !== 'undefined' ? document.body : null);

    let canvas = options.canvas || null;
    if (!canvas && typeof document !== 'undefined') {
      canvas = document.createElement('canvas');
      canvas.dataset.engineCanvas = 'persistent';
      if (this.container && !canvas.parentNode) {
        this.container.appendChild(canvas);
      }
    } else if (canvas && this.container && !canvas.parentNode && options.appendCanvas !== false) {
      this.container.appendChild(canvas);
    }

    this.width =
      options.width ||
      (options.fitContainer && this.container?.clientWidth) ||
      (typeof window !== 'undefined' ? window.innerWidth : 1280) ||
      1280;
    this.height =
      options.height ||
      (options.fitContainer && this.container?.clientHeight) ||
      (typeof window !== 'undefined' ? window.innerHeight : 720) ||
      720;

    // Create or adopt the SINGLE persistent WebGLRenderer
    this.renderer =
      options.renderer ||
      new THREE.WebGLRenderer({
        canvas: canvas || undefined,
        powerPreference: 'high-performance',
        antialias: options.antialias !== false,
        stencil: false,
        depth: true,
        logarithmicDepthBuffer: false,
      });

    this.canvas = this.renderer.domElement;
    this.assetManager = AssetManager;

    this._applyBaselineRendererConfig();
    this.renderer.setSize(this.width, this.height, options.updateStyle !== false);

    // CRITICAL GUARD: Intercept accidental renderer.dispose() / forceContextLoss() from legacy scenes
    this._installRendererDisposeGuard();

    // Pre-initialize shared Draco / KTX2 / Meshopt loader pool against persistent renderer
    initAssetLoaders(this.renderer);

    // Bind unified frame loop, resize, and SPA history popstate handlers
    this._onAnimationFrame = (timestamp) => this._tickLoop(timestamp);
    this._onWindowResize = () => {
      if (this._destroyed) return;
      const w =
        (this.options.fitContainer && this.container?.clientWidth) ||
        (typeof window !== 'undefined' ? window.innerWidth : this.width) ||
        this.width;
      const h =
        (this.options.fitContainer && this.container?.clientHeight) ||
        (typeof window !== 'undefined' ? window.innerHeight : this.height) ||
        this.height;
      this.resize(w, h);
    };
    this._onPopState = (event) => {
      if (this._destroyed || !this.enableHistory) return;
      const stateId = event?.state?.sceneId;
      const queryId =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('map')
          : null;
      const targetId = stateId || queryId || this.defaultSceneId;
      if (targetId && this.registry.has(targetId) && targetId !== this.currentSceneId) {
        this.switchScene(targetId, { updateHistory: false }).catch((err) => {
          console.error(`[SceneManager] popstate navigation to "${targetId}" failed:`, err);
        });
      }
    };

    if (typeof window !== 'undefined') {
      if (options.autoResize !== false) {
        window.addEventListener('resize', this._onWindowResize);
      }
      if (this.enableHistory) {
        window.addEventListener('popstate', this._onPopState);
      }
    }

    activeManagerInstance = this;
  }

  /**
   * Returns the shared singleton SceneManager, creating one if none exists.
   * @param {Object} [options]
   * @returns {SceneManager}
   */
  static getInstance(options = {}) {
    if (!activeManagerInstance || activeManagerInstance._destroyed) {
      activeManagerInstance = new SceneManager(options);
    }
    return activeManagerInstance;
  }

  /**
   * Explicitly destroys the persistent WebGLRenderer and releases worker pools.
   * This is the ONLY sanctioned path allowed to invoke the underlying `renderer.dispose()`.
   * @param {SceneManager} [instance=activeManagerInstance]
   */
  static async destroyEngine(instance = activeManagerInstance) {
    if (instance && typeof instance.destroyEngine === 'function') {
      await instance.destroyEngine();
    }
  }

  /**
   * Applies standardized Stage A WebGL 2 renderer settings.
   * @private
   */
  _applyBaselineRendererConfig() {
    const dpr =
      this.options.pixelRatio ??
      Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = this.options.toneMapping ?? THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = this.options.toneMappingExposure ?? 1.0;
    this.renderer.shadowMap.enabled = this.options.shadowMapEnabled !== false;
    this.renderer.shadowMap.type = this.options.shadowMapType ?? THREE.PCFSoftShadowMap;
    this.renderer.autoClear = true;
  }

  /**
   * Wraps `renderer.dispose` and `renderer.forceContextLoss` so legacy scene teardown routines
   * (such as `main-RESORT.js`) flush render lists instead of destroying the shared WebGL context.
   * @private
   */
  _installRendererDisposeGuard() {
    if (this.renderer.__sceneManagerGuarded) return;

    const rawDispose = this.renderer.dispose.bind(this.renderer);
    const rawForceContextLoss =
      typeof this.renderer.forceContextLoss === 'function'
        ? this.renderer.forceContextLoss.bind(this.renderer)
        : null;

    this.renderer.__rawDispose = rawDispose;
    this.renderer.__rawForceContextLoss = rawForceContextLoss;
    this.renderer.__sceneManagerGuarded = true;

    this.renderer.dispose = () => {
      if (this._destroyingEngine) {
        return rawDispose();
      }
      this.blockedDisposeCalls++;
      this.renderer.renderLists?.dispose?.();
    };

    if (rawForceContextLoss) {
      this.renderer.forceContextLoss = () => {
        if (this._destroyingEngine) {
          return rawForceContextLoss();
        }
        this.blockedDisposeCalls++;
      };
    }
  }

  /**
   * Registers a SceneBase subclass or async/sync scene factory/adapter under `id`.
   *
   * @param {string} id Scene route identifier (e.g. 'resort', 'beach', 'la')
   * @param {typeof SceneBase | Function} factory SceneBase class or `(manager, opts) => SceneBase | Object`
   * @param {Object} [meta={}] Optional metadata (e.g. `{ title, engine }`)
   * @returns {this}
   */
  registerScene(id, factory, meta = {}) {
    if (!id || typeof id !== 'string') {
      throw new Error('[SceneManager] registerScene requires a non-empty string id');
    }
    if (typeof factory !== 'function' && (!factory || typeof factory !== 'object')) {
      throw new Error(`[SceneManager] registerScene("${id}") requires a SceneBase class or factory function`);
    }
    this.registry.set(id, { factory, meta });
    return this;
  }

  /**
   * Checks whether a scene id is registered.
   * @param {string} id
   * @returns {boolean}
   */
  hasScene(id) {
    return this.registry.has(id);
  }

  /**
   * Unregisters a scene id.
   * @param {string} id
   * @returns {boolean}
   */
  unregisterScene(id) {
    return this.registry.delete(id);
  }

  /**
   * Lists all registered scene identifiers.
   * @returns {string[]}
   */
  getRegisteredScenes() {
    return Array.from(this.registry.keys());
  }

  /**
   * Instantiates a registered SceneBase subclass or legacy module adapter.
   * @private
   */
  async _instantiateScene(entry, id, options) {
    const { factory } = entry;
    let instance = null;

    if (isSceneBaseSubclass(factory)) {
      instance = new factory(id, this);
    } else if (typeof factory === 'function') {
      const result = await factory(this, options);
      // Unwrap dynamic ES module namespace if `() => import(...)` was registered
      if (result && typeof result === 'object' && !result.isSceneBase && !(result instanceof SceneBase)) {
        if (isSceneBaseSubclass(result.default)) {
          instance = new result.default(id, this);
        } else if (typeof result.default === 'function') {
          instance = await result.default(this, options);
        } else if (typeof result.createScene === 'function') {
          instance = await result.createScene(this, options);
        } else {
          instance = result;
        }
      } else {
        instance = result;
      }
    } else if (factory && typeof factory === 'object') {
      instance = factory;
    }

    if (!instance) {
      throw new Error(`[SceneManager] Scene factory for "${id}" returned null/undefined`);
    }

    // Wrap plain legacy adapter objects in a lightweight SceneBase proxy if needed
    if (!(instance instanceof SceneBase)) {
      return this._wrapLegacyAdapter(id, instance);
    }

    instance.manager = this;
    if (!instance.name) instance.name = id;
    return instance;
  }

  /**
   * Adapts a legacy `{ scene, camera, composer, init, update, render, onResize, dispose }` object
   * to the full `SceneBase` lifecycle contract.
   * @private
   */
  _wrapLegacyAdapter(id, legacyObj) {
    const wrapper = new SceneBase(id, this);
    if (legacyObj.scene) wrapper.scene = legacyObj.scene;
    if (legacyObj.camera) wrapper.camera = legacyObj.camera;
    if (legacyObj.composer) wrapper.composer = legacyObj.composer;
    if (legacyObj.csm) wrapper.csm = legacyObj.csm;
    if (legacyObj.input) wrapper.registerInput(legacyObj.input);

    wrapper.init = async (renderer, assetManager, opts) => {
      if (typeof legacyObj.init === 'function') {
        await legacyObj.init(renderer, assetManager, opts);
      }
      if (legacyObj.scene) wrapper.scene = legacyObj.scene;
      if (legacyObj.camera) wrapper.camera = legacyObj.camera;
      if (legacyObj.composer) wrapper.composer = legacyObj.composer;
      if (legacyObj.csm) wrapper.csm = legacyObj.csm;
      if (legacyObj.input) wrapper.registerInput(legacyObj.input);
    };

    wrapper.update = (delta, elapsed) => {
      if (typeof legacyObj.update === 'function') {
        legacyObj.update(delta, elapsed);
      }
    };

    if (typeof legacyObj.render === 'function') {
      wrapper.render = (renderer, delta) => {
        if (!wrapper.disposed) legacyObj.render(renderer, delta);
      };
    }

    if (typeof legacyObj.onResize === 'function') {
      const baseResize = SceneBase.prototype.onResize.bind(wrapper);
      wrapper.onResize = (w, h) => {
        baseResize(w, h);
        legacyObj.onResize(w, h);
      };
    }

    if (typeof legacyObj.dispose === 'function') {
      wrapper.registerDisposable(() => legacyObj.dispose());
    }

    wrapper.legacyAdapter = legacyObj;
    return wrapper;
  }

  /**
   * Switches in-memory to the target scene `id` while preserving the single WebGLRenderer context.
   *
   * @param {string} id Target registered scene id
   * @param {Object} [options={}]
   * @param {boolean} [options.updateHistory=true] Whether to pushState to browser history
   * @param {boolean} [options.replaceHistory=false] Use replaceState instead of pushState
   * @param {boolean} [options.clearTextureCache=true] Clear AssetManager transient URL cache on unmount
   * @param {boolean} [options.renderInitialFrame=true] Render 1 immediate frame upon mounting
   * @param {boolean} [options.autoStartLoop=true] Automatically start the unified RAF loop
   * @returns {Promise<SceneBase>} The newly mounted scene instance
   */
  switchScene(id, options = {}) {
    const runSwitch = async () => {
      if (this._destroyed) {
        throw new Error('[SceneManager] Cannot switchScene after destroyEngine()');
      }
      if (!this.registry.has(id)) {
        throw new Error(`[SceneManager] Unknown scene id "${id}". Registered: [${this.getRegisteredScenes().join(', ')}]`);
      }

      const entry = this.registry.get(id);

      // 1. Cancel active RAF animation loop before touching GPU resources
      this.stopLoop();

      // 2. Dispose previous scene completely (listeners, Input, mixers, CSM, scene graph, composer)
      if (this.currentScene) {
        const prev = this.currentScene;
        this.currentScene = null;
        this.currentSceneId = null;

        await prev.dispose();

        // Safety net if a custom override skipped SceneDisposer
        if (prev.scene && prev.scene.children && prev.scene.children.length > 0) {
          SceneDisposer.disposeScene(prev.scene, prev.composer, prev.disposeOptions);
        }
      }

      // 3. Flush renderer transient render lists & reset per-scene state WITHOUT disposing WebGL context
      this.renderer.setRenderTarget(null);
      this.renderer.renderLists.dispose();

      if (options.clearTextureCache !== false) {
        AssetManager.clearCache(false);
      }

      this._applyBaselineRendererConfig();
      this.renderer.info.reset();

      // 4. Synchronize document mode dataset & HTML5 History API
      this._syncDocumentAndHistory(id, entry.meta, options);

      // 5. Ensure shared Draco / KTX2 / Meshopt loaders are bound to our persistent renderer
      initAssetLoaders(this.renderer);

      // 6. Instantiate & initialize the incoming scene
      const nextScene = await this._instantiateScene(entry, id, options);
      if (typeof window !== 'undefined') {
        window.__activeScene = nextScene;
      }

      await nextScene.init(this.renderer, AssetManager, options);
      nextScene.onResize?.(this.width, this.height);

      this.currentScene = nextScene;
      this.currentSceneId = id;
      this._elapsedTime = 0;
      this.hopCount++;

      // 7. Render immediate initial frame (uploads GPU buffers/textures deterministically & avoids blank flash)
      if (options.renderInitialFrame !== false) {
        this.renderer.info.reset();
        this._renderSingleFrame(0);
      }

      // 8. Start unified RAF loop
      if (options.autoStartLoop !== false) {
        this.startLoop();
      }

      return nextScene;
    };

    // Serialize scene switches so concurrent requests never interleave teardowns
    const nextTransition = this._transitionPromise.then(runSwitch, runSwitch);
    this._transitionPromise = nextTransition.catch(() => {});
    return nextTransition;
  }

  /**
   * Updates `document.documentElement.dataset.mode` and browser History state.
   * @private
   */
  _syncDocumentAndHistory(id, meta = {}, options = {}) {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.dataset.mode = id;
      document.documentElement.dataset.engine =
        meta.engine || (id === 'menu' ? 'menu' : 'world');
      const title = meta.title || DEFAULT_WORLD_TITLES[id];
      if (title) {
        document.title = title;
      }
    }

    if (
      options.updateHistory !== false &&
      this.enableHistory &&
      typeof window !== 'undefined' &&
      typeof history !== 'undefined' &&
      typeof history.pushState === 'function'
    ) {
      try {
        const url = new URL(window.location.href);
        if (id === 'menu') {
          url.searchParams.delete('map');
        } else {
          url.searchParams.set('map', id);
        }
        const statePayload = { sceneId: id };
        if (options.replaceHistory === true) {
          history.replaceState(statePayload, '', url.toString());
        } else if (history.state?.sceneId !== id) {
          history.pushState(statePayload, '', url.toString());
        }
      } catch (_) {
        // Ignore SecurityError in opaque / file:// origins
      }
    }
  }

  /**
   * Executes a single update + render tick for the active scene.
   * @param {number} delta
   * @private
   */
  _renderSingleFrame(delta) {
    const active = this.currentScene;
    if (!active || active.disposed || this._destroyed) return;

    this._elapsedTime += delta;
    active.update?.(delta, this._elapsedTime);

    if (active.disposed || this.currentScene !== active) return;

    if (typeof active.render === 'function') {
      active.render(this.renderer, delta);
    } else if (active.composer && typeof active.composer.render === 'function') {
      active.composer.render(delta);
    } else if (active.scene && active.camera) {
      this.renderer.render(active.scene, active.camera);
    }

    if (active.input && typeof active.input.endFrame === 'function') {
      active.input.endFrame();
    }
  }

  /**
   * Internal requestAnimationFrame callback.
   * @private
   */
  _tickLoop() {
    if (!this._loopRunning || this._destroyed) return;

    if (typeof globalThis.requestAnimationFrame === 'function') {
      this._rafId = globalThis.requestAnimationFrame(this._onAnimationFrame);
    }

    const rawDelta = this._clock.getDelta();
    const delta = Math.min(Math.max(rawDelta, 0), this.maxDelta);
    this._renderSingleFrame(delta);
  }

  /**
   * Explicitly renders a single frame of the active scene.
   * @param {number} [delta=0.016]
   */
  render(delta = 0.016) {
    this._renderSingleFrame(delta);
  }

  /**
   * Starts the unified animation loop if not already running.
   */
  startLoop() {
    if (this._loopRunning || this._destroyed) return;
    this._loopRunning = true;
    this._clock.start();
    this._clock.getDelta(); // Reset initial delta spike
    if (typeof globalThis.requestAnimationFrame === 'function') {
      this._rafId = globalThis.requestAnimationFrame(this._onAnimationFrame);
    }
  }

  /**
   * Cancels the active requestAnimationFrame loop.
   */
  stopLoop() {
    this._loopRunning = false;
    this._clock.stop();
    if (this._rafId !== null) {
      if (typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(this._rafId);
      }
      this._rafId = null;
    }
  }

  /**
   * Resizes the persistent renderer and notifies the active scene.
   * @param {number} width
   * @param {number} height
   */
  resize(width, height) {
    if (this._destroyed || width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;

    const maxDpr =
      this.options.pixelRatio ??
      Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
    const currentDpr = this.renderer.getPixelRatio?.() || maxDpr;
    const dpr = this.options.pixelRatio !== undefined
      ? maxDpr
      : Math.min(currentDpr, maxDpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, this.options.updateStyle !== false);

    if (this.currentScene && !this.currentScene.disposed) {
      this.currentScene.onResize?.(width, height);
    }
  }

  /**
   * Captures live WebGLRenderer memory and draw-call telemetry.
   * @returns {{ geometries: number, textures: number, programs: number, calls: number, triangles: number }}
   */
  getMemorySnapshot() {
    const info = this.renderer.info;
    return {
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length || 0,
      calls: info.render.calls,
      triangles: info.render.triangles,
    };
  }

  /**
   * Permanently tears down the entire engine shell, active scene, loader workers,
   * and WebGLRenderer context. Only call on full application shutdown.
   */
  async destroyEngine() {
    if (this._destroyed) return;
    this._destroyed = true;

    this.stopLoop();

    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this._onWindowResize);
      window.removeEventListener('popstate', this._onPopState);
    }

    if (this.currentScene) {
      const prev = this.currentScene;
      this.currentScene = null;
      this.currentSceneId = null;
      await prev.dispose();
    }

    this.renderer.renderLists?.dispose?.();
    AssetManager.disposeAssetLoaders();

    this._destroyingEngine = true;
    try {
      this.renderer.dispose();
    } finally {
      this._destroyingEngine = false;
    }

    if (activeManagerInstance === this) {
      activeManagerInstance = null;
    }
  }
}

export function getSharedSceneManager(options = {}) {
  return SceneManager.getInstance(options);
}

export default SceneManager;

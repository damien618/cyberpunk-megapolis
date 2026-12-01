/**
 * WorldLifecycleAdapter.js
 *
 * Unified SPA World Lifecycle & Navigation Adapter for Cyberpunk Megapolis.
 * Bridges top-level scene modules (`main.js` and `main-*.js`) onto a single
 * persistent `SceneManager` / `THREE.WebGLRenderer` context with automatic
 * scope tracking of RAF loops, timers, DOM/window/document listeners, mixers,
 * CSM cascades, post-processing pipelines, and GPU scene resources.
 */

import * as THREE from 'three';
import { getSharedSceneManager } from './SceneManager.js';
import { SceneDisposer } from './SceneDisposer.js';
import { initAssetLoaders } from '../loaders/AssetManager.js';

const ROOT_BASE_URL = new URL('../../', import.meta.url);

const WORLD_ROUTES = Object.freeze({
  menu: {
    engine: 'menu',
    title: 'Cyberpunk Megapolis — Web-Swing Edition',
    entry: 'main.js',
  },
  city: {
    engine: 'menu',
    title: 'Cyberpunk Megapolis — Web-Swing Edition',
    entry: 'main.js',
  },
  la: {
    engine: 'world',
    title: 'Cyberpunk Megapolis — Villa LA',
    entry: 'main-LA.js',
  },
  zoo: {
    engine: 'world',
    title: 'Cyberpunk Megapolis — A Trip to the Zoo',
    entry: 'main-ZOO.js',
  },
  airport: {
    engine: 'world',
    title: 'Cyberpunk Megapolis — Heading to the Airport',
    entry: 'main-AIRPORT.js',
  },
  shinto: {
    engine: 'world',
    title: 'Cyberpunk Megapolis — Visit to a Shinto shrine (Japan)',
    entry: 'main-SHINTO.js',
  },
  beach: {
    engine: 'world',
    title: 'Cyberpunk Megapolis — Aller à la plage de L.A.',
    entry: 'main-BEACH.js',
  },
  cruise: {
    engine: 'world',
    title: 'Cyberpunk Megapolis — Croisière de luxe',
    entry: 'main-CRUISE.js',
  },
  resort: {
    engine: 'world',
    title: 'Cyberpunk Megapolis — Village touristique polynésien',
    entry: 'main-RESORT.js',
  },
  jungle: {
    engine: 'world',
    title: 'Cyberpunk Megapolis — Promenade tropicale — la cascade',
    entry: 'main-JUNGLE.js',
  },
});

const DEFAULT_START_BTN_LABELS = Object.freeze({
  '.brief-la': 'Entrer dans la villa',
  '.brief-zoo': 'Entrer dans le zoo',
  '.brief-airport': "Entrer dans l'aéroport",
  '.brief-shinto': 'Entrer dans le temple',
  '.brief-beach': 'Descendre à la plage',
  '.brief-cruise': 'Embarquer',
  '.brief-jungle': "Débarquer sur l'île",
  '.brief-resort': 'Explorer le village',
});

const PROMPT_OVERLAY_IDS = Object.freeze([
  'prompt',
  'furniturePrompt',
  'liePromptGroup',
  'kneelPromptGroup',
  'travelPromptGroup',
  'planePromptGroup',
  'cruisePromptGroup',
  'cabinPromptGroup',
  'islandPromptGroup',
  'tenderPromptGroup',
  'operaPromptGroup',
  'slotPromptGroup',
  'slotGameOverlay',
  'slotReplayGroup',
]);

const STALE_START_GLOBALS = Object.freeze([
  '__startAirport',
  '__startVilla',
  '__startZoo',
  '__startShinto',
  '__startBeach',
  '__startCruise',
  '__startResort',
  '__startJungle',
  '__startGame',
  '__showMenu',
]);

const STALE_WORLD_HANDLES = Object.freeze([
  '__airport',
  '__villa',
  '__zoo',
  '__shinto',
  '__beach',
  '__beachTime',
  '__beachTimeError',
  '__cruise',
  '__cruiseTime',
  '__cruiseTimeError',
  '__cruiseClap',
  '__cruiseBallroomAudio',
  '__resort',
  '__jungle',
  '__jungleTime',
  '__city',
  '__laDebug',
  '__nightModeError',
]);

const trackedGpuGeometries = new Set();

let interceptorsInstalled = false;
let popstateInstalled = false;
let scopeSuspended = false;
let activeScope = null;
let importSequence = 0;
let navigationQueue = Promise.resolve();

let rawWindowAdd = null;
let rawWindowRemove = null;
let rawDocAdd = null;
let rawDocRemove = null;
let rawElemAdd = null;
let rawElemRemove = null;
let rawBodyAppendChild = null;
let rawBodyAppend = null;
let rawRAF = null;
let rawCancelRAF = null;
let rawSetTimeout = null;
let rawClearTimeout = null;
let rawSetInterval = null;
let rawClearInterval = null;

function withUntrackedScope(fn) {
  const prev = scopeSuspended;
  scopeSuspended = true;
  try {
    return fn();
  } finally {
    scopeSuspended = prev;
  }
}

function captureOptionBool(options) {
  if (typeof options === 'boolean') return options;
  if (options && typeof options === 'object') return Boolean(options.capture);
  return false;
}

function removeMatchingListenerRecord(list, target, type, listener, options) {
  const cap = captureOptionBool(options);
  for (let i = list.length - 1; i >= 0; i--) {
    const rec = list[i];
    if (
      rec.target === target &&
      rec.type === type &&
      rec.listener === listener &&
      captureOptionBool(rec.options) === cap
    ) {
      list.splice(i, 1);
      return;
    }
  }
}

function installScopeInterceptors() {
  if (interceptorsInstalled || typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  interceptorsInstalled = true;

  rawWindowAdd = window.addEventListener.bind(window);
  rawWindowRemove = window.removeEventListener.bind(window);
  rawDocAdd = document.addEventListener.bind(document);
  rawDocRemove = document.removeEventListener.bind(document);
  rawElemAdd = typeof Element !== 'undefined' ? Element.prototype.addEventListener : null;
  rawElemRemove = typeof Element !== 'undefined' ? Element.prototype.removeEventListener : null;

  rawRAF = window.requestAnimationFrame.bind(window);
  rawCancelRAF = window.cancelAnimationFrame.bind(window);
  rawSetTimeout = window.setTimeout.bind(window);
  rawClearTimeout = window.clearTimeout.bind(window);
  rawSetInterval = window.setInterval.bind(window);
  rawClearInterval = window.clearInterval.bind(window);

  // Track every BufferGeometry registered in WebGLGeometries (which calls geometry.addEventListener('dispose', ...))
  // so offscreen PMREM, FullScreenQuad, RoomEnvironment, and detached batch/merge source geometries are 100% freed on SPA teardown.
  const rawGeoAddListener = THREE.BufferGeometry.prototype.addEventListener;
  if (typeof rawGeoAddListener === 'function' && !THREE.BufferGeometry.prototype.__spaGeoTracked) {
    THREE.BufferGeometry.prototype.addEventListener = function trackedGeoAddEventListener(type, listener) {
      if (type === 'dispose' && this && this.isBufferGeometry && !this.userData?.persistent) {
        if (!trackedGpuGeometries.has(this)) {
          trackedGpuGeometries.add(this);
          if (!this.__spaDisposeHooked) {
            this.__spaDisposeHooked = true;
            rawGeoAddListener.call(this, 'dispose', () => {
              trackedGpuGeometries.delete(this);
            });
          }
        }
      }
      return rawGeoAddListener.call(this, type, listener);
    };
    THREE.BufferGeometry.prototype.__spaGeoTracked = true;
  }

  window.addEventListener = function trackedWindowAddEventListener(type, listener, options) {
    if (activeScope && !scopeSuspended && !activeScope.disposed && listener) {
      activeScope.listeners.push({
        target: window,
        remove: rawWindowRemove,
        type,
        listener,
        options,
      });
    }
    return rawWindowAdd(type, listener, options);
  };

  window.removeEventListener = function trackedWindowRemoveEventListener(type, listener, options) {
    if (activeScope && listener) {
      removeMatchingListenerRecord(activeScope.listeners, window, type, listener, options);
    }
    return rawWindowRemove(type, listener, options);
  };

  document.addEventListener = function trackedDocAddEventListener(type, listener, options) {
    if (activeScope && !scopeSuspended && !activeScope.disposed && listener) {
      activeScope.listeners.push({
        target: document,
        remove: rawDocRemove,
        type,
        listener,
        options,
      });
    }
    return rawDocAdd(type, listener, options);
  };

  document.removeEventListener = function trackedDocRemoveEventListener(type, listener, options) {
    if (activeScope && listener) {
      removeMatchingListenerRecord(activeScope.listeners, document, type, listener, options);
    }
    return rawDocRemove(type, listener, options);
  };

  if (rawElemAdd && rawElemRemove) {
    Element.prototype.addEventListener = function trackedElementAddEventListener(type, listener, options) {
      if (
        activeScope &&
        !scopeSuspended &&
        !activeScope.disposed &&
        listener &&
        (this.isConnected || this.tagName === 'CANVAS')
      ) {
        const elem = this;
        activeScope.listeners.push({
          target: elem,
          remove: (t, l, o) => rawElemRemove.call(elem, t, l, o),
          type,
          listener,
          options,
        });
      }
      return rawElemAdd.call(this, type, listener, options);
    };

    Element.prototype.removeEventListener = function trackedElementRemoveEventListener(type, listener, options) {
      if (activeScope && listener) {
        removeMatchingListenerRecord(activeScope.listeners, this, type, listener, options);
      }
      return rawElemRemove.call(this, type, listener, options);
    };
  }

  if (document.body) {
    rawBodyAppendChild = document.body.appendChild.bind(document.body);
    document.body.appendChild = function trackedBodyAppendChild(node) {
      const res = rawBodyAppendChild(node);
      if (
        activeScope &&
        !scopeSuspended &&
        !activeScope.disposed &&
        typeof Element !== 'undefined' &&
        node instanceof Element &&
        node.id !== 'app' &&
        node.dataset?.engineCanvas !== 'persistent' &&
        node !== window.__sceneManager?.canvas
      ) {
        activeScope.bodyNodes.add(node);
      }
      return res;
    };

    if (typeof document.body.append === 'function') {
      rawBodyAppend = document.body.append.bind(document.body);
      document.body.append = function trackedBodyAppend(...nodes) {
        const res = rawBodyAppend(...nodes);
        if (activeScope && !scopeSuspended && !activeScope.disposed && typeof Element !== 'undefined') {
          for (const node of nodes) {
            if (
              node instanceof Element &&
              node.id !== 'app' &&
              node.dataset?.engineCanvas !== 'persistent' &&
              node !== window.__sceneManager?.canvas
            ) {
              activeScope.bodyNodes.add(node);
            }
          }
        }
        return res;
      };
    }
  }

  window.requestAnimationFrame = function trackedRequestAnimationFrame(callback) {
    const scope = activeScope;
    if (!scope || scopeSuspended || typeof callback !== 'function') {
      return rawRAF(callback);
    }
    if (scope.disposed) {
      return 0;
    }
    let rafId = 0;
    rafId = rawRAF((timestamp) => {
      scope.rafIds.delete(rafId);
      if (scope.disposed) return;
      callback(timestamp);
    });
    scope.rafIds.add(rafId);
    return rafId;
  };

  window.cancelAnimationFrame = function trackedCancelAnimationFrame(rafId) {
    if (activeScope) {
      activeScope.rafIds.delete(rafId);
    }
    return rawCancelRAF(rafId);
  };

  window.setTimeout = function trackedSetTimeout(handler, timeout, ...args) {
    const scope = activeScope;
    if (!scope || scopeSuspended || typeof handler !== 'function') {
      return rawSetTimeout(handler, timeout, ...args);
    }
    if (scope.disposed) {
      return 0;
    }
    let timerId = null;
    timerId = rawSetTimeout(() => {
      scope.timeouts.delete(timerId);
      if (scope.disposed) return;
      handler(...args);
    }, timeout);
    scope.timeouts.add(timerId);
    return timerId;
  };

  window.clearTimeout = function trackedClearTimeout(timerId) {
    if (activeScope) {
      activeScope.timeouts.delete(timerId);
    }
    return rawClearTimeout(timerId);
  };

  window.setInterval = function trackedSetInterval(handler, timeout, ...args) {
    const scope = activeScope;
    if (!scope || scopeSuspended || typeof handler !== 'function') {
      return rawSetInterval(handler, timeout, ...args);
    }
    if (scope.disposed) {
      return 0;
    }
    let intervalId = null;
    intervalId = rawSetInterval(() => {
      if (scope.disposed) {
        rawClearInterval(intervalId);
        scope.intervals.delete(intervalId);
        return;
      }
      handler(...args);
    }, timeout);
    scope.intervals.add(intervalId);
    return intervalId;
  };

  window.clearInterval = function trackedClearInterval(intervalId) {
    if (activeScope) {
      activeScope.intervals.delete(intervalId);
    }
    return rawClearInterval(intervalId);
  };
}

function ensurePopstateBound() {
  if (popstateInstalled || typeof window === 'undefined') return;
  installScopeInterceptors();
  popstateInstalled = true;
  rawWindowAdd('popstate', () => {
    navigateToWorld(window.location.pathname + window.location.search, {
      skipHistory: true,
    }).catch((err) => {
      console.error('[WorldLifecycleAdapter] popstate navigation failed:', err);
    });
  });
}

function createWorldScope(worldHint = 'world', awaitingRenderer = false) {
  installScopeInterceptors();
  return {
    worldHint,
    awaitingRenderer,
    disposed: false,
    rafIds: new Set(),
    timeouts: new Set(),
    intervals: new Set(),
    listeners: [],
    bodyNodes: new Set(),
  };
}

function stopAndUncacheMixer(mixer, seenMixers) {
  if (!mixer || seenMixers.has(mixer)) return;
  if (typeof mixer.stopAllAction !== 'function') return;
  seenMixers.add(mixer);
  try {
    mixer.stopAllAction();
    const root = typeof mixer.getRoot === 'function' ? mixer.getRoot() : mixer._root;
    if (root && typeof mixer.uncacheRoot === 'function') {
      mixer.uncacheRoot(root);
    }
  } catch (err) {
    console.warn('[WorldLifecycleAdapter] Mixer cleanup warning:', err);
  }
}

function collectAndStopMixers(mixers, scene) {
  const seen = new Set();

  if (mixers) {
    const list = Array.isArray(mixers)
      ? mixers
      : typeof mixers[Symbol.iterator] === 'function'
        ? Array.from(mixers)
        : [mixers];
    for (const m of list) {
      stopAndUncacheMixer(m, seen);
    }
  }

  const scanUserData = (ud) => {
    if (!ud || typeof ud !== 'object') return;
    for (const val of Object.values(ud)) {
      if (!val) continue;
      if (typeof val.stopAllAction === 'function') {
        stopAndUncacheMixer(val, seen);
      } else if (Array.isArray(val)) {
        for (const item of val) {
          if (item && typeof item.stopAllAction === 'function') {
            stopAndUncacheMixer(item, seen);
          }
        }
      }
    }
  };

  if (scene) {
    scanUserData(scene.userData);
    if (typeof scene.traverse === 'function') {
      scene.traverse((node) => {
        if (node?.userData) scanUserData(node.userData);
        if (node?.mixer && typeof node.mixer.stopAllAction === 'function') {
          stopAndUncacheMixer(node.mixer, seen);
        }
      });
    }
  }
}

function resetWorldDomAndGlobals() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  for (const key of STALE_START_GLOBALS) {
    if (key in window) {
      delete window[key];
    }
  }
  for (const key of STALE_WORLD_HANDLES) {
    if (key in window) {
      delete window[key];
    }
  }
  window.__startRequested = false;

  try {
    if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
      document.exitPointerLock();
    }
  } catch (_) {
    // Ignore pointer lock exit errors when document is unfocused
  }

  document.documentElement?.classList?.remove('is-seated');

  const startBtn = document.getElementById('startBtn');
  if (startBtn) {
    startBtn.disabled = false;
    for (const [selector, text] of Object.entries(DEFAULT_START_BTN_LABELS)) {
      const span = startBtn.querySelector(selector);
      if (span) span.textContent = text;
    }
  }

  for (const id of PROMPT_OVERLAY_IDS) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.classList.remove('show');
    if (el.hasAttribute('aria-hidden')) {
      el.setAttribute('aria-hidden', 'true');
    }
    if (el.style) {
      el.style.display = '';
    }
  }

  // Clean up known transient controls if any escaped body tracking
  for (const transient of document.querySelectorAll('#resortTimeControls, #jungleResortAction, .resort-action')) {
    transient.remove();
  }

  const overlay = document.getElementById('overlay');
  if (overlay) {
    overlay.style.display = '';
  }

  const pause = document.getElementById('pause');
  if (pause) pause.classList.remove('show');

  const errOv = document.getElementById('errOv');
  if (errOv) errOv.classList.remove('show');

  const fade = document.getElementById('fade');
  if (fade) {
    fade.classList.remove('on');
    fade.style.opacity = '';
  }

  const msg = document.getElementById('msg');
  if (msg) {
    msg.classList.remove('on');
    msg.textContent = '';
  }

  const stats = document.getElementById('stats');
  if (stats) stats.classList.remove('on');

  const fps = document.getElementById('fps');
  if (fps) fps.textContent = '';

  const modeEl = document.getElementById('mode');
  if (modeEl) modeEl.textContent = 'air';
  const speedEl = document.getElementById('speed');
  if (speedEl) speedEl.textContent = '0';
  const heightEl = document.getElementById('height');
  if (heightEl) heightEl.textContent = '0';
}

function syncShellForRoute(effectiveMode, searchParams) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const route = WORLD_ROUTES[effectiveMode] || WORLD_ROUTES.menu;
  const html = document.documentElement;
  if (html) {
    html.dataset.mode = effectiveMode === 'city' ? 'menu' : effectiveMode;
    html.dataset.engine = route.engine;
  }
  document.title = route.title;

  const overlay = document.getElementById('overlay');
  if (overlay) {
    overlay.style.display = '';
  }

  const loader = document.getElementById('loader');
  const menu = document.getElementById('menu');
  if (route.engine === 'menu') {
    if (loader) {
      loader.style.display = '';
      loader.style.opacity = '1';
    }
    const barFill = document.getElementById('barFill');
    if (barFill) barFill.style.width = '0%';
    const loadPct = document.getElementById('loadPct');
    if (loadPct) loadPct.textContent = '0%';
    const loadMsg = document.getElementById('loadMsg');
    if (loadMsg) loadMsg.textContent = 'loading data…';
    if (menu) {
      menu.classList.remove('show', 'gone');
    }
  } else {
    if (menu) {
      menu.classList.remove('show');
    }
  }

  const credit = document.getElementById('loaderCredit');
  if (credit) {
    credit.textContent =
      effectiveMode === 'la'
        ? 'Villa cat — kenchoo / Guillaume Bolis · CC BY'
        : 'Zoo lion — WildMesh 3D · Creative Commons Attribution (CC BY)';
  }

  const timeParam = searchParams.get('time');
  const nightSelected = searchParams.get('night') === '1' || timeParam === 'night';

  if (effectiveMode === 'beach' || effectiveMode === 'resort') {
    const desiredTime = timeParam || (nightSelected ? 'night' : 'day');
    document.querySelectorAll(`.brief-${effectiveMode} .tt-btn`).forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.time === desiredTime);
    });
    window.__nightMode = desiredTime === 'night';
  } else {
    document.querySelectorAll('.tt-btn').forEach((btn) => {
      if (btn.closest('.brief-beach, .brief-resort')) return;
      const isNightBtn = btn.dataset.time === 'night';
      btn.classList.toggle('active', nightSelected ? isNightBtn : btn.dataset.time === 'day');
    });
    window.__nightMode = nightSelected;
  }
}

/**
 * Tears down the currently active world (if any), cancelling all tracked RAFs,
 * intervals, timeouts, Input controllers, DOM/window/document listeners, mixers,
 * CSM cascades, post-processing passes, and scene GPU geometries/materials/textures.
 *
 * @returns {boolean} True if an active world or scope was torn down
 */
export function teardownActiveWorld() {
  const world = typeof window !== 'undefined' ? window.__activeWorld : null;
  const scope = activeScope;

  if (!world && !scope) {
    return false;
  }

  activeScope = null;
  if (typeof window !== 'undefined' && '__activeWorld' in window) {
    delete window.__activeWorld;
  }

  const manager = typeof window !== 'undefined' ? window.__sceneManager : null;
  manager?.stopLoop?.();

  // (a) Cancel all tracked requestAnimationFrames, setIntervals, and setTimeouts
  if (scope) {
    scope.disposed = true;
    if (rawCancelRAF) {
      for (const id of scope.rafIds) {
        rawCancelRAF(id);
      }
    }
    scope.rafIds.clear();

    if (rawClearInterval) {
      for (const id of scope.intervals) {
        rawClearInterval(id);
      }
    }
    scope.intervals.clear();

    if (rawClearTimeout) {
      for (const id of scope.timeouts) {
        rawClearTimeout(id);
      }
    }
    scope.timeouts.clear();
  }

  // (b) Dispose Input and remove all tracked window / document / DOM element listeners
  if (world?.input) {
    try {
      if (typeof world.input.dispose === 'function') {
        world.input.dispose();
      } else if (typeof world.input.unbind === 'function') {
        world.input.unbind();
      }
    } catch (err) {
      console.warn('[WorldLifecycleAdapter] input.dispose warning:', err);
    }
  }

  if (scope) {
    for (let i = scope.listeners.length - 1; i >= 0; i--) {
      const rec = scope.listeners[i];
      try {
        rec.remove(rec.type, rec.listener, rec.options);
      } catch (_) {
        // Ignore detached target errors
      }
    }
    scope.listeners.length = 0;

    for (const node of scope.bodyNodes) {
      try {
        if (node && node !== manager?.canvas && node.id !== 'app') {
          node.remove();
        }
      } catch (_) {
        // Ignore already-removed nodes
      }
    }
    scope.bodyNodes.clear();
  }

  // (c) Call custom world onDispose hook safely
  if (typeof world?.onDispose === 'function') {
    try {
      world.onDispose();
    } catch (err) {
      console.warn(`[WorldLifecycleAdapter:${world.worldId}] onDispose warning:`, err);
    }
  }

  // (d) Stop & uncache all AnimationMixers in hooks.mixers and scene.userData
  collectAndStopMixers(world?.mixers, world?.scene);

  // (e) Dispose CSM, PostProcessingPipeline, and extraDisposables
  if (world?.csm && typeof world.csm.dispose === 'function') {
    try {
      world.csm.dispose();
    } catch (err) {
      console.warn(`[WorldLifecycleAdapter:${world.worldId}] csm.dispose warning:`, err);
    }
  }

  if (world?.postProcessing && typeof world.postProcessing.dispose === 'function') {
    try {
      world.postProcessing.dispose();
    } catch (err) {
      console.warn(`[WorldLifecycleAdapter:${world.worldId}] postProcessing.dispose warning:`, err);
    }
  }

  if (Array.isArray(world?.extraDisposables)) {
    for (let i = world.extraDisposables.length - 1; i >= 0; i--) {
      const item = world.extraDisposables[i];
      if (!item) continue;
      try {
        if (typeof item === 'function') {
          item();
        } else if (typeof item.dispose === 'function') {
          item.dispose();
        }
      } catch (err) {
        console.warn(`[WorldLifecycleAdapter:${world.worldId}] extraDisposable warning:`, err);
      }
    }
  }

  // (f) Dispose Three.js scene graph & any standalone EffectComposer (preserving persistent AssetManager textures)
  if (world?.scene || world?.composer) {
    const composerToDispose = world.composer || world.postProcessing?.composer || null;
    SceneDisposer.disposeScene(world.scene, composerToDispose, {
      protectedTextures: world.protectedTextures,
    });
  }

  // Sweep any remaining GPU-uploaded BufferGeometries (offscreen PMREM planes, envScene meshes, FullScreenQuads, detached batch clones)
  if (trackedGpuGeometries.size > 0) {
    const remainingGeometries = Array.from(trackedGpuGeometries);
    trackedGpuGeometries.clear();
    for (let i = 0; i < remainingGeometries.length; i++) {
      const geo = remainingGeometries[i];
      if (geo && !geo.userData?.persistent && typeof geo.dispose === 'function') {
        try {
          geo.dispose();
        } catch (_) {
          // Ignore already-disposed geometry errors
        }
      }
    }
  }

  // (g) Flush persistent renderer renderLists, increment hopCount, and reset DOM/globals
  if (manager?.renderer) {
    manager.renderer.setRenderTarget(null);
    manager.renderer.renderLists?.dispose?.();
    manager.renderer.__resetPrimarySceneTelemetry?.();
    manager.renderer.info?.reset?.();
    manager.hopCount = (manager.hopCount || 0) + 1;
  }

  withUntrackedScope(() => {
    resetWorldDomAndGlobals();
  });

  if (world) {
    world.disposed = true;
  }

  return true;
}

/**
 * 1. Acquires the single persistent THREE.WebGLRenderer singleton, ensures its
 * canvas is cleanly mounted inside `#app`, resets baseline WebGL 2 state, and
 * activates the per-world automatic scope tracker.
 *
 * @param {Object} [rendererOptions={}]
 * @returns {THREE.WebGLRenderer}
 */
export function acquireWorldRenderer(rendererOptions = {}) {
  installScopeInterceptors();
  ensurePopstateBound();

  // If invoked directly without navigateToWorld while an older world is still mounted, tear it down first
  if (typeof window !== 'undefined' && window.__activeWorld && (!activeScope || !activeScope.awaitingRenderer)) {
    teardownActiveWorld();
  }

  const appContainer =
    (typeof document !== 'undefined' && (document.getElementById('app') || document.body)) || null;

  const manager = withUntrackedScope(() =>
    getSharedSceneManager({
      container: appContainer,
      enableHistory: false,
      ...rendererOptions,
    })
  );

  if (typeof window !== 'undefined') {
    window.__sceneManager = manager;
  }

  // Ensure manager.canvas is inside #app and remove any stale non-canvas nodes left inside #app
  if (appContainer && manager.canvas) {
    const children = Array.from(appContainer.childNodes);
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (child !== manager.canvas) {
        child.remove();
      }
    }
    if (manager.canvas.parentNode !== appContainer) {
      appContainer.appendChild(manager.canvas);
    }
  }

  const renderer = manager.renderer;
  const width = (typeof window !== 'undefined' && window.innerWidth) || 1280;
  const height = (typeof window !== 'undefined' && window.innerHeight) || 720;
  const pixelRatio = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);

  if (!renderer.__worldRenderTelemetryWrapped) {
    const rawRender = renderer.render.bind(renderer);
    const primarySceneStats = { calls: 0, triangles: 0, points: 0, lines: 0, valid: false };
    renderer.__resetPrimarySceneTelemetry = () => {
      primarySceneStats.valid = false;
    };
    renderer.render = (targetScene, targetCamera) => {
      const isPrimary3DScene = Boolean(
        targetScene && targetScene.isScene && !targetScene.overrideMaterial
      );
      if (isPrimary3DScene) {
        rawRender(targetScene, targetCamera);
        primarySceneStats.calls = renderer.info.render.calls;
        primarySceneStats.triangles = renderer.info.render.triangles;
        primarySceneStats.points = renderer.info.render.points;
        primarySceneStats.lines = renderer.info.render.lines;
        primarySceneStats.valid = true;
      } else {
        rawRender(targetScene, targetCamera);
        if (primarySceneStats.valid) {
          renderer.info.render.calls = primarySceneStats.calls;
          renderer.info.render.triangles = primarySceneStats.triangles;
          renderer.info.render.points = primarySceneStats.points;
          renderer.info.render.lines = primarySceneStats.lines;
        }
      }
    };
    renderer.__worldRenderTelemetryWrapped = true;
  }
  renderer.__resetPrimarySceneTelemetry?.();

  renderer.setRenderTarget(null);
  renderer.autoClear = true;
  renderer.autoClearColor = true;
  renderer.autoClearDepth = true;
  renderer.autoClearStencil = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = true;
  renderer.shadowMap.needsUpdate = true;
  renderer.info.autoReset = true;
  renderer.debug.checkShaderErrors = true;
  renderer.setScissorTest(false);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height, true);
  renderer.setViewport(0, 0, width, height);

  initAssetLoaders(renderer);

  if (activeScope && !activeScope.disposed) {
    activeScope.awaitingRenderer = false;
  } else {
    activeScope = createWorldScope('world', false);
  }

  return renderer;
}

/**
 * 2. Registers the active world's scene graph, rendering pipelines, Input, mixers,
 * and custom teardown hooks onto `window.__activeWorld`.
 *
 * @param {string} worldId
 * @param {Object} [hooks={}]
 * @returns {Object} Active world handle
 */
export function registerWorldLifecycle(worldId, hooks = {}) {
  installScopeInterceptors();
  ensurePopstateBound();

  if (!activeScope || activeScope.disposed) {
    activeScope = createWorldScope(worldId, false);
  } else {
    activeScope.worldHint = worldId;
    activeScope.awaitingRenderer = false;
  }

  const handle = {
    worldId: String(worldId || 'world'),
    id: String(worldId || 'world'),
    name: String(worldId || 'world'),
    scene: hooks.scene || null,
    camera: hooks.camera || null,
    composer: hooks.composer || hooks.postProcessing?.composer || null,
    postProcessing: hooks.postProcessing || null,
    csm: hooks.csm || null,
    input: hooks.input || null,
    mixers: Array.isArray(hooks.mixers)
      ? hooks.mixers
      : hooks.mixers
        ? Array.from(hooks.mixers)
        : [],
    extraDisposables: Array.isArray(hooks.extraDisposables) ? [...hooks.extraDisposables] : [],
    protectedTextures: hooks.protectedTextures || null,
    onDispose: typeof hooks.onDispose === 'function' ? hooks.onDispose : null,
    disposed: false,
    dispose: () => teardownActiveWorld(),
  };

  if (typeof window !== 'undefined') {
    window.__activeWorld = handle;
  }

  return handle;
}

/**
 * 3. Performs an in-memory SPA world transition without reloading the browser or
 * destroying the persistent WebGLRenderer context.
 *
 * @param {string} targetUrl Target relative or full URL (e.g. 'index.html?map=la')
 * @param {Object} [options={}]
 * @param {boolean} [options.replaceHistory=false]
 * @param {boolean} [options.skipHistory=false]
 * @param {boolean} [options.initialBoot=false]
 * @returns {Promise<any>}
 */
export function navigateToWorld(targetUrl, options = {}) {
  installScopeInterceptors();
  ensurePopstateBound();

  const runNavigation = async () => {
    const baseHref =
      typeof window !== 'undefined' && window.location ? window.location.href : ROOT_BASE_URL.href;
    const parsedUrl = new URL(targetUrl || 'index.html', baseHref);
    const rawMap = (parsedUrl.searchParams.get('map') || '').trim().toLowerCase();
    const hasWorldRoute = Boolean(rawMap && WORLD_ROUTES[rawMap] && rawMap !== 'menu' && rawMap !== 'city');
    const effectiveMode = hasWorldRoute ? rawMap : 'menu';
    const route = WORLD_ROUTES[effectiveMode];

    // 1. Tear down outgoing world if mounted (or if an active world scope was running)
    if (!options.initialBoot || window.__activeWorld || activeScope) {
      teardownActiveWorld();
    } else {
      withUntrackedScope(() => {
        resetWorldDomAndGlobals();
      });
    }

    // 2. Update History API BEFORE dynamic import so incoming module sees updated location.search
    if (
      !options.skipHistory &&
      typeof window !== 'undefined' &&
      typeof history !== 'undefined' &&
      typeof history.pushState === 'function'
    ) {
      try {
        const nextHref = parsedUrl.pathname + parsedUrl.search + parsedUrl.hash;
        const statePayload = { sceneId: effectiveMode, url: nextHref };
        if (options.replaceHistory) {
          history.replaceState(statePayload, '', nextHref);
        } else {
          history.pushState(statePayload, '', nextHref);
        }
      } catch (_) {
        // Ignore SecurityError in restricted/file origins
      }
    }

    // 3. Synchronize document dataset, title, #overlay, #loader, #menu, and time toggles
    withUntrackedScope(() => {
      syncShellForRoute(effectiveMode, parsedUrl.searchParams);
    });

    // Ensure shared SceneManager exists so hopCount is readable for cache-busting query
    const appContainer =
      (typeof document !== 'undefined' && (document.getElementById('app') || document.body)) || null;
    const manager = withUntrackedScope(() =>
      getSharedSceneManager({
        container: appContainer,
        enableHistory: false,
      })
    );
    if (typeof window !== 'undefined') {
      window.__sceneManager = manager;
    }

    // 4. Open fresh active-world tracking scope prior to module evaluation
    importSequence += 1;
    const spaHopToken = `${manager.hopCount}_${importSequence}`;
    activeScope = createWorldScope(effectiveMode, true);

    const entryUrl = new URL(route.entry, ROOT_BASE_URL);
    entryUrl.searchParams.set('spa_hop', spaHopToken);

    try {
      const mod = await import(entryUrl.href);
      return mod;
    } catch (error) {
      console.error('[Map loading failed]', error);
      if (
        typeof document !== 'undefined' &&
        (effectiveMode === 'shinto' ||
          effectiveMode === 'cruise' ||
          effectiveMode === 'jungle' ||
          effectiveMode === 'resort')
      ) {
        const button = document.getElementById('startBtn');
        if (button) {
          button.disabled = false;
          const label = button.querySelector(`.brief-${effectiveMode}`);
          if (label) label.textContent = 'Échec du chargement — Réessayer';
        }
      }
      throw error;
    }
  };

  const next = navigationQueue.then(runNavigation, runNavigation);
  navigationQueue = next.catch(() => {});
  return next;
}

/**
 * 4. Boots the initial world matching the browser's current `location.pathname + location.search`.
 *
 * @returns {Promise<any>}
 */
export async function bootWorldFromLocation() {
  if (typeof window !== 'undefined') {
    window.__navigateToWorld = navigateToWorld;
  }
  const initialTarget =
    typeof window !== 'undefined' && window.location
      ? window.location.pathname + window.location.search + window.location.hash
      : 'index.html';
  return navigateToWorld(initialTarget, { skipHistory: true, initialBoot: true });
}

/**
 * 5. Copies image / GPU compressed mipmap state from `loadedTex` onto a placeholder `THREE.Texture`
 * while strictly enforcing `flipY = false` on compressed textures to prevent `UNPACK_FLIP_Y_WEBGL` errors.
 *
 * @param {THREE.Texture} targetTex
 * @param {THREE.Texture} loadedTex
 * @returns {THREE.Texture}
 */
export function copyCompressedTextureProps(targetTex, loadedTex) {
  if (!targetTex || !loadedTex) return targetTex;

  // Share the underlying THREE.Source so Three.js WebGLTextures._sources deduplicates
  // GPU texture uploads across placeholders and tiled clones instead of allocating duplicate VRAM.
  if (loadedTex.source && targetTex.source !== loadedTex.source) {
    if (typeof targetTex.dispose === 'function') {
      targetTex.dispose();
    }
    targetTex.source = loadedTex.source;
  } else {
    targetTex.image = loadedTex.image;
  }

  if (loadedTex.isCompressedTexture) {
    targetTex.isCompressedTexture = true;
    targetTex.flipY = false;
    targetTex.premultiplyAlpha = false;
    targetTex.mipmaps = loadedTex.mipmaps;
    targetTex.format = loadedTex.format;
    targetTex.type = loadedTex.type;
    targetTex.internalFormat = loadedTex.internalFormat;
    targetTex.minFilter = loadedTex.minFilter;
    targetTex.magFilter = loadedTex.magFilter;
    targetTex.generateMipmaps = false;
    targetTex.colorSpace = loadedTex.colorSpace;
  } else if (loadedTex.colorSpace) {
    targetTex.colorSpace = loadedTex.colorSpace;
  }

  targetTex.needsUpdate = true;
  return targetTex;
}

if (typeof window !== 'undefined') {
  window.__navigateToWorld = navigateToWorld;
}

export default {
  acquireWorldRenderer,
  registerWorldLifecycle,
  navigateToWorld,
  bootWorldFromLocation,
  copyCompressedTextureProps,
  teardownActiveWorld,
};

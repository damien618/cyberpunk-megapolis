/**
 * KTX2LoaderSingleton.js
 *
 * Centralized singleton provider for Three.js KTX2Loader.
 * Configures the Basis Universal WebAssembly transcoder from ./vendor/basis/
 * and coordinates GPU compressed texture capabilities (ASTC, BC7, S3TC, ETC)
 * with the active WebGL/WebGPU renderer.
 */

import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';

let ktx2Instance = null;
let lastConfiguredRenderer = null;

/**
 * Returns the shared singleton KTX2Loader instance.
 *
 * Automatically attaches the Basis transcoder path ('./vendor/basis/')
 * and calls detectSupport(renderer) when a valid renderer is supplied.
 *
 * @param {THREE.WebGLRenderer} [renderer=null] Active renderer for GPU extension detection.
 * @param {string} [transcoderPath='./vendor/basis/'] Directory containing basis_transcoder.js / .wasm
 * @returns {KTX2Loader} The initialized KTX2Loader singleton instance.
 */
export function getSharedKTX2Loader(renderer = null, transcoderPath = './vendor/basis/') {
  if (!ktx2Instance) {
    ktx2Instance = new KTX2Loader();
    ktx2Instance.setTranscoderPath(transcoderPath);

    const concurrency = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
    const workerLimit = Math.max(1, Math.min(concurrency, 4));
    if (typeof ktx2Instance.setWorkerLimit === 'function') {
      ktx2Instance.setWorkerLimit(workerLimit);
    }
  }

  // Update hardware profile whenever a new renderer instance is passed
  if (renderer && renderer !== lastConfiguredRenderer) {
    ktx2Instance.detectSupport(renderer);
    lastConfiguredRenderer = renderer;
  }

  return ktx2Instance;
}

// Convenience alias
export const getKTX2Loader = getSharedKTX2Loader;

/**
 * Explicitly updates or re-detects GPU capabilities with a renderer.
 *
 * @param {THREE.WebGLRenderer} renderer
 * @returns {KTX2Loader}
 */
export function detectSupport(renderer) {
  return getSharedKTX2Loader(renderer);
}

/**
 * Disposes the shared KTX2Loader worker pool and cleans up transcoder memory.
 *
 * @returns {boolean} True if an instance was disposed, false if none existed.
 */
export function disposeSharedKTX2Loader() {
  if (ktx2Instance) {
    ktx2Instance.dispose();
    ktx2Instance = null;
    lastConfiguredRenderer = null;
    return true;
  }
  return false;
}

// Convenience alias
export const disposeKTX2Loader = disposeSharedKTX2Loader;

/**
 * Object interface matching project conventions.
 */
export const KTX2LoaderSingleton = {
  getInstance: getSharedKTX2Loader,
  getKTX2Loader: getSharedKTX2Loader,
  detectSupport,
  dispose: disposeSharedKTX2Loader
};

export default getSharedKTX2Loader;

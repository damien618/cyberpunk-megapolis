/**
 * DRACOLoaderSingleton.js
 *
 * Centralized singleton provider for Three.js DRACOLoader.
 * Eliminates duplicate Web Worker pools, limits CPU thread contention,
 * and preloads WebAssembly decoders from ./vendor/draco/.
 */

import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

let dracoInstance = null;

/**
 * Returns the shared singleton DRACOLoader instance.
 *
 * Worker pool is clamped to Math.min(hardwareConcurrency, 4) (minimum 1)
 * to avoid thread thrashing across multicore and low-power devices.
 *
 * @param {string} [decoderPath='./vendor/draco/'] Path to directory containing draco_decoder.wasm / .js
 * @returns {DRACOLoader} The initialized DRACOLoader singleton instance.
 */
export function getSharedDRACOLoader(decoderPath = './vendor/draco/') {
  if (!dracoInstance) {
    dracoInstance = new DRACOLoader();
    dracoInstance.setDecoderPath(decoderPath);

    const concurrency = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
    const workerLimit = Math.max(1, Math.min(concurrency, 4));
    dracoInstance.setWorkerLimit(workerLimit);

    // Asynchronously pre-fetch and compile decoder binaries
    dracoInstance.preload();
  }
  return dracoInstance;
}

// Convenience alias
export const getDRACOLoader = getSharedDRACOLoader;

/**
 * Disposes the shared DRACOLoader worker pool and cleans up Web Worker memory.
 * Subsequent calls to getSharedDRACOLoader() will instantiate a fresh loader.
 *
 * @returns {boolean} True if an instance was disposed, false if none existed.
 */
export function disposeSharedDRACOLoader() {
  if (dracoInstance) {
    dracoInstance.dispose();
    dracoInstance = null;
    return true;
  }
  return false;
}

// Convenience alias
export const disposeDRACOLoader = disposeSharedDRACOLoader;

/**
 * Object interface matching project conventions.
 */
export const DRACOLoaderSingleton = {
  getInstance: getSharedDRACOLoader,
  getDRACOLoader: getSharedDRACOLoader,
  dispose: disposeSharedDRACOLoader
};

export default getSharedDRACOLoader;

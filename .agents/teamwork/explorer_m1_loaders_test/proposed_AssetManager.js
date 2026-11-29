/**
 * AssetManager.js
 *
 * Unified asset loading facade for Cyberpunk Megapolis.
 * Coordinates shared GLTFLoader instances with pre-wired decoders:
 *   - Google Draco geometry decompression via DRACOLoaderSingleton
 *   - Basis Universal KTX2 texture transcoding via KTX2LoaderSingleton
 *   - Meshoptimizer buffer decompression via MeshoptDecoder
 *
 * Implements transparent texture fallbacks (.ktx2 -> source .webp/.png/.jpg),
 * in-memory texture deduplication, and glTF 2.0 ORM material binding.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { getSharedDRACOLoader, disposeSharedDRACOLoader } from './DRACOLoaderSingleton.js';
import { getSharedKTX2Loader, disposeSharedKTX2Loader } from './KTX2LoaderSingleton.js';

const textureCache = new Map();
const gltfLoaderCache = new WeakMap();
let sharedGLTFLoader = null;
let defaultRenderer = null;
const standardTextureLoader = new THREE.TextureLoader();

/**
 * Initializes shared loader singletons with an active renderer.
 * Pre-warms Draco and Basis transcoder worker pools.
 *
 * @param {THREE.WebGLRenderer} renderer
 * @returns {Object} { dracoLoader, ktx2Loader, gltfLoader }
 */
export function initAssetLoaders(renderer) {
  defaultRenderer = renderer;

  const dracoLoader = getSharedDRACOLoader();
  const ktx2Loader = getSharedKTX2Loader(renderer);

  // Pre-configure shared GLTFLoader
  const gltfLoader = getGLTFLoader(renderer);

  // Initialize MeshoptDecoder WebAssembly module early
  if (typeof MeshoptDecoder !== 'undefined' && MeshoptDecoder.ready) {
    MeshoptDecoder.ready.catch(err => {
      console.warn('[AssetManager] MeshoptDecoder WebAssembly initialization warning:', err);
    });
  }

  return { dracoLoader, ktx2Loader, gltfLoader };
}

/**
 * Returns a configured THREE.GLTFLoader instance with Draco, KTX2, and Meshopt attached.
 *
 * @param {THREE.WebGLRenderer} [renderer=defaultRenderer]
 * @returns {GLTFLoader}
 */
export function getGLTFLoader(renderer = defaultRenderer) {
  const activeRenderer = renderer || defaultRenderer;

  if (activeRenderer) {
    if (gltfLoaderCache.has(activeRenderer)) {
      return gltfLoaderCache.get(activeRenderer);
    }
  } else if (sharedGLTFLoader) {
    return sharedGLTFLoader;
  }

  const loader = new GLTFLoader();

  // 1. Attach shared Draco geometry decoder
  loader.setDRACOLoader(getSharedDRACOLoader());

  // 2. Attach Meshopt decoder (r173+ module)
  if (typeof MeshoptDecoder !== 'undefined') {
    loader.setMeshoptDecoder(MeshoptDecoder);
  }

  // 3. Attach shared KTX2 loader if renderer is available
  if (activeRenderer) {
    loader.setKTX2Loader(getSharedKTX2Loader(activeRenderer));
    gltfLoaderCache.set(activeRenderer, loader);
  } else {
    sharedGLTFLoader = loader;
  }

  return loader;
}

/**
 * Asynchronously loads a glTF/GLB model using the pre-configured loader pool.
 *
 * @param {string} url Model URL
 * @param {THREE.WebGLRenderer} [renderer=defaultRenderer]
 * @param {Function} [onProgress] Progress callback
 * @returns {Promise<Object>} Resolves to { scene, scenes, cameras, animations, asset, userData }
 */
export async function loadGLTF(url, renderer = defaultRenderer, onProgress = undefined) {
  const loader = getGLTFLoader(renderer);
  return new Promise((resolve, reject) => {
    loader.load(url, resolve, onProgress, reject);
  });
}

/**
 * Resolves overloaded function arguments for loadCompressedTexture.
 * Supports both signatures:
 *   loadCompressedTexture(renderer, url, options)
 *   loadCompressedTexture(url, renderer, options)
 *
 * @private
 */
function normalizeTextureArgs(arg1, arg2, arg3) {
  let renderer = defaultRenderer;
  let url = '';
  let options = {};

  if (typeof arg1 === 'string') {
    url = arg1;
    if (arg2 && (arg2.isWebGLRenderer || arg2.capabilities)) {
      renderer = arg2;
      options = arg3 || {};
    } else if (typeof arg2 === 'object') {
      options = arg2 || {};
    }
  } else {
    renderer = arg1 || defaultRenderer;
    url = arg2;
    options = arg3 || {};
  }

  return { renderer, url, options };
}

/**
 * Loads a texture with automatic KTX2 compression support, in-memory deduplication,
 * and transparent fallback to source images (.webp, .png, .jpg).
 *
 * @param {THREE.WebGLRenderer|string} rendererOrUrl
 * @param {string|THREE.WebGLRenderer} pathOrRenderer
 * @param {Object} [options={}]
 * @param {THREE.ColorSpace} [options.colorSpace] Color space (e.g. THREE.SRGBColorSpace or THREE.NoColorSpace)
 * @param {number} [options.wrapS] Texture wrapS mode
 * @param {number} [options.wrapT] Texture wrapT mode
 * @param {THREE.Vector2} [options.repeat] Texture repeat factor
 * @param {boolean} [options.flipY] Force flipY setting (default false for KTX2, true for images)
 * @param {boolean} [options.preferKTX2=true] Whether to attempt .ktx2 first
 * @param {boolean} [options.forceReload=false] Bypass cache
 * @returns {Promise<THREE.Texture>}
 */
export async function loadCompressedTexture(rendererOrUrl, pathOrRenderer, options = {}) {
  const norm = normalizeTextureArgs(rendererOrUrl, pathOrRenderer, options);
  const { renderer, url, options: opts } = norm;

  if (!url) {
    throw new Error('[AssetManager] loadCompressedTexture called with empty URL');
  }

  const cacheKey = `${url}::${opts.colorSpace || 'default'}`;
  if (!opts.forceReload && textureCache.has(cacheKey)) {
    return textureCache.get(cacheKey);
  }

  const loadPromise = (async () => {
    const isDirectKTX2 = url.toLowerCase().endsWith('.ktx2');
    const preferKTX2 = opts.preferKTX2 !== false;

    // Determine target candidate URLs
    let ktx2Candidate = null;
    let fallbackCandidate = url;

    if (isDirectKTX2) {
      ktx2Candidate = url;
      fallbackCandidate = url.replace(/\.ktx2$/i, '.webp');
    } else if (preferKTX2) {
      ktx2Candidate = url.replace(/\.(webp|png|jpg|jpeg)$/i, '.ktx2');
    }

    let texture = null;

    // Attempt KTX2 transcode first if candidate is present and renderer exists
    if (ktx2Candidate && renderer) {
      try {
        const ktx2Loader = getSharedKTX2Loader(renderer);
        texture = await ktx2Loader.loadAsync(ktx2Candidate);
      } catch (ktx2Err) {
        // Fallback transparently to original source image
        console.warn(`[AssetManager] KTX2 unavailable for "${ktx2Candidate}", falling back to "${fallbackCandidate}":`, ktx2Err.message || ktx2Err);
      }
    }

    // Fall back to standard TextureLoader if KTX2 was not loaded
    if (!texture) {
      texture = await standardTextureLoader.loadAsync(fallbackCandidate);
    }

    // Apply common texture configuration
    if (opts.colorSpace !== undefined) {
      texture.colorSpace = opts.colorSpace;
    }
    if (opts.wrapS !== undefined) texture.wrapS = opts.wrapS;
    if (opts.wrapT !== undefined) texture.wrapT = opts.wrapT;
    if (opts.repeat) texture.repeat.copy(opts.repeat);
    if (opts.minFilter !== undefined) texture.minFilter = opts.minFilter;
    if (opts.magFilter !== undefined) texture.magFilter = opts.magFilter;
    if (opts.generateMipmaps !== undefined) texture.generateMipmaps = opts.generateMipmaps;
    if (opts.flipY !== undefined) texture.flipY = opts.flipY;

    texture.needsUpdate = true;
    return texture;
  })();

  textureCache.set(cacheKey, loadPromise);
  return loadPromise;
}

// Alias
export const loadTexture = loadCompressedTexture;

/**
 * Assigns a glTF 2.0 standard pre-packed ORM map (Occlusion = R, Roughness = G, Metalness = B)
 * to a MeshStandardMaterial or MeshPhysicalMaterial, eliminating runtime CPU canvas swizzling loops.
 *
 * @param {THREE.Material} material
 * @param {THREE.Texture} ormTexture
 * @param {Object} [options={}]
 * @param {number} [options.aoMapIntensity=1.0]
 * @param {number} [options.roughness=1.0]
 * @param {number} [options.metalness=1.0]
 * @param {boolean} [options.roughnessOnly=false] Preserve existing material metalness
 */
export function applyORMMap(material, ormTexture, options = {}) {
  if (!material || !ormTexture) return;

  // ORM textures are non-color data (linear)
  if (ormTexture.colorSpace !== THREE.NoColorSpace) {
    ormTexture.colorSpace = THREE.NoColorSpace;
    ormTexture.needsUpdate = true;
  }

  // Occlusion: Red channel
  material.aoMap = ormTexture;
  material.aoMapIntensity = options.aoMapIntensity !== undefined ? options.aoMapIntensity : 1.0;

  // Roughness: Green channel
  material.roughnessMap = ormTexture;
  material.roughness = options.roughness !== undefined ? options.roughness : 1.0;

  // Metalness: Blue channel
  if (!options.roughnessOnly) {
    material.metalnessMap = ormTexture;
    material.metalness = options.metalness !== undefined ? options.metalness : 1.0;
  }

  material.needsUpdate = true;
}

/**
 * Clears in-memory texture cache.
 *
 * @param {boolean} [disposeTextures=false] Whether to call .dispose() on cached textures
 */
export function clearCache(disposeTextures = false) {
  if (disposeTextures) {
    for (const promise of textureCache.values()) {
      promise.then(tex => {
        if (tex && typeof tex.dispose === 'function') tex.dispose();
      }).catch(() => {});
    }
  }
  textureCache.clear();
}

/**
 * Disposes all shared loader singletons, worker pools, and cached loaders.
 */
export function disposeAssetLoaders() {
  clearCache(false);
  disposeSharedDRACOLoader();
  disposeSharedKTX2Loader();
  sharedGLTFLoader = null;
  defaultRenderer = null;
}

/**
 * Unified object interface.
 */
export const AssetManager = {
  initAssetLoaders,
  getGLTFLoader,
  loadGLTF,
  loadCompressedTexture,
  loadTexture: loadCompressedTexture,
  applyORMMap,
  clearCache,
  disposeAssetLoaders
};

export default AssetManager;

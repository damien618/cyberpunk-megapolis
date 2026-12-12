/**
 * AssetManager.js
 *
 * Unified asset loading facade for Cyberpunk Megapolis.
 * Coordinates shared GLTFLoader instances with pre-wired decoders:
 *   - Google Draco geometry decompression via DRACOLoaderSingleton
 *   - Basis Universal KTX2 texture transcoding via KTX2LoaderSingleton
 *   - Meshoptimizer buffer decompression via MeshoptDecoder
 *
 * Consults `data/textures_ktx2.json` lazily once so `.ktx2` requests are ONLY
 * issued for textures that actually exist in the KTX2 manifest (eliminating 404
 * probes and fallback warnings on non-KTX2 assets like `data/env_equirect.png`),
 * enforces `flipY = false` on compressed textures, and marks cached textures
 * `userData.persistent = true` so `SceneDisposer` preserves shared textures across SPA hops.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { getSharedDRACOLoader, disposeSharedDRACOLoader } from './DRACOLoaderSingleton.js';
import { getSharedKTX2Loader, disposeSharedKTX2Loader } from './KTX2LoaderSingleton.js';

const ROOT_BASE_URL = new URL('../../', import.meta.url);
const KTX2_MANIFEST_URL = new URL('data/textures_ktx2.json', ROOT_BASE_URL).href;

const textureCache = new Map();
// Pin during a visit. Evict oldest decoded assets only after scene disposal.
const usedTextures = new Set();
const decodedBytes = new Map();

export function releaseWorldTextures() {
  let remaining = 48 * 1024 * 1024;
  for (const [key, promise] of Array.from(textureCache).reverse()) {
    const bytes = decodedBytes.get(key);
    if (bytes != null && bytes <= remaining) {
      remaining -= bytes;
      continue;
    }
    textureCache.delete(key);
    decodedBytes.delete(key);
    promise.then(texture => {
      if (!texture) return;
      texture.userData.persistent = false;
      texture.dispose();
    }, () => {});
  }
  usedTextures.clear();
}

export function textureStats() {
  return { entries: textureCache.size, active: usedTextures.size,
    bytes: Array.from(decodedBytes.values()).reduce((a,b) => a+b, 0) };
}
let gltfLoaderCache = new WeakMap();
let sharedGLTFLoader = null;
let defaultRenderer = null;
let ktx2ManifestPromise = null;
const standardTextureLoader = new THREE.TextureLoader();

/**
 * Normalizes any relative, root-anchored, URL-encoded, or full local URL path
 * to a clean repo-relative POSIX path (e.g. `textures/foo.ktx2` or `chars/textures/bar.ktx2`).
 *
 * @param {string} rawUrl
 * @returns {string}
 */
function normalizeManifestPath(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    const resolved = new URL(rawUrl, ROOT_BASE_URL);
    const rootPath = ROOT_BASE_URL.pathname.endsWith('/')
      ? ROOT_BASE_URL.pathname
      : `${ROOT_BASE_URL.pathname}/`;
    let pathname = decodeURIComponent(resolved.pathname);
    if (pathname.startsWith(rootPath)) {
      pathname = pathname.slice(rootPath.length);
    } else {
      pathname = pathname.replace(/^\/+/, '');
    }
    return pathname.replace(/^\.\//, '');
  } catch (_) {
    try {
      return decodeURIComponent(rawUrl.split(/[?#]/)[0]).replace(/^(\.\/|\/)+/, '');
    } catch (__) {
      return rawUrl.split(/[?#]/)[0].replace(/^(\.\/|\/)+/, '');
    }
  }
}

/**
 * Lazily loads and normalizes `./data/textures_ktx2.json` into a lookup Set of available `.ktx2` paths.
 * Falls back gracefully to an empty Set if unavailable.
 *
 * @returns {Promise<Set<string>>}
 */
function getKTX2ManifestSet() {
  if (!ktx2ManifestPromise) {
    ktx2ManifestPromise = (async () => {
      const set = new Set();
      if (typeof fetch !== 'function') return set;
      try {
        const res = await fetch(KTX2_MANIFEST_URL);
        if (!res.ok) return set;
        const manifest = await res.json();
        if (Array.isArray(manifest)) {
          for (const ktx2Path of manifest) {
            if (typeof ktx2Path === 'string') {
              set.add(normalizeManifestPath(ktx2Path));
            }
          }
        } else if (manifest && typeof manifest === 'object') {
          if (manifest.pairs && typeof manifest.pairs === 'object') {
            for (const ktx2Path of Object.values(manifest.pairs)) {
              if (typeof ktx2Path === 'string') {
                set.add(normalizeManifestPath(ktx2Path));
              }
            }
          }
          if (manifest.files && typeof manifest.files === 'object') {
            const entries = Array.isArray(manifest.files)
              ? manifest.files
              : Object.keys(manifest.files);
            for (const ktx2Path of entries) {
              if (typeof ktx2Path === 'string') {
                set.add(normalizeManifestPath(ktx2Path));
              }
            }
          }
          if (manifest.textures && typeof manifest.textures === 'object') {
            for (const ktx2Path of Object.keys(manifest.textures)) {
              set.add(normalizeManifestPath(ktx2Path));
            }
          }
        }
      } catch (_) {
        // Graceful empty-set fallback if offline or manifest missing
      }
      return set;
    })();
  }
  return ktx2ManifestPromise;
}

/**
 * Initializes shared loader singletons with an active renderer.
 * Pre-warms Draco, Basis transcoder worker pools, and KTX2 manifest lookup.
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

  // Kick off lazy KTX2 manifest load early
  getKTX2ManifestSet();

  // Initialize MeshoptDecoder WebAssembly module early
  if (typeof MeshoptDecoder !== 'undefined' && MeshoptDecoder.ready) {
    MeshoptDecoder.ready.catch((err) => {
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
      const cached = gltfLoaderCache.get(activeRenderer);
      const activeDraco = getSharedDRACOLoader();
      if (cached.dracoLoader !== activeDraco) {
        cached.setDRACOLoader(activeDraco);
      }
      const activeKTX2 = getSharedKTX2Loader(activeRenderer);
      if (cached.ktx2Loader !== activeKTX2) {
        cached.setKTX2Loader(activeKTX2);
      }
      return cached;
    }
  } else if (sharedGLTFLoader) {
    const activeDraco = getSharedDRACOLoader();
    if (sharedGLTFLoader.dracoLoader !== activeDraco) {
      sharedGLTFLoader.setDRACOLoader(activeDraco);
    }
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
 * Loads a texture with manifest-verified KTX2 compression support, in-memory deduplication,
 * persistent SPA cache marking, and transparent fallback to source images (.webp, .png, .jpg).
 *
 * @param {THREE.WebGLRenderer|string} rendererOrUrl
 * @param {string|THREE.WebGLRenderer} pathOrRenderer
 * @param {Object} [options={}]
 * @returns {Promise<THREE.Texture>}
 */
export async function loadCompressedTexture(rendererOrUrl, pathOrRenderer, options = {}) {
  const norm = normalizeTextureArgs(rendererOrUrl, pathOrRenderer, options);
  const { renderer, url, options: opts } = norm;

  if (!url) {
    throw new Error('[AssetManager] loadCompressedTexture called with empty URL');
  }

  const normalizedKeyPath = normalizeManifestPath(url);
  const wrapKey = `${opts.wrapS ?? 'd'}:${opts.wrapT ?? 'd'}:${
    opts.repeat ? `${opts.repeat.x},${opts.repeat.y}` : '1,1'
  }:${opts.flipY ?? 'auto'}:${opts.anisotropy ?? 'd'}`;
  const cacheKey = `${normalizedKeyPath || url}::${opts.colorSpace || 'default'}::${wrapKey}`;

  if (!opts.forceReload && textureCache.has(cacheKey)) {
    const hit = textureCache.get(cacheKey);
    if (!usedTextures.has(cacheKey)) {
      textureCache.delete(cacheKey);
      textureCache.set(cacheKey, hit);
      usedTextures.add(cacheKey);
    }
    return hit;
  }

  const loadPromise = (async () => {
    const cleanPath = url.split(/[?#]/)[0];
    const isDirectKTX2 = cleanPath.toLowerCase().endsWith('.ktx2');
    const preferKTX2 = opts.preferKTX2 !== false;

    let ktx2Candidate = null;
    const fallbackCandidates = [];

    if (isDirectKTX2) {
      ktx2Candidate = url;
      if (opts.fallbackUrl) {
        fallbackCandidates.push(opts.fallbackUrl);
      } else if (/ORM\.ktx2(\?.*)?$/i.test(url)) {
        fallbackCandidates.push(url.replace(/\.ktx2(\?.*)?$/i, '.png$1'));
      } else {
        fallbackCandidates.push(url.replace(/\.ktx2(\?.*)?$/i, '.webp$1'));
        fallbackCandidates.push(url.replace(/\.ktx2(\?.*)?$/i, '.png$1'));
      }
    } else {
      if (preferKTX2 && renderer && /\.(webp|png|jpg|jpeg)(\?.*)?$/i.test(url)) {
        const potentialKtx2 = url.replace(/\.(webp|png|jpg|jpeg)(\?.*)?$/i, '.ktx2$2');
        const manifestSet = await getKTX2ManifestSet();
        if (manifestSet.has(normalizeManifestPath(potentialKtx2))) {
          ktx2Candidate = potentialKtx2;
        }
      }
      fallbackCandidates.push(url);
      if (opts.fallbackUrl && opts.fallbackUrl !== url) {
        fallbackCandidates.push(opts.fallbackUrl);
      }
    }

    let texture = null;

    if (ktx2Candidate && renderer) {
      try {
        const ktx2Loader = getSharedKTX2Loader(renderer);
        texture = await ktx2Loader.loadAsync(ktx2Candidate);
      } catch (ktx2Err) {
        if (isDirectKTX2) {
          console.warn(
            `[AssetManager] KTX2 unavailable for "${ktx2Candidate}", falling back to "${fallbackCandidates[0]}":`,
            ktx2Err?.message || ktx2Err
          );
        }
      }
    }

    if (!texture) {
      let lastErr = null;
      for (const candidate of fallbackCandidates) {
        try {
          texture = await standardTextureLoader.loadAsync(candidate);
          break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (!texture && lastErr) throw lastErr;
    }

    // Apply common texture configuration
    if (opts.colorSpace !== undefined) {
      texture.colorSpace = opts.colorSpace;
    }
    if (opts.wrapS !== undefined) texture.wrapS = opts.wrapS;
    if (opts.wrapT !== undefined) texture.wrapT = opts.wrapT;
    if (opts.repeat) texture.repeat.copy(opts.repeat);
    if (opts.anisotropy !== undefined) texture.anisotropy = opts.anisotropy;

    // Enforce flipY = false and generateMipmaps = false on GPU compressed textures
    if (texture.isCompressedTexture === true) {
      texture.flipY = false;
      texture.premultiplyAlpha = false;
      texture.generateMipmaps = false;
      texture.minFilter =
        opts.minFilter ??
        (texture.mipmaps && texture.mipmaps.length > 1
          ? THREE.LinearMipmapLinearFilter
          : THREE.LinearFilter);
      texture.magFilter = opts.magFilter ?? THREE.LinearFilter;
    } else {
      texture.generateMipmaps = opts.generateMipmaps ?? true;
      texture.minFilter =
        opts.minFilter ??
        (texture.generateMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter);
      texture.magFilter = opts.magFilter ?? THREE.LinearFilter;
      if (opts.flipY !== undefined) texture.flipY = opts.flipY;
    }

    // Mark cached textures persistent so SceneDisposer preserves shared AssetManager cache across SPA hops
    texture.userData = texture.userData || {};
    if (!opts.forceReload) {
      texture.userData.persistent = true;
    }

    texture.needsUpdate = true;
    return texture;
  })();

  loadPromise.catch(() => {
    if (textureCache.get(cacheKey) === loadPromise) {
      textureCache.delete(cacheKey);
    }
  });

  if (!opts.forceReload) {
    textureCache.set(cacheKey, loadPromise);
    usedTextures.add(cacheKey);
    loadPromise.then(t => {
      if (!t || textureCache.get(cacheKey) !== loadPromise) return;
      const mips = t.mipmaps?.reduce((sum,m) => sum + (m.data?.byteLength || 0), 0);
      decodedBytes.set(cacheKey, mips || (t.image?.width || 1) * (t.image?.height || 1) * 4 * (t.generateMipmaps ? 4/3 : 1));
    }, () => {});
  }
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
 */
export function applyORMMap(material, ormTexture, options = {}) {
  if (!material || !ormTexture) return;

  if (ormTexture.colorSpace !== THREE.NoColorSpace) {
    ormTexture.colorSpace = THREE.NoColorSpace;
    ormTexture.needsUpdate = true;
  }

  material.aoMap = ormTexture;
  material.aoMapIntensity = options.aoMapIntensity !== undefined ? options.aoMapIntensity : 1.0;

  material.roughnessMap = ormTexture;
  material.roughness = options.roughness !== undefined ? options.roughness : 1.0;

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
      promise
        .then((tex) => {
          if (tex) {
            if (tex.userData) tex.userData.persistent = false;
            if (typeof tex.dispose === 'function') tex.dispose();
          }
        })
        .catch(() => {});
    }
  }
  textureCache.clear();
  usedTextures.clear();
  decodedBytes.clear();
}

/**
 * Disposes all shared loader singletons, worker pools, and cached loaders.
 */
export function disposeAssetLoaders() {
  clearCache(true);
  disposeSharedDRACOLoader();
  disposeSharedKTX2Loader();
  gltfLoaderCache = new WeakMap();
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
  disposeAssetLoaders,
};

export default AssetManager;

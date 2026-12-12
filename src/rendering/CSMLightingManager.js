import * as THREE from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import { CSMHelper } from 'three/addons/csm/CSMHelper.js';

const DEFAULT_SPLIT_METERS = Object.freeze([20, 75, 200]);

/**
 * Computes strictly monotonic normalized cascade split breaks in (0, 1].
 * Defaults to [20/maxFar, 75/maxFar, 200/maxFar, 1.0] for maxFar = 600m
 * ([0..20m, 20..75m, 75..200m, 200..600m]) and clamps monotonically if maxFar differs.
 *
 * @param {number} cascades
 * @param {number} near
 * @param {number} far
 * @param {readonly number[]} splitMeters
 * @returns {number[]}
 */
export function computeMonotonicCascadeSplits(
  cascades = 4,
  near = 0.1,
  far = 600,
  splitMeters = DEFAULT_SPLIT_METERS
) {
  const count = Math.max(1, Math.floor(cascades));
  if (count === 1) {
    return [1.0];
  }

  const safeFar = Math.max(near + 1.0, Number.isFinite(far) && far > 0 ? far : 600);
  const intermediateCount = count - 1;
  const rawMeters = [];

  for (let i = 0; i < intermediateCount; i++) {
    if (i < splitMeters.length) {
      rawMeters.push(splitMeters[i]);
    } else {
      const t = (i + 1) / count;
      rawMeters.push(safeFar * Math.pow(t, 1.8));
    }
  }

  // If the highest intermediate split approaches or exceeds safeFar, rescale
  // intermediate distances proportionally so cascade proportions remain smooth.
  const maxIntermediate = rawMeters[rawMeters.length - 1] || safeFar * 0.5;
  const meterScale = maxIntermediate >= safeFar * 0.92 ? (safeFar * 0.75) / maxIntermediate : 1.0;

  const minFloor = Math.min(0.05, Math.max(1e-4, near / safeFar));
  const minGap = Math.min(0.04, 0.4 / count);
  const splits = new Array(count);

  let prev = minFloor;
  for (let i = 0; i < intermediateCount; i++) {
    const rawRatio = (rawMeters[i] * meterScale) / safeFar;
    const upperBound = 1.0 - (intermediateCount - i) * minGap;
    const clamped = Math.max(prev + (i === 0 ? 0 : minGap), Math.min(rawRatio, upperBound));
    splits[i] = clamped;
    prev = clamped;
  }

  splits[count - 1] = 1.0;
  return splits;
}

/**
 * Creates a batch-aware MeshDepthMaterial (`RGBADepthPacking`) for `THREE.BatchedMesh`
 * shadow casters so per-instance matrices are evaluated via `batchingTexture` instead
 * of collapsing all instances to the world origin `(0, 0, 0)` in cascade shadow maps.
 *
 * Guards `#include <batching_pars_vertex>` and `#include <batching_vertex>` against
 * duplicate injection because Three.js r173's built-in depth vertex template already
 * includes them, while custom depth shaders may omit them.
 *
 * @param {THREE.MeshDepthMaterialParameters} [options={}]
 * @returns {THREE.MeshDepthMaterial}
 */
export function createBatchedDepthMaterial(options = {}) {
  const depthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    ...options,
  });

  depthMaterial.customProgramCacheKey = () => 'csm-batched-depth-v1';
  depthMaterial.onBeforeCompile = (shader) => {
    if (!shader.vertexShader.includes('#include <batching_pars_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        '#include <common>\n#include <batching_pars_vertex>'
      );
    }
    if (!shader.vertexShader.includes('#include <batching_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <batching_vertex>\n#include <begin_vertex>'
      );
    }
  };

  depthMaterial.userData = { ...(depthMaterial.userData || {}), csmSafeBatchedDepth: true };
  return depthMaterial;
}

/**
 * Checks whether a material uses standard Three.js forward lighting chunks compatible
 * with `CSM.setupMaterial` (skipping unlit, custom shader, and opted-out materials).
 *
 * @param {THREE.Material | null | undefined} material
 * @param {{ skipNonReceivers?: boolean }} [options={}]
 * @returns {boolean}
 */
export function isCSMCompatibleMaterial(material, options = {}) {
  if (!material || !material.isMaterial) return false;

  if (
    material.isShaderMaterial ||
    material.isRawShaderMaterial ||
    material.isMeshBasicMaterial ||
    material.isPointsMaterial ||
    material.isLineBasicMaterial ||
    material.isLineDashedMaterial ||
    material.isMeshDepthMaterial ||
    material.isMeshDistanceMaterial ||
    material.isMeshNormalMaterial ||
    material.isMeshMatcapMaterial ||
    material.isShadowMaterial ||
    material.isSpriteMaterial
  ) {
    return false;
  }

  if (material.userData?.csmOptOut === true || material.userData?.skipCSM === true) {
    return false;
  }

  if (material.receiveShadow === false) {
    return false;
  }

  if (options.skipNonReceivers && material.userData?.receiveShadow === false) {
    return false;
  }

  return Boolean(
    material.isMeshStandardMaterial ||
      material.isMeshPhysicalMaterial ||
      material.isMeshLambertMaterial ||
      material.isMeshPhongMaterial ||
      material.isMeshToonMaterial
  );
}

/**
 * Stage A WebGL 2 Cascaded Shadow Maps (CSM) manager wrapping `three/addons/csm/CSM.js`.
 */
export class CSMLightingManager {
  /**
   * @param {THREE.Object3D | object} sceneOrConfig
   * @param {THREE.Camera} [cameraArg]
   * @param {object} [optionsArg={}]
   */
  constructor(sceneOrConfig, cameraArg, optionsArg = {}) {
    let scene = sceneOrConfig;
    let camera = cameraArg;
    let options = optionsArg;

    if (sceneOrConfig && !sceneOrConfig.isObject3D && sceneOrConfig.scene && sceneOrConfig.camera) {
      const { scene: cfgScene, camera: cfgCamera, ...rest } = sceneOrConfig;
      scene = cfgScene;
      camera = cfgCamera;
      options = rest;
    }

    if (!scene || !camera) {
      throw new Error('CSMLightingManager requires both a valid THREE.Scene/Object3D and THREE.Camera.');
    }

    this.scene = scene;
    this.camera = camera;
    this.cascades = options.cascades ?? 4;
    this.maxFar = options.maxFar ?? 600;
    this.shadowMapSize = options.shadowMapSize ?? 2048;
    this.shadowBias = options.shadowBias ?? -0.00008;
    this.normalBias = options.normalBias ?? 0.035;
    this.splitMeters = options.splitMeters ?? DEFAULT_SPLIT_METERS;
    this.distributeIntensity = Boolean(options.distributeIntensity);

    const initialDir = options.lightDirection
      ? options.lightDirection.clone().normalize()
      : new THREE.Vector3(-0.7, -1.0, 0.5).normalize();

    const initialIntensity = options.lightIntensity ?? 1.8;
    const initialColor = options.lightColor ?? 0xffffff;

    this.registeredMaterials = new WeakSet();
    this.originalHooks = new Map();
    this._helper = null;
    this.disposed = false;

    this.customSplitsCallback = (amount = this.cascades, near = this.camera.near, far = this.maxFar, target) => {
      const effectiveFar = Number.isFinite(far) && far > 0 ? far : this.maxFar;
      const splits = computeMonotonicCascadeSplits(amount, near, effectiveFar, this.splitMeters);
      if (Array.isArray(target)) {
        target.length = 0;
        target.push(...splits);
      }
      return splits;
    };

    this.csm = new CSM({
      camera: this.camera,
      parent: this.scene,
      cascades: this.cascades,
      maxFar: this.maxFar,
      mode: options.mode ?? 'custom',
      customSplitsCallback: options.customSplitsCallback ?? this.customSplitsCallback,
      shadowMapSize: this.shadowMapSize,
      shadowBias: this.shadowBias,
      lightDirection: initialDir,
      lightIntensity: this.distributeIntensity ? initialIntensity / this.cascades : initialIntensity,
      lightNear: options.lightNear ?? 1,
      lightFar: options.lightFar ?? 2000,
      lightMargin: options.lightMargin ?? 150,
    });

    this.csm.fade = options.fade ?? true;

    for (const light of this.csm.lights) {
      light.color.set(initialColor);
      light.shadow.bias = this.shadowBias;
      light.shadow.normalBias = this.normalBias;
    }

    // Recompute frustums once fade/bias parameters are finalized
    this.csm.updateFrustums();
  }

  /**
   * Direct access to the DirectionalLights managed across cascades.
   * @returns {THREE.DirectionalLight[]}
   */
  get lights() {
    return this.csm ? this.csm.lights : [];
  }

  /**
   * Registers a material (or material array) with CSM shadow cascade uniforms once.
   * Preserves any pre-existing custom `material.onBeforeCompile` hook via chaining
   * and never double-wraps already-registered materials.
   *
   * @param {THREE.Material | THREE.Material[] | null | undefined} material
   * @param {{ skipNonReceivers?: boolean }} [options={}]
   * @returns {number} Count of newly registered materials
   */
  setupMaterial(material, options = {}) {
    if (this.disposed || !this.csm || !material) return 0;

    if (Array.isArray(material)) {
      let count = 0;
      for (const subMat of material) {
        count += this.setupMaterial(subMat, options);
      }
      return count;
    }

    if (this.registeredMaterials.has(material)) {
      return 0;
    }

    if (!isCSMCompatibleMaterial(material, options)) {
      return 0;
    }

    const prevOnBeforeCompile =
      typeof material.onBeforeCompile === 'function' &&
      material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile
        ? material.onBeforeCompile
        : null;

    const prevCacheKey =
      typeof material.customProgramCacheKey === 'function'
        ? material.customProgramCacheKey.bind(material)
        : null;

    this.originalHooks.set(material, [material.onBeforeCompile, material.customProgramCacheKey]);
    this.csm.setupMaterial(material);
    const csmOnBeforeCompile = material.onBeforeCompile;

    if (prevOnBeforeCompile) {
      material.onBeforeCompile = function chainedCSMOnBeforeCompile(shader, renderer) {
        prevOnBeforeCompile.call(this, shader, renderer);
        csmOnBeforeCompile.call(this, shader, renderer);
      };
    }

    const cascades = this.cascades;
    const fadeFlag = this.csm.fade ? 1 : 0;
    material.customProgramCacheKey = function csmProgramCacheKey() {
      const base = prevCacheKey ? prevCacheKey() : '';
      return `${base}|csm-${cascades}-${fadeFlag}`;
    };

    material.userData = material.userData || {};
    material.userData.csmRegistered = true;
    material.needsUpdate = true;
    this.registeredMaterials.add(material);
    return 1;
  }

  /**
   * Traverses a scene or subtree, registering all eligible lit materials with CSM
   * without double-wrapping shared materials. Optionally skips meshes that opted out
   * with `receiveShadow === false` when `options.skipNonReceivers === true`.
   *
   * @param {THREE.Object3D} [root=this.scene]
   * @param {{ skipNonReceivers?: boolean, attachBatchedDepth?: boolean }} [options={}]
   * @returns {number} Count of newly registered materials
   */
  setupSceneMaterials(root = this.scene, options = {}) {
    if (this.disposed || !root) return 0;

    const skipNonReceivers = Boolean(options.skipNonReceivers);
    const attachBatchedDepth = options.attachBatchedDepth !== false;
    let registeredCount = 0;

    root.traverse((obj) => {
      if (!obj.isMesh) return;
      if (obj.userData?.csmOptOut === true) return;

      if (attachBatchedDepth && obj.isBatchedMesh && obj.castShadow && !obj.customDepthMaterial?.userData?.csmSafeBatchedDepth) {
        obj.customDepthMaterial?.dispose?.();
        obj.customDepthMaterial = createBatchedDepthMaterial();
      }

      if (skipNonReceivers && obj.receiveShadow === false) {
        return;
      }

      if (obj.material) {
        registeredCount += this.setupMaterial(obj.material, options);
      }
    });

    return registeredCount;
  }

  /**
   * Creates or returns an optional CSM debug frustum helper.
   * @returns {CSMHelper}
   */
  createHelper() {
    if (!this._helper && this.csm) {
      this._helper = new CSMHelper(this.csm);
    }
    return this._helper;
  }

  /**
   * Per-frame cascade shadow camera matrix synchronization (call prior to rendering).
   */
  update() {
    if (this.disposed || !this.csm) return;
    this.csm.update();
    if (this._helper) {
      this._helper.update();
    }
  }

  /**
   * Recomputes cascade split frustums after camera FOV, aspect, near, or far changes.
   */
  updateFrustums() {
    if (this.disposed || !this.csm) return;
    this.csm.updateFrustums();
  }

  /**
   * Updates the normalized directional sun light vector across all cascades.
   * @param {THREE.Vector3} vec3
   */
  setLightDirection(vec3) {
    if (this.disposed || !this.csm || !vec3) return;
    this.csm.lightDirection.copy(vec3).normalize();
  }

  /**
   * Updates light color and directional intensity across all cascade lights.
   * @param {THREE.ColorRepresentation} color
   * @param {number} totalIntensity
   */
  setLightColorAndIntensity(color, totalIntensity) {
    if (this.disposed || !this.csm) return;

    const lightCount = Math.max(1, this.csm.lights.length);
    const perLightIntensity =
      typeof totalIntensity === 'number'
        ? this.distributeIntensity
          ? totalIntensity / lightCount
          : totalIntensity
        : undefined;

    if (perLightIntensity !== undefined) {
      this.csm.lightIntensity = perLightIntensity;
    }

    for (const light of this.csm.lights) {
      if (color !== undefined && color !== null) {
        light.color.set(color);
      }
      if (perLightIntensity !== undefined) {
        light.intensity = perLightIntensity;
      }
    }
  }

  /**
   * Thoroughly disposes CSM shader bindings, shadow map WebGLRenderTargets,
   * directional cascade lights, targets, and optional debug helpers.
   */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;

    if (this._helper) {
      if (this._helper.parent) {
        this._helper.parent.remove(this._helper);
      }
      this._helper.dispose?.();
      this._helper = null;
    }

    if (this.csm) {
      const lights = [...this.csm.lights];
      this.csm.dispose();
      // Car and furniture templates can survive a trip. Do not retain our
      // CSM, scene or chained shader callbacks on the shared materials.
      for (const [mat, [compile, key]] of this.originalHooks) {
        mat.onBeforeCompile = compile;
        mat.customProgramCacheKey = key;
        delete mat.userData.csmRegistered;
        mat.needsUpdate = true;
      }
      this.originalHooks.clear();

      for (const light of lights) {
        if (light.shadow) {
          if (light.shadow.map) {
            light.shadow.map.depthTexture?.dispose?.();
            light.shadow.map.dispose();
            light.shadow.map = null;
          }
          if (light.shadow.mapPass) {
            light.shadow.mapPass.dispose();
            light.shadow.mapPass = null;
          }
        }
        if (light.target && light.target.parent) {
          light.target.parent.remove(light.target);
        }
        if (light.parent) {
          light.parent.remove(light);
        }
        light.dispose?.();
      }

      this.csm.lights.length = 0;
      this.csm.frustums.length = 0;
      this.csm.breaks.length = 0;
      this.csm = null;
    }
  }
}

/**
 * Convenience factory creating a configured Stage A CSMLightingManager.
 * @param {THREE.Object3D} scene
 * @param {THREE.Camera} camera
 * @param {object} [options={}]
 * @returns {CSMLightingManager}
 */
export function setupCascadedShadows(scene, camera, options = {}) {
  return new CSMLightingManager(scene, camera, options);
}

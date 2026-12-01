/**
 * SceneDisposer.js
 *
 * Exhaustive GPU resource teardown utility for Cyberpunk Megapolis SPA scene transitions.
 * Recursively disposes geometries, BatchedMeshes, InstancedMeshes, SkinnedMesh skeletons,
 * materials, PBR & shader uniform textures (respecting protected/persistent shared textures),
 * light shadow maps, scene environment/background textures, and EffectComposer pass render targets.
 *
 * Strictly preserves the persistent WebGLRenderer context (never disposes the renderer).
 */

export const MATERIAL_TEXTURE_PROPERTIES = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'lightMap',
  'envMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularIntensityMap',
  'specularColorMap',
  'transmissionMap',
  'thicknessMap',
  'displacementMap',
  'gradientMap',
  'matcap',
  'anisotropyMap',
];

function isInCollection(item, collection) {
  if (!item || !collection) return false;
  if (typeof collection.has === 'function') return collection.has(item);
  if (Array.isArray(collection)) return collection.includes(item);
  return false;
}

function isProtectedTexture(tex, protectedTextures) {
  if (!tex) return true;
  if (tex.userData?.persistent === true) return true;
  return isInCollection(tex, protectedTextures);
}

function isRenderTarget(obj) {
  return Boolean(
    obj &&
    (obj.isWebGLRenderTarget === true ||
      obj.isRenderTarget === true ||
      obj.isWebGLCubeRenderTarget === true ||
      obj.isWebGL3DRenderTarget === true ||
      obj.isWebGLArrayRenderTarget === true)
  );
}

/**
 * Safely disposes a single Three.js Texture unless protected or already disposed in this pass.
 */
export function disposeTexture(tex, options = {}, tracking = null) {
  if (!tex || typeof tex.dispose !== 'function') return false;
  if (isProtectedTexture(tex, options.protectedTextures)) return false;

  if (tracking?.textures) {
    if (tracking.textures.has(tex)) return false;
    tracking.textures.add(tex);
  }

  tex.dispose();
  return true;
}

/**
 * Safely disposes a Three.js Material and all of its attached texture slots & uniform textures.
 */
export function disposeMaterial(material, options = {}, tracking = null) {
  if (!material || typeof material.dispose !== 'function') return false;

  // 1. Standard PBR & classic material texture slots
  for (let i = 0; i < MATERIAL_TEXTURE_PROPERTIES.length; i++) {
    const prop = MATERIAL_TEXTURE_PROPERTIES[i];
    const tex = material[prop];
    if (tex && (tex.isTexture || typeof tex.dispose === 'function')) {
      disposeTexture(tex, options, tracking);
    }
  }

  // 2. Any additional custom direct texture properties on the material
  for (const value of Object.values(material)) {
    if (value && value.isTexture) {
      disposeTexture(value, options, tracking);
    }
  }

  // 3. ShaderMaterial / RawShaderMaterial uniform textures
  if (material.uniforms && typeof material.uniforms === 'object') {
    for (const uniform of Object.values(material.uniforms)) {
      const val = uniform?.value;
      if (!val) continue;
      if (val.isTexture) {
        disposeTexture(val, options, tracking);
      } else if (isRenderTarget(val)) {
        disposeRenderTarget(val, tracking);
      } else if (Array.isArray(val)) {
        for (let i = 0; i < val.length; i++) {
          if (val[i]?.isTexture) {
            disposeTexture(val[i], options, tracking);
          } else if (isRenderTarget(val[i])) {
            disposeRenderTarget(val[i], tracking);
          }
        }
      }
    }
  }

  if (material.userData?.persistent === true || isInCollection(material, options.protectedMaterials)) {
    return false;
  }

  if (tracking?.materials) {
    if (tracking.materials.has(material)) return false;
    tracking.materials.add(material);
  }

  material.dispose();
  return true;
}

function disposeRenderTarget(target, tracking = null) {
  if (!target || typeof target.dispose !== 'function') return false;
  if (target.userData?.persistent === true) return false;

  if (tracking?.renderTargets) {
    if (tracking.renderTargets.has(target)) return false;
    tracking.renderTargets.add(target);
  }

  if (target.depthTexture && typeof target.depthTexture.dispose === 'function') {
    target.depthTexture.dispose();
  }
  target.dispose();
  return true;
}

/**
 * Disposes an EffectComposer (or PostProcessingPipeline wrapper) and all internal pass render targets.
 */
export function disposeComposer(composer, options = {}, tracking = null) {
  if (!composer) return;

  // Support wrapper pipelines (e.g. PostProcessingPipeline wrapping an inner EffectComposer)
  if (composer.composer && composer.composer !== composer) {
    disposeComposer(composer.composer, options, tracking);
  }

  const passes = Array.isArray(composer.passes) ? [...composer.passes] : [];

  for (const pass of passes) {
    if (!pass) continue;

    // 1. UnrealBloomPass mip chains & internal materials
    if (Array.isArray(pass.renderTargetsHorizontal)) {
      for (const rt of pass.renderTargetsHorizontal) disposeRenderTarget(rt, tracking);
    }
    if (Array.isArray(pass.renderTargetsVertical)) {
      for (const rt of pass.renderTargetsVertical) disposeRenderTarget(rt, tracking);
    }
    if (pass.renderTargetBright) {
      disposeRenderTarget(pass.renderTargetBright, tracking);
    }
    if (Array.isArray(pass.separableBlurMaterials)) {
      for (const mat of pass.separableBlurMaterials) disposeMaterial(mat, options, tracking);
    }
    if (pass.materialHighPassFilter) disposeMaterial(pass.materialHighPassFilter, options, tracking);
    if (pass.compositeMaterial) disposeMaterial(pass.compositeMaterial, options, tracking);
    if (pass.blendMaterial) disposeMaterial(pass.blendMaterial, options, tracking);
    if (pass.basic) disposeMaterial(pass.basic, options, tracking);

    // 2. GTAOPass internal targets, noise textures & materials
    if (pass.gtaoRenderTarget) disposeRenderTarget(pass.gtaoRenderTarget, tracking);
    if (pass.pdRenderTarget) disposeRenderTarget(pass.pdRenderTarget, tracking);
    if (pass.normalRenderTarget) disposeRenderTarget(pass.normalRenderTarget, tracking);
    if (pass.depthRenderTarget) disposeRenderTarget(pass.depthRenderTarget, tracking);
    if (pass.beautyRenderTarget) disposeRenderTarget(pass.beautyRenderTarget, tracking);
    if (pass.noiseTexture) disposeTexture(pass.noiseTexture, options, tracking);
    if (pass.pdNoiseTexture) disposeTexture(pass.pdNoiseTexture, options, tracking);
    if (pass.sampleNoiseTexture) disposeTexture(pass.sampleNoiseTexture, options, tracking);
    if (pass.gtaoMaterial) disposeMaterial(pass.gtaoMaterial, options, tracking);
    if (pass.pdMaterial) disposeMaterial(pass.pdMaterial, options, tracking);
    if (pass.normalMaterial) disposeMaterial(pass.normalMaterial, options, tracking);
    if (pass.copyMaterial) disposeMaterial(pass.copyMaterial, options, tracking);
    if (pass.depthRenderMaterial) disposeMaterial(pass.depthRenderMaterial, options, tracking);

    // 3. LUTPass 3D/2D LUT textures
    if (pass.lut && pass.lut.isTexture) {
      disposeTexture(pass.lut, options, tracking);
    }

    // 4. Generic scan for any other pass-owned WebGLRenderTargets or ShaderMaterials (e.g. BokehPass, ShaderPass)
    for (const val of Object.values(pass)) {
      if (!val) continue;
      if (isRenderTarget(val)) {
        disposeRenderTarget(val, tracking);
      } else if (Array.isArray(val)) {
        for (let i = 0; i < val.length; i++) {
          if (isRenderTarget(val[i])) {
            disposeRenderTarget(val[i], tracking);
          }
        }
      } else if (val.isMaterial) {
        disposeMaterial(val, options, tracking);
      }
    }

    if (pass.fsQuad && typeof pass.fsQuad.dispose === 'function') {
      pass.fsQuad.dispose();
    }

    if (typeof pass.dispose === 'function') {
      try {
        pass.dispose();
      } catch (_) {
        // Ignore duplicate disposal errors on custom passes
      }
    }
  }

  if (Array.isArray(composer.passes)) {
    composer.passes.length = 0;
  }

  // Dispose EffectComposer ping-pong buffers & internal copyPass
  if (composer.renderTarget1) disposeRenderTarget(composer.renderTarget1, tracking);
  if (composer.renderTarget2) disposeRenderTarget(composer.renderTarget2, tracking);
  if (composer.writeBuffer && composer.writeBuffer !== composer.renderTarget1 && composer.writeBuffer !== composer.renderTarget2) {
    disposeRenderTarget(composer.writeBuffer, tracking);
  }
  if (composer.readBuffer && composer.readBuffer !== composer.renderTarget1 && composer.readBuffer !== composer.renderTarget2) {
    disposeRenderTarget(composer.readBuffer, tracking);
  }
  if (composer.copyPass) {
    if (composer.copyPass.material) disposeMaterial(composer.copyPass.material, options, tracking);
    composer.copyPass.dispose?.();
  }

  if (typeof composer.dispose === 'function') {
    try {
      composer.dispose();
    } catch (_) {
      // Ignore if inner targets were already disposed above
    }
  }
}

export class SceneDisposer {
  /**
   * Recursively disposes a Three.js Scene, all descendant GPU resources, and an optional EffectComposer.
   *
   * @param {THREE.Scene|THREE.Object3D} scene
   * @param {EffectComposer|Object|null} [composer=null]
   * @param {Object} [options={}]
   * @param {Set<THREE.Texture>} [options.protectedTextures] Shared textures to preserve across scenes
   * @param {Set<THREE.BufferGeometry>} [options.protectedGeometries] Shared geometries to preserve
   * @param {Set<THREE.Material>} [options.protectedMaterials] Shared materials to preserve
   * @returns {Object} Summary counts of disposed resources
   */
  static disposeScene(scene, composer = null, options = {}) {
    const tracking = {
      geometries: new Set(),
      materials: new Set(),
      textures: new Set(),
      renderTargets: new Set(),
      batchedMeshes: 0,
      instancedMeshes: 0,
    };

    if (scene && typeof scene.traverse === 'function') {
      const nodes = [];
      scene.traverse((obj) => {
        nodes.push(obj);
      });

      for (let i = 0; i < nodes.length; i++) {
        const obj = nodes[i];
        if (!obj) continue;

        // 1. BatchedMesh (guarding Three.js r173 _matricesTexture against double-dispose)
        if (obj.isBatchedMesh) {
          if (obj._matricesTexture !== null && obj._matricesTexture !== undefined) {
            obj.dispose();
          } else {
            obj.geometry?.dispose?.();
            obj._indirectTexture?.dispose?.();
            obj._colorsTexture?.dispose?.();
          }
          if (obj.geometry) tracking.geometries.add(obj.geometry);
          tracking.batchedMeshes++;
        } else if (obj.isInstancedMesh) {
          // 2. InstancedMesh (frees instanceMatrix / instanceColor GL buffers & morphTexture)
          if (typeof obj.dispose === 'function') {
            obj.dispose();
          }
          tracking.instancedMeshes++;
        }

        // 3. SkinnedMesh skeleton bone DataTexture
        if (obj.isSkinnedMesh && obj.skeleton && typeof obj.skeleton.dispose === 'function') {
          obj.skeleton.dispose();
        }

        // 4. Light shadow map render targets
        if (obj.isLight) {
          if (obj.shadow) {
            if (obj.shadow.map) disposeRenderTarget(obj.shadow.map, tracking);
            if (obj.shadow.mapPass) disposeRenderTarget(obj.shadow.mapPass, tracking);
            obj.shadow.dispose?.();
          }
          obj.dispose?.();
        }

        // 5. Custom depth / distance materials (critical for BatchedMesh & CSM casters)
        if (obj.customDepthMaterial) {
          disposeMaterial(obj.customDepthMaterial, options, tracking);
          obj.customDepthMaterial = null;
        }
        if (obj.customDistanceMaterial) {
          disposeMaterial(obj.customDistanceMaterial, options, tracking);
          obj.customDistanceMaterial = null;
        }

        // 6. Geometry
        if (
          obj.geometry &&
          typeof obj.geometry.dispose === 'function' &&
          obj.geometry.userData?.persistent !== true &&
          !isInCollection(obj.geometry, options.protectedGeometries)
        ) {
          if (!tracking.geometries.has(obj.geometry)) {
            tracking.geometries.add(obj.geometry);
            obj.geometry.dispose();
          }
        }

        // 7. Single or multi-material array
        if (obj.material) {
          if (Array.isArray(obj.material)) {
            for (let m = 0; m < obj.material.length; m++) {
              disposeMaterial(obj.material[m], options, tracking);
            }
          } else {
            disposeMaterial(obj.material, options, tracking);
          }
        }
      }

      // 8. Scene environment & background textures (e.g. PMREM / equirectangular sky)
      if (scene.environment) {
        if (scene.environment.isTexture || typeof scene.environment.dispose === 'function') {
          disposeTexture(scene.environment, options, tracking);
        }
        scene.environment = null;
      }

      if (scene.background) {
        if (scene.background.isTexture || typeof scene.background.dispose === 'function') {
          disposeTexture(scene.background, options, tracking);
          scene.background = null;
        }
      }

      if (scene.userData?.environmentTarget && isRenderTarget(scene.userData.environmentTarget)) {
        disposeRenderTarget(scene.userData.environmentTarget, tracking);
        scene.userData.environmentTarget = null;
      }

      // 9. Detach all children from scene root
      while (scene.children && scene.children.length > 0) {
        scene.remove(scene.children[scene.children.length - 1]);
      }
    }

    // 10. Post-processing EffectComposer & internal pass render targets
    if (composer) {
      disposeComposer(composer, options, tracking);
    }

    // 11. Release decoded ImageBitmap CPU allocations for non-persistent textures
    if (typeof ImageBitmap !== 'undefined') {
      for (const tex of tracking.textures) {
        if (!tex || isProtectedTexture(tex, options.protectedTextures)) continue;
        if (tex.image instanceof ImageBitmap) {
          try {
            tex.image.close();
          } catch (_) {
            // Ignore already-closed ImageBitmap
          }
          tex.image = null;
        } else if (Array.isArray(tex.image)) {
          for (let i = 0; i < tex.image.length; i++) {
            if (tex.image[i] instanceof ImageBitmap) {
              try {
                tex.image[i].close();
              } catch (_) {
                // Ignore already-closed ImageBitmap
              }
              tex.image[i] = null;
            }
          }
        }
      }
    }

    return {
      geometries: tracking.geometries.size,
      materials: tracking.materials.size,
      textures: tracking.textures.size,
      renderTargets: tracking.renderTargets.size,
      batchedMeshes: tracking.batchedMeshes,
      instancedMeshes: tracking.instancedMeshes,
    };
  }

  static disposeComposer(composer, options = {}) {
    return disposeComposer(composer, options);
  }

  static disposeMaterial(material, options = {}) {
    return disposeMaterial(material, options);
  }

  static disposeTexture(texture, options = {}) {
    return disposeTexture(texture, options);
  }
}

export default SceneDisposer;

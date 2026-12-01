import * as THREE from 'three';

const SHARED_MATERIAL_PROPS = Object.freeze([
  'name',
  'side',
  'shadowSide',
  'flatShading',
  'vertexColors',
  'fog',
  'transparent',
  'opacity',
  'alphaTest',
  'alphaHash',
  'alphaToCoverage',
  'blending',
  'premultipliedAlpha',
  'depthTest',
  'depthWrite',
  'polygonOffset',
  'polygonOffsetFactor',
  'polygonOffsetUnits',
  'dithering',
  'toneMapped',
  'roughness',
  'metalness',
  'envMapIntensity',
  'emissiveIntensity',
  'map',
  'alphaMap',
  'aoMap',
  'aoMapIntensity',
  'bumpMap',
  'bumpScale',
  'displacementMap',
  'displacementScale',
  'displacementBias',
  'emissiveMap',
  'envMap',
  'lightMap',
  'lightMapIntensity',
  'metalnessMap',
  'normalMap',
  'normalMapType',
  'roughnessMap',
]);

/**
 * Returns true if a material uses a custom shader or non-CSM `onBeforeCompile` hook
 * that must not be overwritten during automated scene PBR calibration.
 *
 * @param {THREE.Material | null | undefined} mat
 * @returns {boolean}
 */
export function hasCustomShaderHook(mat) {
  if (!mat || !mat.isMaterial) return false;
  if (mat.isShaderMaterial || mat.isRawShaderMaterial) return true;
  const hasHook =
    typeof mat.onBeforeCompile === 'function' &&
    mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile;
  if (!hasHook) return false;
  return mat.userData?.csmRegistered !== true;
}

function copyStandardProperties(src, dst) {
  for (const key of SHARED_MATERIAL_PROPS) {
    if (src[key] !== undefined && key in dst) {
      dst[key] = src[key];
    }
  }
  if (src.color && dst.color) dst.color.copy(src.color);
  if (src.emissive && dst.emissive) dst.emissive.copy(src.emissive);
  if (src.normalScale && dst.normalScale) dst.normalScale.copy(src.normalScale);
  dst.userData = { ...(src.userData || {}) };

  if (
    typeof src.onBeforeCompile === 'function' &&
    src.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile
  ) {
    dst.onBeforeCompile = src.onBeforeCompile;
  }
  if (typeof src.customProgramCacheKey === 'function') {
    dst.customProgramCacheKey = src.customProgramCacheKey;
  }
}

function ensureMapColorSpaces(mat) {
  if (mat.map && (!mat.map.colorSpace || mat.map.colorSpace === THREE.NoColorSpace)) {
    mat.map.colorSpace = THREE.SRGBColorSpace;
  }
  if (
    mat.emissiveMap &&
    (!mat.emissiveMap.colorSpace || mat.emissiveMap.colorSpace === THREE.NoColorSpace)
  ) {
    mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
  }
  for (const dataKey of ['normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'clearcoatNormalMap']) {
    const tex = mat[dataKey];
    if (tex && tex.colorSpace === THREE.SRGBColorSpace) {
      tex.colorSpace = THREE.LinearSRGBColorSpace;
    }
  }
}

/**
 * Creates a physically calibrated `MeshPhysicalMaterial` for wet cyberpunk asphalt
 * and rain-slicked pavements (standing water clearcoat + thin-film oil iridescence).
 *
 * @param {THREE.MeshPhysicalMaterialParameters} [mapsAndOpts={}]
 * @returns {THREE.MeshPhysicalMaterial}
 */
export function createWetAsphaltMaterial(mapsAndOpts = {}) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x1e2024,
    roughness: 0.35,
    metalness: 0.08,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    iridescence: 0.65,
    iridescenceIOR: 1.33,
    iridescenceThicknessRange: [120, 380],
    envMapIntensity: 1.15,
    ...mapsAndOpts,
  });

  ensureMapColorSpaces(mat);
  mat.userData = { ...(mat.userData || {}), pbrRole: 'wetAsphalt', pbrCalibrated: true };
  return mat;
}

/**
 * Calibrates an existing material in-place (if `MeshPhysicalMaterial`) or upgrades
 * a `MeshStandardMaterial` into a wet asphalt `MeshPhysicalMaterial`, preserving
 * all texture maps, normal scales, and custom `onBeforeCompile` hooks.
 *
 * @param {THREE.Material} mat
 * @param {THREE.MeshPhysicalMaterialParameters} [overrides={}]
 * @returns {THREE.MeshPhysicalMaterial}
 */
export function upgradeToWetAsphalt(mat, overrides = {}) {
  if (!mat || !mat.isMaterial) {
    return createWetAsphaltMaterial(overrides);
  }

  let target = mat;
  if (!mat.isMeshPhysicalMaterial) {
    target = new THREE.MeshPhysicalMaterial();
    copyStandardProperties(mat, target);
  }

  target.roughness = overrides.roughness ?? 0.35;
  target.metalness = overrides.metalness ?? (mat.metalness ?? 0.08);
  target.clearcoat = overrides.clearcoat ?? 0.85;
  target.clearcoatRoughness = overrides.clearcoatRoughness ?? 0.12;
  target.iridescence = overrides.iridescence ?? 0.65;
  target.iridescenceIOR = overrides.iridescenceIOR ?? 1.33;
  target.iridescenceThicknessRange = overrides.iridescenceThicknessRange ?? [120, 380];
  target.envMapIntensity = overrides.envMapIntensity ?? 1.15;
  if (overrides.color !== undefined) {
    target.color.set(overrides.color);
  }

  ensureMapColorSpaces(target);
  target.userData = { ...(target.userData || {}), pbrRole: 'wetAsphalt', pbrCalibrated: true };
  target.needsUpdate = true;
  return target;
}

/**
 * Creates a physically refractive `MeshPhysicalMaterial` for architectural curtain walls,
 * skylights, balustrades, and museum display cases (`transparent: false` avoids alpha-sort
 * overdraw defects while enabling Three.js's volume transmission pass).
 *
 * @param {THREE.MeshPhysicalMaterialParameters} [opts={}]
 * @returns {THREE.MeshPhysicalMaterial}
 */
export function createArchitecturalGlassMaterial(opts = {}) {
  const {
    attenuationColor = 0xdff4ff,
    attenuationDistance = 4.0,
    ...rest
  } = opts;

  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    transmission: 0.94,
    transparent: false,
    opacity: 1.0,
    depthWrite: true,
    ior: 1.52,
    roughness: 0.05,
    metalness: 0.0,
    thickness: 0.12,
    envMapIntensity: 1.2,
    specularIntensity: 1.0,
    attenuationColor: new THREE.Color(attenuationColor),
    attenuationDistance,
    ...rest,
  });

  ensureMapColorSpaces(mat);
  mat.userData = { ...(mat.userData || {}), pbrRole: 'glass', pbrCalibrated: true };
  return mat;
}

/**
 * Calibrates an existing material in-place (if `MeshPhysicalMaterial`) or upgrades
 * a legacy alpha-blended glass material to refractive physical transmission glass.
 *
 * @param {THREE.Material} mat
 * @param {THREE.MeshPhysicalMaterialParameters} [overrides={}]
 * @returns {THREE.MeshPhysicalMaterial}
 */
export function upgradeToPhysicalGlass(mat, overrides = {}) {
  if (!mat || !mat.isMaterial) {
    return createArchitecturalGlassMaterial(overrides);
  }

  let target = mat;
  if (!mat.isMeshPhysicalMaterial) {
    target = new THREE.MeshPhysicalMaterial();
    copyStandardProperties(mat, target);
  }

  target.transmission = overrides.transmission ?? 0.94;
  target.transparent = overrides.transparent ?? false;
  target.opacity = overrides.opacity ?? 1.0;
  target.depthWrite = overrides.depthWrite ?? true;
  target.ior = overrides.ior ?? 1.52;
  target.roughness = overrides.roughness ?? 0.05;
  target.metalness = overrides.metalness ?? 0.0;
  target.thickness = overrides.thickness ?? 0.12;
  target.envMapIntensity = overrides.envMapIntensity ?? 1.2;
  target.specularIntensity = overrides.specularIntensity ?? 1.0;

  if (overrides.color !== undefined) {
    target.color.set(overrides.color);
  } else if (target.color.r < 0.5 && target.color.g < 0.5 && target.color.b < 0.5) {
    target.color.setHex(0xffffff);
  }

  if (overrides.attenuationColor !== undefined) {
    target.attenuationColor.set(overrides.attenuationColor);
  }
  if (overrides.attenuationDistance !== undefined) {
    target.attenuationDistance = overrides.attenuationDistance;
  }

  ensureMapColorSpaces(target);
  target.userData = { ...(target.userData || {}), pbrRole: 'glass', pbrCalibrated: true };
  target.needsUpdate = true;
  return target;
}

/**
 * Creates a calibrated HDR emissive neon material (`emissiveIntensity = 4.5`,
 * `toneMapped = false`) designed to trigger `UnrealBloomPass` above threshold `1.1`.
 *
 * @param {THREE.ColorRepresentation} [hexColor=0x00f0ff]
 * @param {number} [intensity=4.5]
 * @param {THREE.MeshStandardMaterialParameters} [opts={}]
 * @returns {THREE.MeshStandardMaterial}
 */
export function createHDRNeonMaterial(hexColor = 0x00f0ff, intensity = 4.5, opts = {}) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x06070a,
    emissive: new THREE.Color(hexColor),
    emissiveIntensity: intensity,
    roughness: 0.25,
    metalness: 0.0,
    toneMapped: false,
    ...opts,
  });
  ensureMapColorSpaces(mat);
  mat.userData = { ...(mat.userData || {}), pbrRole: 'neon', pbrCalibrated: true };
  return mat;
}

/**
 * Calibrates a `Material`, array of `Material`s, or `Object3D` subtree for true HDR
 * neon radiance (`emissiveIntensity = intensity`, `toneMapped = false`) exceeding
 * `UnrealBloomPass`'s `1.1` high-pass threshold without blowing out sunlit walls.
 *
 * @param {THREE.Material | THREE.Material[] | THREE.Object3D} materialOrObject
 * @param {number} [intensity=4.5]
 * @param {{ toneMapped?: boolean, color?: THREE.ColorRepresentation }} [options={}]
 * @returns {THREE.Material | THREE.Material[] | THREE.Object3D}
 */
export function calibrateHDRNeon(materialOrObject, intensity = 4.5, options = {}) {
  if (!materialOrObject) return materialOrObject;

  if (Array.isArray(materialOrObject)) {
    for (const item of materialOrObject) {
      calibrateHDRNeon(item, intensity, options);
    }
    return materialOrObject;
  }

  if (materialOrObject.isObject3D) {
    const visited = new Set();
    materialOrObject.traverse((node) => {
      if (!node.isMesh || !node.material) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of mats) {
        if (m && !visited.has(m)) {
          visited.add(m);
          calibrateHDRNeon(m, intensity, options);
        }
      }
    });
    return materialOrObject;
  }

  const mat = materialOrObject;
  if (!mat.isMaterial) return mat;

  const safeIntensity = Number.isFinite(intensity) && intensity > 0 ? intensity : 4.5;
  const toneMapped = options.toneMapped ?? false;

  if ('emissive' in mat && mat.emissive) {
    if (options.color !== undefined) {
      mat.emissive.set(options.color);
    } else if (
      mat.emissive.r === 0 &&
      mat.emissive.g === 0 &&
      mat.emissive.b === 0 &&
      !mat.emissiveMap &&
      mat.color
    ) {
      mat.emissive.copy(mat.color);
      mat.color.setHex(0x06070a);
    }
    mat.emissiveIntensity = safeIntensity;
    mat.toneMapped = toneMapped;
  } else if (mat.isMeshBasicMaterial && mat.color) {
    if (options.color !== undefined) {
      mat.color.set(options.color);
    }
    const maxChannel = Math.max(mat.color.r, mat.color.g, mat.color.b, 1e-4);
    const scale = safeIntensity / maxChannel;
    mat.color.multiplyScalar(scale);
    mat.toneMapped = toneMapped;
  }

  ensureMapColorSpaces(mat);
  mat.userData = { ...(mat.userData || {}), pbrRole: 'neon', pbrCalibrated: true };
  mat.needsUpdate = true;
  return mat;
}

const DEFAULT_ASPHALT_RE = /(wet[_-\s]?asphalt|asphalt[_-\s]?wet|rain[_-\s]?road)/i;
const DEFAULT_GLASS_RE = /(arch[_-\s]?glass|curtain[_-\s]?wall|display[_-\s]?glass|showcase[_-\s]?glass|physical[_-\s]?glass)/i;
const DEFAULT_NEON_RE = /(neon|holo[_-\s]?sign|emissive[_-\s]?sign|cyber[_-\s]?glow)/i;

/**
 * Traverses a `THREE.Scene` / `Object3D` and calibrates tagged (`userData.pbrRole`) or
 * named PBR materials in-place or via safe replacement, strictly skipping custom
 * `ShaderMaterial`, `RawShaderMaterial`, and custom `onBeforeCompile` hooks so scene
 * procedural shaders (wind foliage, ocean foam, rugs) are never broken.
 *
 * @param {THREE.Object3D} scene
 * @param {object} [options={}]
 * @returns {{ wetAsphaltCount: number, glassCount: number, neonCount: number, skippedCustomShaderCount: number }}
 */
export function calibrateScenePBR(scene, options = {}) {
  const stats = {
    wetAsphaltCount: 0,
    glassCount: 0,
    neonCount: 0,
    skippedCustomShaderCount: 0,
  };

  if (!scene || !scene.traverse) return stats;

  const asphaltPattern = options.asphaltPattern ?? DEFAULT_ASPHALT_RE;
  const glassPattern = options.glassPattern ?? DEFAULT_GLASS_RE;
  const neonPattern = options.neonPattern ?? DEFAULT_NEON_RE;
  const neonIntensity = options.neonIntensity ?? 4.5;
  const disposeReplaced = options.disposeReplaced === true;

  const upgradedCache = new Map();
  const calibratedSet = new Set();

  const classifyRole = (mat, mesh) => {
    const explicitRole = mat.userData?.pbrRole ?? mesh.userData?.pbrRole;
    if (explicitRole) return explicitRole;

    const label = `${mat.name || ''} ${mesh.name || ''}`.trim();
    if (!label) return null;
    if (asphaltPattern && asphaltPattern.test(label)) return 'wetAsphalt';
    if (glassPattern && glassPattern.test(label)) return 'glass';
    if (neonPattern && neonPattern.test(label)) return 'neon';
    return null;
  };

  const processMaterial = (mat, mesh) => {
    if (!mat || !mat.isMaterial) return mat;
    if (upgradedCache.has(mat)) return upgradedCache.get(mat);

    const role = classifyRole(mat, mesh);
    if (!role) return mat;

    if (hasCustomShaderHook(mat)) {
      stats.skippedCustomShaderCount++;
      upgradedCache.set(mat, mat);
      return mat;
    }

    let result = mat;
    if (role === 'wetAsphalt') {
      result = upgradeToWetAsphalt(mat, options.wetAsphaltOptions);
      if (!calibratedSet.has(result)) {
        calibratedSet.add(result);
        stats.wetAsphaltCount++;
      }
    } else if (role === 'glass') {
      result = upgradeToPhysicalGlass(mat, options.glassOptions);
      if (!calibratedSet.has(result)) {
        calibratedSet.add(result);
        stats.glassCount++;
      }
    } else if (role === 'neon') {
      result = calibrateHDRNeon(mat, neonIntensity, options.neonOptions);
      if (!calibratedSet.has(result)) {
        calibratedSet.add(result);
        stats.neonCount++;
      }
    }

    upgradedCache.set(mat, result);
    if (disposeReplaced && result !== mat) {
      mat.dispose();
    }
    return result;
  };

  scene.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    if (obj.userData?.skipPBRCalibration === true) return;

    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map((m) => processMaterial(m, obj));
    } else {
      obj.material = processMaterial(obj.material, obj);
    }
  });

  return stats;
}

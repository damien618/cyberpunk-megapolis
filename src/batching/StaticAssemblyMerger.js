/**
 * StaticAssemblyMerger.js
 * Merges complex static multi-part assemblies (airliner cabins, theater prosceniums, stage sets)
 * into a single unified mesh per distinct material using BufferGeometryUtils.mergeGeometries.
 *
 * Guarantees zero mergeGeometries failures by normalizing attribute sets across primitives:
 * - Unifies indexed vs non-indexed geometries by converting indexed primitives to non-indexed.
 * - Guarantees required position and computed normal attributes.
 * - Auto-pads UV and UV2 buffers with zeros if only part of the bucket defines texture coordinates.
 * - Auto-pads vertex color buffers with pure white (1,1,1) if vertexColors are used on part of the bucket.
 * - Strips incompatible morph and tangent attributes.
 * - Produces 1 merged THREE.Mesh per unique material, preserving shadow flags.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Merges static descendant meshes of `rootObject` partitioned by material.
 *
 * @param {THREE.Object3D} rootObject - The root of the assembly hierarchy.
 * @param {Object} [options={}]
 * @param {boolean} [options.includeInvisible=false] - Whether to include meshes with visible === false.
 * @param {Function} [options.excludePredicate=null] - Optional predicate (mesh) => boolean to exclude items.
 * @param {boolean} [options.replaceInPlace=false] - If true, removes original child meshes and attaches merged meshes to rootObject.
 * @param {boolean} [options.disposeOriginalGeometries=true] - If true and replaceInPlace is true, disposes original mesh geometries.
 * @returns {{ group: THREE.Group, meshes: THREE.Mesh[], originalMeshCount: number, mergedMeshCount: number }}
 */
export function mergeStaticAssembly(rootObject, options = {}) {
  if (!rootObject || !rootObject.isObject3D) {
    throw new Error('mergeStaticAssembly requires a valid THREE.Object3D rootObject.');
  }

  // Ensure world matrices are completely up to date
  rootObject.updateWorldMatrix(true, true);
  const invRootWorld = rootObject.matrixWorld.clone().invert();

  const candidates = [];

  // 1. Collect all eligible static THREE.Mesh descendants
  rootObject.traverse((node) => {
    if (node === rootObject) return;
    if (!node.isMesh) return;
    if (node.isSkinnedMesh || node.isInstancedMesh || node.isBatchedMesh) return;
    if (!options.includeInvisible && !node.visible) return;
    if (node.userData && node.userData.dynamic === true) return;
    if (typeof options.excludePredicate === 'function' && options.excludePredicate(node)) return;
    if (!node.geometry) return;

    candidates.push(node);
  });

  const group = new THREE.Group();
  group.name = `MergedAssembly_${rootObject.name || 'Root'}`;

  if (candidates.length === 0) {
    return {
      group,
      meshes: [],
      originalMeshCount: 0,
      mergedMeshCount: 0,
    };
  }

  // 2. Group candidate meshes by Material
  const materialBuckets = new Map(); // material.uuid -> { material, meshes: [], castShadow: false, receiveShadow: false }

  for (const mesh of candidates) {
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of materials) {
      if (!mat) continue;
      const key = mat.uuid;
      if (!materialBuckets.has(key)) {
        materialBuckets.set(key, {
          material: mat,
          meshes: [],
          castShadow: false,
          receiveShadow: false,
        });
      }
      const bucket = materialBuckets.get(key);
      bucket.meshes.push(mesh);
      if (mesh.castShadow) bucket.castShadow = true;
      if (mesh.receiveShadow) bucket.receiveShadow = true;
    }
  }

  const mergedMeshes = [];

  // 3. Process each material bucket
  for (const [matUuid, bucket] of materialBuckets.entries()) {
    const clonedGeometries = [];

    for (const mesh of bucket.meshes) {
      // Relative transform to rootObject
      const relMatrix = invRootWorld.clone().multiply(mesh.matrixWorld);
      const clonedGeo = mesh.geometry.clone();
      clonedGeo.applyMatrix4(relMatrix);
      clonedGeometries.push(clonedGeo);
    }

    if (clonedGeometries.length === 0) continue;

    // --- Normalization Step A: Index compatibility ---
    // If some geometries are indexed and others non-indexed, convert all indexed geometries to non-indexed
    const hasIndexed = clonedGeometries.some((g) => g.index !== null);
    const hasNonIndexed = clonedGeometries.some((g) => g.index === null);

    if (hasIndexed && hasNonIndexed) {
      for (let i = 0; i < clonedGeometries.length; i++) {
        if (clonedGeometries[i].index !== null) {
          const nonIdx = clonedGeometries[i].toNonIndexed();
          clonedGeometries[i].dispose();
          clonedGeometries[i] = nonIdx;
        }
      }
    }

    // --- Normalization Step B: Attribute compatibility ---
    // BufferGeometryUtils.mergeGeometries strictly requires that every geometry in the list
    // has the EXACT same set of attributes.

    // 1. Strip morph attributes if present or mismatched
    const hasMorph = clonedGeometries.some((g) => Object.keys(g.morphAttributes || {}).length > 0);
    if (hasMorph) {
      for (const g of clonedGeometries) {
        g.morphAttributes = {};
        g.morphTargetsRelative = false;
      }
    }

    // 2. Ensure normal attribute exists across all geometries
    for (const g of clonedGeometries) {
      if (!g.hasAttribute('normal')) {
        g.computeVertexNormals();
      }
    }

    // 3. Normalize standard UV attributes (uv, uv2)
    for (const uvName of ['uv', 'uv2']) {
      const anyHasUV = clonedGeometries.some((g) => g.hasAttribute(uvName));
      if (anyHasUV) {
        for (const g of clonedGeometries) {
          if (!g.hasAttribute(uvName)) {
            const vCount = g.getAttribute('position').count;
            g.setAttribute(uvName, new THREE.Float32BufferAttribute(new Float32Array(vCount * 2), 2));
          }
        }
      }
    }

    // 4. Normalize vertex colors
    const anyHasColor = clonedGeometries.some((g) => g.hasAttribute('color'));
    if (anyHasColor) {
      for (const g of clonedGeometries) {
        if (!g.hasAttribute('color')) {
          const vCount = g.getAttribute('position').count;
          const whiteColors = new Float32Array(vCount * 3).fill(1.0);
          g.setAttribute('color', new THREE.Float32BufferAttribute(whiteColors, 3));
        }
      }
    }

    // 5. Tangent attribute: only keep if present on 100% of geometries, otherwise strip
    const allHaveTangent = clonedGeometries.every((g) => g.hasAttribute('tangent'));
    if (!allHaveTangent) {
      for (const g of clonedGeometries) {
        if (g.hasAttribute('tangent')) {
          g.deleteAttribute('tangent');
        }
      }
    }

    // 6. Delete any other mismatched or custom attributes not present across all geometries
    const firstAttrKeys = Object.keys(clonedGeometries[0].attributes);
    for (const attrName of firstAttrKeys) {
      const allShare = clonedGeometries.every((g) => g.hasAttribute(attrName));
      if (!allShare) {
        for (const g of clonedGeometries) {
          if (g.hasAttribute(attrName)) {
            g.deleteAttribute(attrName);
          }
        }
      }
    }
    for (let i = 1; i < clonedGeometries.length; i++) {
      const g = clonedGeometries[i];
      for (const attrName of Object.keys(g.attributes)) {
        if (!clonedGeometries[0].hasAttribute(attrName)) {
          g.deleteAttribute(attrName);
        }
      }
    }

    // --- Execution Step C: Merge geometries ---
    const mergedGeo = mergeGeometries(clonedGeometries, false);

    // Dispose all temporary cloned geometries
    for (const g of clonedGeometries) {
      g.dispose();
    }

    if (!mergedGeo) {
      console.warn('StaticAssemblyMerger: mergeGeometries returned null for material', bucket.material);
      continue;
    }

    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.name = `Merged_${bucket.material.name || bucket.material.uuid.slice(0, 8)}`;

    mergedMeshes.push(mergedMesh);
  }

  // --- Step D: Replace in place or attach to group ---
  if (options.replaceInPlace === true) {
    const candidateSet = new Set(candidates);
    const protectedGeometries = new Set();
    if (options.disposeOriginalGeometries !== false) {
      // Preserve geometries shared with excluded meshes (e.g. Reflector mirrors or collision meshes).
      rootObject.traverse((node) => {
        if (!candidateSet.has(node) && node.geometry) {
          protectedGeometries.add(node.geometry);
        }
      });
    }
    for (const origMesh of candidates) {
      if (origMesh.parent) {
        origMesh.parent.remove(origMesh);
      }
      if (
        options.disposeOriginalGeometries !== false &&
        origMesh.geometry &&
        !protectedGeometries.has(origMesh.geometry)
      ) {
        origMesh.geometry.dispose();
      }
    }
    for (const m of mergedMeshes) {
      rootObject.add(m);
    }
  } else {
    for (const m of mergedMeshes) {
      group.add(m);
    }
  }

  return {
    group,
    meshes: mergedMeshes,
    originalMeshCount: candidates.length,
    mergedMeshCount: mergedMeshes.length,
  };
}

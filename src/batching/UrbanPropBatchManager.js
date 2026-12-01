/**
 * UrbanPropBatchManager.js
 * High-performance draw call batching module for Cyberpunk Megapolis using THREE.BatchedMesh (Three.js r173+).
 *
 * Features:
 * - Enforces mandatory 1.5x (Math.ceil(... * 1.5)) safety margin on instance, vertex, and index capacities.
 * - Dynamic overflow protection: seamlessly allocates additional THREE.BatchedMesh buckets inside `this.batches`
 *   if buffer capacity would be exceeded, exposing `this.group` (THREE.Group) and keeping `this.batchedMesh`
 *   as the primary bucket for backwards compatibility. Zero runtime buffer overflow crashes.
 * - Enables `perObjectFrustumCulled = true` on every bucket for hardware/CPU indirect multi-draw culling.
 * - Attaches batch-aware customDepthMaterial injecting #include <batching_vertex> so batched shadow casters
 *   evaluate their per-instance transforms correctly rather than collapsing to (0,0,0) in shadow cascades.
 * - Integrates with Cascaded Shadow Maps (CSM) via `setupCSM(csm)`.
 * - Exports SectorBatchGrid to partition sprawling environments into 48m spatial sectors grouped by (sectorKey, material).
 */

import * as THREE from 'three';

/**
 * Creates a batch-aware MeshDepthMaterial for directional shadow cascades.
 * Injects batching uniforms and instance transform vertex chunks into standard depth shaders.
 *
 * @returns {THREE.MeshDepthMaterial}
 */
export function createBatchDepthMaterial() {
  const depthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
  });

  depthMaterial.customProgramCacheKey = () => 'batched-depth-v1';

  depthMaterial.onBeforeCompile = (shader) => {
    // Inject batching declarations after common if not already present (guard against Three.js r173+ depth_vert duplication)
    if (!shader.vertexShader.includes('#include <batching_pars_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        '#include <common>\n#include <batching_pars_vertex>'
      );
    }
    // Replace standard local vertex position with batch-transformed position if not already present
    if (!shader.vertexShader.includes('#include <batching_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <batching_vertex>\n#include <begin_vertex>'
      );
    }
  };

  return depthMaterial;
}

/**
 * Manages batched rendering of disparate geometries sharing a common Material using THREE.BatchedMesh.
 */
export class UrbanPropBatchManager {
  /**
   * @param {THREE.Material} sharedMaterial - The material shared across all batched props.
   * @param {number|Object} [estimatedProps=500] - Estimated instance count OR options object.
   * @param {number} [estimatedVertices=100000] - Estimated vertex count across registered geometries.
   * @param {number} [estimatedIndices=200000] - Estimated index count across registered geometries.
   * @param {Object} [options={}] - Additional batching configuration options.
   */
  constructor(sharedMaterial, estimatedProps = 500, estimatedVertices = 100000, estimatedIndices = 200000, options = {}) {
    if (!sharedMaterial) {
      throw new Error('UrbanPropBatchManager requires a valid THREE.Material.');
    }
    this.sharedMaterial = sharedMaterial;

    let estProps = 500;
    let estVerts = 100000;
    let estIndices = 200000;
    let opts = {};

    if (typeof estimatedProps === 'object' && estimatedProps !== null) {
      opts = estimatedProps;
      estProps = opts.maxProps ?? opts.estimatedProps ?? 500;
      estVerts = opts.maxVertices ?? opts.estimatedVertices ?? 100000;
      estIndices = opts.maxIndices ?? opts.estimatedIndices ?? 200000;
    } else {
      estProps = estimatedProps ?? 500;
      estVerts = estimatedVertices ?? 100000;
      estIndices = estimatedIndices ?? 200000;
      if (typeof options === 'object' && options !== null) {
        opts = options;
      }
    }

    this.options = opts;
    this.castShadow = opts.castShadow !== undefined ? opts.castShadow : true;
    this.receiveShadow = opts.receiveShadow !== undefined ? opts.receiveShadow : true;

    // Enforce base positive counts
    this.baseProps = Math.max(1, Math.floor(estProps));
    this.baseVertices = Math.max(1, Math.floor(estVerts));
    this.baseIndices = Math.max(1, Math.floor(estIndices));

    // Mandatory 1.5x safety margin
    this.maxInstanceCount = Math.ceil(this.baseProps * 1.5);
    this.maxVertexCount = Math.ceil(this.baseVertices * 1.5);
    this.maxIndexCount = Math.ceil(this.baseIndices * 1.5);

    // Root group holding all BatchedMesh buckets
    this.group = new THREE.Group();
    this.group.name = 'UrbanPropBatchGroup';

    // Internal arrays and registry
    this.batches = [];
    this.bucketData = [];
    this.instances = [];
    this.geometryRegistry = new Map(); // uuid -> geomId (primary bucket)
    this.registeredGeometries = new Map(); // uuid -> geometry
    this.geometryById = new Map(); // geomId -> geometry

    this._csmConfigured = false;
    this.csm = opts.csm || null;
    this._sharedDepthMaterial = this.castShadow ? this.createBatchDepthMaterial() : null;

    // Create the initial primary bucket
    const primaryBucket = this._createBucket(this.maxInstanceCount, this.maxVertexCount, this.maxIndexCount);
    this.batchedMesh = primaryBucket.mesh;

    if (this.csm) {
      this.setupCSM(this.csm);
    }
  }

  /**
   * Helper creating a custom depth material for batching.
   */
  createBatchDepthMaterial() {
    return createBatchDepthMaterial();
  }

  /**
   * Allocates a new THREE.BatchedMesh bucket and registers it with the manager.
   * @private
   */
  _createBucket(maxProps, maxVertices, maxIndices) {
    const mesh = new THREE.BatchedMesh(maxProps, maxVertices, maxIndices, this.sharedMaterial);
    mesh.perObjectFrustumCulled = true;
    mesh.castShadow = this.castShadow;
    mesh.receiveShadow = this.receiveShadow;
    if (this.castShadow) {
      if (!this._sharedDepthMaterial) {
        this._sharedDepthMaterial = this.createBatchDepthMaterial();
      }
      mesh.customDepthMaterial = this._sharedDepthMaterial;
    }

    const bucket = {
      mesh,
      geomMap: new Map(), // geometry.uuid -> geomId in this specific BatchedMesh
      maxProps,
      maxVertices,
      maxIndices,
      usedVertices: 0,
      usedIndices: 0,
      instanceCount: 0,
    };

    this.bucketData.push(bucket);
    this.batches.push(mesh);
    this.group.add(mesh);

    if (!this.batchedMesh) {
      this.batchedMesh = mesh;
    }

    return bucket;
  }

  /**
   * Sets up CSM shadow reception on the shared material.
   * @param {Object} csm - The CascadedShadowMaps instance.
   */
  setupCSM(csm) {
    if (csm && typeof csm.setupMaterial === 'function' && !this._csmConfigured) {
      csm.setupMaterial(this.sharedMaterial);
      this._csmConfigured = true;
    }
  }

  /**
   * Registers a geometry for use with this batch manager.
   *
   * @param {THREE.BufferGeometry} geometry
   * @returns {number} The geometry ID within the primary or active bucket.
   */
  registerGeometry(geometry) {
    if (!geometry || !geometry.isBufferGeometry) {
      throw new Error('UrbanPropBatchManager.registerGeometry: Expected a valid THREE.BufferGeometry.');
    }

    const uuid = geometry.uuid;
    this.registeredGeometries.set(uuid, geometry);

    const posAttr = geometry.getAttribute('position');
    const vCount = posAttr ? posAttr.count : 0;
    const index = geometry.getIndex();
    const iCount = index ? index.count : 0;

    const primaryBucket = this.bucketData[0];
    if (primaryBucket.geomMap.has(uuid)) {
      return primaryBucket.geomMap.get(uuid);
    }

    // Check if primary bucket has capacity for this geometry's vertices and indices
    if (
      primaryBucket.usedVertices + vCount <= primaryBucket.maxVertices &&
      primaryBucket.usedIndices + iCount <= primaryBucket.maxIndices
    ) {
      const geomId = primaryBucket.mesh.addGeometry(geometry);
      primaryBucket.geomMap.set(uuid, geomId);
      primaryBucket.usedVertices += vCount;
      primaryBucket.usedIndices += iCount;
      this.geometryRegistry.set(uuid, geomId);
      this.geometryById.set(geomId, geometry);
      return geomId;
    }

    // Check subsequent existing buckets
    for (let i = 1; i < this.bucketData.length; i++) {
      const bucket = this.bucketData[i];
      if (bucket.geomMap.has(uuid)) {
        return bucket.geomMap.get(uuid);
      }
      if (
        bucket.usedVertices + vCount <= bucket.maxVertices &&
        bucket.usedIndices + iCount <= bucket.maxIndices
      ) {
        const geomId = bucket.mesh.addGeometry(geometry);
        bucket.geomMap.set(uuid, geomId);
        bucket.usedVertices += vCount;
        bucket.usedIndices += iCount;
        return geomId;
      }
    }

    // Allocate an overflow bucket with 1.5x safety margin
    const newMaxProps = Math.ceil(Math.max(this.baseProps, 100) * 1.5);
    const newMaxVerts = Math.ceil(Math.max(this.baseVertices, vCount) * 1.5);
    const newMaxIndices = Math.ceil(Math.max(this.baseIndices, iCount) * 1.5);
    const newBucket = this._createBucket(newMaxProps, newMaxVerts, newMaxIndices);

    const geomId = newBucket.mesh.addGeometry(geometry);
    newBucket.geomMap.set(uuid, geomId);
    newBucket.usedVertices += vCount;
    newBucket.usedIndices += iCount;
    return geomId;
  }

  /**
   * Adds an instance of a geometry with the given transformation matrix and optional color.
   * Dynamically allocates an overflow bucket if capacity is reached, preventing runtime crashes.
   *
   * @param {THREE.BufferGeometry|number} geometryOrGeomId
   * @param {THREE.Matrix4} matrix
   * @param {THREE.Color|number|string} [color=null] - Optional per-instance color.
   * @returns {number} The instanceId assigned within its bucket.
   */
  addProp(geometryOrGeomId, matrix, color = null) {
    let geometry = null;
    if (typeof geometryOrGeomId === 'number') {
      geometry = this.geometryById.get(geometryOrGeomId);
      if (!geometry) {
        throw new Error(`UrbanPropBatchManager.addProp: Unknown geometryId ${geometryOrGeomId}.`);
      }
    } else if (geometryOrGeomId && geometryOrGeomId.isBufferGeometry) {
      geometry = geometryOrGeomId;
    } else {
      throw new Error('UrbanPropBatchManager.addProp: Expected BufferGeometry or geometryId.');
    }

    const uuid = geometry.uuid;
    this.registeredGeometries.set(uuid, geometry);

    const posAttr = geometry.getAttribute('position');
    const vCount = posAttr ? posAttr.count : 0;
    const index = geometry.getIndex();
    const iCount = index ? index.count : 0;

    let targetBucket = null;

    // 1. First priority: find a bucket where geometry is ALREADY registered and has instance room
    for (const bucket of this.bucketData) {
      if (bucket.geomMap.has(uuid) && bucket.instanceCount < bucket.maxProps) {
        targetBucket = bucket;
        break;
      }
    }

    // 2. Second priority: find a bucket that can register the geometry AND has instance room
    if (!targetBucket) {
      for (const bucket of this.bucketData) {
        if (
          bucket.instanceCount < bucket.maxProps &&
          bucket.usedVertices + vCount <= bucket.maxVertices &&
          bucket.usedIndices + iCount <= bucket.maxIndices
        ) {
          targetBucket = bucket;
          break;
        }
      }
    }

    // 3. Dynamic overflow: allocate a new bucket with safety margin
    if (!targetBucket) {
      const newMaxProps = Math.ceil(Math.max(this.baseProps, 100) * 1.5);
      const newMaxVerts = Math.ceil(Math.max(this.baseVertices, vCount) * 1.5);
      const newMaxIndices = Math.ceil(Math.max(this.baseIndices, iCount) * 1.5);
      targetBucket = this._createBucket(newMaxProps, newMaxVerts, newMaxIndices);
    }

    // Ensure geometry is registered in targetBucket
    let geomId;
    if (targetBucket.geomMap.has(uuid)) {
      geomId = targetBucket.geomMap.get(uuid);
    } else {
      geomId = targetBucket.mesh.addGeometry(geometry);
      targetBucket.geomMap.set(uuid, geomId);
      targetBucket.usedVertices += vCount;
      targetBucket.usedIndices += iCount;
      this.geometryById.set(geomId, geometry);
    }

    // Add instance
    const instanceId = targetBucket.mesh.addInstance(geomId);
    if (matrix) {
      targetBucket.mesh.setMatrixAt(instanceId, matrix);
    }

    // Optional per-instance color
    if (color !== null && color !== undefined) {
      const col = color instanceof THREE.Color ? color : new THREE.Color(color);
      targetBucket.mesh.setColorAt(instanceId, col);
    }

    targetBucket.instanceCount++;

    if (this.options?.trackInstances === true) {
      const instanceInfo = {
        bucketIndex: this.bucketData.indexOf(targetBucket),
        bucket: targetBucket.mesh,
        geomId,
        instanceId,
        matrix: matrix && matrix.clone ? matrix.clone() : matrix,
        color: color ? (color.clone ? color.clone() : color) : null,
      };
      this.instances.push(instanceInfo);
    }

    return instanceId;
  }

  /**
   * Computes bounding boxes and bounding spheres across all batch buckets.
   */
  finalizeBounds() {
    for (const bucket of this.bucketData) {
      if (bucket.instanceCount > 0) {
        bucket.mesh.computeBoundingBox();
        bucket.mesh.computeBoundingSphere();
      }
    }
  }

  /**
   * Returns runtime statistics of the batch manager.
   */
  getStats() {
    let totalInstances = 0;
    let totalMaxInstances = 0;
    let totalVertices = 0;
    let totalMaxVertices = 0;
    let totalIndices = 0;
    let totalMaxIndices = 0;
    let totalGeometries = 0;

    for (const b of this.bucketData) {
      totalInstances += b.instanceCount;
      totalMaxInstances += b.maxProps;
      totalVertices += b.usedVertices;
      totalMaxVertices += b.maxVertices;
      totalIndices += b.usedIndices;
      totalMaxIndices += b.maxIndices;
      totalGeometries += b.geomMap.size;
    }

    return {
      bucketCount: this.batches.length,
      totalInstances,
      totalMaxInstances,
      totalVertices,
      totalMaxVertices,
      totalIndices,
      totalMaxIndices,
      totalGeometries,
      drawCalls: this.batches.length,
    };
  }

  /**
   * Frees all GPU resources, materials, textures, and geometry buffers.
   */
  dispose() {
    if (this._sharedDepthMaterial) {
      this._sharedDepthMaterial.dispose();
      this._sharedDepthMaterial = null;
    }
    for (const bucket of this.bucketData) {
      const mesh = bucket.mesh;
      if (mesh.customDepthMaterial) {
        mesh.customDepthMaterial.dispose();
        mesh.customDepthMaterial = null;
      }
      if (mesh._matricesTexture !== null && mesh._matricesTexture !== undefined) {
        mesh.dispose();
      } else {
        mesh.geometry?.dispose?.();
        mesh._indirectTexture?.dispose?.();
        mesh._colorsTexture?.dispose?.();
      }
    }
    this.batches = [];
    this.bucketData = [];
    this.instances = [];
    this.geometryRegistry.clear();
    this.registeredGeometries.clear();
    this.geometryById.clear();
    this.group.clear();
    this.batchedMesh = null;
    this.csm = null;
    this.sharedMaterial = null;
  }
}

/**
 * SectorBatchGrid partitions world props into spatial sectors of `sectorSize` (default 48m)
 * grouped by (sectorKey, material.uuid), auto-calculating vertex/index budgets before building
 * compact UrbanPropBatchManager buckets.
 */
export class SectorBatchGrid {
  /**
   * @param {Object} [options={}]
   * @param {number} [options.sectorSize=48] - Grid cell dimension in meters.
   * @param {Object} [options.csm=null] - Optional CascadedShadowMaps instance.
   * @param {boolean} [options.castShadow=true]
   * @param {boolean} [options.receiveShadow=true]
   */
  constructor(options = {}) {
    this.sectorSize = options.sectorSize || 48;
    this.csm = options.csm || null;
    this.castShadow = options.castShadow !== undefined ? options.castShadow : true;
    this.receiveShadow = options.receiveShadow !== undefined ? options.receiveShadow : true;

    // Map<groupKey, { sectorKey, material, items: [], geometries: Set(), totalVertices: 0, totalIndices: 0 }>
    this.queuedGroups = new Map();
    this.managers = [];
    this.group = new THREE.Group();
    this.group.name = 'SectorBatchGridGroup';
  }

  /**
   * Returns the spatial sector string key "sectorX:sectorZ" for world coords (x, z).
   */
  getSectorKey(x, z) {
    const sx = Math.floor(x / this.sectorSize);
    const sz = Math.floor(z / this.sectorSize);
    return `${sx}:${sz}`;
  }

  /**
   * Queues a prop into its corresponding spatial sector and material bucket.
   *
   * @param {THREE.BufferGeometry} geometry
   * @param {THREE.Material} material
   * @param {THREE.Matrix4|Object} matrix
   * @param {THREE.Color|number|string} [color=null]
   */
  addProp(geometry, material, matrix, color = null) {
    if (!geometry || !material) return;

    let x = 0;
    let z = 0;
    if (matrix && matrix.elements) {
      x = matrix.elements[12];
      z = matrix.elements[14];
    } else if (matrix && typeof matrix.x === 'number' && typeof matrix.z === 'number') {
      x = matrix.x;
      z = matrix.z;
    }

    const sectorKey = this.getSectorKey(x, z);
    const matKey = material.uuid || material.id || 'default_mat';
    const groupKey = `${sectorKey}_${matKey}`;

    let group = this.queuedGroups.get(groupKey);
    if (!group) {
      group = {
        sectorKey,
        material,
        items: [],
        geometries: new Set(),
        totalVertices: 0,
        totalIndices: 0,
      };
      this.queuedGroups.set(groupKey, group);
    }

    group.items.push({
      geometry,
      matrix: matrix && matrix.clone ? matrix.clone() : matrix,
      color: color ? (color.clone ? color.clone() : color) : null,
    });

    if (!group.geometries.has(geometry)) {
      group.geometries.add(geometry);
      const posAttr = geometry.getAttribute('position');
      group.totalVertices += posAttr ? posAttr.count : 0;
      const index = geometry.getIndex();
      group.totalIndices += index ? index.count : (posAttr ? posAttr.count : 0);
    }
  }

  /**
   * Alias for addProp.
   */
  queueProp(geometry, material, matrix, color = null) {
    this.addProp(geometry, material, matrix, color);
  }

  /**
   * Builds compact UrbanPropBatchManager instances from all queued sector groups.
   *
   * @param {THREE.Object3D} [parentObject3D=null] - Optional parent to attach the resulting group.
   * @param {Object} [csm=null] - Optional CSM instance.
   * @returns {{ group: THREE.Group, managers: UrbanPropBatchManager[], totalDrawCalls: number, totalInstances: number }}
   */
  build(parentObject3D = null, csm = null) {
    const targetCSM = csm || this.csm;

    for (const [groupKey, group] of this.queuedGroups.entries()) {
      if (group.items.length === 0) continue;

      const estProps = group.items.length;
      const estVerts = group.totalVertices;
      const estIndices = group.totalIndices;

      const manager = new UrbanPropBatchManager(
        group.material,
        estProps,
        estVerts,
        estIndices,
        { castShadow: this.castShadow, receiveShadow: this.receiveShadow }
      );

      if (targetCSM) {
        manager.setupCSM(targetCSM);
      }

      for (const item of group.items) {
        manager.addProp(item.geometry, item.matrix, item.color);
      }

      manager.finalizeBounds();
      this.managers.push(manager);
      this.group.add(manager.group);
    }

    this.queuedGroups.clear();

    if (parentObject3D) {
      parentObject3D.add(this.group);
    }

    return {
      group: this.group,
      managers: this.managers,
      totalDrawCalls: this.managers.reduce((sum, m) => sum + m.batches.length, 0),
      totalInstances: this.managers.reduce((sum, m) => sum + m.getStats().totalInstances, 0),
    };
  }

  /**
   * Aggregates stats across all built managers.
   */
  getStats() {
    let totalInstances = 0;
    let totalDrawCalls = 0;
    let totalGeometries = 0;

    for (const m of this.managers) {
      const s = m.getStats();
      totalInstances += s.totalInstances;
      totalDrawCalls += s.drawCalls;
      totalGeometries += s.totalGeometries;
    }

    return {
      managerCount: this.managers.length,
      totalDrawCalls,
      totalInstances,
      totalGeometries,
    };
  }

  /**
   * Disposes all underlying batch managers and clears the scene group.
   */
  dispose() {
    for (const m of this.managers) {
      m.dispose();
    }
    this.managers = [];
    this.queuedGroups.clear();
    this.group.clear();
  }
}

/**
 * TerrainQuadtreeLOD.js
 * Quadtree distance LOD terrain partitioner for BEACH and large outdoor environments.
 *
 * Features:
 * - Splits (width, depth) terrain into patchGrid x patchGrid spatial tiles (default 3x3 = 9).
 * - Each tile is a THREE.LOD with 3 detail levels (highSegs=64, midSegs=24, lowSegs=8).
 * - Samples heightFn(worldX, worldZ) continuously across tile borders.
 * - Adds downward boundary skirts (skirtDepth=1.5m) around each tile perimeter so adjacent
 *   tiles at differing LOD levels have zero visible cracks or seams.
 * - Computes smooth analytical finite-difference normals across heightFn for seamless lighting across borders.
 * - Returns { root, lods, highTriCount, lowTriCount, dispose, getActiveTriangleCount }.
 */

import * as THREE from 'three';

/**
 * Creates a seamless quadtree LOD terrain consisting of spatial LOD patches with boundary skirts.
 *
 * @param {Object} [options={}]
 * @param {number} [options.width=900] - Total terrain width along X.
 * @param {number} [options.depth=900] - Total terrain depth along Z.
 * @param {number} [options.centerX=0] - World center X.
 * @param {number} [options.centerZ=0] - World center Z.
 * @param {number} [options.patchGrid=3] - Number of tiles per dimension (patchGrid x patchGrid).
 * @param {number} [options.highSegs=64] - Segment subdivisions for high LOD.
 * @param {number} [options.midSegs=24] - Segment subdivisions for mid LOD.
 * @param {number} [options.lowSegs=8] - Segment subdivisions for low LOD.
 * @param {number} [options.midDistance=90] - Distance threshold to transition to mid LOD.
 * @param {number} [options.lowDistance=200] - Distance threshold to transition to low LOD.
 * @param {number} [options.skirtDepth=1.5] - Downward boundary skirt depth in meters.
 * @param {Function} [options.heightFn=(x, z) => 0] - Height function returning elevation at (x, z).
 * @param {Function} [options.colorFn=null] - Optional function (x, z, y) => THREE.Color | [r, g, b].
 * @param {number[]} [options.detailX=[]] - World X coordinates sampled at every LOD.
 * @param {number[]} [options.detailZ=[]] - World Z coordinates sampled at every LOD.
 * @param {number[]} [options.uvScale=[1, 1]] - [uScale, vScale] UV repetition factors.
 * @param {THREE.Material} [options.material=null] - Material used for terrain meshes.
 * @param {boolean} [options.receiveShadow=true]
 * @param {boolean} [options.castShadow=false]
 * @returns {{ root: THREE.Group, lods: THREE.LOD[], highTriCount: number, lowTriCount: number, dispose: Function, getActiveTriangleCount: Function }}
 */
export function createTerrainQuadtreeLOD(options = {}) {
  const width = options.width ?? 900;
  const depth = options.depth ?? 900;
  const centerX = options.centerX ?? 0;
  const centerZ = options.centerZ ?? 0;
  const patchGrid = options.patchGrid ?? 3;
  const highSegs = options.highSegs ?? 64;
  const midSegs = options.midSegs ?? 24;
  const lowSegs = options.lowSegs ?? 8;
  const midDistance = options.midDistance ?? 90;
  const lowDistance = options.lowDistance ?? 200;
  const skirtDepth = options.skirtDepth ?? 1.5;
  const heightFn = typeof options.heightFn === 'function' ? options.heightFn : () => 0;
  const colorFn = typeof options.colorFn === 'function' ? options.colorFn : null;
  const { detailX = [], detailZ = [] } = options;
  const uvScale = options.uvScale || [1, 1];
  const receiveShadow = options.receiveShadow !== undefined ? options.receiveShadow : true;
  const castShadow = options.castShadow !== undefined ? options.castShadow : false;

  const sharedMaterial =
    options.material ||
    new THREE.MeshStandardMaterial({
      color: 0xc2b280,
      roughness: 0.88,
      metalness: 0.05,
      vertexColors: colorFn !== null,
    });

  if (colorFn !== null && !sharedMaterial.vertexColors) {
    sharedMaterial.vertexColors = true;
  }

  const root = new THREE.Group();
  root.name = 'TerrainQuadtreeLOD';

  const minX = centerX - width / 2;
  const minZ = centerZ - depth / 2;
  const patchW = width / patchGrid;
  const patchD = depth / patchGrid;

  // Finite-difference step for analytical seamless normals
  const eps = Math.max(0.01, Math.min(patchW, patchD) / 200);

  /**
   * Computes a continuous, seamless world normal from heightFn using central finite differences.
   * Because (wx, wz) is in world space, normals at patch boundaries match identically across adjacent tiles.
   */
  function computeSeamlessNormal(wx, wz) {
    const hL = heightFn(wx - eps, wz);
    const hR = heightFn(wx + eps, wz);
    const hD = heightFn(wx, wz - eps);
    const hU = heightFn(wx, wz + eps);
    const nx = hL - hR;
    const ny = 2.0 * eps;
    const nz = hD - hU;
    const len = Math.hypot(nx, ny, nz) || 1.0;
    return [nx / len, ny / len, nz / len];
  }

  function gridCoordinates(min, max, segs, detail) {
    const samples = new Set([min, max]);
    for (let i = 1; i < segs; i++) samples.add(min + (max - min) * i / segs);
    for (const point of detail) {
      if (point > min && point < max) samples.add(point);
    }
    return [...samples].sort((a, b) => a - b);
  }

  /**
   * Builds a single tile BufferGeometry with surface grid and downward boundary skirts.
   */
  function buildPatchGeometry(pMinX, pMaxX, pMinZ, pMaxZ, pCenterX, pCenterZ, segs) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const colors = colorFn ? [] : null;
    const indices = [];

    const xs = gridCoordinates(pMinX, pMaxX, segs, detailX);
    const zs = gridCoordinates(pMinZ, pMaxZ, segs, detailZ);
    const vertCols = xs.length, vertRows = zs.length;
    const lastCol = vertCols - 1, lastRow = vertRows - 1;

    // Helper to calculate grid vertex index
    const gridIndex = (gx, gz) => gz * vertCols + gx;

    // 1. Generate Surface Grid Vertices
    for (const wz of zs) {
      const lz = wz - pCenterZ;

      for (const wx of xs) {
        const lx = wx - pCenterX;

        const wy = heightFn(wx, wz);
        positions.push(lx, wy, lz);

        const [nx, ny, nz] = computeSeamlessNormal(wx, wz);
        normals.push(nx, ny, nz);

        const gu = ((wx - minX) / width) * uvScale[0];
        const gv = ((wz - minZ) / depth) * uvScale[1];
        uvs.push(gu, gv);

        if (colors) {
          const col = colorFn(wx, wz, wy);
          if (col instanceof THREE.Color) {
            colors.push(col.r, col.g, col.b);
          } else if (Array.isArray(col)) {
            colors.push(col[0], col[1], col[2]);
          } else if (typeof col === 'number') {
            const tempCol = new THREE.Color(col);
            colors.push(tempCol.r, tempCol.g, tempCol.b);
          } else {
            colors.push(1, 1, 1);
          }
        }
      }
    }

    // 2. Generate Surface Grid Quads / Triangles
    for (let gz = 0; gz < lastRow; gz++) {
      for (let gx = 0; gx < lastCol; gx++) {
        const a = gridIndex(gx, gz);
        const b = gridIndex(gx + 1, gz);
        const c = gridIndex(gx + 1, gz + 1);
        const d = gridIndex(gx, gz + 1);

        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }

    // 3. Generate Downward Boundary Skirts around tile perimeter
    function addSkirtQuad(t0, t1) {
      const lx0 = positions[t0 * 3];
      const ly0 = positions[t0 * 3 + 1];
      const lz0 = positions[t0 * 3 + 2];

      const lx1 = positions[t1 * 3];
      const ly1 = positions[t1 * 3 + 1];
      const lz1 = positions[t1 * 3 + 2];

      const b0 = positions.length / 3;
      positions.push(lx0, ly0 - skirtDepth, lz0);
      normals.push(normals[t0 * 3], normals[t0 * 3 + 1], normals[t0 * 3 + 2]);
      uvs.push(uvs[t0 * 2], uvs[t0 * 2 + 1]);
      if (colors) colors.push(colors[t0 * 3], colors[t0 * 3 + 1], colors[t0 * 3 + 2]);

      const b1 = positions.length / 3;
      positions.push(lx1, ly1 - skirtDepth, lz1);
      normals.push(normals[t1 * 3], normals[t1 * 3 + 1], normals[t1 * 3 + 2]);
      uvs.push(uvs[t1 * 2], uvs[t1 * 2 + 1]);
      if (colors) colors.push(colors[t1 * 3], colors[t1 * 3 + 1], colors[t1 * 3 + 2]);

      // Counter-clockwise winding facing outward
      indices.push(t0, b0, t1);
      indices.push(t1, b0, b1);
    }

    // North edge.
    for (let gx = 0; gx < lastCol; gx++) {
      addSkirtQuad(gridIndex(gx, 0), gridIndex(gx + 1, 0));
    }

    // East edge.
    for (let gz = 0; gz < lastRow; gz++) {
      addSkirtQuad(gridIndex(lastCol, gz), gridIndex(lastCol, gz + 1));
    }

    // South edge.
    for (let gx = lastCol - 1; gx >= 0; gx--) {
      addSkirtQuad(gridIndex(gx + 1, lastRow), gridIndex(gx, lastRow));
    }

    // West edge.
    for (let gz = lastRow - 1; gz >= 0; gz--) {
      addSkirtQuad(gridIndex(0, gz + 1), gridIndex(0, gz));
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));

    if (colors) {
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    }

    geometry.setIndex(indices);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    geometry.userData.hasSkirt = true;
    geometry.userData.skirtDepth = skirtDepth;
    geometry.userData.segmentCount = segs;

    return geometry;
  }

  const lods = [];

  // Build the patchGrid x patchGrid spatial tiles
  for (let iz = 0; iz < patchGrid; iz++) {
    const pMinZ = minZ + iz * patchD;
    const pMaxZ = pMinZ + patchD;
    const pCenterZ = (pMinZ + pMaxZ) / 2;

    for (let ix = 0; ix < patchGrid; ix++) {
      const pMinX = minX + ix * patchW;
      const pMaxX = pMinX + patchW;
      const pCenterX = (pMinX + pMaxX) / 2;

      const highGeo = buildPatchGeometry(pMinX, pMaxX, pMinZ, pMaxZ, pCenterX, pCenterZ, highSegs);
      const midGeo = buildPatchGeometry(pMinX, pMaxX, pMinZ, pMaxZ, pCenterX, pCenterZ, midSegs);
      const lowGeo = buildPatchGeometry(pMinX, pMaxX, pMinZ, pMaxZ, pCenterX, pCenterZ, lowSegs);

      const highMesh = new THREE.Mesh(highGeo, sharedMaterial);
      highMesh.receiveShadow = receiveShadow;
      highMesh.castShadow = castShadow;
      highMesh.name = `TerrainPatch_${ix}_${iz}_High`;

      const midMesh = new THREE.Mesh(midGeo, sharedMaterial);
      midMesh.receiveShadow = receiveShadow;
      midMesh.castShadow = castShadow;
      midMesh.name = `TerrainPatch_${ix}_${iz}_Mid`;

      const lowMesh = new THREE.Mesh(lowGeo, sharedMaterial);
      lowMesh.receiveShadow = receiveShadow;
      lowMesh.castShadow = castShadow;
      lowMesh.name = `TerrainPatch_${ix}_${iz}_Low`;

      const lod = new THREE.LOD();
      lod.name = `TerrainLOD_${ix}_${iz}`;
      lod.position.set(pCenterX, 0, pCenterZ);

      lod.addLevel(highMesh, 0);
      lod.addLevel(midMesh, midDistance);
      lod.addLevel(lowMesh, lowDistance);

      root.add(lod);
      lods.push(lod);
    }
  }

  const countLevelTriangles = level =>
    lods.reduce((sum, lod) => sum + lod.levels[level].object.geometry.index.count / 3, 0);
  const highTriCount = countLevelTriangles(0);
  const lowTriCount = countLevelTriangles(2);

  /**
   * Helper to query active visible triangle count, optionally updating against camera position.
   */
  function getActiveTriangleCount(camera = null) {
    if (camera) {
      camera.updateMatrixWorld(true);
      for (const lod of lods) {
        lod.updateMatrixWorld(true);
        lod.update(camera);
      }
    }

    let activeTris = 0;
    for (const lod of lods) {
      for (const level of lod.levels) {
        if (level.object && level.object.visible && level.object.geometry) {
          const geo = level.object.geometry;
          if (geo.index) {
            activeTris += geo.index.count / 3;
          } else {
            activeTris += geo.getAttribute('position').count / 3;
          }
        }
      }
    }
    return Math.round(activeTris);
  }

  /**
   * Disposes all generated LOD patch geometries and clears the scene graph.
   */
  function dispose() {
    for (const lod of lods) {
      for (const level of lod.levels) {
        if (level.object && level.object.geometry) {
          level.object.geometry.dispose();
        }
      }
    }
    lods.length = 0;
    root.clear();
  }

  return {
    root,
    lods,
    highTriCount,
    lowTriCount,
    dispose,
    getActiveTriangleCount,
  };
}

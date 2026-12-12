import * as THREE from 'three';

const TAU = Math.PI * 2;
const GOLDEN_ANGLE = 2.399963;
const UP = new THREE.Vector3(0, 1, 0);
const vector = (x, y, z) => new THREE.Vector3(x, y, z);

function randomAt(x, z) {
  let seed = Math.imul(Math.round(x * 813), 374761393) ^ Math.imul(Math.round(z * 697), 668265263);
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function radial(yaw, reach, rise) {
  return vector(Math.cos(yaw) * reach, rise, Math.sin(yaw) * reach);
}

// Each blade has a raised midrib and a folded tip. The space between blades
// is open geometry, including the edges of a shoot viewed against the sky.
function leafSprayGeometry(narrow) {
  const rand = randomAt(19, narrow ? 27 : 7);
  const positions = [], indices = [], distantIndices = [], colors = [];
  for (let i = 0; i < 24; i++) {
    const t = (i + 1) / 25;
    const angle = i * GOLDEN_ANGLE + rand() * 0.6;
    const length = (0.25 + 0.13 * rand()) * (1 - 0.42 * t);
    const width = length * (narrow ? 0.23 : 0.31);
    const base = vector(0.13 * t * t, t, 0.06 * t * t);
    const reach = radial(angle, length, length * (0.15 + 0.65 * rand()));
    const cross = radial(angle + Math.PI / 2, width, width * (rand() - 0.5));
    const middle = base.clone().addScaledVector(reach, 0.49);
    const ridge = middle.clone();
    ridge.y += width * 0.25;
    const points = [base, middle.clone().add(cross), base.clone().add(reach),
      middle.clone().sub(cross), ridge];
    const tone = 0.76 + 0.24 * rand();
    const offset = positions.length / 3;
    for (const [j, point] of points.entries()) {
      positions.push(point.x, point.y, point.z);
      const value = j === 4 ? tone : tone * 0.86;
      colors.push(value, value, value * (0.88 + 0.12 * rand()));
    }
    for (let edge = 0; edge < 4; edge++) {
      indices.push(offset + edge, offset + (edge + 1) % 4, offset + 4);
    }
    distantIndices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
  }

  // The leaf bases follow this curved twig. The far mesh keeps the blade
  // outlines and drops the folds and stems, which are subpixel at that range.
  const stemOffset = positions.length / 3;
  for (const t of [0, 0.5, 1]) {
    const radius = 0.009 * (1 - 0.7 * t);
    for (let i = 0; i < 3; i++) {
      const angle = TAU * i / 3;
      positions.push(0.13 * t * t + radius * Math.cos(angle), t,
        0.06 * t * t + radius * Math.sin(angle));
      colors.push(0.70, 0.53, 0.36);
    }
  }
  for (let i = 0; i < 6; i++) {
    const a = stemOffset + i;
    const b = i % 3 === 2 ? a - 2 : a + 1;
    indices.push(a, b, a + 3, b, b + 3, a + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const distant = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geo.attributes)) {
    distant.setAttribute(name, attribute);
  }
  distant.setIndex(distantIndices);
  // An outer ring keeps the silhouette but drops two out of three sprays' blades.
  const far = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geo.attributes)) far.setAttribute(name, attribute);
  far.setIndex(distantIndices.filter((_, i) => Math.floor(i / 6) % 3 === 0));
  return { near: geo, distant, far };
}

const LEAF_COLORS = {
  broadleaf: [0x52632e, 0x637a38, 0x758644],
  shade: [0x3e572c, 0x526b37, 0x647943],
  birch: [0x5b7135, 0x718743, 0x80944b],
  shrub: [0x425c30, 0x577442, 0x678049],
};

export function createZooVegetation(group, bark, birchBark) {
  const wideLeaves = leafSprayGeometry(false);
  const narrowLeaves = leafSprayGeometry(true);
  const detail = new Map([
    [wideLeaves.near, wideLeaves.distant],
    [narrowLeaves.near, narrowLeaves.distant],
  ]);
  const leafMeshes = [];
  const wood = new THREE.CylinderGeometry(0.56, 1, 1, 7, 1, true).translate(0, 0.5, 0);
  const trunkWood = new THREE.CylinderGeometry(0.72, 1, 1, 9, 1, true).translate(0, 0.5, 0);
  const leaves = new THREE.MeshStandardMaterial({
    roughness: 0.92, side: THREE.DoubleSide, vertexColors: true, envMapIntensity: 0.35,
  });
  const breeze = { value: 0 };
  leaves.customProgramCacheKey = () => 'zoo-leaf-breeze';
  leaves.onBeforeCompile = shader => {
    shader.uniforms.uBreeze = breeze;
    shader.vertexShader = 'uniform float uBreeze;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float ph = dot(instanceMatrix[3].xz, vec2(.37, .16));
        float gust = sin(uBreeze * 1.65 + ph) + .4 * sin(uBreeze * 3.2 + ph * 2.);
        transformed.x += gust * .038 * position.y;
        transformed.z += gust * .014 * position.y;
      #endif`);
  };
  const tiles = new Map();
  const orientation = new THREE.Quaternion();
  const scale = new THREE.Vector3();

  function emit(geometry, material, base, direction, width, height, color, castShadow) {
    // Limit the bounds submitted to each camera and shadow cascade.
    const key = [Math.floor(base.x / 24), Math.floor(base.z / 24), geometry.id, material.id, castShadow].join('/');
    let batch = tiles.get(key);
    if (!batch) {
      batch = { geometry, material, castShadow, matrices: [], colors: [] };
      tiles.set(key, batch);
    }
    orientation.setFromUnitVectors(UP, direction.normalize());
    scale.set(width, height, width);
    batch.matrices.push(new THREE.Matrix4().compose(base, orientation, scale));
    if (color) batch.colors.push(color);
  }

  function branch(base, end, radius, material, geometry = wood) {
    const direction = end.clone().sub(base);
    emit(geometry, material, base, direction, radius, direction.length(), null, true);
  }

  function spray(base, yaw, reach, rise, length, aspect, type, rand, castShadow) {
    const palette = LEAF_COLORS[type];
    const color = new THREE.Color(palette[Math.floor(rand() * palette.length)]);
    const geometry = type === 'birch' ? narrowLeaves.near : wideLeaves.near;
    emit(geometry, leaves, base, radial(yaw, reach, rise), length * aspect, length, color, castShadow);
  }

  function tree(x, y, z, size, type = 'broadleaf') {
    const rand = randomAt(x, z);
    const birch = type === 'birch';
    const barkMaterial = birch ? birchBark : bark;
    const height = size * (birch ? 8.2 : 7.6) * (0.94 + 0.14 * rand());
    const spread = size * (birch ? 1.63 : 2.54) * (0.83 + 0.34 * rand());
    const azimuth = rand() * TAU;
    const trunk = t => radial(azimuth, spread * 0.23 * t * t, height * t).add(vector(x, y, z));
    // The bole bends toward the light. Keep the rings of successive segments
    // overlapping so bark reads continuously through the forks.
    let previous = trunk(0);
    const rings = [0.13, 0.42, 0.66, 0.84, 0.96];
    const trunkRadii = birch ? [0.225, 0.162, 0.117, 0.084, 0.06] : [0.39, 0.28, 0.202, 0.145, 0.105];
    for (const [i, t] of rings.entries()) {
      const end = trunk(t);
      branch(previous, previous.clone().lerp(end, 1.09), size * trunkRadii[i], barkMaterial, trunkWood);
      previous = end;
    }

    for (let i = 0; i < 11; i++) {
      const t = 0.42 + i * 0.045;
      const yaw = azimuth + i * GOLDEN_ANGLE + rand() * 0.65;
      const reach = spread * Math.sin(Math.PI * (0.28 + i * 0.062)) * (0.67 + 0.33 * rand());
      const base = trunk(t);
      const elbow = base.clone().add(radial(yaw, reach * 0.46, height * (0.055 + rand() * 0.052)));
      const tip = elbow.clone().add(radial(yaw + (rand() - 0.5) * 0.65, reach * 0.49,
        height * (0.065 + rand() * 0.055)));
      const radius = size * (birch ? 0.076 : 0.134) * (1 - i * 0.052);
      branch(base, elbow, radius, barkMaterial);
      branch(elbow, tip, radius * 0.58, barkMaterial);

      for (let j = 0; j < 5; j++) {
        const fork = elbow.clone().lerp(tip, j * 0.235);
        const side = j % 2 ? 1 : -1;
        const twigYaw = yaw + side * (0.56 + rand() * 0.87);
        const twig = fork.clone().add(radial(twigYaw, spread * (0.15 + rand() * 0.18),
          height * (0.01 + rand() * 0.052)));
        branch(fork, twig, radius * 0.32, barkMaterial);
        for (let k = 0; k < 5; k++) {
          const start = fork.clone().lerp(twig, 0.29 + k * 0.17);
          const leafYaw = twigYaw + (k === 4 ? 0 : (k % 2 ? -1 : 1) * (0.8 + rand()));
          const length = size * (birch ? 0.65 : 0.79) * (0.68 + rand() * 0.68);
          spray(start, leafYaw, 0.52 + rand() * 0.42, (rand() - 0.32) * 1.25,
            length, 1.25, type, rand, k === 4);
        }
      }
    }
  }

  function shrub(x, y, z, width, height, depth, type = 'shrub', compact = false) {
    const rand = randomAt(x, z);
    const stemCount = compact ? 6 : 8;
    const sprayCount = compact ? 7 : 12;
    const bearing = rand() * TAU;
    for (let i = 0; i < stemCount; i++) {
      const angle = bearing + i * GOLDEN_ANGLE + rand() * 0.4;
      const reach = (i % 3 === 0 ? 0.19 : 0.39) * (0.83 + 0.17 * rand());
      const base = vector(x + Math.cos(angle) * width * 0.06, y, z + Math.sin(angle) * depth * 0.06);
      const end = vector(x + Math.cos(angle) * width * reach, y + height * (0.47 + rand() * 0.3),
        z + Math.sin(angle) * depth * reach);
      branch(base, end, Math.min(height, width) * 0.024, bark);
      for (let j = 0; j < sprayCount; j++) {
        const t = (j + 1) / sprayCount;
        const root = base.clone().lerp(end, 0.25 + t * 0.75);
        const yaw = angle + (j % 2 ? -1 : 1) * (0.5 + 2.2 * rand());
        const length = Math.min(width, height * 1.2) * (0.31 + rand() * 0.22);
        spray(root, yaw, 0.65 + 0.4 * rand(), 0.18 + 0.9 * rand(), length,
          0.81 + 0.4 * rand(), type, rand, j % 4 === 0);
      }
    }
  }

  function finish() {
    for (const { geometry, material, matrices, colors, castShadow } of tiles.values()) {
      const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
      mesh.name = material === leaves ? 'Zoo leaf sprays' : 'Zoo trunks and branches';
      for (const [i, matrix] of matrices.entries()) {
        mesh.setMatrixAt(i, matrix);
        if (colors.length) mesh.setColorAt(i, colors[i]);
      }
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      if (detail.has(geometry)) {
        mesh.computeBoundingSphere();
        leafMeshes.push({ mesh, center: mesh.boundingSphere.center,
          near: geometry, distant: detail.get(geometry),
          far: geometry === wideLeaves.near ? wideLeaves.far : narrowLeaves.far });
      }
      group.add(mesh);
    }
    tiles.clear();
  }

  function update(camera, time = 0, scale = 1) {
    breeze.value = time;
    for (const { mesh, center, near, distant, far } of leafMeshes) {
      const cutoff = (mesh.geometry === near ? 24 : 20) * scale;
      const distance2 = center.distanceToSquared(camera.position);
      const outer = (mesh.geometry === far ? 46 : 52) * scale;
      mesh.geometry = distance2 < cutoff * cutoff ? near : distance2 < outer * outer ? distant : far;
    }
  }

  function dispose() {
    for (const [near, distant] of detail) {
      near.dispose();
      distant.dispose();
    }
    wideLeaves.far.dispose();
    narrowLeaves.far.dispose();
    leafMeshes.length = 0;
  }

  return { tree, shrub, finish, update, dispose };
}

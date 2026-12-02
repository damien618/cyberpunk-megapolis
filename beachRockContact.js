import * as THREE from 'three';

const MASK_WIDTH = 2048, MASK_HEIGHT = 1024;
const MIN_X = -232, MIN_Z = -96, SPAN_X = 464, SPAN_Z = 256;

// The rock hull is faceted and its sand intersection can have small notches.
// Use a hull of those intersections for a soft contact shadow at the base.
function contactHull(points) {
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  const turn = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const chain = list => {
    const hull = [];
    for (const point of list) {
      while (hull.length >= 2 && turn(hull.at(-2), hull.at(-1), point) <= 0) hull.pop();
      hull.push(point);
    }
    hull.pop();
    return hull;
  };
  return chain(points).concat(chain(points.reverse()));
}

export function createBeachRockContact(terrainHeight) {
  const canvas = document.createElement('canvas');
  canvas.width = MASK_WIDTH;
  canvas.height = MASK_HEIGHT;
  const mask = canvas.getContext('2d');
  mask.fillStyle = '#fff';
  mask.strokeStyle = '#fff';
  mask.lineJoin = 'round';
  const low = new THREE.Vector3(), high = new THREE.Vector3();
  const vertex = new THREE.Vector3();

  function add(geometry, matrix) {
    const positions = geometry.attributes.position;
    const vertices = [];
    const distances = [];
    for (let i = 0; i < positions.count; i++) {
      const p = vertex.fromBufferAttribute(positions, i).applyMatrix4(matrix).clone();
      vertices.push(p);
      distances.push(p.y - terrainHeight(p.x, p.z));
    }

    const points = [];
    for (let i = 0; i < vertices.length; i += 3) {
      for (let edge = 0; edge < 3; edge++) {
        const a = i + edge, b = i + (edge + 1) % 3;
        const da = distances[a], db = distances[b];
        if ((da < 0) === (db < 0)) continue;
        vertex.lerpVectors(vertices[a], vertices[b], da / (da - db));
        points.push(new THREE.Vector2(vertex.x, vertex.z));
      }
    }
    if (points.length < 3) return;
    const hull = contactHull(points);
    if (hull.length < 3) return;

    low.set(Infinity, 0, Infinity);
    high.set(-Infinity, 0, -Infinity);
    mask.beginPath();
    for (let i = 0; i < hull.length; i++) {
      const { x, y: z } = hull[i];
      low.min(vertex.set(x, 0, z));
      high.max(vertex);
      const px = (x - MIN_X) / SPAN_X * MASK_WIDTH;
      const py = (z - MIN_Z) / SPAN_Z * MASK_HEIGHT;
      if (i === 0) mask.moveTo(px, py);
      else mask.lineTo(px, py);
    }
    mask.closePath();
    mask.lineWidth = THREE.MathUtils.clamp(high.distanceTo(low) * 0.62, .8, 2.8);
    mask.fill();
    mask.stroke();
  }

  function bake() {
    // Bake into the sand, so every terrain LOD receives the same contact
    // shadow without having to line up a second surface over the slope.
    const soft = document.createElement('canvas');
    soft.width = MASK_WIDTH;
    soft.height = MASK_HEIGHT;
    const ctx = soft.getContext('2d');
    ctx.filter = 'blur(0.9px)';
    ctx.drawImage(canvas, 0, 0);
    canvas.width = canvas.height = 0;
    const rgba = ctx.getImageData(0, 0, MASK_WIDTH, MASK_HEIGHT).data;
    const alpha = new Uint8Array(MASK_WIDTH * MASK_HEIGHT);
    for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3];
    const texture = new THREE.DataTexture(alpha, MASK_WIDTH, MASK_HEIGHT, THREE.RedFormat);
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;

    return {
      texture,
      uvTransform: new THREE.Vector4(MIN_X, MIN_Z, 1 / SPAN_X, 1 / SPAN_Z),
    };
  }
  return { add, bake };
}

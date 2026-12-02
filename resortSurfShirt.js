import * as THREE from 'three';

const INK = '#235260';
const FOAM = '#f7e4ba';

function paintSurfScene(ctx) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(62, 120, 388, 281, [122, 122, 24, 24]);
  ctx.clip();
  const sky = ctx.createLinearGradient(0, 120, 0, 322);
  sky.addColorStop(0, '#f59886');
  sky.addColorStop(1, '#fbd3a0');
  ctx.fillStyle = sky;
  ctx.fillRect(62, 120, 388, 281);

  // The sunset is printed as bands, like a vintage surf-shop screen print.
  ctx.save();
  ctx.beginPath();
  ctx.arc(315, 237, 80, 0, Math.PI * 2);
  ctx.clip();
  for (const [y, height, color] of [
    [156, 61, '#ffc14c'], [219, 23, '#ffb04c'], [245, 19, '#f98a47'], [267, 40, '#ed6850'],
  ]) {
    ctx.fillStyle = color;
    ctx.fillRect(229, y, 172, height);
  }
  ctx.restore();

  ctx.fillStyle = '#69a690';
  ctx.beginPath();
  ctx.moveTo(59, 301);
  ctx.bezierCurveTo(183, 269, 265, 333, 456, 282);
  ctx.lineTo(456, 410);
  ctx.lineTo(59, 410);
  ctx.fill();
  ctx.fillStyle = '#237d86';
  ctx.beginPath();
  ctx.moveTo(55, 347);
  ctx.bezierCurveTo(144, 319, 220, 369, 282, 329);
  ctx.bezierCurveTo(322, 304, 355, 303, 385, 324);
  ctx.bezierCurveTo(343, 304, 319, 351, 371, 357);
  ctx.bezierCurveTo(404, 361, 429, 339, 459, 348);
  ctx.lineTo(459, 410);
  ctx.lineTo(55, 410);
  ctx.fill();
  ctx.strokeStyle = FOAM;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(180, 364);
  ctx.bezierCurveTo(252, 385, 302, 328, 337, 324);
  ctx.moveTo(323, 375);
  ctx.bezierCurveTo(378, 394, 407, 358, 435, 362);
  ctx.stroke();

  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(105, 350);
  ctx.bezierCurveTo(142, 309, 136, 261, 174, 221);
  ctx.bezierCurveTo(151, 270, 162, 312, 128, 353);
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.translate(174, 223);
  for (const [angle, length, arc] of [
    [-2.88, 81, -20], [-2.40, 64, -24], [-1.50, 56, -20],
    [-.84, 74, -25], [-.10, 87, -26], [.53, 65, -12],
  ]) {
    ctx.save();
    ctx.rotate(angle);
    ctx.scale(length / 82, 1);
    ctx.beginPath();
    ctx.moveTo(-2, 1);
    ctx.bezierCurveTo(20, arc, 54, arc - 6, 82, 4);
    ctx.bezierCurveTo(52, arc + 5, 28, 4, -2, 1);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.5;
  for (const [x, y, span] of [[225, 203, 17], [247, 185, 13]]) {
    ctx.beginPath();
    ctx.moveTo(x - span, y);
    ctx.quadraticCurveTo(x - span * .42, y - 6, x, y + 3);
    ctx.quadraticCurveTo(x + span * .55, y - 7, x + span, y - 6);
    ctx.stroke();
  }
  ctx.restore();
}

function printAtlas() {
  const size = 512;
  const canvas = Object.assign(document.createElement('canvas'), { width: size * 2, height: size });
  const ctx = canvas.getContext('2d');
  paintSurfScene(ctx);

  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = '900 78px "Arial Black", Arial, sans-serif';
  ctx.fillText('PACIFIC', 256, 105, 382);
  ctx.font = 'bold 35px "Arial Black", Arial, sans-serif';
  ctx.fillText('SURF CLUB', 256, 455);
  ctx.fillStyle = '#e17656';
  ctx.fillRect(66, 437, 64, 5);
  ctx.fillRect(382, 437, 64, 5);

  // The chest repeats just the illustration as a small round badge.
  ctx.save();
  ctx.translate(size, 0);
  ctx.beginPath();
  ctx.arc(256, 256, 169, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#efad87';
  ctx.fillRect(85, 85, 342, 342);
  ctx.translate(-112, -156);
  ctx.scale(1.43, 1.53);
  paintSurfScene(ctx);
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(size + 256, 256, 170, 0, Math.PI * 2);
  ctx.stroke();

  // Tiny breaks in the ink let the cotton show through at close range.
  let seed = 1978;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  for (let i = 0; i < 2600; i++) {
    ctx.fillRect(rnd() * canvas.width, rnd() * canvas.height, .6 + rnd() * 2.4, .45 + rnd() * 1.15);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.name = 'Pacific Surf Club screen print';
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function smoothShoulders(mesh) {
  const geometry = mesh.geometry.clone();
  const { position, normal } = geometry.attributes;
  const index = geometry.index;
  const points = [], byPosition = new Map(), vertexToPoint = [];
  const { smoothstep } = THREE.MathUtils;

  // UV islands split some of the same points. Keep them together during the
  // fit adjustment so the animated shirt cannot open a gap along a seam.
  for (let i = 0; i < position.count; i++) {
    const vertex = new THREE.Vector3().fromBufferAttribute(position, i);
    const key = vertex.toArray().map(n => Math.round(n * 1e5)).join(',');
    let point = byPosition.get(key);
    if (!point) {
      point = {
        vertex, fitted: vertex.clone(), adjacent: new Set(), normal: new THREE.Vector3(),
        blend: smoothstep(Math.abs(vertex.x), .115, .193) * smoothstep(vertex.y, 1.335, 1.485),
      };
      byPosition.set(key, point);
      points.push(point);
    }
    vertexToPoint.push(point);
  }
  const pointAt = i => vertexToPoint[index ? index.getX(i) : i];
  const count = index?.count ?? position.count;
  for (let i = 0; i < count; i += 3) {
    const a = pointAt(i), b = pointAt(i + 1), c = pointAt(i + 2);
    a.adjacent.add(b).add(c);
    b.adjacent.add(c).add(a);
    c.adjacent.add(a).add(b);
  }

  const delta = new THREE.Vector3();
  for (const point of points) {
    if (point.blend <= 0 || !point.adjacent.size) continue;
    delta.set(0, 0, 0);
    for (const neighbour of point.adjacent) delta.add(neighbour.vertex);
    delta.multiplyScalar(1 / point.adjacent.size).sub(point.vertex).clampLength(0, .009);
    point.fitted.addScaledVector(delta, .73 * point.blend);
  }

  const edge = new THREE.Vector3();
  for (let i = 0; i < count; i += 3) {
    const a = pointAt(i), b = pointAt(i + 1), c = pointAt(i + 2);
    delta.subVectors(b.fitted, a.fitted).cross(edge.subVectors(c.fitted, a.fitted));
    a.normal.add(delta);
    b.normal.add(delta);
    c.normal.add(delta);
  }
  for (const point of points) point.normal.normalize();
  for (let i = 0; i < position.count; i++) {
    const { fitted, normal: fittedNormal, blend } = vertexToPoint[i];
    if (blend <= 0) continue;
    position.setXYZ(i, fitted.x, fitted.y, fitted.z);
    delta.fromBufferAttribute(normal, i).lerp(fittedNormal, blend * .55).normalize();
    normal.setXYZ(i, delta.x, delta.y, delta.z);
  }
  position.needsUpdate = normal.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  mesh.geometry = geometry;
}

export function createResortSurfShirt() {
  const texture = printAtlas();
  function apply(material) {
    material.color.set('#f5e4ce');
    material.roughness = .92;
    material.normalScale.setScalar(.76);
    material.onBeforeCompile = shader => {
      shader.uniforms.uSurfInk = { value: texture };
      // The unskinned positions provide stable front and back print panels.
      // Keep the original garment UVs for the seam and fold normal map.
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vShirtRest;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShirtRest = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uSurfInk;\nvarying vec3 vShirtRest;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          bool onBack = vShirtRest.z < 0.0;
          vec2 inkUV = onBack
            ? vec2(-vShirtRest.x / .275 + .5, (vShirtRest.y - 1.247) / .315 + .5)
            : vec2((vShirtRest.x - .083) / .100 + .5, (vShirtRest.y - 1.412) / .100 + .5);
          float panel = onBack ? 1.0 - smoothstep(-.059, -.031, vShirtRest.z)
                               : smoothstep(.042, .079, vShirtRest.z);
          vec2 inkBounds = step(vec2(0.0), inkUV) * step(inkUV, vec2(1.0));
          // Sample outside the mask too, so neighboring samples have defined
          // derivatives at the edges of the screen print.
          vec2 atlasUV = clamp(inkUV, .015, .985);
          atlasUV.x = atlasUV.x * .5 + (onBack ? 0.0 : .5);
          vec4 ink = texture2D(uSurfInk, atlasUV);
          diffuseColor.rgb = mix(diffuseColor.rgb, ink.rgb, panel * ink.a * .94 * inkBounds.x * inkBounds.y);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          // The shoulder caps are taut while the waist keeps its soft folds.
          float shoulder = smoothstep(.115, .193, abs(vShirtRest.x)) * smoothstep(1.335, 1.485, vShirtRest.y);
          normal = normalize(mix(normal, nonPerturbedNormal, .72 * shoulder));`);
    };
    material.customProgramCacheKey = () => 'resort-surf-shirt';
  }
  return { texture, apply, fit: smoothShoulders };
}

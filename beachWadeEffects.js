import * as THREE from 'three';

const ringLimit = 40, dropLimit = 240;
const ringLife = 1.15, dropLife = .60;

export function createBeachWadeEffects(scene, surfaceHeight, renderer) {
  const ringGeometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const ringAges = new THREE.InstancedBufferAttribute(new Float32Array(ringLimit), 1);
  ringAges.setUsage(THREE.DynamicDrawUsage);
  ringGeometry.setAttribute('aAge', ringAges);
  const ringMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
    vertexShader: `
      attribute float aAge;
      varying vec2 vRing;
      varying float vAge;
      void main() {
        vRing = uv * 2.0 - 1.0;
        vAge = aAge;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vRing;
      varying float vAge;
      void main() {
        float r = length(vRing);
        float angle = atan(vRing.y, vRing.x);
        float wobble = .019 * sin(7.0 * angle + vAge * 4.0);
        float edge = 1.0 - smoothstep(.015, .062, abs(r - .83 + wobble));
        float inner = 1.0 - smoothstep(.025, .097, abs(r - .56 - wobble));
        float broken = .62 + .38 * sin(angle * 4.0 - vAge * 4.0);
        float fade = smoothstep(0.0, .055, vAge) * (1.0 - smoothstep(.28, 1.0, vAge));
        float alpha = (edge * .36 + inner * .16) * broken * fade;
        if (alpha < .012) discard;
        gl_FragColor = vec4(.73, .93, .93, alpha);
      }`,
  });
  const rings = new THREE.InstancedMesh(ringGeometry, ringMaterial, ringLimit);
  rings.name = 'Wader ripples';
  rings.count = 0;
  rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rings.frustumCulled = false;
  rings.renderOrder = 3;

  const dropGeometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(dropLimit * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const sizes = new THREE.BufferAttribute(new Float32Array(dropLimit), 1).setUsage(THREE.DynamicDrawUsage);
  const alphas = new THREE.BufferAttribute(new Float32Array(dropLimit), 1).setUsage(THREE.DynamicDrawUsage);
  dropGeometry.setAttribute('position', positions);
  dropGeometry.setAttribute('aSize', sizes);
  dropGeometry.setAttribute('aAlpha', alphas);
  dropGeometry.setDrawRange(0, 0);
  const dropMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uHeight: { value: 1 } },
    vertexShader: `
      attribute float aSize, aAlpha;
      uniform float uHeight;
      varying float vAlpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uHeight * projectionMatrix[1][1] * .5 / max(1.0, -mv.z), 1.0, 14.0);
      }`,
    fragmentShader: `
      varying float vAlpha;
      void main() {
        float r = length((gl_PointCoord - .5) * vec2(2.35, 2.0));
        float alpha = (1.0 - smoothstep(.23, 1.0, r)) * vAlpha;
        if (alpha < .025) discard;
        gl_FragColor = vec4(.84, .96, .97, alpha);
      }`,
  });
  const drops = new THREE.Points(dropGeometry, dropMaterial);
  drops.name = 'Wader splashes';
  drops.frustumCulled = false;
  drops.renderOrder = 4;
  scene.add(rings, drops);

  const ripples = Array.from({ length: ringLimit }, () => ({ expires: -Infinity }));
  const droplets = Array.from({ length: dropLimit }, () => ({ expires: -Infinity }));
  const matrix = new THREE.Matrix4();
  let rIndex = 0, dIndex = 0, seed = 7941;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

  function step(x, z, t, depth) {
    const ring = ripples[rIndex++ % ringLimit];
    const y = surfaceHeight(x, z, t);
    Object.assign(ring, { x, z, start: t, expires: t + ringLife, stretch: .87 + random() * .23 });
    const strength = 1 - .38 * THREE.MathUtils.smoothstep(depth, .25, .75);
    for (let i = 0; i < 6; i++) {
      const drop = droplets[dIndex++ % dropLimit];
      const a = i * Math.PI / 3 + random() * .7;
      const speed = (.27 + random() * .4) * strength;
      const vy = (.46 + random() * .58) * strength;
      Object.assign(drop, {
        x, y: y + .028, z, vx: Math.cos(a) * speed, vz: Math.sin(a) * speed, vy,
        start: t, expires: t + Math.min(dropLife, (vy + Math.sqrt(vy * vy + .224)) / 4),
        size: .021 + random() * .035,
      });
    }
  }

  function update(t, active) {
    let nRings = 0, nDrops = 0;
    for (const ring of ripples) {
      if (!active) ring.expires = -Infinity;
      if (ring.expires <= t) continue;
      const age = Math.max(0, (t - ring.start) / ringLife);
      const radius = .14 + age * .44;
      matrix.makeScale(radius, 1, radius * ring.stretch)
        .setPosition(ring.x, surfaceHeight(ring.x, ring.z, t) + .038, ring.z);
      rings.setMatrixAt(nRings, matrix);
      ringAges.setX(nRings++, age);
    }
    for (const drop of droplets) {
      if (!active) drop.expires = -Infinity;
      if (drop.expires <= t) continue;
      const age = Math.max(0, t - drop.start);
      positions.setXYZ(nDrops, drop.x + drop.vx * age, drop.y + (drop.vy - 2 * age) * age, drop.z + drop.vz * age);
      sizes.setX(nDrops, drop.size);
      alphas.setX(nDrops++, .76 * Math.min(1, (drop.expires - t) * 9));
    }
    rings.count = nRings;
    rings.visible = nRings > 0;
    drops.visible = nDrops > 0;
    dropGeometry.setDrawRange(0, nDrops);
    if (nRings) {
      rings.instanceMatrix.needsUpdate = true;
      ringAges.needsUpdate = true;
    }
    if (nDrops) {
      dropMaterial.uniforms.uHeight.value = renderer.domElement.height;
      positions.needsUpdate = sizes.needsUpdate = alphas.needsUpdate = true;
    }
  }
  return { step, update };
}

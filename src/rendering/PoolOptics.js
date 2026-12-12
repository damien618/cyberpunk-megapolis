import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

// Reuse Three's oblique clip plane and projected reflection, while keeping
// the pool's PBR material and the main camera's shadows.
export function poolOptics(camera, daylight) {
  // Both basins use the same screen buffer, but their different elevations
  // require separate reflection planes.
  const sceneColor = new THREE.FramebufferTexture(1, 1);
  sceneColor.type = THREE.HalfFloatType;
  sceneColor.minFilter = sceneColor.magFilter = THREE.LinearFilter;
  const mirrors = [];
  return {
    attach(water, scale = 1) {
      const mirror = attachMirror(water, camera, daylight, sceneColor, scale);
      mirrors.push(mirror);
      return mirror.uniforms;
    },
    dispose() {
      for (const mirror of mirrors) mirror.dispose();
      sceneColor.dispose();
    }
  };
}

function attachMirror(water, camera, daylight, sceneColor, scale) {
  const mirror = new Reflector(water.geometry, {
    textureWidth: 512 * scale, textureHeight: 384 * scale, multisample: 0
  });
  const matrix = new THREE.Matrix4();
  const inverse = new THREE.Matrix4();
  const { width, height } = water.geometry.parameters;
  const bounds = new THREE.Vector4(water.position.x, water.position.z, width / 2, height / 2);
  const active = { value: false };
  let nextUpdate = 0, lastLight = -1;
  water.onBeforeRender = (renderer, scene, view, geometry, material) => {
    if (material !== water.material) return;
    // The other basin can appear in the mirror. Suppress recursive optics.
    if (view !== camera) {
      active.value = false;
      return;
    }
    const target = renderer.getRenderTarget();
    active.value = !!target && target.texture.type === sceneColor.type && !target.samples &&
      camera.position.distanceToSquared(water.position) < 32 ** 2 &&
      camera.position.y > water.position.y;
    if (!active.value) return;

    const now = performance.now();
    if (now >= nextUpdate || lastLight !== daylight.value) {
      nextUpdate = now + 90;
      lastLight = daylight.value;
      mirror.matrixWorld.copy(water.matrixWorld);
      water.visible = false;
      try {
        mirror.onBeforeRender(renderer, scene, view);
      } finally {
        water.visible = true;
      }
      // Convert the local projector to world space for reuse as the camera moves.
      matrix.copy(mirror.material.uniforms.textureMatrix.value)
        .multiply(inverse.copy(water.matrixWorld).invert());
    }

    if (sceneColor.image.width !== target.width || sceneColor.image.height !== target.height) {
      sceneColor.dispose();
      sceneColor.image.width = target.width;
      sceneColor.image.height = target.height;
      sceneColor.needsUpdate = true;
    }
    renderer.copyFramebufferToTexture(sceneColor);
  };
  return {
    uniforms: {
      uPoolBounds: { value: bounds },
      uMirror: { value: mirror.getRenderTarget().texture },
      uProject: { value: matrix },
      uBasin: { value: sceneColor },
      uOptics: active
    },
    dispose() {
      mirror.dispose();
    }
  };
}

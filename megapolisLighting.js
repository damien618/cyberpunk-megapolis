import * as THREE from 'three';

function isVisible(light) {
  for (let node = light; node; node = node.parent) {
    if (!node.visible) return false;
  }
  return true;
}

function useActiveLocalLights(chunk) {
  // Keep the standard shadow/map paths for local lights that require them.
  // Three unrolls its standard loops for sampler indexing. The unshadowed
  // lights can loop over just the live fixtures without specializing shaders.
  return chunk.replace(
    /#pragma unroll_loop_start\s*\n\s*for \( int i = 0; i < (NUM_POINT_LIGHTS|NUM_SPOT_LIGHTS); i \+\+ \) \{[\s\S]*?#pragma unroll_loop_end/g,
    (standardLoop, count) => {
      const point = count === 'NUM_POINT_LIGHTS';
      const type = point ? 'Point' : 'Spot';
      const light = point ? 'pointLight' : 'spotLight';
      const condition = point ? 'NUM_POINT_LIGHT_SHADOWS == 0' : 'NUM_SPOT_LIGHT_SHADOWS == 0 && NUM_SPOT_LIGHT_MAPS == 0';
      return `#if ${condition}
      for (int i = 0; i < megapolisActive${type}Lights; i++) {
        ${light} = ${light}s[i];
        vec3 toLight = ${light}.position - geometryPosition;
        float range = ${light}.distance;
        if (range > 0.0 && dot(toLight, toLight) >= range * range) continue;
        get${type}LightInfo(${light}, geometryPosition, directLight);
        if (directLight.visible) {
          RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
        }
      }
      #else
      ${standardLoop}
      #endif`;
    }
  );
}

function skipUnlitShadowSamples(chunk) {
  // The physical BRDF multiplies direct light by N·L, including the separate
  // clearcoat normal. A shadow lookup cannot change pixels facing away from both.
  return chunk.replaceAll(
    '( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap',
    `( directLight.visible && receiveShadow
      #ifdef MEGAPOLIS_PHYSICAL_LIGHTS
        && (dot(geometryNormal, directLight.direction) > 0.0
          #ifdef USE_CLEARCOAT
            || dot(geometryClearcoatNormal, directLight.direction) > 0.0
          #endif
        )
      #endif
    ) ? getShadow( directionalShadowMap`
  );
}

export function stabilizeMegapolisLighting(scene, detachedMeshes = []) {
  const points = [];
  const spots = [];
  const materials = new Set();
  function collectMaterials(object) {
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material?.isMeshStandardMaterial || material?.isMeshPhongMaterial ||
          material?.isMeshLambertMaterial || material?.isMeshToonMaterial) materials.add(material);
    }
  }
  scene.traverse(object => {
    if (object.isPointLight) points.push(object);
    if (object.isSpotLight) spots.push(object);
    collectMaterials(object);
  });
  for (const root of detachedMeshes) root.traverse(collectMaterials);

  const activePoints = { value: 0 };
  const activeSpots = { value: 0 };
  const lightChunk = skipUnlitShadowSamples(useActiveLocalLights(THREE.ShaderChunk.lights_fragment_begin));
  const originalHooks = new Map();
  for (const material of materials) {
    originalHooks.set(material, [material.onBeforeCompile, material.customProgramCacheKey]);
    const compile = material.onBeforeCompile;
    const cacheKey = material.customProgramCacheKey();
    material.customProgramCacheKey = () => `${cacheKey}|megapolis-local-lights`;
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      if (this.isMeshStandardMaterial) shader.defines.MEGAPOLIS_PHYSICAL_LIGHTS = 1;
      shader.uniforms.megapolisActivePointLights = activePoints;
      shader.uniforms.megapolisActiveSpotLights = activeSpots;
      shader.fragmentShader = `uniform int megapolisActivePointLights;
        uniform int megapolisActiveSpotLights;\n` +
        shader.fragmentShader.replace('#include <lights_fragment_begin>', lightChunk);
    };
    material.needsUpdate = true;
  }

  // Three specializes the shader on the number of visible lights. Zero-light
  // slots keep that number constant as the original fixtures switch in/out.
  // Three keeps traversal order for unshadowed, untextured lights, so these
  // slots follow the real lights in the uniform arrays.
  const groups = [[points, THREE.PointLight, activePoints], [spots, THREE.SpotLight, activeSpots]]
    .map(([fixtures, Light, active]) => ({
      fixtures,
      active,
      padding: fixtures.map(() => {
        const light = new Light(0xffffff, 0);
        light.position.y = 1;
        scene.add(light);
        if (light.isSpotLight) scene.add(light.target);
        return light;
      }),
    }));

  const frustum = new THREE.Frustum();
  const viewProjection = new THREE.Matrix4();
  const lightBounds = new THREE.Sphere();
  const outOfView = [];
  function restoreLocalLights() {
    for (const light of outOfView) light.visible = true;
    outOfView.length = 0;
  }

  function updateLightSlots(camera) {
    if (camera) {
      viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(viewProjection, camera.coordinateSystem);
    }
    for (const { fixtures, padding, active } of groups) {
      let inactive = 0;
      for (const light of fixtures) {
        if (!isVisible(light)) {
          inactive++;
          continue;
        }
        if (!camera || light.castShadow || light.map || light.distance <= 0) continue;
        // A finite light cannot illuminate a visible surface if its entire
        // range is outside the camera frustum. Keep its assigned zone state.
        light.getWorldPosition(lightBounds.center);
        lightBounds.radius = light.distance;
        if (frustum.intersectsSphere(lightBounds)) continue;
        light.visible = false;
        outOfView.push(light);
        inactive++;
      }
      active.value = fixtures.length - inactive;
      for (let i = 0; i < padding.length; i++) padding[i].visible = i < inactive;
    }
    return restoreLocalLights;
  }
  updateLightSlots.dispose = () => {
    for (const [material,[compile,key]] of originalHooks) {
      material.onBeforeCompile = compile;
      material.customProgramCacheKey = key;
    }
    originalHooks.clear();
    materials.clear();
  };
  return updateLightSlots;
}

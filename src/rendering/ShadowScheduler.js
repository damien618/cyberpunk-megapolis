import * as THREE from 'three';

export function scheduleShadows(csm, camera, quality) {
  const shadowIntervals = [60, 140, 250, 400];
  const cascades = csm.lights.map((light, index) => {
    light.shadow.autoUpdate = false;
    light.shadow.needsUpdate = true;
    return { shadow: light.shadow, interval: shadowIntervals[index], lastUpdate: -Infinity,
      position: new THREE.Vector3(Infinity, Infinity, Infinity), rotation: new THREE.Quaternion() };
  });
  const sunDirection = csm.csm.lightDirection.clone();
  const previousShadowView = new THREE.Vector3(Infinity, Infinity, Infinity);
  const previousShadowRotation = new THREE.Quaternion();
  function refresh() {
    for (const { shadow } of cascades) shadow.needsUpdate = true;
  }

  function update(visible = true) {
    if (!visible) {
      for (const { shadow } of cascades) shadow.needsUpdate = false;
      previousShadowView.set(Infinity, Infinity, Infinity);
      return;
    }
    // Stagger shadow draws. The overlapping cascades already cover small camera
    // movements, while turns and cuts refresh the near view without waiting.
    const shadowTime = performance.now();
    if (sunDirection.distanceToSquared(csm.csm.lightDirection) > .0004 ||
        previousShadowView.distanceToSquared(camera.position) > 14 ** 2 ||
        previousShadowRotation.angleTo(camera.quaternion) > 0.9) {
      sunDirection.copy(csm.csm.lightDirection);
      refresh();
    } else {
      // A room mostly sees the nearest cascade. Spend less of the frame on
      // distant scenery while retaining full updates on cuts and sun changes.
      const interior = quality.name === 'auto' && quality.interiorClarity > .75;
      const near = cascades[0];
      if (near.position.distanceToSquared(camera.position) > 4 || near.rotation.angleTo(camera.quaternion) > 0.14) {
        near.shadow.needsUpdate = true;
      } else {
        let priority = 1;
        const spacing = quality.low ? 1.65 : 1;
        let next = null;
        for (let i = 0; i < cascades.length; i++) {
          const state = cascades[i];
          const age = (shadowTime - state.lastUpdate) / (state.interval * spacing * (interior && i > 0 ? 2 : 1));
          const angularChange = state.rotation.angleTo(camera.quaternion) / (i === 0 ? 0.14 : interior ? .48 : .26);
          const urgency = Math.max(age, angularChange);
          if (urgency < priority) continue;
          priority = urgency;
          next = state;
        }
        if (next) next.shadow.needsUpdate = true;
      }
    }
    for (const state of cascades) {
      if (!state.shadow.needsUpdate) continue;
      state.lastUpdate = shadowTime;
      state.position.copy(camera.position);
      state.rotation.copy(camera.quaternion);
    }
    previousShadowView.copy(camera.position);
    previousShadowRotation.copy(camera.quaternion);
    csm.update();
  }
  return { update, refresh };
}

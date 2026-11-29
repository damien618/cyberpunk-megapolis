/**
 * @fileoverview Stage B Evolutionary Bridge: Native WebGPU & Three Shading Language (TSL).
 *
 * ARCHITECTURAL MIGRATION NOTES (Stage A -> Stage B):
 * ---------------------------------------------------
 * 1. Why Stage A and Stage B Are Strictly Separated:
 *    - Stage A runs on modernized WebGL 2 (`THREE.WebGLRenderer`) with `EffectComposer`
 *      (`GTAOPass`, `UnrealBloomPass`, `LUTPass`, `OutputPass`) and `three/addons/csm/CSM.js`.
 *    - Classic `EffectComposer` passes directly invoke `renderer.getContext()` and compile
 *      raw GLSL strings; passing `WebGPURenderer` into `EffectComposer` throws
 *      `TypeError: renderer.getContext is not a function`.
 *    - Likewise, `CSM.js` injects GLSL via `material.onBeforeCompile`, which is bypassed by
 *      `WebGPURenderer`'s WGSL node compiler (`NodeBuilder`).
 *
 * 2. Zero Stage-A Overhead Guarantee:
 *    - This module uses ONLY lazy dynamic `import('three/webgpu')` and `import('three/tsl')`
 *      inside async functions. Importing `WebGPUStageBBridge.js` in Stage A pages never
 *      evaluates `vendor/three/three.webgpu.js` or `vendor/three/three.tsl.js` until a
 *      Stage B pipeline or TSL node factory is explicitly invoked.
 *
 * 3. Production Cutover Checklist for Stage B:
 *    - Replace `EffectComposer` / `PostProcessingPipeline` with `createWebGPURenderPipeline()`.
 *    - Replace `CSMLightingManager` (`CSM.js`) with `CSMShadowNode` attached to `DirectionalLight.shadow.shadowNode`.
 *    - Replace regex-based `material.onBeforeCompile` hooks (e.g. `jungleVegetation.js` wind
 *      chunks and scrolling/pulsing neon shaders) with `createTSLFoliageWindNode()` and
 *      `createTSLPulsingNeonNode()` assigned to `NodeMaterial.positionNode` / `emissiveNode`.
 */

let _stageBModulesPromise = null;

/**
 * Lazily loads `three/webgpu` and `three/tsl` once when Stage B is explicitly invoked.
 * @returns {Promise<{ WEBGPU: typeof import('three/webgpu'), TSL: typeof import('three/tsl') }>}
 */
async function loadStageBModules() {
  if (!_stageBModulesPromise) {
    _stageBModulesPromise = Promise.all([
      import('three/webgpu'),
      import('three/tsl'),
    ]).then(([WEBGPU, TSL]) => ({ WEBGPU, TSL }));
  }
  return _stageBModulesPromise;
}

/**
 * Probes whether native WebGPU is supported and an adapter can be acquired in the current browser.
 * @returns {Promise<boolean>}
 */
export async function isWebGPUAvailable() {
  if (typeof navigator === 'undefined' || !navigator.gpu) {
    return false;
  }
  try {
    const adapter = await navigator.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

/**
 * Initializes the Stage B Native WebGPU `WebGPURenderer` and TSL `THREE.PostProcessing`
 * node graph (`pass` -> HDR high-pass bloom -> Khronos `NeutralToneMapping`), replacing
 * Stage A's WebGL 2 `EffectComposer`.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {import('three').Scene} scene
 * @param {import('three').Camera} camera
 * @param {object} [options={}]
 * @param {boolean} [options.antialias=true]
 * @param {boolean} [options.forceWebGL=false]
 * @param {number} [options.exposure=1.0]
 * @param {number} [options.bloomStrength=0.42]
 * @param {number} [options.bloomRadius=0.65]
 * @param {number} [options.bloomThreshold=1.1]
 * @returns {Promise<{
 *   renderer: any,
 *   postProcessing: any,
 *   scenePass: any,
 *   bloomNode: any,
 *   render: () => void,
 *   renderAsync: () => Promise<void>,
 *   setSize: (width: number, height: number) => void,
 *   dispose: () => void
 * }>}
 */
export async function createWebGPURenderPipeline(canvas, scene, camera, options = {}) {
  const { WEBGPU, TSL } = await loadStageBModules();

  const renderer = new WEBGPU.WebGPURenderer({
    canvas,
    antialias: options.antialias ?? true,
    powerPreference: options.powerPreference ?? 'high-performance',
    forceWebGL: options.forceWebGL ?? false,
  });

  if (typeof window !== 'undefined') {
    const dpr = Math.min(window.devicePixelRatio || 1, options.maxPixelRatio ?? 2);
    renderer.setPixelRatio(dpr);
    const width = options.width ?? (canvas?.clientWidth || window.innerWidth || 1280);
    const height = options.height ?? (canvas?.clientHeight || window.innerHeight || 720);
    renderer.setSize(width, height, false);
  }

  renderer.toneMapping = WEBGPU.NeutralToneMapping;
  renderer.toneMappingExposure = options.exposure ?? 1.0;
  renderer.shadowMap.enabled = options.shadows !== false;

  await renderer.init();

  const postProcessing = new WEBGPU.PostProcessing(renderer);
  const scenePass = TSL.pass(scene, camera);
  const sceneColorNode = scenePass.getTextureNode('output');

  const strength = options.bloomStrength ?? 0.42;
  const radius = options.bloomRadius ?? 0.65;
  const threshold = options.bloomThreshold ?? 1.1;

  let bloomNode = null;
  try {
    // Prefer Three.js r173 TSL display BloomNode addon if vendored; fall back to pure TSL blur
    const bloomAddon = await import('three/addons/tsl/display/BloomNode.js');
    if (typeof bloomAddon.bloom === 'function') {
      bloomNode = bloomAddon.bloom(sceneColorNode, strength, radius, threshold);
    }
  } catch {
    // Pure TSL HDR high-pass + Gaussian blur node fallback using core `three/tsl` exports
    const luma = TSL.luminance(sceneColorNode.rgb);
    const mask = TSL.smoothstep(TSL.float(threshold), TSL.float(threshold + 0.5), luma);
    const brightPass = sceneColorNode.mul(mask);
    bloomNode = TSL.blur(brightPass, TSL.float(radius)).mul(TSL.float(strength));
  }

  const combinedNode = bloomNode ? sceneColorNode.add(bloomNode) : sceneColorNode;
  postProcessing.outputNode = TSL.toneMapping(
    WEBGPU.NeutralToneMapping,
    TSL.float(options.exposure ?? 1.0),
    combinedNode
  );

  let disposed = false;
  return {
    renderer,
    postProcessing,
    scenePass,
    bloomNode,
    render() {
      if (!disposed) postProcessing.render();
    },
    async renderAsync() {
      if (!disposed) await postProcessing.renderAsync();
    },
    setSize(width, height) {
      if (disposed) return;
      renderer.setSize(Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)), false);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      postProcessing.dispose?.();
      scenePass.dispose?.();
      bloomNode?.dispose?.();
      renderer.dispose();
    },
  };
}

/**
 * Builds a Three Shading Language (TSL) vertex `positionNode` replacing legacy
 * `material.onBeforeCompile` `WIND_CHUNK` GLSL string regexes (e.g. `jungleVegetation.js`).
 * Compiles cleanly to both WGSL (WebGPU) and GLSL (WebGL 2 fallback).
 *
 * @param {object} [options={}]
 * @param {number} [options.speed=1.8] Wind oscillation frequency
 * @param {number} [options.swayX=0.12] Horizontal X sway amplitude in meters
 * @param {number} [options.swayY=0.04] Vertical Y bobbing amplitude in meters
 * @param {number} [options.swayZ=0.10] Horizontal Z sway amplitude in meters
 * @param {number} [options.maxHeight=1.0] Local Y height at which sway reaches full weight
 * @returns {Promise<{ positionNode: any, uniforms: { speed: any, amplitude: any } }>}
 */
export async function createTSLFoliageWindNode(options = {}) {
  const { TSL } = await loadStageBModules();
  const { positionLocal, positionWorld, time, sin, cos, vec3, uniform, float } = TSL;

  const uSpeed = uniform(options.speed ?? 1.8);
  const uAmplitude = uniform(
    vec3(options.swayX ?? 0.12, options.swayY ?? 0.04, options.swayZ ?? 0.10)
  );
  const invMaxHeight = 1.0 / Math.max(0.01, options.maxHeight ?? 1.0);

  const windTime = time.mul(uSpeed);
  const windOffset = vec3(
    sin(windTime.add(positionWorld.x.mul(0.4))).mul(uAmplitude.x),
    cos(windTime.add(positionWorld.z.mul(0.3))).mul(uAmplitude.y),
    sin(windTime.add(positionWorld.y.mul(0.5))).mul(uAmplitude.z)
  );

  const heightWeight = positionLocal.y.mul(float(invMaxHeight)).clamp(0.0, 1.0);
  const positionNode = positionLocal.add(windOffset.mul(heightWeight));

  return {
    positionNode,
    uniforms: {
      speed: uSpeed,
      amplitude: uAmplitude,
    },
  };
}

/**
 * Builds TSL `colorNode` and HDR `emissiveNode` graphs for pulsing cyberpunk neon signage,
 * replacing `onBeforeCompile` fragment hacks with type-safe WGSL/GLSL shader nodes.
 *
 * @param {import('three').Texture | null | object} [neonTextureOrOpts=null]
 * @param {object} [options={}]
 * @param {number | string} [options.primaryColor=0x00f0ff]
 * @param {number | string} [options.secondaryColor=0xff0055]
 * @param {number} [options.pulseSpeed=8.0]
 * @param {number} [options.intensity=5.0] HDR luminance (> 1.1 bloom threshold)
 * @returns {Promise<{ colorNode: any, emissiveNode: any, uniforms: { pulseSpeed: any, intensity: any } }>}
 */
export async function createTSLPulsingNeonNode(neonTextureOrOpts = null, options = {}) {
  const { TSL } = await loadStageBModules();
  const { texture, time, sin, mix, color, uniform } = TSL;

  let neonTex = neonTextureOrOpts;
  let opts = options;
  if (neonTextureOrOpts && !neonTextureOrOpts.isTexture && typeof neonTextureOrOpts === 'object') {
    neonTex = neonTextureOrOpts.map ?? null;
    opts = neonTextureOrOpts;
  }

  const uPulseSpeed = uniform(opts.pulseSpeed ?? 8.0);
  const uIntensity = uniform(opts.intensity ?? 5.0);

  const primaryCol = color(opts.primaryColor ?? 0x00f0ff);
  const secondaryCol = color(opts.secondaryColor ?? 0xff0055);

  const pulseFactor = sin(time.mul(uPulseSpeed)).mul(0.5).add(0.5);
  const neonPalette = mix(primaryCol, secondaryCol, pulseFactor);

  const colorNode = neonTex ? texture(neonTex) : color(0x06070a);
  const emissiveBase = neonTex ? texture(neonTex).rgb.mul(neonPalette) : neonPalette;
  const emissiveNode = emissiveBase.mul(uIntensity);

  return {
    colorNode,
    emissiveNode,
    uniforms: {
      pulseSpeed: uPulseSpeed,
      intensity: uIntensity,
    },
  };
}

/**
 * Convenience helper upgrading or creating a Stage B `MeshStandardNodeMaterial`
 * wired with TSL foliage wind animation.
 *
 * @param {object} [materialParams={}]
 * @param {object} [windOptions={}]
 * @returns {Promise<{ material: any, windUniforms: { speed: any, amplitude: any } }>}
 */
export async function createTSLFoliageMaterial(materialParams = {}, windOptions = {}) {
  const { WEBGPU } = await loadStageBModules();
  const { positionNode, uniforms } = await createTSLFoliageWindNode(windOptions);
  const material = new WEBGPU.MeshStandardNodeMaterial(materialParams);
  material.positionNode = positionNode;
  return { material, windUniforms: uniforms };
}

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { LUTPass } from 'three/addons/postprocessing/LUTPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { LUTCubeLoader } from 'three/addons/loaders/LUTCubeLoader.js';

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep01(t) {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

/**
 * Lightweight single-draw lens post-processing shader combining subtle radial
 * chromatic aberration (0.0009) and animated temporal film grain (0.018) to
 * eliminate 8-bit sky/fog banding without adding extra framebuffer passes.
 */
export const CinemaLensShader = {
  name: 'CinemaLensShader',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0.0 },
    uAberration: { value: 0.0009 },
    uGrain: { value: 0.018 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uAberration;
    uniform float uGrain;
    varying vec2 vUv;

    void main() {
      vec2 dir = vUv - vec2(0.5);
      float dist2 = dot(dir, dir);
      vec2 offset = dir * (uAberration * (0.5 + dist2 * 2.0));

      vec2 uvR = clamp(vUv + offset, vec2(0.0005), vec2(0.9995));
      vec2 uvB = clamp(vUv - offset, vec2(0.0005), vec2(0.9995));

      float r = texture2D(tDiffuse, uvR).r;
      vec4 centerSample = texture2D(tDiffuse, vUv);
      float b = texture2D(tDiffuse, uvB).b;

      vec3 col = vec3(r, centerSample.g, b);

      vec2 seed = vUv * 512.0 + vec2(fract(uTime * 0.37) * 97.13, fract(uTime * 0.73) * 61.79);
      float noise = fract(sin(dot(seed, vec2(12.9898, 78.233))) * 43758.5453);
      col = max(vec3(0.0), col + (noise - 0.5) * uGrain);

      gl_FragColor = vec4(col, centerSample.a);
    }
  `,
};

const LUT_PRESET_NAMES = Object.freeze(['neutral', 'cyberpunk', 'coastal', 'tropical', 'shinto', 'zoo']);

const SCENE_TO_LUT_ALIAS = Object.freeze({
  neutral: 'neutral',
  airport: 'neutral',
  cyberpunk: 'cyberpunk',
  city: 'cyberpunk',
  menu: 'cyberpunk',
  coastal: 'coastal',
  la: 'coastal',
  beach: 'coastal',
  cruise: 'coastal',
  tropical: 'tropical',
  jungle: 'tropical',
  resort: 'tropical',
  zoo: 'zoo',
  shinto: 'shinto',
});

/**
 * Evaluates a procedural color-grading transform on normalized RGB [0, 1]^3.
 *
 * @param {string} preset
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @returns {[number, number, number]}
 */
function evaluatePresetColor(preset, r, g, b) {
  if (preset === 'neutral') {
    return [r, g, b];
  }

  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (preset === 'zoo') {
    // Soften the grass and warm earth while preserving their luminance.
    const saturation = 0.55;
    return [luma + (r - luma) * saturation, luma + (g - luma) * saturation, luma + (b - luma) * saturation];
  }

  const shadowWeight = 1.0 - smoothstep01(luma * 2.2);
  const highlightWeight = smoothstep01((luma - 0.35) / 0.65);
  const midWeight = Math.max(0.0, 1.0 - shadowWeight - highlightWeight * 0.65);

  let outR = r;
  let outG = g;
  let outB = b;

  switch (preset) {
    case 'cyberpunk': {
      // Neo-Tokyo split toning: cool cyan/indigo shadows, punchy magenta-teal mids
      const contrast = 1.08;
      outR = (r - 0.5) * contrast + 0.5 - 0.035 * shadowWeight + 0.045 * midWeight;
      outG = (g - 0.5) * contrast + 0.5 + 0.018 * shadowWeight + 0.015 * highlightWeight;
      outB = (b - 0.5) * contrast + 0.5 + 0.065 * shadowWeight + 0.03 * midWeight;
      break;
    }
    case 'coastal': {
      // Sunlit Pacific coast: airy azure shadow lift + warm golden highlights
      outR = r + 0.048 * highlightWeight - 0.012 * shadowWeight;
      outG = g + 0.022 * highlightWeight + 0.01 * midWeight;
      outB = b + 0.038 * shadowWeight - 0.018 * highlightWeight;
      break;
    }
    case 'tropical': {
      // Lush rainforest & lagoon: vibrant emerald greens, turquoise mids, warm sand
      const satBoost = 1.12;
      outR = luma + (r - luma) * satBoost + 0.032 * highlightWeight;
      outG = luma + (g - luma) * (satBoost + 0.05) + 0.02 * midWeight;
      outB = luma + (b - luma) * satBoost + 0.024 * shadowWeight - 0.01 * highlightWeight;
      break;
    }
    case 'shinto': {
      // Sunset shrine: warm amber highlights, rich vermilion reds, deep indigo shadows
      const redDominance = Math.max(0.0, r - 0.5 * (g + b));
      outR = r + 0.055 * highlightWeight + 0.075 * redDominance;
      outG = g + 0.022 * highlightWeight - 0.01 * shadowWeight;
      outB = b + 0.04 * shadowWeight - 0.03 * highlightWeight;
      break;
    }
    default:
      break;
  }

  return [clamp01(outR), clamp01(outG), clamp01(outB)];
}

/**
 * Generates an in-memory 3D LUT texture (`THREE.Data3DTexture`, default 16^3) with
 * linear trilinear hardware filtering and zero network I/O.
 *
 * @param {string} [preset='neutral']
 * @param {number} [size=16]
 * @returns {THREE.Data3DTexture}
 */
export function createProceduralLUT3D(preset = 'neutral', size = 16) {
  const dim = Math.max(2, Math.floor(size));
  const data = new Uint8Array(dim * dim * dim * 4);
  const inv = 1.0 / (dim - 1);

  let ptr = 0;
  for (let bi = 0; bi < dim; bi++) {
    const b = bi * inv;
    for (let gi = 0; gi < dim; gi++) {
      const g = gi * inv;
      for (let ri = 0; ri < dim; ri++) {
        const r = ri * inv;
        const [or, og, ob] = evaluatePresetColor(preset, r, g, b);
        data[ptr++] = Math.round(or * 255);
        data[ptr++] = Math.round(og * 255);
        data[ptr++] = Math.round(ob * 255);
        data[ptr++] = 255;
      }
    }
  }

  const tex3D = new THREE.Data3DTexture(data, dim, dim, dim);
  tex3D.name = `ProceduralLUT3D_${preset}`;
  tex3D.format = THREE.RGBAFormat;
  tex3D.type = THREE.UnsignedByteType;
  tex3D.minFilter = THREE.LinearFilter;
  tex3D.magFilter = THREE.LinearFilter;
  tex3D.wrapS = THREE.ClampToEdgeWrapping;
  tex3D.wrapT = THREE.ClampToEdgeWrapping;
  tex3D.wrapR = THREE.ClampToEdgeWrapping;
  tex3D.unpackAlignment = 1;
  tex3D.generateMipmaps = false;
  tex3D.needsUpdate = true;
  return tex3D;
}

class SceneGTAOPass extends GTAOPass {
  constructor(scene, camera, width, height, resolutionScale, blendInPlace) {
    super(scene, camera, Math.max(1, Math.floor(width * resolutionScale)),
      Math.max(1, Math.floor(height * resolutionScale)));
    this.resolutionScale = resolutionScale;
    this.blendInPlace = blendInPlace;
  }

  reuseSceneDepth() {
    this.useSceneDepth = true;
    // The AO target normally writes the same value to all three color channels.
    // Store the reconstructed normal alongside AO for the denoiser to reuse.
    this.gtaoMaterial.fragmentShader = this.gtaoMaterial.fragmentShader.replace(
      'gl_FragColor = FRAGMENT_OUTPUT;', `
        #ifdef REUSE_SCENE_NORMALS
          gl_FragColor = vec4(ao, packNormalToRGB(viewNormal));
        #else
          gl_FragColor = FRAGMENT_OUTPUT;
        #endif`
    );
    this.pdMaterial.fragmentShader = this.pdMaterial.fragmentShader
      .replace('vec3 getViewNormal(const vec2 uv) {', `vec3 getViewNormal(const vec2 uv, const vec4 aoSample) {
        #ifdef REUSE_SCENE_NORMALS
          return normalize(unpackRGBToNormal(aoSample.gba));
        #endif`)
      .replace('vec3 sampleNormal = getViewNormal(sampleUv);', 'vec3 sampleNormal = getViewNormal(sampleUv, sampleTexel);')
      .replace('vec3 neighborColor = sampleTexel.rgb;', `
        #ifdef REUSE_SCENE_NORMALS
          if (sampleDepth >= 1.0) return;
          vec3 neighborColor = vec3(sampleTexel.r);
        #else
          vec3 neighborColor = sampleTexel.rgb;
        #endif`)
      .replace('vec3 viewNormal = getViewNormal(vUv);', 'vec4 texel = textureLod(tDiffuse, vUv, 0.0);\n        vec3 viewNormal = getViewNormal(vUv, texel);')
      .replace(/vec4 texel = textureLod\(tDiffuse, vUv, 0\.0\);\s+vec3 center = texel\.rgb;/, `
        #ifdef REUSE_SCENE_NORMALS
          vec3 center = vec3(texel.r);
        #else
          vec3 center = texel.rgb;
        #endif`)
      .replace('vec3 denoised = texel.rgb;', 'vec3 denoised = center;');
  }

  setSize(width, height) {
    super.setSize(Math.max(1, Math.floor(width * this.resolutionScale)),
      Math.max(1, Math.floor(height * this.resolutionScale)));
  }

  render(renderer, writeBuffer, readBuffer, dt, maskActive) {
    const output = this.output;
    const sceneDepth = this.useSceneDepth && output === GTAOPass.OUTPUT.Default ? readBuffer.depthTexture : null;
    if (sceneDepth && this.depthTexture !== sceneDepth) {
      const needsUpdate = this._renderGBuffer;
      this.setGBuffer(sceneDepth);
      this.depthRenderMaterial.uniforms.tDepth.value = sceneDepth;
      if (needsUpdate) {
        for (const material of [this.gtaoMaterial, this.pdMaterial]) {
          material.defines.REUSE_SCENE_NORMALS = '';
          material.needsUpdate = true;
        }
      }
    } else if (!sceneDepth && !this._renderGBuffer) {
      this.setGBuffer(this.normalRenderTarget.depthTexture, this.normalRenderTarget.texture);
      this._renderGBuffer = true;
      for (const material of [this.gtaoMaterial, this.pdMaterial]) {
        delete material.defines.REUSE_SCENE_NORMALS;
        material.needsUpdate = true;
      }
    }
    const inPlace = this.blendInPlace && output === GTAOPass.OUTPUT.Default &&
      !this.renderToScreen && !maskActive && readBuffer.samples === 0;
    this.needsSwap = !inPlace;
    if (!inPlace) {
      super.render(renderer, writeBuffer, readBuffer, dt, maskActive);
      return;
    }

    // Generate the same AO, then multiply the scene buffer directly. The
    // blend shader reads only the AO texture, so the color copy is redundant.
    this.output = GTAOPass.OUTPUT.Off;
    try {
      super.render(renderer, writeBuffer, readBuffer, dt, maskActive);
    } finally {
      this.output = output;
    }
    this.blendMaterial.uniforms.intensity.value = this.blendIntensity;
    this.blendMaterial.uniforms.tDiffuse.value = this.gtaoMap;
    this.renderPass(renderer, this.blendMaterial, readBuffer);
  }

  renderOverride(renderer, material, target, clearColor, clearAlpha) {
    // The unlit normal/depth pass cannot use shadows. Keep the maps from RenderPass.
    const shadowsEnabled = renderer.shadowMap.enabled;
    renderer.shadowMap.enabled = false;
    try {
      super.renderOverride(renderer, material, target, clearColor, clearAlpha);
    } finally {
      renderer.shadowMap.enabled = shadowsEnabled;
    }
  }
}

// Reuse the stock output transform, but sample the grading LUT before it.
// This eliminates the intermediate full-resolution HDR image when lens is off.
class GradedOutputPass extends OutputPass {
  constructor(lutPass) {
    super();
    this.lutPass = lutPass;
    const material = this.material;
    material.glslVersion = THREE.GLSL3;
    material.vertexShader = material.vertexShader.replaceAll('attribute ', 'in ')
      .replace('varying vec2 vUv;', 'out vec2 vUv;');
    material.fragmentShader = material.fragmentShader
      .replace('varying vec2 vUv;', `in vec2 vUv;
        out vec4 outputColor;
        uniform highp sampler3D gradingLut;
        uniform float gradingLutSize;
        uniform float interiorClarity;
        uniform float gradingIntensity;`)
      .replace('gl_FragColor = texture2D( tDiffuse, vUv );', `gl_FragColor = texture(tDiffuse, vUv);
        // Restore local texture contrast in the existing output pass. Limit
        // both sides of the correction so lights and signs do not grow halos.
        if (interiorClarity > 0.0) {
          vec3 center = gl_FragColor.rgb;
          vec3 avg = .25 * (textureOffset(tDiffuse, vUv, ivec2(-1,0)).rgb
                          + textureOffset(tDiffuse, vUv, ivec2(1,0)).rgb
                          + textureOffset(tDiffuse, vUv, ivec2(0,-1)).rgb
                          + textureOffset(tDiffuse, vUv, ivec2(0,1)).rgb);
          vec3 bound = min(vec3(.035), center * .15);
          gl_FragColor.rgb += interiorClarity * clamp(.38 * (center - avg), -bound, bound);
        }
        if (gradingIntensity != 0.0) {
          float pixelWidth = 1.0 / gradingLutSize;
          vec3 uvw = vec3(0.5 * pixelWidth) + gl_FragColor.rgb * (1.0 - pixelWidth);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, texture(gradingLut, uvw).rgb, gradingIntensity);
        }`)
      .replaceAll('gl_FragColor', 'outputColor');
    this.uniforms.gradingLut = lutPass.uniforms.lut;
    this.uniforms.gradingLutSize = lutPass.uniforms.lutSize;
    this.uniforms.interiorClarity = { value: 0 };
    this.uniforms.gradingIntensity = { value: 0 };
  }

  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.gradingIntensity.value = this.lutPass.useOutputGrading ? this.lutPass.intensity : 0;
    super.render(renderer, writeBuffer, readBuffer);
  }
}

class OutputCompatibleLUTPass extends LUTPass {
  render(...args) {
    this.needsSwap = !this.useOutputGrading;
    if (!this.useOutputGrading) super.render(...args);
  }
}

function optimizeBloomBuffers(pass) {
  for (const target of [pass.renderTargetBright, ...pass.renderTargetsHorizontal, ...pass.renderTargetsVertical]) {
    target.depthBuffer = false;
  }
  // The highest-resolution blur has equally sized input and output in both
  // directions. One bilinear sample can therefore combine adjacent taps.
  const firstBlur = pass.separableBlurMaterials[0];
  const [, tap1, tap2] = firstBlur.uniforms.gaussianCoefficients.value;
  firstBlur.uniforms.tapPair = { value: new THREE.Vector2((tap1 + 2 * tap2) / (tap1 + tap2), tap1 + tap2) };
  firstBlur.fragmentShader = firstBlur.fragmentShader.replace(/void main\(\) \{[\s\S]*$/, `
    uniform vec2 tapPair;
    void main() {
      vec2 offset = direction * invSize * tapPair.x;
      vec3 center = texture2D(colorTexture, vUv).rgb * gaussianCoefficients[0];
      vec3 sides = texture2D(colorTexture, vUv - offset).rgb + texture2D(colorTexture, vUv + offset).rgb;
      gl_FragColor = vec4((center + sides * tapPair.y) / (gaussianCoefficients[0] + 2.0 * tapPair.y), 1.0);
    }`);
}

/**
 * Unified Stage A WebGL 2 Post-Processing Pipeline:
 * RenderPass -> GTAOPass -> UnrealBloomPass -> LUTPass -> CinemaLensShader -> OutputPass
 * with standardized Khronos `NeutralToneMapping`.
 */
export class PostProcessingPipeline {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.Scene} scene
   * @param {THREE.Camera} camera
   * @param {object} [options={}]
   */
  constructor(renderer, scene, camera, options = {}) {
    if (!renderer || !scene || !camera) {
      throw new Error('PostProcessingPipeline requires renderer, scene, and camera.');
    }

    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.disposed = false;
    this.elapsedTime = 0;

    // All nine worlds share the same frame budget and diagnostics.
    this.quality = options.quality;
    if (this.quality) {
      const flags = new URLSearchParams(location.search);
      options = {
        enableLens: false, filmGrain: 0, chromaticAberration: 0,
        gtaoResolutionScale: this.quality.occlusionScale,
        gtaoBlendInPlace: true, gtaoSamples: 8,
        gtaoUseSceneDepth: options.enableGTAO !== false && !flags.has('aonormal') &&
          !flags.has('logdepth') && !renderer.capabilities.logarithmicDepthBuffer,
        gtaoReuseSceneNormals: !flags.has('rebuildaonormals'),
        combineColorPasses: !flags.has('separatecolor'),
        ...options,
      };
    }

    // Standardize Stage A tone mapping
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = options.exposure ?? 1.0;

    const rendererSize = new THREE.Vector2();
    this.renderer.getSize(rendererSize);
    const width = Math.max(1, Math.floor(options.width ?? (rendererSize.x || 1280)));
    const height = Math.max(1, Math.floor(options.height ?? (rendererSize.y || 720)));
    const pixelRatio = this.renderer.getPixelRatio() || 1;
    const effWidth = Math.max(1, Math.floor(width * pixelRatio));
    const effHeight = Math.max(1, Math.floor(height * pixelRatio));

    const rtSamples = options.samples ?? 0;
    const sceneDepth = options.gtaoUseSceneDepth && rtSamples === 0
      ? new THREE.DepthTexture(effWidth, effHeight, THREE.UnsignedIntType) : null;
    const baseTarget = new THREE.WebGLRenderTarget(effWidth, effHeight, {
      type: THREE.HalfFloatType,
      samples: rtSamples,
      depthBuffer: true,
      depthTexture: sceneDepth,
      stencilBuffer: false,
    });
    baseTarget.texture.name = 'PostProcessingPipeline.rt1';

    this.composer = new EffectComposer(this.renderer, baseTarget);
    this.composer.setPixelRatio(pixelRatio);

    // 1. Scene RenderPass
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    // 2. Ground Truth Ambient Occlusion (GTAOPass)
    this.gtaoPass = new SceneGTAOPass(this.scene, this.camera, effWidth, effHeight,
      options.gtaoResolutionScale ?? 1, options.gtaoBlendInPlace === true);
    if (sceneDepth && options.gtaoReuseSceneNormals !== false) this.gtaoPass.reuseSceneDepth();
    else this.gtaoPass.useSceneDepth = Boolean(sceneDepth);
    if (GTAOPass.OUTPUT && GTAOPass.OUTPUT.Default !== undefined) {
      this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    }
    this.gtaoPass.blendIntensity = options.gtaoBlendIntensity ?? 0.85;
    this.gtaoPass.updateGtaoMaterial({
      radius: options.gtaoRadius ?? 1.6,
      distanceExponent: options.gtaoDistanceExponent ?? 1.2,
      thickness: options.gtaoThickness ?? 1.0,
      scale: options.gtaoScale ?? 1.0,
      samples: options.gtaoSamples ?? 16,
      distanceFallOff: options.gtaoDistanceFallOff ?? 1.0,
      screenSpaceRadius: false,
    });
    this.setGTAOEnabled(options.enableGTAO !== false);
    this.composer.addPass(this.gtaoPass);

    // 3. HDR-only UnrealBloomPass (threshold 1.1 prevents sunlit diffuse walls from blooming)
    const bloomStrength = options.bloomStrength ?? 0.42;
    const bloomRadius = options.bloomRadius ?? 0.65;
    const bloomThreshold = options.bloomThreshold ?? 1.1;
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(effWidth, effHeight),
      bloomStrength,
      bloomRadius,
      bloomThreshold
    );
    if (options.combineColorPasses) optimizeBloomBuffers(this.bloomPass);
    this.bloomPass.enabled = options.enableBloom !== false;
    if (this.quality) {
      this.gtaoPass.updatePdMaterial({ radius: 4, samples: 8 });
      const resize = this.bloomPass.setSize.bind(this.bloomPass);
      this.bloomPass.setSize = (w, h) => {
        const scale = this.quality.effectScale;
        resize(Math.ceil(w * scale), Math.ceil(h * scale));
      };
      this.bloomPass.enabled = !this.quality.low;
    }
    this.composer.addPass(this.bloomPass);

    // 4. 3D LUT Color Grading Pass (16^3 procedural Data3DTexture presets + .cube loader)
    this.lutSize = options.lutSize ?? 16;
    this.lutIntensity = options.lutIntensity ?? 0.35;
    this.lutTextures = new Map();
    this.externalLUTs = new Set();

    for (const presetName of LUT_PRESET_NAMES) {
      this.lutTextures.set(presetName, createProceduralLUT3D(presetName, this.lutSize));
    }

    const initialPreset = SCENE_TO_LUT_ALIAS[String(options.preset ?? 'neutral').toLowerCase()] ?? 'neutral';
    this.currentPreset = initialPreset;
    const ColorLUTPass = options.combineColorPasses ? OutputCompatibleLUTPass : LUTPass;
    this.lutPass = new ColorLUTPass({
      lut: this.lutTextures.get(initialPreset),
      intensity: this.lutIntensity,
    });
    this.lutPass.enabled = options.enableLUT !== false;
    this.composer.addPass(this.lutPass);

    // 5. CinemaLensShader Pass (chromatic aberration + temporal film grain)
    this.lensPass = new ShaderPass(CinemaLensShader);
    this.lensPass.uniforms.uAberration.value = options.chromaticAberration ?? 0.0009;
    this.lensPass.uniforms.uGrain.value = options.filmGrain ?? 0.018;
    this.lensPass.enabled = options.enableLens !== false;
    this.composer.addPass(this.lensPass);

    // 6. Final OutputPass (NeutralToneMapping + linear-to-sRGB output transform)
    this.outputPass = options.combineColorPasses ? new GradedOutputPass(this.lutPass) : new OutputPass();
    this.composer.addPass(this.outputPass);

    // Synchronize CSS dimensions and pixelRatio across composer targets & all 6 passes
    this.composer.setSize(width, height);
  }

  // Compile with the same HDR target that will be used in play. Restore
  // the renderer immediately, before yielding to the browser or a scene change.
  async prepareScene() {
    const { renderer, composer } = this;
    if (this.disposed || !renderer.compileAsync || new URLSearchParams(location.search).has('coldshaders')) return;
    const target = renderer.getRenderTarget();
    let ready;
    try {
      renderer.setRenderTarget(composer.readBuffer);
      ready = renderer.compileAsync(this.scene, this.camera);
    } finally {
      renderer.setRenderTarget(target);
    }
    await ready;
  }

  /**
   * Compatibility getter so PostProcessingPipeline can be inspected directly as a composer.
   * @returns {import('three/addons/postprocessing/Pass.js').Pass[]}
   */
  get passes() {
    return this.composer ? this.composer.passes : [];
  }

  get renderTarget1() {
    return this.composer?.renderTarget1 ?? null;
  }

  get renderTarget2() {
    return this.composer?.renderTarget2 ?? null;
  }

  /**
   * Gracefully toggles Ground Truth Ambient Occlusion (`GTAOPass`) for performance scaling.
   * @param {boolean} enabled
   */
  setGTAOEnabled(enabled) {
    if (this.disposed || !this.gtaoPass) return;
    this.occlusionRequested = Boolean(enabled);
    this.gtaoPass.enabled = this.occlusionRequested && !this.quality?.constrained;
  }

  /**
   * Switches either the active LUT/scene grading preset ('neutral', 'cyberpunk',
   * 'coastal', 'tropical', 'shinto', or world names) or quality preset ('low', 'medium', 'high').
   *
   * @param {string} name
   * @returns {boolean} True if recognized and applied
   */
  setPreset(name) {
    if (this.disposed || !name) return false;
    const key = String(name).trim().toLowerCase();

    if (key === 'low') {
      this.setGTAOEnabled(false);
      if (this.lensPass) this.lensPass.enabled = false;
      return true;
    }
    if (key === 'medium') {
      this.setGTAOEnabled(false);
      if (this.lensPass) this.lensPass.enabled = true;
      return true;
    }
    if (key === 'high' || key === 'ultra') {
      this.setGTAOEnabled(true);
      if (this.lensPass) this.lensPass.enabled = true;
      return true;
    }

    const mappedLut = SCENE_TO_LUT_ALIAS[key] ?? (this.lutTextures.has(key) ? key : null);
    if (mappedLut && this.lutTextures.has(mappedLut)) {
      this.currentPreset = mappedLut;
      if (this.lutPass) {
        this.lutPass.lut = this.lutTextures.get(mappedLut);
      }
      return true;
    }

    return false;
  }

  /**
   * Asynchronously loads an Adobe `.cube` 3D LUT file via `LUTCubeLoader` and binds
   * its `Data3DTexture` to `LUTPass` (optionally registering it under `registerAsName`).
   *
   * @param {string} url
   * @param {string | null} [registerAsName=null]
   * @returns {Promise<THREE.Data3DTexture>}
   */
  async loadCubeLUT(url, registerAsName = null) {
    const loader = new LUTCubeLoader();
    const result = await loader.loadAsync(url);

    // LUTCubeLoader produces both a 2D strip `texture` and a 3D `texture3D`;
    // immediately dispose the unused 2D texture to avoid leaking GPU memory.
    if (result.texture && result.texture !== result.texture3D) {
      result.texture.dispose();
    }

    const tex3D = result.texture3D;
    if (this.disposed) {
      tex3D?.dispose?.();
      return tex3D;
    }

    tex3D.minFilter = THREE.LinearFilter;
    tex3D.magFilter = THREE.LinearFilter;
    tex3D.unpackAlignment = 1;
    this.externalLUTs.add(tex3D);

    if (registerAsName) {
      const key = String(registerAsName).trim().toLowerCase();
      this.lutTextures.set(key, tex3D);
      this.currentPreset = key;
    }

    if (this.lutPass) {
      this.lutPass.lut = tex3D;
    }

    return tex3D;
  }

  /**
   * Updates viewport dimensions across EffectComposer and all internal passes.
   * @param {number} width
   * @param {number} height
   */
  setSize(width, height) {
    if (this.disposed || !this.composer) return;
    if (this.quality) {
      this.gtaoPass.resolutionScale = this.quality.occlusionScale;
      this.setGTAOEnabled(this.occlusionRequested);
      this.bloomPass.enabled = !this.quality.low;
    }
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.composer.setPixelRatio(this.renderer.getPixelRatio() || 1);
    this.composer.setSize(w, h);
  }

  /**
   * Advances temporal uniforms (`uTime`) and executes the EffectComposer pass chain.
   * @param {number} [dt=0.016]
   */
  render(dt = 0.016) {
    if (this.disposed || !this.composer) return;
    const safeDt = Number.isFinite(dt) && dt >= 0 ? dt : 0.016;
    this.elapsedTime += safeDt;
    if (this.lensPass?.uniforms?.uTime) {
      this.lensPass.uniforms.uTime.value = this.elapsedTime;
    }
    if (this.outputPass instanceof GradedOutputPass) {
      this.outputPass.uniforms.interiorClarity.value = this.quality?.name === 'eco' ? 0 : (this.quality?.interiorClarity ?? 0);
      const combine = this.outputPass.enabled && !this.lensPass.enabled;
      this.lutPass.useOutputGrading = combine && this.lutPass.enabled && this.lutPass.lut;
    }
    this.composer.render(safeDt);
  }

  /**
   * Releases all procedural/loaded 3D LUT textures, pass materials, internal mip/GTAO
   * render targets (including attached DepthTextures and high-pass materials), and
   * EffectComposer ping-pong buffers.
   */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;

    for (const tex of this.lutTextures.values()) {
      tex?.dispose?.();
    }
    this.lutTextures.clear();

    for (const tex of this.externalLUTs) {
      tex?.dispose?.();
    }
    this.externalLUTs.clear();

    if (this.composer) {
      for (const pass of this.composer.passes) {
        if (!pass) continue;

        // Clean up any attached depthTextures or un-disposed sub-materials on Three.js passes
        for (const value of Object.values(pass)) {
          if (!value || typeof value !== 'object') continue;
          if (value.isWebGLRenderTarget) {
            value.depthTexture?.dispose?.();
            value.dispose();
          } else if (value.isTexture) {
            value.dispose();
          } else if (value.isMaterial) {
            value.dispose();
          }
        }

        pass.dispose?.();
      }

      this.composer.passes.length = 0;
      this.composer.renderTarget1?.depthTexture?.dispose?.();
      this.composer.renderTarget2?.depthTexture?.dispose?.();
      this.composer.dispose();
      this.composer = null;
    }

    this.renderPass = null;
    this.gtaoPass = null;
    this.bloomPass = null;
    this.lutPass = null;
    this.lensPass = null;
    this.outputPass = null;
  }
}

/**
 * Convenience factory creating a Stage A PostProcessingPipeline.
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {THREE.Camera} camera
 * @param {object} [options={}]
 * @returns {PostProcessingPipeline}
 */
export function createPostProcessingPipeline(renderer, scene, camera, options = {}) {
  return new PostProcessingPipeline(renderer, scene, camera, options);
}

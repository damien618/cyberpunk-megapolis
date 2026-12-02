import * as THREE from 'three';

const MATERIAL_TEX_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'lightMap',
  'envMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularIntensityMap',
  'specularColorMap',
  'transmissionMap',
  'thicknessMap',
  'displacementMap',
  'gradientMap',
  'matcap',
  'anisotropyMap',
];

const COMPRESSED_FORMAT_INFO = new Map([
  [THREE.RGB_S3TC_DXT1_Format, { label: 'BC1/DXT1', bpp: 4 }],
  [THREE.RGBA_S3TC_DXT1_Format, { label: 'BC1A/DXT1', bpp: 4 }],
  [THREE.RGBA_S3TC_DXT3_Format, { label: 'BC2/DXT3', bpp: 8 }],
  [THREE.RGBA_S3TC_DXT5_Format, { label: 'BC3/DXT5', bpp: 8 }],
  [THREE.RGBA_BPTC_Format, { label: 'BC7', bpp: 8 }],
  [THREE.RGB_BPTC_SIGNED_Format, { label: 'BC6Hs', bpp: 8 }],
  [THREE.RGB_BPTC_UNSIGNED_Format, { label: 'BC6Hu', bpp: 8 }],
  [THREE.RED_RGTC1_Format, { label: 'BC4', bpp: 4 }],
  [THREE.SIGNED_RED_RGTC1_Format, { label: 'BC4s', bpp: 4 }],
  [THREE.RED_GREEN_RGTC2_Format, { label: 'BC5', bpp: 8 }],
  [THREE.SIGNED_RED_GREEN_RGTC2_Format, { label: 'BC5s', bpp: 8 }],
  [THREE.RGB_ETC1_Format, { label: 'ETC1', bpp: 4 }],
  [THREE.RGB_ETC2_Format, { label: 'ETC2', bpp: 4 }],
  [THREE.RGBA_ETC2_EAC_Format, { label: 'ETC2A', bpp: 8 }],
  [THREE.RGBA_ASTC_4x4_Format, { label: 'ASTC4x4', bpp: 8 }],
  [THREE.RGBA_ASTC_5x4_Format, { label: 'ASTC5x4', bpp: 128 / 20 }],
  [THREE.RGBA_ASTC_5x5_Format, { label: 'ASTC5x5', bpp: 128 / 25 }],
  [THREE.RGBA_ASTC_6x5_Format, { label: 'ASTC6x5', bpp: 128 / 30 }],
  [THREE.RGBA_ASTC_6x6_Format, { label: 'ASTC6x6', bpp: 128 / 36 }],
  [THREE.RGBA_ASTC_8x5_Format, { label: 'ASTC8x5', bpp: 128 / 40 }],
  [THREE.RGBA_ASTC_8x6_Format, { label: 'ASTC8x6', bpp: 128 / 48 }],
  [THREE.RGBA_ASTC_8x8_Format, { label: 'ASTC8x8', bpp: 2 }],
  [THREE.RGBA_ASTC_10x5_Format, { label: 'ASTC10x5', bpp: 128 / 50 }],
  [THREE.RGBA_ASTC_10x6_Format, { label: 'ASTC10x6', bpp: 128 / 60 }],
  [THREE.RGBA_ASTC_10x8_Format, { label: 'ASTC10x8', bpp: 128 / 80 }],
  [THREE.RGBA_ASTC_10x10_Format, { label: 'ASTC10x10', bpp: 128 / 100 }],
  [THREE.RGBA_ASTC_12x10_Format, { label: 'ASTC12x10', bpp: 128 / 120 }],
  [THREE.RGBA_ASTC_12x12_Format, { label: 'ASTC12x12', bpp: 128 / 144 }],
  [THREE.RGB_PVRTC_4BPPV1_Format, { label: 'PVRTC4', bpp: 4 }],
  [THREE.RGBA_PVRTC_4BPPV1_Format, { label: 'PVRTC4A', bpp: 4 }],
  [THREE.RGB_PVRTC_2BPPV1_Format, { label: 'PVRTC2', bpp: 2 }],
  [THREE.RGBA_PVRTC_2BPPV1_Format, { label: 'PVRTC2A', bpp: 2 }],
]);

/**
 * Returns true only when the URL explicitly requests `?debug=mem`.
 */
export function isMemoryHUDEnabled(search = typeof location !== 'undefined' ? location.search : '') {
  try {
    return new URLSearchParams(search).get('debug') === 'mem';
  } catch (_) {
    return false;
  }
}

function isRenderTarget(obj) {
  return Boolean(
    obj &&
    (obj.isWebGLRenderTarget === true ||
      obj.isRenderTarget === true ||
      obj.isWebGLCubeRenderTarget === true ||
      obj.isWebGL3DRenderTarget === true ||
      obj.isWebGLArrayRenderTarget === true)
  );
}

function getFormatAndBpp(tex) {
  const compressed = COMPRESSED_FORMAT_INFO.get(tex.format);
  if (compressed) return compressed;

  if (tex.format === THREE.DepthStencilFormat || tex.type === THREE.UnsignedInt248Type) {
    return { label: 'D24S8', bpp: 32 };
  }
  if (tex.format === THREE.DepthFormat) {
    if (tex.type === THREE.FloatType || tex.type === THREE.UnsignedIntType) {
      return { label: 'D32', bpp: 32 };
    }
    return { label: 'D16', bpp: 16 };
  }

  let channels = 4;
  let chLabel = 'RGBA';
  switch (tex.format) {
    case THREE.RGBFormat:
      channels = 3;
      chLabel = 'RGB';
      break;
    case THREE.RGFormat:
    case THREE.RGIntegerFormat:
    case THREE.LuminanceAlphaFormat:
      channels = 2;
      chLabel = 'RG';
      break;
    case THREE.RedFormat:
    case THREE.RedIntegerFormat:
    case THREE.AlphaFormat:
    case THREE.LuminanceFormat:
      channels = 1;
      chLabel = 'R';
      break;
    default:
      channels = 4;
      chLabel = 'RGBA';
      break;
  }

  switch (tex.type) {
    case THREE.HalfFloatType:
      return { label: `${chLabel}16F`, bpp: channels * 16 };
    case THREE.FloatType:
      return { label: `${chLabel}32F`, bpp: channels * 32 };
    case THREE.UnsignedShortType:
    case THREE.ShortType:
      return { label: `${chLabel}16`, bpp: channels * 16 };
    case THREE.UnsignedIntType:
    case THREE.IntType:
      return { label: `${chLabel}32`, bpp: channels * 32 };
    case THREE.UnsignedShort4444Type:
      return { label: 'RGBA4', bpp: 16 };
    case THREE.UnsignedShort5551Type:
      return { label: 'RGB5A1', bpp: 16 };
    case THREE.UnsignedInt5999Type:
      return { label: 'RGB9E5', bpp: 32 };
    case THREE.UnsignedByteType:
    case THREE.ByteType:
    default:
      return { label: `${chLabel}8`, bpp: channels * 8 };
  }
}

function getTextureDimensions(tex) {
  let width = 0;
  let height = 0;
  let depth = 1;
  let faces = tex.isCubeTexture ? 6 : 1;

  if (tex.isCompressedTexture && Array.isArray(tex.mipmaps) && tex.mipmaps.length > 0) {
    const mip0 = tex.mipmaps[0];
    width = mip0?.width || tex.image?.width || 0;
    height = mip0?.height || tex.image?.height || 0;
  } else if (Array.isArray(tex.image)) {
    // CubeTexture array of 6 images
    faces = tex.image.length || 6;
    const first = tex.image.find(Boolean);
    width = first?.width || first?.videoWidth || 0;
    height = first?.height || first?.videoHeight || 0;
  } else if (tex.image) {
    const img = tex.image;
    width = img.width || img.videoWidth || img.naturalWidth || 0;
    height = img.height || img.videoHeight || img.naturalHeight || 0;
    depth = img.depth || 1;
  }

  return { width, height, depth, faces };
}

function isTextureResolved(tex) {
  if (!tex) return false;
  if (tex.isCompressedTexture) {
    return Array.isArray(tex.mipmaps) && tex.mipmaps.length > 0;
  }
  if (Array.isArray(tex.image)) {
    return tex.image.some(img => img && ((img.width || img.videoWidth || 0) > 0));
  }
  const img = tex.image;
  if (!img) return false;
  if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) {
    return img.complete && (img.naturalWidth || img.width) > 0;
  }
  return (img.width || img.videoWidth || 0) > 0 && (img.height || img.videoHeight || 0) > 0;
}

function hasMipmaps(tex) {
  if (tex.isCompressedTexture) {
    return Array.isArray(tex.mipmaps) && tex.mipmaps.length > 1;
  }
  if (tex.isData3DTexture || tex.isDataArrayTexture) {
    return tex.generateMipmaps === true;
  }
  return (
    tex.generateMipmaps !== false &&
    tex.minFilter !== THREE.NearestFilter &&
    tex.minFilter !== THREE.LinearFilter
  );
}

function estimateTextureBytes(tex, isRT = false, rtSamples = 0) {
  const { width, height, depth, faces } = getTextureDimensions(tex);
  if (width <= 0 || height <= 0) {
    return { bytes: 0, width: 0, height: 0, formatLabel: 'pending', mips: false };
  }
  const { label, bpp } = getFormatAndBpp(tex);
  const mips = hasMipmaps(tex);
  const mipFactor = mips ? 4 / 3 : 1;
  const sampleFactor = isRT && rtSamples > 1 ? rtSamples : 1;
  const bytes = width * height * depth * faces * (bpp / 8) * mipFactor * sampleFactor;
  return {
    bytes,
    width,
    height,
    formatLabel: isRT && rtSamples > 1 ? `${label}x${rtSamples}` : label,
    mips,
  };
}

function shortTexLabel(tex, hintName = '') {
  const raw =
    hintName ||
    tex.name ||
    tex.userData?.url ||
    tex.userData?.key ||
    tex.image?.src ||
    tex.source?.data?.src ||
    '';
  if (raw) {
    const clean = String(raw).split(/[?#]/)[0];
    const parts = clean.split('/');
    const base = parts[parts.length - 1] || clean;
    try {
      return decodeURIComponent(base).replace(/#(lin|srgb)$/i, '');
    } catch (_) {
      return base;
    }
  }
  return `tex#${tex.id}`;
}

function shortenText(str, maxLen = 24) {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 1) + '…';
}

function formatMB(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2);
}

export class MemoryHUD {
  /**
   * @param {Object} options
   * @param {THREE.WebGLRenderer} options.renderer
   * @param {THREE.Scene} [options.scene]
   * @param {Object} [options.postProcessing]
   * @param {Object} [options.csm]
   * @param {Object} [options.registries] Named caches/collections of textures ({ texCache, ormCache, ... })
   * @param {number} [options.refreshMs=500]
   */
  constructor(options = {}) {
    this.renderer = options.renderer || null;
    this.scene = options.scene || null;
    this.postProcessing = options.postProcessing || null;
    this.csm = options.csm || null;
    this.registries = options.registries || {};
    this.refreshMs = options.refreshMs ?? 500;
    this.disposed = false;

    this._frames = 0;
    this._fpsWindowStart = performance.now();
    this._fps = 0;
    this._lastUpdate = 0;
    this._el = null;
    this._timerId = null;

    this._createOverlay();
    this._timerId = setInterval(() => {
      if (!this.disposed) this.refresh();
    }, this.refreshMs);
    this.refresh();
  }

  _createOverlay() {
    if (typeof document === 'undefined') return;
    const el = document.createElement('div');
    el.id = 'memory-debug-hud';
    el.style.cssText = [
      'position:fixed',
      'top:10px',
      'right:12px',
      'z-index:9999',
      'pointer-events:none',
      'min-width:310px',
      'max-width:420px',
      'padding:10px 12px',
      'border-radius:8px',
      'background:rgba(8,10,18,0.86)',
      'border:1px solid rgba(95,255,255,0.32)',
      'box-shadow:0 4px 18px rgba(0,0,0,0.55)',
      'color:#e8eef8',
      'font-family:ui-monospace,"SF Mono",Menlo,Consolas,monospace',
      'font-size:11px',
      'line-height:1.42',
      'white-space:pre',
      'font-variant-numeric:tabular-nums',
      'text-shadow:0 1px 2px rgba(0,0,0,0.85)',
    ].join(';');
    document.body.appendChild(el);
    this._el = el;
  }

  setScene(scene) {
    this.scene = scene;
  }

  setPostProcessing(postProcessing) {
    this.postProcessing = postProcessing;
  }

  setCSM(csm) {
    this.csm = csm;
  }

  /**
   * Call once per rendered frame from the animation loop to measure FPS and trigger
   * periodic HUD refreshes.
   */
  tick(now = performance.now()) {
    if (this.disposed) return;
    this._frames++;
    const elapsed = now - this._fpsWindowStart;
    if (elapsed >= this.refreshMs) {
      this._fps = Math.round((this._frames * 1000) / Math.max(1, elapsed));
      this._frames = 0;
      this._fpsWindowStart = now;
      this.refresh(now);
    }
  }

  _collectStats() {
    const renderer = this.renderer;
    const texEntries = new Map(); // key: tex.source || tex -> metadata
    const seenTextures = new Set();
    const seenMaterials = new Set();
    const seenRTs = new Set();

    let resolvedCount = 0;
    let pendingCount = 0;
    let totalTexVRAM = 0;
    let totalRtVRAM = 0;

    const recordTexture = (tex, hintName = '', isRT = false, rtSamples = 0) => {
      if (!tex || !tex.isTexture) return;
      if (!seenTextures.has(tex)) {
        seenTextures.add(tex);
        if (isTextureResolved(tex)) {
          resolvedCount++;
        } else {
          pendingCount++;
        }
      }

      const sourceKey = tex.source || tex;
      const existing = texEntries.get(sourceKey);
      const label = shortTexLabel(tex, hintName);
      if (existing) {
        existing.refCount++;
        if (
          (!existing.name || existing.name.startsWith('tex#')) &&
          label &&
          !label.startsWith('tex#')
        ) {
          existing.name = label;
        }
        return;
      }

      const est = estimateTextureBytes(tex, isRT, rtSamples);
      if (isRT) {
        totalRtVRAM += est.bytes;
      } else {
        totalTexVRAM += est.bytes;
      }
      texEntries.set(sourceKey, {
        name: label,
        bytes: est.bytes,
        width: est.width,
        height: est.height,
        formatLabel: est.formatLabel,
        mips: est.mips,
        isRT,
        refCount: 1,
      });
    };

    const recordRenderTarget = (rt, hintName = '') => {
      if (!isRenderTarget(rt) || seenRTs.has(rt)) return;
      seenRTs.add(rt);
      const samples = rt.samples || 0;
      if (rt.texture) {
        recordTexture(rt.texture, hintName || rt.texture.name || 'RT', true, samples);
      }
      if (rt.depthTexture) {
        recordTexture(rt.depthTexture, `${hintName || 'RT'}.depth`, true, samples);
      }
    };

    const scanMaterial = (mat) => {
      if (!mat || seenMaterials.has(mat)) return;
      seenMaterials.add(mat);
      const matLabel = mat.name || '';
      for (let i = 0; i < MATERIAL_TEX_SLOTS.length; i++) {
        const slot = MATERIAL_TEX_SLOTS[i];
        const tex = mat[slot];
        if (tex && tex.isTexture) {
          recordTexture(tex, tex.name || (matLabel ? `${matLabel}.${slot}` : slot));
        }
      }
      if (mat.uniforms && typeof mat.uniforms === 'object') {
        for (const [uKey, u] of Object.entries(mat.uniforms)) {
          const val = u?.value;
          if (!val) continue;
          if (val.isTexture) {
            recordTexture(val, val.name || (matLabel ? `${matLabel}.${uKey}` : uKey));
          } else if (isRenderTarget(val)) {
            recordRenderTarget(val, `${matLabel || 'shader'}.${uKey}`);
          } else if (Array.isArray(val)) {
            for (let i = 0; i < val.length; i++) {
              if (val[i]?.isTexture) {
                recordTexture(val[i], val[i].name || `${uKey}[${i}]`);
              } else if (isRenderTarget(val[i])) {
                recordRenderTarget(val[i], `${uKey}[${i}]`);
              }
            }
          }
        }
      }
    };

    // 1. Explicit texture registries (texCache, ormCache, charTexCache, clonedTextures, etc.)
    if (this.registries && typeof this.registries === 'object') {
      for (const [regName, col] of Object.entries(this.registries)) {
        if (!col) continue;
        if (Array.isArray(col) || col instanceof Set) {
          for (const item of col) {
            if (item?.isTexture) recordTexture(item, item.name || regName);
          }
        } else if (col instanceof Map) {
          for (const [k, item] of col.entries()) {
            if (item?.isTexture) recordTexture(item, String(k));
          }
        } else if (typeof col === 'object') {
          for (const [k, item] of Object.entries(col)) {
            if (item?.isTexture) recordTexture(item, k);
          }
        }
      }
    }

    // 2. Active scene traversal (meshes, materials, environment, shadow maps)
    const scene = this.scene;
    if (scene && typeof scene.traverse === 'function') {
      if (scene.environment?.isTexture) {
        recordTexture(scene.environment, 'scene.environment');
      }
      if (scene.background?.isTexture) {
        recordTexture(scene.background, 'scene.background');
      }
      scene.traverse(obj => {
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (let i = 0; i < mats.length; i++) scanMaterial(mats[i]);
        }
        if (obj.isLight && obj.shadow?.map) {
          recordRenderTarget(obj.shadow.map, `${obj.name || obj.type}.shadow`);
        }
      });
    }

    // 3. CSM shadow maps
    if (this.csm && Array.isArray(this.csm.lights)) {
      for (let i = 0; i < this.csm.lights.length; i++) {
        const l = this.csm.lights[i];
        if (l?.shadow?.map) recordRenderTarget(l.shadow.map, `CSM[${i}]`);
      }
    }

    // 4. Post-processing composer & passes
    const pp = this.postProcessing;
    const composer = pp?.composer || (pp?.passes ? pp : null);
    if (composer) {
      if (composer.renderTarget1) recordRenderTarget(composer.renderTarget1, 'composer.rt1');
      if (composer.renderTarget2) recordRenderTarget(composer.renderTarget2, 'composer.rt2');
      if (Array.isArray(composer.passes)) {
        for (const pass of composer.passes) {
          if (!pass) continue;
          const passName = pass.constructor?.name || 'Pass';
          if (pass.lut?.isTexture) recordTexture(pass.lut, pass.lut.name || `${passName}.lut`);
          for (const [k, val] of Object.entries(pass)) {
            if (!val) continue;
            if (isRenderTarget(val)) {
              recordRenderTarget(val, `${passName}.${k}`);
            } else if (Array.isArray(val)) {
              for (let i = 0; i < val.length; i++) {
                if (isRenderTarget(val[i])) recordRenderTarget(val[i], `${passName}.${k}[${i}]`);
              }
            } else if (val.isTexture) {
              recordTexture(val, val.name || `${passName}.${k}`);
            }
          }
        }
      }
    }

    const sortedTop10 = Array.from(texEntries.values())
      .filter(e => e.bytes > 0)
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 10);

    const infoMem = renderer?.info?.memory || { geometries: 0, textures: 0 };
    const infoRender = renderer?.info?.render || { calls: 0, triangles: 0 };
    const dpr = renderer?.getPixelRatio ? renderer.getPixelRatio() : (typeof devicePixelRatio !== 'undefined' ? devicePixelRatio : 1);

    return {
      fps: this._fps,
      dpr,
      geometries: infoMem.geometries ?? 0,
      textures: infoMem.textures ?? 0,
      calls: infoRender.calls ?? 0,
      triangles: infoRender.triangles ?? 0,
      texVRAM: totalTexVRAM,
      rtVRAM: totalRtVRAM,
      totalVRAM: totalTexVRAM + totalRtVRAM,
      resolvedCount,
      pendingCount,
      uniqueSources: texEntries.size,
      totalTexObjects: seenTextures.size,
      top10: sortedTop10,
    };
  }

  refresh(now = performance.now()) {
    if (this.disposed || !this._el) return;
    this._lastUpdate = now;
    const s = this._collectStats();

    const lines = [
      `MEM DEBUG (?debug=mem)   FPS: ${String(s.fps).padStart(3, ' ')}  DPR: ${s.dpr.toFixed(2)}`,
      `Geo: ${s.geometries}  Tex(GPU): ${s.textures}  Sources: ${s.uniqueSources} (${s.totalTexObjects} objs)`,
      `Calls: ${s.calls}  Tris: ${s.triangles.toLocaleString('en-US')}`,
      `Tex VRAM: ${formatMB(s.texVRAM)} Mo  RT VRAM: ${formatMB(s.rtVRAM)} Mo  Tot: ${formatMB(s.totalVRAM)} Mo`,
      `Textures: ${s.resolvedCount} resolved / ${s.pendingCount} pending`,
      `--- Top 10 Textures / Targets ---`,
    ];

    if (s.top10.length === 0) {
      lines.push('  (no textures uploaded yet)');
    } else {
      for (let i = 0; i < s.top10.length; i++) {
        const t = s.top10[i];
        const rank = String(i + 1).padStart(2, ' ');
        const name = shortenText(t.name, 20).padEnd(20, ' ');
        const dim = `${t.width}x${t.height}`.padStart(9, ' ');
        const fmt = `${t.formatLabel}${t.mips ? '+M' : ''}`.padEnd(9, ' ');
        const mb = `${formatMB(t.bytes)}M`.padStart(7, ' ');
        lines.push(`${rank}. ${name} ${dim} ${fmt} ${mb}`);
      }
    }

    if (this.populationLine) lines.splice(3, 0, this.populationLine());
    this._el.textContent = lines.join('\n');
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this._timerId !== null) {
      clearInterval(this._timerId);
      this._timerId = null;
    }
    if (this._el) {
      this._el.remove();
      this._el = null;
    }
    this.renderer = null;
    this.scene = null;
    this.postProcessing = null;
    this.csm = null;
    this.populationLine = null;
    this.registries = null;
  }
}

export function createMemoryHUD(options = {}) {
  if (!isMemoryHUDEnabled()) return null;
  return new MemoryHUD(options);
}

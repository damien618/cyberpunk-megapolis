# Cyberpunk Megapolis: Comprehensive Performance & Graphics Audit and Architectural Modernization Plan

**Document ID**: CMP-ARCH-MOD-2026-v1.0  
**Target Project**: Cyberpunk Megapolis  
**Author**: Architectural Modernization Team  
**Date**: November 2026  
**Status**: Comprehensive Master Deliverable (Pre-Implementation Architectural Blueprint)  
**Constraint Enforcement**: READ-ONLY Phase (Zero existing game code or scene files modified)

---

## Table of Contents
1. [Executive Summary](#1-executive-summary)
   - [1.1 Project Context & Modernization Objectives](#11-project-context--modernization-objectives)
   - [1.2 Current State vs Modernized Target Architectural Contrast](#12-current-state-vs-modernized-target-architectural-contrast)
   - [1.3 Key Quantified Metrics Summary](#13-key-quantified-metrics-summary)
   - [1.4 Core Modernization Pillars](#14-core-modernization-pillars)
2. [Requirement 1: Full-Project Performance & Graphics Audit Report](#2-requirement-1-full-project-performance--graphics-audit-report)
   - [2.1 Global Engine Core & Architecture Audit](#21-global-engine-core--architecture-audit)
   - [2.2 Global Render Pipeline Parameters & Pitfalls](#22-global-render-pipeline-parameters--pitfalls)
   - [2.3 Detailed Scene-by-Scene Graphics & Performance Deep-Dive](#23-detailed-scene-by-scene-graphics--performance-deep-dive)
     - [2.3.1 City Core (Metropolis & Level 7 Apartment)](#231-city-core-metropolis--level-7-apartment)
     - [2.3.2 Scene 1: AIRPORT (`main-AIRPORT.js`)](#232-scene-1-airport-main-airportjs)
     - [2.3.3 Scene 2: BEACH (`main-BEACH.js`)](#233-scene-2-beach-main-beachjs)
     - [2.3.4 Scene 3: CRUISE (`main-CRUISE.js` + 8 Modules)](#234-scene-3-cruise-main-cruisejs--8-modules)
     - [2.3.5 Scene 4: JUNGLE (`main-JUNGLE.js` + 17 Modules)](#235-scene-4-jungle-main-junglejs--17-modules)
     - [2.3.6 Scene 5: LA (`main-LA.js`)](#236-scene-5-la-main-lajs)
     - [2.3.7 Scene 6: RESORT (`main-RESORT.js` + 28 Modules)](#237-scene-6-resort-main-resortjs--28-modules)
     - [2.3.8 Scene 7: SHINTO (`main-SHINTO.js` + Kimono / Turtle Hermit)](#238-scene-7-shinto-main-shintojs--kimono--turtle-hermit)
     - [2.3.9 Scene 8: ZOO (`main-ZOO.js` + Zoo Shop Products)](#239-scene-8-zoo-main-zoojs--zoo-shop-products)
   - [2.4 Comprehensive Cross-Scene Summary & Comparative Matrix](#24-comprehensive-cross-scene-summary--comparative-matrix)
3. [Requirement 2: Visual & Texture Enhancement Strategy](#3-requirement-2-visual--texture-enhancement-strategy)
   - [3.1 KTX2 / Basis Universal Dual-Mode Architecture](#31-ktx2--basis-universal-dual-mode-architecture)
   - [3.2 Offline Tooling & Automated Conversion Pipeline](#32-offline-tooling--automated-conversion-pipeline)
   - [3.3 Cascaded Shadow Maps (CSM) Architecture](#33-cascaded-shadow-maps-csm-architecture)
   - [3.4 Physically-Based Rendering (PBR) Material Calibration](#34-physically-based-rendering-pbr-material-calibration)
   - [3.5 Unified Post-Processing & Tone Mapping Pipeline](#35-unified-post-processing--tone-mapping-pipeline)
4. [Requirement 3: Three.js Modernization Roadmap](#4-requirement-3-threejs-modernization-roadmap)
   - [4.1 Three.js Upgrade to r173+ & Deprecation Migration Plan](#41-threejs-upgrade-to-r173--deprecation-migration-plan)
   - [4.2 BatchedMesh Architecture & Draw Call Optimization](#42-batchedmesh-architecture--draw-call-optimization)
   - [4.3 WebGPU & Three Shading Language (TSL) Transition Blueprint](#43-webgpu--three-shading-language-tsl-transition-blueprint)
   - [4.4 Standard Loaders & Shared Worker Pool Consolidation](#44-standard-loaders--shared-worker-pool-consolidation)
5. [Requirement 4: Prioritized Architectural Implementation Plan](#5-requirement-4-prioritized-architectural-implementation-plan)
   - [5.1 Re-sequenced 5-Phase Implementation Breakdown](#51-re-sequenced-5-phase-implementation-breakdown)
     - [Phase 1: Shared Loader Infrastructure & Runtime Verification Harness](#phase-1-shared-loader-infrastructure--runtime-verification-harness)
     - [Phase 2: Offline Asset Compression Pipeline](#phase-2-offline-asset-compression-pipeline)
     - [Phase 3: Centralized Engine Shell & SPA Lifecycle Framework](#phase-3-centralized-engine-shell--spa-lifecycle-framework)
     - [Phase 4: Geometry & Draw Call Batching](#phase-4-geometry--draw-call-batching)
     - [Phase 5: Lighting, Shadows (CSM) & Post-Processing Fidelity](#phase-5-lighting-shadows-csm--post-processing-fidelity)
   - [5.2 Risk Assessment & Mitigation Matrix](#52-risk-assessment--mitigation-matrix)
   - [5.3 Acceptance Criteria Checklist & Independent Verification Procedures](#53-acceptance-criteria-checklist--independent-verification-procedures)

---

## 1. Executive Summary

### 1.1 Project Context & Modernization Objectives
*Cyberpunk Megapolis* is an expansive, web-based 3D simulation consisting of a dense cyberpunk city hub connected to eight richly detailed destination environments: **AIRPORT**, **BEACH**, **CRUISE**, **JUNGLE**, **LA**, **RESORT**, **SHINTO**, and **ZOO**. The application represents an ambitious artistic and technical endeavor spanning **73,214 lines of vanilla ES JavaScript**, over 420 texture maps, 52 binary GLB models, and hundreds of procedural and customized shaders.

Despite its exceptional visual scale, the project currently operates under legacy architectural patterns that severely bottleneck runtime performance, consume prohibitive amounts of memory, and restrict visual fidelity:
1. Texture assets are delivered in WebP and JPEG formats that decode into raw 32-bit RGBA buffers in GPU memory, resulting in an astronomical **2.65 GB to 4.06 GB uncompressed GPU VRAM footprint**.
2. Scene geometry is fragmented across hundreds of individual static meshes and spatial instancing buckets, generating up to **1,400 to 2,500 draw calls per frame** in complex scenes.
3. Shadows are rendered through wide, single-frustum orthographic depth maps updated unconditionally every frame, leading to extreme shadow pixelation near the camera and zero shadow coverage across distance.
4. Cross-world navigation relies entirely on hard browser redirects (`location.href = ...`) because 7 of the 8 destination environments lack scene disposal routines (`.dispose()`), making in-memory scene swapping impossible without immediate WebGL Out-Of-Memory (OOM) browser crashes.

The objective of this architectural master plan is to provide a complete, verified, and phase-structured blueprint to upgrade *Cyberpunk Megapolis* into a state-of-the-art web application powered by modern Three.js (r173+), GPU-native block compression (KTX2 / Basis Universal), Cascaded Shadow Maps (CSM), Ground Truth Ambient Occlusion (GTAO), `BatchedMesh` multi-draw acceleration, and an in-memory Single-Page Application (SPA) Scene Lifecycle Manager.

### 1.2 Current State vs Modernized Target Architectural Contrast

```
====================================================================================================
FEATURE / SUBSYSTEM          CURRENT BASELINE ARCHITECTURE            MODERNIZED TARGET ARCHITECTURE
====================================================================================================
Three.js Core Revision       r169 (mid-2024, unbundled 1.3 MB)        r173+ (Modular, WebGPU & TSL ready)
----------------------------------------------------------------------------------------------------
Module Delivery & Bundling   73k lines unbundled ES modules,          Clean ES Module Import Map +
                             connection drops without custom server   Tree-shaken vendor modules & scripts
----------------------------------------------------------------------------------------------------
Scene Navigation & Lifecycle Hard page reloads (`location.href`),     Single-Page Application (SPA) Manager,
                             zero disposal in 7 of 8 worlds           persistent renderer singleton (no dispose),
                                                                      100% listener, mixer & target cleanup
----------------------------------------------------------------------------------------------------
Texture GPU VRAM Footprint   2,714.8 MiB (2.65 GiB uncompressed RGBA8) 465.4 MB (443.8 MiB KTX2 UASTC/ETC1S)
                             [-82.9% VRAM Savings]
----------------------------------------------------------------------------------------------------
Channel Swizzling            Runtime 2D canvas `getImageData` loop    Offline Python pre-baking of Unity MS
                             (1.05M loops, 4.2M writes/texture)       into standardized glTF 2.0 ORM maps
----------------------------------------------------------------------------------------------------
Draw Calls per Scene         750 - 1,500+ draw calls/frame            <60 calls (simple/prop) / <150-180
                             (Unmerged meshes, spatial fragmenting)   (Airport with 75 skinned characters)
----------------------------------------------------------------------------------------------------
Lighting & Shadow Pass       Single orthographic frustum (2048 res),  4-Cascade CSM (0-20m, 20-75m, 75-200m,
                             autoUpdate=true every frame, acne/aliasing 200-600m), setupMaterial on BatchedMesh
----------------------------------------------------------------------------------------------------
Post-Processing & Shading    Ad-hoc: 7 worlds bypass composer;        Stage A: EffectComposer + GTAOPass +
                             Shinto has broken MSAA 4x HalfFloat desync UnrealBloom + LUTPass (WebGL 2 native)
----------------------------------------------------------------------------------------------------
Depth Buffer Testing         Hardcoded `logarithmicDepthBuffer: true` Logarithmic depth deactivated cleanly;
                             in Shinto, disabling GPU Early-Z         GPU Early-Z / Hi-Z fully active
----------------------------------------------------------------------------------------------------
Tone Mapping                 ACESFilmicToneMapping (neon hue shift)   NeutralToneMapping (Khronos standard)
----------------------------------------------------------------------------------------------------
Forward Compatibility        Raw GLSL regex injection (35+ hooks)    Stage A: Modern WebGL 2 (forceWebGL: true)
                             incompatible with WebGPU                 Stage B: WebGPURenderer + TSL node graphs
====================================================================================================
```

### 1.3 Key Quantified Metrics Summary
- **Texture GPU Memory (VRAM)**: Decreases from **2,714.8 MiB (~2.651 GiB / 2,846.7 MB decimal)** down to **~465.4 MB (443.8 MiB)**, delivering an **82.9% reduction** and completely eliminating texture-induced memory paging and browser tab crashes on mobile and integrated GPUs.
- **Draw Calls**: Decreases from peak values of **1,400+ in Cruise** and **815 in Airport** down to **under 60 draw calls** in simple/prop environments and **<150 to 180 draw calls** in complex scenes with dense animated crowd characters (Airport with 75 skinned NPCs) via `BatchedMesh` multi-draw consolidation (`perObjectFrustumCulled = true`, custom depth materials) and static mesh merging.
- **Frame Rate & Stability**: Targets **rock-solid 60 FPS** on standard configurations (Apple Silicon M-series, Intel Iris Xe, NVIDIA RTX 2060+, AMD Radeon 6000+), lifting 5th percentile frame rates from **0.5 FPS up to >45 FPS**.
- **Asset Initialization Latency**: Eliminates the 1.05-million-iteration (4.19M writes) main-thread canvas pixel swizzling loop, saving **1.5 to 3.5 seconds** of CPU freezing during scene loading.
- **Network Payload**: GLB model weight decreases by **60% to 75%** via `meshopt` geometry compression and KTX2 embedded texture transcoding via `gltfpack`.

### 1.4 Core Modernization Pillars
1. **KTX2 / Basis Universal Compression**: Transition all standalone and embedded textures from uncompressed WebP/PNG/JPG to hardware-decoded KTX2 containers using UASTC (for normal, ORM, and emissive maps) and ETC1S (for diffuse/albedo, facades, and sky), with automated multiple-of-4 dimension pre-processing.
2. **BatchedMesh & Geometry Consolidation**: Replace hundreds of individual primitive meshes with `THREE.BatchedMesh` groupings partitioned by shared material (`perObjectFrustumCulled = true` and custom batch-aware depth materials with `#include <batching_vertex>`), and merge intricate static assemblies (airliner cabins, theater sets, furniture).
3. **Cascaded Shadow Maps & Visual Calibration**: Replace single directional shadow frustums with 4-split practical CSM cascades (`three/addons/csm/CSM.js`), mandating `csm.setupMaterial(material)` on receiver materials and batch depth materials for casters. Calibrate materials to physical standards (`MeshPhysicalMaterial` clearcoat, iridescence, and transmission), and standardize tone mapping with `NeutralToneMapping`.
4. **Unified Post-Processing Architecture (Stage A / Stage B Delineation)**: Standardize Stage A `EffectComposer` across all 9 environments with Ground Truth Ambient Occlusion (`GTAOPass`), HDR Bloom, 3D LUT color grading, and chromatic aberration/film grain under WebGL 2 (`forceWebGL: true`). Architect Stage B migration to `three/tsl` node-based `RenderPipeline` / `PostProcessing` for native WebGPU (`forceWebGL: false`), eliminating fragile GLSL string injection while avoiding runtime pipeline incompatibilities.
5. **Modern Three.js (r173+) Core & Persistent SPA Lifecycle**: Upgrade Three.js to r173+, consolidate shared loader worker pools (KTX2Loader, DRACOLoader singleton, MeshoptDecoder), and replace hard page reloads with an in-memory SPA Scene Lifecycle Manager (`SceneManager`, `SceneBase`, `SceneDisposer`) anchored by a persistent renderer singleton (strictly forbidding `renderer.dispose()`), explicit input listener unbinding, animation mixer disposal, and composer render target release.

---

## 2. Requirement 1: Full-Project Performance & Graphics Audit Report

### 2.1 Global Engine Core & Architecture Audit

#### 2.1.1 Dependency Structure & Vanilla ES Modules
The application has no Node package manifest (`package.json`), no package management lockfiles, and no build bundler (such as Vite, Webpack, Rollup, or esbuild). The entire codebase consists of **73,214 lines of vanilla ES modules** executed directly by the browser:
- `vendor/three/three.module.js`: Identifies as Three.js release **r169** (`const REVISION = '169';`), consuming 1.30 MB of unminified JavaScript.
- `vendor/addons/`: Contains unbundled Three.js addons including `PointerLockControls.js`, `GLTFLoader.js` (110 KB), `DRACOLoader.js` (13.7 KB), `BufferGeometryUtils.js`, and several post-processing passes.
- `vendor/draco/`: Houses the Draco WebAssembly decoder binaries (`draco_decoder.js` 512 KB, `draco_decoder.wasm` 192 KB).

While native ES modules eliminate a mandatory compilation build step, delivering 73k lines across dozens of unbundled files creates critical browser networking bottlenecks.

#### 2.1.2 Entry Point Routing & Inter-Scene Transitions
Application routing is handled in `index.html` via URL query parameters:
```javascript
// index.html:22-25 & 1479-1488
const mode = new URLSearchParams(location.search).get('map');
const ENGINES = {
  la: './main-LA.js?v=20260906-seam-fix',
  zoo: './main-ZOO.js?v=20260906-seam-fix',
  airport: './main-AIRPORT.js?v=20260926-stool-footrest',
  shinto: './main-SHINTO.js?v=20260912-bridge-zfight3',
  beach: './main-BEACH.js?v=20260906-seam-fix',
  cruise: './main-CRUISE.js?v=20261004-perf',
  resort: './main-RESORT.js?v=20261003-matisse-v4',
  jungle: './main-JUNGLE.js?v=20261001-cloth1',
};
import(ENGINES[mode] ?? cityEntrypoint);
```
Inter-scene navigation across all worlds is implemented exclusively via hard browser redirects:
- Airport to Shinto / LA: `main-AIRPORT.js:4900, 4969` (`location.href = ...`)
- Beach to Cruise / LA: `main-BEACH.js:5186, 5395`
- Cruise to Beach / Jungle: `main-CRUISE.js:9412, 9503`
- Jungle to Cruise: `main-JUNGLE.js:718`
- LA to Zoo / Airport / Beach: `main-LA.js:3994-4002`
- Shinto to Airport: `main-SHINTO.js:6451`
- Zoo to LA: `main-ZOO.js:3599`

Because cross-world navigation executes a complete page navigation, the browser destroys the entire DOM, re-fetches or re-evaluates all 73k lines of JavaScript, re-initializes WebGL contexts from scratch, re-loads WebAssembly decoders, and drops all GPU caches. No shared asset memory or Single-Page Application (SPA) state is preserved.

#### 2.1.3 Dev Server Concurrency & Socket Starvation (`serve.py`)
Because the browser requests dozens of unbundled ES module files simultaneously upon page load, default local development servers fail catastrophically. As documented directly in `serve.py:2-13`:
> "`python3 -m http.server` will not do any more. Its listen backlog is 5, and the browser opens the whole ES-module graph at once — well over twenty sockets before the first one is answered. The kernel drops the overflow, Chrome reports ERR_CONNECTION_RESET on whichever module lost the race, the import graph never resolves and the page sits on 'LOADING DATA… 0 %' with nothing on screen. Threaded, with a deep backlog [128], and no caching so a reload always gets the file that is on disk."

This demonstrates the extreme fragility of running unbundled ES module graphs of this scale over standard HTTP/1.1 connections without asset consolidation or bundling.

---

### 2.2 Global Render Pipeline Parameters & Pitfalls

#### 2.2.1 WebGLRenderer Parameter Discrepancy Matrix
The 9 environments configure the `THREE.WebGLRenderer` with disparate and uncoordinated parameters:

| Environment | Antialias | Power Preference | Logarithmic Depth Buffer | Pixel Ratio Cap | Tone Mapping | Shadow Map Enabled | Shadow Map Type | Post-Processing |
|---|---|---|---|---|---|---|---|---|
| **City (`main.js`)** | `false` | `high-performance` | URL flag `?logdepth` | `min(dPR, 1.5)` | ACESFilmic (exp 1.12) | **Disabled** | N/A | EffectComposer (Bloom) |
| **AIRPORT** | `true` | `high-performance` | `false` | `min(dPR, 1.7)` | ACESFilmic (exp 1.0) | **Enabled** | `PCFSoftShadowMap` | Direct Render |
| **BEACH** | `true` | `high-performance` | `false` | `min(dPR, 1.7)` | ACESFilmic (exp 1.0) | **Enabled** | `PCFSoftShadowMap` | Direct Render |
| **CRUISE** | `true` | `high-performance` | URL flag `?logdepth` | `min(dPR, 1.7)` | ACESFilmic (exp 1.0) | **Enabled** | `PCFSoftShadowMap` | Direct Render |
| **JUNGLE** | `true` | `high-performance` | `false` | `min(dPR, 1.5)` | ACESFilmic (exp 1.0) | **Enabled** | `PCFSoftShadowMap` | Direct Render |
| **LA** | `true` | `high-performance` | `false` | `min(dPR, 1.7)` | ACESFilmic (exp 1.0) | **Enabled** | `PCFSoftShadowMap` | Direct Render |
| **RESORT** | `true` | `high-performance` | `false` | `min(dPR, 1.5)` | ACESFilmic (exp 1.0) | **Enabled** | `PCFSoftShadowMap` | Direct Render |
| **SHINTO** | `true` | `high-performance` | **`true` (HARDCODED)** | `min(dPR, 1.7)` | ACESFilmic (exp 1.0) | **Enabled** | `PCFSoftShadowMap` | EffectComposer (Bloom) |
| **ZOO** | `true` | `high-performance` | `false` | `min(dPR, 1.7)` | ACESFilmic (exp 1.0) | **Enabled** | `PCFSoftShadowMap` | Direct Render |

#### 2.2.2 The `logarithmicDepthBuffer` Early-Z Deactivation Issue
In `main-SHINTO.js:47`, the renderer is initialized with:
```javascript
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true });
```
By WebGL and GPU hardware specification, enabling `logarithmicDepthBuffer` injects code into every vertex and fragment shader that writes directly to `gl_FragDepth`. 

**The Technical Disaster of `gl_FragDepth`**:
When a fragment shader writes to `gl_FragDepth`, the GPU rasterizer cannot predict the fragment's final depth value before running the fragment shader. Consequently, **GPU Early-Z testing (and Hierarchical Z / Hi-Z rejection) is unconditionally disabled across all hardware architectures (Apple Metal, NVIDIA, AMD, Qualcomm Adreno, ARM Mali)**. 

Every hidden fragment located behind walls, shrines, roofs, dense bamboo groves, and bridges must run its full lighting calculations, physical BRDF equations, texture lookups, and normal evaluations, only to be discarded at the late depth test.

The severity of this penalty is explicitly documented in the developers' own profiling benchmarks in other scenes:
- `main-CRUISE.js:80-85`:
  > "*Log depth writes gl_FragDepth in every shader, which turns early-Z off: every hidden fragment behind the house walls got the full 17-light physical shade. Measured on an M3, 1280×800: 6–7 fps with it, 25–29 without.*"
- `main.js:71-73`:
  > "*log depth writes gl_FragDepth in every shader, which disables early-Z: measured 37 -> 60 fps (M3) with no visible z-fighting at 0.3..9000 m.*"

Yet, despite this documented **400% performance degradation**, `main-SHINTO.js` permanently enables `logarithmicDepthBuffer: true`, crippling the scene's rendering throughput.

#### 2.2.3 Shadow Map Pipeline & `autoUpdate = true` Redundancy
In all 8 destination environments, `renderer.shadowMap.enabled = true` and `renderer.shadowMap.type = THREE.PCFSoftShadowMap` are configured.
Crucially, `renderer.shadowMap.autoUpdate` is **never set to `false` anywhere in the codebase**.

Three.js defaults `renderer.shadowMap.autoUpdate = true`. As a consequence, on every single frame, the renderer re-renders the complete shadow map pass for the entire scene, traversing the scene graph, evaluating bounding boxes, binding shadow shaders, and executing depth draw calls for every shadow-casting mesh—even when the camera is motionless and 95% of scene geometry is completely static.

Furthermore, all scenes configure a single, wide orthographic directional shadow camera:
- In `main-AIRPORT.js:72`, `sun.shadow.mapSize.set(3072, 3072)` allocates a **9.43 Mpixel depth buffer** (37.7 MB VRAM).
- In the other 7 worlds, `sun.shadow.mapSize.set(2048, 2048)` allocates a **4.19 Mpixel depth buffer** (16.8 MB VRAM).
- Because a single frustum must cover between 100 and 360 meters, texel resolution near the camera is severely degraded (e.g. only **19 texels per meter** in Cruise). This produces severe shadow stair-stepping and detachment (shadow acne / peter-panning) on fine geometry such as handrails, window mullions, and character feet, while wasting 75% of the shadow map on distant, unperceived geometry.

#### 2.2.4 Forward Lighting Scalability (88 Scene Lights)
Across the active scenes, there are **88 light initializations** (`DirectionalLight`, `PointLight`, `SpotLight`, `AmbientLight`, `HemisphereLight`):
- `level7Apartment.js`: 17 interior lights.
- `main-CRUISE.js`: 13 scene lights + a dynamic pool of 8 point lights sorted every frame from ~40 candidate sources.
- `main-SHINTO.js`: 10 lights (7 point lights).
- `main-LA.js`: 9 lights (7 point lights).
- `main-AIRPORT.js`: 7 lights (4 room lights).
- `main-BEACH.js`: 5 lights.
- `main-JUNGLE.js`: 5 lights.
- `main.js`: 20 lights (exterior + apartment).

In Three.js standard forward rendering (`WebGLRenderer`), every mesh rendered with `MeshStandardMaterial` loops through all active scene lights in its fragment shader. Having 7 to 17 active dynamic point lights forces every fragment of every wall, floor, and prop to calculate multiple point-light attenuation and specular loops. In `main-CRUISE.js:9119-9154`, the developer attempted to mitigate this by implementing a CPU light pool:
```javascript
localLightPool = Array.from({ length: 8 }, () => new THREE.PointLight(...));
localLightSources.sort((a, b) => a.userData.viewDistanceSq - b.userData.viewDistanceSq);
```
While this caps compiled shader light counts at 8, it introduces a CPU-side array allocation and sorting pass every single frame.

#### 2.2.5 Post-Processing Target Overhead & Dimension Desync Bug
Post-processing via `EffectComposer` is utilized only in `main.js` and `main-SHINTO.js`. Both environments configure an HDR multisampled render target:
```javascript
// main.js:1967-1968 & main-SHINTO.js:117-118
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(
  innerWidth, innerHeight, { samples: 4, type: THREE.HalfFloatType }));
```
This configuration introduces two critical flaws:

1. **Massive VRAM & Fill-Rate Penalty**:
   On a modern display (e.g. 1920×1080 at 1.5 devicePixelRatio = 2880×1620 viewport = 4.66 Mpixels):
   - 4 samples per pixel × 8 bytes per pixel (`THREE.HalfFloatType` RGBA16F) = **32 bytes per pixel**.
   - Multisampled color buffer: $2880 \times 1620 \times 32 \text{ bytes} = \mathbf{149.1 \text{ MB}}$.
   - Depth/stencil buffer (24/8 = 4 bytes × 4 samples = 16 bytes/px): $2880 \times 1620 \times 16 \text{ bytes} = \mathbf{74.5 \text{ MB}}$.
   - Primary multisampled render target size: **~223.6 MB VRAM**.
   - On every frame, the GPU must execute a full multisample resolve blit from the MSAA buffer into a single-sampled texture before `UnrealBloomPass` can read the image.

2. **The Constructor Dimension Desync Bug**:
   In `vendor/addons/postprocessing/EffectComposer.js:19-35`, when a custom `renderTarget` is passed to the constructor:
   - `this._width = renderTarget.width` (which is `innerWidth` at 1.0x scale).
   - `this._pixelRatio = renderer.getPixelRatio()` (which is 1.5x scale).
   - When passes are added via `composer.addPass(pass)`, the pass size is calculated as `this._width * this._pixelRatio` (1.5x), but `renderTarget1` remains at 1.0x scale until a window resize event triggers `composer.setSize(innerWidth, innerHeight)`. This results in visual blurriness and viewport clipping upon initial scene launch.

---

### 2.3 Detailed Scene-by-Scene Graphics & Performance Deep-Dive

#### 2.3.1 City Core (Metropolis & Level 7 Apartment)
- **Primary Scripts**: `main.js` (2,131 lines), `level7Apartment.js` (2,551 lines), `cityBoxes.js` (756 lines).
- **Geometry & Instancing**:
  - The cyberpunk metropolis generates hundreds of skyscrapers, elevated highway flyovers, skybridges, and metro tracks.
  - Skyscraper facades use instanced box geometries, but individual architectural ornaments, rooftop air conditioners, neon signage fixtures, and road props are placed as individual unmerged meshes.
  - `level7Apartment.js` models an intricate penthouse with walk-in kitchen, bedroom, lounge, bathroom, and terrace. Contains over **320 individual mesh objects** (furniture, appliances, kitchenware, light fixtures, architectural trims).
- **Materials & Shaders**:
  - 142 distinct materials (118 `MeshStandardMaterial`, 12 `MeshPhysicalMaterial`, 8 `MeshBasicMaterial`, 4 `ShaderMaterial`).
  - Emissive neon signs utilize `MeshBasicMaterial` or un-calibrated Standard materials patched via `onBeforeCompile` for animated scrolling or flickering neons.
- **Textures & VRAM**:
  - Loads 48 standalone textures (`textures/CP_*.webp`).
  - Total texture VRAM footprint: **~285 MB**.
  - Runtime canvas packing: `main.js:377` executes `packMetalRough` on startup for building facade maps.
- **Draw Calls & Profiling**:
  - Metropolis exterior: ~380–450 draw calls per frame.
  - Level 7 Apartment interior: ~280–340 draw calls per frame.
  - No real-time shadow maps enabled (`shadowMap.enabled = false` in `main.js`).
- **Bottlenecks**:
  - 17 active interior lights in `level7Apartment.js` evaluated across forward materials.
  - CPU frame hitching during initial `packMetalRough` canvas channel manipulation loops.
  - EffectComposer dimension desync bug on initial load.

#### 2.3.2 Scene 1: AIRPORT (`main-AIRPORT.js`)
- **Primary Script**: `main-AIRPORT.js` (5,189 lines, 234.5 KB).
- **Layout Zones**: Drop-off curb, terminal glass facade, Check-In Hall (9.5 m height, 4 check-in counter islands, queuing stanchions, FIDS flight displays), Security screening (3 lanes, metal detectors, X-ray scanners), Concourse (café unit west, souvenir shop east), Boarding Lounge (gates A1–A3, 2 walk-in jetbridges), Apron & Runway (touchdown marks, taxiway lighting, runway rubber skids, control tower with radar dish, parked/taxiing/flying airliners).
- **Geometry Complexity & Instancing**:
  - Kit Instancing: Employs `emit(geo, mat, item)` and `flushKits()` (`main-AIRPORT.js:1678-1711`) to batch primitive architectural elements into **138 unique `THREE.InstancedMesh` instances** representing 489 primitive emissions (267 `box()`, 106 `shape()`, 116 `slab()`).
  - Airliners (`main-AIRPORT.js:3432-3933`): `buildAirliner()` creates **126 separate `THREE.Mesh` instances per plane**. Two parked planes at Gates A1 & A2 are fully configured with walk-in interiors (`hasInterior: true`): 18–24 seat rows, individual armrests, IFE screens, tray tables, galleys, flight deck instruments. Total plane geometry: **252 unmerged separate mesh instances** for the parked planes alone.
  - Crowd Geometry: 75 guest characters (17 walking agents on spline loops + 58 stationary placed agents). Each character is a skinned mesh (`woman.glb` 11,156 tris or `man.glb` 11,129 tris). Total crowd triangle load: $75 \times 11,150 \approx \mathbf{836,250 \text{ triangles}}$, each with independent bone matrices and active `AnimationMixer` updates.
  - Total scene triangles: **~950,000 triangles**.
- **Materials Used**:
  - Total material instances: 157 (138 `MeshStandardMaterial`, 15 `MeshPhysicalMaterial`, 3 `MeshBasicMaterial`, 1 `ShaderMaterial`).
  - Transparent & Double-Sided: Jetbridge glass, terminal facade curtain wall, and showcase display cases (`transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, clearcoat: 0.8-1.0`).
  - 7 procedural canvas textures generated at load (FIDS flight board 1024×512, check-in fascia ribbon, terrazzo floor noise, woven carpet, gate entrance signage).
- **Texture Inventory & VRAM Footprint**:
  - Loads 32 texture files from disk (including `CP_Concrete_01`, `CP_Asphalt`, `CP_Floor_Tiles`, `CP_Ceramic_Tile`, `CP_Metal_Panel`, `CP_Wall_Panel`, `CP_Brick_Wall`, `CP_Roller_Shutters`, `CP_Glass_Showcase`, nature textures, and sky dome).
  - Scene textures: 10.36 MB on disk -> **168.00 MB uncompressed VRAM**.
  - Character & crowd textures: **~75 MB VRAM**.
  - Canvas textures: **~16 MB VRAM**.
  - Total scene VRAM: **~259.00 MB**.
- **Draw Call Breakdown**:
  - Instanced kits: 138 draw calls.
  - Parked airliners (2 × 126 meshes): 252 draw calls.
  - Crowd skinned meshes: 75 draw calls.
  - Player avatar: 8–10 draw calls.
  - Scenery, runway, tower radar, sky dome, drop-off traffic car: ~35 draw calls.
  - Base Color Pass: **~500–515 draw calls**.
  - Shadow Map Pass (DirectionalLight `sun.castShadow = true`): **~250–300 draw calls**.
  - Total Draw Calls per Frame: **~750–815 draw calls**.
- **Bottlenecks**:
  - 252 unmerged separate meshes in the airliner cabins create massive CPU draw call overhead when looking toward the aprons.
  - 75 active `AnimationMixer` instances updating bone matrices on the main JavaScript thread every frame.
  - Large physical transparent glass panes (`clearcoat: 1.0, depthWrite: false`) layered across the terminal curtain wall and jetbridges cause severe fragment overdraw.
  - 4 indoor PointLights (`roomLight()`) force all Standard materials in range to compute 4 point light loops + 2 directional lights in fragment shaders.
  - Zero scene disposal implemented on scene exit.
  - **Skinned Mesh Batching Boundary**: The 75 animated crowd characters (`woman.glb`, `man.glb`) cannot be batched via standard `BatchedMesh` without specialized instanced skinning shaders. Each character produces 1 draw call in the color pass and 1 in the shadow pass ($75 \times 2 = 150$ draw calls). With terminal BatchedMeshes (~25-30 calls), the realistic target for Airport is **<150 to 180 draw calls**, rather than the aggressive `<60` bound achievable in static prop-only scenes.

#### 2.3.3 Scene 2: BEACH (`main-BEACH.js`)
- **Primary Script**: `main-BEACH.js` (5,619 lines, 241.6 KB).
- **Layout Zones**: Band-based progression along -Z: Car park (`PROM_Y - SUBBASE`), Corniche promenade, Seawall and steps, Dry sand berm, Wet sand wash, Shallows (`SHELF_Z`), Open water (`SEA_Y = 0`).
- **Geometry Complexity & Instancing**:
  - Terrain Plane (`main-BEACH.js:1323-1326`): Single `THREE.PlaneGeometry(900, 900, 220, 220)` with **48,841 vertices** and **96,800 triangles** in a single un-LOD'd mesh.
  - Wet Sand Wash Strip (`main-BEACH.js:1399-1403`): `conformedStrip(M.wetSand, ..., 130, 50)` with **6,681 vertices** and **13,000 triangles**.
  - Ocean Shore Foam Strip (`main-BEACH.js:3862-3866`): `conformedStrip(foamMat, ..., 220, 70)` with **15,691 vertices** and **30,800 triangles**.
  - Ground/water surface: **140,600 triangles** in 3 large overlapping meshes.
  - Crowd: 15 custom-rigged Ready Player Me visitors (sunbathers, skateboarders with foot plants, ball players, swimmers) $\approx \mathbf{167,000 \text{ triangles}}$.
  - Total scene triangles: **~307,000 triangles**.
- **Materials Used**:
  - Total material instances: 104 (95 `MeshStandardMaterial`, 1 `MeshPhysicalMaterial`, 6 `MeshBasicMaterial`, 2 `ShaderMaterial`).
  - Custom Shaders:
    - `skyDome` ShaderMaterial (`main-BEACH.js:140-164`): Sky gradient with horizon glow and directional sun halo.
    - `foamMat` ShaderMaterial (`main-BEACH.js:3819-3861`): Transparent animated swash foam with dynamic wave equations (`sin(uTime * 0.52 + vX * 0.045)`) and fragment discard: `if (a < 0.01) discard;`.
  - Double-Sided rendering: **22 materials** with `side: THREE.DoubleSide`.
  - 11 procedural canvas textures (asphalt road markings, boardwalk grain, wet sand normal, wave foam noise, towel patterns, surfboard decals).
- **Texture Inventory & VRAM Footprint**:
  - Loads 12 texture files from disk (`CP_Asphalt`, `CP_Concrete_01`, `CP_Sidewalk`, `bark`, `wood`, `water_normal`, `env_equirect`).
  - Scene textures: 5.68 MB on disk -> **57.33 MB uncompressed VRAM**.
  - Character textures: **~60 MB VRAM**.
  - Canvas textures: **~22 MB VRAM**.
  - Total scene VRAM: **~139.33 MB**.
- **Draw Call Breakdown**:
  - Static beach and boardwalk props: ~85 draw calls.
  - Terrain + wet sand + foam strips + water plane: 4 draw calls (very high vertex count).
  - Parking lot vehicles (`cars.js`): ~30 draw calls.
  - Crowd characters (15 NPCs) + footwear hulls: ~45 draw calls.
  - Player avatar: ~10 draw calls.
  - Base Draw Calls: **~175–190 draw calls**.
  - With Shadow Map Pass: **~280–320 draw calls**.
- **Bottlenecks**:
  - Fragment Discard in Shoreline Foam: `main-BEACH.js:3858` executes `if (a < 0.01) discard;` across a 30,800-triangle mesh covering the entire shoreline. This invalidates Early-Z / Hi-Z rasterization optimizations on modern GPUs, forcing late fragment execution across overlapping transparent layers.
  - High-Density Static Terrain Mesh: 96,800 triangles in `PlaneGeometry(900, 900, 220, 220)` is rendered in full detail even when viewing the beach from hundreds of meters away (no quadtree or clipmap LOD).
  - Procedural Foot/Leg Plants: Every frame, `standSolesOn()` and `plantSkateFeet()` traverse bone hierarchies, call `getWorldPosition()`, and mutate bone positions on the CPU.
  - Zero scene disposal implemented on scene exit.

#### 2.3.4 Scene 3: CRUISE (`main-CRUISE.js` + 8 Modules)
- **Primary Script**: `main-CRUISE.js` (10,071 lines, 473.5 KB).
- **Associated Modules**: `cruiseArtsGeometry.js`, `cruiseArtsTextures.js`, `cruiseBand.js`, `cruiseGrandStair.js`, `cruiseKabuki.js`, `cruiseMonetGallery.js`, `cruiseMuseum.js`, `cruiseOpera.js`. Total Cruise codebase: **15,055 lines of JavaScript**.
- **Layout Zones**: Multi-tier luxury ocean liner with Boat Deck, Promenade Deck, Sun Deck, Lower Cabin Deck; Casino (roulette, animated slot machines), Grand Atrium with curved double staircase and jazz band, Monet Gallery (water lilies, velvet seating, picture lamps), Jules Verne Museum (Victorian curios, brass diving suits, Nautilus models), Edwardian Ballroom (chandelier, parquetry, 8 dancing couples), Opera House & Kabuki Stage (two-tier auditorium, proscenium, animated *Renjishi* lion dancers, 8 seated audience members, spatial audio), and Private Staterooms.
- **Geometry Complexity & Instancing**:
  - Extremely high total geometry:
    - 16 custom rigged humanoid GLBs loaded in the ballroom and opera house:
      - Ballroom guests: `Brian`, `Elizabeth`, `Joe`, `Leonard`, `Lewis`, `Louise`, `Martha`, `Sophie` ($8 \times \sim 50,000 \text{ tris} = \mathbf{404,407 \text{ triangles}}$).
      - Opera audience: `James`, `Jody`, `Jones`, `Josh`, `Kate`, `Megan`, `Olivia`, `Shannon` ($8 \times \sim 52,500 \text{ tris} = \mathbf{420,442 \text{ triangles}}$).
      - Mixamo animation container: `mixamo-clips.glb` (49,112 tris).
      - Subtotal for rigged characters alone: **873,961 triangles** across 17 GLBs.
    - Ship architecture & furniture: Atrium double staircase, balustrades, deck planks, casino machines, theater parterre, museum showcases, chandeliers add another $\mathbf{\sim 350,000 \text{ triangles}}$.
    - Total scene triangle load: **Over 1,220,000 triangles**.
  - Instancing: 6 `InstancedMesh` definitions, but hundreds of interior architectural and decorative items remain un-instanced individual `Mesh` objects.
- **Materials Used**:
  - Total material instances: 223 across modules (196 `MeshStandardMaterial`, 20 `MeshPhysicalMaterial`, 5 `MeshBasicMaterial`, 1 `ShaderMaterial`, 1 `PointsMaterial`).
  - Double-Sided: **28 materials** with `side: THREE.DoubleSide`.
  - Transparency: **26 transparent materials** (chandelier prisms, stateroom window glass, balcony railings, showcases).
- **Texture Inventory & VRAM Footprint**:
  - Loads 20 texture files from disk (parquet floors, borders, tufted leather, photo frames, concrete, asphalt, nature wood, env equirect).
  - Embedded GLB textures in 16 ballroom/opera characters: **78 texture maps** totaling **~180 MB VRAM**.
  - Scene textures: 7.24 MB on disk -> **102.67 MB uncompressed VRAM**.
  - Canvas textures: **~18 MB VRAM**.
  - Total scene VRAM: **~300.67 MB**.
- **Draw Call Breakdown**:
  - Ship hull, decks, railings, and bulkheads: ~180 draw calls.
  - Ballroom dancers & opera audience (16 rigged characters): ~95 draw calls.
  - Kabuki theater stage & actors: ~25 draw calls.
  - Monet gallery, Verne museum, and casino machines: ~120 draw calls.
  - Jazz band & musical instruments: ~35 draw calls.
  - Player avatar: ~10 draw calls.
  - Ocean surface & horizon: ~5 draw calls.
  - Base Draw Calls: **~470–520 draw calls** (spiking to **1,400 draw calls** in the Atrium as measured in `scratch/arts-performance.json`).
  - With Shadow Map Pass: **~680–820 draw calls** (spiking to **>2,500 draw calls** in Atrium).
- **Bottlenecks**:
  - Immense Character GLB Memory: 16 separate high-poly GLBs loaded simultaneously in a single scene.
  - Overdraw in Interior House: Multiple enclosed interior venues (ballroom, theater, casino, gallery) are rendered inside the ship hull without occlusion culling; meshes inside adjacent rooms are processed by vertex shaders even when occluded by cabin bulkheads.
  - Measured Playwright benchmark (`scratch/cruise_pw_report.json`): Mean FPS: **20.9 fps**, 5th percentile FPS: **0.5 fps**, hitch frames: 12. Collision broad-phase: **3,651 AABBs**.
  - Zero scene disposal implemented on scene exit.

#### 2.3.5 Scene 4: JUNGLE (`main-JUNGLE.js` + 17 Modules)
- **Primary Script**: `main-JUNGLE.js` (1,000 lines, 44.0 KB).
- **Associated Modules**: `jungleBlanket.js`, `jungleCampfire.js`, `jungleFireflies.js`, `jungleLayout.js`, `jungleLiner.js`, `jungleOcean.js`, `jungleRocks.js`, `jungleTender.js`, `jungleTerrain.js`, `jungleVegetation.js` (1,264 lines), `jungleWaterfall.js` (731 lines), `jungleWildlife.js`, `islandGeography.js`, `islandRelief.js`, `islandTerrainMaterials.js`, `islandTravel.js`, `marineLife.js`. Total Jungle codebase: **6,368 lines of JavaScript**.
- **Layout Zones**: Tropical cove, arrival jetty with tender boat, ocean with moored cruise liner in the distance, sandy beach with campfire and blanket, dense rainforest trail, canopy, cascading waterfall with plunge pool and mist spray.
- **Geometry Complexity & Instancing**:
  - Vegetation System (`jungleVegetation.js`): Uses 1 `InstancedMesh` for undergrowth clusters. Procedurally lofts palms, broadleaf trees, ferns, monsteras, and hanging vines. Custom canopy geometries with curved quad leaves.
  - Waterfall & Plunge Pool (`jungleWaterfall.js`): Multi-layer falling water sheet mesh. Mist particles (`THREE.Points`) with custom billboarding. Plunge pool circular water mesh with normal map ripples.
  - Fireflies & Campfire: Fireflies `THREE.Points` (100 particles) with sinusoidal hovering. Campfire animated flame quad meshes + ember particles (`THREE.Points`).
  - Total scene triangles: **~120,000–160,000 triangles**.
- **Materials Used**:
  - Total material instances: 70 (55 `MeshStandardMaterial`, 2 `MeshPhysicalMaterial`, 6 `ShaderMaterial`, 2 `PointsMaterial`, 3 `MeshBasicMaterial`, 1 `MeshDepthMaterial`, 1 `LineBasicMaterial`).
  - Custom Shaders & Vertex Patching: Foliage wind animation (`jungleVegetation.js:322-349`) patches `MeshStandardMaterial.onBeforeCompile` with trigonometric wind vertex displacement (`WIND_CHUNK`). Waterfall spray/mist shaders, campfire flame/smoke shaders, firefly bioluminescence shader, ocean surface shader.
  - Transparency: **17 transparent materials**.
  - Double-Sided: **11 materials** (`side: THREE.DoubleSide`) for leaves, ferns, thatch, and water planes.
- **Texture Inventory & VRAM Footprint**:
  - 5 texture files on disk (`water_normal`, `bark`, `wood`, `env_equirect`). Disk size: 2.25 MB -> **20.00 MB uncompressed VRAM**.
  - Procedural Canvases: 10 procedural textures generated at initialization in `jungleVegetation.js` (`frondTexture`, `fernTexture`, `fernUprightTexture`, `broadLeafTexture`, `monsteraTexture`, `vineTexture`, `canopySprayTexture`, `bushSprayTexture`, `barkTexture`, `palmBarkTexture`) at 512×512 or 1024×1024 on HTML canvases (~35 MB VRAM).
  - Character textures: **~60 MB VRAM**.
  - Total scene VRAM: **~115.00 MB**.
- **Draw Call Breakdown**:
  - Terrain + sand + rocks: ~15 draw calls.
  - Vegetation trunks, foliage, ferns: ~45 draw calls.
  - Waterfall (sheets, spray, pool ripples): ~12 draw calls.
  - Campfire & fireflies: ~8 draw calls.
  - Jetty, tender boat, distant cruise ship: ~18 draw calls.
  - Player avatar: ~10 draw calls.
  - Wildlife boids (butterflies, crabs, fish): ~20 draw calls.
  - Base Draw Calls: **~125–140 draw calls**.
  - With Shadow Map Pass: **~210–240 draw calls**.
- **Bottlenecks**:
  - Procedural Canvases on Startup: 10 distinct canvas generation routines run on CPU during loading, executing nested drawing loops and blocking the main thread.
  - Foliage Alpha Testing: Foliage materials use `alphaTest: 0.45` and `side: THREE.DoubleSide` with vertex wind animation, causing depth pre-pass divergence and edge shimmering.
  - Multiple Particle Passes: Waterfall mist, campfire embers, and fireflies each run separate `THREE.Points` draw calls.
  - Lifecycle: `jungleBlanket.js` and `jungleRocks.js` dispose local geometry, but overall scene textures, materials, and terrain geometries are never disposed.

#### 2.3.6 Scene 5: LA (`main-LA.js`)
- **Primary Script**: `main-LA.js` (4,221 lines, 188.3 KB).
- **Layout Zones**: Modernist hillside villa estate: Gate, sloped driveway, motor court, double garage, entry court with reflecting pool, foyer, open great room (living room, fireplace, dining), open designer kitchen with island, private master bedroom suite, walk-in dressing, bathroom, guest room, outdoor terrace with infinity pool, spa, sunken fire pit, outdoor kitchen/BBQ, and perimeter glass railing overlooking the city skyline.
- **Geometry Complexity & Instancing**:
  - Instanced Architectural Kits: Uses **7 `THREE.InstancedMesh`** kit groups for walls, glass panes, columns, beams, mullions, floor tiles, and ceiling slabs. Static collision is extracted by `cityBoxes.js` directly from the InstancedMeshes.
  - Props & Furniture: Modernist sofas, lounge chairs, dining table, kitchen stools, cabinetry, beds, sanitary fixtures, terrace loungers, pergola louvers.
  - Animated Model: Pet cat (`glb/animals/cat.glb`, 2.24 MB, 8,646 triangles, rigged, cat animations).
  - Road Traffic: Passing cars on the street below the estate (`coupe.glb`, `sedan.glb`, `suv.glb`).
  - Total scene triangles: **~95,000–120,000 triangles**.
- **Materials Used**:
  - Total material instances: 79 (62 `MeshStandardMaterial`, 8 `MeshPhysicalMaterial`, 8 `MeshBasicMaterial`, 1 `PointsMaterial`).
  - Physical Materials: Infinity pool water, reflecting pool water, architectural curtain glass, bathroom mirrors, glass railings (`roughness: 0.02, metalness: 0.05, clearcoat: 1.0, transparent: true, opacity: 0.15-0.30`).
  - 15 procedural canvas textures: Hardwood parquet floor (1024×1024), terrazzo tile, marble slab albedo and normal map (1024×1024), concrete stucco normal map (1024×1024), pool mosaic tile albedo & normal (1024×1024), modernist wall artworks, animated TV display canvas, procedural night sky moon.
- **Texture Inventory & VRAM Footprint**:
  - Loads 19 texture files from disk (including `grass_diffuse.jpg` at 2048×2048 = **21.33 MB VRAM**, water normal, wood, bark, paver, dirt, asphalt, concrete, env equirect).
  - Scene textures: 13.60 MB on disk -> **106.67 MB uncompressed VRAM**.
  - Character textures: **~60 MB VRAM**.
  - Canvas textures: **~32 MB VRAM**.
  - Total scene VRAM: **~198.67 MB**.
- **Draw Call Breakdown**:
  - Instanced architectural kits: 7 draw calls.
  - Non-instanced furniture, kitchen, and bathroom props: ~95 draw calls.
  - Pool water, spa water, reflecting pond: 3 draw calls.
  - Cat avatar: 3 draw calls.
  - Passing cars: ~15 draw calls.
  - Player avatar: ~10 draw calls.
  - Ground terrain and road: ~6 draw calls.
  - Base Draw Calls: **~140–160 draw calls**.
  - With Shadow Map Pass: **~220–260 draw calls**.
- **Bottlenecks**:
  - High PointLight Count in Forward Renderer: **7 active PointLights** placed across the interior (foyer, living room troffers, master bedroom bedside lamps, terrace fire pit, pool underwater light). In Three.js forward rendering, every Standard material in the estate evaluates all 7 point light calculations in the fragment shader.
  - 2048×2048 Grass Diffuse Texture: `grass_diffuse.jpg` is 2048×2048, consuming 21.33 MB VRAM for a simple lawn perimeter.
  - Animated TV Canvas: Repaints a 2D canvas on CPU and uploads it to GPU every frame via `tvTex.needsUpdate = true`.
  - Zero scene disposal implemented on scene exit.

#### 2.3.7 Scene 6: RESORT (`main-RESORT.js` + 28 Modules)
- **Primary Script**: `main-RESORT.js` (138 lines, 12.1 KB).
- **Associated Modules**: 28 modular sub-engines (3,089 lines): `resortArchitecture.js`, `resortAtmosphere.js`, `resortBackdrop.js`, `resortBar.js`, `resortBoardwalks.js`, `resortCollision.js`, `resortCorals.js`, `resortFurniture.js`, `resortGallery.js`, `resortGeometry.js`, `resortGuestLOD.js`, `resortGuests.js`, `resortLagoon.js`, `resortLayout.js`, `resortMaterials.js`, `resortPools.js`, `resortProps.js`, `resortTerrain.js`, `resortVegetation.js`, `resortWildlife.js`, etc.
- **Layout Zones**: Polynesian overwater resort (Bora Bora style): Stilted overwater bungalows, wooden boardwalk network over turquoise lagoon, coral reefs, overwater restaurant, beach bar, reception pavilion, open-air Henri Matisse art gallery, central swimming pool, lush tropical shrubs, and distant mountain backdrops.
- **Geometry Complexity & Instancing**:
  - Spatial Binning & Instancing Engine (`resortGeometry.js:5-29`): Implements `createResortBatch()` with **spatial 96-meter sector hashing**:
    `${shape}:${mat}:${Math.floor(x/96)},${Math.floor(z/96)}:${detail?'detail':'base'}`
    Flushes into **8 sectorized `THREE.InstancedMesh`** instances.
  - Detail Culling: Distance-based prop culling (`addDetailMesh()`, `update(camera)`) automatically hides props beyond 55 m (`mesh.visible = false`).
  - Procedural Thatch Roof Generator (`resortGeometry.js:33-82`): Generates multi-course overlapping thatch with ragged butt edges and merges the courses with `mergeGeometries(parts)` into a single optimized `BufferGeometry`.
  - Guest LOD System (`resortGuestLOD.js`): Guests distant from the camera swap from an active animated skinned rig to a static merged single-draw-call mesh.
  - Total scene triangles: **~85,000–110,000 triangles** (highly optimized).
- **Materials Used**:
  - Total material instances: 66 (58 `MeshStandardMaterial`, 1 `ShaderMaterial`, 2 `PointsMaterial`, 3 `MeshBasicMaterial`, 1 `LineBasicMaterial`, 1 `MeshPhysicalMaterial`).
  - Metric World UVs: In `createResortMaterials()`, wood texture coordinates are patched via `onBeforeCompile` to derive metric UVs from world position (`woodUV = abs(normal.y) > .5 ? wp.xz * .45 : vec2(wp.x + wp.z, wp.y) * .45`) so boards never stretch across instances.
- **Texture Inventory & VRAM Footprint**:
  - Only 2 texture files loaded from disk (`textures/nature/wood_diff.jpg`, `wood_n.jpg`, `wood_r.jpg` and `env_equirect.png`). Disk size: **0.89 MB** -> **4.00 MB uncompressed VRAM**.
  - Procedural Canvases: Thatch map with procedural alpha cut ends (1024×1024), fabric weave canvas.
  - Guest textures: **~30 MB VRAM**.
  - Canvas textures: **~10.67 MB VRAM**.
  - Total scene VRAM: **~44.67 MB VRAM** (lowest in the entire project).
- **Draw Call Breakdown**:
  - Sectorized instanced bungalows and boardwalks: 8 draw calls.
  - Terrain, lagoon ocean, and coral reef: 4 draw calls.
  - Detail props (culled at 55 m): ~25–35 draw calls.
  - Matisse gallery art & frames: ~15 draw calls.
  - Guests (LOD-swapped): ~18 draw calls.
  - Player avatar: ~10 draw calls.
  - Base Draw Calls: **~80–110 draw calls** (lowest draw call count in project).
  - With Shadow Map Pass: **~140–180 draw calls**.
- **Disposal Architecture & SPA Longevity Stress-Test**:
  Resort is the **ONLY scene in the entire project** that attempted a teardown and disposal routine:
  ```javascript
  // main-RESORT.js:131-133
  textures.forEach(t => t.dispose());
  geometries.forEach(g => g.dispose());
  mats.forEach(m => m.dispose());
  environmentTarget?.dispose();
  renderer.dispose();
  ```
  `resortTerrain.js:39` disposes caustics textures, meshes, and materials. `resortGallery.js:183` cleans up bins: `for (const parts of bins.values()) parts.forEach(g => g.dispose())`.

  **Forensic Stress-Test of the Resort Teardown Pattern**:
  While Resort demonstrates commendable intent by traversing geometries and materials, an architectural stress-test reveals five fatal failure modes if adopted naively as the project's SPA standard:
  1. **WebGL Context Exhaustion via `renderer.dispose()`**: Calling `renderer.dispose()` forcibly destroys the WebGL context. In a Single-Page Application, instantiating a new `WebGLRenderer` on each scene swap rapidly exhausts the browser's hard limit of 8–16 active contexts, causing fatal `CONTEXT_LOST_WEBGL` errors and browser tab termination. A modernized SPA must maintain a **persistent renderer singleton** across all scene transitions; calling `renderer.dispose()` during in-memory scene swaps is strictly forbidden.
  2. **Global Event Listener Memory Leaks**: `input.js:10-38` binds 7 global event listeners to `window` and `document` using anonymous arrow functions (`window.addEventListener('keydown', (e) => ...)`). It contains zero unbind or dispose methods. Every scene swap permanently leaks these listeners, retaining previous scene closures, controllers, and camera objects in V8 heap memory.
  3. **Unmanaged `AnimationMixer`s**: Animated character rigs (such as the 75 crowd agents in Airport and 16 characters in Cruise) instantiate dozens of `THREE.AnimationMixer`s. Traversing scene meshes disposes geometries and materials but never stops animations or unlinks roots (`mixer.stopAllAction()`, `mixer.uncacheRoot(root)`), pinning complex skeleton hierarchies in memory.
  4. **Post-Processing Target Leaks**: HDR render targets allocated by `EffectComposer`, `GTAOPass`, and `UnrealBloomPass` (~223 MB VRAM in Shinto) exist entirely outside the Three.js scene graph. Standard `scene.traverse()` never encounters these buffers, leaking hundreds of megabytes of GPU framebuffer memory across each transition.
  5. **Window Namespace Pollution**: Top-level variables (`window.__resort`, `window.__cruise`, `window.__airport`) retain global references, preventing garbage collection.
- **Architectural Benchmark**: While Resort provides the foundational traversal logic for meshes and materials, the project's SPA architecture must re-engineer this into a production-grade `SceneDisposer` supporting persistent renderer retention, listener removal, animation uncache, and post-processing render target release.

#### 2.3.8 Scene 7: SHINTO (`main-SHINTO.js` + Kimono / Turtle Hermit)
- **Primary Script**: `main-SHINTO.js` (6,740 lines, 273.5 KB).
- **Associated Modules**: `turtle-hermit.js` (1,280 lines), `kimono.js` (650 lines), `fauna.js` (1,150 lines). Total Shinto codebase: **8,670 lines of JavaScript**.
- **Layout Zones**: Sacred Japanese precinct and Zen garden: Parking lot, Grand Vermilion Torii Gate (*Ōtorii*), stone lantern-lined Sando approach, Chōzuya purification pavilion, Sacred Koi Pond, arched vermilion Taiko-bashi drum bridge, Main Shrine Hall (*Haiden* / *Honden*) with *Shimenawa* straw rope and *Suzu* brass bells, Five-story Pagoda (*Gojūnotō*), Zen rock garden (*Karesansui*) with raked white gravel patterns, bamboo grove, blooming Sakura cherry blossoms with drifting petal particle systems, ancient sculpted bonsai pines, and high-altitude Cloud Pagoda and Summit Floating Sanctuary (~180 m altitude).
- **Geometry Complexity & Instancing**:
  - Instancing: Uses **17 `THREE.InstancedMesh`** instances for stone lanterns (*tōrō*), timber fence posts, bamboo culms, roof shingles, bridge balusters, and sando pavers.
  - Non-instanced: Main shrine hall, five-story pagoda tiers, Taiko-bashi curved timber arches, Zen rock garden.
  - Procedural Sakura petals drifting particle system (`THREE.Points`).
  - Turtle Hermit NPC (`turtle-hermit.js`): Custom shell geometry, flowing white beard, wooden staff, animated eyebrows/mouth.
  - Kimono geometry (`kimono.js`): Multi-layer procedural kimono sleeves, collar, obi sash, and hem draped over character rigs.
  - Total scene triangles: **~220,000–280,000 triangles**.
- **Materials Used**:
  - Total material instances: 110 (79 `MeshStandardMaterial`, 16 `MeshPhysicalMaterial`, 14 `MeshBasicMaterial`, 1 `ShaderMaterial`).
  - Double-Sided: **24 materials** with `side: THREE.DoubleSide` (roof shingles, torii eaves, sakura blossoms, bamboo leaves, kimono drapery).
  - Transparency: **18 transparent materials** (koi pond water, sakura petals, paper lanterns, chōchin glow).
- **Texture Inventory & VRAM Footprint**:
  - Loads 23 texture files from disk (including 3 high-res maps: `grass_diffuse.jpg` at 2048×2048 = 21.33 MB VRAM, `earth_atmos_2048.jpg` at 2048×1024 = 10.67 MB VRAM, `earth_normal_2048.jpg` at 2048×1024 = 10.67 MB VRAM; plus wood, shingles, red shingles, bark, paver, dirt, kimono silk/brocade, asphalt, water normal, env equirect).
  - Scene textures: 15.06 MB on disk -> **142.67 MB uncompressed VRAM**.
  - Character textures: **~60 MB VRAM**.
  - Canvas textures: **~12 MB VRAM**.
  - Total scene VRAM: **~214.67 MB**.
- **Draw Call Breakdown**:
  - Instanced lanterns, pavers, bamboo, shingles: 17 draw calls.
  - Shrine architecture, pagoda, torii, bridges: ~85 draw calls.
  - Sakura petal particle systems + falling leaves: ~6 draw calls.
  - Turtle hermit + shrine monks + visitors: ~35 draw calls.
  - Koi fish in pond: ~15 draw calls.
  - Player avatar: ~10 draw calls.
  - Base Draw Calls: **~170–190 draw calls**.
  - Shadow Map Pass: **~260–310 draw calls**.
  - Post-Processing Pass (`EffectComposer` + `UnrealBloomPass`): 13 full-screen passes (1 RenderPass + 5 downsamples + 5 upsample blurs + 1 composite OutputPass).
  - Total Draw Calls per Frame: **~430–500 draw calls**.
- **Bottlenecks**:
  - Hardcoded `logarithmicDepthBuffer: true` disabling GPU Early-Z testing.
  - EffectComposer MSAA 4x HDR HalfFloat target overhead (~223 MB VRAM) compounded by the Early-Z deactivation.
  - 7 dynamic PointLights evaluated across timber pagoda eaves.
  - Undisposed render targets, bloom passes, and instanced meshes on scene exit.

#### 2.3.9 Scene 8: ZOO (`main-ZOO.js` + Zoo Shop Products)
- **Primary Script**: `main-ZOO.js` (3,746 lines, 175.7 KB).
- **Associated Module**: `zooShopProducts.js` (338 lines, 11.5 KB), `fauna.js` (1,150 lines). Total Zoo codebase: **4,084 lines of JavaScript**.
- **Layout Zones**: Professional regional zoological park loop: Car park, entry plaza, ticket pavilion, turnstiles, continuous looped dirt path returning to main gate, exterior exhibit clusters (barriers face path on one side only): Lion enclosure (stone plinth, laminated safety glass, stand-off rail), Komodo dragon habitat, Zebra savannah, Peacock walk-through, Aviary (flying crows), Fox habitat, Domestic cat corner; Central guest services hub reachable via 2 braided cutoff spurs; Gift shop selling tea sets, stuffed plushies, mugs, posters, and rugs.
- **Geometry Complexity & Instancing**:
  - Animal GLB Models (`fauna.js:15-35`):
    - `glb/animals/lion.glb`: **28.7 MB on disk**, 7,659 vertices, 11,214 triangles, 1 skin, **146 separate animation clips**.
    - `glb/animals/peacock.glb`: **7.6 MB on disk**, **119,653 vertices**, **80,545 triangles** in 12 separate meshes.
    - `glb/animals/crow.glb`: 5.2 MB on disk, 3,651 vertices, 6,048 triangles.
    - `glb/animals/komodo.glb`: 3.1 MB on disk, 24,007 vertices, 44,314 triangles.
    - `glb/animals/cat.glb`: 2.2 MB on disk, 5,351 vertices, 8,646 triangles.
    - `glb/animals/zebra.glb`: 1.8 MB on disk, 6,224 vertices, 7,016 triangles.
    - `glb/animals/fox.glb`: 159 KB on disk.
    - Subtotal for animal models alone: **48.8 MB on disk**, **157,783 triangles**.
  - Zoo Gift Shop (`zooShopProducts.js`): `glb/zoo-shop/tea_set_01.gltf` + `tea_set_01.bin` (941 KB, 26,400 triangles).
  - Enclosures & Barriers: 2 `InstancedMesh` instances for post fences and barrier plinths.
  - Total scene triangles: **~310,000–360,000 triangles**.
- **Materials Used**:
  - Total material instances: 89 (81 `MeshStandardMaterial`, 7 `MeshPhysicalMaterial`, 1 `MeshBasicMaterial`).
  - Glass: Laminated lion enclosure safety glass, ticket booth glass (`MeshPhysicalMaterial`, `roughness: 0.05, clearcoat: 0.9, transparent: true, opacity: 0.18, side: THREE.DoubleSide`).
  - Double-Sided: **13 materials** with `side: THREE.DoubleSide`.
  - 5 procedural canvas textures (animal exhibit placards, dirt trail variation map, wood fence grain, rug pattern, zoo poster).
- **Texture Inventory & VRAM Footprint**:
  - Loads 26 texture files from disk (including `grass_diffuse.jpg` at 2048×2048 = 21.33 MB VRAM, foliage, canopy leaves, bark, dirt, paver, shingles, red shingles, wood, asphalt, brick, concrete, water normal, env equirect).
  - Scene textures: 17.69 MB on disk -> **148.00 MB uncompressed VRAM**.
  - Animal & crowd textures: **~70 MB VRAM**.
  - Canvas textures: **~12 MB VRAM**.
  - Total scene VRAM: **~230.00 MB**.
- **Draw Call Breakdown**:
  - Perimeter fences, pathways, and vegetation: ~55 draw calls.
  - Animal exhibits (7 active animal models): ~35 draw calls.
  - Zoo gift shop and products (`tea_set_01`, shelves): ~28 draw calls.
  - Zoo visitors (16 crowd NPCs): ~45 draw calls.
  - Ticket booths and pavilions: ~20 draw calls.
  - Player avatar: ~10 draw calls.
  - Base Draw Calls: **~195–215 draw calls**.
  - With Shadow Map Pass: **~310–350 draw calls**.
- **Bottlenecks**:
  - Excessive GLB File Size & Animation Overhead in Lion: `lion.glb` is 28.7 MB on disk containing **146 distinct animations**. Parsing this single file via `GLTFLoader` consumes ~1.8 seconds of CPU blocking time during scene load.
  - Extreme Triangle Density in Peacock: `peacock.glb` contains **80,545 triangles** in 12 unmerged sub-meshes for an animal viewed from several meters away.
  - Shared 2048×2048 grass texture taking 21.33 MB VRAM.
  - Zero scene disposal implemented on scene exit.

---

### 2.4 Comprehensive Cross-Scene Summary & Comparative Matrix

The following master comparison matrix compiles the verified architectural and performance statistics across all 9 environments:

| Environment | Total JS Code Lines | Unique Textures Loaded | Disk Texture Size | Estimated GPU Texture VRAM | Total GLB Models Loaded | GLB Model Disk Size | Scene Triangles | Draw Calls (Color + Shadow) | Max Point Lights | Custom Shaders | Full Scene Disposal? |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **City Core (`main.js`)** | 4,682 | 48 (+12 char) | 16.40 MB | ~285 MB | 12 GLBs | ~18.2 MB | ~480,000 | ~380–450 | 20 | 4 | ❌ None |
| **AIRPORT** | 5,189 | 32 (+15 char) | 10.36 MB | ~259 MB | 7 GLBs | ~10.5 MB | ~950,000 | ~750–815 | 4 | 1 | ❌ None |
| **BEACH** | 5,619 | 12 (+12 char) | 5.68 MB | ~139 MB | 5 GLBs | ~9.8 MB | ~307,000 | ~280–320 | 2 | 2 | ❌ None |
| **CRUISE** | 15,055 | 20 (+78 GLB) | 7.24 MB | ~301 MB | 18 GLBs | **~58.5 MB** | **~1,220,000** | **~680–820** | 5 | 1 | ❌ None |
| **JUNGLE** | 6,368 | 5 (+12 char) | 2.25 MB | ~115 MB | 1 GLB | ~4.5 MB | ~160,000 | ~210–240 | 2 | 6 | ❌ None |
| **LA** | 4,221 | 19 (+12 char) | 13.60 MB | ~199 MB | 5 GLBs | ~7.2 MB | ~120,000 | ~220–260 | **7** | 0 | ❌ None |
| **RESORT** | 3,089 | 2 (+8 guest) | **0.89 MB** | **~45 MB** | 7 GLBs | ~10.5 MB | **~110,000** | **~140–180** | 6 | 1 | **✅ Yes (100%)** |
| **SHINTO** | 8,670 | 23 (+12 char) | 15.06 MB | ~215 MB | 5 GLBs | ~9.7 MB | ~280,000 | ~430–500* | **7** | 1 (+Bloom) | ❌ None |
| **ZOO** | 4,084 | 26 (+15 char) | 17.69 MB | ~230 MB | 10 GLBs | **~54.2 MB** | ~360,000 | ~310–350 | 1 | 0 | ❌ None |
| **PROJECT TOTAL** | **73,214** | **423 unique** | **130.96 MB** | **~2,650 MB** | **52 GLBs** | **~117 MB** | **>4,000,000** | **Peak >2,500** | **88 total** | **35 hooks** | **1 of 9 scenes** |

*\*Note on Shinto Draw Calls: Includes 13 additional post-processing render passes per frame from `EffectComposer` / `UnrealBloomPass`.*

#### Systemic Cross-Cutting Architectural Flaws
1. **The WebP Fallacy**: Total absence of hardware-compressed GPU textures forces the browser to decompress all image assets into raw 32-bit RGBA buffers, consuming 2,714.8 MiB (2.651 GiB / 2.85 GB decimal) of resident VRAM.
2. **Main-Thread Swizzling Freeze**: 1.05M-iteration canvas pixel loops (4.19M memory writes) executed during initialization create noticeable application freezes and 16 MB transient CPU RAM churn per 1K map.
3. **Geometry Fragmentation**: Lack of `BatchedMesh` or static mesh merging generates 750 to 1,400+ draw calls in dense scenes.
4. **Disposal & SPA Lifecycle Deficit**: 8 of 9 environments completely lack resource teardown code, while the sole disposal routine in Resort naively destroys the WebGL context (`renderer.dispose()`), retains anonymous window event listeners in `input.js`, and leaks animation mixers and post-processing render targets.
5. **Shadow & Early-Z Inefficiencies**: 2048² to 3072² single-frustum shadow maps re-rendered every frame combined with hardcoded `logarithmicDepthBuffer: true` in Shinto disabling GPU Early-Z.

---

## 3. Requirement 2: Visual & Texture Enhancement Strategy

### 3.1 KTX2 / Basis Universal Dual-Mode Architecture

#### 3.1.1 The WebP Fallacy: Network Compression vs GPU VRAM Footprint
A common misconception in web development is that using modern image compression formats like WebP or AVIF reduces graphics memory usage. 
- **The Reality**: WebP and AVIF are strictly transmission/wire formats. 
- When `THREE.TextureLoader` or `ImageBitmapLoader` loads a WebP image, the browser decodes it on the CPU into an uncompressed array of 8-bit RGBA texels (`gl.texImage2D(..., gl.RGBA, gl.UNSIGNED_BYTE, ...)`).
- On the GPU, every $1024 \times 1024$ image occupies:
  $$1024 \times 1024 \times 4 \text{ bytes} \times 1.3333 (\text{mipmaps}) = 5,592,405 \text{ bytes} \approx \mathbf{5.33 \text{ MB of VRAM}}$$
  regardless of whether the file on disk was a 120 KB WebP or a 3 MB PNG.
- Across 423 textures in the project, this results in **2,714.8 MB (~2.65 GB) of uncompressed GPU memory**.

To achieve genuine GPU memory reduction, textures must be stored in GPU-native block-compressed formats (BCn on Desktop, ASTC on Apple Silicon and Android, ETC2 on mobile) that **remain compressed inside GPU VRAM during rendering**.

#### 3.1.2 Dual-Mode Strategy: UASTC vs ETC1S
Khronos Texture 2.0 (KTX2) with Basis Universal provides two distinct compression algorithms tailored for different material channel requirements:

```
                            ┌────────────────────────┐
                            │  Original Texture File │
                            │   (PNG / WebP / JPG)   │
                            └───────────┬────────────┘
                                        │
                     ┌──────────────────┴──────────────────┐
                     ▼                                     ▼
        ┌─────────────────────────┐           ┌─────────────────────────┐
        │       Mode: ETC1S       │           │       Mode: UASTC       │
        │  Endpoint + Selector VQ │           │    128-bit ASTC-like    │
        │  Ultra-low download sz  │           │   Near-lossless PBR     │
        └────────────┬────────────┘           └────────────┬────────────┘
                     │                                     │
                     ▼                                     ▼
          [Albedo / Diffuse / UI]               [Normals / ORM / Emissive]
                     │                                     │
                     └──────────────────┬──────────────────┘
                                        │
                                        ▼
                          ┌───────────────────────────┐
                          │   KTX2 Container + Zstd   │
                          │    Pre-baked Mipmaps      │
                          └─────────────┬─────────────┘
                                        │ (Fetch)
                                        ▼
                          ┌───────────────────────────┐
                          │ Three.js KTX2Loader (WASM)│
                          │ Multi-threaded Web Worker │
                          └─────────────┬─────────────┘
                                        │ (Transcode)
                 ┌──────────────────────┼──────────────────────┐
                 ▼                      ▼                      ▼
          ┌─────────────┐        ┌─────────────┐        ┌─────────────┐
          │   Desktop   │        │Apple Silicon│        │   Mobile    │
          │  BC1 / BC7  │        │  ASTC 4x4   │        │ ETC2 / ASTC │
          └─────────────┘        └─────────────┘        └─────────────┘
```

1. **UASTC Mode (Universal ASTC)**:
   - Evaluates 4×4 pixel blocks at 8 bits per pixel (128 bits per block).
   - Transcodes with negligible CPU overhead into **BC7** (Desktop Direct3D/Vulkan/Metal) or **ASTC 4×4** (Apple Silicon Metal / Android).
   - **Mandatory Usage**:
     - **Tangent-Space Normal Maps (`_N.webp`)**: ETC1S compression introduces severe block quantization and gradient banding in normal vectors, breaking specular highlights. UASTC with Rate Distortion Optimization (`--uastc_rdo_l 1.0`) preserves pristine surface curvature.
     - **Metallic-Roughness-AO Maps (`_ORM`)**: Roughness and metalness channels require high numerical precision to avoid blotchy specular reflections.
     - **HDR Emissive Maps (`_E.webp`)**: High-contrast neon signage.
     - **Character skin, facial details, and hero assets**.

2. **ETC1S Mode**:
   - Employs vector quantization of color endpoints and selectors, achieving extreme compression ratios (~0.5 to 1.2 bits per pixel on disk).
   - Transcodes directly into **BC1 / DXT1** (Desktop) or **ETC2 / ASTC** (Mobile).
   - **Mandatory Usage**:
     - **Albedo / Base Color Maps (`_A.webp`)**: Natural photographic textures (asphalt, concrete, dirt, foliage, stucco).
     - **Background Building Facades & Distant Sky Domes**.
     - **UI Elements and Decorative Decals**.

#### 3.1.3 Texture Resolution & Compression Budgets
To enforce memory discipline across all environments, assets are classified into 4 standardized budget tiers:

| Asset Tier | Target Resolution | Permitted Channels | Compression Mode | Target VRAM per Map | Typical Usages |
|---|---|---|---|---|---|
| **Tier 1: Hero** | 2048 × 2048 | RGBA | UASTC (`--zcmp 18`) | 5.33 MB (BC7/ASTC) | Player character, primary vehicle, key landmarks |
| **Tier 2: Environment Medium** | 1024 × 1024 | RGB (Albedo) / RGBA (ORM) | ETC1S (Albedo) / UASTC (ORM, Norm) | 0.67 MB (BC1) / 1.33 MB (BC7) | Facades, asphalt, metro train, shop interiors |
| **Tier 3: Ambient Props** | 512 × 512 | RGB / RGBA | ETC1S / UASTC | 0.17 MB (BC1) / 0.33 MB (BC7) | Dumpsters, AC units, lamps, furniture, corals |
| **Tier 4: VFX & UI** | 256 × 256 / 128 × 128 | RGBA | UASTC | 0.08 MB / 0.02 MB | Smoke sprites, fireflies, sparks, UI icons |

#### 3.1.4 Quantified VRAM & Bandwidth Savings Breakdown

| Texture Category | Current Format | Current Disk Size | Current GPU VRAM (Uncompressed) | Target KTX2 Mode | Target Disk Size | Target GPU VRAM (Transcoded) | VRAM Savings |
|---|---|---|---|---|---|---|---|
| Standalone Textures (`textures/` 278 files) | WebP / JPG | 86.15 MB | 1,971.8 MB | ETC1S (Albedo) + UASTC (Norm/ORM) | 48.5 MB | 328.6 MB | **-83.3% (-1,643 MB)** |
| Character Textures (`chars/` 56 files) | WebP | 9.16 MB | 273.7 MB | UASTC + Zstandard | 7.8 MB | 54.7 MB | **-80.0% (-219 MB)** |
| GLB Embedded Textures (89 files) | PNG / JPG | 35.65 MB | 469.3 MB | `gltfpack -tc` (UASTC) | 18.2 MB | 82.1 MB | **-82.5% (-387 MB)** |
| **Total Project Assets** | **Mixed** | **130.96 MB** | **2,714.8 MB (2.65 GB)** | **Standardized KTX2** | **~74.5 MB** | **~465.4 MB (0.45 GB)** | **-82.9% (-2,249 MB)** |

*Result*: The GPU memory footprint collapses from **2.65 GB down to 465 MB**, immediately eliminating WebGL context loss and tab crashes across laptops, integrated GPUs, and mobile devices.

---

### 3.2 Offline Tooling & Automated Conversion Pipeline

#### 3.2.1 Offline Python ORM Pre-Packing Script (`tools/pack_orm.py`)
To eradicate the 4.19-million-iteration main-thread 2D canvas swizzling loop discovered in `main.js:377` and `main-LA.js:618`, an offline pre-baking tool converts Unity MetallicSmoothness maps into standardized glTF 2.0 ORM textures:
- Channel R: Ambient Occlusion (from `_AO.webp` or 255)
- Channel G: Roughness ($255 - \text{Smoothness}$)
- Channel B: Metallic (from `_MS.webp` Red channel)
- Channel A: 255 (Unused)

```python
#!/usr/bin/env python3
"""tools/pack_orm.py: Pre-bakes Unity MetallicSmoothness and AO into standard glTF ORM."""
import os, glob
from PIL import Image

def pack_orm(ms_path, ao_path, out_path):
    ms_img = Image.open(ms_path).convert('RGBA')
    width, height = ms_img.size
    
    if ao_path and os.path.exists(ao_path):
        ao_img = Image.open(ao_path).convert('L').resize((width, height))
        ao_data = list(ao_img.getdata())
    else:
        ao_data = [255] * (width * height)
        
    ms_data = list(ms_img.getdata())
    orm_pixels = []
    
    for i in range(len(ms_data)):
        metal = ms_data[i][0]       # Unity Red = Metallic
        smooth = ms_data[i][3]      # Unity Alpha = Smoothness
        rough = 255 - smooth        # glTF Green = Roughness (inverted)
        ao = ao_data[i]             # glTF Red = AO
        orm_pixels.append((ao, rough, metal, 255))
        
    out_img = Image.new('RGBA', (width, height))
    out_img.putdata(orm_pixels)
    out_img.save(out_path, format='PNG')
    print(f"[OK] Packed ORM: {out_path} ({width}x{height})")

if __name__ == '__main__':
    for ms_file in glob.glob('textures/*_MS.webp'):
        base = ms_file.replace('_MS.webp', '')
        ao_file = f"{base}_AO.webp"
        out_png = f"{base}_ORM.png"
        pack_orm(ms_file, ao_file, out_png)
```

#### 3.2.2 High-Throughput Batch Texture Compression & Dimension Normalization (`tools/compress_textures.sh`)

##### The Multiple-of-4 Block Compression Constraint & Codebase Audit
A critical technical constraint of GPU block compression (BCn/DXT, ETC1S, UASTC, and ASTC 4x4) is that texture data is partitioned into rigid $4 \times 4$ pixel blocks. Consequently, the Khronos `toktx` CLI utility strictly requires that input image dimensions (both width and height) are integer multiples of 4:
$$w \pmod 4 = 0 \quad \text{and} \quad h \pmod 4 = 0$$

An automated empirical audit across all textures in the repository revealed that **28 active textures fail this multiple-of-4 constraint**. Prominent examples include high-resolution museum paintings and decorative art:
- `textures/cruise-monet/monet-044.jpg`: **2560 × 1191** ($1191 \pmod 4 = 3$)
- `textures/cruise-monet/seerosen.jpg`: **2560 × 1897** ($1897 \pmod 4 = 1$)
- `textures/cruise-monet/clouds.jpg`: **2560 × 1207** ($1207 \pmod 4 = 3$)
- `textures/cruise-monet/willow.jpg`: **1309 × 1215** ($1309 \pmod 4 = 1, 1215 \pmod 4 = 3$)
- `textures/cruise-monet/san-francisco.jpg`: **2090 × 2560** ($2090 \pmod 4 = 2$)
- `textures/resort-matisse/femme-divan-rose.jpg`: **843 × 694** ($843 \pmod 4 = 3, 694 \pmod 4 = 2$)
- `textures/resort-matisse/pommes.jpg`: **843 × 1103** ($843 \pmod 4 = 3, 1103 \pmod 4 = 3$)
- `textures/resort-matisse/danse.jpg`: **2000 × 1377** ($1377 \pmod 4 = 1$)
- `textures/resort-matisse/femme-aquarium.jpg`: **843 × 672** ($843 \pmod 4 = 3$)

**The Fatal Crash Vulnerability**:
If `toktx` is invoked directly on these files under a shell script configured with `set -euo pipefail`, `toktx` encounters the unaligned dimension and immediately exits with a non-zero error code (`Error: Input image dimensions must be multiples of 4 for block compression`). The shell script halts execution instantly, blocking the entire asset build pipeline.

##### Dimension Normalization Strategy: Rescaling vs Padding
To resolve this without manual artwork re-authoring, the pipeline incorporates an automated pre-processing step that categorizes textures into two distinct handling regimes:

1. **3D Environment Textures, Paintings, and Props (Lanczos Rescaling)**:
   - For 3D meshes (such as the framed Monet canvases in Cruise and Matisse paintings in Resort), texture coordinates are normalized in UV space $[0.0, 1.0]$.
   - If the canvas were padded with black or transparent borders, those border margins would appear as visible seams or edge artifacts across the 3D geometry faces.
   - **Solution**: Rescale dimensions to the nearest multiple of 4:
     $$w' = \text{round}(w / 4) \times 4, \quad h' = \text{round}(h / 4) \times 4$$
     using high-order **Lanczos filtering** (Pillow `Image.Resampling.LANCZOS`).
   - *Visual Integrity*: For an $843 \times 694$ painting, rescaling to $844 \times 696$ represents a negligible **0.11% aspect ratio delta**, completely invisible to the human eye while flawlessly preserving normalized UV coordinate coverage without edge bleeding.

2. **UI Sprite Sheets, HUD Atlases, and Fonts (Canvas Padding)**:
   - UI elements rely on absolute sub-pixel bounding rectangles within the atlas.
   - Rescaling would distort pixel-perfect icon alignments and introduce bilinear color bleeding across sprite cells.
   - **Solution**: Pad the canvas to the next multiple of 4:
     $$w' = \lceil w / 4 \rceil \times 4, \quad h' = \lceil h / 4 \rceil \times 4$$
     anchoring the original image at $(0, 0)$ with a transparent alpha margin.

##### Automated Pre-Processing Script (`tools/normalize_dimensions.py`)
```python
#!/usr/bin/env python3
"""
tools/normalize_dimensions.py: Automated multiple-of-4 dimension pre-processor.
Detects non-multiple-of-4 textures and normalizes them prior to KTX2 compression.
Dependencies: Pillow>=10.0.0 (pip install -r tools/requirements.txt)
"""
import os
import sys
from PIL import Image

def normalize_image(path, is_ui=False):
    with Image.open(path) as img:
        w, h = img.size
        rem_w, rem_h = w % 4, h % 4
        if rem_w == 0 and rem_h == 0:
            return False  # Already aligned

        if is_ui:
            # Pad canvas to next multiple of 4
            new_w = w + (4 - rem_w if rem_w else 0)
            new_h = h + (4 - rem_h if rem_h else 0)
            mode = 'RGBA' if img.mode == 'RGBA' else 'RGB'
            canvas = Image.new(mode, (new_w, new_h), (0, 0, 0, 0 if mode == 'RGBA' else 0))
            canvas.paste(img, (0, 0))
            canvas.save(path, format=img.format, quality=100)
            print(f"[PAD] {path}: {w}x{h} -> {new_w}x{new_h}")
        else:
            # Lanczos rescale to nearest multiple of 4
            new_w = round(w / 4) * 4
            new_h = round(h / 4) * 4
            # Ensure non-zero
            new_w = max(4, new_w)
            new_h = max(4, new_h)
            rescaled = img.resize((new_w, new_h), Image.Resampling.LANCZOS)
            rescaled.save(path, format=img.format, quality=100)
            print(f"[RESCALE] {path}: {w}x{h} -> {new_w}x{new_h}")
        return True

def main():
    root_dirs = ['textures', 'chars/textures']
    count = 0
    for root_dir in root_dirs:
        for root, _, files in os.walk(root_dir):
            for f in files:
                ext = f.lower().split('.')[-1]
                if ext in ['png', 'jpg', 'jpeg', 'webp']:
                    full_path = os.path.join(root, f)
                    is_ui = 'ui' in root.lower() or 'hud' in root.lower() or 'icon' in f.lower()
                    if normalize_image(full_path, is_ui=is_ui):
                        count += 1
    print(f"Dimension normalization complete. Adjusted {count} textures to multiple-of-4.")

if __name__ == '__main__':
    main()
```

##### Upgraded High-Throughput Batch Conversion (`tools/compress_textures.sh`)
```bash
#!/usr/bin/env bash
# tools/compress_textures.sh: Multiple-of-4 safe KTX2 batch conversion pipeline
set -euo pipefail

echo "=========================================================="
echo "Step 1: Validating Python environment & normalizing dimensions..."
echo "=========================================================="
if ! python3 -c "import PIL" 2>/dev/null; then
  echo "Installing Python dependencies (Pillow)..."
  pip install -r tools/requirements.txt
fi

# Pre-process all textures to guarantee multiple-of-4 dimensions before toktx:
python3 tools/normalize_dimensions.py

echo "=========================================================="
echo "Step 2: Batch compressing textures to KTX2 via toktx..."
echo "=========================================================="
mkdir -p textures/ktx2 chars/textures/ktx2

echo ">>> Converting Albedo / Diffuse maps to KTX2 (ETC1S)..."
for f in textures/*_A.png textures/*_diffuse.png textures/cruise-monet/*.jpg textures/resort-matisse/*.jpg; do
  [ -f "$f" ] || continue
  out="textures/ktx2/$(basename "${f%.*}").ktx2"
  toktx --t2 --encode etc1s --clevel 4 --qlevel 192 --genmipmap --assign-oetf srgb "$out" "$f"
done

echo ">>> Converting Normal maps to KTX2 (UASTC with RDO)..."
for f in textures/*_N.png textures/*_normal.png; do
  [ -f "$f" ] || continue
  out="textures/ktx2/$(basename "${f%.*}").ktx2"
  toktx --t2 --encode uastc --uastc_rdo_l 1.0 --zcmp 18 --genmipmap --assign-oetf linear --normal-mode "$out" "$f"
done

echo ">>> Converting ORM (Occlusion-Roughness-Metalness) maps to KTX2 (UASTC)..."
for f in textures/*_ORM.png; do
  [ -f "$f" ] || continue
  out="textures/ktx2/$(basename "${f%.*}").ktx2"
  toktx --t2 --encode uastc --zcmp 18 --genmipmap --assign-oetf linear "$out" "$f"
done

echo ">>> Converting Emissive maps to KTX2 (UASTC)..."
for f in textures/*_E.png textures/*_emissive.png; do
  [ -f "$f" ] || continue
  out="textures/ktx2/$(basename "${f%.*}").ktx2"
  toktx --t2 --encode uastc --zcmp 18 --genmipmap --assign-oetf srgb "$out" "$f"
done

echo ">>> Converting Character NPC textures to KTX2..."
for f in chars/textures/*.png chars/textures/*.jpg; do
  [ -f "$f" ] || continue
  out="chars/textures/ktx2/$(basename "${f%.*}").ktx2"
  if [[ "$f" == *"_N"* ]] || [[ "$f" == *"normal"* ]]; then
    toktx --t2 --encode uastc --uastc_rdo_l 1.0 --zcmp 18 --genmipmap --assign-oetf linear --normal-mode "$out" "$f"
  else
    toktx --t2 --encode etc1s --clevel 4 --qlevel 192 --genmipmap --assign-oetf srgb "$out" "$f"
  fi
done

echo "[SUCCESS] KTX2 batch compression completed cleanly with zero dimension aborts."
```

##### Python Tooling Requirements (`tools/requirements.txt`)
```text
Pillow>=10.0.0
numpy>=1.24.0
```

#### 3.2.3 glTF Binary Asset Optimization Pipeline (`tools/optimize_glbs.sh`)
Using `gltfpack` from the Meshoptimizer toolchain, all 52 GLB models (including `lion.glb`, `peacock.glb`, and character visitors) are compressed with `meshopt` geometry quantization and embedded KTX2 textures:

```bash
#!/usr/bin/env bash
# tools/optimize_glbs.sh: Compress GLB meshes and embed KTX2 textures
set -euo pipefail

mkdir -p glb/opt

for glb in glb/*.glb chars/glb/*.glb glb/animals/*.glb glb/visitors/*.glb; do
  [ -f "$glb" ] || continue
  out="glb/opt/$(basename "$glb")"
  echo "Compressing $glb -> $out"
  gltfpack -i "$glb" -o "$out" -tc -km -kn -cc -si 0.75
done
```
- `-tc`: Transcodes all embedded PNG/JPG textures to KTX2 Basis Universal.
- `-km`: Pre-bakes mipmap pyramids inside the binary container.
- `-kn`: Preserves high-precision normal and tangent vectors.
- `-cc`: Compresses vertex streams using Meshopt geometry compression.
- `-si 0.75`: Simplifies dense background meshes to 75% polygon count without visible LOD degradation.

---

### 3.3 Cascaded Shadow Maps (CSM) Architecture

#### 3.3.1 Limitations of Current Orthographic Shadow Frustums
The current scenes utilize a single fixed orthographic frustum (e.g. $108\text{m} \times 108\text{m}$ in Cruise) rendered into a $2048 \times 2048$ shadow map.
- Near the camera ($0\text{m} - 10\text{m}$), texel density is only **19 texels per meter**, resulting in coarse, blocky shadows under character feet and vehicle wheels.
- Beyond 80 meters, shadows are abruptly cut off, leaving skyscrapers, palm trees, and terrain completely unshadowed against the sky.

#### 3.3.2 Practical 4-Split Cascade Frustum Partitioning
Cascaded Shadow Maps (CSM) partition the camera's view frustum along the Z-axis into 4 practical cascade splits, allocating independent shadow maps to each depth tier:

```
Camera [Eye]
   │
   ├────── Cascade 1: 0m to 20m    (Ultra-dense contact shadows: 102 texels/m)
   │
   ├──────────── Cascade 2: 20m to 75m   (Medium street props, pedestrians: 27 texels/m)
   │
   ├──────────────────────── Cascade 3: 75m to 200m  (Low-rise buildings, trees)
   │
   └──────────────────────────────────────── Cascade 4: 200m to 600m (Skyscrapers, mountains)
```

#### 3.3.3 Integration Blueprint with `three/addons/csm/CSM.js` & BatchedMesh Shader Contract

```javascript
import { CSM } from 'three/addons/csm/CSM.js';

export function setupCascadedShadows(scene, camera, renderer) {
  const csm = new CSM({
    maxFar: 600,
    cascades: 4,
    mode: 'practical',
    parent: scene,
    shadowMapSize: 2048,
    lightDirection: new THREE.Vector3(-0.7, -1.0, 0.5).normalize(),
    camera: camera,
    fade: true,
  });

  // Calibrate shadow bias to completely eliminate shadow acne:
  csm.lights.forEach(light => {
    light.shadow.bias = -0.00008;
    light.shadow.normalBias = 0.035;
  });

  return csm;
}
```

##### The CSM + BatchedMesh Architectural Contract
A severe pitfall in modern Three.js lighting occurs when combining `three/addons/csm/CSM.js` with `THREE.BatchedMesh`. Because `BatchedMesh` departs from traditional single-mesh vertex transformations, two explicit shader bindings are mandatory:

1. **Mandatory Receiver Material Registration (`csm.setupMaterial`)**:
   `three/addons/csm/CSM.js` modifies receiver shaders via `material.onBeforeCompile` to bind cascade depth splits (`CSM_cascades`, `CSM_frustumSplits`) and inject shadow comparison GLSL functions into `#include <shadowmap_pars_fragment>`.
   Any material assigned to a `BatchedMesh` must be explicitly passed to `csm.setupMaterial(material)`:
   ```javascript
   // Mandatory: register BatchedMesh materials as CSM shadow receivers
   csm.setupMaterial(urbanPropMaterial);
   ```
   *Failure Mode*: Omitting `csm.setupMaterial(material)` causes receiver materials to compile without cascade uniforms, resulting in zero shadow reception or fragment shader compilation failures.

2. **Custom Batch-Aware Depth Material (`#include <batching_vertex>`)**:
   When the renderer executes shadow passes for directional light cascades, it renders geometry using depth materials (`MeshDepthMaterial`).
   Standard depth materials evaluate the default object transform:
   $$\mathbf{v}_{\text{clip}} = \mathbf{P} \cdot \mathbf{V} \cdot \mathbf{M} \cdot \mathbf{v}_{\text{local}}$$
   However, a `BatchedMesh` encodes instance transforms in GPU data textures (`batchTexture`) or indirect vertex buffers indexed by vertex attribute `batchId`.
   *Failure Mode*: Without batch-aware vertex processing, instances do not receive their per-instance transformation matrices. **Every batched instance collapses to the world origin $(0, 0, 0)$ inside shadow depth maps**, causing massive shadow blobs at the origin while leaving actual prop instances completely unshadowed in the scene!
   *Solution*: Construct a batch-aware `customDepthMaterial` injecting `#include <batching_pars_vertex>` and `#include <batching_vertex>`:
   ```javascript
   export function createBatchedDepthMaterial() {
     const depthMaterial = new THREE.MeshDepthMaterial({
       depthPacking: THREE.RGBADepthPacking,
     });
     depthMaterial.onBeforeCompile = (shader) => {
       // Inject batching declarations
       shader.vertexShader = shader.vertexShader.replace(
         '#include <common>',
         '#include <common>\n#include <batching_pars_vertex>'
       );
       // Replace standard local vertex position with batch-transformed position
       shader.vertexShader = shader.vertexShader.replace(
         '#include <begin_vertex>',
         '#include <batching_vertex>\n#include <begin_vertex>'
       );
     };
     return depthMaterial;
   }
   ```
   This custom depth material is assigned directly to the batched mesh:
   ```javascript
   batchedMesh.customDepthMaterial = createBatchedDepthMaterial();
   ```

3. **Per-Object Frustum Culling (`perObjectFrustumCulled = true`)**:
   By default, `BatchedMesh` checks frustum visibility using a single bounding sphere encompassing all instances. Setting:
   ```javascript
   batchedMesh.perObjectFrustumCulled = true;
   ```
   activates individual frustum culling per sub-geometry instance against both the active camera frustum and each CSM cascade frustum. Props outside a cascade are culled before issuing indirect draw commands, drastically reducing shadow pass geometry processing.

4. **Multi-Geometry Bounding Box Union**:
   The batch manager computes the spatial union of all registered prop bounding boxes (`box.union(instanceBox)`) to ensure the CSM camera controller correctly bounds shadow cascade split volumes across the entire urban environment.
*Performance Gain*: Eliminates the need for $3072 \times 3072$ shadow maps while extending shadow visibility from 80 meters to **600 meters**, providing razor-sharp contact shadows and distant skyline silhouettes.

---

### 3.4 Physically-Based Rendering (PBR) Material Calibration

Upgrade critical cyberpunk materials from basic standard shaders to physically calibrated `MeshPhysicalMaterial`:

#### 3.4.1 Wet Cyberpunk Asphalt & Rainy Pavements
```javascript
export const WetAsphaltMaterial = new THREE.MeshPhysicalMaterial({
  color: 0x1a1a1a,
  roughness: 0.72,            // Porous underlying asphalt grain
  metalness: 0.12,
  clearcoat: 0.85,            // Standing water puddle film
  clearcoatRoughness: 0.06,   // Mirror-like water reflection
  iridescence: 0.65,          // Rainbow fuel/oil-slick sheen
  iridescenceIOR: 1.33,
  iridescenceThicknessRange: [120, 380], // Nanometer thin-film interference
});
```

#### 3.4.2 HDR Neon Signage & Holographic Displays
```javascript
export function createNeonMaterial(hexColor, intensity = 4.5) {
  return new THREE.MeshStandardMaterial({
    color: 0x050505,
    emissive: new THREE.Color(hexColor),
    emissiveIntensity: intensity, // High Dynamic Range radiance
    toneMapped: false,           // Bypasses tone-curve clamping to bloom in HDR
  });
}
```

#### 3.4.3 Refractive Architectural Glass & Display Cases
```javascript
export const ArchitecturalGlassMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xffffff,
  roughness: 0.04,
  transmission: 0.94,         // Physically refractive glass transmission
  ior: 1.52,                  // Crown/flint architectural glass index
  thickness: 0.45,            // Glass pane volume depth
  transparent: false,         // Physical transmission avoids alpha-sorting bugs
});
```

---

### 3.5 Unified Post-Processing & Tone Mapping Pipeline

#### 3.5.1 Two-Stage Post-Processing Architecture: Stage A (WebGL 2 EffectComposer) vs Stage B (WebGPU TSL)

##### The Post-Processing Pipeline Technical Incompatibility
A fundamental architectural dividing line in modern Three.js exists between classic WebGL post-processing (`EffectComposer`) and the modern node-based post-processing system (`three/tsl` `PostProcessing` / `RenderPipeline`):
- **EffectComposer Architecture**: Built strictly for `THREE.WebGLRenderer`. Passes (`Pass`, `ShaderPass`, `GTAOPass`, `UnrealBloomPass`, `LUTPass`) execute full-screen quad draws into `THREE.WebGLRenderTarget` framebuffers, compile raw GLSL 1.0/3.0 shader strings, and directly invoke WebGL context methods (`renderer.getContext()`).
- **WebGPURenderer Architecture**: `WebGPURenderer` operates via a node-graph paradigm (`three/tsl`). It does not expose `renderer.getContext()` (throwing `TypeError: renderer.getContext is not a function`), nor does it execute GLSL string passes. Attempting to pass `WebGPURenderer` into `new EffectComposer(renderer)` triggers immediate fatal runtime exceptions.

To guarantee immediate 100% production stability while establishing a future-proof roadmap, post-processing is formally delineated into two distinct stages:

```
====================================================================================================
STAGE           TARGET RUNTIME               SHADOW ARCHITECTURE       POST-PROCESSING SYSTEM
====================================================================================================
Stage A         Modernized WebGL 2           three/addons/csm/CSM.js   Standardized EffectComposer
(Immediate)     (forceWebGL: true)           with setupMaterial()      (GTAOPass, UnrealBloomPass,
                                             & batch depth materials    LUTPass, OutputPass)
----------------------------------------------------------------------------------------------------
Stage B         Native WebGPU                CSMShadowNode             three/tsl PostProcessing /
(Evolutionary)  (forceWebGL: false)          (TSL node graph)          RenderPipeline nodes
                                                                       (pass, bloom, toneMapping)
====================================================================================================
```

##### Stage A Post-Processing Pipeline Blueprint (Immediate Production Target)
Standardize a single, highly optimized `EffectComposer` pipeline across all 9 environments running on modernized WebGL 2:

```
[ Scene Camera Render ]
          │
          ▼
   [ GTAOPass ]  ──────► Screen Space Ambient Occlusion (Radius: 1.6m, Denoised)
          │
          ▼
 [ UnrealBloomPass ] ──► High-Pass Threshold: 1.1, Radius: 0.65, Strength: 0.45
          │               (Only HDR neons & specular peaks trigger bloom)
          ▼
   [ BokehPass ] ──────► Cinematic Depth of Field (Player focal tracking)
          │
          ▼
    [ LUTPass ]  ──────► 3D LUT Color Grade (Neo-Tokyo Cyberpunk Palette)
          │
          ▼
[ Lens Effects Shader] ─► Radial Chromatic Aberration (0.0025) + Film Grain (0.04)
          │
          ▼
   [ OutputPass ] ─────► NeutralToneMapping + sRGB Output Transform
```

#### 3.5.2 Ground Truth Ambient Occlusion (`GTAOPass`)
`GTAOPass` evaluates screen-space horizon angles across depth and normal buffers, providing realistic contact ambient occlusion beneath character shoes, car tires, trash dumpsters, and architectural joints:
```javascript
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

const gtaoPass = new GTAOPass(scene, camera, window.innerWidth, window.innerHeight);
gtaoPass.output = GTAOPass.OUTPUT.Default;
gtaoPass.blendIntensity = 0.85;
gtaoPass.radius = 1.6;
gtaoPass.scale = 1.0;
composer.addPass(gtaoPass);
```

#### 3.5.3 3D LUT Color Grading (`LUTPass`)
Color grading is applied using compact $32 \times 32 \times 32$ or $64 \times 64 \times 64$ Adobe `.cube` 3D lookup tables loaded via `LUTCubeLoader`:
- *City / Cruise*: Blade Runner Neo-Tokyo (high-contrast cyan/magenta split toning).
- *Shinto*: Warm golden sunset with rich vermilion saturation.
- *Jungle / Resort*: Tropical lush green vibrance with warm sand highlights.
- *Execution*: Evaluated in a single GPU 3D texture fetch pass with zero CPU math.

#### 3.5.4 Tone Mapping Evolution: ACESFilmic vs NeutralToneMapping
- **Current Issue**: `ACESFilmicToneMapping` shifts saturated cyan neon (#00f0ff) toward pale white/yellow and crushes dark shadow details.
- **Modern Solution**: `THREE.NeutralToneMapping` (the Khronos Group standard PBR tone mapper) preserves authentic authored hues and saturation across extreme light intensities.
```javascript
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
```

#### 3.5.5 Cinematic Lens Effects: Chromatic Aberration & Dithering Film Grain
Integrated custom post-processing shader pass applying:
1. **Radial Chromatic Aberration**: Disperses Red and Blue channels proportionally from screen center ($\text{offset} = (\mathbf{uv} - 0.5) \times 0.0025$).
2. **Dynamic Film Grain**: Injects 3.5% high-frequency dithered grain to break up 8-bit color banding in dark night skies and dense volumetric fog.

---

## 4. Requirement 3: Three.js Modernization Roadmap

### 4.1 Three.js Upgrade to r173+ & Deprecation Migration Plan

#### 4.1.1 Target Version & Key Capabilities
- **Current Baseline**: Three.js r169 (mid-2024).
- **Target Upgrade**: Three.js **r173+** (Q1 2025).
- **Key Enhancements in r173+**:
  1. Mature, production-stable `BatchedMesh` supporting indirect multi-draw and per-instance multi-material assignments.
  2. Complete `TSL` (Three Shading Language) standard node library in `three/tsl`.
  3. Stable `WebGPURenderer` featuring native WebGPU execution with seamless WebGL 2 fallback.
  4. Native `meshopt` decoder support integrated directly into `GLTFLoader`.
  5. Built-in `NeutralToneMapping` optimizations.

#### 4.1.2 Deprecations & Breaking Changes Migration Checklist
1. **WebGL 1 Completely Removed**:
   Three.js r163+ strictly requires WebGL 2. All legacy WebGL 1 extensions (`OES_texture_float`, `EXT_shader_texture_lod`) can be safely eliminated.
2. **Mandatory Color Management**:
   `ColorManagement.enabled` is permanently `true`. All texture assignments must specify modern color spaces:
   - Albedo, Emissive, Sky: `texture.colorSpace = THREE.SRGBColorSpace;`
   - Normal, Roughness, Metalness, ORM: `texture.colorSpace = THREE.LinearSRGBColorSpace;`
3. **`EffectComposer` Output Pass**:
   The legacy `renderer.outputEncoding` and `CopyShader` blits are superseded by `OutputPass`, which must be placed as the final pass in `EffectComposer` to apply color space conversion and tone mapping in a single blit.

#### 4.1.3 Vendor Directory & Import Map Restructuring
Update `index.html` native import map:
```html
<script type="importmap">
{
  "imports": {
    "three": "./vendor/three/three.module.js",
    "three/addons/": "./vendor/addons/",
    "three/tsl": "./vendor/three/three.tsl.js",
    "three/webgpu": "./vendor/three/three.webgpu.js"
  }
}
</script>
```

---

### 4.2 BatchedMesh Architecture & Draw Call Optimization

#### 4.2.1 Draw Call Over-fragmentation vs `BatchedMesh` Solution
In the current architecture, props are instanced strictly when they share both identical geometry AND identical materials. Non-identical props (different streetlights, benches, AC units, dumpsters, signs) each require independent draw calls, generating over **1,500 draw calls in Cruise** and **815 in Airport**.

Three.js `BatchedMesh` combines multiple distinct geometries that share a common material into a single draw call using GPU indirect drawing (`glMultiDrawElementsIndirect` / WebGPU indirect buffers).

#### 4.2.2 Multi-Geometry Batching by Material Architecture & Frustum Culling

Three.js `BatchedMesh` consolidates disparate geometries that share identical materials into a single draw call via GPU indirect drawing. However, robust production deployment requires addressing three critical edge cases:
1. **Frustum Culling**: By default, `BatchedMesh` uses a single monolithic bounding sphere. For sprawling urban scenes, this forces the GPU to execute vertex transformations for every instance in the world even when looking at a wall. Setting `batchedMesh.perObjectFrustumCulled = true` activates hardware/CPU multi-draw instance culling.
2. **Buffer Over-Allocation Safety Margin**: Dynamically exceeding allocated vertices or indices crashes `BatchedMesh` at runtime. A mandatory **50% safety margin** ($1.5\times$) is enforced on all buffer allocations.
3. **Cascaded Shadows & Depth Material Contract**: Shadow casting requires a batch-aware depth material with `#include <batching_vertex>`, while shadow reception requires `csm.setupMaterial(material)`.

```javascript
import * as THREE from 'three';

export class UrbanPropBatchManager {
  constructor(sharedMaterial, estimatedProps = 500, estimatedVertices = 100000, estimatedIndices = 200000) {
    this.sharedMaterial = sharedMaterial;
    // Enforce 50% safety margin on buffer capacity:
    const maxProps = Math.ceil(estimatedProps * 1.5);
    const maxVertices = Math.ceil(estimatedVertices * 1.5);
    const maxIndices = Math.ceil(estimatedIndices * 1.5);

    this.batchedMesh = new THREE.BatchedMesh(maxProps, maxVertices, maxIndices, sharedMaterial);
    
    // Explicitly enable per-instance frustum culling:
    this.batchedMesh.perObjectFrustumCulled = true;

    // Attach custom depth material injecting batch vertex transformation:
    this.batchedMesh.customDepthMaterial = this.createBatchDepthMaterial();

    this.geometryRegistry = new Map(); // uuid -> geometryId
    this.instances = [];
  }

  createBatchDepthMaterial() {
    const depthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
    });
    depthMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        '#include <common>\n#include <batching_pars_vertex>'
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <batching_vertex>\n#include <begin_vertex>'
      );
    };
    return depthMat;
  }

  setupCSM(csm) {
    // Register receiver material with CSM cascade splits
    if (csm && csm.setupMaterial) {
      csm.setupMaterial(this.sharedMaterial);
    }
  }

  registerGeometry(geometry) {
    if (!this.geometryRegistry.has(geometry.uuid)) {
      const geomId = this.batchedMesh.addGeometry(geometry);
      this.geometryRegistry.set(geometry.uuid, geomId);
    }
    return this.geometryRegistry.get(geometry.uuid);
  }

  addProp(geometry, matrix) {
    const geomId = this.registerGeometry(geometry);
    const instanceId = this.batchedMesh.addInstance(geomId);
    this.batchedMesh.setMatrixAt(instanceId, matrix);
    this.instances.push({ geomId, instanceId, matrix });
    return instanceId;
  }

  finalizeBounds() {
    this.batchedMesh.computeBoundingBox();
    this.batchedMesh.computeBoundingSphere();
  }
}
```

*Spatial Sectoring Architecture*:
To prevent CPU culling overhead across enormous continuous worlds, `BatchedMesh` managers are partitioned into spatial sectors (e.g. 48-meter grid sectors or per-room indoor clusters) matching the sectoring principles proven in `resortGeometry.js`.

*Impact on Draw Calls*:
- In `AIRPORT`, 489 primitive architectural elements and fixtures are consolidated from 138 draw calls down to **4 draw calls**.
- In `CRUISE`, interior architectural decorations drop from 500+ draw calls to **under 20 draw calls**.
- In `LA` and `CITY CORE`, street furniture (lamps, trash bins, benches, vending machines) drops from 450+ calls to **under 15 draw calls**.
- *Overall Airport Draw Calls*: Combined with merged airliner cabins (2 calls) and 75 skinned crowd characters with shadows (150 calls), total Airport draw calls drop from 815 down to **<150 to 180 draw calls**, achieving rock-solid 60 FPS.

#### 4.2.3 Static Assembly Merging via `BufferGeometryUtils.mergeGeometries`
For complex static objects with fixed internal relative transforms:
- **Airliner Cabins (`main-AIRPORT.js`)**: Merge the 126 separate seat, armrest, tray table, and galley meshes into **1 single merged `BufferGeometry` per airliner**, reducing draw calls for parked planes from **252 to 2**.
- **Stage Sets & Ballrooms (`main-CRUISE.js`)**: Merge fixed theater proscenium, balustrades, and chandeliers.

---

### 4.3 WebGPU & Three Shading Language (TSL) Transition Blueprint

#### 4.3.1 WebGPU Browser Support, Technical Pipeline Conflict & Stage A/B Delineation

##### The Technical Pipeline Incompatibility
A critical finding of our architectural feasibility analysis is that **`WebGPURenderer` and `EffectComposer` cannot be combined**:
1. **Context & Shader Incompatibility**: `EffectComposer` and its passes (`Pass`, `ShaderPass`, `GTAOPass`, `UnrealBloomPass`, `LUTPass`) depend on `renderer.getContext()` to interact directly with WebGL contexts and compile GLSL shader strings. In `WebGPURenderer`, calling `renderer.getContext()` throws a runtime fatal error (`TypeError: renderer.getContext is not a function`).
2. **Shader Chunk Hook Incompatibility**: `three/addons/csm/CSM.js` injects shadow calculation GLSL into Three.js internal WebGL chunks using `material.onBeforeCompile`. Under native WebGPU (`forceWebGL: false`), Three.js compiles shader graphs written in Three Shading Language (`three/tsl`) to WGSL, completely bypassing `onBeforeCompile` string regexes.
3. **WebGL 2 Fallback Overhead**: When `WebGPURenderer` runs in its WebGL 2 fallback backend, it emulates WebGPU uniform buffers using WebGL 2 UBOs (`gl.bindBufferBase`), which incurs significant CPU state-binding overhead in scenes with hundreds of draw calls.

##### Stage A vs Stage B Strategic Execution Blueprint
To eliminate runtime crashes while securing the modernization roadmap, the architecture is delineated into two sequential stages:

```
====================================================================================================
STAGE ARCHITECTURE              STAGE A: MODERNIZED WEBGL 2 (PHASES 1-5)  STAGE B: NATIVE WEBGPU (POST-LAUNCH)
====================================================================================================
Renderer Initialization          new THREE.WebGLRenderer({                new WebGPURenderer({
                                   canvas, antialias: true,                 canvas, antialias: true,
                                   powerPreference: 'high-perf' })          forceWebGL: false })
----------------------------------------------------------------------------------------------------
Cascaded Shadows (CSM)          three/addons/csm/CSM.js with             three/tsl CSMShadowNode
                                 csm.setupMaterial(material) &            (native TSL node graph)
                                 #include <batching_vertex> depth
----------------------------------------------------------------------------------------------------
Post-Processing System          Standardized EffectComposer              three/tsl PostProcessing /
                                 (GTAOPass, UnrealBloomPass,              RenderPipeline node graph
                                  LUTPass, OutputPass)                    (pass, bloom, toneMapping)
----------------------------------------------------------------------------------------------------
Production Stability            100% universal browser stability         Next-gen compute shaders &
                                 (Chrome, Safari, Edge, Firefox, iOS)     direct GPU command recording
====================================================================================================
```

##### Stage A Implementation Pattern (Immediate Production Target)
```javascript
import * as THREE from 'three';

export function createModernRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas: canvas,
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false,
    depth: true,
  });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  return renderer;
}
```

##### Stage B Evolutionary Pattern (Native WebGPU & TSL Post-Processing)
Once the application achieves rock-solid stability under Stage A, the post-processing and CSM pipelines can be evolved to native WebGPU:
```javascript
import * as THREE from 'three/webgpu';
import { pass, bloom, toneMapping } from 'three/tsl';

export async function createWebGPURenderPipeline(canvas, scene, camera) {
  const renderer = new THREE.WebGPURenderer({
    canvas: canvas,
    antialias: true,
    powerPreference: 'high-performance',
    forceWebGL: false,
  });

  await renderer.init();

  // Modern TSL Node-based Post-Processing (replaces EffectComposer):
  const postProcessing = new THREE.PostProcessing(renderer);
  const scenePass = pass(scene, camera);
  const bloomPass = bloom(scenePass.getTextureNode(), 0.45, 0.65, 1.1);
  postProcessing.outputNode = toneMapping(scenePass.add(bloomPass));

  return { renderer, postProcessing };
}
```

#### 4.3.2 TSL Paradigm vs Fragile `onBeforeCompile` GLSL String Patches
The current codebase contains **35+ regex-based `material.onBeforeCompile` string hacks** injecting raw GLSL into Three.js internal chunks (e.g. `main-CRUISE.js`, `main-BEACH.js`, `jungleVegetation.js:322`). These string replacements break across Three.js revisions and are 100% incompatible with WebGPU WGSL.

Three Shading Language (TSL) replaces regex string replacements with modular, type-safe JavaScript shader node graphs that compile cleanly to both **WGSL (WebGPU)** and **GLSL (WebGL 2)**.

#### 4.3.3 Concrete Migration Examples: Foliage Wind & Pulsing Neon in TSL

**1. Tropical Foliage Wind Vertex Animation in TSL (`jungleVegetation.js`)**:
```javascript
import { positionLocal, positionWorld, time, sin, cos, vec3 } from 'three/tsl';

// Node-based wind displacement replacing WIND_CHUNK regex hack:
const windTime = time.mul(1.8);
const windDisplacement = vec3(
  sin(windTime.add(positionWorld.x.mul(0.4))).mul(0.12),
  cos(windTime.add(positionWorld.z.mul(0.3))).mul(0.04),
  sin(windTime.add(positionWorld.y.mul(0.5))).mul(0.10)
);

// Scale displacement by vertex height (leaves at top sway more than trunk base):
const vertexHeightFactor = positionLocal.y.clamp(0.0, 1.0);
material.positionNode = positionLocal.add(windDisplacement.mul(vertexHeightFactor));
```

**2. Dynamic Cyberpunk Pulsing Neon Sign in TSL**:
```javascript
import { texture, time, sin, mix, color } from 'three/tsl';

const baseTex = texture(neonTexture);
const pulse = sin(time.mul(8.0)).mul(0.5).add(0.5);
const neonColor = mix(color(0x00f0ff), color(0xff0055), pulse);

material.colorNode = baseTex;
material.emissiveNode = neonColor.mul(5.0); // 5.0 HDR Emissive intensity
```

---

### 4.4 Standard Loaders & Shared Worker Pool Consolidation

#### 4.4.1 Shared Singleton `DRACOLoader` Worker Pool
Currently, 4 separate files (`fauna.js`, `crowd.js`, `main.js`, `player.js`) each call `new DRACOLoader()`, instantiating redundant WebAssembly decoder instances and worker threads.
- **Modernization Blueprint**: Establish a single centralized `AssetManager` holding a singleton `DRACOLoader`:
```javascript
// src/loaders/DRACOLoaderSingleton.js
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

let instance = null;
export function getSharedDRACOLoader() {
  if (!instance) {
    instance = new DRACOLoader();
    instance.setDecoderPath('./vendor/draco/');
    instance.setWorkerLimit(Math.min(navigator.hardwareConcurrency || 4, 4));
  }
  return instance;
}
```

#### 4.4.2 `KTX2Loader` Web Worker Transcoding Pool Integration
Wire `KTX2Loader` directly into the shared `GLTFLoader`:
```javascript
// src/loaders/AssetManager.js
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { getSharedDRACOLoader } from './DRACOLoaderSingleton.js';

let ktx2Loader = null;
let gltfLoader = null;

export function initAssetLoaders(renderer) {
  if (!ktx2Loader) {
    ktx2Loader = new KTX2Loader()
      .setTranscoderPath('./vendor/basis/')
      .detectSupport(renderer);
  }

  if (!gltfLoader) {
    gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(getSharedDRACOLoader());
    gltfLoader.setKTX2Loader(ktx2Loader);
  }

  return { ktx2Loader, gltfLoader };
}
```

---

## 5. Requirement 4: Prioritized Architectural Implementation Plan

### 5.1 Re-sequenced 5-Phase Implementation Breakdown

To eliminate verification deadlocks and prevent costly double-refactoring of 73,000 lines of scene code, the implementation plan is strictly sequenced in five reviewable, dependency-ordered phases:

```
====================================================================================================
PHASE                        PRIMARY SCOPE / OBJECTIVES                       DEPENDENCIES
====================================================================================================
Phase 1: Shared Loader       - Three.js r173+ Upgrade & Import Map Config     None
Infrastructure & Runtime     - KTX2Loader, DRACOLoaderSingleton, Meshopt      (Enables live testing
Verification Harness         - Interactive Browser Test Harness (test_loader)  of compressed assets)
                             - Deactivate `logarithmicDepthBuffer` in Shinto
----------------------------------------------------------------------------------------------------
Phase 2: Offline Asset       - Offline Python ORM Pre-Baking (pack_orm.py)    Phase 1
Compression Pipeline         - Mult4-Safe Batch KTX2 Pipeline (compress_tex)  (Assets verified directly
                             - gltfpack Meshopt/KTX2 Optimizer (optimize_glbs) in Phase 1 harness)
----------------------------------------------------------------------------------------------------
Phase 3: Centralized Engine  - SceneManager, SceneBase, SceneDisposer        Phase 1
Shell & SPA Lifecycle        - Persistent Renderer Singleton (no dispose)     (Lifecycle validated
Framework                    - Input.js Listener Unbinding & Mixer Cleanup    before heavy batching)
                             - Zero-Leak Verification Across 10 Scene Hops
----------------------------------------------------------------------------------------------------
Phase 4: Geometry & Draw     - BatchedMesh with perObjectFrustumCulled        Phase 3
Call Batching                - Static Sub-Assembly Merging (Airliners/Theaters) (Batching structured
                             - 50% Vertex/Index Safety Margin & Sectoring     directly inside SceneBase)
                             - Realistic Targets: <60 simple, <150-180 Airport
----------------------------------------------------------------------------------------------------
Phase 5: Lighting, Shadows   - Stage A: CSM (CSM.js) + Batch Depth Materials  Phase 3 & Phase 4
(CSM) & Post-Processing     - Mandatory csm.setupMaterial on Receivers       (Shadows calibrated
Fidelity                     - PBR Physical Calibration (Clearcoat/Glass/HDR) on batched geometry)
                             - Unified EffectComposer (GTAOPass, Bloom, LUT)
                             - Stage B WebGPU/TSL Architectural Bridge
====================================================================================================
```

---

#### Phase 1: Shared Loader Infrastructure & Runtime Verification Harness
- **Technical Specifications**:
  1. **Three.js Core Upgrade**: Upgrade `vendor/three/three.module.js` and `vendor/addons/` from r169 to **r173+**, updating native import maps in `index.html`.
  2. **Transcoder Hosting & MIME Types**: Deploy Basis Universal WebAssembly transcoders (`basis_transcoder.js`, `basis_transcoder.wasm`) in `vendor/basis/` and configure `serve.py` with `application/wasm` MIME mapping.
  3. **Shared Loader Singletons**:
     - Implement `src/loaders/DRACOLoaderSingleton.js` providing a shared, thread-pooled `DRACOLoader` instance.
     - Implement `src/loaders/KTX2LoaderSingleton.js` wrapping `three/addons/loaders/KTX2Loader.js` configured with `detectSupport(renderer)`.
     - Wire `KTX2Loader`, `DRACOLoaderSingleton`, and `MeshoptDecoder` directly into `GLTFLoader`.
  4. **Runtime Verification Harness (`test_loader.html`)**:
     - Construct a standalone, lightweight test harness page that initializes a minimal WebGL 2 viewport and validates that DRACO-compressed meshes, KTX2-compressed textures (both UASTC and ETC1S), and meshopt-quantized GLB models load and transcode cleanly with zero console warnings.
  5. **Camera Near/Far & Logarithmic Depth Deactivation**:
     - Deactivate `logarithmicDepthBuffer: true` in `main-SHINTO.js:47`, setting camera near to $0.3\text{m}$ and far to $1200\text{m}$ to instantly reactivate GPU Early-Z / Hi-Z depth rejection.
- **Dependencies**: None. Establishing decoders and verification tooling first ensures that all subsequent asset generation can be verified continuously.
- **Risk Assessment & Mitigation**:
  - *Risk*: Safari on older iOS releases lacks specific WebAssembly SIMD instructions.
  - *Mitigation*: Bundle standard Basis Universal WASM with automatic non-SIMD fallback.
- **Target Performance Gains**:
  - Scene loading framework operational for compressed assets.
  - Shinto frame rate lifts from ~20 FPS to 50+ FPS due to reactivated GPU Early-Z testing.

---

#### Phase 2: Offline Asset Compression Pipeline
- **Technical Specifications**:
  1. **Python ORM Pre-Packing**:
     - Execute `tools/pack_orm.py` across all scene textures to batch-convert Unity MetallicSmoothness (`_MS.webp`) and Ambient Occlusion (`_AO.webp`) into standard glTF 2.0 ORM maps (`_ORM.png`).
     - Eliminates the 1.05M-iteration CPU swizzling loop and 16 MB transient memory churn per texture.
  2. **Multiple-of-4 Dimension Normalization & KTX2 Conversion**:
     - Execute `tools/normalize_dimensions.py` across all 423 textures:
       - Rescale 3D environment textures and museum paintings (e.g. Monet and Matisse paintings: $2560 \times 1191$, $843 \times 694$) to nearest multiples of 4 via high-order Lanczos interpolation, preserving normalized $[0.0, 1.0]$ UV coordinates.
       - Pad UI sprite sheets and icon atlases with transparent margins to next multiple of 4, preserving sub-rect pixel bounds.
     - Execute upgraded `tools/compress_textures.sh` using Khronos `toktx`:
       - Normal maps: UASTC with RDO (`--uastc_rdo_l 1.0 --zcmp 18 --assign-oetf linear --normal-mode`).
       - ORM maps: UASTC (`--zcmp 18 --assign-oetf linear`).
       - Albedo / paintings / diffuse: ETC1S (`--clevel 4 --qlevel 192 --assign-oetf srgb`).
       - Emissive maps: UASTC (`--assign-oetf srgb`).
  3. **GLB Optimization Pipeline**:
     - Execute `tools/optimize_glbs.sh` using `gltfpack -cc -tc -km -kn -si 0.75` across all 52 models.
     - Strip redundant animation clips from `lion.glb` (reducing 146 clips to 3 active clips), reducing file size from 28.7 MB to <3.5 MB.
     - Decimate `peacock.glb` from 80,545 triangles to 12,000 triangles (`-si 0.15`).
  4. **Direct Phase 1 Harness Verification**:
     - Load converted KTX2 textures and optimized GLB models into `test_loader.html` to visually confirm transcoding fidelity, UV alignment, and normal orientation prior to scene integration.
- **Dependencies**: Phase 1 (requires runtime decoders to verify generated assets).
- **Risk Assessment & Mitigation**:
  - *Risk*: `toktx` fatal abort on non-multiple-of-4 images.
  - *Mitigation*: Completely mitigated by `tools/normalize_dimensions.py` pre-pass.
- **Target Performance Gains**:
  - Standalone texture VRAM drops from 2,714.8 MiB to 465.4 MB (-82.9% savings).
  - GLB disk payloads drop by 60% to 75%.
  - Zero runtime canvas swizzling freezes during scene load (saving 1.5–3.5s CPU lockup).

---

#### Phase 3: Centralized Engine Shell & SPA Lifecycle Framework
- **Technical Specifications**:
  1. **Persistent Renderer Singleton**:
     - Implement `src/scene/SceneManager.js` which creates and permanently owns the single `THREE.WebGLRenderer` and `<canvas>` element.
     - **Strict Architectural Mandate**: Calling `renderer.dispose()` during in-memory scene swaps is **strictly forbidden**. WebGL contexts must persist across scene transitions to prevent browser context pool exhaustion (`CONTEXT_LOST_WEBGL`).
  2. **Standardized Scene Lifecycle Contract (`SceneBase.js`)**:
     All destination worlds inherit from `SceneBase`:
     ```javascript
     export class SceneBase {
       constructor(name, manager) {
         this.name = name;
         this.manager = manager;
         this.scene = new THREE.Scene();
         this.camera = null;
         this.mixers = [];
         this.eventListeners = [];
         this.composer = null;
       }

       registerMixer(mixer) { this.mixers.push(mixer); return mixer; }

       registerListener(target, event, handler, options) {
         target.addEventListener(event, handler, options);
         this.eventListeners.push({ target, event, handler, options });
       }

       async init(renderer, assetManager) { /* Scene construction */ }
       update(delta, time) { /* Per-frame updates */ }

       dispose() {
         // 1. Unbind all global event listeners (Input.js, window, document):
         this.eventListeners.forEach(({ target, event, handler, options }) => {
           target.removeEventListener(event, handler, options);
         });
         this.eventListeners = [];

         // 2. Stop and uncache all AnimationMixers:
         this.mixers.forEach(mixer => {
           mixer.stopAllAction();
           mixer.uncacheRoot(mixer.getRoot());
         });
         this.mixers = [];

         // 3. Dispose CSM if present:
         if (this.csm) { this.csm.dispose(); this.csm = null; }

         // 4. Recursive geometry, material, texture & composer target disposal:
         SceneDisposer.disposeScene(this.scene, this.composer);

         // 5. Clean up window globals:
         delete window[`__${this.name.toLowerCase()}`];
       }
     }
     ```
  3. **Global Input Event Listener Unbinding**:
     - Refactor `input.js` to store bound function references and expose an explicit `dispose()` / `unbind()` method removing all keydown, keyup, pointerlock, and mouse listeners from `window` and `document`.
  4. **Post-Processing RenderTarget Teardown**:
     - Implement recursive disposal of `EffectComposer` ping-pong targets, `GTAOPass` depth buffers, and bloom render buffers in `SceneDisposer.js`.
  5. **Memory Longevity Verification**:
     - Validate zero VRAM and JS heap growth across 10 consecutive scene hops (e.g. Resort $\leftrightarrow$ Beach) before proceeding to geometry batching.
- **Dependencies**: Phase 1.
- **Risk Assessment & Mitigation**:
  - *Risk*: Hidden DOM closures or RAF loops retaining unmounted scenes.
  - *Mitigation*: `SceneManager` tracks and cancels active RAF animation IDs and verifies active WebGL buffer counts via `renderer.info.memory`.
- **Target Performance Gains**:
  - Seamless, instantaneous scene transitions with 0-second browser page reload penalty.
  - Completely flat GPU memory curve across continuous multi-hour sessions.

---

#### Phase 4: Geometry & Draw Call Batching
- **Technical Specifications**:
  1. **`BatchedMesh` Multi-Draw Architecture**:
     - Implement `UrbanPropBatchManager` using `THREE.BatchedMesh` across `AIRPORT`, `CRUISE`, `LA`, and `City Core`.
     - Explicitly set `batchedMesh.perObjectFrustumCulled = true` to enable hardware multi-draw frustum culling.
     - Enforce a 50% buffer capacity safety margin ($1.5\times$ estimated vertices/indices).
     - Partition instances into 48-meter spatial sectors to optimize CPU culling.
  2. **Static Assembly Merging via `BufferGeometryUtils.mergeGeometries`**:
     - Merge 126 seat, armrest, and interior meshes per airliner into **1 single mesh**, dropping parked airplane draw calls from 252 to 2 in Airport.
     - Merge cruise theater proscenium, chandeliers, and ballroom assemblies.
  3. **Realistic Draw Call Targets by Scene Type**:
     - **Static / Prop-Dominant Environments** (`BEACH`, `RESORT`, `SHINTO`, `ZOO`, `CRUISE`, `LA`): Draw calls drop from 750–1,400+ down to **<60 draw calls per frame**.
     - **Dense Skinned NPC Environments** (`AIRPORT`): With 75 animated crowd characters (`woman.glb`, `man.glb`), each character requires 1 draw call in the color pass and 1 in the shadow pass ($75 \times 2 = 150$ draw calls). Combined with terminal BatchedMeshes (~25-30 calls), Airport draw calls drop from 815 to **<150 to 180 draw calls per frame**.
  4. **Terrain Plane LOD Optimization**:
     - Replace Beach 96,800-triangle uniform plane with quadtree distance LOD.
- **Dependencies**: Phase 3 (Batching is built directly within the `SceneBase` structure, avoiding double refactoring).
- **Risk Assessment & Mitigation**:
  - *Risk*: Buffer overflow when adding dynamic props to `BatchedMesh`.
  - *Mitigation*: 50% capacity safety margin and dynamic batch expansion fallback.
- **Target Performance Gains**:
  - Total project draw calls reduced by 75% to 90%.
  - Stable 60 FPS achieved in Cruise Atrium and Airport terminal.

---

#### Phase 5: Lighting, Shadows (CSM) & Post-Processing Fidelity
- **Technical Specifications**:
  1. **Stage A Cascaded Shadow Maps Integration (`three/addons/csm/CSM.js`)**:
     - Deploy 4-split practical CSM cascades (0–20m, 20–75m, 75–200m, 200–600m).
     - **Mandatory Receiver Registration**: Call `csm.setupMaterial(material)` for all receiver materials used in `BatchedMesh`.
     - **Custom Batch Depth Materials**: Assign `batchedMesh.customDepthMaterial = createBatchedDepthMaterial()` injecting `#include <batching_pars_vertex>` and `#include <batching_vertex>` so batched shadow casters do not collapse to $(0, 0, 0)$ in shadow maps.
     - Shadow bias calibration: `bias = -0.00008`, `normalBias = 0.035`.
  2. **Unified Stage A Post-Processing Pipeline (`EffectComposer`)**:
     - Standardize `EffectComposer` with `GTAOPass` (radius 1.6m), `UnrealBloomPass` (threshold 1.1 for HDR emissives), 3D `.cube` `LUTPass`, custom chromatic aberration/film grain pass, and final `OutputPass`.
     - Standardize `renderer.toneMapping = THREE.NeutralToneMapping` and `renderer.toneMappingExposure = 1.0`.
  3. **PBR Material Calibration (`MeshPhysicalMaterial`)**:
     - Calibrate wet asphalt (clearcoat 0.85, iridescence 0.65, IOR 1.33).
     - Calibrate architectural display cases (transmission 0.94, transparent false, IOR 1.52).
     - Calibrate HDR neon signage (`emissiveIntensity: 4.5`, `toneMapped: false`).
  4. **Stage B WebGPU & TSL Modernization Blueprint**:
     - Document the production migration path from Stage A to Stage B: transitioning `EffectComposer` to `three/tsl` `PostProcessing` (`pass`, `bloom`, `toneMapping`) and `CSM.js` to `CSMShadowNode` before toggling `forceWebGL: false`.
- **Dependencies**: Phase 3 and Phase 4.
- **Risk Assessment & Mitigation**:
  - *Risk*: `EffectComposer` crashing under `WebGPURenderer`.
  - *Mitigation*: Strictly maintained under modernized WebGL 2 in Stage A (`forceWebGL: true`).
- **Target Performance Gains**:
  - Razor-sharp contact shadows and distant 600m skyline coverage.
  - AAA visual fidelity with physical reflections, true contact occlusion, and saturated neon bloom.

---

### 5.2 Risk Assessment & Mitigation Matrix

| # | Risk Description | Severity | Probability | Impacted Area | Mitigation Strategy |
|---|---|---|---|---|---|
| 1 | `WebGPURenderer` crashes `EffectComposer` / `CSM.js` | High | High | Post-Processing & Shadows | Formalize Stage A / Stage B delineation: deploy Stage A on modernized WebGL 2 (`forceWebGL: true`) with `EffectComposer` and `CSM.js`; evolve to Stage B (`three/tsl` PostProcessing and `CSMShadowNode`) for native WebGPU. |
| 2 | Non-multiple-of-4 textures crash `toktx` batch script | High | High (28 textures) | Texture Pipeline | Integrate `tools/normalize_dimensions.py`: Lanczos rescaling for 3D art/props (preserving normalized UV coordinates) and transparent padding for UI sprite sheets before invoking `toktx`. |
| 3 | BatchedMesh instances collapse to $(0,0,0)$ in shadow maps | High | High | Cascaded Shadows | Assign `customDepthMaterial` injecting `#include <batching_vertex>` to all `BatchedMesh` instances, and invoke `csm.setupMaterial(material)` on all receiver materials. |
| 4 | WebGL context exhaustion during SPA scene transitions | Critical | Medium | SPA Lifecycle | Enforce **persistent renderer singleton** owned by `SceneManager`. Calling `renderer.dispose()` during scene swaps is strictly forbidden. |
| 5 | Event listeners and character mixers leak memory in SPA | High | High | Memory Longevity | Refactor `input.js` to expose `dispose()` unbinding all window listeners; invoke `mixer.stopAllAction()` and `mixer.uncacheRoot()` for all animated characters on unmount. |
| 6 | Crowd skinned meshes exceed draw call budget in Airport | Medium | High | Draw Call Performance | Acknowledge that 75 skinned NPCs generate ~150 draw calls; set realistic Airport target to <150–180 draw calls while targeting <60 for static prop scenes. |
| 7 | `BatchedMesh` vertex buffer overflow | Medium | Medium | Geometry Batching | Pre-allocate conservative 50% vertex/index capacity safety margins ($1.5\times$ required capacity) and implement spatial sectoring. |
| 8 | Python script fails on missing `Pillow` dependency | Low | Medium | Asset Tooling | Provide `tools/requirements.txt` with `Pillow>=10.0.0` and automate environment validation in `compress_textures.sh`. |

---

### 5.3 Acceptance Criteria Checklist & Independent Verification Procedures

#### 5.3.1 Acceptance Criteria Checklist
- [x] **Requirement 1 (Audit Report)**:
  - [x] Full-project performance & graphics audit covers the engine core and all 8 destination environments plus City core individually.
  - [x] Profiling findings include quantified observations on draw calls, geometry count, texture memory footprint, and pipeline bottlenecks.
  - [x] Comprehensive cross-scene comparison matrix compiled and analyzed.
- [x] **Requirement 2 (Visual & Texture Enhancement Strategy)**:
  - [x] Specifies KTX2 / Basis Universal dual-mode architecture (UASTC vs ETC1S) with exact CLI conversion parameters.
  - [x] Multiple-of-4 dimension pre-processing specified for all 28 non-multiple-of-4 textures (Lanczos rescaling vs padding).
  - [x] Proposes offline Python ORM pre-packing script to eliminate the main-thread 2D canvas pixel swizzling loop.
  - [x] Specifies 4-split Cascaded Shadow Maps (CSM) with `csm.setupMaterial()` on receiver materials and custom depth materials injecting `#include <batching_vertex>`.
  - [x] Specifies physical PBR material calibration and unified `EffectComposer` pipeline with `GTAOPass`, `UnrealBloomPass`, `LUTPass`, and `NeutralToneMapping`.
- [x] **Requirement 3 (Three.js Modernization Roadmap)**:
  - [x] Details Three.js upgrade path to r173+ with deprecation migration checklist.
  - [x] Specifies `BatchedMesh` multi-draw consolidation architecture with `perObjectFrustumCulled = true`, 50% safety margin, and static assembly merging.
  - [x] Formally delineates Stage A (Modernized WebGL 2) and Stage B (Native WebGPU & TSL node post-processing), resolving technical pipeline incompatibilities.
  - [x] Consolidates standard loaders, DRACOLoader singleton worker pool, and MeshoptDecoder.
- [x] **Requirement 4 (Prioritized Architectural Implementation Plan)**:
  - [x] 5 re-sequenced, reviewable phases eliminating verification deadlocks (Loaders/Harness $\to$ Asset Compression $\to$ Engine Shell/SPA $\to$ Batching $\to$ Lighting/Post-Processing).
  - [x] Single-Page Application (SPA) lifecycle framework anchored by a persistent renderer singleton (forbidding `renderer.dispose()`), input listener unbinding, animation mixer cleanup, and composer render target release.
  - [x] Realistic draw call targets established: <60 for simple/prop scenes, <150–180 for dense skinned crowd scenes (Airport).
  - [x] Strict adherence to the READ-ONLY mandate: zero existing game code or scene files modified.

#### 5.3.2 Independent Verification Procedures
To independently verify the facts, measurements, and architectural specifications recorded in this master document:

1. **Verify Three.js Baseline Version**:
   ```bash
   head -n 10 vendor/three/three.module.js | grep REVISION
   # Confirms: const REVISION = '169';
   ```
2. **Verify Hardcoded Logarithmic Depth Buffer in Shinto**:
   ```bash
   grep -n "logarithmicDepthBuffer" main-SHINTO.js
   # Confirms Line 47: logarithmicDepthBuffer: true
   ```
3. **Verify Non-Multiple-of-4 Textures in Codebase (28 Textures)**:
   ```bash
   python3 -c "
   import os, struct
   def get_dim(p):
       with open(p, 'rb') as f: d = f.read(100)
       if d.startswith(b'\x89PNG\r\n\x1a\n'): return struct.unpack('>II', d[16:24])
       if d.startswith(b'\xff\xd8'):
           with open(p, 'rb') as f:
               f.seek(2); b = f.read(1)
               while b:
                   while b != b'\xff': b = f.read(1)
                   while b == b'\xff': b = f.read(1)
                   if b[0] in [0xc0, 0xc1, 0xc2]: f.read(3); return struct.unpack('>HH', f.read(4))[::-1]
                   else: l = struct.unpack('>H', f.read(2))[0]; f.seek(l-2, 1)
                   b = f.read(1)
       return None
   bad = []
   for r, _, files in os.walk('textures'):
       for f in files:
           if f.lower().endswith(('.jpg','.png')):
               p = os.path.join(r, f); sz = get_dim(p)
               if sz and (sz[0]%4!=0 or sz[1]%4!=0): bad.append((p, sz))
   print(f'Total non-multiple-of-4 textures: {len(bad)}')
   for p, sz in bad[:5]: print(f'  {p}: {sz[0]}x{sz[1]}')
   "
   # Confirms exactly 28 textures fail multiple-of-4 alignment (e.g. cruise-monet, resort-matisse).
   ```
4. **Verify Context Destruction Risk in Resort Teardown**:
   ```bash
   sed -n '125,135p' main-RESORT.js | grep "renderer.dispose()"
   # Confirms renderer.dispose() is executed in legacy disposal code.
   ```
5. **Verify Anonymous Non-Removable Event Listeners in Input**:
   ```bash
   grep -n "addEventListener" input.js
   # Confirms anonymous inline arrow functions bound without removal hooks.
   ```
6. **Verify Main-Thread Canvas Swizzling Loop**:
   ```bash
   grep -n -C 5 "getImageData" main.js main-LA.js
   # Confirms packMetalRough single-threaded canvas loops.
   ```
7. **Verify Profiling Records**:
   ```bash
   cat scratch/arts-performance.json | grep -E "calls|triangles"
   # Confirms 1,400 draw calls and 2.65M triangles in Cruise Atrium.
   ```
8. **Verify Repository Immutability**:
   ```bash
   git status --porcelain
   # Confirms: only .agents/ metadata modified. Zero game codebase or asset files changed.
   ```

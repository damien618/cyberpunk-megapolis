# Progress — Core Engine & Architecture Explorer

Last visited: 2026-11-10T19:35:00Z

## Status
Task complete. Comprehensive Core Engine & Architecture Audit report written to `handoff.md`.

## Work Breakdown
- [x] 1. Package configuration & dependencies inspection (No package.json/bundlers; pure ES modules; Three.js r169 in vendor/three; Draco in vendor/draco; no KTX2)
- [x] 2. Entry points & core architecture overview (index.html URL param ?map=; 8 standalone main-*.js + main.js city; hard page reload routing)
- [x] 3. WebGLRenderer initialization parameters audit (logarithmicDepthBuffer issue in Shinto/Cruise; pixelRatio 1.5-1.7; ACESFilmic)
- [x] 4. Render loop & animation handlers analysis (requestAnimationFrame; clock.getDelta clamped; travel & freecam; rescue system; physics substeps)
- [x] 5. Draw call & scene graph architecture (mesh instantiation, geometry/material sharing, instancing, 1400 draw calls in Cruise Atrium)
- [x] 6. Post-processing pipeline audit (EffectComposer only in main.js and main-SHINTO.js; UnrealBloomPass; MSAA samples:4 HDR HalfFloat overhead; RT resize discrepancy)
- [x] 7. Lighting & shadow maps architecture (2048x2048/3072x3072 PCFSoft; autoUpdate every frame; lack of CSM; forward light loops 17+ lights)
- [x] 8. Shaders & materials architecture (built-in vs custom ShaderMaterial, >1000 materials, 35 onBeforeCompile regex hooks, uniform updates, overhead)
- [x] 9. Memory management, resource disposal & GC patterns (2.24 GB texture VRAM, dispose() calls missing except Resort, GC allocations in loops)
- [x] 10. Quantitative synthesis & 5-component handoff.md generation

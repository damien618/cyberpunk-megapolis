# Dispatch to Explorer 1: Vendor Dependencies & Three.js r173+ Extraction Analysis

Mandatory reading:
- ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
- PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
- SCOPE.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m1_phase1/SCOPE.md
- Survey Phase 1: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_phase1/survey_phase1_report.md
- AUDIT_AND_MODERNIZATION_PLAN: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_plan_assembler/AUDIT_AND_MODERNIZATION_PLAN.md

Task:
Investigate Three.js r173 package layout and vendor tree.
1. Determine how `tools/fetch_vendor.py` should download `https://registry.npmjs.org/three/-/three-0.173.0.tgz` using standard Python library (urllib.request + tarfile).
2. Identify exact paths inside the tarball (`package/build/three.module.js`, `package/build/three.tsl.js`, `package/build/three.webgpu.js`, `package/examples/jsm/...`, etc.) and target destinations in `vendor/`:
   - `vendor/three/`
   - `vendor/addons/loaders/`
   - `vendor/addons/controls/`
   - `vendor/addons/utils/`
   - `vendor/addons/math/`
   - `vendor/addons/libs/`
   - `vendor/addons/postprocessing/`
   - `vendor/addons/shaders/`
   - `vendor/basis/`
   - `vendor/draco/`
3. Verify all required files for KTX2Loader (including `WorkerPool.js`, `ColorSpaces.js`, `ktx-parse.module.js`, `zstddec.module.js`), Draco (`draco_decoder.js`, `draco_decoder.wasm`, `draco_wasm_wrapper.js`), and Meshopt (`meshopt_decoder.module.js`).
4. Document the exact extraction mapping and any potential edge cases or missing dependencies.
Write your analysis and handoff report in:
`/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_vendor/handoff.md`

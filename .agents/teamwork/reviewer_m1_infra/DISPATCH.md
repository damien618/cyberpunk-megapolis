# Dispatch to Reviewer 1: Infra & Server Code Review

Mandatory reading before starting:
- ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
- PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
- SCOPE.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m1_phase1/SCOPE.md
- Worker Handoff: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/worker_m1_loader/handoff.md

Review Scope:
1. `tools/fetch_vendor.py` and `vendor/` directory layout.
   - Verify that `tools/fetch_vendor.py` correctly extracts all 29 files from `three-0.173.0.tgz`.
   - Verify that `vendor/three/three.core.js` is present and imported by `three.module.js`.
   - Verify that all addon files, Basis files, and Draco files match required paths.
2. `serve.py`:
   - Verify RFC-compliant MIME types (`.wasm`: `application/wasm`, `.ktx2`: `image/ktx2`, `.glb`: `model/gltf-binary`, `.gltf`: `model/gltf+json`, `.bin`: `application/octet-stream`, `.woff2`: `font/woff2`).
   - Verify CORS headers: `Access-Control-Allow-Origin: *`.
   - Verify `do_OPTIONS` handler returns 204.
   - Execute curl commands against `serve.py` to independently verify responses.
3. `index.html` lines 803-810:
   - Verify native import map has `"three"`, `"three/addons/"`, `"three/tsl"`, `"three/webgpu"`.
4. `main-SHINTO.js`:
   - Verify line 47 `logarithmicDepthBuffer: false` and line 62 camera near `0.3`, far `1200`.

Determine your verdict: APPROVE or REQUEST_CHANGES.
Write your structured review report to:
`/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/reviewer_m1_infra/handoff.md`
Send a completion message back to me when finished.


## 2026-11-10T20:51:40Z
You are Reviewer 1 (Infra & Server Reviewer) for Milestone 1.
Your working directory is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis.
Your assigned state folder is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/reviewer_m1_infra.

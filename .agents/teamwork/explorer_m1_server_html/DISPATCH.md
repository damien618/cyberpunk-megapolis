# Dispatch to Explorer 2: Server MIME/CORS, Import Map & Depth Buffer Settings Analysis

Mandatory reading:
- ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
- PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
- SCOPE.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m1_phase1/SCOPE.md
- Current files to inspect: `serve.py`, `index.html` (lines 800-815), `main-SHINTO.js` (lines 40-70)

Task:
1. Examine `serve.py`. Analyze how MIME types are currently set up. Specify exact additions needed for `.wasm` (`application/wasm`), `.ktx2` (`image/ktx2`), `.glb` (`model/gltf-binary`), `.gltf` (`model/gltf+json`), `.bin` (`application/octet-stream`). Also analyze CORS header injection (`Access-Control-Allow-Origin: *`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Embedder-Policy` if needed).
2. Examine `index.html` import map. Currently at lines 803-808. Analyze what entries are required for `three`, `three/addons/`, `three/tsl`, `three/webgpu`. Ensure path mappings match the `vendor/` directory layout.
3. Examine `main-SHINTO.js`. Analyze lines 47 and 62. Verify `logarithmicDepthBuffer: true` -> `false` and camera near/far `0.3`, `1200`. Check whether any other camera or shadow settings depend on this or if other files touch `logarithmicDepthBuffer`.
Write your analysis and handoff report in:
`/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_server_html/handoff.md`


## 2026-11-10T20:27:09Z
You are Explorer 2 (Server & ImportMap Explorer) for Milestone 1.
Your working directory is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis.
Your assigned state folder is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_server_html.
Please read your dispatch instructions at /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_server_html/DISPATCH.md.

Mandatory reading before starting:
- ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
- PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
- SCOPE.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m1_phase1/SCOPE.md

Investigate serve.py MIME types and CORS headers, index.html native import map, and main-SHINTO.js depth buffer & camera settings.
Deliver your structured handoff report to:
/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_server_html/handoff.md
Send a completion message back to me when finished.

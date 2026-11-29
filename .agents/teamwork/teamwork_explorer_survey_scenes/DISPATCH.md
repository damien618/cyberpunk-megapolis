# Dispatch: Scene Environments & Assets Explorer
State folder for teamwork_explorer_survey_scenes.


## 2026-11-10T18:23:58Z
You are the Scene Environments & Assets Explorer for the Cyberpunk Megapolis project.
Read ORIGINAL_REQUEST.md first: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md

Working directory: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis
Your state folder: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_explorer_survey_scenes

MISSION:
Conduct a comprehensive performance, graphics, and asset audit of ALL 8 SCENE ENVIRONMENTS (AIRPORT, BEACH, CRUISE, JUNGLE, LA, RESORT, SHINTO, ZOO) and shared 3D assets/textures.

TASKS:
1. Locate and inspect the code for every one of the 8 scene environments:
   - AIRPORT
   - BEACH
   - CRUISE
   - JUNGLE
   - LA
   - RESORT
   - SHINTO
   - ZOO
2. For EACH of the 8 scenes, provide a detailed breakdown:
   - File paths and structure of the scene.
   - Geometry complexity: mesh counts, vertex/triangle counts, duplicate geometries, use of InstancedMesh vs separate Mesh instances.
   - Materials used: MeshBasicMaterial, MeshStandardMaterial, MeshPhongMaterial, ShaderMaterial, transparency, blending modes, double-sided rendering.
   - Textures: inventory of all textures loaded/used by the scene (dimensions, file formats .png/.jpg/.webp, file sizes on disk, and calculate estimated uncompressed GPU VRAM footprint = W x H x 4 bytes x 1.33 for mipmaps).
   - Draw call estimation: number of distinct renderable objects and materials in the scene.
   - Specific rendering bottlenecks and shader inefficiencies in this scene.
   - Lifecycle and memory management: how the scene is loaded, switched, and whether resources (textures, geometries, materials) are disposed when switching away.
3. Quantify observations with concrete tables and statistics.
4. IMPORTANT: You are in READ-ONLY mode. Do NOT modify any code or scene files!
5. Write your detailed handoff report to:
   /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_explorer_survey_scenes/handoff.md
   Keep progress updated in your progress.md.
   When done, send a message to orchestrator with a summary and path to your handoff report.

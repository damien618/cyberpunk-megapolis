import os
import re

files = [
    'main-JUNGLE.js', 'jungleBlanket.js', 'jungleCampfire.js', 'jungleFireflies.js',
    'jungleLayout.js', 'jungleLiner.js', 'jungleOcean.js', 'jungleRocks.js',
    'jungleTender.js', 'jungleTerrain.js', 'jungleVegetation.js', 'jungleWaterfall.js',
    'jungleWildlife.js', 'islandGeography.js', 'islandRelief.js', 'islandTerrainMaterials.js',
    'islandTravel.js', 'marineLife.js'
]

std_pat = re.compile(r'new THREE\.MeshStandardMaterial')
phy_pat = re.compile(r'new THREE\.MeshPhysicalMaterial')
shader_pat = re.compile(r'new THREE\.ShaderMaterial')
inst_pat = re.compile(r'new THREE\.InstancedMesh')
mesh_pat = re.compile(r'new THREE\.Mesh\(')
pts_pat = re.compile(r'new THREE\.Points\(')

for fn in files:
    if not os.path.exists(fn): continue
    with open(fn, 'r', encoding='utf-8') as f:
        t = f.read()
    lines = len(t.splitlines())
    std = len(std_pat.findall(t))
    phy = len(phy_pat.findall(t))
    shd = len(shader_pat.findall(t))
    inst = len(inst_pat.findall(t))
    mesh = len(mesh_pat.findall(t))
    pts = len(pts_pat.findall(t))
    print(f'{fn:24} lines: {lines:4} | Std: {std:2} | Shd: {shd:2} | Inst: {inst:2} | Mesh: {mesh:2} | Pts: {pts:2}')

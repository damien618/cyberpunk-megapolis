import os
import re

files = [
    'main-CRUISE.js',
    'cruiseArtsGeometry.js',
    'cruiseArtsTextures.js',
    'cruiseBand.js',
    'cruiseGrandStair.js',
    'cruiseKabuki.js',
    'cruiseMonetGallery.js',
    'cruiseMuseum.js',
    'cruiseOpera.js'
]

std_pat = re.compile(r'new THREE\.MeshStandardMaterial')
phy_pat = re.compile(r'new THREE\.MeshPhysicalMaterial')
inst_pat = re.compile(r'new THREE\.InstancedMesh')
mesh_pat = re.compile(r'new THREE\.Mesh\(')

total_lines = 0
total_std = 0
total_phy = 0
total_inst = 0
total_mesh = 0

for fn in files:
    with open(fn, 'r', encoding='utf-8') as f:
        t = f.read()
    lines = len(t.splitlines())
    std = len(std_pat.findall(t))
    phy = len(phy_pat.findall(t))
    inst = len(inst_pat.findall(t))
    mesh = len(mesh_pat.findall(t))
    total_lines += lines
    total_std += std
    total_phy += phy
    total_inst += inst
    total_mesh += mesh
    print(f'{fn:22} lines: {lines:5} | Standard: {std:3} | Physical: {phy:2} | Instanced: {inst:2} | Mesh: {mesh:3}')

print('-' * 75)
print(f'TOTAL:                 lines: {total_lines:5} | Standard: {total_std:3} | Physical: {total_phy:2} | Instanced: {total_inst:2} | Mesh: {total_mesh:3}')

import os
import re

files = [f for f in os.listdir('.') if f.startswith('resort') and f.endswith('.js')]
files.append('main-RESORT.js')
files.sort()

std_pat = re.compile(r'new THREE\.MeshStandardMaterial')
phy_pat = re.compile(r'new THREE\.MeshPhysicalMaterial')
shader_pat = re.compile(r'new THREE\.ShaderMaterial')
inst_pat = re.compile(r'new THREE\.InstancedMesh')
mesh_pat = re.compile(r'new THREE\.Mesh\(')

total_lines = 0
for fn in files:
    with open(fn, 'r', encoding='utf-8') as f:
        t = f.read()
    lines = len(t.splitlines())
    std = len(std_pat.findall(t))
    phy = len(phy_pat.findall(t))
    shd = len(shader_pat.findall(t))
    inst = len(inst_pat.findall(t))
    mesh = len(mesh_pat.findall(t))
    total_lines += lines
    print(f'{fn:26} lines: {lines:4} | Std: {std:2} | Phy: {phy:1} | Shd: {shd:1} | Inst: {inst:2} | Mesh: {mesh:2}')

print('-' * 75)
print(f'Total Resort lines: {total_lines}')

import os
import re
from collections import defaultdict

scenes = {
    'AIRPORT': ['main-AIRPORT.js'],
    'BEACH': ['main-BEACH.js'],
    'CRUISE': ['main-CRUISE.js', 'cruiseArtsGeometry.js', 'cruiseArtsTextures.js', 'cruiseBand.js', 'cruiseGrandStair.js', 'cruiseKabuki.js', 'cruiseMonetGallery.js', 'cruiseMuseum.js', 'cruiseOpera.js'],
    'JUNGLE': ['main-JUNGLE.js', 'jungleBlanket.js', 'jungleCampfire.js', 'jungleFireflies.js', 'jungleLayout.js', 'jungleLiner.js', 'jungleOcean.js', 'jungleRocks.js', 'jungleTender.js', 'jungleTerrain.js', 'jungleVegetation.js', 'jungleWaterfall.js', 'jungleWildlife.js', 'islandGeography.js', 'islandRelief.js', 'islandTerrainMaterials.js', 'islandTravel.js', 'marineLife.js'],
    'LA': ['main-LA.js'],
    'RESORT': ['main-RESORT.js', 'resortArchitecture.js', 'resortAtmosphere.js', 'resortBackdrop.js', 'resortBar.js', 'resortBoardwalks.js', 'resortCollision.js', 'resortCorals.js', 'resortFurniture.js', 'resortGallery.js', 'resortGalleryInteraction.js', 'resortGalleryMaterials.js', 'resortGeometry.js', 'resortGuestLOD.js', 'resortGuests.js', 'resortInteractions.js', 'resortLagoon.js', 'resortLayout.js', 'resortMaterials.js', 'resortMovement.js', 'resortPools.js', 'resortProps.js', 'resortReceptionDecor.js', 'resortRestaurant.js', 'resortShrubs.js', 'resortTerrain.js', 'resortTextiles.js', 'resortVegetation.js', 'resortWildlife.js'],
    'SHINTO': ['main-SHINTO.js', 'turtle-hermit.js', 'kimono.js'],
    'ZOO': ['main-ZOO.js', 'zooShopProducts.js']
}

# Shared files:
# player.js, hair.js, cars.js, carGeometry.js, carDetails.js, crowd.js, fauna.js, cityBoxes.js, oceanSurface.js, wildlife*.js

def analyze_files(file_list):
    textures = set()
    materials = defaultdict(int)
    geometries = defaultdict(int)
    instanced_meshes = 0
    regular_meshes = 0
    points = 0
    lines = 0
    transparent_count = 0
    doubleside_count = 0
    custom_shaders = 0
    gltf_models = set()
    cast_shadows = 0
    receive_shadows = 0
    
    for fn in file_list:
        if not os.path.exists(fn):
            continue
        with open(fn, 'r', encoding='utf-8', errors='ignore') as f:
            content = f.read()

        # Textures
        for m in re.finditer(r'[\'"](\./(?:textures|data|chars)[^\'"]+\.(?:webp|png|jpg|jpeg))[\'"]', content):
            textures.add(m.group(1))

        # Materials
        for m in re.finditer(r'new THREE\.(Mesh[A-Za-z0-9]+Material|ShaderMaterial|RawShaderMaterial|PointsMaterial|LineBasicMaterial)', content):
            materials[m.group(1)] += 1

        # Geometries
        for m in re.finditer(r'new THREE\.([A-Za-z0-9]+Geometry)', content):
            geometries[m.group(1)] += 1

        # Meshes
        instanced_meshes += len(re.findall(r'new THREE\.InstancedMesh', content))
        regular_meshes += len(re.findall(r'new THREE\.Mesh\(', content))
        points += len(re.findall(r'new THREE\.Points\(', content))
        lines += len(re.findall(r'new THREE\.Line\(|new THREE\.LineSegments\(', content))

        # Material flags
        transparent_count += len(re.findall(r'transparent:\s*true', content))
        doubleside_count += len(re.findall(r'side:\s*THREE\.DoubleSide', content))
        custom_shaders += len(re.findall(r'new THREE\.ShaderMaterial|new THREE\.RawShaderMaterial|onBeforeCompile', content))

        # GLTF models
        for m in re.finditer(r'[\'"](\./(?:glb|chars)[^\'"]+\.glb)[\'"]', content):
            gltf_models.add(m.group(1))

        # Shadows
        cast_shadows += len(re.findall(r'\.castShadow\s*=\s*true', content))
        receive_shadows += len(re.findall(r'\.receiveShadow\s*=\s*true', content))

    return {
        'textures': sorted(list(textures)),
        'materials': dict(materials),
        'geometries': dict(geometries),
        'instanced_meshes': instanced_meshes,
        'regular_meshes': regular_meshes,
        'points': points,
        'lines': lines,
        'transparent_count': transparent_count,
        'doubleside_count': doubleside_count,
        'custom_shaders': custom_shaders,
        'gltf_models': sorted(list(gltf_models)),
        'cast_shadows': cast_shadows,
        'receive_shadows': receive_shadows,
    }

print("=== SCENE CODE ANALYSIS ===")
for sname, flist in scenes.items():
    res = analyze_files(flist)
    print(f"\n--- SCENE: {sname} (Files: {len(flist)}) ---")
    print(f"Textures referenced directly: {len(res['textures'])}")
    print(f"GLTF models referenced: {len(res['gltf_models'])} -> {res['gltf_models']}")
    print(f"Materials instantiated: {sum(res['materials'].values())} -> {res['materials']}")
    print(f"Geometries instantiated: {sum(res['geometries'].values())} -> {res['geometries']}")
    print(f"Meshes: Regular={res['regular_meshes']}, Instanced={res['instanced_meshes']}, Points={res['points']}, Lines={res['lines']}")
    print(f"Shading: Transparent={res['transparent_count']}, DoubleSide={res['doubleside_count']}, Shaders/onBeforeCompile={res['custom_shaders']}")
    print(f"Shadows: Cast={res['cast_shadows']}, Receive={res['receive_shadows']}")

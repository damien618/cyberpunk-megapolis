import os
import re
import sys
sys.path.insert(0, '.agents/teamwork/teamwork_explorer_survey_scenes')
from analyze_textures import get_image_size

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

for sname, flist in scenes.items():
    tex_set = set()
    for fn in flist:
        if not os.path.exists(fn):
            continue
        with open(fn, 'r', encoding='utf-8', errors='ignore') as f:
            c = f.read()
        matches = re.findall(r'[\'\"`]([^\'\"`\s]+\.(?:webp|png|jpg|jpeg))[\'\"`]', c)
        for m in matches:
            if not m.startswith('http'):
                clean = m.split('?')[0].lstrip('./')
                tex_set.add(clean)
    
    found = []
    missing = []
    total_disk = 0
    total_vram = 0
    for t in sorted(tex_set):
        if os.path.exists(t):
            sz_info = get_image_size(t)
            if sz_info:
                w, h, fmt, disk_sz = sz_info
                vram = w * h * 4 * 1.3333333333333333
                found.append((t, w, h, fmt, disk_sz, vram))
                total_disk += disk_sz
                total_vram += vram
            else:
                found.append((t, 0, 0, 'unknown', os.path.getsize(t), 0))
        else:
            missing.append(t)
            
    print(f'=== {sname} ===')
    print(f'Textures referenced: {len(tex_set)} (Found on disk: {len(found)}, Missing/dynamic: {len(missing)})')
    print(f'Total Disk: {total_disk / (1024*1024):.2f} MB | Est. GPU VRAM: {total_vram / (1024*1024):.2f} MB')
    for t, w, h, fmt, disk_sz, vram in found:
        print(f'  {t:45} {w}x{h:<5} ({fmt:4}) disk: {disk_sz/1024:7.1f} KB  vram: {vram/(1024*1024):6.2f} MB')
    if missing:
        print(f'  Missing/dynamic paths: {missing}')
    print()

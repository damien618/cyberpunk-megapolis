import os
import re
import json

scenes_meta = {
    'AIRPORT': {
        'title': 'Heading to the Airport (Terminal, Concourse, Gates & Apron)',
        'main_file': 'main-AIRPORT.js',
        'files': ['main-AIRPORT.js'],
        'shared_files': ['player.js', 'hair.js', 'input.js', 'controller.js', 'cameraRig.js', 'cityBoxes.js', 'cars.js', 'crowd.js', 'limbs.js'],
        'glbs': ['./chars/glb/girl.glb', './glb/visitors/woman.glb', './glb/visitors/man.glb', './glb/visitors/walk.glb', './glb/visitors/walk_m.glb', './glb/visitors/idle.glb', './glb/visitors/idle_m.glb'],
        'lights': {'Directional': 2, 'Point': 4, 'Hemisphere': 1},
        'postprocessing': 'None (standard renderer)',
        'crowd_count': '75 NPCs (17 walkers + 58 placed/seated/staff)',
    },
    'BEACH': {
        'title': 'Aller à la plage de L.A. (Santa Monica / Venice style bands)',
        'main_file': 'main-BEACH.js',
        'files': ['main-BEACH.js'],
        'shared_files': ['player.js', 'hair.js', 'input.js', 'controller.js', 'cameraRig.js', 'cityBoxes.js', 'cars.js', 'crowd.js', 'limbs.js'],
        'glbs': ['./chars/glb/girl.glb', './glb/visitors/woman.glb', './glb/visitors/man.glb', './glb/visitors/walk.glb', './glb/visitors/idle.glb'],
        'lights': {'Directional': 2, 'Point': 2, 'Hemisphere': 1},
        'postprocessing': 'None (custom sky & wash foam shaders)',
        'crowd_count': '15 NPCs (sunbathers, skaters, swimmers, ticket seller)',
    },
    'CRUISE': {
        'title': 'Croisière de luxe (Ocean liner, Casino, Atrium, Monet Gallery, Verne Museum, Ballroom, Opera/Kabuki)',
        'main_file': 'main-CRUISE.js',
        'files': ['main-CRUISE.js', 'cruiseArtsGeometry.js', 'cruiseArtsTextures.js', 'cruiseBand.js', 'cruiseGrandStair.js', 'cruiseKabuki.js', 'cruiseMonetGallery.js', 'cruiseMuseum.js', 'cruiseOpera.js'],
        'shared_files': ['player.js', 'hair.js', 'input.js', 'controller.js', 'cameraRig.js', 'cityBoxes.js', 'crowd.js', 'limbs.js', 'marineLife.js', 'islandRelief.js'],
        'glbs': ['./chars/glb/girl.glb', './glb/visitors/ballroom/Brian.glb', './glb/visitors/ballroom/Elizabeth.glb', './glb/visitors/ballroom/Joe.glb', './glb/visitors/ballroom/Leonard.glb', './glb/visitors/ballroom/Lewis.glb', './glb/visitors/ballroom/Louise.glb', './glb/visitors/ballroom/Martha.glb', './glb/visitors/ballroom/Sophie.glb', './glb/visitors/ballroom/mixamo-clips.glb', './glb/visitors/opera/James.glb', './glb/visitors/opera/Jody.glb', './glb/visitors/opera/Jones.glb', './glb/visitors/opera/Josh.glb', './glb/visitors/opera/Kate.glb', './glb/visitors/opera/Megan.glb', './glb/visitors/opera/Olivia.glb', './glb/visitors/opera/Shannon.glb'],
        'lights': {'Directional': 2, 'Point': 5, 'Hemisphere': 1},
        'postprocessing': 'None (positional audio & custom stage shaders)',
        'crowd_count': '16 dedicated GLB characters (8 ballroom dancers + 8 opera audience) + jazz band + casino NPCs',
    },
    'JUNGLE': {
        'title': 'Promenade tropicale — la cascade (Cove, Rainforest, Waterfall, Plunge Pool, Campsite)',
        'main_file': 'main-JUNGLE.js',
        'files': ['main-JUNGLE.js', 'jungleBlanket.js', 'jungleCampfire.js', 'jungleFireflies.js', 'jungleLayout.js', 'jungleLiner.js', 'jungleOcean.js', 'jungleRocks.js', 'jungleTender.js', 'jungleTerrain.js', 'jungleVegetation.js', 'jungleWaterfall.js', 'jungleWildlife.js', 'islandGeography.js', 'islandRelief.js', 'islandTerrainMaterials.js', 'islandTravel.js', 'marineLife.js'],
        'shared_files': ['player.js', 'hair.js', 'input.js', 'controller.js', 'cameraRig.js', 'cityBoxes.js', 'oceanSurface.js', 'wildlife.js', 'wildlifeBoids.js', 'wildlife*.js'],
        'glbs': ['./chars/glb/girl.glb'],
        'lights': {'Directional': 2, 'Point': 2, 'Hemisphere': 1},
        'postprocessing': 'None (procedural wind vertex shaders, firefly points, waterfall spray particles)',
        'crowd_count': '0 NPCs (solitary wilderness + wildlife boids)',
    },
    'LA': {
        'title': 'Villa LA (Bel-Air Modernist Estate, Pool Terrace, Great Room, Motor Court)',
        'main_file': 'main-LA.js',
        'files': ['main-LA.js'],
        'shared_files': ['player.js', 'hair.js', 'input.js', 'controller.js', 'cameraRig.js', 'cityBoxes.js', 'cars.js', 'carGeometry.js', 'carDetails.js'],
        'glbs': ['./chars/glb/girl.glb', './glb/animals/cat.glb', './glb/cars/coupe.glb', './glb/cars/sedan.glb', './glb/cars/suv.glb'],
        'lights': {'Directional': 1, 'Point': 7, 'Hemisphere': 1},
        'postprocessing': 'None (canvas animated TV screen)',
        'crowd_count': '1 cat (rigged/animated) + traffic vehicles',
    },
    'RESORT': {
        'title': 'Village touristique polynésien (Bora Bora / Polynesian Overwater Bungalows, Lagoon, Matisse Gallery)',
        'main_file': 'main-RESORT.js',
        'files': ['main-RESORT.js', 'resortArchitecture.js', 'resortAtmosphere.js', 'resortBackdrop.js', 'resortBar.js', 'resortBoardwalks.js', 'resortCollision.js', 'resortCorals.js', 'resortFurniture.js', 'resortGallery.js', 'resortGalleryInteraction.js', 'resortGalleryMaterials.js', 'resortGeometry.js', 'resortGuestLOD.js', 'resortGuests.js', 'resortInteractions.js', 'resortLagoon.js', 'resortLayout.js', 'resortMaterials.js', 'resortMovement.js', 'resortPools.js', 'resortProps.js', 'resortReceptionDecor.js', 'resortRestaurant.js', 'resortShrubs.js', 'resortTerrain.js', 'resortTextiles.js', 'resortVegetation.js', 'resortWildlife.js'],
        'shared_files': ['player.js', 'hair.js', 'input.js', 'controller.js', 'cameraRig.js', 'cityBoxes.js', 'islandTravel.js', 'islandGeography.js', 'islandRelief.js', 'wildlife.js'],
        'glbs': ['./chars/glb/girl.glb', './glb/visitors/woman.glb', './glb/visitors/man.glb', './glb/visitors/walk.glb', './glb/visitors/walk_m.glb', './glb/visitors/idle.glb', './glb/visitors/idle_m.glb'],
        'lights': {'Directional': 1, 'Point': 6, 'Hemisphere': 1},
        'postprocessing': 'None (spatial binning, distance culling, guest LOD, full scene disposal)',
        'crowd_count': '18 guests (LOD-swapped between full rig and static mesh)',
    },
    'SHINTO': {
        'title': 'Visit to a Shinto shrine (Grand Torii, Sando Approach, Taiko-bashi, Haiden, 5-Story Pagoda, Zen Garden)',
        'main_file': 'main-SHINTO.js',
        'files': ['main-SHINTO.js', 'turtle-hermit.js', 'kimono.js'],
        'shared_files': ['player.js', 'hair.js', 'input.js', 'controller.js', 'cameraRig.js', 'cityBoxes.js', 'cars.js', 'crowd.js', 'limbs.js', 'fauna.js'],
        'glbs': ['./chars/glb/girl.glb', './glb/visitors/man.glb', './glb/visitors/walk_m.glb', './glb/visitors/idle_m.glb', './glb/animals/cat.glb'],
        'lights': {'Directional': 2, 'Point': 7, 'Hemisphere': 1},
        'postprocessing': 'EffectComposer (RGBA16F HalfFloat RenderTarget 4x MSAA) + RenderPass + UnrealBloomPass + OutputPass',
        'crowd_count': 'Turtle Hermit (Master Roshi) + 12 shrine visitors/monks + koi fish',
    },
    'ZOO': {
        'title': 'A Trip to the Zoo (Loop Trail, Lion, Komodo, Zebra, Peacock, Aviary, Gift Shop)',
        'main_file': 'main-ZOO.js',
        'files': ['main-ZOO.js', 'zooShopProducts.js'],
        'shared_files': ['player.js', 'hair.js', 'input.js', 'controller.js', 'cameraRig.js', 'cityBoxes.js', 'cars.js', 'crowd.js', 'limbs.js', 'fauna.js'],
        'glbs': ['./chars/glb/girl.glb', './chars/glb/man.glb', './glb/animals/lion.glb', './glb/animals/peacock.glb', './glb/animals/crow.glb', './glb/animals/komodo.glb', './glb/animals/cat.glb', './glb/animals/zebra.glb', './glb/animals/fox.glb', './glb/zoo-shop/tea_set_01.gltf'],
        'lights': {'Directional': 1, 'Point': 1, 'Hemisphere': 1},
        'postprocessing': 'None',
        'crowd_count': '7 animal species + 16 zoo visitors + gift shopkeeper',
    }
}

with open('.agents/teamwork/teamwork_explorer_survey_scenes/scenes_metadata.json', 'w') as f:
    json.dump(scenes_meta, f, indent=2)

print('Generated scenes_metadata.json successfully.')

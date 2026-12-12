import * as THREE from 'three';
import { createJungleOcean } from './jungleOcean.js';
import * as layout from './resortLayout.js';
export const RESORT_OCEAN_PRESET={waveScale:.18,rippleAmp:.32,colors:{shallow:0x35dfd4,mid:0x00b1cc,deep:0x0863ac},midDepth:4,deepDepth:15,alphaShallow:.28,alphaDeep:.94,alphaRampDepth:8,reflection:.24,roughness:.27,foamBreak:-2,shoreFoam:.3,swash:{period:8,reachMin:.15,reachMax:.5,base:-.1}};
export function createResortLagoon({scene,maxAniso,skyUniforms}) {
  const normal=new THREE.TextureLoader().load('./textures/la/water_normal.jpg');normal.wrapS=normal.wrapT=THREE.RepeatWrapping;
  const ocean=createJungleOcean({scene,waterNormal:normal,maxAniso,skyUniforms,layout,preset:RESORT_OCEAN_PRESET,
    bounds:{sea:{width:2200,depth:1700,sx:200,sz:160,z:-800},foam:{x0:-192,x1:192,z0:-8,z1:12,sx:192,sz:20}}});
  const original=ocean.sea.material.onBeforeCompile;
  const lagoonLight={value:1},waterDim={value:1};
  // Clip the surface against the actual shoreline, not a rectangular land overlap.
  ocean.sea.material.onBeforeCompile = shader => {
    original(shader);
    shader.uniforms.uLagoonLight = lagoonLight;
    shader.uniforms.uWaterDim = waterDim;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uLagoonLight, uWaterDim;`)
      .replace('float seaDepth = vDepth;', `float seaDepth = vDepth;
        if (vWorldPos.z > 2.0 + 5.0*cos(vWorldPos.x*.012)+1.1*sin(vWorldPos.x*.036)+.1) discard;`)
      .replace('#include <opaque_fragment>', `
        float rim = pow(1. - clamp(dot(normalize(vViewPosition), normal), 0., 1.), 4.);
        float reef = 1. - smoothstep(.5, 6., seaDepth);
        float glint = smoothstep(.64,.93, seaMote + normal.x * .2);
        outgoingLight = mix(outgoingLight,seaCol*.85*uLagoonLight, .54 - .28 * rim);
        outgoingLight += vec3(.34,.48,.51) * glint * (.12 + rim) * uLagoonLight;
        outgoingLight *= uWaterDim;
        diffuseColor.a = mix(diffuseColor.a * (1. - reef * .14), .97, rim);
        #include <opaque_fragment>`);
  };
  ocean.setLagoonLight=(k,dim=1)=>{lagoonLight.value=k;waterDim.value=dim;};
  return ocean;
}

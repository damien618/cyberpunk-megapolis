import * as THREE from 'three';

// Inject world coordinates after batching, while retaining the existing atlas and shadow hooks.
function patch(material, tag, uniforms, declarations, modify) {
  const prior = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '|' + tag;
  material.onBeforeCompile = function(shader,renderer) {
    prior.call(this,shader,renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 streetPosition;\n' + shader.vertexShader.replace(
      '#include <worldpos_vertex>',`#include <worldpos_vertex>
      vec4 streetPoint = vec4(transformed,1.);
      #ifdef USE_BATCHING
        streetPoint = batchingMatrix * streetPoint;
      #endif
      #ifdef USE_INSTANCING
        streetPoint = instanceMatrix * streetPoint;
      #endif
      streetPosition = (modelMatrix * streetPoint).xyz;`);
    shader.fragmentShader = 'varying vec3 streetPosition;\n'+declarations+'\n'+modify(shader.fragmentShader);
  };
}

export function citySurfaces(atmosphere) {
  const lamps = [], last = new THREE.Vector3(Infinity,0,0);
  const forward=new THREE.Vector3(), bearing=new THREE.Vector3(), previous=new THREE.Vector3();
  const positions = Array.from({length:4},()=>new THREE.Vector3(0,10000,0));
  const colors = positions.map(()=>new THREE.Color(0));
  const uniforms = { roadWet:atmosphere.wet, streetNight:atmosphere.night,
    signPoints:{value:positions},signColors:{value:colors},streetTime:atmosphere.time };
  function register(mat,geo,matrix) {
    if (!/^CP_(Neon_|Signboard)/.test(mat.name)) return;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    const point = geo.boundingSphere.center.clone().applyMatrix4(matrix);
    if (point.y < .8 || point.y > 19) return;
    const color = mat.emissive.clone();
    if (mat.name.includes('Signboard')) color.setHex(point.x % 2 < 0 ? 0xff6475 : 0x72ddff);
    lamps.push({point,color,distance:0});
  }
  function update(camera) {
    if (atmosphere.wet.value < .01) return;
    forward.setFromMatrixColumn(camera.matrixWorld,2).negate();
    if (last.distanceToSquared(camera.position) < 4 && forward.dot(previous)>.96) return;
    last.copy(camera.position);
    previous.copy(forward);
    for(const light of lamps) {
      bearing.subVectors(light.point,last);
      const alignment=forward.dot(bearing.normalize());
      light.distance = last.distanceToSquared(light.point) / Math.max(.03,alignment*alignment*alignment);
    }
    lamps.sort((a,b)=>a.distance-b.distance);
    let index=0;
    for(const light of lamps){
      if(index===4)break;
      let duplicate=false;
      for(let j=0;j<index;j++) if(positions[j].distanceToSquared(light.point)<12) duplicate=true;
      if(duplicate)continue;
      positions[index].copy(light.point);
      colors[index++].copy(light.color);
    }
  }
  function road(mat) {
    patch(mat,'rain-film',uniforms,`
      uniform float roadWet,streetNight,streetTime;
      uniform vec3 signPoints[4],signColors[4];`,fragment=>fragment
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        vec2 st = streetPosition.xz;
        float film = 0.;
        float ripple = 0.;
        if(roadWet>.005 && dot(vViewPosition,vViewPosition)<2500.) {
          float basin = sin(st.x*1.6+sin(st.y*2.7)) + sin(st.y*1.27+.63*st.x)
            + .35*sin(dot(st,vec2(4.5,-2.1)));
          film = roadWet * (.21+.79*smoothstep(-.05,1.18,basin)) *
            (1.-smoothstep(24.,50.,length(vViewPosition)));
          diffuseColor.rgb *= 1.-film*.32;
          roughnessFactor = mix(roughnessFactor,.115,film);
          ripple = .018*sin(dot(st,vec2(71.,36.))+sin(st.y*45.)+streetTime*2.2);
          ripple += .035*sin(dot(st,vec2(23.,12.))+sin(st.y*14.));
        }`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        if (film>.02) {
          vec3 ray = reflect(normalize(streetPosition-cameraPosition), vec3(0.,1.,0.));
          totalEmissiveRadiance += vec3(.024,.045,.086)*film*pow(1.-abs(ray.y),2.);
          for (int i=0; i<4; i++) {
            vec3 delta = signPoints[i]-streetPosition;
            vec3 d = normalize(delta);
            float stripe = abs(ray.x*d.z-ray.z*d.x+ripple);
            float height = abs(ray.y-d.y);
            float glow = smoothstep(.18,.65,dot(ray.xz,d.xz))*(1.-smoothstep(.12,.84,height))
              * (.14*(1.-smoothstep(.0,.35,stripe))+.86*(1.-smoothstep(.01,.105,stripe)));
            totalEmissiveRadiance += signColors[i]*glow*film*(.16+.84*streetNight)
              * 2.45/(1.+.004*dot(delta,delta));
          }
        }`));
  }
  function glass(mat) {
    patch(mat,'lit-rooms',uniforms,'uniform float streetNight;',fragment=>fragment.replace(
      '#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        vec2 wall = vec2(streetPosition.x+streetPosition.z,streetPosition.y)/vec2(3.35,3.1);
        vec2 room = floor(wall);
        float seed = fract(sin(dot(mod(room,437.),vec2(41.63,19.7)))*4517.);
        float lit = smoothstep(seed-.08,seed+.08,streetNight*.72+.08);
        vec3 tint = mix(vec3(.64,.81,1.),vec3(1.,.72,.47),seed);
        totalEmissiveRadiance *= mix(vec3(.13),tint*1.12,lit);
        vec3 eye = normalize(cameraPosition-streetPosition);
        vec2 back = fract(wall+vec2(eye.x+eye.z,eye.y)*.17);
        float shade = smoothstep(.04,.11,min(back.x,1.-back.x))*smoothstep(.1,.18,back.y);
        diffuseColor.rgb *= .78 + .19*shade;
        totalEmissiveRadiance += tint*.057*lit*shade*(1.-smoothstep(19.,50.,length(vViewPosition)));`));
  }
  function grass(mat) {
    mat.customProgramCacheKey = ()=>'wind-grass';
    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms,uniforms);
      shader.vertexShader = 'uniform float streetTime,roadWet;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',`#include <begin_vertex>
        float gust=streetTime*2.1;
        #ifdef USE_BATCHING
          gust+=dot(batchingMatrix[3].xz,vec2(.31,.43));
        #endif
        transformed.xz += vec2(.085,.04)*position.y*position.y*
          (.5+roadWet+sin(gust)+.3*sin(2.42*gust));`);
    };
  }
  return {register,update,glass,grass,road};
}

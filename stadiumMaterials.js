import * as THREE from 'three';

export function stadiumFinishes(anisotropy) {
  function makeTile(sample) {
    const size = 256;
    const heights = new Float32Array(size*size);
    const colors = new Uint8Array(size*size*4);
    let seed = 7529;
    const random = () => {
      seed = (Math.imul(seed,1664525)+1013904223)>>>0;
      return seed/4294967296;
    };
    for (let y=0;y<size;y++) {
      for (let x=0;x<size;x++) {
        const i = size*y+x;
        const [height, shade] = sample(x/size,y/size,random);
        heights[i] = height;
        const gray = Math.round(THREE.MathUtils.clamp(shade,0,1)*255);
        colors.set([gray,gray,gray,255],i*4);
      }
    }
    const normals = new Uint8Array(colors.length);
    const h = (x,y) => heights[((y+size)%size)*size+(x+size)%size];
    for (let y=0;y<size;y++) {
      for (let x=0;x<size;x++) {
        const dx = (h(x-1,y)-h(x+1,y))*.62;
        const dy = (h(x,y+1)-h(x,y-1))*.62;
        const nz = 1/Math.hypot(dx,dy,1);
        normals.set([128+127*dx*nz,128+127*dy*nz,128+127*nz,255],(y*size+x)*4);
      }
    }
    function texture(data) {
      const map = new THREE.DataTexture(data,size,size);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.generateMipmaps = true;
      map.minFilter = THREE.LinearMipmapLinearFilter;
      map.magFilter = THREE.LinearFilter;
      map.anisotropy = anisotropy;
      map.needsUpdate = true;
      return map;
    }
    return {map:texture(colors),normalMap:texture(normals)};
  }

  const wave = (x,y,a,b) => Math.sin((x*a+y*b)*Math.PI*2);
  const fraction = x => x-Math.floor(x);
  const hash = (x,y) => fraction(Math.sin(x*114.5+y*62.7)*43758.5453);
  function granules(x,y) {
    let edge = 2, next = 2, stone = 0;
    const cells = 47;
    const u = x*cells, v = y*cells;
    for (let dy=-1;dy<=1;dy++) for (let dx=-1;dx<=1;dx++) {
      const i = Math.floor(u)+dx, j = Math.floor(v)+dy;
      const a = (i+cells)%cells, b = (j+cells)%cells;
      const offset = hash(a,b);
      const d = Math.hypot(i+.15+.7*offset-u,j+.15+.7*hash(b+13,a)-v);
      if (d<edge) { next=edge; edge=d; stone=offset; }
      else if (d<next) next=d;
    }
    const round = Math.min(1,(next-edge)*3.1);
    return [round*1.9+stone*.41,.53+round*.24+stone*.22];
  }
  const rubber = makeTile(granules);
  const grass = makeTile((x,y,random)=>{
    const blades = Math.pow(.5+.5*wave(x,y,52,10),4)*random();
    const tuft = .5+.5*wave(x,y,17,-23)*wave(x,y,12,11);
    return [blades*.52+random()*.32,.73+.09*blades+.13*tuft+.07*random()];
  });
  const concrete = makeTile((x,y,random)=>{
    const mottling = (.5+.5*wave(x,y,3,7)*wave(x,y,5,-2))*.13;
    const grit = random();
    const pore = grit>.965 ? -.56 : grit*.13;
    return [pore+.06*wave(x,y,13,22)*wave(x,y,7,-4),.77+mottling+.09*grit+(pore<0?-.23:0)];
  });
  const paving = makeTile((x,y,random)=>{
    const u = fraction(2*x+Math.floor(y*4)*.5), v = fraction(y*4);
    const joint = Math.min(u,1-u,v,1-v);
    const edge = THREE.MathUtils.smoothstep(joint,.012,.04);
    const fleck = random();
    const stone = .72+.11*wave(x,y,3,9)*wave(x,y,8,-2)+.16*fleck;
    return [edge*.8+fleck*.16, .37*(1-edge)+stone*edge];
  });

  // Preserve the painted plan in UV0 and sample surface grain independently
  // in UV1, at an approximately metre-scale repeat.
  function playingSurface(colorMap, tile, scale) {
    tile.normalMap.channel = 1;
    const material = new THREE.MeshStandardMaterial({
      map:colorMap,emissive:0xffffff,emissiveMap:colorMap,
      normalMap:tile.normalMap,normalScale:new THREE.Vector2(scale,scale),
      roughness:.94,side:THREE.DoubleSide,
    });
    material.userData.grain = tile.map;
    material.onBeforeCompile = shader=>{
      shader.uniforms.surfaceGrain = {value:tile.map};
      shader.fragmentShader = 'uniform sampler2D surfaceGrain;\n'+shader.fragmentShader
        .replace('#include <map_fragment>',`#include <map_fragment>
          float grain = texture2D(surfaceGrain,vNormalMapUv).r;
          diffuseColor.rgb *= mix(.46,1.12,grain);`)
        .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
          totalEmissiveRadiance *= mix(.64,1.1,grain);`);
    };
    material.addEventListener('dispose',()=>tile.map.dispose());
    return material;
  }
  return { rubber, grass, concrete, paving, playingSurface };
}

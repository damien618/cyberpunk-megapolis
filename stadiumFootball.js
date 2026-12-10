import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createMatch } from './stadiumMatch.js';

import { loadGuestRig, cloneSkinned, boneNamed, customRig } from './crowd.js?v=68';

const kits = [
  {shirt:0xf0f4fc,trim:0x2353a0,shorts:0x1d3d7c,socks:0xf0f4fc},
  {shirt:0xc21b31,trim:0xfbede0,shorts:0x221f34,socks:0xc21b31},
  {shirt:0x329e71,trim:0x174938,shorts:0x174938,socks:0x329e71},
  {shirt:0xf0ad20,trim:0x272d40,shorts:0x272d40,socks:0xf0ad20},
];

// Paint the twelve pentagons around the vertices of an icosahedron.
function footballMap() {
  const vertices = new THREE.IcosahedronGeometry(1,0).attributes.position;
  const centres = [];
  for (let i=0;i<vertices.count;i++) {
    const v = new THREE.Vector3().fromBufferAttribute(vertices,i);
    if (!centres.some(c=>c.distanceToSquared(v)<.001)) centres.push(v);
  }
  const canvas = document.createElement('canvas');
  canvas.width=256; canvas.height=128;
  const ctx = canvas.getContext('2d');
  const dir = new THREE.Vector3();
  for (let y=0;y<128;y++) for (let x=0;x<256;x++) {
    dir.setFromSphericalCoords(1,Math.PI*y/128,2*Math.PI*x/256-Math.PI/2);
    let first=-1, second=-1;
    for (const v of centres) {
      const dot=v.dot(dir);
      if (dot>first) { second=first; first=dot; }
      else if (dot>second) second=dot;
    }
    ctx.fillStyle=first-second>.24 ? '#10182c' : first-second<.009 ? '#a2abb7' : '#fffdf4';
    ctx.fillRect(x,y,1,1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  return texture;
}

function shirtNumbers() {
  const canvas = document.createElement('canvas');
  canvas.width=1024; canvas.height=384;
  const ctx=canvas.getContext('2d');
  ctx.textAlign='center';
  ctx.font='900 91px Arial';
  for (let id=0;id<22;id++) {
    const team=Math.floor(id/11), number=id%11+1;
    ctx.fillStyle=number===1 ? '#122441' : team ? '#fff' : '#10348c';
    ctx.fillText(String(number),128*(id%8)+64,128*Math.floor(id/8)+98);
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(.26,.26);
  const cells = new Float32Array(22*2);
  for (let i=0;i<22;i++) cells.set([i%8,2-Math.floor(i/8)],2*i);
  geo.setAttribute('cell', new THREE.InstancedBufferAttribute(cells,2));
  const mat = new THREE.MeshBasicMaterial({map:texture,alphaTest:.4});
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec2 cell;\n'+shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\nvMapUv = (vMapUv+cell)/vec2(8.,3.);');
  };
  return new THREE.InstancedMesh(geo,mat,22);
}

function contactShadows() {
  const canvas = document.createElement('canvas');
  canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d');
  const shade=ctx.createRadialGradient(32,32,1,32,32,32);
  shade.addColorStop(0,'rgba(8,19,22,.64)');
  shade.addColorStop(.58,'rgba(8,19,22,.32)');
  shade.addColorStop(1,'rgba(8,19,22,0)');
  ctx.fillStyle=shade;
  ctx.fillRect(0,0,64,64);
  const mat = new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false});
  return new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),mat,23);
}

function uniformMaterial(source,kit,skin,tint) {
  const material = source.clone();
  material.metalness = 0;
  material.roughness = .86;
  material.roughnessMap = null;
  material.metalnessMap = null;
  material.normalScale.set(.27,.27);
  material.transparent = false;
  material.alphaTest = .24;
  material.side = THREE.FrontSide;
  material.envMapIntensity = .48;
  const colors = {
    teamShirt:{value:new THREE.Color(kit.shirt)},
    teamTrim:{value:new THREE.Color(kit.trim)},
    teamShorts:{value:new THREE.Color(kit.shorts)},
    teamSocks:{value:new THREE.Color(kit.socks)},
    kneeSkin:{value:new THREE.Color(skin)},
    skinTint:{value:new THREE.Color(tint)},
  };
  material.customProgramCacheKey = ()=>'stadium-uniform';
  material.onBeforeCompile = shader=>{
    Object.assign(shader.uniforms,colors);
    shader.vertexShader = 'attribute float uniformPart; varying float part; varying vec3 restPosition;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nrestPosition=position; part=uniformPart;');
    const uniforms = 'varying vec3 restPosition; varying float part;\nuniform vec3 teamShirt, teamTrim, teamShorts, teamSocks, kneeSkin, skinTint;\n';
    const shading = {
      shirt:`
        float shoulder=abs(restPosition.x);
        float sleeve=(1.-smoothstep(.032,.04,abs(shoulder-.305)));
        float hem=1.-smoothstep(.923,.943,restPosition.y);
        float stripe=(1.-smoothstep(.007,.022,abs(restPosition.y-1.383+.32*shoulder)));
        float crest=step(abs(restPosition.x-.092),.024)*step(abs(restPosition.y-1.411),.029)*step(.08,restPosition.z);
        vec3 fabric=mix(teamShirt,teamTrim,max(max(sleeve,hem),crest));
        float knit=1.+.032*sin(150.*restPosition.x)*sin(200.*restPosition.y);
        diffuseColor.rgb=fabric*knit*(.79+.2*sqrt(luminance))*(1.-.2*stripe);
        diffuseColor.rgb=mix(diffuseColor.rgb,kneeSkin*(.74+.3*sqrt(luminance)),step(.43,shoulder));
      `,
      pants:`
        float shortHem=step(.73,restPosition.y);
        float sock=1.-step(.485,restPosition.y);
        float shortStripe=step(.175,abs(restPosition.x))*shortHem;
        float stripes=step(abs(restPosition.y-.46),.009)+step(abs(restPosition.y-.43),.006);
        vec3 stocking=mix(teamSocks,teamTrim,clamp(stripes,0.,1.));
        vec3 fabric=mix(mix(kneeSkin,stocking,sock),mix(teamShorts,teamTrim,shortStripe),shortHem);
        diffuseColor.rgb=fabric*(.62+.42*sqrt(luminance));
      `,
      shoes:`
        vec3 leather=mix(vec3(.018,.021,.028),teamTrim,step(.88,luminance)*.72);
        diffuseColor.rgb=leather*(.76+.25*luminance);
      `,
    };
    shader.fragmentShader=uniforms+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      float luminance = clamp(dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)),.04,1.);
      if (part<.5) diffuseColor.rgb*=skinTint;
      else if (part<1.5) { ${shading.shirt} }
      else if (part<2.5) { ${shading.pants} }
      else if (part<3.5) { ${shading.shoes} }
      else diffuseColor.rgb=teamTrim;
    `);
  };
  return material;
}

// The source meshes use one skin and one body atlas. Combine shirt, skin,
// shorts and shoes into one draw while preserving their skin weights.
function mergeKit(template) {
  let main = null;
  const pieces=[], detached=[];
  template.scene.traverse(mesh=>{
    if (!mesh.isSkinnedMesh || /hair|eyelash/i.test(mesh.name)) return;
    if (/body/i.test(mesh.name)) main=mesh;
    const name=mesh.name;
    const part=/shirts?|sweater/i.test(name) ? 1 : /pants/i.test(name) ? 2
      : /shoes|sneakers/i.test(name) ? 3 : /collar/i.test(name) ? 4 : 0;
    const geometry=mesh.geometry.clone();
    const xyz=geometry.attributes.position;
    if (part===0 && geometry.index) {
      // Samples under the kit would only add overdraw. Keep the exposed neck,
      // head and arms. The rest of the skin remains on the original asset.
      const indices=[];
      for (let n=0;n<geometry.index.count;n+=3) {
        const ids=[geometry.index.getX(n),geometry.index.getX(n+1),geometry.index.getX(n+2)];
        const visible=ids.some(i=>xyz.getY(i)>1.47 || Math.abs(xyz.getX(i))>.34);
        if (visible) indices.push(...ids);
      }
      geometry.setIndex(indices);
    }
    if (part===2) {
      for (let i=0;i<xyz.count;i++) {
        const y=xyz.getY(i);
        const cut=1-THREE.MathUtils.smoothstep(y,.71,.79);
        const shin=1-THREE.MathUtils.smoothstep(y,.39,.61);
        const x=xyz.getX(i), center=Math.sign(x)*(.107+.052*shin);
        xyz.setX(i,x+(center-x)*cut*.42);
        xyz.setZ(i,xyz.getZ(i)*(1-.18*cut));
      }
      geometry.computeVertexNormals();
    }
    geometry.setAttribute('uniformPart',new THREE.Float32BufferAttribute(new Float32Array(xyz.count).fill(part),1));
    pieces.push(geometry);
    detached.push(mesh);
  });
  const merged=mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  if (!main || !merged) throw new Error('Stadium kit meshes cannot be combined');
  main.geometry=merged;
  for (const mesh of detached) if (mesh!==main) mesh.removeFromParent();
}

function prepareAthlete(template,kit,skin,bodyTint) {
  const model = cloneSkinned(template.scene);
  model.scale.setScalar(template.fitHeight/template.measured);
  model.traverse(o=>{
    if (!o.isSkinnedMesh) return;
    o.castShadow = o.receiveShadow = false;
    o.frustumCulled = true;
    o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,.92,0),1.38);
    if (/body/i.test(o.name)) o.material=uniformMaterial(o.material,kit,skin,bodyTint);
    else o.visible=!/eyelash/i.test(o.name);
  });
  const rig=customRig(model);
  const mixer=new THREE.AnimationMixer(model);
  const run=mixer.clipAction(template.walkClip).play(), idle=mixer.clipAction(template.idleClip).play();
  return {model,rig,mixer,run,idle};
}

export async function createFootball(parent,renderer) {
  const match = createMatch();
  const group = new THREE.Group();
  group.name = 'Megapolis · Football';
  parent.add(group);
  const numbers = shirtNumbers(), shadows = contactShadows();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.145,24,16),
    new THREE.MeshStandardMaterial({map:footballMap(),roughness:.68}));
  ball.name = 'Match ball';
  group.add(numbers,shadows,ball);
  const clips='./glb/visitors/ballroom/mixamo-clips.glb';
  const results=await Promise.allSettled(['Brian','Leonard'].map((name,i)=>loadGuestRig({
    model:'./glb/visitors/ballroom/'+name+'.glb',walk:clips,idle:clips,
    walkClipName:'run',idleClipName:'idle',height:i===0?1.82:1.75,retarget:true,lit:true,renderer,
  })));
  const templates=results.flatMap(result=>result.status==='fulfilled' ? [result.value] : []);
  if (!templates.length) throw new Error('No footballer models could be loaded');
  templates.forEach(mergeKit);
  const rigs=match.players.map(({id,role,team})=>{
    const tint=[0xffffff,0xdfb394,0xd39872,0xf5dfcb,0xeccbbb,0xb8856a][(id*7)%6];
    const skin=[0xc28b6a,0xac7754,0x966247,0xb57d5f,0xbb815b,0x845d49][(id*7)%6];
    const kit=kits[role===0 ? team+2 : team];
    const athlete=prepareAthlete(templates[id%templates.length],kit,skin,tint);
    const anchor=new THREE.Group();
    anchor.add(athlete.model);
    group.add(anchor);
    const spine=boneNamed(athlete.model,athlete.rig.rig.spine[1]);
    const tag=new THREE.Object3D();
    tag.rotation.y=Math.PI;
    anchor.add(tag);
    athlete.run.time=id*.113%athlete.run.getClip().duration;
    return {...athlete,anchor,tag,spine};
  });
  for (const mesh of [numbers,shadows]) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(),51);
  }
  const shadow = new THREE.Matrix4(), inverse = new THREE.Matrix4(), transform = new THREE.Matrix4();
  function update(dt) {
    match.update(dt);
    group.updateWorldMatrix(true,false);
    inverse.copy(group.matrixWorld).invert();
    for (const p of match.players) {
      const {anchor,mixer,run,idle,rig,tag,spine}=rigs[p.id];
      const speed=Math.hypot(p.vx,p.vz);
      const moving=THREE.MathUtils.smoothstep(speed,.25,3.8);
      run.setEffectiveWeight(moving);
      run.setEffectiveTimeScale(.62+speed*.105);
      idle.setEffectiveWeight(1-moving);
      // Reapply tracks before layering a kick, dive or celebration.
      mixer.update(dt);
      const cheering=match.cheer>0 && p.team===(match.ball.z>0?0:1);
      const kick=Math.sin(p.kick/.38*Math.PI);
      if (p.kick || cheering || Math.abs(p.dive)>.12) {
        Object.assign(rig.state,{
          hip:[.1,-.13-kick*.92],knee:[-.11,-.19-kick*.15],
          arm:cheering ? [-1.4,-1.62] : [.13,-.04],
          armOut:cheering ? [.49,.61] : [1.3,1.29],
          forearm:[-.59,-.76],lean:.13+kick*.15,
        });
        rig();
      }
      anchor.position.set(p.x,cheering ? .14*Math.abs(Math.sin(match.time*6+p.id)) : .015,p.z);
      anchor.rotation.set(0,p.yaw,-p.dive*.72);
      anchor.updateMatrixWorld(true);
      anchor.worldToLocal(spine.getWorldPosition(tag.position));
      tag.position.y+=.16;
      tag.position.z-=.17;
      tag.updateMatrixWorld(true);
      numbers.setMatrixAt(p.id,transform.multiplyMatrices(inverse,tag.matrixWorld));
      shadows.setMatrixAt(p.id,shadow.makeScale(1.12,1,.77).setPosition(p.x,.019,p.z));
    }
    const b = match.ball;
    ball.position.set(b.x,b.y,b.z);
    ball.rotation.set(b.spin,0,b.spin*.37);
    const size = .42+b.y*.12;
    shadows.setMatrixAt(22,shadow.makeScale(size,1,size).setPosition(b.x,.024,b.z));
    shadows.instanceMatrix.needsUpdate=numbers.instanceMatrix.needsUpdate=true;
  }
  return {match,update};
}

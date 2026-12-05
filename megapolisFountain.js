import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createFountainChildren } from './megapolisFountainChildren.js';
import { createFountainParents } from './megapolisFountainParents.js';

export const FOUNTAIN_APPROACH = {x:-110,z:-6};
const CENTER = {x:-110,z:-21,top:-.108};
const PAD_RADIUS = 9.15;
const TAU = Math.PI*2;
const BENCH_TOP = .462;
const BENCHES = [-1,1].flatMap(side=>[-.7,4.15].map(z=>({side,x:side*8.15,z,yaw:side*.19})));

function parentSeats() {
  return [[1,-.72],[1,.48],[3,-.48]].map(([index,offset])=>{
    const {x,z,yaw,side}=BENCHES[index];
    return {x:x+Math.sin(yaw)*offset,y:BENCH_TOP,z:z+Math.cos(yaw)*offset,yaw:yaw-side*Math.PI/2};
  });
}

function solid(color,roughness=.65,metalness=0) {
  return new THREE.MeshStandardMaterial({color,roughness,metalness});
}

function buildGround(world, grade, material) {
  // The actual walking mesh follows the open lot at the rim and levels out
  // beneath the play jets. The existing roadway keeps its own surface.
  const sections=96, vertices=[], uv=[], indices=[];
  for (const [ring,radius] of [0,PAD_RADIUS,12.2].entries()) {
    for (let i=0;i<sections;i++) {
      const angle=i*TAU/sections, x=CENTER.x+radius*Math.cos(angle), z=CENTER.z+radius*Math.sin(angle);
      vertices.push(x,ring===2 ? grade(x,z)+.006 : CENTER.top,z);
      uv.push(x/4,z/4);
      if (ring===2) continue;
      const a=i+ring*sections, b=(i+1)%sections+ring*sections;
      indices.push(a,b+sections,a+sections,a,b,b+sections);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const apron=new THREE.Mesh(geometry,material);
  apron.name='Fountain · Graded pedestrian apron';
  apron.userData.prefab='Fountain pedestrian apron';
  apron.userData.sceneBuiltin=true;
  world.add(apron);
}

function ring(radius,width,y,x=0,z=0) {
  return new THREE.RingGeometry(radius-width/2,radius+width/2,80).rotateX(-Math.PI/2).translate(x,y,z);
}

function sculptureAndFurniture(parent,nozzles) {
  const paver=solid(0x899eaa,.82), basalt=solid(0x364952,.70), steel=solid(0x89b6c1,.26,.80);
  const zinc=solid(0x395260,.46,.59), wood=solid(0x684d3e,.79);
  const solidGreen=solid(0x426b4c,.92), olive=solid(0x62765b,.91);
  const pearl = new THREE.MeshBasicMaterial({color:new THREE.Color(.85,1.58,1.72),toneMapped:false});
  const warm = new THREE.MeshBasicMaterial({color:new THREE.Color(1.43,.88,.42),toneMapped:false});
  const beds=[[-7.55,-4.5],[7.55,-4.5]];
  const meshes=new Map(), barriers=[];
  function part(geometry,material,x,y,z,yaw=0) {
    geometry.rotateY(yaw).translate(x,y,z);
    (meshes.get(material)??meshes.set(material,[]).get(material)).push(geometry);
  }
  function box(material,x,y,z,w,h,d,yaw=0) {
    part(new THREE.BoxGeometry(w,h,d),material,x,y,z,yaw);
  }
  for (const [x,z] of beds) {
    box(paver,x,.27,z,1.8,.53,5.0);
    box(basalt,x,.541,z,1.57,.026,4.76);
    barriers.push({x,z,w:1.8,d:5,h:.53});
    for(let i=0;i<10;i++) {
      const zOffset=(i-4.5)*.44;
      part(new THREE.SphereGeometry(.5,8,6).scale(1.36,.63+(i%3)*.10,.83),
        i%2 ? solidGreen : olive,x+Math.sin(i*3)*.12,.72+(i%2)*.07,z+zOffset);
      for (let j=0;j<3;j++) {
        const blade=new THREE.ConeGeometry(.062,.52+((i+j)%3)*.12,3);
        blade.rotateZ((j-1)*.34).rotateY(i*1.72+j*2.6);
        part(blade,i%2 ? olive : solidGreen,x+.35*(j-1),.98,z+zOffset);
      }
    }
  }
  for (const {side,x,z,yaw} of BENCHES) {
    box(basalt,x,.17,z,.92,.34,2.95,yaw);
    for (let i=-2;i<=2;i++) box(wood,x+i*.127,BENCH_TOP-.055,z,.10,.11,3.0,yaw);
    box(warm,x-side*.438,.26,z,.028,.03,2.55,yaw);
    barriers.push({x,z,w:1,d:2.9,h:.46});
    for (const dz of [-1.7,1.72]) {
      part(new THREE.CylinderGeometry(.065,.086,.74,12),zinc,x+side*.67,.37,z+dz);
      part(new THREE.CylinderGeometry(.065,.065,.09,12),warm,x+side*.67,.65,z+dz);
    }
  }

  const sculptureZ=-6.22;
  part(new THREE.CylinderGeometry(1.38,1.53,.39,48),basalt,0,.195,sculptureZ);
  part(ring(1.36,.038,0),warm,0,.393,sculptureZ);
  barriers.push({x:0,z:sculptureZ,w:2.52,d:2.44,h:4.15});
  // Tilted stainless-steel ribs fan out above the quieter end of the water.
  for (const [i,angle] of [-.42,.06,.47].entries()) {
    const rib=new THREE.TorusGeometry(1,.044,9,80).scale(1.30-i*.13,1.86-i*.13,1.22)
      .rotateZ(angle).rotateY((i-1)*.36);
    part(rib,steel,(i-1)*.25,2.12-i*.10,sculptureZ+(i-1)*.36);
    box(zinc,(i-1)*.25,.49,sculptureZ+(i-1)*.36,.29,.26,.29);
  }
  for (const n of nozzles) {
    part(ring(.127,.049,0),steel,n.x,.024,n.z);
    part(ring(.182,.018,0),pearl,n.x,.027,n.z);
    part(new THREE.CircleGeometry(.098,16).rotateX(-Math.PI/2),basalt,n.x,.025,n.z);
  }
  for (const r of [2.4,4.72,7.36,8.94]) part(ring(r,r===8.94?.09:.028,0),zinc,0,.014,0);
  for (let i=0;i<24;i++) {
    const a=TAU*i/24;
    box(i%3===0?warm:basalt,Math.cos(a)*8.72,.013,Math.sin(a)*8.72,.24,.014,.078,-a);
  }
  for (const [mat,parts] of meshes) {
    const combined=mergeGeometries(parts,false);
    parts.forEach(geo=>geo.dispose());
    const mesh=new THREE.Mesh(combined,mat);
    mesh.name='Fountain · Urban furniture and stainless sculpture';
    parent.add(mesh);
  }
  return barriers;
}

function makePad(parent,clock) {
  const floor = solid(0x526576,.27,.15);
  floor.onBeforeCompile = shader => {
    shader.uniforms.uFountainTime=clock;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vFountain;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvFountain=position.xz;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec2 vFountain;
      uniform float uFountainTime;`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 tiles=vFountain*.73;
        vec2 joints=abs(fract(tiles-.5)-.5);
        float seam=1.0-smoothstep(.008,.028,min(joints.x,joints.y));
        float mottling=fract(sin(dot(floor(tiles),vec2(71.37,28.92)))*4276.17);
        vec2 p=vFountain;
        float a=length(p-vec2(-2.2,-1.6));
        float b=length(p-vec2(2.5,2.3));
        float ripples=pow(.5+.5*sin(a*8.7-uFountainTime*6.6),9.0)
                     +pow(.5+.5*sin(b*10.4-uFountainTime*8.3),13.0)*.62;
        float sheen=(.06+.18*(.5+.5*sin(p.y*.42+p.x*.18))) *(1.0-length(p)/13.0);
        diffuseColor.rgb*=.88+mottling*.21-seam*.37;
        diffuseColor.rgb+=vec3(.12,.23,.27)*ripples*sheen;
      `);
  };
  const mesh=new THREE.Mesh(new THREE.CircleGeometry(PAD_RADIUS,96).rotateX(-Math.PI/2),floor);
  mesh.position.y=.006;
  mesh.name='Fountain · Wet granite and ripples';
  parent.add(mesh);
}

function waterNozzles() {
  const nozzles=[];
  for (const [count,radius,lift,reach,offset] of [[12,6.03,1.52,1.72,.26],[9,4.15,2.48,0,.50],[5,1.8,3.32,0,.12]]) {
    for (let i=0;i<count;i++) {
      const a=offset+i*TAU/count;
      nozzles.push({x:Math.cos(a)*radius,z:Math.sin(a)*radius,a,lift,reach,phase:(nozzles.length*1.73)%TAU});
    }
  }
  return nozzles;
}

function jetSystem(parent,nozzles) {
  // The continuous stream and its detached droplets share the same trajectory.
  const arc=[], plume=[];
  for(let i=0;i<=10;i++) {
    const t=i/10;
    arc.push(new THREE.Vector3(t,4*t*(1-t),0));
    plume.push(new THREE.Vector3(t*t*.17,t,Math.sin(t*5)*t*.021));
  }
  const water = new THREE.MeshPhysicalMaterial({color:0xb8edff,roughness:.13,metalness:.03,clearcoat:1,
    transparent:true,opacity:.57,depthWrite:false,emissive:0x56b9e0,emissiveIntensity:.31});
  const createBank=(entries,points)=>{
    const geo=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),20,.023,7,false);
    const mesh=new THREE.InstancedMesh(geo,water,entries.length);
    mesh.name='Fountain · Animated water jets';
    mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    parent.add(mesh);
    return {mesh,entries};
  };
  const banks=[createBank(nozzles.filter(n=>n.reach),arc),createBank(nozzles.filter(n=>!n.reach),plume)];
  const count=21, xyz=new Float32Array(nozzles.length*count*3), sizes=new Float32Array(nozzles.length*count);
  const dropsGeo=new THREE.BufferGeometry();
  dropsGeo.setAttribute('position',new THREE.BufferAttribute(xyz,3).setUsage(THREE.DynamicDrawUsage));
  for(let i=0;i<sizes.length;i++) sizes[i]=.015+(i*19%17)*.0022;
  dropsGeo.setAttribute('dropSize',new THREE.BufferAttribute(sizes,1));
  const drops=new THREE.Points(dropsGeo,new THREE.ShaderMaterial({
    uniforms:{uViewport:{value:700}},transparent:true,depthWrite:false,
    vertexShader:`uniform float uViewport; attribute float dropSize;
      void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(dropSize*uViewport/max(1.0,-mv.z),1.25,9.0);
      }`,
    fragmentShader:`void main(){float r=distance(gl_PointCoord,vec2(.5));
      gl_FragColor=vec4(.70,.92,1.0,(1.0-smoothstep(.12,.50,r))*.82);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }));
  drops.name='Fountain · Droplets and splashes'; drops.frustumCulled=false;
  parent.add(drops);
  const matrix=new THREE.Matrix4(), rotation=new THREE.Quaternion(), scale=new THREE.Vector3(), pos=new THREE.Vector3();
  const up=new THREE.Vector3(0,1,0);
  function animate(time,renderHeight) {
    for (const n of nozzles) {
      const wave=.5+.5*Math.sin(time*1.64+n.a*2.3+n.phase*.32);
      const breath=.5+.5*Math.sin(time*.49+n.phase);
      n.height=n.lift*(.29+wave*.60+.11*breath);
    }
    for (const {mesh,entries} of banks) {
      entries.forEach((n,i)=>{
        pos.set(n.x,.030,n.z);
        rotation.setFromAxisAngle(up,n.reach ? -n.a+Math.PI : -n.a);
        scale.set(n.reach||.75,n.height,n.reach ? .70 : .80);
        mesh.setMatrixAt(i,matrix.compose(pos,rotation,scale));
      });
      mesh.instanceMatrix.needsUpdate=true;
    }
    let k=0;
    for (const n of nozzles) {
      const c=Math.cos(n.a), s=Math.sin(n.a);
      for (let i=0;i<count;i++) {
        const t=(time*(.82+(i%4)*.08)+i*.381+n.phase)%1;
        const spray=Math.sin(i*8.23+time*5+n.phase)*t*.15;
        const u=(n.reach ? -n.reach : .22*n.height)*t;
        const height=n.height*4*t*(1-t);
        xyz[k++]=n.x+c*u-s*spray;
        xyz[k++]=.025+height;
        xyz[k++]=n.z+s*u+c*spray;
      }
    }
    dropsGeo.attributes.position.needsUpdate=true;
    drops.material.uniforms.uViewport.value=renderHeight;
  }
  return {animate};
}

export function buildMegapolisFountain(world,grade,paving) {
  const root=new THREE.Group();
  root.name='Esplanade des jets';
  root.position.set(CENTER.x,CENTER.top,CENTER.z);
  world.add(root);
  buildGround(world,grade,paving);
  const clock={value:0}, nozzles=waterNozzles();
  makePad(root,clock);
  const barriers=sculptureAndFurniture(root,nozzles);
  const water=jetSystem(root,nozzles), children=createFountainChildren(root,.022);
  let parents;
  for(const [x,z,color] of [[-5.8,1,0x88d5ee],[5.8,1.5,0xffd6a8],[0,-5.7,0xa0e6ff]]) {
    const light=new THREE.PointLight(color,64,15,2);
    light.position.set(x,2.65,z); light.visible=false;
    root.add(light);
  }
  const lights=root.children.filter(obj=>obj.isLight);
  return {
    lights,
    async addParents(people,renderer) {
      parents=await createFountainParents(root,parentSeats(),people,renderer);
    },
    installCollisions(bw) {
      for (const {x,z,w,d,h} of barriers) bw.add({x0:CENTER.x+x-w/2,x1:CENTER.x+x+w/2,
        z0:CENTER.z+z-d/2,z1:CENTER.z+z+d/2,y0:CENTER.top,y1:CENTER.top+h,collide:true,prop:true});
    },
    update(dt,camera,renderHeight) {
      clock.value+=dt;
      // The group belongs to the city and disappears with it underground.
      const distance2=camera.position.distanceToSquared(root.position);
      const near=world.visible && distance2<85**2;
      const lit=near && distance2<42**2;
      for(const light of lights) light.visible=lit;
      parents?.update(dt,near && distance2<60**2);
      if (!near) return;
      water.animate(clock.value,renderHeight);
      children.animate(dt,clock.value);
    },
    dispose() { parents?.dispose(); },
  };
}

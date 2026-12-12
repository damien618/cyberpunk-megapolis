import * as THREE from 'three';

const COURT = {x:-58, z:50, width:26, depth:32, top:-.93};
const PLANTERS = [[-67,42],[-49,42],[-67,57],[-49,57]];

function ornamentalGrass() {
  const positions=[];
  for (let i=0;i<13;i++) {
    const angle=i*2.39996, x=Math.cos(angle), z=Math.sin(angle);
    const spread=.24+(i%4)*.11, height=.45+(i%5)*.11, width=.023+(i%3)*.008;
    const left=[-z*width,.02,x*width], right=[z*width,.02,-x*width];
    const middleLeft=[x*spread*.5-z*width,height*.58,z*spread*.5+x*width];
    const middleRight=[x*spread*.5+z*width,height*.58,z*spread*.5-x*width];
    positions.push(...left,...right,...middleLeft,...right,...middleRight,...middleLeft,
      ...middleLeft,...middleRight,x*spread,height,z*spread);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.computeVertexNormals();
  return geo;
}

export function forecourtPlacements() {
  const props = [];
  function place(p,x,z,yaw=0) {
    // Data placements mirror X on import. The fixtures remain part of the
    // normal city batches, including their street lights and collisions.
    props.push({p,t:[-x,COURT.top,z],r:[0,-Math.sin(yaw/2),0,Math.cos(yaw/2)],s:[1,1,1],forecourt:true});
  }
  for (const [x,z] of [[-67,36],[-49,64],[-67,63],[-49,37]])
    place('CP_Street_Lamp_03',x,z,x<COURT.x?-Math.PI/2:Math.PI/2);
  for (const [x,z] of PLANTERS)
    place('CP_Bench_Metal',x+(x<COURT.x?2.45:-2.45),z,x<COURT.x?Math.PI/2:-Math.PI/2);
  for (const [x,z] of [[-64.6,34.8],[-51.4,34.8],[-64.6,65.2],[-51.4,65.2]])
    place('CP_Bollard_Safety_02',x,z);
  return props;
}

export function buildForecourt(world, matFor, baseY, animateGrass) {
  const paving = matFor('CP_Deck').clone();
  paving.name='Forecourt paving';
  paving.color.setHex(0xc4c8c8);
  paving.roughness=.91;
  const edge = new THREE.MeshStandardMaterial({name:'Forecourt curbs',color:0x8c928e,roughness:.88});
  const soil = new THREE.MeshStandardMaterial({color:0x342e29,roughness:1});
  const matrix = new THREE.Matrix4();

  function batch(name,geometry,material,boxes,prop=false,decoration=false) {
    const mesh = new THREE.InstancedMesh(geometry,material,boxes.length);
    mesh.userData.prefab=name;
    if (prop) mesh.userData.prop=boxes.map(() => true);
    if (decoration) mesh.userData.skipCollide=true;
    mesh.receiveShadow=true;
    boxes.forEach(([x,y,z,w,h,d],i)=>mesh.setMatrixAt(i,matrix.makeScale(w,h,d).setPosition(x,y,z)));
    mesh.instanceMatrix.needsUpdate=true;
    mesh.computeBoundingSphere();
    world.add(mesh);
    return mesh;
  }

  function deck(name,x,front,back,width,frontY,backY) {
    const depth=back-front, centerZ=(front+back)/2;
    const geometry = new THREE.BoxGeometry(width,1,depth);
    const points=geometry.attributes.position, normals=geometry.attributes.normal, uv=geometry.attributes.uv;
    for (let i=0;i<points.count;i++) {
      const top=points.getY(i)>0, xf=points.getX(i), zf=points.getZ(i);
      const height=THREE.MathUtils.lerp(frontY,backY,(zf+depth/2)/depth);
      points.setY(i,top?height:baseY-.06);
      uv.setXY(i,(Math.abs(normals.getX(i))>.5?zf:xf)/3.2,(normals.getY(i)>.5?zf:points.getY(i))/3.2);
    }
    geometry.computeVertexNormals();
    batch(name,geometry,paving,[[x,0,centerZ,1,1,1]]);
  }

  deck('South forecourt',COURT.x,34,66,COURT.width,COURT.top,COURT.top);
  deck('South forecourt approach',COURT.x,28,34,12,-.17,COURT.top);
  const seams=[];
  for (let z=36;z<66;z+=2) seams.push([COURT.x,COURT.top+.004,z,COURT.width-.6,.006,.026]);
  for (let x=-69;x<-45;x+=2) seams.push([x,COURT.top+.003,COURT.z,.026,.004,COURT.depth]);
  const joints=new THREE.MeshStandardMaterial({name:'Forecourt paving joints',color:0x343a3d,roughness:1});
  batch('South forecourt paving joints',new THREE.BoxGeometry(1,1,1),joints,seams,false,true);
  const curbs = [];
  for (const x of [-70.72,-45.28]) curbs.push([x,COURT.top+.08,COURT.z,.3,.16,COURT.depth]);
  for (const [x,z] of PLANTERS) curbs.push([x,COURT.top+.32,z,3.8,.64,5.1]);
  batch('South forecourt planters and curbs',new THREE.BoxGeometry(1,1,1),edge,curbs,true);
  batch('South forecourt soil',new THREE.BoxGeometry(1,1,1),soil,PLANTERS.map(([x,z])=>
    [x,COURT.top+.645,z,3.52,.025,4.82]),false,true);

  const tufts=ornamentalGrass();
  const colors=[0x526850,0x746e44,0x3f6653];
  colors.forEach((color,variant)=>{
    const instances=PLANTERS.flatMap(([x,z],bed)=>Array.from({length:8},(_,i)=>[
      x+(variant-1)*.92+Math.sin(i*2.3+bed)*.23,COURT.top+.66,z+(i-3.5)*.55+Math.sin(i*8)*.16,
      .88+(i%3)*.21,.70+((i+bed+variant)%5)*.15,.85+(i%4)*.14,
    ]));
    const mat=new THREE.MeshStandardMaterial({color,roughness:.94,side:THREE.DoubleSide});
    animateGrass?.(mat);
    batch('South forecourt grasses',tufts,mat,instances,false,true);
  });
}

import * as THREE from 'three';

const CAST = [
  {size:1.04, skin:0xa86d50, hair:0x282021, top:0xefad49, shorts:0x243b52, shoe:0xf4ddc1},
  {size:.94, skin:0xe9aa82, hair:0x4e2c22, top:0xe86673, shorts:0x593954, shoe:0xd9e6ed},
  {size:1.10, skin:0x704638, hair:0x191c22, top:0x42c8bb, shorts:0x303646, shoe:0xe4c274},
  {size:1.00, skin:0xc98664, hair:0x261c23, top:0x79aaf2, shorts:0x434d67, shoe:0xf6e2d6},
];

const PLAY_PATHS = [
  [[-5,-3],[-1,-5],[2,-3],[3,0],[1,3],[-4,2]],
  [[-3,3],[-5,1],[-4,-3],[.5,-4],[2,-1],[1,2]],
  [[1,5],[5,4],[5,-1],[3,-3],[0,-1],[-2,3]],
  [[4,2],[5,-2],[2,-5],[-2,-3],[-3,1],[0,4]],
];

// Small, articulated silhouettes with their own child proportions. The rigs
// drive three shared batches for the whole group, including the accessories.
export function createFountainChildren(parent, floorY) {
  const surfaces = new THREE.MeshStandardMaterial({roughness:.73,metalness:0});
  const byShape = {
    round:{geometry:new THREE.SphereGeometry(.5,12,9),parts:[]},
    hair:{geometry:new THREE.SphereGeometry(.5,14,9,0,Math.PI*2,0,Math.PI*.61),parts:[]},
    sole:{geometry:new THREE.BoxGeometry(1,1,1),parts:[]},
  };
  const group = new THREE.Group();
  group.name = 'Fountain · Children playing';
  parent.add(group);

  function pivot(parent,x,y,z) {
    const node=new THREE.Object3D();
    node.position.set(x,y,z);
    parent?.add(node);
    return node;
  }
  function part(parent,shape,color,x,y,z,w,h,d) {
    const node=pivot(parent,x,y,z);
    node.scale.set(w,h,d);
    byShape[shape].parts.push({node,color:new THREE.Color(color)});
    return node;
  }
  const round = (p,color,x,y,z,w,h,d) => part(p,'round',color,x,y,z,w,h,d);
  const kids = CAST.map((outfit,index)=>{
    const root=pivot(null,0,floorY,0);
    root.scale.setScalar(outfit.size);
    const {skin,hair,top,shorts,shoe}=outfit;
    const torso=pivot(root,0,.62,0);
    round(torso,top,0,.076,0,.308,.304,.178);
    round(torso,top,0,-.033,0,.274,.145,.164);
    round(root,shorts,0,.511,0,.275,.145,.178);
    round(torso,skin,0,.223,0,.083,.101,.078);
    const head=pivot(torso,0,.369,.014);
    round(head,skin,0,0,0,.234,.261,.218);
    part(head,'hair',hair,0,.031,-.018,.244,.243,.229).rotation.x=.20;
    if(index===1 || index===3) {
      round(head,hair,.089,.048,-.089,.107,.099,.098);
      if(index===1) round(head,hair,-.089,.052,-.09,.098,.101,.10);
      else round(head,hair,0,-.024,-.095,.105,.17,.10);
    }
    round(head,skin,0,-.011,.108,.043,.039,.037);
    round(head,0x743f39,0,-.050,.092,.057,.015,.029);
    const arms=[], legs=[];
    for (const side of [-1,1]) {
      round(head,skin,side*.112,-.004,0,.033,.062,.047);
      round(head,0x312a2b,side*.043,.022,.097,.019,.016,.013);
      const shoulder=pivot(torso,side*.14,.16,0);
      round(shoulder,top,0,-.05,0,.093,.132,.096);
      round(shoulder,skin,0,-.133,0,.065,.132,.067);
      const elbow=pivot(shoulder,0,-.193,0);
      round(elbow,skin,0,-.062,0,.055,.134,.058);
      round(elbow,skin,0,-.129,.003,.064,.076,.065);
      arms.push({shoulder,elbow,side});
      const hip=pivot(root,side*.069,.517,0);
      round(hip,shorts,0,-.073,0,.131,.205,.147);
      round(hip,skin,0,-.181,0,.077,.126,.078);
      const knee=pivot(hip,0,-.216,0);
      round(knee,skin,0,-.090,0,.072,.191,.079);
      const foot=pivot(knee,0,-.218,0);
      round(foot,shoe,0,-.026,.041,.093,.088,.168);
      part(foot,'sole',0xe8ddd0,0,-.069,.043,.081,.017,.142);
      legs.push({hip,knee,foot});
    }
    const track=new THREE.CatmullRomCurve3(PLAY_PATHS[index].map(([x,z])=>new THREE.Vector3(x,0,z)),true);
    return {root,head,arms,legs,track,phase:index*.207+.11,gait:index*1.7,yaw:0};
  });

  for (const [name,shape] of Object.entries(byShape)) {
    shape.mesh = new THREE.InstancedMesh(shape.geometry,surfaces,shape.parts.length);
    shape.mesh.name = 'Fountain children · '+name;
    shape.mesh.frustumCulled=false;
    shape.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    shape.parts.forEach(({color},i)=>shape.mesh.setColorAt(i,color));
    shape.mesh.instanceColor.needsUpdate=true;
    group.add(shape.mesh);
  }

  const position=new THREE.Vector3(), tangent=new THREE.Vector3();
  function animate(dt,time) {
    for (const [i,kid] of kids.entries()) {
      const {root,track,head,arms,legs}=kid;
      const playing=Math.pow(Math.max(0,Math.sin(time*1.10+i*2.7)),4);
      const pace=1.28+i*.16-playing*1.0;
      kid.phase=(kid.phase+pace*dt/track.getLength())%1;
      kid.gait+=dt*(4.4+3.3*pace);
      track.getPointAt(kid.phase,position); track.getTangentAt(kid.phase,tangent);
      const yaw=Math.atan2(tangent.x,tangent.z);
      kid.yaw+=Math.atan2(Math.sin(yaw-kid.yaw),Math.cos(yaw-kid.yaw))*(1-Math.exp(-9*dt));
      const hop=playing*Math.pow(Math.max(0,Math.cos(time*7+i)),8)*.16;
      root.position.set(position.x,floorY+hop+.022*Math.abs(Math.sin(kid.gait))*(1-playing),position.z);
      root.rotation.set(.08*(1-playing),kid.yaw,Math.sin(kid.gait)*.05);
      head.rotation.y=Math.sin(time*1.4+i)*.26;
      for (let j=0;j<2;j++) {
        const gait=Math.sin(kid.gait+j*Math.PI), stride=gait*(1-.82*playing);
        const {hip,knee,foot}=legs[j], {shoulder,elbow,side}=arms[j];
        hip.rotation.x=stride*.68+hop*.75;
        knee.rotation.x=Math.max(0,-stride)*.68+hop*1.4;
        foot.rotation.x=-hip.rotation.x-knee.rotation.x;
        shoulder.rotation.x=-stride*.80-playing*(.94+.34*Math.sin(time*10+i+j));
        shoulder.rotation.z=side*(.10+playing*.73);
        elbow.rotation.x=-.19-Math.max(0,stride)*.36-playing*.28;
      }
      root.updateMatrixWorld(true);
    }
    for (const {mesh,parts} of Object.values(byShape)) {
      parts.forEach(({node},i)=>mesh.setMatrixAt(i,node.matrixWorld));
      mesh.instanceMatrix.needsUpdate=true;
    }
  }
  animate(1/60,0);
  return {group,animate};
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Paved recess between the loading ramp and the apartment block on Avenue Ouest.
const X = -39.8, Z = 9.55;
const TAU = Math.PI * 2;
const radial = (a, r, y) => new THREE.Vector3(Math.sin(a)*r, y, Math.cos(a)*r);

function buildSeating(add, bw, {graphite, steel, cedar, amber, jade}) {
  const contacts = [[0,0,0,3.2,3.2]];
  const benches = [];
  function barrier(x, z, w, d, h, yaw, camBlock) {
    const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
    const dx = (c*w + s*d)/2, dz = (s*w + c*d)/2;
    const obb = {x,z,w,d,yaw};
    bw.add({x0:x-dx, x1:x+dx, z0:z-dz, z1:z+dz, y0:0, y1:h,
      obb, collide:true, prop:true, camBlock});
    return obb;
  }
  // An inset light strip around a stepped, brushed metal tree well.
  for (const [radius, y, height, material] of [
    [1.04,.045,.11,graphite], [.96,.115,.035,steel], [.91,.157,.055,jade],
    [.96,.215,.07,graphite], [.93,.268,.036,steel], [.78,.295,.035,graphite],
  ]) add(material, new THREE.CylinderGeometry(radius,radius,height,64).translate(0,y,0));
  for (let i=0; i<48; i++) {
    add(i%4 ? steel : jade, new THREE.BoxGeometry(.024,.012,.27)
      .translate(0,.315,.61).rotateY(i*TAU/48));
  }
  barrier(X,Z,1.8,1.8,.32,0,false);
  barrier(X,Z,.78,.78,3.55,0,true);

  // The backs face the trunk. Keep the four cardinal approaches open.
  for (let i=0; i<4; i++) {
    const yaw = (i+.5)*TAU/4;
    const center = radial(yaw,2.64,0);
    function plank(material, x,y,z, w,h,d, tilt=0) {
      const piece = new THREE.BoxGeometry(w,h,d);
      if (material === cedar) {
        const uv = piece.attributes.uv;
        for (let k=0; k<uv.count; k++) uv.setY(k,uv.getY(k)*.06 + y + z);
      }
      add(material, piece.rotateX(tilt).translate(x,y,z).rotateY(yaw+Math.PI)
        .translate(center.x,0,center.z));
    }
    for (const x of [-.79,.79]) {
      plank(graphite, x,.21,0, .13,.44,.49);
      plank(steel, x,.02,0, .22,.10,.59);
      plank(steel, x,.615,.285, .074,.63,.055,.16);
    }
    plank(graphite, 0,.37,0, 2.13,.09,.55);
    plank(amber, 0,.361,-.278, 1.99,.028,.012);
    const seatY = .45, thickness = .075;
    for (let j=-2; j<=2; j++) plank(cedar, 0,seatY,j*.119, 2.18,thickness,.106);
    for (let j=0; j<3; j++) plank(cedar, 0,.61+j*.126,.245+j*.02, 2.18,.108,.053,.16);
    plank(steel, 0,.935,.3, 2.2,.032,.069,.16);
    const bounds = barrier(X+center.x,Z+center.z,2.18,.67,.95,yaw,false);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    // The hips settle 10 cm behind the pose anchor, near the middle slat.
    const seat = {
      type:'sit', label:'E · S’asseoir sur le banc', exitLabel:'E · Se relever',
      x:bounds.x+.12*s, z:bounds.z+.12*c, y:seatY+thickness/2,
      yaw, approachY:0,
      pose:{hipRise:.135, back:-.10, shinLean:0, packOnSeat:true},
      camera:{yaw:yaw+1.04, pitch:-.19, distance:2.85, lookHeight:.46, minY:.7},
    };
    benches.push({bounds, c, s, seat});
    contacts.push([center.x,0,center.z,3.3,1.35,yaw]);
  }
  function seatAt(pos) {
    if (Math.abs(pos.y)>.45 || Math.abs(pos.x-X)>5 || Math.abs(pos.z-Z)>5) return null;
    let nearest = null, best = .98;
    for (const {bounds, c, s, seat} of benches) {
      const dx = pos.x-bounds.x, dz = pos.z-bounds.z;
      const along = Math.max(0, Math.abs(dx*c-dz*s)-bounds.w/2);
      const across = Math.max(0, Math.abs(dx*s+dz*c)-bounds.d/2);
      const gap = Math.hypot(along,across);
      if (gap < best) {
        best = gap;
        nearest = seat;
      }
    }
    return nearest;
  }
  return {contacts,seatAt};
}

// A folded, translucent-looking blade. Its facets brighten from socket to tip.
function leafGeometry() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([
    0,0,0,  -.22,.02,.4,  0,.105,.48,  .22,.02,.4,
    -.13,-.04,.74,  .13,-.04,.74,  0,-.17,1,
  ],3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute([
    .13,.21,.23, .42,.60,.69, 1,1,1, .34,.42,.49,
    .95,1.21,.86, .65,.93,.75, 2.5,2.4,1.55,
  ],3));
  geo.setIndex([0,1,2, 0,2,3, 1,4,2, 2,5,3, 4,6,2, 2,6,5]);
  return geo;
}

function buildCrown(root, add, {steel, jade, pearl}) {
  let seed = 375;
  const random = () => (seed = Math.imul(1664525,seed) + 1013904223 >>> 0) / 4294967296;
  const limbs = 13, forks = 5, sprays = 8, blades = 10;
  const leaves = new THREE.InstancedMesh(leafGeometry(),
    new THREE.MeshBasicMaterial({vertexColors:true, side:THREE.DoubleSide}),
    limbs*forks*sprays*blades);
  leaves.name = 'Feuillage de verre · Émeraude';
  const pose = new THREE.Object3D(), tint = new THREE.Color();
  let index = 0;
  function spray(tip, hue) {
    pose.position.copy(tip);
    for (let j=0; j<blades; j++) {
      const length = .23 + random()*.25;
      pose.rotation.set(random()*1.28-.88, j*2.4 + random()*.45, random()-.5, 'YXZ');
      pose.scale.set(length*(.8+random()*.4),length,length);
      pose.updateMatrix();
      leaves.setMatrixAt(index,pose.matrix);
      tint.setHSL(hue+random()*.055, .92, .42).multiplyScalar(.34+random()*.94);
      leaves.setColorAt(index++,tint);
    }
  }

  // Taper the metal conduits along their centreline, carrying a thin optical
  // fibre along the outside of each one from the plinth to the first fork.
  function conduit(points, start, end, lit=false) {
    const straight = points.length === 2;
    const curve = straight ? new THREE.LineCurve3(...points) : new THREE.CatmullRomCurve3(points);
    const segments = straight ? 1 : lit ? 24 : 6, sides = lit ? 9 : 5;
    const tube = new THREE.TubeGeometry(curve,segments,1,sides,false);
    const {position, normal} = tube.attributes;
    const trace = [], n = new THREE.Vector3();
    for (let i=0; i<=segments; i++) {
      const t = i/segments, center = curve.getPointAt(t);
      const radius = THREE.MathUtils.lerp(start,end,t);
      for (let j=0; j<=sides; j++) {
        const k = i*(sides+1)+j;
        n.fromBufferAttribute(normal,k).multiplyScalar(radius).add(center);
        position.setXYZ(k,n.x,n.y,n.z);
        if (lit && j===0) trace.push(n.clone());
      }
    }
    add(steel,tube);
    if (lit) add(jade,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trace),24,.014,5));
  }

  for (let i=0; i<limbs; i++) {
    const a = i*2.4, level = i/(limbs-1);
    const y = 3.45 + level*2.43 + random()*.28;
    const reach = 2.6 - level*level*2.3 + random()*.35;
    const fork = radial(a,reach*.72,y-.54);
    conduit([radial(a-1.6,.47,.29), radial(a-1.25,.236,.84),
      radial(a-.66,.24,1.61), radial(a-.28,.45,2.24+level*1.14),
      radial(a-.12,reach*.48,y-.87), fork], .103,.047,true);
    for (let j=0; j<forks; j++) {
      const angle = a + (j-2)*.34;
      const tip = fork.clone().add(radial(angle, .48+random()*.52, .31+random()*.51));
      const elbow = fork.clone().lerp(tip,.63);
      elbow.y -= .16;
      conduit([fork,elbow,tip],.055,.019);
      const hue = .345 + random()*.062 - level*.064;
      for (let k=0; k<sprays; k++) {
        const end = tip.clone().add(radial(k*2.4,.51*Math.sqrt(k/sprays),random()*.47-.12));
        conduit([tip,end],.019,.008);
        spray(end,hue);
      }
      // Short hanging strings of pin lights below the outermost branches.
      if (j%2 || level>.78) continue;
      const drop = Math.min(tip.y-2.44, .44 + random()*1.08);
      add(jade, new THREE.CylinderGeometry(.006,.006,drop,5)
        .translate(tip.x,tip.y-drop/2,tip.z));
      for (let k=0; k<4; k++) {
        add(pearl,new THREE.OctahedronGeometry(k===0 ? .045 : .022)
          .scale(1,k===0 ? 2 : 1,1).translate(tip.x,tip.y-drop*(1-k*.22),tip.z));
      }
    }
  }
  root.add(leaves);
}

export function buildLightTree(world,bw) {
  const root = new THREE.Group();
  root.name = 'Arbre lumineux · Avenue Ouest';
  root.position.set(X,0,Z);
  world.add(root);
  const grain = new THREE.TextureLoader().load('./textures/nature/wood_diff.jpg');
  grain.colorSpace = THREE.SRGBColorSpace;
  grain.wrapT = THREE.RepeatWrapping;
  grain.anisotropy = 4;
  const materials = {
    graphite:new THREE.MeshStandardMaterial({color:0x213341,metalness:.62,roughness:.43}),
    steel:new THREE.MeshStandardMaterial({color:0x86a8a2,metalness:.72,roughness:.32}),
    cedar:new THREE.MeshStandardMaterial({map:grain,color:0xffbc89,roughness:.64}),
    jade:new THREE.MeshBasicMaterial({color:new THREE.Color(.14,2.5,.84)}),
    pearl:new THREE.MeshBasicMaterial({color:new THREE.Color(2.4,4.2,1.55)}),
    amber:new THREE.MeshBasicMaterial({color:new THREE.Color(2.3,1.12,.42)}),
  };
  const batches = new Map();
  function add(material, geometry) {
    if (!batches.has(material)) batches.set(material,[]);
    // The octahedral pin lights are the only non-indexed primitives.
    if (!geometry.index) geometry.setIndex(Array.from({length:geometry.attributes.position.count},(_,i)=>i));
    batches.get(material).push(geometry);
  }
  const seating = buildSeating(add,bw,materials);
  buildCrown(root,add,materials);
  for (const [material,parts] of batches) {
    const merged = mergeGeometries(parts);
    root.add(new THREE.Mesh(merged,material));
    for (const part of parts) part.dispose();
  }
  const lamp = new THREE.PointLight(0x52ff96,52,7.5,2);
  lamp.position.set(0,2.62,0);
  root.add(lamp);
  return {root,lamp,...seating};
}

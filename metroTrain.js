import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildMetroCab } from './metroCab.js';
import { mineralSurface } from './metroFinishes.js';

export const COACH_PITCH = 18.58;
export const DOORS = [-4.6,0,4.6];
export const DOOR_HALF_WIDTH = 1.02;
export const CABIN_FLOOR = .05;
export const CABIN_WALL_Z = 1.585;

export function coachBounds(coach) {
  return [coach < 0 ? -7.40 : -9.14, coach > 0 ? 7.40 : 9.14];
}

export function coachWallSpans(left, right) {
  return DOORS.map((door,i) => [i ? DOORS[i-1]+DOOR_HALF_WIDTH : left, door-DOOR_HALF_WIDTH])
    .concat([[DOORS.at(-1)+DOOR_HALF_WIDTH,right]]);
}

function roundOutline(path, width, height, radius, centerY = 0) {
  const x = width/2, bottom = centerY-height/2, top = centerY+height/2;
  path.moveTo(-x+radius,bottom);
  path.lineTo(x-radius,bottom);
  path.quadraticCurveTo(x,bottom,x,bottom+radius);
  path.lineTo(x,top-radius);
  path.quadraticCurveTo(x,top,x-radius,top);
  path.lineTo(-x+radius,top);
  path.quadraticCurveTo(-x,top,-x,top-radius);
  path.lineTo(-x,bottom+radius);
  path.quadraticCurveTo(-x,bottom,-x+radius,bottom);
  return path;
}

function roundedPanel(width, height, radius) {
  return new THREE.ShapeGeometry(roundOutline(new THREE.Shape(),width,height,radius),8);
}

function windowPanels(width, height, radius) {
  const frame = roundOutline(new THREE.Shape(),width,height,.045);
  frame.holes.push(roundOutline(new THREE.Path(),width-.095,height-.095,radius));
  return {outer:new THREE.ShapeGeometry(frame,8), inner:roundedPanel(width-.09,height-.09,radius)};
}

function seatGeometry(express) {
  const seat = new THREE.Shape();
  seat.moveTo(-.17,.218);
  seat.bezierCurveTo(-.22,.216,-.231,.155,-.228,.066);
  seat.bezierCurveTo(-.229,-.031,-.252,-.15,-.194,-.21);
  seat.bezierCurveTo(-.135,-.268,.135,-.268,.194,-.21);
  seat.bezierCurveTo(.252,-.15,.229,-.031,.228,.066);
  seat.bezierCurveTo(.231,.155,.22,.216,.17,.218);
  seat.closePath();

  const back = new THREE.Shape();
  back.moveTo(-.145,0);
  back.bezierCurveTo(-.216,.025,-.155,.145,-.191,.255);
  back.bezierCurveTo(-.214,.357,-.236,.488,-.142,.522);
  back.bezierCurveTo(-.071,.55,.071,.55,.142,.522);
  back.bezierCurveTo(.236,.488,.214,.357,.191,.255);
  back.bezierCurveTo(.155,.145,.216,.025,.145,0);
  back.closePath();

  const bevelSegments = express ? 1 : 2;
  const base = new THREE.ExtrudeGeometry(seat,{
    depth:.036,bevelEnabled:true,bevelThickness:.016,bevelSize:.017,bevelSegments,curveSegments:express ? 3 : 4,
  }).rotateX(-Math.PI/2);
  const rest = new THREE.ExtrudeGeometry(back,{
    depth:.041,bevelEnabled:true,bevelThickness:.017,bevelSize:.02,bevelSegments,curveSegments:express ? 3 : 5,
  });
  const points = rest.getAttribute('position');
  // The wings curve around the passenger while the upper back leans out.
  for (let i=0;i<points.count;i++) {
    const x=points.getX(i), y=points.getY(i);
    points.setZ(i,points.getZ(i)-.20*y+.066*(x/.246)**2 + .025*Math.sin(Math.PI*y/.55));
  }
  const smooth = geometry => {
    geometry.deleteAttribute('normal');
    geometry.deleteAttribute('uv');
    const welded = mergeVertices(geometry, .00001);
    welded.computeVertexNormals();
    geometry.dispose();
    return welded;
  };
  return {base:smooth(base), rest:smooth(rest)};
}

function panel(parent, geometry, material, x,y,z,yaw=0) {
  const mesh = new THREE.Mesh(geometry,material);
  mesh.position.set(x,y,z);
  mesh.rotation.y = yaw;
  parent.add(mesh);
  return mesh;
}

export function buildMetroTrain(root, express, {box,batch,solid,lamp,sign}) {
  const car = new THREE.Group(), body = new THREE.Group();
  car.name = express ? 'M2 · Express' : 'M2 · Navette';
  car.add(body);
  root.add(car);
  const b = (...args) => box(body,...args);
  const livery = solid(express ? 0x984f3f : 0x218879, .38, .20);
  const ivory = solid(0xc4cdca,.36,.19);
  const skirt = solid(0x5d696a,.28,.35);
  const stainless = solid(0xa6aeae,.30,.45);
  const underframe = solid(0x2b3135,.25,.35);
  const gasket = solid(0x222b31,.28,.12);
  gasket.side = THREE.DoubleSide;
  const upholstery = solid(express ? 0x84666e : 0x497891,.43,.10);
  upholstery.roughness = .81;
  const seatShell = solid(express ? 0x48424b : 0x354752,.25,.12);
  const transitSeat = seatGeometry(express);
  transitSeat.base.computeBoundingBox();
  const cushionHeight = .507, cushionScaleY = .84;
  const seatTop = cushionHeight + transitSeat.base.boundingBox.max.y*cushionScaleY;
  const seats = [[],[],[]];
  const hanger = new THREE.CylinderGeometry(.026,.034,.44,12);
  const lampWhite = lamp(0xdcd9ca);
  const tailRed = new THREE.Color(0xd85b47);
  const darkLamp = new THREE.Color(0x544850);
  const endLights = [-1,1].map(() => ({headlight:lamp(0x544850), marker:lamp(0x544850)}));
  const amber = lamp(0xd8a96d);
  const glass = new THREE.MeshStandardMaterial({color:0x9db6bc,transparent:true,opacity:.22,
    roughness:.21,metalness:.18,depthWrite:false,side:THREE.DoubleSide});
  const darkGlass = solid(0x233640,.38,.32);
  const cabGlass = new THREE.MeshPhysicalMaterial({
    color:0x344c5a,emissive:0x142632,emissiveIntensity:.3,
    metalness:.49,roughness:.17,clearcoat:.65,clearcoatRoughness:.20,
  });
  // All platform leaves move together, so each sliding direction can share a batch.
  const doorBanks = express ? [] : [-1,1].map(direction => {
    const group=new THREE.Group();
    car.add(group);
    return {group,direction};
  });
  const routeDisplays = [], displays = [];
  const floor = mineralSurface('#4e5357', ['#626a6f','#878b8b','#414447'], null, 2.05);
  floor.emissiveIntensity = .42;
  floor.userData.metresPerTile = 1.65;
  const roof = new THREE.Shape();
  roof.moveTo(-1.61,2.50);
  roof.quadraticCurveTo(-1.58,2.85,-1.34,2.96);
  roof.quadraticCurveTo(-1.02,3.10,0,3.10);
  roof.quadraticCurveTo(1.02,3.10,1.34,2.96);
  roof.quadraticCurveTo(1.58,2.85,1.61,2.50);
  roof.lineTo(-1.61,2.50);
  const roofGeometry = new THREE.ExtrudeGeometry(roof,{depth:1,bevelEnabled:false,curveSegments:12});
  const handhold = new THREE.TorusGeometry(.081,.012,8,16);
  const wheel = new THREE.CylinderGeometry(.31,.31,.14,18);
  const hub = new THREE.CylinderGeometry(.105,.105,.17,12);
  const glazing = new Map();

  function windowAt(parent, width, height, radius, x,y,z,side) {
    const key=`${width}:${height}:${radius}`;
    if (!glazing.has(key)) glazing.set(key,windowPanels(width,height,radius));
    const {outer,inner}=glazing.get(key), yaw=side===1?0:Math.PI;
    panel(parent,outer,gasket,x,y,z,yaw);
    panel(parent,inner,glass,x,y,z+.013*side,yaw);
  }

  const doorShape=roundOutline(new THREE.Shape(),.997,2.32,.105);
  doorShape.holes.push(roundOutline(new THREE.Path(),.711,1.235,.123,.305));
  const doorSkin=new THREE.ExtrudeGeometry(doorShape,{
    depth:.028,bevelEnabled:true,bevelSize:.014,bevelThickness:.012,bevelSegments:2,curveSegments:8,
  });
  const doorInterior=new THREE.ShapeGeometry(doorShape,10);
  const doorLower=roundedPanel(.99,.733,.072);
  const doorSeal=roundOutline(new THREE.Shape(),2.16,2.47,.183);
  doorSeal.holes.push(roundOutline(new THREE.Path(),2.035,2.35,.143));
  const doorway=new THREE.ShapeGeometry(doorSeal,10);
  const pushButton=new THREE.CircleGeometry(.032,18);
  const buttonBezel=new THREE.CircleGeometry(.053,18);
  const cabAccess=roundedPanel(.65,2.13,.086);
  const cabSideGlass=roundedPanel(.36,1.28,.071);

  for (const coach of [-1,0,1]) {
    const ox=coach*COACH_PITCH;
    // Cull seats by coach independently of the full length of the body.
    const seatBatch = new THREE.Group();
    seatBatch.name = 'Sièges · Voiture ' + (coach+2);
    seatBatch.position.x = ox;
    car.add(seatBatch);
    const [left,right]=coachBounds(coach);
    const span=right-left, mid=ox+(left+right)/2;
    const roofMesh = new THREE.Mesh(roofGeometry,ivory);
    roofMesh.rotation.y = Math.PI/2;
    roofMesh.position.x = ox+left;
    roofMesh.scale.z = span;
    body.add(roofMesh);
    b(mid,-.145,0,span,.29,3.24,skirt);
    b(mid,CABIN_FLOOR/2,0,span,CABIN_FLOOR,3.24,floor);
    for (const bogie of [-6.25,6.25]) {
      b(ox+bogie,-.42,0,2.62,.31,2.04,underframe);
      for (const axle of [-.77,.77]) {
        for (const side of [-1,1]) {
          const tyre = new THREE.Mesh(wheel,underframe);
          tyre.rotation.x = Math.PI/2;
          tyre.position.set(ox+bogie+axle,-.51,side*.78);
          body.add(tyre);
          const center = new THREE.Mesh(hub,skirt);
          center.position.copy(tyre.position);
          center.rotation.copy(tyre.rotation);
          body.add(center);
        }
      }
    }
    for (const x of [-3.6,.18,2.36]) b(ox+x,-.37,0,1.41,.4,1.63,underframe);
    b(mid,2.48,0,span-.09,.109,2.95,ivory);
    for (const x of [-5.8,0,5.8]) b(ox+x,2.413,0,3.01,.029,.21,lampWhite);

    for (const side of [-1,1]) {
      const z=side*CABIN_WALL_Z, yaw=side===1?0:Math.PI;
      const wallEnds = [coach<0 ? left+.70 : left,coach>0 ? right-.70 : right];
      for (const [low,high] of coachWallSpans(...wallEnds)) {
        const width=high-low, x=ox+(low+high)/2;
        b(x,.425,z,width,.85,.117,ivory);
        b(x,.99,z,width,.287,.117,livery);
        b(x,2.307,z,width,.393,.117,livery);
        b(x,2.492,z,width,.075,.12,ivory);
        const panes=width>2.9?2:1, windowWidth=width/panes;
        for (let j=0; j<=panes; j++)
          b(ox+low+j*windowWidth,1.62,z,.168,.995,.117,livery);
        for (let j=0; j<panes; j++) {
          const paneX=ox+low+(j+.5)*windowWidth;
          windowAt(body,windowWidth-.153,1.04,.145,paneX,1.62,z+.057*side,side);
        }
        const capacity=Math.max(1,Math.floor((width-.27)/.53));
        const spacing=.525;
        const seatYaw=side===1?Math.PI:0;
        for (let j=0;j<capacity;j++) {
          const seatX=x+(j-(capacity-1)/2)*spacing;
          const cushionZ=z-side*.365;
          panel(seatBatch,transitSeat.base,seatShell,seatX-ox,.462,z-side*.36,seatYaw);
          panel(seatBatch,transitSeat.base,upholstery,seatX-ox,cushionHeight,cushionZ,seatYaw).scale.set(.957,cushionScaleY,.943);
          panel(seatBatch,transitSeat.rest,seatShell,seatX-ox,.528,z-side*.178,seatYaw);
          panel(seatBatch,transitSeat.rest,upholstery,seatX-ox,.541,z-side*.217,seatYaw).scale.set(.893,.929,.619);
          if (!express) seats[coach+1].push({x:seatX,y:seatTop,z:cushionZ,yaw:seatYaw,side});
        }
        const rail=new THREE.Mesh(new THREE.CylinderGeometry(.041,.041,.44+(capacity-1)*spacing,12),underframe);
        rail.position.set(x,.415,z-side*.35);
        rail.rotation.z=Math.PI/2;
        body.add(rail);
        for (const supportX of capacity===1?[x]:[x-(capacity-1)*spacing*.37,x+(capacity-1)*spacing*.37]) {
          const bracket=panel(body,hanger,skirt,supportX,.287,z-side*.256);
          bracket.rotation.x=-side*.86;
        }
      }

      if (coach) {
        const accessX=ox+coach*(7.40-.35);
        b(accessX,.45,z,.73,.90,.12,ivory);
        b(accessX,1.68,z,.73,1.57,.12,livery);
        panel(body,cabAccess,gasket,accessX,1.20,z+.059*side,yaw);
        panel(body,cabAccess,livery,accessX,1.20,z+.066*side,yaw).scale.setScalar(.962);
        panel(body,doorLower,ivory,accessX,.45,z+.075*side,yaw).scale.set(.605,.90,1);
        panel(body,cabSideGlass,darkGlass,accessX,1.57,z+.076*side,yaw);
        b(accessX+coach*.237,1.12,z+.093*side,.034,.256,.025,stainless);
      }

      for (const opening of DOORS) {
        const x=ox+opening, moves=!express && side===1;
        panel(body,doorway,gasket,x,1.215,z+.07*side,yaw);
        for (const direction of [-1,1]) {
          const leaf=new THREE.Group();
          const closed=x+direction*.506, inset=z+.045*side;
          leaf.position.set(closed,0,inset);
          leaf.rotation.y=yaw;
          (moves ? doorBanks[(direction+1)/2].group : body).add(leaf);
          panel(leaf,doorSkin,livery,0,1.216,0);
          const lining=panel(leaf,doorInterior,ivory,0,1.216,-.013,Math.PI);
          lining.scale.setScalar(.977);
          panel(leaf,doorLower,ivory,0,.451,.045);
          windowAt(leaf,.799,1.327,.123,0,1.521,.045,1);
          const localDirection=direction*side;
          panel(leaf,buttonBezel,gasket,-localDirection*.358,.878,.044);
          panel(leaf,pushButton,stainless,-localDirection*.358,.878,.050);
        }
        b(x,.045,z,2.14,.085,.24,stainless);
        if (!express) sign(body,x,2.35,z-side*.17,1.65,.18,'M2    ●━━━━━●','', '#a8d7ce',side===1);
        b(x+1.04,2.31,z+.071*side,.062,.047,.021,amber);
        b(x+1.18,1.23,z-side*.33,.045,2.37,.045,stainless);
      }
      b(mid,2.29,z-side*.86,span-.70,.045,.045,stainless);
      for (const h of [-6.53,-2.62,2.62,6.53]) {
        const x=ox+h;
        b(x,1.22,z-side*.85,.046,2.44,.046,stainless);
        if (!express) {
          b(x+.31,2.22,z-side*.86,.019,.13,.021,gasket);
          const grip = new THREE.Mesh(handhold,stainless);
          grip.position.set(x+.31,2.088,z-side*.86);
          body.add(grip);
        }
      }
    }

    for (const end of [-1,1]) {
      const drivingCab = end===coach;
      const x=ox+end*(drivingCab?7.40:9.12);
      if (drivingCab)
        routeDisplays.push(buildMetroCab(body,x,end,express,{
          ivory,livery,gasket,glass:cabGlass,stainless,skirt,...endLights[(end+1)/2],
        }));
      b(x,1.28,0,.12,2.50,3.13,ivory);
      if (!drivingCab) b(x+end*.079,1.26,0,.098,2.15,1.23,underframe);
      b(x-end*.069,1.44,0,.042,1.84,.85,skirt);
      b(x-end*.097,1.62,0,.043,.6,.51,darkGlass);
      if (!express) {
        const mount=new THREE.Group();
        mount.position.set(x-end*.108,2.08,0);
        mount.rotation.y=-end*Math.PI/2;
        body.add(mount);
        displays.push(sign(mount,0,0,0,2.03,.39,'M2','PROCHAIN ARRÊT','#ffcd83'));
      }
    }
    batch(seatBatch);
  }

  transitSeat.base.dispose();
  transitSeat.rest.dispose();
  batch(body);
  for (const {group} of doorBanks) batch(group);
  return {
    car, displays, seats,
    setDoors(amount) {
      const plug=THREE.MathUtils.smoothstep(amount,0,.27)*.121;
      const slide=THREE.MathUtils.smoothstep(amount,.19,1)*1.025;
      for (const {group,direction} of doorBanks) {
        group.position.x=direction*slide;
        group.position.z=plug;
      }
    },
    setDirection(forward) {
      for (const [i,{headlight,marker}] of endLights.entries()) {
        const leads=(i===1)===forward;
        headlight.color.copy(leads?lampWhite.color:darkLamp);
        marker.color.copy(leads?darkLamp:tailRed);
      }
    },
    setDestination(label) {
      for (const display of routeDisplays) display(label);
    },
  };
}

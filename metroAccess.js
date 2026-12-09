import * as THREE from 'three';
import { segmentAABB } from './cityBoxes.js?v=3';
import { ceramicTiles, mineralSurface } from './metroFinishes.js';

export const METRO_PLATFORM_Y = -4.8;
const STEPS = 24;

function access(name, destination, color, layout) {
  const {rotated,top,center,half,mouthBack,landingBack,exitSide} = layout;
  const bounds = (x0,x1,z0,z1) => rotated ? {x0:z0,x1:z1,z0:-x1,z1:-x0} : {x0,x1,z0,z1};
  return {
    name, destination, color, ...layout, bounds,
    mouth: {...bounds(mouthBack,top,center-half,center+half),y0:-2.7,y1:1.75},
    foundation: bounds(landingBack-.18,top,center-half-.18,exitSide+.18),
    localX: (x,z) => rotated ? -z : x,
    localZ: (x,z) => rotated ? x : z,
  };
}

export const EAST_ACCESS = access('Néon-Centre','Avenue Ouest','#60ebcc',{
  rotated:true, top:-11.35, bottom:-18.31, center:-2.5, half:1.21,
  gate:-10, streetLanding:-10.44, mouthBack:-16.90, landingBack:-19.75,
  turn:-1.0, exitSide:1.47, exit:-11.78,
});
export const WEST_ACCESS = access('Avenue Ouest','Néon-Centre','#ffb66e',{
  rotated:false, top:-74, bottom:-80.96, center:3.4, half:.91,
  gate:-72, streetLanding:-72.42, mouthBack:-79.55, landingBack:-82.8,
  turn:5.35, exitSide:7.25, exit:-78.85,
});
export const METRO_ACCESSES = [EAST_ACCESS,WEST_ACCESS];

// Clear the old concourse below the street without cutting the tiled floor
// next to the mouth. The new access supplies its own steps and walls here.
const eastBelowStreet = {...EAST_ACCESS.foundation,y0:METRO_PLATFORM_Y-.10,y1:-.19};
const eastGatePassage = {
  x0:EAST_ACCESS.mouth.x0-.14, x1:EAST_ACCESS.mouth.x1+.14,
  z0:-EAST_ACCESS.gate-.5, z1:EAST_ACCESS.mouth.z1,
  y0:.024, y1:3.06,
};
const eastMouthCut = {...EAST_ACCESS.mouth,x0:EAST_ACCESS.mouth.x0-.175,x1:EAST_ACCESS.mouth.x1+.175};
export const METRO_ACCESS_VOIDS = [eastGatePassage,eastMouthCut,eastBelowStreet,WEST_ACCESS.mouth];
export function makeGeometryHoleCutter(volumes) {
  const boxes = volumes.map(({x0,x1,y0,y1,z0,z1}) =>
    new THREE.Box3(new THREE.Vector3(x0,y0,z0),new THREE.Vector3(x1,y1,z1)));
  return (geometry,matrix) => {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const bounds = geometry.boundingBox.clone().applyMatrix4(matrix);
    let current = geometry;
    for (const [i,hole] of boxes.entries()) {
      if (!bounds.intersectsBox(hole)) continue;
      const cut = cutVolume(current,matrix,volumes[i],hole);
      if (!cut) continue;
      if (current !== geometry) current.dispose();
      current = cut;
      if (!cut.getAttribute('position').count) break;
    }
    return current === geometry ? null : current;
  };
}

export const cutMetroAccesses = makeGeometryHoleCutter(METRO_ACCESS_VOIDS);

// Split triangles at the opening edges to preserve all geometry and UVs
// outside the cut, even when a single paving module spans the whole opening.
function cutVolume(geometry, matrix, h, hole) {
  const planes = [[0,h.x0,1],[0,h.x1,-1],[1,h.y0,1],[1,h.y1,-1],[2,h.z0,1],[2,h.z1,-1]];
  const position=geometry.getAttribute('position'), index=geometry.index;
  const attributes=Object.entries(geometry.attributes);
  const output=attributes.map(()=>[]);
  const vertex=i=>({
    world:new THREE.Vector3().fromBufferAttribute(position,i).applyMatrix4(matrix),
    data:attributes.map(([,a])=>Array.from({length:a.itemSize},(_,j)=>a.getComponent(i,j))),
  });
  const point=new THREE.Vector3();
  function clip(poly,axis,offset,sign) {
    const inside=[], outside=[];
    for (let i=0;i<poly.length;i++) {
      const a=poly[i], b=poly[(i+1)%poly.length];
      const da=(a.world.getComponent(axis)-offset)*sign;
      const db=(b.world.getComponent(axis)-offset)*sign;
      (da>=0?inside:outside).push(a);
      if ((da>=0)===(db>=0)) continue;
      const t=da/(da-db);
      const edge={
        world:a.world.clone().lerp(b.world,t),
        data:a.data.map((values,k)=>values.map((v,j)=>THREE.MathUtils.lerp(v,b.data[k][j],t))),
      };
      inside.push(edge); outside.push(edge);
    }
    return [inside,outside];
  }
  function emit(poly) {
    for(let i=1;i<poly.length-1;i++)
      for (const v of [poly[0],poly[i],poly[i+1]]) v.data.forEach((values,j)=>output[j].push(...values));
  }
  const faceBounds=new THREE.Box3();
  let changed=false;
  for(let i=0;i<(index?.count ?? position.count);i+=3) {
    const ids=[i,i+1,i+2].map(j=>index?index.getX(j):j);
    faceBounds.makeEmpty();
    for(const id of ids) faceBounds.expandByPoint(point.fromBufferAttribute(position,id).applyMatrix4(matrix));
    if(!faceBounds.intersectsBox(hole)) {
      emit(ids.map(vertex));
      continue;
    }
    let inside=ids.map(vertex);
    const pieces=[];
    for(const [axis,offset,sign] of planes) {
      const [inPart,outPart]=clip(inside,axis,offset,sign);
      if(outPart.length>=3) pieces.push(outPart);
      inside=inPart;
      if(inside.length<3) break;
    }
    if(inside.length>=3) {
      changed=true;
      for(const piece of pieces) emit(piece);
    } else emit(ids.map(vertex));
  }
  if(!changed) return null;
  const cut=new THREE.BufferGeometry();
  attributes.forEach(([name,a],i)=>cut.setAttribute(name,new THREE.Float32BufferAttribute(output[i],a.itemSize)));
  return cut;
}

export function buildMetroAccess(scene, stationBoxes, streetBoxes, layout, {box,batch,solid,lamp,sign}) {
  const {top,bottom,center,half,landingBack,turn,exitSide,exit,mouthBack,streetLanding} = layout;
  const stairs = new THREE.Group();
  stairs.name = 'Escalier de rue · '+layout.name;
  if (layout.rotated) stairs.rotation.y = Math.PI/2;
  scene.add(stairs);
  const tile = ceramicTiles();
  tile.userData.metresPerTile = .6;
  const stone = mineralSurface('#716f68',['#646457','#959184','#555553'],'#51524f',3);
  stone.userData.metresPerTile = 1.8;
  const graphite = solid(0x30363b,.43), trim = solid(0x444c4c,.38);
  const yellow = solid(0xb69b62,.45), white = lamp(0xf4e4c6);
  const z0 = center-half, z1 = center+half;
  const landingY = METRO_PLATFORM_Y + .024;
  const rise = -landingY / STEPS, tread = (top - bottom) / STEPS;
  const ceiling = -.42;
  const roofTop = ceiling + .24;
  const underpass = top - 12*tread;
  const vestibuleCeiling = landingY + 2.8;
  const slope = landingY/(top-bottom);
  const slopeHeight = along => slope*(top-along);

  // Test the camera against a smooth slab in slope-relative coordinates.
  // Testing against each riser made the boom repeatedly snap in and ease out.
  const cameraRamp = {x0:bottom,x1:top,y0:-.28-rise-.12,y1:.16,z0,z1};
  const cameraFrom = new THREE.Vector3(), cameraTo = new THREE.Vector3();
  function toRampSpace(point,out) {
    const along = layout.localX(point.x,point.z);
    return out.set(along,point.y-slopeHeight(along),layout.localZ(point.x,point.z));
  }
  stationBoxes.add({
    ...layout.bounds(bottom,top,z0,z1),
    y0:landingY+cameraRamp.y0,y1:cameraRamp.y1,collide:true,groundOnly:true,
    cameraSurface: (from,to) => segmentAABB(toRampSpace(from,cameraFrom),toRampSpace(to,cameraTo),cameraRamp,0),
  });

  function block(x0,x1,y0,y1,z0,z1,material,collision=false,street=false) {
    box(stairs,(x0+x1)/2,(y0+y1)/2,(z0+z1)/2,x1-x0,y1-y0,z1-z0,material);
    if (!collision) return;
    const bounds = {...layout.bounds(x0,x1,z0,z1),y0,y1,collide:true,prop:true};
    stationBoxes.add(bounds);
    if (street) streetBoxes.add(bounds);
  }
  for (let i=0; i<STEPS; i++) {
    const x0 = top - (i+1)*tread, x1 = top - i*tread;
    const y = -(i+1)*rise;
    block(x0,x1,y-.28,y,z0,z1,stone);
    stationBoxes.add({...layout.bounds(x0,x1,z0,z1),y0:y-.28,y1:y,collide:true,groundOnly:true,camBlock:false,prop:true});
    box(stairs,x0+.02,y+.008,center,.04,.014,2*half-.07,i===0 || i===STEPS-1 ? yellow : trim);
    for (const side of [-1,1]) {
      const edge = center + side*half;
      const rail = box(stairs,(x0+x1)/2,y+1.015,edge-side*.068,tread+.015,.055,.055,trim);
      rail.rotation.z = Math.atan2(rise,tread);
    }
  }

  // Roof and retaining walls meet the cut in the street paving. The foot of
  // the stairs turns around the inner wall before opening onto the platform.
  for (const [low,high] of [[z0-.18,z0],[z1,z1+.18]]) {
    block(bottom,mouthBack,METRO_PLATFORM_Y,roofTop,low,high,tile,true);
    block(mouthBack,underpass,METRO_PLATFORM_Y,.97,low,high,tile,true,true);
    block(underpass,top,METRO_PLATFORM_Y+1.84,.97,low,high,tile,true,true);
    block(mouthBack,top,.97,1.06,low-.027,high+.027,graphite);
  }
  block(top,top+.16,METRO_PLATFORM_Y+1.84,-2*rise,z0,z1,tile,true);
  // The lintel starts above the roof so their front faces never overlap.
  block(mouthBack-.09,mouthBack,roofTop,1.02,z0-.18,z1+.18,tile,true);
  streetBoxes.add({...layout.bounds(mouthBack-.09,mouthBack,z0-.18,z1+.18),
    y0:ceiling,y1:1.02,collide:true,prop:true});
  block(bottom,mouthBack,ceiling,roofTop,z0-.18,z1+.18,graphite,true);
  block(landingBack,bottom,landingY-.24,landingY,z0,exitSide,stone);
  block(bottom,exit,landingY-.24,landingY,turn,exitSide,stone);
  block(landingBack-.18,landingBack,METRO_PLATFORM_Y,ceiling+.24,z0-.18,exitSide+.18,tile,true);
  // Cap the tiled walls with the graphite lintels rather than overlapping them.
  // Their front and side faces otherwise compete for the same depth.
  block(landingBack,bottom,METRO_PLATFORM_Y,ceiling,z0-.18,z0,tile,true);
  block(landingBack,exit,METRO_PLATFORM_Y,vestibuleCeiling,exitSide,exitSide+.18,tile,true);
  block(landingBack,bottom,ceiling,ceiling+.24,z0-.18,turn,graphite,true);
  block(bottom,bottom+.18,METRO_PLATFORM_Y,ceiling+.24,z1,turn,tile,true);
  block(bottom,exit,METRO_PLATFORM_Y,vestibuleCeiling+.24,turn-.18,turn,tile,true);
  block(landingBack,exit,vestibuleCeiling,vestibuleCeiling+.24,turn,exitSide+.18,graphite,true);
  box(stairs,bottom+.54,ceiling-.063,center,.23,.09,1.15,white);
  box(stairs,landingBack+.86,vestibuleCeiling-.063,(turn+exitSide)/2,1.04,.09,.22,white);
  for (let x=exit-.68; x>bottom; x-=2.35)
    box(stairs,x,vestibuleCeiling-.063,(turn+exitSide)/2,.23,.09,1.14,white);

  // The street landing between the readers and the first tread stays level.
  block(top,streetLanding,-.24,0,z0,z1,stone);
  sign(stairs,(streetLanding+top)/2,2.38,center,1.70,.41,'↓  Quai M2',layout.destination.toUpperCase(),layout.color);
  stairs.children.at(-1).rotation.y = Math.PI/2;
  sign(stairs,exit+.015,landingY+2.49,(turn+exitSide)/2,1.78,.40,'↑  Sortie',layout.name.toUpperCase(),'#b4d7f0');
  stairs.children.at(-1).rotation.y = Math.PI/2;
  batch(stairs);
  function flightHeightAt(x,z) {
    if (x < bottom || x >= top || z < z0 || z > z1) return null;
    return -rise*Math.min(STEPS,Math.floor((top-x)/tread)+1);
  }
  function heightAt(worldX,worldZ) {
    const x = layout.localX(worldX,worldZ), z = layout.localZ(worldX,worldZ);
    if (z >= z0 && z <= z1 && x >= top && x <= streetLanding) return 0;
    const treadY = flightHeightAt(x,z);
    if (treadY !== null) return treadY;
    if (x >= landingBack && x < bottom && z >= z0 && z <= exitSide) return landingY;
    if (x >= bottom && x <= exit && z >= turn && z <= exitSide) return landingY;
    return null;
  }
  return {
    heightAt,
    flightHeightAt(x,z) {
      return flightHeightAt(layout.localX(x,z),layout.localZ(x,z));
    },
    visualHeight({x,y,z}) {
      const along = layout.localX(x,z);
      const treadY = flightHeightAt(along,layout.localZ(x,z));
      if (treadY === null || Math.abs(y-treadY) > .02) return;
      // Pass through the centre of each tread and join the landings at their
      // exact heights. Only the rendered avatar and camera use this profile.
      const step = (top-along)/tread;
      const centre = .5 * THREE.MathUtils.smoothstep(step,0,1) *
        THREE.MathUtils.smoothstep(STEPS-step,0,1);
      return -rise*(step+centre);
    },
    distanceToFlight({x,y,z}) {
      const across = layout.localZ(x,z);
      if (across < z0 || across > z1) return Infinity;
      const along = layout.localX(x,z);
      const onFlight = THREE.MathUtils.clamp(along,bottom,top);
      // The corridor also crosses underneath part of the stairs.
      if (Math.abs(y-slopeHeight(onFlight)) > .48) return Infinity;
      return Math.abs(along-onFlight);
    },
    isStreetSide(x,y,z) {
      const treadY = heightAt(x,z);
      return layout.localZ(x,z) < turn && treadY !== null && y >= treadY-.34;
    },
  };
}

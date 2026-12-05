import * as THREE from 'three';
import {segmentAABB} from './cityBoxes.js?v=3';

const localStart = new THREE.Vector3(), localEnd = new THREE.Vector3();
const localBox = {};
export const VEHICLE_SKIN = .012;

// Test a person's entire step in the car's oriented frame. A swept test also
// catches a fast player whose two frame positions are on opposite sides.
export function sweepVehicle(car, start, end, radius, height, contact) {
  const {position, direction, half, halfWidth} = car;
  const back = half+radius, side = halfWidth+radius;
  const bottom = position.y-height, top = position.y+car.height;
  if (Math.min(start.y,end.y) >= top || Math.max(start.y,end.y) <= bottom) return 1;

  const ax=start.x-position.x, az=start.z-position.z;
  const bx=end.x-position.x, bz=end.z-position.z;
  const ux=direction.x, uz=direction.z;
  localStart.set(ax*ux+az*uz,start.y,az*ux-ax*uz);
  localEnd.set(bx*ux+bz*uz,end.y,bz*ux-bx*uz);
  if (Math.min(localStart.x,localEnd.x) >= back || Math.max(localStart.x,localEnd.x) <= -back ||
      Math.min(localStart.z,localEnd.z) >= side || Math.max(localStart.z,localEnd.z) <= -side) return 1;

  Object.assign(localBox,{x0:-back,x1:back,z0:-side,z1:side,y0:bottom,y1:top});
  const t = segmentAABB(localStart,localEnd,localBox);
  if (t >= 1 || !contact) return t;

  // Recover the contact face in car coordinates, including when a spawn or
  // reset has placed the player inside the hull before the first sweep.
  const x = THREE.MathUtils.lerp(localStart.x,localEnd.x,t);
  const y = THREE.MathUtils.lerp(localStart.y,localEnd.y,t);
  const z = THREE.MathUtils.lerp(localStart.z,localEnd.z,t);
  const dx=back-Math.abs(x), dz=side-Math.abs(z), dy=Math.min(top-y,y-bottom);
  if (dy < Math.min(dx,dz)) {
    contact.normal.set(0,top-y < y-bottom ? 1 : -1,0);
    contact.depth=Math.max(0,dy);
  } else if (dx < dz) {
    const sign=x<0?-1:1;
    contact.normal.set(ux*sign,0,uz*sign);
    contact.depth=Math.max(0,dx);
  } else {
    const sign=z<0?-1:1;
    contact.normal.set(-uz*sign,0,ux*sign);
    contact.depth=Math.max(0,dz);
  }
  return t;
}

export function vehicleRoofAt(car,x,z) {
  const dx=x-car.position.x, dz=z-car.position.z;
  const {x:ux,z:uz}=car.direction;
  if (Math.abs(dx*ux+dz*uz) < car.half && Math.abs(dz*ux-dx*uz) < car.halfWidth)
    return car.position.y+car.height;
  return null;
}

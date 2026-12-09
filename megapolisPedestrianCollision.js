import * as THREE from 'three';
import {PLAYER_HEIGHT, PLAYER_RADIUS} from './controller.js';

const SKIN = .01;

// Sweep the horizontal disc during the part of the step where the bodies
// overlap vertically. A pedestrian on another floor should never block us.
function sweepPerson(start,end,body,bottom,top,radius) {
  const dy = end.y-start.y;
  if (Math.max(start.y,end.y)<=bottom || Math.min(start.y,end.y)>=top) return 1;
  let enter = 0, exit = 1;
  if (dy !== 0) {
    const a = (bottom-start.y)/dy, b = (top-start.y)/dy;
    enter = Math.max(enter,Math.min(a,b));
    exit = Math.min(exit,Math.max(a,b));
  }
  const x = start.x-body.x, z = start.z-body.z;
  const dx = end.x-start.x, dz = end.z-start.z;
  const lengthSq = dx*dx+dz*dz;
  const offset = x*x+z*z-radius*radius;
  if (lengthSq === 0) return offset < 0 ? enter : 1;
  const dot = x*dx+z*dz;
  if (enter===0 && offset<=0 && dot>=0) return 1; // let touching bodies separate
  const discriminant = dot*dot-lengthSq*offset;
  if (discriminant<=0) return 1;
  const root = Math.sqrt(discriminant);
  const hit = Math.max(enter,(-dot-root)/lengthSq);
  return hit < exit && hit < (-dot+root)/lengthSq ? hit : 1;
}

export function createPedestrianContacts(radius,height,yOffset=0) {
  const reach = PLAYER_RADIUS+radius;
  const start = new THREE.Vector3(), end = new THREE.Vector3();
  const normal = new THREE.Vector3(), remaining = new THREE.Vector3();
  return {
    limitStep(from,to,player) {
      return sweepPerson(from,to,player,player.y-height,player.y+PLAYER_HEIGHT,reach+2*SKIN);
    },
    resolvePlayerMotion(ctrl,origin,people) {
      start.copy(origin); start.y -= yOffset;
      end.copy(ctrl.pos); end.y -= yOffset;
      for (let pass=0; pass<people.length; pass++) {
        let first = 1, blocker;
        for (const person of people) {
          if (!person.visible) continue;
          const {position} = person;
          const hit = sweepPerson(start,end,position,position.y-PLAYER_HEIGHT,position.y+height,reach);
          if (hit>=first) continue;
          first = hit;
          blocker = position;
        }
        if (!blocker) break;
        remaining.subVectors(end,start).multiplyScalar(1-first);
        start.lerp(end,first);
        normal.set(start.x-blocker.x,0,start.z-blocker.z);
        const gap = normal.length();
        if (gap>0) normal.divideScalar(gap);
        else normal.set(-remaining.x,0,-remaining.z).normalize();
        start.addScaledVector(normal,reach-gap+SKIN);
        remaining.addScaledVector(normal,-Math.min(0,remaining.dot(normal)));
        ctrl.vel.addScaledVector(normal,-Math.min(0,ctrl.vel.dot(normal)));
        end.copy(start).add(remaining);
      }
      ctrl.pos.x = end.x;
      ctrl.pos.z = end.z;
    },
  };
}

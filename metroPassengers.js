import * as THREE from 'three';
import {cloneSkinned} from './crowd.js?v=68';
import {createPedestrianContacts} from './megapolisPedestrianCollision.js';
import {createDistantWalkers} from './megapolisDistantWalkers.js';
import {makeTrack} from './megapolisRoutes.js';
import {METRO_ACCESSES} from './metroAccess.js';
import {DECK, STOPS} from './metroStation.js';
import {CABIN_FLOOR, CABIN_WALL_Z, DOORS} from './metroTrain.js';

const DOOR = DOORS[0];
const AISLE_Z = .48;
const PACE = 1.58;
const STAIR_PACE = 1.08;
const BOARDING_START = 5.2;
const PASSENGER_RADIUS = .29, PASSENGER_HEIGHT = 1.75;
const DOOR_CLEARANCE = PASSENGER_RADIUS+.01;

function buildRoutes(stop, access) {
  const {x} = STOPS[stop];
  const local = (along, across) => access.rotated ? [across,-along] : [along,across];
  const across = (access.turn + access.exitSide)/2;
  const corridor = side => {
    const lane = access.center+side*.45;
    const turn = access.bottom-.78+side*.24;
    return [
      ...(access.rotated ? [[x+DOOR,4.6+side*.52],[across+side*.38,6.12]] :
        [[-77.03+side*.20,3.98],[-77.03+side*.20,6.32+side*.34]]),
      local(access.exit+.21,across+side*.38),
      local(turn,across+side*.38),
      local(turn,lane),
      local(access.top+.14,lane),
    ];
  };
  const cabin = [x+DOOR,AISLE_Z];
  const track = points => makeTrack(points,{radius:.36,ground:() => 0});
  const approach = corridor(-1).reverse();
  return {
    // Connect the two stair lanes via the pavement, in deck-local coordinates.
    promenade: track([corridor(1).at(-1),local(access.gate+.4,access.center+.45),
      local(access.gate+4,access.center+.45),local(access.gate+5.4,access.center),
      local(access.gate+4,access.center-.45),local(access.gate+.4,access.center-.45),approach[0]]),
    exit: track([cabin,[x+DOOR,2.77],...corridor(1)]),
    stairLength: access.top+.14-access.bottom,
    boarding: Array.from({length:3},(_,index) => {
      const wait = [x+DOOR+.94+index*.8,3.15+index*.25];
      return {
        wait,
        entry: track([...approach,wait]),
        board: track([wait,[x+DOOR,2.23],cabin]),
      };
    }),
  };
}

export async function createMetroPassengers(scene, underground, stairs, sources) {
  const routes = METRO_ACCESSES.map((access,stop) => buildRoutes(stop,access));
  const group = new THREE.Group();
  group.name = 'M2 · Passagers';
  underground.add(group);
  const stairRoot = new THREE.Group();
  stairRoot.name = 'M2 · Passagers dans les escaliers';
  stairRoot.position.y = DECK;
  scene.add(stairRoot);
  const shadowReceivers = [];
  const people = [0,1,0].map((stop,i) => {
    const p = {
      index:i, stop, state:i===2?'riding':'arriving', distance:i===0?2.2:i===1?7.8:0,
      boardedLeg:-1, cast:i, stridePhase:i*.23, heading:i===2?0:Math.PI,
      position:new THREE.Vector3(), buildScale:new THREE.Vector3(1,1,1), gaitSpeed:0, onStairs:false,
    };
    if (sources.length) {
      const source = sources[(i*2)%sources.length];
      p.model = cloneSkinned(source.group);
      p.model.position.set(0,0,0);
      p.model.traverse(object => {
        if (!object.receiveShadow) return;
        shadowReceivers.push(object);
        object.receiveShadow = false;
      });
      p.mixer = new THREE.AnimationMixer(p.model);
      p.walk = p.mixer.clipAction(source.walk.getClip()).play();
      p.idle = p.mixer.clipAction(source.idle.getClip()).play();
      p.walk.timeScale = 0;
      p.idle.time = i*.37;
      p.strideSpeed = source.strideSpeed;
      group.add(p.model);
    }
    return p;
  });
  const fallback = sources.length ? null : await createDistantWalkers(people.length);
  if (fallback) group.add(fallback.mesh);
  const direction = new THREE.Vector3(), next = new THREE.Vector3();
  const playerPosition = new THREE.Vector3();
  const contacts = createPedestrianContacts(PASSENGER_RADIUS,PASSENGER_HEIGHT,DECK);
  let playerNearby = false, streetView = false, activeStation = null;

  function walk(p, path, dt, stairsAtStart, stairsAtEnd, trainOffset=0, forward=1) {
    const stairLength = routes[p.stop].stairLength;
    const outdoors = p.state === 'outside';
    const atStairs = distance => (stairsAtStart && distance < stairLength) ||
      (stairsAtEnd && path.length-distance < stairLength);
    function sample(distance,position) {
      path.sample(distance,position,direction);
      position.x += trainOffset;
      position.y = outdoors ? -DECK : atStairs(distance)
        ? (stairs[p.stop].heightAt(position.x,position.z) ?? 0)-DECK
        : CABIN_FLOOR*THREE.MathUtils.clamp((2.02-position.z)/.37,0,1);
    }
    const previous = p.distance;
    p.distance = THREE.MathUtils.clamp(previous+forward*dt*(atStairs(previous)?STAIR_PACE:PACE),0,path.length);
    const watchPlayer = playerNearby && (!streetView || (outdoors || ((activeStation===null || p.stop===activeStation) && atStairs(p.distance))));
    if (watchPlayer) sample(previous,p.position);
    sample(p.distance,next);
    if (watchPlayer) {
      const fraction = contacts.limitStep(p.position,next,playerPosition);
      // Stop on the route and resume from this distance when the way clears.
      if (fraction<1) {
        p.distance = THREE.MathUtils.lerp(previous,p.distance,fraction);
        sample(p.distance,next);
      }
    }
    p.position.copy(next);
    p.onStairs = atStairs(p.distance);
    const step = Math.abs(p.distance-previous);
    p.gaitSpeed = dt>0 ? step/dt : 0;
    p.stridePhase = (p.stridePhase+step/(p.walk ? p.walk.getClip().duration*p.strideSpeed : 1.35))%1;
    if (step>0) {
      const yaw = Math.atan2(forward*direction.x,forward*direction.z);
      const delta = THREE.MathUtils.euclideanModulo(yaw-p.heading+Math.PI,2*Math.PI)-Math.PI;
      p.heading += delta*(1-Math.exp(-9*dt));
    }
    return forward>0 ? p.distance>=path.length : p.distance<=0;
  }

  const clearOfCabin = CABIN_WALL_Z+DOOR_CLEARANCE;
  const insideCabin = CABIN_WALL_Z-DOOR_CLEARANCE;
  function advance(p, service, dt, close) {
    const {open, from, leg, t, x} = service;
    p.gaitSpeed = 0;
    p.onStairs = false;
    if (p.state === 'riding' && open && p.boardedLeg !== leg) {
      p.state = 'leaving';
      p.stop = from;
      p.distance = 0;
    }
    if (p.state === 'leaving' && p.position.z <= insideCabin) {
      // If someone blocks the aisle until departure, stay aboard and try
      // again at the next stop, keeping the same place relative to the car.
      if (!open) {
        p.position.x = x+DOOR;
        return;
      }
      p.stop = from;
    }
    const route = routes[p.stop];
    const lane = route.boarding[p.index];
    if (p.state === 'outside') {
      if (!walk(p,route.promenade,dt,false,false)) return;
      p.state = 'arriving';
      p.distance = 0;
    }
    if (p.state === 'waiting' && from===p.stop && open && t>=BOARDING_START &&
        t+lane.board.length/PACE+.35<close &&
        !people.some(other => other.state==='boarding' || other.state==='riding' ||
          (other.state==='leaving' && other.position.z<=insideCabin))) {
      p.state = 'boarding';
      p.distance = 0;
      p.boardedLeg = leg;
    }
    switch (p.state) {
      case 'riding':
        p.position.set(x+DOOR,CABIN_FLOOR,AISLE_Z);
        break;
      case 'leaving':
        if (walk(p,route.exit,dt,false,true)) {
          p.state = 'outside';
          p.distance = 0;
        }
        break;
      case 'arriving':
        if (walk(p,lane.entry,dt,true,false)) p.state = 'waiting';
        break;
      case 'waiting':
        p.position.set(lane.wait[0],0,lane.wait[1]);
        p.heading = Math.PI;
        break;
      case 'boarding':
        if (!open && p.position.z >= clearOfCabin) {
          p.state = 'returning';
          break;
        }
        if (walk(p,lane.board,dt,false,false,x-STOPS[p.stop].x)) p.state = 'riding';
        break;
      case 'returning':
        if (walk(p,lane.board,dt,false,false,0,-1)) p.state = 'waiting';
        break;
    }
  }

  return {
    inDoorway(service) {
      return people.some(p => p.stop===service.from && (p.state==='boarding' || p.state==='leaving') &&
        p.position.z>insideCabin && p.position.z<clearOfCabin);
    },
    resolvePlayerMotion(ctrl, origin) {
      if (playerNearby) contacts.resolvePlayerMotion(ctrl,origin,people);
    },
    update(service, dt, camera, station, streetSide, close, player) {
      // Stairs and platform share the same world coordinates. Keep the
      // climbers visible when the player's stair view switches to the street.
      const parent = streetSide ? stairRoot : underground;
      if (group.parent !== parent) {
        parent.add(group);
        // Only the street view has an up-to-date city shadow map.
        for (const object of shadowReceivers) object.receiveShadow = streetSide;
      }
      group.visible = station !== null || (streetSide && camera.position.y<23 &&
        METRO_ACCESSES.some(a => Math.hypot(a.localX(camera.position.x,camera.position.z)-a.top,
          a.localZ(camera.position.x,camera.position.z)-a.center)<42));
      playerNearby = group.visible;
      streetView = streetSide;
      activeStation = station;
      if (playerNearby) {
        playerPosition.copy(player);
        playerPosition.y -= DECK;
      }
      if (group.visible) fallback?.begin();
      for (const p of people) {
        advance(p,service,dt,close);
        p.visible = group.visible && (streetSide
          ? (p.state==='outside' || (p.onStairs && p.position.y+DECK>-2.6)) &&
            Math.hypot(camera.position.x-p.position.x,camera.position.z-p.position.z)<42
          : p.state!=='outside');
        if (p.model) {
          p.model.visible = p.visible;
          if (!p.visible) continue;
          p.model.position.copy(p.position);
          p.model.rotation.y = p.heading;
          const weight = Math.min(1,p.gaitSpeed/.65);
          p.walk.setEffectiveWeight(weight);
          p.idle.setEffectiveWeight(1-weight);
          p.walk.time = p.stridePhase*p.walk.getClip().duration;
          p.mixer.update(dt);
        } else if (p.visible) fallback.add(p,camera);
      }
      if (group.visible) fallback?.end();
    },
    dispose() {
      for (const p of people) {
        if (!p.mixer) continue;
        p.mixer.stopAllAction();
        p.mixer.uncacheRoot(p.model);
      }
    },
  };
}

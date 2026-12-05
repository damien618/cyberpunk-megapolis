import * as THREE from 'three';
import {cloneSkinned} from './crowd.js?v=68';
import {createDistantWalkers} from './megapolisDistantWalkers.js';
import {makeTrack} from './megapolisRoutes.js';
import {METRO_ACCESSES} from './metroAccess.js';
import {DECK, STOPS} from './metroStation.js';
import {CABIN_FLOOR, DOORS} from './metroTrain.js';

const DOOR = DOORS[0];
const AISLE_Z = .48;
const PACE = 1.58;
const STAIR_PACE = 1.08;
const BOARDING_START = 5.2;

function buildRoutes(stop, access) {
  const {x} = STOPS[stop];
  const local = (along, across) => access.rotated ? [across,-along] : [along,across];
  const across = (access.turn + access.exitSide)/2;
  const corridor = side => {
    const lane = access.center+side*.33;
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
  const people = [0,1,0].map((stop,i) => {
    const p = {
      index:i, stop, state:i===2?'riding':'arriving', distance:i===0?2.2:i===1?7.8:0, leaveDelay:0,
      boardedLeg:-1, cast:i, stridePhase:i*.23, heading:i===2?0:Math.PI,
      position:new THREE.Vector3(), buildScale:new THREE.Vector3(1,1,1), gaitSpeed:0, onStairs:false,
    };
    if (sources.length) {
      const source = sources[(i*2)%sources.length];
      p.model = cloneSkinned(source.group);
      p.model.position.set(0,0,0);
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
  const direction = new THREE.Vector3();

  function walk(p, path, dt, stairsAtStart, stairsAtEnd) {
    const stairLength = routes[p.stop].stairLength;
    const atStairs = distance => (stairsAtStart && distance < stairLength) ||
      (stairsAtEnd && path.length-distance < stairLength);
    const previous = p.distance;
    p.distance = Math.min(path.length,previous+dt*(atStairs(previous)?STAIR_PACE:PACE));
    path.sample(p.distance,p.position,direction);
    p.onStairs = atStairs(p.distance);
    if (p.onStairs) {
      p.position.y = (stairs[p.stop].heightAt(p.position.x,p.position.z) ?? 0)-DECK;
    } else {
      p.position.y = CABIN_FLOOR*THREE.MathUtils.clamp((2.02-p.position.z)/.37,0,1);
    }
    const step = p.distance-previous;
    p.gaitSpeed = dt>0 ? step/dt : 0;
    p.stridePhase = (p.stridePhase+step/(p.walk ? p.walk.getClip().duration*p.strideSpeed : 1.35))%1;
    const yaw = Math.atan2(direction.x,direction.z);
    const delta = THREE.MathUtils.euclideanModulo(yaw-p.heading+Math.PI,2*Math.PI)-Math.PI;
    p.heading += delta*(1-Math.exp(-9*dt));
    return p.distance >= path.length;
  }

  function advance(p, service, dt, close) {
    const {open, from, leg, t, x} = service;
    p.gaitSpeed = 0;
    p.onStairs = false;
    if (p.state === 'riding' && open && p.boardedLeg !== leg) {
      p.state = 'leaving';
      p.stop = from;
      p.distance = 0;
    }
    const route = routes[p.stop];
    const lane = route.boarding[p.index];
    if (p.state === 'outside') {
      p.leaveDelay -= dt;
      if (p.leaveDelay > 0) return;
      p.state = 'arriving';
      p.distance = 0;
    }
    if (p.state === 'waiting' && from===p.stop && open && t>=BOARDING_START &&
        t+lane.board.length/PACE+.35<close &&
        !people.some(other => other.state==='boarding' || other.state==='riding')) {
      p.state = 'boarding';
      p.distance = 0;
    }
    switch (p.state) {
      case 'riding':
        p.position.set(x+DOOR,CABIN_FLOOR,AISLE_Z);
        break;
      case 'leaving':
        if (walk(p,route.exit,dt,false,true)) {
          p.state = 'outside';
          p.leaveDelay = 1.5+p.stop*2;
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
        if (walk(p,lane.board,dt,false,false)) {
          p.state = 'riding';
          p.boardedLeg = leg;
        }
        break;
    }
  }

  return {
    update(service, dt, camera, station, streetSide, close) {
      // Stairs and platform share the same world coordinates. Keep the
      // climbers visible when the player's stair view switches to the street.
      const parent = streetSide ? stairRoot : underground;
      if (group.parent !== parent) parent.add(group);
      group.visible = station !== null;
      if (group.visible) fallback?.begin();
      for (const p of people) {
        advance(p,service,dt,close);
        const visible = group.visible && p.state !== 'outside' &&
          (!streetSide || (p.stop===station && p.onStairs));
        if (p.model) {
          p.model.visible = visible;
          if (!visible) continue;
          p.model.position.copy(p.position);
          p.model.rotation.y = p.heading;
          const weight = Math.min(1,p.gaitSpeed/.65);
          p.walk.setEffectiveWeight(weight);
          p.idle.setEffectiveWeight(1-weight);
          p.walk.time = p.stridePhase*p.walk.getClip().duration;
          p.mixer.update(dt);
        } else if (visible) fallback.add(p,camera);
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

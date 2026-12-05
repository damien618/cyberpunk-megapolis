import * as THREE from 'three';
import {buildCityBoxes} from './cityBoxes.js?v=3';
import {cloneSkinned} from './crowd.js?v=68';
import {PLAYER_RADIUS} from './controller.js';
import {createDistantWalkers} from './megapolisDistantWalkers.js';
import {buildMetroEntrances, buildMetroScenery, buildMetroStairs, DECK, STOPS} from './metroStation.js';
import {CABIN_FLOOR, CABIN_WALL_Z, COACH_PITCH, DOORS, DOOR_HALF_WIDTH, coachBounds, coachWallSpans} from './metroTrain.js';
import {METRO_ACCESSES} from './metroAccess.js';

const OPEN = 1.15, CLOSE = 13, DWELL = CLOSE + OPEN, RUN = 8;
const LEG = DWELL + RUN, EXPRESS_RUNOUT = 76;
const DOOR_PLANE = CABIN_WALL_Z+.01, PLATFORM_EDGE = 1.69;
const ON_PLATFORM = PLATFORM_EDGE+PLAYER_RADIUS+.03;
const INSIDE_CABIN = DOOR_PLANE-PLAYER_RADIUS;
const BOARDING_APPROACH = ON_PLATFORM+.48;
const CABIN_DECK = DECK+CABIN_FLOOR;
const SEATED_POSE = {back:-.08,lean:0};
const MOVEMENT_KEYS = ['KeyW','KeyA','KeyS','KeyD'];
const LANDING_HEIGHT_MARGIN = .55;
const LANE_MARGIN = .07;
const boardingDoors = [-1,0,1].flatMap(coach =>
  DOORS.map(offset => ({coach,position:coach*COACH_PITCH+offset})),
);
const doorAt = x => boardingDoors.find(door => Math.abs(x-door.position) <= DOOR_HALF_WIDTH-PLAYER_RADIUS+.02);
const smooth = t => THREE.MathUtils.smoothstep(t, 0, 1);
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;

function crossesStairLip(layout, from, to, descending) {
  const start = layout.localX(from.x,from.z);
  const end = layout.localX(to.x,to.z);
  if (descending ? start<layout.top || end>=layout.top : start>=layout.top || end<layout.top) return false;
  const fraction = (layout.top-start)/(end-start);
  const lateral = lerp(layout.localZ(from.x,from.z),layout.localZ(to.x,to.z),fraction);
  return Math.abs(lateral-layout.center)<layout.half-LANE_MARGIN &&
    Math.abs(lerp(from.y,to.y,fraction))<=LANDING_HEIGHT_MARGIN;
}

function cabinCollisions(stationBoxes, coach) {
  const [left,right] = coachBounds(coach);
  const local = [];
  function wall(x0,x1,z0,z1,{door=false, platformFace=false}={}) {
    local.push({x0,x1,door,platformFace,box:{x0,x1,z0,z1,y0:DECK,y1:DECK+2.5,collide:true,prop:true,camBlock:false}});
  }
  wall(left-.06,left+.06,-1.66,1.66);
  wall(right-.06,right+.06,-1.66,1.66);
  wall(left,right,-1.66,-1.52);
  for (const [low,high] of coachWallSpans(left,right)) {
    wall(low,high,1.51,1.70,{platformFace:true});
    for (const side of [-1,1]) {
      // The molded seats project into the aisle but leave room at each doorway.
      const z=side>0 ? .98 : -1.53;
      wall(low+.16,high-.16,z,z+.55);
    }
  }
  for (const offset of DOORS) wall(offset-DOOR_HALF_WIDTH,offset+DOOR_HALF_WIDTH,DOOR_PLANE,1.72,{door:true});
  const base = stationBoxes.aabbs.length;
  const aabbs = [...stationBoxes.aabbs,...local.map(part => part.box)];
  return {
    aabbs,
    setPose(center,open) {
      for (const part of local) {
        part.box.x0 = center+part.x0;
        part.box.x1 = center+part.x1;
        part.box.collide = !part.door || !open;
        // The open doorway can frame a shot from either side. Its adjoining
        // walls still block the view whenever the camera moves off that line.
        part.box.camBlock = part.platformFace && open;
      }
    },
    queryNearby(x,z,radius) {
      const nearby = stationBoxes.queryNearby(x,z,radius).filter(i => !aabbs[i].metroTrackGuard);
      for (let i=0;i<local.length;i++) {
        const b=local[i].box;
        if (b.collide && x+radius>=b.x0 && x-radius<=b.x1 && z+radius>=b.z0 && z-radius<=b.z1)
          nearby.push(base+i);
      }
      return nearby;
    },
  };
}

export async function createMetroService({scene, world, bw, ctrl, rig, input, population, bakePrefab, showMsg, facePlayer}) {
  const gates = buildMetroEntrances(world,bw,bakePrefab).map((model,index) => ({
    model, layout:METRO_ACCESSES[index], validated:false, comingUp:false, openness:0,
  }));
  const underground = new THREE.Group();
  underground.name = 'M2 · Néon-Centre — Avenue Ouest';
  underground.position.y = DECK;
  underground.visible = false;
  scene.add(underground);
  const stationBoxes = buildCityBoxes(underground, 10);
  const stairs = buildMetroStairs(scene,stationBoxes,bw);
  const surfaceGround = ctrl.groundFn, surfaceCast = ctrl.castFn;
  let scenery, time = LEG*2-4, station = null, coach = null, cabinBoxes = null;
  let aboard = false;
  let seated = null;
  let announcedLeg = null;
  let cabinText, trainSpeed = 0;
  const ridingInput = {
    down: key => key !== 'Space' && input.down(key),
    pressed: key => key !== 'Space' && input.pressed(key),
    moveVector: out => input.moveVector(out),
  };
  const room = { x:0, z:0, yaw:0, w:17.5, d:2.68 };
  const cabinCamera = { interior:room, minY:DECK+.45, maxY:DECK+2.34 };
  const seatCamera = {...cabinCamera, distance:2.55, lookHeight:.69};
  const people = [];
  const cityPeople = population?.people ?? [];
  const fallback = cityPeople.length ? null : await createDistantWalkers(6);
  if (fallback) underground.add(fallback.mesh);

  function makeInterior() {
    scenery = buildMetroScenery(underground, stationBoxes);
    // Two travellers in the car and two at each stop. At every departure
    // the onboard and waiting pairs exchange places and keep their identities.
    for (let i=0;i<6;i++) {
      const person = {home:Math.floor(i/2)-1, lane:i%2, cast:i, stridePhase:i*.17,
        heading:0, speed:0, position:new THREE.Vector3(), buildScale:new THREE.Vector3(1,1,1)};
      if (cityPeople.length) {
        const source = cityPeople[i%cityPeople.length];
        person.model = cloneSkinned(source.group);
        person.model.position.set(0,0,0);
        person.mixer = new THREE.AnimationMixer(person.model);
        person.walk = person.mixer.clipAction(source.walk.getClip()).play();
        person.idle = person.mixer.clipAction(source.idle.getClip()).play();
        underground.add(person.model);
      }
      people.push(person);
    }
    underground.updateMatrixWorld(true);
  }
  function ground(x,z,yFrom=ctrl.pos.y+3,feetY=ctrl.pos.y,prevY=feetY) {
    if (coach !== null) return z < PLATFORM_EDGE ? CABIN_DECK : DECK;
    const support = stairs[station]?.heightAt(x,z);
    const reach = Math.min(yFrom,Math.max(feetY+.34,prevY+.31));
    return support != null && support <= reach ? support : DECK;
  }
  function gatePosition({layout}) {
    const {x,y,z} = ctrl.pos;
    const along = layout.localX(x,z);
    return {
      along, depth:layout.gate-along, cross:Math.abs(layout.center-layout.localZ(x,z)),
      inbound:-layout.localX(ctrl.vel.x,ctrl.vel.z), nearLevel:Math.abs(y)<=LANDING_HEIGHT_MARGIN,
    };
  }
  function place(x,y,z,yaw,pitch=-.08) {
    ctrl.pos.set(x,y,z);
    ctrl.prevY=y;
    ctrl.vel.set(0,0,0);
    ctrl.mode='ground';
    ctrl.webOn=false;
    ctrl.coyote=ctrl.airTime=ctrl.safeTimer=0;
    ctrl.lastSafe.copy(ctrl.pos);
    ctrl.hasSafe=true;
    input.yaw=yaw; input.pitch=pitch;
    facePlayer(yaw + Math.PI);
    rig.blendT=0; rig.resetFraming();
  }
  function activate(i) {
    if (!scenery) makeInterior();
    station=i;
    ctrl.groundFn=ground;
    // Subway fixtures have exact collision boxes. Street grapple rays would
    // otherwise attach the runner to the underside of a building overhead.
    ctrl.castFn=()=>null;
    ctrl.bw=rig.bw=stationBoxes;
  }
  function restoreStreet() {
    underground.visible=false;
    world.visible=true;
    ctrl.groundFn=surfaceGround;
    ctrl.castFn=surfaceCast;
    ctrl.bw=rig.bw=bw;
    ctrl.speedMult=1;
    ctrl.furnitureCamera=null;
    station=null; coach=null; cabinBoxes=null; aboard=false; seated=null;
    for (const gate of gates) gate.validated = gate.comingUp = false;
  }
  function service() {
    const leg=Math.floor(time/LEG), from=leg%2, to=1-from, t=time-leg*LEG;
    const travel=smooth((t-DWELL)/RUN);
    return {leg,from,to,t,x:lerp(STOPS[from].x,STOPS[to].x,travel),
      doors:smooth(t/OPEN)*(1-smooth((t-CLOSE)/OPEN)), open:t>=OPEN && t<CLOSE};
  }
  function clearCabin() {
    coach=null; cabinBoxes=null; aboard=false; seated=null;
    ctrl.bw=rig.bw=stationBoxes;
    ctrl.furnitureCamera=null;
  }

  function prepareBoarding(s) {
    const {x,y,z} = ctrl.pos;
    if (aboard || (s.open && coach !== null && z < ON_PLATFORM)) return;
    const canApproach = s.open && s.from === station && z >= PLATFORM_EDGE && z <= BOARDING_APPROACH &&
      Math.abs(y-DECK)<.15 && ctrl.mode==='ground' && ctrl.vel.z<=.3;
    const door = canApproach ? doorAt(x-s.x) : undefined;
    if (door && coach !== door.coach) {
      coach=door.coach;
      cabinBoxes=cabinCollisions(stationBoxes,coach);
      ctrl.bw=rig.bw=cabinBoxes;
    } else if (!door && coach !== null) {
      clearCabin();
    }
  }

  function finishWalk(from) {
    if (station === null) {
      for (const [i,gate] of gates.entries()) {
        if (!gate.validated || gate.comingUp || !crossesStairLip(gate.layout,from,ctrl.pos,true)) continue;
        activate(i);
        showMsg(gate.layout.name+' · Descendre vers le quai',2);
        break;
      }
      return;
    }
    const gate = gates[station];
    if (coach === null && crossesStairLip(gate.layout,from,ctrl.pos,false)) {
      restoreStreet();
      gate.comingUp=true;
      gate.openness=1;
      gate.model.setOpen(1);
      showMsg('Sortie · '+gate.layout.name);
      return;
    }
    if (coach === null) return;
    const {z} = ctrl.pos;
    ctrl.furnitureCamera = z < ON_PLATFORM ? cabinCamera : null;
    if (!aboard && z <= INSIDE_CABIN) {
      // Attach only after the runner has walked clear of the sill.
      const s=service();
      aboard=true;
      announcedLeg=s.leg;
      showMsg('M2 · Prochain arrêt : '+STOPS[s.to].name,3);
    } else if (aboard && z >= ON_PLATFORM) {
      // Detach on the platform without moving or reorienting the runner.
      station=service().from;
      clearCabin();
      ctrl.speedMult=1;
      showMsg(STOPS[station].name+' · Suivre les panneaux de sortie',3);
    }
  }

  function inDoorway(s) {
    const {x,z} = ctrl.pos;
    return z >= INSIDE_CABIN && z < ON_PLATFORM && doorAt(x-s.x)?.coach === coach;
  }

  function seatInReach() {
    const {x,z} = ctrl.pos;
    if (ctrl.mode !== 'ground' || Math.abs(z) > .72) return null;
    let nearest = null, bestGap = .38;
    const relativeX = x-scenery.shuttle.car.position.x;
    for (const seat of scenery.shuttle.seats[coach+1]) {
      const gap = Math.abs(relativeX-seat.x);
      if (seat.side*z < .17 || gap > bestGap) continue;
      nearest=seat;
      bestGap=gap;
    }
    return nearest;
  }

  function sitDown(seat) {
    seated={type:'sit', yaw:seat.yaw, approachY:CABIN_DECK, pose:SEATED_POSE, side:seat.side};
    ctrl.pos.set(scenery.shuttle.car.position.x+seat.x,DECK+seat.y,seat.z);
    ctrl.prevY=ctrl.pos.y;
    ctrl.vel.set(0,0,0);
    ctrl.mode='sit';
    ctrl.furnitureCamera=seatCamera;
    rig.resetFraming(seatCamera.distance);
  }

  function standUp() {
    // Step into the aisle at the same spot in the coach, even after a full trip.
    ctrl.pos.y=CABIN_DECK;
    ctrl.pos.z=seated.side*.44;
    ctrl.prevY=ctrl.pos.y;
    ctrl.mode='ground';
    ctrl.furnitureCamera=cabinCamera;
    seated=null;
    rig.resetFraming();
  }

  function passengers(s,dt,camera) {
    // This cycle repeats after six legs (three pairs rotating through the
    // shuttle and both platforms). Deriving roles also survives time spent
    // outside, where we don't animate or render any passengers.
    const roles=[-1,0,1];
    for(let leg=0;leg<s.leg%6;leg++) {
      const train=roles.indexOf(-1), waiting=roles.indexOf(leg%2);
      roles[train]=leg%2; roles[waiting]=-1;
    }
    fallback?.begin();
    for(const p of people) {
      const role=roles[p.home+1], door=DOORS[p.lane*2], side=p.lane?1:-1;
      const alight=role===-1, exchange=alight||role===s.from;
      const stage=clamp((s.t-(alight?1.2:5.8)-p.lane*.32)/3.6,0,1);
      const out=exchange?(alight?stage:1-stage):1;
      // Stay in line with the open door until both feet clear the sill.
      const turn=smooth((out-.45)/.55);
      const base=exchange?(out===0?s.x:STOPS[s.from].x):STOPS[role].x;
      p.position.set(base+door+p.home*1.45*turn+side*.34*(1-out),.055,lerp(.14,4.9,out));
      p.speed=exchange && stage>0 && stage<1 ? 1.45:0;
      p.heading=p.speed?(alight?0:Math.PI)+side*.32*turn : out===1?Math.PI:0;
      p.stridePhase+=dt*p.speed;
      if(p.model) {
        p.model.position.copy(p.position); p.model.rotation.y=p.heading;
        p.walk.setEffectiveWeight(p.speed?1:0);
        p.idle.setEffectiveWeight(p.speed?0:1);
        p.mixer.update(dt);
      } else fallback.add(p,camera);
    }
    fallback?.end();
  }
  const boardText = ['',''];
  function update(dt,camera) {
    const previous = coach !== null ? service() : null;
    // Don't start closing a door on a runner who's already in the opening.
    if (!(previous?.open && previous.t+dt>=CLOSE && inDoorway(previous))) time += dt;
    if (station===null) {
      for (const gate of gates) {
        const {layout} = gate;
        const {along,depth,cross,nearLevel} = gatePosition(gate);
        const atGate = along>=layout.top && cross<layout.half-LANE_MARGIN && nearLevel;
        if (!atGate || depth < -2.1) gate.validated=false;
        if (!atGate || depth < -.83) gate.comingUp=false;
        gate.openness = THREE.MathUtils.damp(gate.openness,gate.validated || gate.comingUp ? 1 : 0,10,dt);
        gate.model.setOpen(gate.openness);
      }
      return;
    }
    const {x,y,z} = ctrl.pos;
    const access = stairs[station];
    const streetSide = coach === null && access.isStreetSide(x,y,z);
    world.visible = streetSide;
    underground.visible = !streetSide;
    const s=service();
    if (!streetSide) prepareBoarding(s);
    const support = access.heightAt(x,z);
    ctrl.speedMult = coach !== null ? .49 : support !== null && y >= support-.34 ? .46 : 1;
    trainSpeed = dt > 0 ? Math.abs(s.x - scenery.shuttle.car.position.x) / dt : 0;
    scenery.shuttle.car.position.x=s.x;
    scenery.shuttle.setDoors(s.doors);
    const forward = STOPS[s.to].x>STOPS[s.from].x;
    const direction = forward ? 1 : -1;
    // The express travels from the shuttle's destination to its origin.
    // Successive legs meet at the same point beyond the tunnel portals.
    const expressStart=STOPS[s.to].x+direction*EXPRESS_RUNOUT;
    const expressEnd=STOPS[s.from].x-direction*EXPRESS_RUNOUT;
    scenery.express.car.position.x=lerp(expressStart,expressEnd,smooth(s.t/LEG));
    scenery.express.setDirection(!forward);
    scenery.express.setDestination('');
    scenery.shuttle.setDirection(forward);
    scenery.shuttle.setDestination(STOPS[s.to].name);
    for (const [i, lamp] of scenery.lamps.entries()) {
      lamp.visible = !aboard || s.t < DWELL;
      lamp.position.x = STOPS[aboard ? s.from : station].x + (i-1)*16;
    }
    scenery.cabinLight.visible = coach !== null;
    if (coach !== null) scenery.cabinLight.position.set(ctrl.pos.x+(aboard ? s.x-previous.x : 0),2.17,.12);
    const next = STOPS[s.t < DWELL ? s.from : s.to].name;
    const line = s.t < DWELL ? 'M2   /   À QUAI' : 'M2   /   PROCHAIN ARRÊT';
    if (cabinText !== next + line) {
      scenery.shuttle.displays.forEach(paint => paint(next,line));
      cabinText = next + line;
    }
    for(const i of STOPS.keys()) {
      const here=s.from===i && s.t<DWELL;
      const wait=Math.ceil((s.from===i?2*LEG:LEG)-s.t);
      const status=here?(s.t<CLOSE?'À QUAI   /   PORTES '+(s.open?'OUVERTES':'EN OUVERTURE'):'DÉPART IMMINENT'):
        'PROCHAINE RAME   /   '+wait+' S';
      if(boardText[i]!==status) {
        scenery.boards[i]('M2   '+STOPS[1-i].name,status);
        boardText[i]=status;
      }
    }
    passengers(s,dt,camera);
    if (coach !== null) {
      const center=s.x+coach*COACH_PITCH, [left,right]=coachBounds(coach);
      cabinBoxes.setPose(center,s.open);
      room.x=center+(left+right)/2;
      room.w=right-left-.4;
      // With the doors open the camera can follow through the same opening.
      const cameraBack = s.open ? 4.9 : 1.34;
      room.z=(cameraBack-1.34)/2;
      room.d=cameraBack+1.34;
    }
    if (aboard) {
      ctrl.pos.x += s.x-previous.x;
      if (s.open && announcedLeg !== s.leg) {
        announcedLeg=s.leg;
        const hint = seated ? 'Relevez-vous pour rejoindre le quai' : 'Rejoignez le quai à pied';
        showMsg('Arrivée à '+STOPS[s.from].name+' · '+hint,4);
      }
    }
  }

  function action() {
    if (aboard) {
      if (seated) return {label:'Se relever', automatic:MOVEMENT_KEYS.some(key => input.pressed(key)), run:standUp};
      const seat=seatInReach();
      return seat ? {label:'S’asseoir', run:() => sitDown(seat)} : null;
    }
    if (station !== null || ctrl.mode !== 'ground') return null;
    for (const gate of gates) {
      const {depth,cross,inbound,nearLevel} = gatePosition(gate);
      if (!nearLevel || cross>=gate.layout.half-.11 || depth < -2 || depth > .16 || gate.validated || gate.comingUp) continue;
      return {label:'Composter le billet · '+gate.layout.name,automatic:depth>-.57 && inbound>1,run() {
        gate.validated = true;
        showMsg('Billet composté · '+gate.layout.name,1.5);
      }};
    }
    return null;
  }
  return {
    update, action, restoreStreet, finishWalk,
    get playerInput() { return coach !== null ? ridingInput : input; },
    get riding() { return aboard; },
    get seatedPose() { return seated; },
    get inside() { return station !== null; },
    get speed() { return trainSpeed; },
    startAtEntrance() {
      const {x, gateZ} = STOPS[0];
      const z = gateZ - 4.1;
      place(x, surfaceGround(x,z,2.8,0,0) ?? 0, z, Math.PI);
    },
    cameraFloor() {
      return seated || ctrl.furnitureCamera === cabinCamera ? cabinCamera.minY : ground(ctrl.pos.x,ctrl.pos.z) + .28;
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

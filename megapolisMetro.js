import * as THREE from 'three';
import {buildCityBoxes} from './cityBoxes.js?v=3';
import {cloneSkinned} from './crowd.js?v=68';
import {createDistantWalkers} from './megapolisDistantWalkers.js';
import {buildMetroEntrances, buildMetroScenery, buildMetroStairs, DECK, STOPS} from './metroStation.js';
import {COACH_PITCH, DOORS} from './metroTrain.js';
import {METRO_ACCESSES} from './metroAccess.js';

const OPEN = 1.15, CLOSE = 13, DWELL = CLOSE + OPEN, RUN = 8;
const LEG = DWELL + RUN, EXPRESS_RUNOUT = 76;
const boardingDoors = [-COACH_PITCH,0,COACH_PITCH].flatMap(coach =>
  DOORS.map(offset => ({coach,offset,position:coach+offset,cabinCenter:coach-Math.sign(coach)*.87})),
);
const smooth = t => THREE.MathUtils.smoothstep(t, 0, 1);
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;

export async function createMetroService({scene, world, bw, ctrl, rig, input, population, bakePrefab, showMsg, facePlayer}) {
  const gates = buildMetroEntrances(scene,bw,bakePrefab).map((model,index) => ({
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
  let scenery, time = LEG*2-4, station = null, riding = false, boardedDoor = null;
  let boardedLeg = null, announcedLeg = null, requestedExit = null;
  let cabinText, trainSpeed = 0;
  const room = { x:0, z:0, yaw:0, w:17.5, d:2.68 };
  const cabinCamera = { interior:room, minY:DECK+.45, maxY:DECK+2.34 };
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
    const support = stairs[station]?.heightAt(x,z);
    const reach = Math.min(yFrom,Math.max(feetY+.34,prevY+.31));
    return support != null && support <= reach ? support : DECK;
  }
  function gatePosition({layout}) {
    const {x,y,z} = ctrl.pos;
    const along = layout.localX(x,z);
    return {
      along, depth:layout.gate-along, cross:Math.abs(layout.center-layout.localZ(x,z)),
      inbound:-layout.localX(ctrl.vel.x,ctrl.vel.z), nearLevel:Math.abs(y)<1.45,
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
    underground.visible=true;
    world.visible=false;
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
    station=null; riding=false; boardedDoor=null; boardedLeg=null;
    requestedExit=null;
    for (const gate of gates) gate.validated = gate.comingUp = false;
  }
  function service() {
    const leg=Math.floor(time/LEG), from=leg%2, to=1-from, t=time-leg*LEG;
    const travel=smooth((t-DWELL)/RUN);
    return {leg,from,to,t,x:lerp(STOPS[from].x,STOPS[to].x,travel),
      doors:smooth(t/OPEN)*(1-smooth((t-CLOSE)/OPEN)), open:t>=OPEN && t<CLOSE};
  }
  const atArrival = s => s.leg !== boardedLeg && s.t < DWELL;
  const canAlight = s => atArrival(s) && s.t >= OPEN;

  function alight(stopIndex) {
    const door = boardedDoor;
    riding=false; station=stopIndex; boardedDoor=null; boardedLeg=null; requestedExit=null;
    ctrl.furnitureCamera=null;
    place(STOPS[station].x+door.position,DECK,3.23,door.offset<0?-2.18:2.18);
    showMsg(STOPS[station].name+' · Suivre les panneaux de sortie',3);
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
    time += dt;
    if (station===null) {
      for (const [i,gate] of gates.entries()) {
        const {layout} = gate;
        const {along,depth,cross,inbound,nearLevel} = gatePosition(gate);
        const atGate = cross < layout.half-.07 && nearLevel;
        if (!atGate || depth < -2.1) gate.validated=false;
        if (!atGate || depth < -.83) gate.comingUp=false;
        gate.openness = THREE.MathUtils.damp(gate.openness,gate.validated || gate.comingUp ? 1 : 0,10,dt);
        gate.model.setOpen(gate.openness);
        if (atGate && along <= layout.top+.055 && inbound > 0 && !gate.comingUp) {
          activate(i);
          showMsg(layout.name+' · Descendre vers le quai',2);
          break;
        }
      }
      if (station===null) return;
    }
    const {x,y,z} = ctrl.pos, gate = gates[station];
    const access = stairs[station];
    const streetSide = !riding && access.isStreetSide(x,y,z);
    const support = access.heightAt(x,z);
    ctrl.speedMult = support !== null && y >= support-.34 ? .46 : 1;
    world.visible = streetSide;
    underground.visible = !streetSide;
    if (streetSide && gate.layout.localX(x,z) > gate.layout.top+.095 && y > -.07) {
      restoreStreet();
      gate.comingUp=true;
      gate.openness=1;
      gate.model.setOpen(1);
      showMsg('Sortie · '+gate.layout.name);
      return;
    }
    const s=service();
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
      lamp.visible = !riding || s.t < DWELL;
      lamp.position.x = STOPS[riding ? s.from : station].x + (i-1)*16;
    }
    scenery.cabinLight.visible = riding;
    if (riding) scenery.cabinLight.position.set(s.x+boardedDoor.position,2.17,.12);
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
    if(riding) {
      ctrl.pos.set(s.x+boardedDoor.coach+boardedDoor.offset*.73,DECK+.055,.03);
      ctrl.prevY=ctrl.pos.y;
      room.x=s.x+boardedDoor.cabinCenter;
      if (canAlight(s) && requestedExit === s.from) {
        alight(s.from);
      } else if (canAlight(s) && announcedLeg !== s.leg) {
        announcedLeg=s.leg;
        showMsg('Arrivée à '+STOPS[s.from].name+' · E pour descendre',4);
      }
    }
  }

  function action() {
    if (riding) {
      const s = service();
      if (requestedExit !== null || (s.leg === boardedLeg && s.t < CLOSE)) return null;
      const exit = atArrival(s) ? s.from : s.to;
      return {
        label:'Descendre à '+STOPS[exit].name,
        showPrompt:atArrival(s) || s.t >= LEG-1.8,
        releasePointer:true,
        run() {
          if (canAlight(s)) alight(exit);
          else {
            requestedExit=exit;
            showMsg('Descente demandée · '+STOPS[exit].name,3);
          }
        },
      };
    }
    if(ctrl.mode!=='ground') return null;
    const {x,y,z}=ctrl.pos;
    if(station===null) {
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
    const s=service();
    const stop=STOPS[station], dx=x-stop.x;
    const door=boardingDoors.find(d=>Math.abs(dx-d.position)<1.45);
    if(s.from!==station || !s.open || door===undefined || z>4.4 || z<1.7 || Math.abs(y-DECK)>.45) return null;
    return {label:'Monter · direction '+STOPS[s.to].name,automatic:z<2.48 && ctrl.vel.z<-.9,run(){
      riding=true; boardedDoor=door; boardedLeg=s.leg; announcedLeg=null; requestedExit=null;
      room.x=s.x+door.cabinCenter;
      room.w=door.coach?15.75:17.5;
      place(s.x+door.coach+door.offset*.73,DECK+.055,.03,door.offset<0?-Math.PI/2:Math.PI/2);
      ctrl.furnitureCamera=cabinCamera;
      showMsg('M2 · Prochain arrêt : '+STOPS[s.to].name,3);
    }};
  }
  return {
    update, action, restoreStreet,
    get riding() { return riding; },
    get inside() { return station !== null; },
    get speed() { return trainSpeed; },
    startAtEntrance() {
      const {x, gateZ} = STOPS[0];
      const z = gateZ - 4.1;
      place(x, surfaceGround(x,z,2.8,0,0) ?? 0, z, Math.PI);
    },
    cameraFloor() {
      return riding ? cabinCamera.minY : ground(ctrl.pos.x,ctrl.pos.z) + .28;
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

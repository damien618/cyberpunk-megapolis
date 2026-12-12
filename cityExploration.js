import * as THREE from 'three';

const byId=id=>document.getElementById(id);
const pad=value=>String(value).padStart(2,'0');
const formatTime=minutes=>pad(Math.floor(minutes/60)%24)+':'+pad(minutes%60);

// Optional bearings only. The walker can leave the route at any point.
const stops = {
  flat:['Appartement · escalier',-48,6.65],
  market:['Marché de nuit',-25.7,-30.5],
  fountain:['Fontaine',-110,-6],
  metro:['Métro · Néon-Centre',-2.5,9],
  stadium:['Stade · entrée nord',-78,80],
  west:['Avenue Ouest',-72,3.4],
  court:['Parvis',-58,48],
};
// Follow the crosswalk and the lane west of the garage. On the M2 segment
// walkers can follow the surface route or ride directly to the other entrance.
export const promenade = [
  ['flat',-57,4.4],['flat',-48,4.75],
  ['market',-55.6,4.35],['market',-55.6,-6.5],['market',-41,-6],
  ['market',-41,-27],['market',-25.7,-30],
  ['metro',-41,-27],['metro',-41,-6],['metro',-34,-5.8],['metro',-17,-6],
  ['metro',-11,-6.7],['metro',-3,-7],['metro',-3,5],['metro',-2.5,8],
  ['west',-1,4],['west',-18,4],['west',-27,2],['west',-38,4.6],
  ['west',-49,4.85],['west',-63,4.6],['west',-71,3.8],
  ['fountain',-70,-4],['fountain',-110,-6],['fountain',-110,-11],
  ['court',-110,-5],['court',-72,-5],['court',-55,-5],['court',-55,4.6],
  ['court',-61,4.7],['court',-61,27],['court',-58,27],['court',-58,48],
  ['stadium',-58,70],['stadium',-78,79],
];
const afterTrain = promenade.findIndex(([id])=>id==='fountain');

export function createExploration({camera,renderer,input,quality,atmosphere,resume,pause,phase,signal}) {
  const panel=byId('pause'), guide=byId('cityGuide'), hints=byId('photoHints');
  const time=byId('cityTime'), weather=byId('cityWeather'), cycle=byId('cityCycle');
  const stroll=byId('cityStroll');
  const profile=byId('cityQuality'), volume=byId('cityVolume'), walk=byId('cityWalk');
  const angles=new THREE.Euler(0,0,0,'YXZ'), move=new THREE.Vector3();
  const savedEye=new THREE.Vector3(), savedRotation=new THREE.Quaternion();
  let active=false, saving=false, yaw=0, pitch=0, timer=0, index=0;
  let previousCycle=true, previousHour=0;
  function resetInput() {
    input.keys.clear();
    input.rmb=false;
    input.endFrame();
    document.activeElement?.blur?.();
  }
  function showPause(show) {
    panel.classList.toggle('show',show);
    panel.inert=!show;
    guide.hidden=true;
    resetInput();
    if (!show) return;
    profile.value=quality.name;
    weather.value=atmosphere.mode;
    time.value=String(Math.floor(atmosphere.hour*12)*5);
    byId('cityHour').textContent=formatTime(Number(time.value));
    cycle.checked=atmosphere.running;
    byId('cityResume').focus({preventScroll:true});
  }
  function togglePhoto() {
    if (phase()==='menu') return;
    resetInput();
    if (!active) {
      savedEye.copy(camera.position);
      savedRotation.copy(camera.quaternion);
      angles.setFromQuaternion(camera.quaternion,'YXZ');
      yaw=input.yaw;
      pitch=input.pitch;
      input.yaw=angles.y;
      input.pitch=angles.x;
      previousCycle=atmosphere.running;
      previousHour=atmosphere.hour;
      atmosphere.running=false;
      active=true;
    } else {
      input.yaw=yaw;
      input.pitch=pitch;
      camera.position.copy(savedEye);
      camera.quaternion.copy(savedRotation);
      atmosphere.setHour(previousHour);
      atmosphere.running=previousCycle;
      active=false;
    }
    hints.hidden=!active;
    document.body.classList.toggle('photo',active);
    resume();
  }
  function handleKey(e) {
    if (phase()==='menu' || e.repeat || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.code==='KeyP' || (active && e.code==='Escape')) {
      e.preventDefault();
      togglePhoto();
    } else if (active) {
      if(e.code==='KeyH') hints.hidden=!hints.hidden;
      if(e.code==='Enter') saving=true;
      if(e.code==='Equal'||e.code==='NumpadAdd')atmosphere.setHour(atmosphere.hour+.5);
      if(e.code==='Minus'||e.code==='NumpadSubtract')atmosphere.setHour(atmosphere.hour-.5);
    } else if(e.code==='KeyV' && phase()==='play') {
      stroll.checked=!stroll.checked;
    } else if(e.code==='KeyO'||(e.code==='Escape'&&!document.pointerLockElement)) {
      if(phase()==='pause') resume(); else pause();
    } else if(phase()==='pause'&&e.code==='Enter'&&e.target.tagName!=='BUTTON'&&e.target.tagName!=='SELECT') {
      e.preventDefault(); resume();
    }
  }
  window.addEventListener('keydown',handleKey);
  byId('cityResume').addEventListener('click',resume);
  byId('cityPhoto').addEventListener('click',togglePhoto);
  profile.addEventListener('change',()=>quality.select(profile.value));
  weather.addEventListener('change',()=>atmosphere.setWeather(weather.value));
  time.addEventListener('input',()=>{
    byId('cityHour').textContent=formatTime(Number(time.value));
    atmosphere.setHour(Number(time.value)/60);
  });
  cycle.addEventListener('change',()=>{atmosphere.running=cycle.checked});
  volume.addEventListener('input',()=>signal(Number(volume.value)/100));
  signal(Number(volume.value)/100);
  // Keep the pace of direct travel links, start a new walk at street speed.
  stroll.checked=!new URLSearchParams(location.search).has('arrival');
  walk.value='free';
  walk.addEventListener('change',()=>{index=0;if(walk.value==='tour')stroll.checked=true});
  function frame(dt) {
    input.updateLook(dt);
    camera.rotation.set(input.pitch,input.yaw,0,'YXZ');
    move.set(Number(input.down('KeyD'))-Number(input.down('KeyA')),0,
      Number(input.down('KeyS'))-Number(input.down('KeyW'))).applyQuaternion(camera.quaternion);
    move.y+=Number(input.down('Space'))-Number(input.down('ControlLeft')||input.down('ControlRight'));
    camera.position.addScaledVector(move.normalize(),dt*(input.down('ShiftLeft')?19:4.2));
    input.endFrame();
  }
  function capture(){
    if(!saving)return;
    saving=false;
    // Read the drawing buffer in the render callback, before the next swap.
    renderer.domElement.toBlob(blob=>{
      if(!blob)return;
      const link=document.createElement('a');
      link.href=URL.createObjectURL(blob);
      link.download='Megapolis-'+formatTime(Math.floor(atmosphere.hour*60)).replace(':','h')+'.png';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    },'image/png');
  }
  function directions(dt,player,inMetro) {
    if((timer-=dt)>0)return;
    timer=.13;
    if(walk.value==='free'||active||phase()!=='play'){ guide.hidden=true;return }
    const tour=walk.value==='tour';
    if(tour && !inMetro && ['metro','west'].includes(promenade[index][0]) &&
        Math.hypot(player.x+72,player.z-3.4)<2) index=afterTrain;
    const [id,x,z]=tour?promenade[index]:[walk.value,stops[walk.value][1],stops[walk.value][2]];
    const dx=x-player.x,dz=z-player.z,d=Math.hypot(dx,dz);
    const reached=d<(tour?1.45:id==='stadium'?10:4);
    guide.hidden=false;
    guide.children[0].hidden=inMetro;
    guide.children[0].style.transform='rotate('+(Math.atan2(dx,-dz)+input.yaw)+'rad)';
    guide.children[1].textContent=inMetro?'Métro M2':stops[id][0];
    guide.children[2].textContent=inMetro?(tour?'Sortie Avenue Ouest':'Suivre les sorties'):
      reached?'Sur place':Math.round(d)+' m';
    if(tour && reached && !inMetro) index++;
    if(index===promenade.length) {
      index=0;
      walk.value='free';
    }
  }
  return {showPause,frame,capture,directions,get stroll(){return stroll.checked},get photo(){return active},
    dispose(){panel.inert=true; document.body.classList.remove('photo'); hints.hidden=guide.hidden=true}};
}

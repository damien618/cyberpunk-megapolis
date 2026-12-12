import * as THREE from 'three';

// Short, locally synthesized loops. Spatialization follows the camera, including free photos.
export function cityAudio(camera) {
  let context, master, enabled=false, volume=.65, muted=false, disposed=false;
  let next=0, wasMoving=false;
  const layers={}, sources=[], right=new THREE.Vector3();
  function unlock() {
    if(disposed) return;
    if(!context) {
      const Context=window.AudioContext||window.webkitAudioContext;
      if(!Context)return;
      try { context=new Context(); } catch {return}
      master=context.createGain();
      master.gain.value=0;
      master.connect(context.destination);
      const noise=context.createBuffer(1,context.sampleRate*3,context.sampleRate);
      const data=noise.getChannelData(0);
      for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
      function layer(id,frequency,type='lowpass'){
        const source=context.createBufferSource(), tone=context.createBiquadFilter();
        source.buffer=noise;
        source.loop=true;
        tone.type=type;
        tone.frequency.value=frequency;
        const gain=context.createGain(), pan=context.createStereoPanner();
        gain.gain.value=0;
        source.connect(tone).connect(gain).connect(pan).connect(master);
        source.start(0,Math.random()*2);
        sources.push(source);
        layers[id]={gain:gain.gain,pan:pan.pan,tone:tone.frequency};
      }
      layer('city',185);
      layer('water',2200,'bandpass');
      layer('rain',3900,'highpass');
      layer('market',480,'bandpass');
      layer('train',340);
      layer('tyres',620,'bandpass');
    }
    if(context.state==='suspended'&&!document.hidden) context.resume().catch(()=>{});
  }
  function chime() {
    const now=context.currentTime;
    for(const [index,note] of [659.25,493.88].entries()){
      const start=now+.25*index;
      const sine=context.createOscillator(), envelope=context.createGain();
      sine.frequency.value=note;
      envelope.gain.setValueAtTime(0,start);
      envelope.gain.linearRampToValueAtTime(.035,start+.025);
      envelope.gain.exponentialRampToValueAtTime(.0001,start+.9);
      sine.connect(envelope).connect(master);
      sine.start(start);
      sine.stop(start+1);
    }
  }
  function sync() {
    if(!master)return;
    const gain=enabled&&!document.hidden&&!muted?volume:0;
    master.gain.setTargetAtTime(gain,context.currentTime,.065);
  }
  function key(e) {
    unlock();
    if(e.code==='KeyM'&&!e.repeat){muted=!muted;sync()}
  }
  window.addEventListener('keydown',key);
  window.addEventListener('pointerdown',unlock);
  document.addEventListener('visibilitychange',sync);
  function update(playing,covered,rain,metro,cars) {
    if(enabled!==playing){enabled=playing;sync()}
    if(!context||context.state!=='running'||!enabled||context.currentTime<next)return;
    const now=context.currentTime;
    next=now+.09;
    const pos=camera.position;
    right.setFromMatrixColumn(camera.matrixWorld,0);
    function point(id,level,x,y,z,range){
      const dx=x-pos.x,dy=y-pos.y,dz=z-pos.z;
      const d=Math.hypot(dx,dy,dz);
      layers[id].pan.setTargetAtTime((dx*right.x+dy*right.y+dz*right.z)/Math.max(d,1),now,.08);
      layers[id].gain.setTargetAtTime(level*(1-THREE.MathUtils.smoothstep(d,1,range)),now,.11);
    }
    layers.city.gain.setTargetAtTime(covered ? .048 : .145,now,.45);
    layers.rain.gain.setTargetAtTime(rain*(covered ? .007 : .046),now,.38);
    point('water',covered?0:.18,-110,1,-21,31);
    point('market',metro.inside?0:.115,-25,1.6,-37,17);
    point('train',metro.inside ? .12+.25*Math.min(1,metro.speed/8):0,metro.trainX,-4,0,45);
    layers.train.tone.setTargetAtTime(185+Math.min(metro.speed,15)*24,now,.22);
    const moving=metro.inside&&metro.speed>.35;
    if(wasMoving&&!moving&&metro.inside)chime();
    wasMoving=moving;
    let nearest,dist=24**2;
    for(const car of cars||[]){
      if(car.offstage)continue;
      const d=car.position.distanceToSquared(pos);
      if(d<dist){dist=d;nearest=car}
    }
    if(nearest&&!covered){
      const {x,y,z}=nearest.position;
      point('tyres',Math.min(.24,.021*nearest.speed)*(1+rain*.4),x,y,z,24);
      layers.tyres.tone.setTargetAtTime(240+nearest.speed*50,now,.14);
    }else layers.tyres.gain.setTargetAtTime(0,now,.15);
  }
  return {update,volume(value){volume=value;muted=false;sync()},
    dispose(){
      disposed=true;
      for(const source of sources)source.stop();
      context?.close().catch(()=>{});
    }};
}

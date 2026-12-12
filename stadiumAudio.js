import * as THREE from 'three';

const sources = {
  crowd: './audio/stadium/crowd.mp3',
  chant: './audio/stadium/chant.mp3',
  goal: './audio/stadium/goal.mp3',
  whistle: './audio/stadium/whistle.mp3',
};

export function createStadiumAudio(camera, stadium) {
  let volume = .65;
  let context, master, chantBus, crowdReady;
  let buffers = {}, available = false, disposed = false, muted = false;
  let nextChant = 0, chantSide = 1, previousScore = 0, restarting = false;
  const position = new THREE.Vector3(), forward = new THREE.Vector3();
  const active = new Set();

  function play(name, volume, destination, loop=false) {
    if (!buffers[name]) return;
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = buffers[name];
    source.loop = loop;
    if (loop) {
      source.loopStart = .65;
      source.loopEnd = source.buffer.duration;
    }
    gain.gain.value = volume;
    source.connect(gain).connect(destination);
    active.add(source);
    source.onended = () => {
      active.delete(source);
      source.disconnect();
      gain.disconnect();
    };
    source.start();
  }

  // Blend the tail into the beginning of the room tone before setting its loop.
  function smoothLoop(buffer) {
    const overlap = Math.round(.65*buffer.sampleRate);
    for (let ch=0;ch<buffer.numberOfChannels;ch++) {
      const samples = buffer.getChannelData(ch);
      for (let i=0;i<overlap;i++) {
        const t = i/(overlap-1), end = samples.length-overlap+i;
        samples[end] = samples[end]*(1-t)+samples[i]*t;
      }
    }
  }

  async function unlock() {
    if (disposed || !available) return;
    try {
      if (!context) {
        const AudioContext = window.AudioContext ?? window.webkitAudioContext;
        if (!AudioContext) return;
        context = new AudioContext();
        master = context.createGain();
        master.gain.value = 0;
        master.connect(context.destination);
        chantBus = context.createStereoPanner();
        chantBus.connect(master);
        crowdReady = Promise.allSettled(Object.entries(sources).map(async ([name,url])=>{
          const response = await fetch(url);
          if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
          const buffer = await context.decodeAudioData(await response.arrayBuffer());
          if (name==='crowd') smoothLoop(buffer);
          return [name,buffer];
        })).then(results=>{
          if (disposed) return;
          buffers = Object.fromEntries(results.flatMap(result=>result.status==='fulfilled' ? [result.value] : []));
          for (const result of results) if (result.status==='rejected') console.warn('Stadium audio:',result.reason);
          play('crowd',.5,master,true);
          nextChant = context.currentTime+.8;
        });
      }
      if (context.state!=='running') await context.resume();
      await crowdReady;
    } catch (error) {
      if (!disposed) console.warn('Stadium audio:',error);
    }
  }

  function handleKey(event) {
    if (event.code==='KeyM' && !event.repeat) muted = !muted;
    unlock();
  }
  window.addEventListener('keydown',handleKey);
  window.addEventListener('pointerdown',unlock);

  function update(match, inGame) {
    position.copy(camera.position).sub(stadium.position);
    const edge = Math.hypot(position.x,Math.max(0,Math.abs(position.z)-29));
    const distance = Math.hypot(Math.max(0,edge-56),Math.max(0,position.y-18));
    available = inGame && distance<68;
    const score = match.score[0]+match.score[1];
    const goal = score>previousScore;
    previousScore = score;
    const kickOff = restarting && !match.restarting;
    restarting = match.restarting;
    if (!context || context.state!=='running') return;
    const now = context.currentTime;
    const audible = available && !muted;
    master.gain.setTargetAtTime(audible ? volume*(1-THREE.MathUtils.smoothstep(distance,0,68)) : 0,now,.28);
    if (!audible) return;
    camera.getWorldDirection(forward);
    const rightX = -forward.z, rightZ = forward.x;
    const pan = rightX*(-position.x)+rightZ*(chantSide*52-position.z);
    chantBus.pan.setTargetAtTime(THREE.MathUtils.clamp(pan/66,-.76,.76),now,.32);
    if (goal || kickOff) play('whistle',goal ? .23 : .32,master);
    if (goal) {
      chantSide = match.ball.z>0 ? 1 : -1;
      play('goal',.84,chantBus);
      nextChant = now+11;
    } else if (buffers.chant && now>=nextChant) {
      chantSide *= -1;
      play('chant',.54,chantBus);
      nextChant = now+buffers.chant.duration+6+Math.random()*7;
    }
  }

  function dispose() {
    disposed = true;
    window.removeEventListener('keydown',handleKey);
    window.removeEventListener('pointerdown',unlock);
    for (const source of active) source.stop();
    active.clear();
    context?.close().catch(()=>{});
  }
  return {update,dispose,
    setVolume(value){volume=value;muted=false},
    silence(){if(master) master.gain.setTargetAtTime(0,context.currentTime,.04)}
  };
}

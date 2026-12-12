import * as THREE from 'three';

const {lerp, smoothstep, damp} = THREE.MathUtils;
const colorKeys = new Set(['zenith','horizon','ground','sunColor','cloudCol','moonCol','hemiSky',
  'hemiGnd','sunLightCol','fog','clouds','bg']);
const defaults = {sunDisk:2.5,gtaoBlendIntensity:.85,lutIntensity:.14,cloudOpacity:.45,
  streetLightRange:13,streetLightAngle:.85};
const hours = [[0,'night'],[5,'night'],[6.5,'dusk'],[8,'day'],[16.5,'day'],[18.5,'dusk'],[20,'night'],[24,'night']];
const weather = {clear:[0,0],overcast:[.85,0],rain:[1,1],clearing:[.35,0]};

export function cityAtmosphere(presets, apply, scene) {
  const keys = Object.keys({...defaults,...presets.night});
  const table = {};
  for (const [id,p] of Object.entries(presets)) {
    const row = table[id] = {...defaults,...p};
    for (const key of colorKeys) row[key] = new THREE.Color(row[key]);
  }
  const state = {};
  for (const key of keys) {
    if (colorKeys.has(key)) state[key] = new THREE.Color();
    if (Array.isArray(table.night[key])) state[key] = [];
  }
  const wet = {value:0}, time = {value:0}, night = {value:1};
  const rain = makeRain(time);
  scene.add(rain);
  let hour = 22, elapsed = 0, mode = 'auto', clouds = 0, intensity = 0, countdown = 0;
  let running = true;
  function refresh() {
    const i = hours.findIndex(([h])=>h>hour);
    const [start,a] = hours[i-1], [end,b] = hours[i];
    const t = smoothstep(hour,start,end);
    const from = table[a], to = table[b];
    for (const key of keys) {
      if (colorKeys.has(key)) state[key].lerpColors(from[key],to[key],t);
      else if (Array.isArray(from[key])) {
        for (let j=0;j<from[key].length;j++) state[key][j]=lerp(from[key][j],to[key][j],t);
      } else state[key] = lerp(from[key],to[key],t);
    }
    const angle = (hour-6) * Math.PI / 12;
    state.sunDir[0] = -Math.cos(angle);
    state.sunDir[1] = Math.sin(angle);
    state.sunDir[2] = .38;
    state.sunInt *= 1-.64*clouds;
    state.halo *= 1-clouds;
    state.sunDisk *= 1-clouds;
    state.stars *= 1-clouds;
    state.moon *= 1-.8*clouds;
    state.cloudCover -= .26*clouds;
    state.cloudAlpha = lerp(state.cloudAlpha,1,clouds);
    state.cloudLit *= 1-.8*clouds;
    state.cloudCol.multiplyScalar(1-.48*clouds);
    state.fogD += .0011*clouds+.0014*intensity;
    state.zenith.lerp(state.fog,.8*clouds);
    state.horizon.lerp(state.fog,.7*clouds);
    state.hemiInt *= 1-.17*clouds;
    state.bloom[0] = Math.min(.38,state.bloom[0]+.045*intensity);
    night.value = 1-smoothstep(state.sunDir[1],-.18,.48);
    apply(t < .5 ? a : b, state, night.value, wet.value);
  }
  function update(dt, camera, covered, low) {
    time.value += dt;
    elapsed += dt;
    if (running) hour = (hour + dt/75) % 24;
    const cycle = elapsed % 480;
    const pattern = mode !== 'auto' ? mode : cycle<175?'clear':cycle<250?'overcast':cycle<365?'rain':'clearing';
    const target = weather[pattern];
    clouds = damp(clouds,target[0],mode==='auto' ? .105 : .85,dt);
    intensity = damp(intensity,target[1],mode==='auto' ? .14 : 1.4,dt);
    wet.value = damp(wet.value,intensity,intensity>wet.value ? .42 : .028,dt);
    rain.visible = intensity > .01 && !covered;
    if (rain.visible) {
      rain.position.copy(camera.position);
      rain.material.uniforms.amount.value = intensity;
      rain.geometry.setDrawRange(0,low ? 1200 : 3600);
    }
    countdown -= dt;
    if (countdown<=0) {refresh();countdown=.18}
  }
  return {
    update, wet, night, time,
    get rain(){return intensity}, get hour(){return hour}, get mode(){return mode},
    get running(){return running}, set running(value){running=value},
    setHour(h){hour=(h+24)%24;refresh()},
    setWeather(value){if(Object.hasOwn(weather,value)||value==='auto')mode=value},
  };
}

// A single draw of world-anchored, camera-wrapped streaks. No particle updates on CPU.
function makeRain(time) {
  const positions = new Float32Array(1800*6);
  for(let i=0;i<positions.length;i+=6){
    positions[i]=positions[i+3]=Math.random()*32;
    positions[i+1]=Math.random()*16;
    positions[i+4]=positions[i+1]+16;
    positions[i+2]=positions[i+5]=Math.random()*32;
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(positions,3));
  const rain=new THREE.LineSegments(geo,new THREE.ShaderMaterial({
    uniforms:{time,amount:{value:0}},transparent:true,depthWrite:false,
    vertexShader:`
      uniform float time;
      varying float strength;
      void main(){
        float tip=step(16.,position.y);
        float speed=10.+.17*position.x;
        vec3 velocity=vec3(1.7,-speed,.64);
        vec3 size=vec3(32.,16.,32.);
        vec3 p=mod(position-cameraPosition+time*velocity,size)-size*.5;
        p-=velocity*.021*tip;
        strength=(1.-.86*tip)*smoothstep(.35,2.2,length(p))*(1.-smoothstep(8.,16.,length(p)));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying float strength;
      uniform float amount;
      void main(){
        gl_FragColor=vec4(.50,.67,.91,strength*amount*.38);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  rain.frustumCulled=false;
  rain.visible=false;
  return rain;
}

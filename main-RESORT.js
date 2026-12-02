import * as THREE from 'three';
import {
  acquireWorldRenderer,
  registerWorldLifecycle,
  navigateToWorld,
  copyCompressedTextureProps,
} from './src/scene/WorldLifecycleAdapter.js';
import { CSMLightingManager } from './src/rendering/CSMLightingManager.js';
import { PostProcessingPipeline } from './src/rendering/PostProcessingPipeline.js';
import { calibrateScenePBR } from './src/rendering/PBRMaterialCalibrator.js';
import { AssetManager } from './src/loaders/AssetManager.js';
import { Player } from './player.js?v=20261202-swim';
import { harmoniseHair } from './hair.js?v=8';
import { Controller } from './controller.js?v=20261202-swim';
import { Input } from './input.js';
import { CameraRig } from './cameraRig.js?v=20261001-resort';
import * as layout from './resortLayout.js';
import { createResortMaterials } from './resortMaterials.js';
import { createResortBatch } from './resortGeometry.js';
import { createResortCollision } from './resortCollision.js';
import { buildResortTerrain } from './resortTerrain.js';
import { buildResortBackdrop } from './resortBackdrop.js';
import { createResortLagoon } from './resortLagoon.js';
import { buildResortCorals } from './resortCorals.js';
import { buildResortArchitecture } from './resortArchitecture.js';
import { buildResortBoardwalks } from './resortBoardwalks.js';
import { buildResortPools } from './resortPools.js';
import { createResortGuests } from './resortGuests.js';
import { createResortSurfShirt } from './resortSurfShirt.js';
import { createResortWildlife } from './resortWildlife.js';
import { buildResortProps } from './resortProps.js';
import { buildResortVegetation } from './resortVegetation.js';
import { createResortAtmosphere } from './resortAtmosphere.js';
import { createWaterProbe } from './resortMovement.js';
import { createBeachWadeEffects } from './beachWadeEffects.js';
import { createResortInteractions } from './resortInteractions.js?v=20261202-actions';
import { createIslandSign } from './islandTravel.js';
import { islandTime } from './islandGeography.js';
import * as galleryInteractionModule from './resortGalleryInteraction.js?v=20261202-actions';

// Reconcile Matisse gallery works manifest with multiple-of-4 asset dimensions
const _origFetch = window.fetch;
window.fetch = async function(...args) {
  const res = await _origFetch.apply(this, args);
  const url = typeof args[0] === 'string' ? args[0] : (args[0] && (args[0].url || args[0].href) ? (args[0].url || args[0].href) : '');
  if (url && url.includes('works.json')) {
    try {
      const data = await res.clone().json();
      for (const w of data) {
        if (w.file === 'pommes.jpg') { w.width = 844; w.height = 1104; }
        else if (w.file === 'femme-aquarium.jpg') { w.width = 844; w.height = 672; }
        else if (w.file === 'femme-divan-rose.jpg') { w.width = 844; w.height = 696; }
        else if (w.file === 'poissons-palette.jpg') { w.width = 1552; w.height = 2000; }
        else if (w.file === 'danse.jpg') { w.width = 2000; w.height = 1376; }
      }
      return new Response(JSON.stringify(data), {
        status: res.status,
        statusText: res.statusText,
        headers: res.headers,
      });
    } catch (_) {}
  }
  return res;
};

const renderer = acquireWorldRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
AssetManager.initAssetLoaders(renderer);
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(68,innerWidth/innerHeight,.15,2600);
const maxAniso=Math.min(8,renderer.capabilities.getMaxAnisotropy()),clock=new THREE.Clock();
const collision=createResortCollision(),materials=createResortMaterials(maxAniso),batch=createResortBatch(scene,materials,collision);
const atmosphere=createResortAtmosphere({scene,renderer,camera});
const terrain=buildResortTerrain({scene,maxAniso}),backdrop=buildResortBackdrop(scene);
const ocean=createResortLagoon({scene,maxAniso,skyUniforms:atmosphere.skyUniforms}),corals=buildResortCorals(scene);
const architecture=buildResortArchitecture({scene,batch,materials});
const boardwalks=buildResortBoardwalks({batch,collision}),pools=buildResortPools({scene,batch});
const props=buildResortProps({scene,batch,materials}),vegetation=buildResortVegetation({scene,maxAniso,collision});
batch.finish();collision.boundaries();
const wildlife=createResortWildlife({scene,ocean,corals,collision});
createIslandSign(scene,{...layout.FOREST_GATE,y:layout.terrainHeight(layout.FOREST_GATE.x,layout.FOREST_GATE.z),label:'→ Forêt · La cascade',yaw:-Math.PI/2});
atmosphere.connect({materials,terrain,corals,props,ocean});
if (atmosphere.sun) scene.remove(atmosphere.sun);
const isSoftwareGL = (() => {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rend = dbg ? (gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    return /swiftshader|llvmpipe|software/i.test(rend);
  } catch (_) {
    return false;
  }
})();
const postProcessing = new PostProcessingPipeline(renderer, scene, camera, { preset: 'tropical', enableGTAO: !isSoftwareGL });
const csm = new CSMLightingManager(scene, camera, {
  cascades: 4,
  maxFar: 600,
  splitMeters: [20, 75, 200],
  lightDirection: atmosphere.sun ? new THREE.Vector3().subVectors(atmosphere.sun.target.position, atmosphere.sun.position).normalize() : new THREE.Vector3(-0.4, -0.85, 0.5).normalize(),
  lightIntensity: atmosphere.sun ? atmosphere.sun.intensity : 2.7,
});
csm.setupSceneMaterials(scene);
calibrateScenePBR(scene);
const params=new URLSearchParams(location.search),arrival=params.get('arrival')==='jungle'?layout.FOREST_ARRIVAL:layout.SPAWN;
const spawnPoint=new THREE.Vector3(arrival.x,layout.terrainHeight(arrival.x,arrival.z),arrival.z);
const waterProbe=createWaterProbe(ocean,()=>clock.elapsedTime);
const swimEffects=createBeachWadeEffects(scene,(x,z,t)=>waterProbe(x,z)?.surfaceY??ocean.waterHeightAt(x,z,t),renderer);
let player=null,started=false,paused=false,leaving=false;
const ctrl=new Controller(collision.bw,collision.groundFn,collision.castFn,{onReset:()=>{interactions.stand();ctrl.rescueTo(spawnPoint);},onLand:k=>player?.onLand(k)},{waterProbe,allowWeb:false,stepProbeHeight:.15});
ctrl.rescueTo(spawnPoint);ctrl.speedMult=.55;
const input=new Input(renderer.domElement);input.yaw=arrival.yaw;
const rig=new CameraRig(camera,collision.bw);
const overlay=document.getElementById('overlay');
function lock(){try{renderer.domElement.requestPointerLock?.()?.catch?.(()=>{});}catch{}}
function setResortTime(name,immediate=false){
  const time=islandTime(name);
  atmosphere.setTime(time,immediate);
  wildlife.setTime(time);
  if (atmosphere.sun) {
    const dir = new THREE.Vector3().subVectors(atmosphere.sun.target.position, atmosphere.sun.position).normalize();
    csm.setLightDirection(dir);
    csm.setLightColorAndIntensity(atmosphere.sun.color, atmosphere.sun.intensity);
  }
}
const initialTime=islandTime(params.get('time')??'day');setResortTime(initialTime,true);
// Reuse the avatar and wardrobe, with the same material records as the jungle.
const records=await fetch('./chars/data/materials.json').then(r=>r.json());
const textureCache=new Map(),loader=new THREE.TextureLoader();
const surfShirt=createResortSurfShirt();
function texture(file,srgb){
  const path=file.replace(/\.(tga|psd|tif|png)$/i,'.webp'),key=path+srgb;
  if(!textureCache.has(key)){
    const t=new THREE.Texture();
    t.flipY=false;
    t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.LinearSRGBColorSpace;
    textureCache.set(key,t);
    AssetManager.loadCompressedTexture(renderer,'./chars/textures/'+encodeURIComponent(path),{
      colorSpace:srgb?THREE.SRGBColorSpace:THREE.LinearSRGBColorSpace,
      flipY:false,
    }).then(loaded=>{
      copyCompressedTextureProps(t, loaded);
    }).catch(e=>console.warn('[resort texture]',path,e));
  }
  return textureCache.get(key);
}
function avatarMaterial(name){
  const record=records[name];
  if(!record)return new THREE.MeshStandardMaterial({color:0xd6bb9d});
  const material=new THREE.MeshStandardMaterial({roughness:.8});
  material.color.setRGB(...record.color.slice(0,3));
  if(record.normalTex)material.normalMap=texture(record.normalTex,false);
  if(name==='MAT_SurvGirl_Tshirt01'){
    surfShirt.apply(material);
    csm.setupMaterial(material);
  }else if(record.tex)material.map=texture(record.tex,true);
  if(record.mode===1){
    material.alphaTest=record.cutoff??.5;
    material.alphaToCoverage=true;
  }else if(record.mode>=2){
    material.transparent=true;
    material.opacity=Math.max(record.color[3]??1,.1);
    material.depthWrite=record.mode<3;
  }
  if(name.toLowerCase().includes('tshirt'))material.side=THREE.DoubleSide;
  return material;
}
const loadingPlayer=new Player(scene);
const playerReady=loadingPlayer.load('girl',avatarMaterial,undefined,{deferAnimations:true}).then(async()=>{
  const tshirt=loadingPlayer.clothing.tshirt.mesh;
  if(tshirt)surfShirt.fit(tshirt);
  player=loadingPlayer;
  const img=file=>new Promise(resolve=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>resolve(null);i.src='./chars/textures/'+file.replace(/\.(tga|psd|tif|png)$/i,'.webp');});
  const [scalp,strands,strandsAO]=await Promise.all([img(records.MAT_SurvGirl_Head.tex),img(records.MAT_SurvGirl_Hair.tex),img(records.MAT_SurvGirl_Hair.aoTex)]);
  player.addWardrobePart('hairCrown',harmoniseHair(player,{scalp,strands,strandsAO}));return player;
}).catch(e=>{console.error('[resort avatar]',e);return null;});
const guests=createResortGuests(scene);
const guestsReady=guests.ready.catch(e=>{console.error('[resort guests]',e);return [];});
const interactions=createResortInteractions({ctrl,input,playerReady:()=>player,getTime:()=>atmosphere.time,onLeave:()=>{leaving=true;},renderer});
// The optional gallery interaction may still be an empty work-in-progress module.
const galleryInteraction=typeof galleryInteractionModule.createGalleryInteraction==='function'
  ?galleryInteractionModule.createGalleryInteraction({scene,camera,renderer,gallery:props.gallery,input,ctrl}):null;
const controls=document.createElement('nav');controls.id='resortTimeControls';controls.setAttribute('aria-label','Ambiance du village');
controls.innerHTML='<button data-resort-time="day">☀ Jour</button><button data-resort-time="sunset">◒ Coucher</button><button data-resort-time="night">☾ Nuit</button>';document.body.appendChild(controls);
document.querySelectorAll('.brief-resort .tt-btn,[data-resort-time]').forEach(b=>b.addEventListener('click',()=>setResortTime(b.dataset.time||b.dataset.resortTime)));
setResortTime(initialTime,true);
let environmentTarget=null,disposed=false,frameId=0;
const pmrem=new THREE.PMREMGenerator(renderer);
loader.load('./data/env_equirect.png',t=>{if(disposed){t.dispose();return;}t.mapping=THREE.EquirectangularReflectionMapping;t.colorSpace=THREE.SRGBColorSpace;const env=pmrem.fromEquirectangular(t);environmentTarget=env;scene.environment=env.texture;scene.environmentIntensity=.4;t.dispose();pmrem.dispose();});
function start(){if(!started){started=true;setResortTime(atmosphere.time,true);}paused=false;overlay.style.display='none';lock();}
window.__startResort=start;document.getElementById('startBtn').addEventListener('click',start);
renderer.domElement.addEventListener('click',()=>{if(started&&!paused&&!leaving&&!galleryInteraction?.isOpen&&!galleryInteraction?.hasPrompt&&!interactions.hasPrompt)lock();});
let usedLock=false;
document.addEventListener('pointerlockchange',()=>{
  usedLock=usedLock||document.pointerLockElement!==null;
  // Dropping the lock so prompt buttons can be clicked or paintings viewed is intentional.
  if((galleryInteraction?.isOpen||galleryInteraction?.hasPrompt||interactions.hasPrompt||interactions.resting||leaving)&&document.pointerLockElement===null){
    paused=false;overlay.style.display='none';return;
  }
  if(!usedLock||leaving)return;
  paused=!input.locked;
  overlay.style.display=paused?'flex':'none';
  if(paused)interactions.hide();
});
document.addEventListener('keydown',e=>{
  if(galleryInteraction?.isOpen)return;
  if(galleryInteraction?.hasPrompt&&e.code==='Escape'){galleryInteraction.dismissPrompt?.();return;}
  if(e.code==='Escape'&&started&&!input.locked){paused=true;overlay.style.display='flex';interactions.hide();}
  if(e.code==='Enter'&&paused)start();
});
const forward=new THREE.Vector3();
const swimHand=new THREE.Vector3();
let wasSwimming=false;
function animate(){if(disposed)return;frameId=requestAnimationFrame(animate);const dt=Math.min(.033,clock.getDelta()),t=clock.elapsedTime;
  const inArtModal=galleryInteraction?.update(camera)??false;
  if(started&&!paused&&!leaving&&!inArtModal){input.updateLook(dt);rig.forward(forward,input);if(!interactions.update())ctrl.update(dt,input,input.yaw,forward);if(ctrl.pos.y < -30)ctrl.rescueTo(spawnPoint);}
  ocean.update(t);terrain.update(t);corals.update(t);pools.update(t);props.update(t,ocean);guests.update(dt,t,camera.position);
  wildlife.update(dt,t,ctrl.pos,ctrl.vel);
  if(player){
    const target=interactions.restTarget;
    player.group.rotation.order='XYZ';
    player.group.rotation.x=0;player.group.rotation.z=0;
    player.setOutfit({hat:false,backpack:false,pants:false,shoes:false,longSleeves:false,swim:true});
    player.update({dt,mode:ctrl.mode,pos:ctrl.pos,vel:ctrl.vel,webOn:false,anchor:ctrl.anchor,
      posture:interactions.posture,facingYaw:interactions.facingYaw,
      floorY:target?.floorY,seatPose:target?.seatPose,liePose:target?.liePose,waterSurface:ctrl.waterY});
    // Only the hammock sways the whole body; the lounger bends at the spine.
    player.group.rotation.x=interactions.restState==='hammock-lie'?props.hammock.rotation.x:0;
  }
  const swimming=ctrl.mode==='swim';
  if(swimming&&!wasSwimming)swimEffects.step(ctrl.pos.x,ctrl.pos.z,t,.85);
  if(swimming&&player?.swimPose?.waterPush){
    for(const side of ['l','r']){
      const hand=player.bones[`hand_${side}`];
      if(!hand)continue;
      hand.getWorldPosition(swimHand);
      const surface=waterProbe(swimHand.x,swimHand.z)?.surfaceY;
      if(surface!==undefined&&Math.abs(swimHand.y-surface)<.22)swimEffects.step(swimHand.x,swimHand.z,t,.95);
    }
  }
  wasSwimming=swimming;
  swimEffects.update(t,true);
  rig.update(dt,input,ctrl);atmosphere.update(dt,ctrl.pos);vegetation.update(camera.position,dt);architecture.update(camera.position);batch.update(camera.position);
  document.getElementById('mode').textContent=ctrl.mode;document.getElementById('speed').textContent=Math.round(ctrl.vel.length()*3.6);document.getElementById('height').textContent=ctrl.pos.y.toFixed(1);
  csm.update();
  postProcessing.render(dt);
  input.endFrame();
}
function resize(){
  camera.aspect=innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
  postProcessing.setSize(innerWidth,innerHeight);
}
window.addEventListener('resize',resize);
function dispose(){
  if(disposed)return;disposed=true;cancelAnimationFrame(frameId);window.removeEventListener('resize',resize);
  csm?.dispose();
  postProcessing?.dispose();
  props.gallery.dispose();
  interactions.dispose();
  galleryInteraction?.dispose();
  const geometries=new Set(),mats=new Set(),textures=new Set();
  scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m){mats.add(m);for(const t of Object.values(m))if(t?.isTexture)textures.add(t);}});
  textures.forEach(t=>t.dispose());geometries.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());environmentTarget?.dispose();
}
registerWorldLifecycle('resort', {
  scene,
  camera,
  composer: postProcessing.composer,
  postProcessing,
  csm,
  input,
  mixers: [],
  extraDisposables: [controls, surfShirt.texture],
  onDispose: () => {
    dispose();
  },
});
window.addEventListener('pagehide',event=>{if(!event.persisted)dispose();});
window.__resort={THREE,scene,camera,renderer,ctrl,input,rig,collision,batch,bw:collision.bw,world:collision.world,layout,terrainHeight:layout.terrainHeight,waterProbe,ocean,terrain,backdrop,architecture,boardwalks,pools,props,vegetation,corals,atmosphere,wildlife,interactions,galleryInteraction,spawnPoint,setResortTime,playerReady,galleryReady:props.gallery.ready,guests,guestsReady,dispose,get player(){return player;},get time(){return atmosphere.time;}};
window.__villa=window.__resort;
if(params.get('arrival')==='jungle'||window.__startRequested)start();
animate();

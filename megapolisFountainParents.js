import * as THREE from 'three';
import {boneNamed, cloneSkinned, loadGuestRig, rootBoneOf, seatedRig} from './crowd.js?v=68';

const FALLBACK_CAST = [['ballroom/Brian',1.83],['opera/Kate',1.67],['ballroom/Louise',1.71]];
const CLIPS = './glb/visitors/ballroom/mixamo-clips.glb';

async function selectParents(people,renderer) {
  // Use three guests already loaded for the street whenever possible.
  const cast=[...new Map(people.map(p=>[p.cast,p])).values()];
  if (cast.length>=3) return cast.slice(0,3).map(p=>({body:p.group,idle:p.idle.getClip()}));
  const loaded=await Promise.allSettled(FALLBACK_CAST.map(async ([model,height])=>{
    const rig=await loadGuestRig({model:`./glb/visitors/${model}.glb`,walk:CLIPS,idle:CLIPS,
      walkClipName:'walk',idleClipName:'idle',height,retarget:true,recolor:'keep',lit:true,renderer});
    rig.scene.scale.setScalar(rig.fitHeight/rig.measured);
    return {body:rig.scene,idle:rig.idleClip};
  }));
  return loaded.flatMap(r=>r.status==='fulfilled'?[r.value]:[]);
}

export async function createFountainParents(parent,seats,people,renderer) {
  const group=new THREE.Group();
  group.name='Fountain · Seated parents';
  group.visible=false;
  parent.add(group);
  const cast=await selectParents(people,renderer);
  const point=new THREE.Vector3();
  const parents=cast.flatMap(({body:source,idle},i)=>{
    const seat=seats[i], body=cloneSkinned(source), holder=new THREE.Group();
    const hips=rootBoneOf(body), sit=seatedRig(body);
    if (!hips || !sit) return [];
    holder.name='Fountain · Parent '+(i+1);
    holder.position.set(seat.x,seat.y,seat.z);
    holder.rotation.y=seat.yaw;
    body.position.set(0,0,0);
    group.add(holder); holder.add(body);

    const mixer=new THREE.AnimationMixer(body);
    const action=mixer.clipAction(idle).play();
    action.time=idle.duration*(i+.33)/cast.length;
    action.timeScale=.55+i*.07;
    sit.state.lean=[.12,.06,.19][i];
    sit.state.reach=[1,-1].map(side=>({
      hand:holder.localToWorld(new THREE.Vector3(side*.145,.205,.28)),
      pole:new THREE.Vector3(side*.53,-.42,-.45).applyAxisAngle(THREE.Object3D.DEFAULT_UP,seat.yaw),
    }));

    function settle() {
      // The hips stay attached to the top of the bench as the idle shifts.
      body.updateWorldMatrix(true,true);
      const current=holder.worldToLocal(hips.getWorldPosition(point));
      body.position.y+=.112-current.y;
      body.position.z+=.035-current.z;
      sit();
    }
    mixer.update(0);
    settle();
    // Fit the shins to the low slats so shoes rest near the plaza rather
    // than penetrating it. A small forward tilt preserves the seated pose.
    const feet=sit.rig.foot.map(name=>boneNamed(body,name)).filter(Boolean);
    const expectedAnkle=parent.getWorldPosition(point).y+.075;
    if(feet.length) {
      let softBend=sit.rest.knee, extended=softBend+.64;
      for(let iteration=0;iteration<10;iteration++) {
        const knee=(softBend+extended)/2;
        sit.state.knee=knee;
        sit.state.ankle=sit.rest.ankle-(knee-sit.rest.knee);
        sit();
        const ankle=Math.min(...feet.map(foot=>foot.getWorldPosition(point).y));
        if(ankle<expectedAnkle) softBend=knee;
        else extended=knee;
      }
    }
    return [{body,mixer,settle}];
  });
  let elapsed=0;
  return {
    update(dt,visible) {
      group.visible=visible;
      if (!visible) return;
      elapsed+=dt;
      if (elapsed<1/30) return;
      for(const {mixer,settle} of parents) { mixer.update(elapsed); settle(); }
      elapsed=0;
    },
    dispose() {
      for(const {mixer,body} of parents) { mixer.stopAllAction(); mixer.uncacheRoot(body); }
    },
  };
}

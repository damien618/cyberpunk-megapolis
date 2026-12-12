import * as THREE from 'three';
import { cloneSkinned, customRig, rootBoneOf, armReach, boneNamed } from './crowd.js?v=68';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getGLTFLoader } from './src/loaders/AssetManager.js';

const views = 8, frames = 3;
const { lerp, smoothstep } = THREE.MathUtils;
const tau = Math.PI*2;
const closeRange = 7;
const closeBudget = 24;
const repose = [
  [.101,.045,.36], // palms resting on the thighs
  [.063,.10,.295], // hands resting in the lap
  [.117,.19,.275], // one hand resting higher
];

function rhythm(variation) {
  return {
    rest:Math.floor(variation*3),
    side:variation<.5 ? 0 : 1,
    offset:variation*91.7,
    frequency:2.4+variation*.92,
    delay:.10+variation*.94,
    raisesHand:variation>.75,
    claps:variation>.14,
    duration:2.2+variation*1.35,
  };
}

function prepareFanMeshes(model,anisotropy) {
  const materials = new Map();
  model.traverse(mesh=>{
    if (!mesh.isSkinnedMesh) return;
    if (!materials.has(mesh.material)) materials.set(mesh.material,[]);
    materials.get(mesh.material).push(mesh);
  });
  for (const [material,meshes] of materials) {
    if (material.map) material.map.anisotropy = anisotropy;
    if (material.isMeshStandardMaterial) {
      material.metalness = 0;
      material.roughness = .86;
      material.metalnessMap = null;
      material.roughnessMap = null;
      material.normalScale.multiplyScalar(.56);
    }
    // Hair cards and masked body sheets need coverage at close range. They
    // are rendered once, with depth, instead of as two blended passes.
    if (material.transparent) {
      material.alphaTest = Math.max(.38,material.alphaTest);
      material.transparent = false;
      material.depthWrite = true;
    }
    const [main,...rest] = meshes;
    if (!rest.length || rest.some(mesh=>!(mesh.bindMatrix.equals(main.bindMatrix) &&
        mesh.matrix.equals(main.matrix) && mesh.parent===main.parent))) continue;
    const merged = mergeGeometries(meshes.map(mesh=>mesh.geometry));
    if (!merged) continue;
    main.geometry = merged;
    for (const mesh of rest) mesh.removeFromParent();
  }
}
const cast = [
  'glb/visitors/man.glb',
  'glb/visitors/woman.glb',
  'glb/visitors/ballroom/Brian.glb',
  'glb/visitors/ballroom/Louise.glb',
];

function poseFan(model, variant) {
  const pose = customRig(model);
  const hips = rootBoneOf(model);
  const arms = armReach(model);
  const target = new THREE.Vector3(), pole = new THREE.Vector3();
  const current = new THREE.Vector3(), origin = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const parentRotation = new THREE.Quaternion(), turn = new THREE.Quaternion();
  const thumbward = new THREE.Vector3(), palm = new THREE.Vector3(), forward = new THREE.Vector3();
  const forearm = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const wristRotation = new THREE.Quaternion();

  function wristBasis(fingers, thumb) {
    palm.crossVectors(fingers,thumb).normalize();
    thumb.crossVectors(palm,fingers).normalize();
    return basis.makeBasis(thumb,palm,fingers);
  }

  // Recover the hand's anatomical axes from the rig itself. The four models
  // don't share bone rolls, so use the knuckles instead of assuming local axes.
  const restWrists = arms.hand.map((hand,i)=>{
    const side = i===0 ? 'Left' : 'Right';
    const index = boneNamed(model,side+'HandIndex1');
    const middle = boneNamed(model,side+'HandMiddle1');
    const little = boneNamed(model,side+'HandPinky1');
    if (!hand || !index || !middle || !little) return null;
    hand.worldToLocal(middle.getWorldPosition(forward)).normalize();
    hand.worldToLocal(index.getWorldPosition(thumbward));
    hand.worldToLocal(little.getWorldPosition(current));
    thumbward.sub(current).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(wristBasis(forward,thumbward)).invert();
  });

  function placeWrist(i,clap,raised) {
    const hand = arms.hand[i];
    if (!restWrists[i]) return;
    const sign = i===0 ? 1 : -1;
    // At rest the palm lies over the thigh. Applause turns it inward, and
    // a raised hand faces the pitch. Keep the fingers near the forearm axis.
    direction.set(-sign*clap*.86,-(1-clap)*(1-raised),raised+clap*.18)
      .transformDirection(model.matrixWorld);
    forward.set(-sign*clap*.12,lerp(-.22,.93,Math.max(clap,raised)),lerp(1,.26,raised))
      .transformDirection(model.matrixWorld);
    hand.getWorldPosition(forearm).sub(arms.lower[i].getWorldPosition(origin)).normalize();
    const bend = forearm.angleTo(forward);
    if (bend>.75) {
      turn.setFromUnitVectors(forearm,forward);
      forward.copy(forearm).applyQuaternion(turn.slerp(wristRotation.identity(),1-.75/bend));
    }
    thumbward.crossVectors(direction,forward).multiplyScalar(sign);
    if (thumbward.lengthSq()<1e-5) return;
    wristRotation.setFromRotationMatrix(wristBasis(forward,thumbward.normalize()))
      .multiply(restWrists[i]);
    hand.parent.getWorldQuaternion(parentRotation);
    hand.quaternion.copy(parentRotation.invert().multiply(wristRotation));
  }
  function aim(bone,child,x,y,z) {
    bone.updateWorldMatrix(true,true);
    bone.getWorldPosition(origin);
    child.getWorldPosition(current).sub(origin).normalize();
    direction.set(x,y,z).transformDirection(model.matrixWorld);
    turn.setFromUnitVectors(current,direction);
    bone.parent.getWorldQuaternion(parentRotation);
    bone.quaternion.premultiply(parentRotation)
      .premultiply(turn).premultiply(parentRotation.invert());
  }
  const legs = [0,1].map(side=>{
    const thigh = boneNamed(model,pose.rig.thigh[side]);
    const shin = boneNamed(model,pose.rig.calf[side]);
    const foot = boneNamed(model,pose.rig.foot[side]);
    const toe = boneNamed(model,side===0 ? 'LeftToeBase' : 'RightToeBase');
    const sign = side===0 ? 1 : -1;
    aim(thigh,shin,sign*.15,-.16,.975);
    aim(shin,foot,-sign*.10,-.975,-.18);
    if (toe) aim(foot,toe,sign*.09,-.13,.97);
    return [thigh,shin,foot].map(bone=>[bone,bone.quaternion.clone()]);
  }).flat();

  const spine = boneNamed(model,pose.rig.spine[0]);
  const head = boneNamed(model,pose.rig.head[0]);
  function poseAt(time, style, cheerAge = -1, scored = false) {
    const { rest,side,offset,frequency,delay,raisesHand,claps,duration } = style;
    const phase = time*.52+offset;
    const reaction = cheerAge-delay;
    const goal = smoothstep(reaction,0,.33)*(1-smoothstep(reaction,duration-.66,duration));
    const gap = .031+.053*(.5+.5*Math.cos(tau*frequency*time+offset));
    // Short, sparse gestures during play, independently timed in each seat.
    const stir = smoothstep(Math.sin(phase),.88,.997)*(.31+rest*.11);
    const glance = .20*Math.sin(phase*.47)*smoothstep(Math.sin(phase*.31),.35,.96);
    const clap = claps ? goal*(scored && raisesHand ? .08 : scored ? .9 : .32) : 0;
    const lift = goal*(scored && raisesHand ? .89 : 0);
    pose.state.head = [-.025+.027*Math.sin(phase*1.6)+lift*.12,0];
    pose.state.lean = .09+rest*.028+.022*Math.sin(phase)+.085*clap;
    model.position.set(0,0,0);
    pose();
    if (head) head.rotateY(glance);
    if (spine) spine.rotateZ(.019*Math.sin(phase*.82));
    for (const [bone,rotation] of legs) bone.quaternion.copy(rotation);
    model.updateMatrixWorld(true);
    const hipHeight = model.worldToLocal(hips.getWorldPosition(origin)).y;
    model.position.set(0,.485-hipHeight*model.scale.y,-.034);
    model.updateMatrixWorld(true);
    for (let i=0;i<2;i++) {
      const sign = i===0 ? 1 : -1;
      const [x,y,z] = i===side ? repose[rest] : repose[0];
      const gesture = i===side ? stir : 0;
      const raised = i===side ? lift : lift*.20;
      const clappingX = lerp(x+gesture*.02,gap,clap);
      const clappingY = lerp(y+gesture*.18,.37+.017*Math.sin(phase+sign),clap);
      const clappingZ = lerp(z-gesture*.09,.37,clap);
      target.set(sign*lerp(clappingX,.139,raised),
        hipHeight+lerp(clappingY,.79,raised),lerp(clappingZ,.29,raised));
      // The solver takes a direction, independent of the seat's position.
      // Down and slightly outward places the elbow beside the rib cage.
      pole.set(sign*lerp(.24,.56,clap),-1,lerp(.13,-.10,raised))
        .transformDirection(model.matrixWorld);
      arms.reach(i,model.localToWorld(target),pole);
      placeWrist(i,clap,raised);
    }
  }
  poseAt(0,rhythm(variant/4));
  return poseAt;
}

function bakeAtlas(renderer, templates) {
  const width=256, height=304, rows=templates.length*frames;
  const atlas = new THREE.WebGLRenderTarget(width*views,height*rows,{
    minFilter:THREE.LinearMipmapLinearFilter,
  });
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xedf6ff,0xaabdd9,2.4));
  const key = new THREE.DirectionalLight(0xffeed9,2.05);
  key.position.set(-2,3,4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xc0e1ff,1.2);
  rim.position.set(2,2,-3);
  scene.add(rim);
  const camera = new THREE.OrthographicCamera(-.63,.63,.866,-.866,.05,12);
  const oldTarget = renderer.getRenderTarget();
  const oldColor = renderer.getClearColor(new THREE.Color()), oldAlpha = renderer.getClearAlpha();
  const autoClear = renderer.autoClear;
  try {
    renderer.autoClear = false;
    renderer.setRenderTarget(atlas);
    renderer.setClearColor(0,0);
    renderer.clear();
    for (const [kind,{model,pose}] of templates.entries()) {
      scene.add(model);
      for (let frame=0;frame<frames;frame++) {
        const style = rhythm(frame===2 ? .86 : (kind*.18+frame*.36)%1);
        pose(frame*.27,style,frame===2 ? 1.65 : -1,true);
        for (let i=0;i<views;i++) {
          const angle = i*Math.PI*2/views;
          // Bake from the same horizontal direction used to select the
          // impostor in the stands. The small lift preserves the top of heads.
          camera.position.set(4*Math.sin(angle),1.1,4*Math.cos(angle));
          camera.lookAt(0,.8,0);
          atlas.viewport.set(i*width,(kind*frames+frame)*height,width,height);
          atlas.scissor.copy(atlas.viewport);
          atlas.scissorTest=true;
          renderer.setRenderTarget(atlas);
          renderer.clearDepth();
          renderer.render(scene,camera);
        }
      }
      scene.remove(model);
      // The atlas rigs never join the world. Meshes share materials with
      // close spectators, but each skeleton owns its own GPU bone texture.
      model.traverse(o => o.skeleton?.dispose());
    }
    // Generate the mip chain once after baking all views. At a distance the
    // minification filter picks a stable averaged silhouette.
    atlas.texture.generateMipmaps=true;
    renderer.render(scene,camera);
  } finally {
    renderer.setRenderTarget(oldTarget);
    renderer.setClearColor(oldColor,oldAlpha);
    renderer.autoClear=autoClear;
  }
  return atlas;
}

function fanMaterial(atlas,rows) {
  return new THREE.ShaderMaterial({
    transparent:true,
    depthWrite:true,
    uniforms:{
      atlas:{value:atlas.texture}, eye:{value:new THREE.Vector3()},
      clock:{value:0}, goal:{value:0}, homeScored:{value:0},
    },
    vertexShader:`
      uniform vec3 eye;
      uniform float clock, goal, homeScored;
      attribute vec3 fan;
      varying vec2 sampleUV;
      varying float shade;
      varying float visitorPalette;
      varying float garmentHeight;
      void main() {
        vec3 seat=instanceMatrix[3].xyz;
        vec2 toEye=eye.xz-seat.xz;
        float heading=atan(toEye.x,toEye.y);
        float angle=heading-fan.y;
        float view=mod(floor(angle*1.2732395+.5)+8.,8.);
        float home=step(0.,seat.z);
        float sinceGoal=3.7-goal;
        float reaction=(1.-abs(home-homeScored))*step(.13+fan.z*.81,sinceGoal)*step(.15+fan.z*.51,goal);
        float phase=clock*(1.35+.65*fan.z)+fan.z*105.;
        float pose=reaction>.5 && fan.z>.22 ? 2. : step(.48,fan.z);
        float row=fan.x*3.+pose;
        // A two-pixel inset keeps adjacent poses out of the texture sample.
        sampleUV=(vec2(view,row)+mix(vec2(.016,.014),vec2(.984,.986),uv))/vec2(8.,${rows}.);
        vec3 right=vec3(cos(heading),0.,-sin(heading));
        vec3 vertex=seat+right*position.x*instanceMatrix[0].w;
        vertex.y+=position.y*instanceMatrix[1].y+(.004+.024*reaction)*sin(phase);
        shade=.81+.17*fan.z;
        visitorPalette=fan.z+(1.-home)*2.;
        garmentHeight=position.y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(vertex,1.);
      }`,
    fragmentShader:`
      uniform sampler2D atlas;
      varying vec2 sampleUV;
      varying float shade;
      varying float visitorPalette;
      varying float garmentHeight;
      void main() {
        vec4 color=texture2D(atlas,sampleUV);
        if (color.a<.17) discard;
        color.rgb/=max(.17,color.a);
        float torso = smoothstep(.48,.66,garmentHeight)*(1.-smoothstep(.94,1.08,garmentHeight));
        float fabric = torso*smoothstep(.018,.056,color.b-color.r)*smoothstep(.05,.17,color.b);
        float away = step(2.,visitorPalette)*step(.25,fract(visitorPalette));
        float alt = (1.-away)*step(.83,fract(visitorPalette));
        vec3 red = color.rgb*vec3(2.4,.84,.64)+vec3(.082,.009,.008);
        vec3 olive = color.rgb*vec3(1.26,1.34,.73)+vec3(.018,.021,.015);
        color.rgb = mix(color.rgb,red,away*fabric);
        color.rgb = mix(color.rgb,olive,alt*fabric);
        gl_FragColor=vec4(color.rgb*shade,smoothstep(.17,.61,color.a));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export async function createSpectators(parent,seatMatrices,seatCount,renderer) {
  const loader = getGLTFLoader(renderer);
  const anisotropy = Math.min(8,renderer.capabilities.getMaxAnisotropy());
  const models = await Promise.allSettled(cast.map(url=>loader.loadAsync(url)));
  const templates=models.flatMap(({value},variant)=>{
    if (!value) return [];
    const model = value.scene;
    prepareFanMeshes(model,anisotropy);
    model.traverse(o=>{
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = false;
      o.frustumCulled = false;
    });
    return [{model,source:cloneSkinned(model),pose:poseFan(model,variant)}];
  });
  if (!templates.length) throw new Error('No stadium supporters could be loaded');
  const filled = [];
  let seed = 372;
  const random = ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const matrix = new THREE.Matrix4();
  for (let seat=0;seat<seatCount;seat++) {
    if (random()>.71+.09*Math.cos(seat*.026)) continue;
    matrix.fromArray(seatMatrices.array,seat*16);
    const heading = Math.atan2(matrix.elements[8],matrix.elements[10])+Math.PI;
    const size = .92+random()*.13;
    const variation = random();
    filled.push({
      position:new THREE.Vector3().setFromMatrixPosition(matrix), heading,
      size, kind:Math.floor(random()*templates.length), variation, style:rhythm(variation),
    });
  }

  const sources = templates.map(({source})=>source);
  const atlas = bakeAtlas(renderer,templates);
  const material = fanMaterial(atlas,templates.length*frames);
  const geometry = new THREE.PlaneGeometry(1.26,1.732).translate(0,.8,0);
  const group = new THREE.Group();
  group.name = 'Megapolis · Supporters';
  parent.add(group);
  for (let first=0;first<filled.length;first+=450) {
    const people = filled.slice(first,first+450);
    const localGeometry=geometry.clone();
    const flags=new THREE.InstancedBufferAttribute(new Float32Array(people.length*3),3);
    const batch = new THREE.InstancedMesh(localGeometry,material,people.length);
    batch.name = 'Supporters · tribune';
    localGeometry.setAttribute('fan',flags);
    people.forEach((person,i)=>{
      const {kind,heading,size,position,variation} = person;
      matrix.makeScale(size,size,size).setPosition(position);
      batch.setMatrixAt(i,matrix);
      flags.setXYZ(i,kind,heading,variation);
      Object.assign(person,{batch,index:i});
    });
    batch.computeBoundingSphere();
    batch.boundingSphere.radius+=1.2;
    group.add(batch);
  }
  geometry.dispose();

  // A small pool takes over the nearest occupied seats in real 3D, so their
  // pose and parallax hold up while the player walks through the row.
  const pool = sources.map(()=>[]);
  const capacity = kind => kind < 2 ? 10 : 8;
  function acquire(kind) {
    const spare = pool[kind].find(rig=>!rig.anchor.parent);
    if (spare) return spare;
    const body = cloneSkinned(sources[kind]);
    const rig = {anchor:new THREE.Group(),pose:poseFan(body,kind)};
    rig.anchor.add(body);
    pool[kind].push(rig);
    return rig;
  }
  // Restrict the search for nearby seats to adjacent blocks.
  const blocks = new Map(), blockSize = closeRange*2;
  for (const person of filled) {
    const key = Math.floor(person.position.x/blockSize)*1000+Math.floor(person.position.z/blockSize);
    if (!blocks.has(key)) blocks.set(key,[]);
    blocks.get(key).push(person);
  }
  const activeBlocks = new Set();
  function includeBlocks(point) {
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++){
      const block=blocks.get((Math.floor(point.x/blockSize)+i)*1000+Math.floor(point.z/blockSize)+j);
      if(block)activeBlocks.add(block);
    }
  }
  function markSprite(person,width) {
    // The fourth entry of the first column carries billboard width in the
    // vertex shader. Setting it to zero collapses the sprite behind its rig.
    const attr=person.batch.instanceMatrix;
    attr.array[person.index*16+3]=width;
    attr.needsUpdate=true;
  }
  for (const person of filled) markSprite(person,person.size);

  let lastTime = -1;
  let nearby = [];
  const lastEye = new THREE.Vector3(Infinity,Infinity,Infinity);
  const lastPlayer = lastEye.clone();
  function update(eye,player,match) {
    material.uniforms.eye.value.copy(eye);
    material.uniforms.clock.value=match.time;
    material.uniforms.goal.value=match.cheer;
    material.uniforms.homeScored.value=Number(match.ball.z>0);
    if (lastEye.distanceToSquared(eye)>.13 || lastPlayer.distanceToSquared(player)>.13 ||
        match.time-lastTime>.5) {
      const candidates = [];
      activeBlocks.clear();
      includeBlocks(eye);
      includeBlocks(player);
      for (const block of activeBlocks) for (const person of block) {
        const distance = Math.min(person.position.distanceToSquared(eye),
          person.position.distanceToSquared(player)+2);
        if (distance<closeRange**2) candidates.push({person,distance:distance-(person.rig ? .8 : 0)});
      }
      candidates.sort((a,b)=>a.distance-b.distance);
      const desired = new Set();
      const counts = pool.map(()=>0);
      for (const {person} of candidates) {
        if (desired.size>=closeBudget) break;
        if (counts[person.kind]>=capacity(person.kind)) continue;
        counts[person.kind]++;
        desired.add(person);
      }
      for (const person of nearby) {
        if (desired.has(person)) continue;
        markSprite(person,person.size);
        person.rig.anchor.removeFromParent();
        person.rig=null;
      }
      for (const person of desired) {
        if (person.rig) continue;
        const rig = acquire(person.kind);
        rig.anchor.position.copy(person.position);
        rig.anchor.rotation.y=person.heading;
        rig.anchor.scale.setScalar(person.size);
        group.add(rig.anchor);
        person.rig=rig;
        markSprite(person,0);
      }
      nearby = [...desired];
      lastEye.copy(eye);
      lastPlayer.copy(player);
      lastTime=match.time;
    }
    const cheerAge = match.cheer>0 ? 3.7-match.cheer : -1;
    for (const person of nearby) {
      const scored = (match.ball.z>0)===(person.position.z>0);
      person.rig.pose(match.time,person.style,cheerAge,scored);
    }
  }
  return {update,dispose(){
    atlas.dispose();
    // Return detached models and unused templates to the common disposer.
    for(const source of sources) group.add(source);
    for(const family of pool) for(const rig of family) if(!rig.anchor.parent)group.add(rig.anchor);
  }};
}

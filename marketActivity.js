import * as THREE from 'three';
import {cloneSkinned, loadGuestRig} from './crowd.js?v=68';
import {createPedestrianContacts} from './megapolisPedestrianCollision.js';
import {makeTrack} from './megapolisRoutes.js';

// Destinations face the displayed goods or the till. The path to and from
// the till goes around the end of the snack shelf and the side of the counter.
const SHOPPERS = [
  {name:'Cliente · Rayon frais', model:'Sophie', height:1.68, wait:1.4, stops:[
    {x:-43.35, z:-32.75, yaw:-Math.PI/2, wait:2.8},
    {x:-43.4, z:-30.25, yaw:-1.4, wait:3.4},
    {x:-43.04, z:-36.5, yaw:Math.PI/2, wait:4.7},
  ]},
  {name:'Client · Caisse', model:'Lewis', height:1.78, wait:2.6, stops:[
    {x:-38.76, z:-35.36, yaw:Math.PI/2, wait:4.2},
    {x:-38.77, z:-37.74, yaw:Math.PI, wait:3.2, via:[[-38.72,-28.63]]},
    {x:-36.33, z:-28.63, yaw:Math.PI, wait:4.5, via:[[-38.72,-28.64]]},
  ]},
];

export function createMarketCustomers(group, dx, dz) {
  const customers = [];
  const contacts = createPedestrianContacts(.28,1.72);
  const next = new THREE.Vector3(), direction = new THREE.Vector3();
  return {
    async add(sources,renderer) {
      const cast = [...new Map(sources.map(person => [person.cast,person])).values()];
      const animation = './glb/visitors/ballroom/mixamo-clips.glb';
      await Promise.all(SHOPPERS.map(async ({name,model,height,wait,stops}, index) => {
        try {
          const source = cast[index===0 ? 1 : 4];
          const rig = source ? null : await loadGuestRig({
            model:`./glb/visitors/ballroom/${model}.glb`,walk:animation,idle:animation,
            walkClipName:'walk',idleClipName:'idle',retarget:true,lit:true,height,renderer,
          });
          const avatar = source ? cloneSkinned(source.group) : rig.scene;
          if (rig) avatar.scale.setScalar(height/rig.measured);
          avatar.position.set(0,0,0);
          avatar.traverse(object => {
            if (object.isMesh) object.castShadow = object.receiveShadow = false;
          });
          const actor = new THREE.Group();
          actor.name = name;
          actor.add(avatar);
          group.add(actor);
          const mixer = new THREE.AnimationMixer(avatar);
          const walk = mixer.clipAction(source?.walk.getClip() ?? rig.walkClip).play();
          const idle = mixer.clipAction(source?.idle.getClip() ?? rig.idleClip).play();
          walk.setEffectiveWeight(0);
          idle.time = index*.53;
          mixer.update(0);
          const paths = stops.map((stop,i) => {
            const nextStop = stops[(i+1)%stops.length];
            const points = [[stop.x,stop.z],...(stop.via ?? []),[nextStop.x,nextStop.z]];
            return makeTrack(points.map(([x,z]) => [x+dx,z+dz]),{radius:.40,ground:() => .046});
          });
          paths[0].sample(0,actor.position,direction);
          actor.rotation.y = stops[0].yaw;
          customers.push({actor,position:actor.position,visible:true,mixer,walk,idle,stops,paths,
            stop:0,distance:0,wait,speed:0,weight:0,strideSpeed:source?.strideSpeed ?? 1.27});
        } catch (error) {
          console.warn(`[market] Could not load ${name}`,error);
        }
      }));
    },
    update(dt,player) {
      for (const customer of customers) {
        const {actor,position,stops,paths,walk,idle} = customer;
        let speed = 0, yaw = stops[customer.stop].yaw;
        if (customer.wait>0) {
          customer.wait -= dt;
        } else {
          const path = paths[customer.stop];
          const left = path.length-customer.distance;
          const pace = Math.min(1.15,Math.sqrt(3.4*left),customer.speed+1.7*dt);
          const advance = Math.min(left,pace*dt);
          path.sample(customer.distance+advance,next,direction);
          const step = advance*contacts.limitStep(position,next,player);
          customer.distance += step;
          path.sample(customer.distance,position,direction);
          speed = dt>0 ? step/dt : 0;
          yaw = Math.atan2(direction.x,direction.z);
          if (customer.distance>=path.length) {
            customer.stop = (customer.stop+1)%stops.length;
            customer.wait = stops[customer.stop].wait;
            customer.distance = 0;
          }
        }
        customer.speed = speed;
        const turn = THREE.MathUtils.euclideanModulo(yaw-actor.rotation.y+Math.PI,2*Math.PI)-Math.PI;
        actor.rotation.y += turn*(1-Math.exp(-6*dt));
        const weight = THREE.MathUtils.damp(customer.weight,Math.min(1,speed/.8),12,dt);
        customer.weight = weight;
        walk.setEffectiveWeight(weight).setEffectiveTimeScale(speed/customer.strideSpeed);
        idle.setEffectiveWeight(1-weight);
        customer.mixer.update(dt);
      }
    },
    resolvePlayerMotion(player,origin) {
      contacts.resolvePlayerMotion(player,origin,customers);
    },
    dispose() {
      for (const {mixer,actor} of customers) {
        mixer.stopAllAction();
        mixer.uncacheRoot(actor.children[0]);
      }
    },
  };
}

export function createMarketSteam(group,vents) {
  const offsets = [], seeds = [];
  for (const [index,vent] of vents.entries()) {
    for (let puff=0; puff<7; puff++) {
      offsets.push(...vent);
      seeds.push(puff/7,index*.43+(puff*.618)%1,.87+.13*(puff%3));
    }
  }
  const quad = new THREE.PlaneGeometry(1,1);
  const geometry = new THREE.InstancedBufferGeometry().copy(quad);
  quad.dispose();
  geometry.setAttribute('vent',new THREE.InstancedBufferAttribute(new Float32Array(offsets),3));
  geometry.setAttribute('seed',new THREE.InstancedBufferAttribute(new Float32Array(seeds),3));
  geometry.instanceCount = seeds.length/3;
  const time = {value:0};
  const material = new THREE.ShaderMaterial({
    uniforms:{time},
    transparent:true,depthWrite:false,
    vertexShader:`
      uniform float time;
      attribute vec3 vent;
      attribute vec3 seed;
      varying vec2 puffUv;
      varying float opacity;
      void main() {
        float age = fract(time * .58 + seed.x);
        float curl = age * (seed.y * 5. + 1.) + seed.y * 12.;
        vec3 origin = vent + vec3((.04 + .13 * sin(curl)) * age, .025 + age * .81,
          (sin(curl * .78) * .11 - .07) * age);
        vec4 eye = modelViewMatrix * vec4(origin, 1.);
        eye.xy += position.xy * vec2(.13 + age * .35, .20 + age * .42) * seed.z;
        puffUv = uv * 2. - 1.;
        opacity = smoothstep(0., .16, age) * (1. - smoothstep(.25, 1., age));
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader:`
      varying vec2 puffUv;
      varying float opacity;
      void main() {
        vec2 p = puffUv;
        float core = 1. - smoothstep(.0, .88, length(p + vec2(.15, -.09)));
        float curl = 1. - smoothstep(.06, .59, length(p - vec2(.32, .18)));
        float edge = 1. - smoothstep(.64, 1., length(p));
        gl_FragColor = vec4(.88, .78, .68, (core * .16 + curl * .10) * opacity * edge);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const steam = new THREE.Mesh(geometry,material);
  steam.name = 'Vapeur · Café et eau chaude';
  steam.userData.dynamic = true;
  steam.frustumCulled = false;
  group.add(steam);
  return {
    update(dt,nearby) {
      steam.visible = nearby;
      if (nearby) time.value += dt;
    },
  };
}

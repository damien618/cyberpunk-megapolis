// City traffic shares the street layout. Moving cars use their own collision
// volumes instead of joining the static collision and web-anchor scene.
import * as THREE from 'three';
import {buildCar, carBounds} from './cars.js?v=9-city-finishes';
import {cloneSkinned, loadGuestRig, armReach, boneNamed} from './crowd.js?v=68';
import {createDistantWalkers} from './megapolisDistantWalkers.js';
import {populationCast} from './megapolisCast.js';
import {roadRoutes, footRoutes, crossings, airRoutes, makeTrack, streetHeightSampler} from './megapolisRoutes.js';
import {PLAYER_RADIUS, PLAYER_HEIGHT} from './controller.js?v=5';
import {sweepVehicle, vehicleRoofAt, VEHICLE_SKIN} from './megapolisVehicleCollision.js';

const FLEET = ['sedan', 'coupe', 'suv'];
const PAINT = [0x46707a, 0xbb9d77, 0x374654, 0x955c57, 0xa9afb0, 0x485848];
const AIR = ['Car_01', 'Minivan', 'Bus', 'Car_02', 'Garbage_Truck', 'Minibus', 'Truck'];
const CAR_STOP_GAP = 3.2;
const CAR_FOLLOW_TIME = .85;
const PEDESTRIANS_PER_ROUTE = [2, 3, 4, 1, 1, 3, 2];
const PEDESTRIAN_RADIUS = .32, PEDESTRIAN_HEIGHT = 1.8;
const clamp = THREE.MathUtils.clamp;
const approach = (v, target, delta) => v + clamp(target - v, -delta, delta);
const damping = (rate, dt) => 1 - Math.exp(-rate * dt);
const angleDelta = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

function actor(track, distance) {
  const a = {track, distance, speed: 0, position: new THREE.Vector3(), direction: new THREE.Vector3()};
  track.sample(distance, a.position, a.direction);
  return a;
}

function permittedSpeed(gap, brake) {
  return Math.sqrt(2 * brake * Math.max(0, gap));
}

// One draw per original part per body type for the whole visible fleet.
// Wheels keep their authored local pivots; windows and lamps keep their optics.
function createFleetView(root, cars) {
  const matrix = new THREE.Matrix4(), spin = new THREE.Matrix4(), carMatrix = new THREE.Matrix4();
  const lampState = new THREE.Color();
  // Encode brake and turn states in the lens batch's instance colour.
  const families = FLEET.map((type, t) => {
    const template = buildCar(type, 0xffffff, {street: true});
    template.updateMatrixWorld(true);
    const members = cars.filter(c => c.type === t), parts = [];
    template.traverse(mesh => {
      if (!mesh.isMesh) return;
      const lens = mesh.userData.rearLens;
      const material = lens ? mesh.material.clone() : mesh.material;
      const batch = new THREE.InstancedMesh(mesh.geometry, material, members.length);
      if (lens) {
        const row = new THREE.Vector4();
        const e = mesh.matrixWorld.elements;
        row.set(e[2],e[6],e[10],e[14]);
        material.onBeforeCompile = shader => {
          shader.uniforms.lensSide = {value:row};
          shader.vertexShader = 'uniform vec4 lensSide; varying vec2 signalState;\n'+shader.vertexShader.replace(
            '#include <color_vertex>', 'signalState = vec2(instanceColor.r, dot(lensSide,vec4(position,1.)) > 0. ? instanceColor.g : instanceColor.b); vColor=vec3(1.);');
          shader.fragmentShader = 'varying vec2 signalState;\n'+shader.fragmentShader.replace(
            '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance = mix(totalEmissiveRadiance*(.55+signalState.x*3.), vec3(5.,1.24,.03),signalState.y);');
        };
        batch.setColorAt(0,lampState);
      }
      batch.frustumCulled = false;
      batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (mesh.userData.body)
        for (let i = 0; i < members.length; i++)
          batch.setColorAt(i, new THREE.Color(PAINT[members[i].paint]));
      // The active set is compacted each frame. Colours follow the car when
      // its index changes as well as when it first enters the camera frustum.
      root.add(batch);
      parts.push(
          {batch, lens, local: mesh.matrixWorld.clone(), wheel: mesh.userData.wheel, paint: mesh.userData.body});
    });
    for (const c of members) c.tint = new THREE.Color(PAINT[c.paint]);
    return {parts, members, radius: template.wheelRadius};
  });
  return function draw() {
    for (const family of families) {
      let n = 0;
      for (const c of family.members) {
        if (!c.visible) continue;
        carMatrix.makeRotationY(-Math.atan2(c.direction.z, c.direction.x)).setPosition(c.position);
        spin.makeRotationX(-c.odometer / family.radius);
        for (const p of family.parts) {
          matrix.multiplyMatrices(carMatrix, p.local);
          if (p.wheel) matrix.multiply(spin);
          p.batch.setMatrixAt(n, matrix);
          if (p.lens) p.batch.setColorAt(n,lampState.setRGB(+c.braking,+(c.blink>0),+(c.blink<0)));
          if (p.paint) p.batch.setColorAt(n, c.tint);
        }
        n++;
      }
      for (const {batch} of family.parts) {
        batch.count = n;
        batch.visible = n > 0;
        batch.instanceMatrix.needsUpdate = true;
        if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
      }
    }
  };
}

// All seven shapes use the same air-traffic atlas. One dynamic batch for
// the hulls and one for their navigation lights, even from a high rooftop.
function createAirView(root, air, bakePrefab) {
  const shapes = AIR.map(name => bakePrefab('CP_Air_Traffic_' + name).merged[0]);
  const vertices = shapes.reduce((n, s) => n + s.geo.attributes.position.count, 0);
  const indices = shapes.reduce((n, s) => n + (s.geo.index?.count ?? s.geo.attributes.position.count), 0);
  const hulls = new THREE.BatchedMesh(air.length, vertices, indices, shapes[0].mat);
  hulls.frustumCulled = false;
  hulls.perObjectFrustumCulled = false;
  hulls.sortObjects = false;
  const lights = new THREE.InstancedMesh(
      new THREE.BoxGeometry(.13, .095, .23),
      new THREE.MeshBasicMaterial({color: 0xffffff, toneMapped: false}), air.length * 4);
  lights.frustumCulled = false;
  lights.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const front = new THREE.Color(2.6, 3.7, 4.4), rear = new THREE.Color(4.4, .14, .095);
  const models = shapes.map(({geo}) => {
    geo.computeBoundingBox();
    return {
      id: hulls.addGeometry(geo),
      center: geo.boundingBox.getCenter(new THREE.Vector3()),
      size: geo.boundingBox.getSize(new THREE.Vector3())
    };
  });
  for (const [i, a] of air.entries()) {
    a.shape = models[i % models.length];
    a.instance = hulls.addInstance(a.shape.id);
    a.bank = 0;
    for (let j = 0; j < 4; j++) lights.setColorAt(i * 4 + j, j < 2 ? front : rear);
  }
  root.add(hulls, lights);
  const rotation = new THREE.Euler(0, 0, 0, 'YXZ'), pose = new THREE.Matrix4(), local = new THREE.Matrix4(),
        matrix = new THREE.Matrix4();
  return function draw(dt, inView) {
    let count = 0;
    for (const a of air) {
      a.distance = (a.distance + dt * a.cruise) % a.track.length;
      a.track.sample(a.distance, a.position, a.direction);
      const heading = -Math.atan2(a.direction.z, a.direction.x);
      a.bank += (clamp(angleDelta(a.heading, heading) / Math.max(dt, .001) * .39, -.23, .23) - a.bank) *
          damping(3, dt);
      a.heading = heading;
      const visible = inView(a.position, 6);
      hulls.setVisibleAt(a.instance, visible);
      if (!visible) continue;
      pose.makeRotationFromEuler(rotation.set(a.bank, heading, 0)).setPosition(a.position);
      const {center, size} = a.shape;
      local.makeTranslation(-center.x, -center.y, -center.z);
      hulls.setMatrixAt(a.instance, matrix.multiplyMatrices(pose, local));
      for (let j = 0; j < 4; j++) {
        local.makeTranslation(
            (j < 2 ? 1 : -1) * size.x * .46, -size.y * .05, (j % 2 ? 1 : -1) * size.z * .41);
        lights.setMatrixAt(count * 4 + j, matrix.multiplyMatrices(pose, local));
      }
      count++;
    }
    hulls.visible = lights.visible = count > 0;
    lights.count = count * 4;
    lights.instanceMatrix.needsUpdate = true;
    return count;
  };
}

function footBones(group) {
  const feet = [];
  group.traverse(o => {
    if (o.isBone && /(?:Left|Right)(?:ToeBase|Foot)$/.test(o.name)) feet.push(o);
  });
  group.updateMatrixWorld(true);
  return feet.map(bone => ({bone, sole: bone.getWorldPosition(new THREE.Vector3()).y}));
}

export async function createMegapolisPopulation(
    {world, collisionWorld, bakePrefab, markers, renderer, castRay, depot, parkedCars = []}) {
  const ground = streetHeightSampler([collisionWorld, world]);
  const roads = roadRoutes.map(points => makeTrack(points, {radius: 5.5, ground}));
  const walks = footRoutes.map((points,i) => makeTrack(points, {
    radius: .72, ground: i===3||i===4 ? () => -.93 : ground
  }));
  const sky = airRoutes(markers).map(r => makeTrack(r.points, {radius: 19, altitude: r.y, closed: true}));
  const root = new THREE.Group();
  root.name = 'Megalopolis population';
  const streetRoot = new THREE.Group();
  root.add(streetRoot);
  const cars = [], people = [], air = [];
  const junction = roads.map((r, i) => ({
                               enter: i === 0 ? r.nearest(27, -1.6) : r.nearest(33.7, -6),
                               exit: r.nearest(43, 4),
                             }));
  const nextEntry = roads.map(() => 0);
  let admitted = null;
  function reserveMerge() {
    if (admitted && admitted.distance > junction[admitted.lane].exit + admitted.half + 1) admitted = null;
    if (admitted) return;
    let earliest = Infinity;
    for (const c of cars) {
      const line = junction[c.lane].enter - c.half, remaining = line - c.distance;
      if (c.offstage || remaining < -.1 || remaining > 10) continue;
      const arrival = remaining / Math.max(1, c.speed);
      if (arrival < earliest) {
        earliest = arrival;
        admitted = c;
      }
    }
  }
  // The shorter north approach carries fewer cars. Stagger the initial
  // positions on the two approaches and in their shared outbound lane.
  const roadStarts = [
    [[-106, -.5], [-84, -.5], [-52, -.48], [-22, -.45], [12, -2]],
    [[33, -58], [33.7, -35], [46, 4]],
  ];
  for (const [lane, starts] of roadStarts.entries()) {
    const track = roads[lane];
    for (const point of starts) {
      const i = cars.length, type = i % FLEET.length;
      const c = actor(track, track.nearest(...point));
      const bounds = carBounds(FLEET[type]);
      Object.assign(c, {
        lane,
        type,
        paint: (i + Math.floor(i / 3)) % PAINT.length,
        half: bounds.length / 2,
        halfWidth: bounds.width / 2,
        height: bounds.height,
        cruise: 5.5 + (i % 4) * .53,
        odometer: 0,
        offstage: false,
        visible: false
      });
      cars.push(c);
    }
  }
  const streetCars = [...parkedCars,...cars];
  const drawFleet = createFleetView(streetRoot, cars);
  for (let i = 0; i < 8; i++) {
    const lane = i % 3, track = sky[lane], count = lane === 2 ? 2 : 3;
    const a = actor(track, track.length * ((Math.floor(i / 3) + .30 + lane * .12) / count));
    a.cruise = [13.5, 18, 25][lane];
    a.heading = -Math.atan2(a.direction.z, a.direction.x);
    air.push(a);
  }

  const drawAir = createAirView(root, air, bakePrefab);
  const clip = './glb/visitors/ballroom/mixamo-clips.glb';
  const loaded = await Promise.allSettled(populationCast.map(([file, height]) => loadGuestRig({
                                                               model: './glb/visitors/' + file + '.glb',
                                                               walk: clip,
                                                               idle: clip,
                                                               walkClipName: 'walk',
                                                               idleClipName: 'idle',
                                                               height,
                                                               retarget: true,
                                                               recolor: 'keep',
                                                               lit: true,
                                                               renderer,
                                                             })));
  const rigs = loaded.flatMap((r, cast) => r.status === 'fulfilled' ? [Object.assign(r.value, {cast})] : []);
  // These imported outfits have nearly black roughness maps. Keep the
  // albedo and normal detail but use a dielectric response for fabric and skin.
  for (const rig of rigs) rig.scene.traverse(mesh=>{
    if (!mesh.isMesh) return;
    for (const mat of [].concat(mesh.material)) {
      if (!mat?.isMeshStandardMaterial) continue;
      const name = (mesh.name+' '+mat.name).toLowerCase();
      if (/eye|glass|lens/.test(name)) continue;
      mat.roughnessMap = null;
      mat.metalness = 0;
      mat.roughness = /hair/.test(name) ? .47 : /head|skin|hand|face/.test(name) ? .62 : .83;
    }
  });
  const pedestrianRoutes = PEDESTRIANS_PER_ROUTE.flatMap((count, route) =>
    Array.from({length: count}, (_, slot) => ({route, slot, count})));
  const distant = await createDistantWalkers(pedestrianRoutes.length);
  streetRoot.add(distant.mesh);
  for (const r of loaded)
    if (r.status === 'rejected') console.warn('[Megalopolis] pedestrian model', r.reason);
  if (!rigs.length) console.error('[Megalopolis] No pedestrian assets could be loaded');
  let night = 1, rain = 0;
  const phoneCase = new THREE.BoxGeometry(.077,.151,.014);
  const display = new THREE.MeshStandardMaterial({color:0x142035,emissive:0x4788c5,emissiveIntensity:.75});
  const wrist = new THREE.Vector3(), elbow = new THREE.Vector3();
  for (const [i, {route, slot, count}] of pedestrianRoutes.entries()) {
    if (!rigs.length) break;
    const track = walks[route];
    const pair = route===3 || route===4;
    const phase = pair ? .33 : (.24 + route*.17 + (slot%3)*.11) % 1;
    const p = actor(track, track.length * ((slot + phase) / count));
    const rig = rigs[(slot * 5 + route * 2) % rigs.length], group = cloneSkinned(rig.scene);
    const scale = rig.fitHeight / rig.measured * (.97 + .018 * (i % 5));
    group.scale.setScalar(scale);
    group.traverse(o => {
      if (o.isMesh) {
        o.castShadow = false;
        o.receiveShadow = false;
      }
    });
    const mixer = new THREE.AnimationMixer(group), walk = mixer.clipAction(rig.walkClip).play();
    const idle = mixer.clipAction(rig.idleClip).play();
    walk.time = rig.walkClip.duration * (i * .618 % 1);
    idle.time = rig.idleClip.duration * (i * .371 % 1);
    idle.setEffectiveWeight(0);
    const sign = slot % 2 ? -1 : 1, sidewalkOffset = .30 + (i % 3) * .035;
    p.direction.multiplyScalar(sign);
    p.position.x += p.direction.z * sidewalkOffset;
    p.position.z -= p.direction.x * sidewalkOffset;
    const model = new THREE.Group();
    model.add(group);
    const feet = footBones(group);
    const phone = new THREE.Mesh(phoneCase,display);
    phone.visible=false;
    phone.rotation.x=-.53;
    model.add(phone);
    Object.assign(p, {
      route, slot, pair, phone, head:boneNamed(group,'Head'), arms:armReach(group),
      activity: pair?'chat':route===5?'window':i%2?'phone':'watch',
      sign,
      group,
      model,
      mixer,
      walk,
      idle,
      feet,
      cast: rig.cast,
      buildScale: new THREE.Vector3().setScalar(scale * rig.measured / rig.fitHeight),
      stridePhase: (i * .618) % 1,
      gaitSpeed: 0,
      wait: 0,
      side: sidewalkOffset,
      sidewalkOffset,
      followingGap: 1.55 + (i % 4) * .12,
      poseTime: 0,
      heading: Math.atan2(p.direction.x, p.direction.z),
      pace: pair ? 1.10 : 1.04 + (i % 5) * .105,
      // Source root travel may be centimetres. Fit it to the model only when
      // it gives a human stride; in-place clips use the measured walk cadence.
      strideSpeed: clamp((rig.stride * scale / rig.walkClip.duration) || 1.32, 1.15, 1.55),
      lastPose: -1,
      visible: false,
      crossings: 0
    });
    people.push(p);
  }
  world.add(root);
  const frustum = new THREE.Frustum(), view = new THREE.Matrix4(), sphere = new THREE.Sphere(),
        foot = new THREE.Vector3();
  const tangent = new THREE.Vector3(), next = new THREE.Vector3(), start = new THREE.Vector3();
  const walkerNext = new THREE.Vector3(), walkerDirection = new THREE.Vector3();
  const personAt = new THREE.Vector3(), carShift = new THREE.Vector3(), relativeEnd = new THREE.Vector3();
  const motionStart = new THREE.Vector3(), motionEnd = new THREE.Vector3(), remaining = new THREE.Vector3();
  const collision = {normal:new THREE.Vector3(), depth:0};
  const hitNormal = new THREE.Vector3();
  const inView = (p, r) => {
    sphere.center.copy(p);
    sphere.radius = r;
    return frustum.intersectsSphere(sphere);
  };
  const signals = crossings.map(() => ({walk: false, occupied: false, vehicle: false}));
  let time = 0, nearTime = 0, lastCPU = 0, renderedCars = 0, renderedPeople = 0, renderedAir = 0;
  const timings = new Float32Array(180);
  let cursor = 0;
  const crossingPhase = index => (time + (index === 0 ? 6 : 0)) % 26;
  function updateSignals() {
    for (let i = 0; i < signals.length; i++) {
      const phase = crossingPhase(i), s = signals[i];
      s.walk = phase >= 12 && phase < 24;
      s.occupied = false;
      s.vehicle = false;
      const c = crossings[i];
      for (const p of people)
        if (Math.abs(p.position.x - c.x) < c.halfX + .18 && Math.abs(p.position.z - c.z) < c.halfZ + .18)
          s.occupied = true;
      for (const car of cars)
        if (!car.offstage)
          for (const z of car.track.zones)
            if (z.index === i && car.distance + car.half > z.start && car.distance - car.half < z.end)
              s.vehicle = true;
    }
  }
  function pedestrianStep(p, dt, player, nearPlayer) {
    const end = p.sign > 0 ? p.track.length : 0;
    const oldX = p.position.x, oldZ = p.position.z;
    let target = p.pace*(1+.19*rain), offset = p.sidewalkOffset, limit = Math.abs(end - p.distance);
    p.wait = Math.max(0, p.wait - dt);
    for (const zone of p.track.zones) {
      const s = signals[zone.index];
      const left = p.sign > 0 ? zone.start - p.distance : p.distance - zone.end;
      if (left >= 0 && (!s.walk || s.vehicle)) limit = Math.min(limit, Math.max(0, left - .42));
    }
    for (const other of people) {
      if (other === p || other.away) continue;
      const dx = other.position.x - p.position.x, dz = other.position.z - p.position.z;
      if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
      const along = dx * p.direction.x + dz * p.direction.z;
      const lateral = dx * p.direction.z - dz * p.direction.x;
      // Route distance remains meaningful around a bend. On the shared
      // sidewalk, match by heading and by the actual width of the stream.
      let gap = along;
      if (other.track === p.track && other.sign === p.sign)
        gap = (other.distance - p.distance) * p.sign;
      else if (p.direction.dot(other.direction) <= .6 || Math.abs(lateral) >= .7)
        continue;
      if (gap > 0) limit = Math.min(limit, Math.max(0, gap - p.followingGap));
    }
    if (nearPlayer && Math.abs(player.y - p.position.y) < 2.3) {
      const dx = player.x - p.position.x, dz = player.z - p.position.z;
      const along = dx * p.direction.x + dz * p.direction.z;
      const lateral = dx * p.direction.z - dz * p.direction.x;
      const clearance = PLAYER_RADIUS + PEDESTRIAN_RADIUS + .09;
      const playerOffset = p.side + lateral;
      if (along > -clearance && along < 2.6 && Math.abs(playerOffset - offset) < clearance) {
        // Choose from the player's position relative to the route center.
        // Holding this side until past the player avoids oscillating back
        // towards the obstructed lane as soon as the sidestep starts.
        const away = playerOffset >= offset ? -clearance : clearance;
        offset = playerOffset + away;
        if (Math.abs(offset) > .9) offset = playerOffset - away;
        if (along > 0 && Math.abs(lateral) < clearance - .06)
          target = Math.min(target, Math.max(0, (along - clearance) * 2));
      }
    }
    p.speed = approach(p.speed, Math.min(target, permittedSpeed(limit, 2.4)), dt * 2.4);
    let travel = Math.min(limit, p.speed * dt);
    const side = p.side + (offset - p.side) * damping(4, dt);
    p.track.sample(p.distance+p.sign*travel,walkerNext,walkerDirection);
    walkerNext.x += p.sign*walkerDirection.z*side;
    walkerNext.z -= p.sign*walkerDirection.x*side;
    const vehicleInWay = streetCars.some(car => !car.offstage &&
      sweepVehicle(car,p.position,walkerNext,PEDESTRIAN_RADIUS,PEDESTRIAN_HEIGHT) < 1);
    if (vehicleInWay) travel = 0;
    else p.side = side;
    p.speed = travel / dt;
    const previous = p.distance;
    p.distance = clamp(p.distance + p.sign * travel, 0, p.track.length);
    for (const z of p.track.zones)
      if (p.sign > 0 ? previous < z.end && p.distance >= z.end : previous > z.start && p.distance <= z.start)
        p.crossings++;
    if (p.distance === end) {
      if (previous !== end) {
        const dwell = p.pair ? 6 : p.route===5 ? 3+night*6 : p.route===6 ? 4 : 1.8;
        p.wait = dwell * (1-.7*rain);
        if (p.pair) {
          const partner = people.find(o => o.pair && o!==p);
          if (partner && partner.sign===p.sign) partner.wait = p.wait;
        }
      } else if (p.wait === 0 && !people.some(other => other.track === p.track && other.sign !== p.sign &&
          Math.abs(end - other.distance) < p.followingGap)) {
        // Keep the arrival lane occupied until there is room to turn around.
        // Negate the offset with the heading to keep the position continuous.
        p.sign *= -1;
        p.side *= -1;
      }
    }
    p.track.sample(p.distance, p.position, p.direction);
    p.direction.multiplyScalar(p.sign);
    p.position.x += p.direction.z * p.side;
    p.position.z -= p.direction.x * p.side;
    const step = Math.hypot(p.position.x - oldX, p.position.z - oldZ);
    p.gaitSpeed = step / dt;
    p.stridePhase = (p.stridePhase + step / (p.strideSpeed * p.walk.getClip().duration)) % 1;
    let facing = Math.atan2(p.direction.x, p.direction.z);
    if (p.wait>.25) {
      if (p.pair) facing = p.route===3 ? Math.PI/2 : -Math.PI/2;
      if (p.activity==='window') facing = Math.PI;
    }
    p.heading += angleDelta(p.heading, facing) * damping(7, dt);
  }
  // A car beyond the exit releases its lane immediately. Reuse it at an
  // entrance only when that entrance is out of sight, including when a
  // building hides it within the frustum. Cache the static sight line while
  // the camera is stationary. Queues on one approach cannot block the other.
  const gateVisibility = new Map(), sightDirection = new THREE.Vector3();
  function hiddenGate(pos, camera) {
    if (camera.position.distanceToSquared(pos) > 125 ** 2 || !inView(pos, 4)) return true;
    const key = Math.round(pos.x) + ',' + Math.round(pos.z);
    const cached = gateVisibility.get(key);
    if (cached && cached.eye.distanceToSquared(camera.position) < 2.25) return cached.hidden;
    sightDirection.copy(pos);
    sightDirection.y += 1.7;
    sightDirection.sub(camera.position);
    const distance = sightDirection.length();
    const hidden = distance > 8 && !!castRay(camera.position, sightDirection.normalize(), distance - 4);
    gateVisibility.set(key, {eye: camera.position.clone(), hidden});
    return hidden;
  }
  function carStep(c, dt, player, camera, nearPlayer) {
    if (c.offstage) {
      if (time < nextEntry[c.lane]) return;
      c.track.sample(0, start, tangent);
      if (hiddenGate(start, camera) && player.distanceToSquared(start) > 7 ** 2 &&
          cars.every(o => o.offstage || o.position.distanceToSquared(start) > 17 ** 2)) {
        nextEntry[c.lane] = time + 5.5;
        c.distance = 0;
        c.speed = 0;
        c.offstage = false;
        c.track.sample(0, c.position, c.direction);
      }
      return;
    }
    let limit = Math.min(c.track.length - c.distance, depot.clearance(c));
    for (const zone of c.track.zones) {
      const s = signals[zone.index], phase = crossingPhase(zone.index);
      const gap = zone.start - c.half - c.distance;
      // Clear any cars already in the crossing before the walking phase.
      if (gap >= -.01 && (phase >= 9 || s.occupied)) limit = Math.min(limit, Math.max(0, gap - .55));
    }
    const mergeGap = junction[c.lane].enter - c.half - c.distance;
    if (admitted !== c && mergeGap >= -.01) limit = Math.min(limit, Math.max(0, mergeGap - .55));
    function ahead(pos, width, front, minAlong = 0) {
      const dx = pos.x - c.position.x, dz = pos.z - c.position.z;
      const along = dx * c.direction.x + dz * c.direction.z;
      if (along > minAlong && along < 19 && Math.abs(dx * c.direction.z - dz * c.direction.x) < width)
        limit = Math.min(limit, Math.max(0, along - front - c.half));
    }
    for (const lead of cars)
      if (c !== lead && !lead.offstage) {
        const gap = CAR_STOP_GAP + lead.speed * CAR_FOLLOW_TIME;
        if (lead.track === c.track && lead.distance > c.distance)
          limit = Math.min(limit, Math.max(0, lead.distance - c.distance - lead.half - c.half - gap));
        else if (lead.direction.dot(c.direction) > .65)
          ahead(lead.position, 1.65, lead.half + gap);
      }
    const watchPlayer = nearPlayer && Math.abs(player.y-c.position.y) < 2;
    if (watchPlayer) ahead(player,c.halfWidth+PLAYER_RADIUS+.15,.9,c.half);
    // Let a car that is already alongside a waiting pedestrian clear the
    // crossing. Its swept hull still stops if the two paths would intersect.
    for (const p of people) ahead(p.position,c.halfWidth+PEDESTRIAN_RADIUS+.13,.55,c.half);
    c.track.sample(c.distance + 3.5, next, tangent);
    const bend = 1 - clamp(c.direction.dot(tangent), -1, 1);
    const turn = c.direction.x*tangent.z - c.direction.z*tangent.x;
    c.blink = Math.abs(turn)>.21 && time% .84 < .42 ? Math.sign(turn) : 0;
    const desired = Math.min(c.cruise * (1-rain*.15) / (1 + 5 * bend), permittedSpeed(limit, 3));
    c.braking = desired < c.speed-.05 || limit < .65;
    c.speed = approach(c.speed, desired, (desired < c.speed ? 4.2 : 1.65) * dt);
    let advance = Math.min(c.speed * dt, Math.max(0, limit));
    if (advance > 0) {
      c.track.sample(c.distance+advance,next,tangent);
      carShift.subVectors(next,c.position);
      const turned = {position:c.position,direction:tangent,half:c.half,halfWidth:c.halfWidth,height:c.height};
      let fraction = 1;
      function stopFor(pos,radius,height,footMargin=0) {
        personAt.copy(pos);
        personAt.y -= footMargin;
        relativeEnd.copy(personAt).sub(carShift);
        // Moving the person by the inverse of the car's step gives the same
        // contact, and checking the new heading covers the swept turn.
        fraction = Math.min(fraction,sweepVehicle(c,personAt,relativeEnd,radius,height),
          sweepVehicle(turned,personAt,relativeEnd,radius,height));
      }
      if (watchPlayer) stopFor(player,PLAYER_RADIUS,PLAYER_HEIGHT,.025);
      for (const p of people) stopFor(p.position,PEDESTRIAN_RADIUS,PEDESTRIAN_HEIGHT);
      if (fraction < 1) advance=Math.max(0,advance*fraction-VEHICLE_SKIN);
    }
    c.speed = advance / dt;
    c.distance += advance;
    c.odometer += advance;
    c.track.sample(c.distance, c.position, c.direction);
  }

  function resolvePlayerMotion(ctrl, origin) {
    motionStart.copy(origin);
    motionEnd.copy(ctrl.pos);
    // Slide along one face, then check the remaining motion against nearby cars.
    for (let pass=0;pass<2;pass++) {
      let first=1, depth=0;
      for (const car of cars) {
        if (car.offstage) continue;
        const t=sweepVehicle(car,motionStart,motionEnd,PLAYER_RADIUS,PLAYER_HEIGHT,collision);
        if (t >= first) continue;
        first=t;
        depth=collision.depth;
        hitNormal.copy(collision.normal);
      }
      if (first === 1) {
        ctrl.pos.copy(motionEnd);
        return;
      }
      remaining.subVectors(motionEnd,motionStart).multiplyScalar(1-first);
      motionStart.lerp(motionEnd,first).addScaledVector(hitNormal,depth+VEHICLE_SKIN);
      remaining.addScaledVector(hitNormal,-Math.min(0,remaining.dot(hitNormal)));
      if (hitNormal.y > 0 && ctrl.vel.y <= 0) ctrl.land(motionStart.y);
      else ctrl.vel.addScaledVector(hitNormal,-Math.min(0,ctrl.vel.dot(hitNormal)));
      motionEnd.copy(motionStart).add(remaining);
      ctrl.pos.copy(motionStart);
    }
  }
  function posePerson(p, dt, camera) {
    const distance = p.position.distanceToSquared(camera.position);
    const inSight = distance < 63 ** 2 && inView(p.position, 2.1);
    // Let visitors leave or join the outdoor routes only outside the view.
    if (!inSight) {
      if (p.route===5 && p.slot>0) p.away = night<.28 || (rain>.68 && p.slot===2);
      if (p.pair) p.away = rain>.76;
    }
    p.visible = inSight && !p.away;
    p.poseTime += dt;
    if (p.visible) renderedPeople++;
    const detailed = p.visible && distance < (p.model.parent ? 15 ** 2 : 13 ** 2);
    if (!detailed) {
      if (p.model.parent) streetRoot.remove(p.model);
      if (p.visible) distant.add(p, camera);
      p.lastPose = -1;
      return;
    }
    if (!p.model.parent) streetRoot.add(p.model);
    p.model.position.copy(p.position);
    p.model.rotation.y = p.heading;
    const interval = distance < 14 ** 2 ? 0 : distance < 29 ** 2 ? 1 / 15 : 1 / 6;
    if (p.poseTime < interval && p.lastPose >= 0) return;
    const elapsed = Math.min(p.poseTime, .25);
    p.poseTime = 0;
    p.lastPose = time;
    const w = clamp(p.gaitSpeed / .65, 0, 1);
    p.walk.setEffectiveWeight(w);
    p.idle.setEffectiveWeight(1 - w);
    p.walk.time = p.stridePhase * p.walk.getClip().duration;
    p.walk.timeScale = 0;
    if (p.restHead) p.head.quaternion.copy(p.restHead);
    p.mixer.update(elapsed);
    if (p.head) (p.restHead ??= new THREE.Quaternion()).copy(p.head.quaternion);
    const paused = w<.2 && (p.wait>.25 || p.speed<.05);
    p.phone.visible = paused && p.activity==='phone' && !!p.arms?.hand[1];
    if (paused && p.head) {
      p.head.rotateY(.14*Math.sin(time*1.1 + p.route));
      p.head.rotateX(p.phone.visible ? .35 : .058*Math.sin(time*3));
    }
    // Normalize the animated supporting foot in model space, before yaw
    // or floor height is applied. A lifted swing foot stays lifted.
    p.group.position.y = 0;
    p.group.updateMatrix();
    p.model.updateWorldMatrix(true, true);
    if (p.phone.visible) {
      wrist.set(-.17,1.27,.31).applyMatrix4(p.model.matrixWorld);
      elbow.set(-.48,.96,.04).applyMatrix4(p.model.matrixWorld);
      p.arms.reach(1,wrist,elbow);
      p.arms.hand[1].getWorldPosition(wrist);
      p.phone.position.copy(p.model.worldToLocal(wrist));
      p.phone.position.y+=.061;
    }
    let lift = Infinity;
    for (const f of p.feet) lift = Math.min(lift, f.bone.getWorldPosition(foot).y - p.position.y - f.sole);
    if (Number.isFinite(lift)) p.group.position.y = -clamp(lift, -.30, .30);
  }
  const api = {
    ready: true,
    cars,
    people,
    air,
    signals,
    setConditions(dark,wet) { night=dark; rain=wet; },
    resolvePlayerMotion,
    roofAt(x,z,cap) {
      let highest=null;
      for (const car of cars) {
        if (car.offstage) continue;
        const roof=vehicleRoofAt(car,x,z);
        if (roof !== null && roof <= cap && (highest === null || roof > highest)) highest=roof;
      }
      return highest;
    },
    get lastCPU() {
      return lastCPU;
    },
    diagnostic() {
      const sorted = Array.from(timings).sort((a, b) => a - b);
      return 'Population · voitures ' + renderedCars + '/' + cars.length + ' · volants ' + renderedAir + '/' +
          air.length + ' · passants ' + renderedPeople + '/' + people.length + ' · CPU p95 ' +
          sorted[170].toFixed(2) + ' ms';
    },
    update(dt, player, camera, inside) {
      const before = performance.now();
      time += dt;
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(
          view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const nearPlayer = !inside && player.y < 8 && player.y > -3;
      nearTime += dt;
      // Keep the view through the suite window live, but release distant
      // street AI and skinning from the per-frame update budget.
      if (nearTime > 0 && (nearPlayer || nearTime >= .1)) {
        const step = Math.min(nearTime, .15);
        nearTime = 0;
        depot.update(cars, step, player, camera);
        updateSignals();
        reserveMerge();
        for (const p of people) pedestrianStep(p, step, player, nearPlayer);
        for (const c of cars) carStep(c, step, player, camera, nearPlayer);
      }
      renderedCars = 0;
      renderedPeople = 0;
      renderedAir = 0;
      const streetVisible = camera.position.y < 125 && camera.position.y > -12;
      if (streetVisible) {
        if (!streetRoot.parent) root.add(streetRoot);
        for (const c of cars) {
          c.visible = !c.offstage && c.position.distanceToSquared(camera.position) < 125 ** 2 &&
              inView(c.position, 3.6);
          if (c.visible) renderedCars++;
        }
        drawFleet();
        distant.begin();
        for (const p of people) posePerson(p, dt, camera);
        distant.end();
      } else if (streetRoot.parent)
        root.remove(streetRoot);
      renderedAir = drawAir(dt, inView);
      lastCPU = performance.now() - before;
      timings[cursor++ % timings.length] = lastCPU;
    },
    dispose() {
      root.add(streetRoot);
      for (const p of people) {
        p.mixer.stopAllAction();
        p.mixer.uncacheRoot(p.group);
        root.add(p.model);
      }
      // Templates and clones share geometry and materials. Let the world
      // disposer visit the whole ownership tree once, including hidden meshes.
      for (const rig of rigs) {
        rig.scene.visible = false;
        root.add(rig.scene);
      }
    },
  };
  return api;
}

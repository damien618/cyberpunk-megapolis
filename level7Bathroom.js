// Suite 704. The entrance faces west; +Z is the wall shared with the corridor.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

export function buildBathroom({ group, createBox, makeCanvas, seededNoise, materials,
  floor, west, north, south, partitionFront, entry, doorWallHalfWidth, ceiling, bw, collisionMeshes }) {
  const metal = materials.darkMetal, porcelain = materials.whiteLacquer;
  const width = north - south;
  const depth = entry - west;
  const midZ = (north + south) / 2;
  const middle = (entry + west) / 2;
  const noise = seededNoise(70421);
  const tileMap = makeCanvas(256, 256, (ctx, w, h) => {
    // Honed limestone with small aggregate and a recessed grout joint.
    ctx.fillStyle = '#e3d9cc';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2300; i++) {
      ctx.fillStyle = noise() < 0.55 ? 'rgba(93,84,72,.13)' : 'rgba(255,254,246,.43)';
      ctx.fillRect(noise() * w, noise() * h, 0.6 + noise() * 2.4, 0.6 + noise() * 1.3);
    }
    ctx.fillStyle = '#b0a69c';
    ctx.fillRect(0, 0, w, 1.8);
    ctx.fillRect(0, 0, 1.8, h);
  });
  tileMap.wrapS = tileMap.wrapT = THREE.RepeatWrapping;
  const stone = new THREE.MeshStandardMaterial({ map: tileMap, roughness: 0.84 });
  function mesh(geometry, material, x, height, z) {
    const part = new THREE.Mesh(geometry, material);
    part.position.set(x, floor + height, z);
    part.receiveShadow = true;
    group.add(part);
    return part;
  }
  function tiledPlane(w, h, x, y, z) {
    const geometry = new THREE.PlaneGeometry(w, h);
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 0.48, uv.getY(i) * h / 0.3);
    return mesh(geometry, stone, x, y, z);
  }
  function trim(x, h, z, w, tall, d, material = metal) {
    return createBox(x-w/2, x+w/2, floor+h-tall/2, floor+h+tall/2, z-d/2, z+d/2,
      material, { collide: false });
  }
  tiledPlane(depth, width, middle, 0.003, midZ).rotation.x = -Math.PI / 2;
  tiledPlane(width, 2.60, west + 0.006, 1.30, midZ).rotation.y = Math.PI / 2;
  tiledPlane(depth, 2.60, middle, 1.30, north - 0.006).rotation.y = Math.PI;
  tiledPlane(depth, 2.60, middle, 1.30, south + 0.006);
  // Low-profile linear drain, with a removable slotted cover.
  trim(west + 0.18, 0.006, midZ, 0.075, 0.004, width - 0.25, materials.drawerGap);
  for (let z = south + 0.18; z < north - 0.15; z += 0.07) {
    trim(west + 0.18, 0.009, z, 0.043, 0.002, 0.012);
  }
  const showerZ = midZ + 0.18;
  trim(west + 0.24, 2.22, showerZ, 0.48, 0.034, 0.036);
  const head = mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.035, 32),
    metal, west + 0.46, 2.19, showerZ);
  mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.008, 32),
    materials.drawerGap, head.position.x, 2.17, showerZ);
  for (const offset of [-0.07, 0, 0.07]) for (const row of [-0.07, 0, 0.07]) {
    trim(head.position.x + offset, 2.164, showerZ + row, 0.013, 0.006, 0.013);
  }
  // Exposed riser and mixer give the rain head a readable silhouette from the doorway.
  const pipe = new THREE.CylinderGeometry(0.014, 0.014, 1.10, 12);
  mesh(pipe, metal, west + 0.066, 1.67, showerZ);
  const mixer = mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.31, 20),
    metal, west + 0.072, 1.14, showerZ);
  mixer.rotation.x = Math.PI / 2;
  for (const dz of [-0.095, 0.095]) {
    trim(west + 0.038, 1.14, showerZ + dz, 0.075, 0.045, 0.045, materials.drawerGap);
  }
  trim(west + 0.08, 1.18, showerZ, 0.095, 0.035, 0.042, materials.drawerGap);
  trim(west + 0.03, 2.47, midZ, 0.045, 0.028, width - 0.26, materials.warmWhiteGlow);
  const wash = new THREE.PointLight(0xfff0dc, 1.65, 4, 2);
  wash.position.set(west + 0.85, floor + 2.35, midZ - 0.42);
  group.add(wash);

  const screenX = west + 1.22, screenEnd = north - 1.10;
  const screenStart = south + 0.009;
  const screen = createBox(screenX - 0.008, screenX + 0.008, floor, floor + 2.07,
    screenStart, screenEnd, materials.windowGlass);
  screen.name = 'Level7_ShowerScreen';
  screen.castShadow = false;
  trim(screenX, 1.04, screenEnd, 0.022, 2.08, 0.022);
  trim(screenX, 0.016, (screenEnd + screenStart) / 2, 0.036, 0.032, screenEnd - screenStart);
  trim(screenX, 2.07, (screenEnd + screenStart) / 2, 0.022, 0.018, screenEnd - screenStart);

  // The turned ceramic shell continues down inside the rim to form the bowl.
  const wcX = entry - 1.10, wcZ = north - 0.32;
  const profile = [[0,0.18],[0.10,0.18],[0.145,0.20],[0.181,0.28],[0.197,0.38],
    [0.196,0.405],[0.186,0.417],[0.152,0.414],[0.145,0.39],[0.115,0.32],
    [0.075,0.275],[0.037,0.264],[0,0.264]].map(([r,y]) => new THREE.Vector2(r,y));
  const shell = new THREE.LatheGeometry(profile, 48);
  // Extend the back of the exterior shell into the wall. The inside keeps
  // its oval profile, so the fixing is hidden inside the ceramic casting.
  const vertices = shell.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const ring = i % profile.length;
    const radius = profile[ring].x;
    const z = vertices.getZ(i);
    const extension = z > 0 && radius > 0 && ring <= 6
      ? (0.322 - 1.38 * radius) * (z / radius) ** 2 : 0;
    vertices.setZ(i, 1.38 * z + extension);
  }
  shell.computeVertexNormals();
  mesh(shell, porcelain, wcX, 0, wcZ);
  const seat = mesh(new THREE.TorusGeometry(0.174, 0.022, 10, 48), porcelain, wcX, 0.43, wcZ);
  seat.rotation.x = Math.PI / 2;
  seat.scale.y = 1.38;
  const lid = mesh(new THREE.SphereGeometry(1, 36, 20), porcelain,
    wcX, 0.64, north - 0.078);
  lid.scale.set(0.187, 0.223, 0.021);
  lid.rotation.x = 0.18;
  trim(wcX, 1.03, north - 0.022, 0.23, 0.15, 0.026, metal);
  for (const [dx, radius] of [[-0.042,0.041],[0.047,0.029]]) {
    const button = mesh(new THREE.CylinderGeometry(radius, radius, 0.01, 24),
      materials.drawerGap, wcX + dx, 1.03, north - 0.041);
    button.rotation.x = Math.PI / 2;
  }
  const wcCollider = createBox(wcX - 0.196, wcX + 0.196, floor + 0.18, floor + 0.452,
    wcZ - 0.272, north - 0.009, porcelain);
  wcCollider.name = 'Level7_WC_Collision';
  wcCollider.visible = false;

  const basinWall = south + 0.006;
  const mirrorX = screenX + 0.34;
  const basinHalfWidth = 0.222;
  const basinDepthScale = 0.55;
  // Compact oval hand basin on the tiled partition. The profile turns
  // back inside the lip and slopes down to the waste.
  const basinZ = basinWall + basinHalfWidth * basinDepthScale + 0.001;
  const basinProfile = [
    [0.018, 0.704], [0.095, 0.714], [0.162, 0.756], [0.210, 0.818],
    [0.222, 0.846], [0.220, 0.855], [0.212, 0.859], [0.202, 0.852],
    [0.186, 0.829], [0.141, 0.795], [0.078, 0.766], [0.018, 0.754],
  ].map(([radius, y]) => new THREE.Vector2(radius, y));
  const basin = mesh(new THREE.LatheGeometry(basinProfile, 56), porcelain, mirrorX, 0, basinZ);
  basin.name = 'Level7_Washbasin';
  basin.scale.z = basinDepthScale;
  for (const dx of [-0.095, 0.095]) {
    trim(mirrorX + dx, 0.732, basinWall + 0.070, 0.025, 0.026, 0.14, metal);
  }

  // Exposed bottle trap: the vertical waste meets the bowl, then returns
  // horizontally through an escutcheon on the finished tile.
  const nickel = new THREE.MeshStandardMaterial({color: 0xaaa4a0, metalness: 0.75, roughness: 0.33});
  mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.106, 24), nickel, mirrorX, 0.654, basinZ);
  mesh(new THREE.CylinderGeometry(0.032, 0.030, 0.115, 24), nickel, mirrorX, 0.571, basinZ);
  const wasteLength = basinZ - basinWall;
  const wasteArm = mesh(new THREE.CylinderGeometry(0.017, 0.017, wasteLength, 24),
    nickel, mirrorX, 0.59, basinWall + wasteLength / 2);
  wasteArm.rotation.x = Math.PI / 2;
  const collar = mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.014, 24),
    nickel, mirrorX, 0.59, basinWall + 0.007);
  collar.rotation.x = Math.PI / 2;

  const drain = mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.006, 24),
    materials.drawerGap, mirrorX, 0.755, basinZ);
  mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.004, 24),
    metal, drain.position.x, 0.760, basinZ);
  // Wall spout and mixer lever finish below the bottom edge of the mirror.
  const spoutPath = new THREE.CurvePath();
  const bend = new THREE.Vector3(0, 0, 0.10);
  spoutPath.add(new THREE.LineCurve3(new THREE.Vector3(), bend));
  spoutPath.add(new THREE.QuadraticBezierCurve3(bend, new THREE.Vector3(0, 0, 0.139),
    new THREE.Vector3(0, -0.036, 0.139)));
  mesh(new THREE.TubeGeometry(spoutPath, 16, 0.012, 12, false), metal, mirrorX, 0.99, basinWall + 0.012);
  for (const dx of [0, 0.104]) {
    const rose = mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.014, 20),
      metal, mirrorX + dx, 0.99, basinWall + 0.014);
    rose.rotation.x = Math.PI / 2;
  }
  trim(mirrorX + 0.104, 0.99, basinWall + 0.038, 0.026, 0.029, 0.047);
  trim(mirrorX + 0.104, 1.014, basinWall + 0.06, 0.018, 0.062, 0.014);
  const basinFront = basinZ + basinHalfWidth * basinDepthScale;
  const basinCollider = createBox(mirrorX - basinHalfWidth, mirrorX + basinHalfWidth, floor + 0.704, floor + 0.859,
    basinWall, basinFront, porcelain);
  basinCollider.name = 'Level7_Washbasin_Collision';
  basinCollider.visible = false;

  // Arched looking glass and a satin-metal rim, mounted on the bed partition.
  const arch = new THREE.Shape();
  arch.moveTo(-0.35, -0.50);
  arch.lineTo(0.35, -0.50);
  arch.lineTo(0.35, 0.23);
  arch.absarc(0, 0.23, 0.35, 0, Math.PI, false);
  arch.closePath();
  const glassShape = new THREE.ShapeGeometry(arch, 24).scale(0.82, 1, 1);
  const rim = mesh(glassShape, metal, mirrorX, 1.57, south + 0.027);
  rim.scale.set(1.07, 1.045, 1);
  const backing = mesh(glassShape, materials.drawerGap, mirrorX, 1.57, south + 0.030);
  const mirror = new Reflector(glassShape, {
    color: 0xbcbec0, textureWidth: 512, textureHeight: 512, multisample: 0, clipBias: 0.002,
  });
  mirror.position.copy(backing.position);
  mirror.position.z += 0.003;
  mirror.name = 'Level7_BathroomMirror';
  mirror.userData.dynamic = true;
  group.add(mirror);
  const reflect = mirror.onBeforeRender;
  mirror.onBeforeRender = function(renderer, scene, camera, geometry, material, renderGroup) {
    if (material === mirror.material && !scene.overrideMaterial) {
      reflect.call(this, renderer, scene, camera, geometry, material, renderGroup);
    }
  };
  const door = buildPocketDoor({ group, createBox, makeCanvas, materials, bw, collisionMeshes,
    x: entry, halfWall: doorWallHalfWidth, south, north, partitionFront, floor, ceiling });
  return {
    mirror,
    door,
    contains(pos) {
      return pos.x < entry && pos.x > west && pos.z >= south && pos.z < north
        && pos.y >= floor - 0.1 && pos.y < ceiling;
    },
    updateMirror(camera) {
      const eye = camera.position;
      mirror.visible = (eye.x < entry || door.isOpen()) && eye.z > mirror.position.z && eye.z < north && eye.x > west
        && eye.y > floor && eye.y < floor + 2.8 && eye.distanceToSquared(mirror.position) < 3.5 ** 2;
    },
  };
}

// Two telescopic leaves fit inside the short pocket on the corridor wall.
// Their movement stays clear of the suite entrance, the WC and the nightstand.
function buildPocketDoor({ group, createBox, makeCanvas, materials, bw, collisionMeshes,
  x, halfWall, south, north, partitionFront, floor, ceiling }) {
  const jamb = south + 0.035;
  const pocket = jamb + 1.065;
  const height = 2.15;
  createBox(x - halfWall, x + halfWall, floor, ceiling, partitionFront, jamb, materials.apartmentWall);
  createBox(x - halfWall, x + halfWall, floor + height, ceiling, jamb, north, materials.apartmentWall);
  createBox(x - halfWall, x + halfWall, floor, floor + height, pocket, north, materials.apartmentWall);
  createBox(x - halfWall, x + halfWall, floor + height - 0.025, floor + height, jamb, pocket,
    materials.darkMetal, { collide: false });

  const plaque = makeCanvas(384, 96, (ctx, w, h) => {
    ctx.fillStyle = '#443642';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f6e7db';
    ctx.font = '500 33px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SALLE DE BAIN', w / 2, h / 2);
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.43, 0.1075),
    new THREE.MeshStandardMaterial({ map: plaque, roughness: 0.58 }));
  sign.position.set(x + halfWall + 0.002, floor + 1.53, (pocket + north) / 2);
  sign.rotation.y = Math.PI / 2;
  group.add(sign);

  const finish = new THREE.MeshStandardMaterial({ color: 0xab8c94, roughness: 0.56 });
  const leafWidth = (pocket - jamb) / 2 + 0.025;
  const leaves = [];
  for (let i = 0; i < 2; i++) {
    const leafX = x + (i === 0 ? 0.021 : -0.021);
    const start = jamb - 0.008 + i * (leafWidth - 0.033);
    const parked = pocket + 0.01;
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.04, height - 0.006, leafWidth), finish);
    leaf.position.set(leafX, floor + (height + 0.006) / 2, start + leafWidth / 2);
    leaf.userData.dynamic = true;
    leaf.castShadow = leaf.receiveShadow = true;
    group.add(leaf);
    if (i === 0) for (const side of [-1, 1]) {
      const pull = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.18, 0.045), materials.darkMetal);
      pull.userData.dynamic = true;
      pull.position.set(side * 0.021, 1.02 - (height + 0.006) / 2, -leafWidth / 2 + 0.08);
      leaf.add(pull);
    }
    // Index the full travel once; narrow the live bounds to the actual leaf.
    const bounds = { x0: leafX - 0.02, x1: leafX + 0.02, z0: start, z1: parked + leafWidth,
      y0: floor + 0.006, y1: floor + height, collide: true, prop: true, camBlock: true };
    bw.add(bounds);
    bounds.z1 = start + leafWidth;
    collisionMeshes.push(leaf);
    leaves.push({ leaf, bounds, start, parked });
  }

  let progress = 0;
  let target = 0;
  function inThreshold(pos) {
    return Math.abs(pos.x - x) < 0.48 && pos.z > jamb - 0.42 && pos.z < pocket + 0.42
      && pos.y < floor + height && pos.y + 1.7 > floor;
  }
  return {
    isOpen: () => progress === 1,
    moving: () => progress !== target,
    inReach(pos) {
      return Math.abs(pos.x - x) <= 1.24 && Math.abs(pos.y - floor) < 0.6
        && pos.z > south + 0.04 && pos.z < north - 0.04;
    },
    toggle(pos) {
      if (target === 1 && inThreshold(pos)) return false;
      target = 1 - target;
      return true;
    },
    update(dt, pos) {
      if (progress === target) return;
      if (target === 0 && inThreshold(pos)) target = 1;
      const step = dt / 0.55;
      progress = target === 1 ? Math.min(1, progress + step) : Math.max(0, progress - step);
      const t = THREE.MathUtils.smoothstep(progress, 0, 1);
      for (const { leaf, bounds, start, parked } of leaves) {
        bounds.z0 = THREE.MathUtils.lerp(start, parked, t);
        bounds.z1 = bounds.z0 + leafWidth;
        leaf.position.z = bounds.z0 + leafWidth / 2;
        leaf.updateMatrixWorld(true);
      }
    },
  };
}

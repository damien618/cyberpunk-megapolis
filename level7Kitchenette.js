import * as THREE from 'three';
import { PLAYER_HEIGHT, PLAYER_RADIUS } from './controller.js?v=5';

export function buildKitchenette({ group, createBox, makeCanvas, materials: M, wallX, floor, centerZ,
  bw, collisionMeshes }) {
  // The fronts face -X. Width follows the same wall as the desk.
  const halfWidth = 0.33;
  const front = 0.51;
  const counterY = 0.90;
  const shelfY = 1.56;
  const steel = new THREE.MeshStandardMaterial({ color: 0xbcc1c7, roughness: 0.32, metalness: 0.62 });
  const stone = new THREE.MeshStandardMaterial({ color: 0xc5b7be, roughness: 0.57 });
  const blush = new THREE.MeshStandardMaterial({ color: 0xb793a5, roughness: 0.42 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x201b25, roughness: 0.24, metalness: 0.25 });

  function box(z0, z1, y0, y1, d0, d1, material, collide = false) {
    return createBox(wallX - d1, wallX - d0, floor + y0, floor + y1,
      centerZ + z0, centerZ + z1, material, { collide });
  }

  function part(geometry, material, z, y, depth) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(wallX - depth, floor + y, centerZ + z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }

  function applianceShell(z0, z1, y0, y1, d0, d1, thickness, material) {
    box(z0, z1, y0, y1, d0, d0 + thickness, material);
    box(z0, z1, y0, y0 + thickness, d0 + thickness, d1, material);
    box(z0, z1, y1 - thickness, y1, d0 + thickness, d1, material);
    box(z0, z0 + thickness, y0 + thickness, y1 - thickness, d0 + thickness, d1, material);
    box(z1 - thickness, z1, y0 + thickness, y1 - thickness, d0 + thickness, d1, material);
  }

  function hingedDoor(leaf, details, label) {
    const { width: thickness, height, depth: width } = leaf.geometry.parameters;
    const hinge = new THREE.Group();
    hinge.position.copy(leaf.position);
    hinge.position.z -= width / 2;
    group.add(hinge);
    for (const panel of [leaf, ...details]) {
      hinge.attach(panel);
      panel.userData.dynamic = true;
    }
    collisionMeshes.push(leaf);

    const { x, y, z } = hinge.position;
    const halfThickness = thickness / 2;
    const halfWidth = width / 2;
    const openAngle = -Math.PI / 2;
    // Index the full swing once. The live box and its orientation follow the leaf.
    const obb = { x, z, w: thickness, d: width, yaw: 0 };
    const bounds = {
      x0: x - width - halfThickness, x1: x + halfThickness,
      z0: z - halfThickness, z1: z + width + halfThickness,
      y0: y - height / 2, y1: y + height / 2,
      collide: true, prop: true, camBlock: false, obb,
    };
    bw.add(bounds);
    function setAngle(angle) {
      hinge.rotation.y = obb.yaw = angle;
      const sin = Math.sin(angle), cos = Math.cos(angle);
      obb.x = x + sin * halfWidth;
      obb.z = z + cos * halfWidth;
      const extentX = cos * halfThickness - sin * halfWidth;
      const extentZ = cos * halfWidth - sin * halfThickness;
      bounds.x0 = obb.x - extentX;
      bounds.x1 = obb.x + extentX;
      bounds.z0 = obb.z - extentZ;
      bounds.z1 = obb.z + extentZ;
      hinge.updateMatrixWorld(true);
    }
    setAngle(0);

    function swingBlocked(position, from, to) {
      if (position.y >= bounds.y1 || position.y + PLAYER_HEIGHT <= bounds.y0) return false;
      const dx = position.x - x, dz = position.z - z;
      const steps = Math.ceil(Math.abs(to - from) / 0.11);
      for (let step = 1; step <= steps; step++) {
        const angle = THREE.MathUtils.lerp(from, to, step / steps);
        const sin = Math.sin(angle), cos = Math.cos(angle);
        const localX = cos * dx - sin * dz;
        const localZ = sin * dx + cos * dz;
        const gapX = Math.max(0, Math.abs(localX) - halfThickness);
        const gapZ = Math.max(0, -localZ, localZ - width);
        if (Math.hypot(gapX, gapZ) < PLAYER_RADIUS + 0.02) return true;
      }
      return false;
    }

    let target = 0;
    return {
      label: () => `${target === 0 ? 'Ouvrir' : 'Fermer'} le ${label}`,
      toggle(position) {
        const next = target === 0 ? openAngle : 0;
        if (swingBlocked(position, hinge.rotation.y, next)) return false;
        target = next;
        return true;
      },
      update(dt, position) {
        const angle = hinge.rotation.y;
        if (angle === target) return;
        const step = dt * Math.abs(openAngle) / 0.38;
        const next = angle + THREE.MathUtils.clamp(target - angle, -step, step);
        if (!swingBlocked(position, angle, next)) setAngle(next);
      },
    };
  }

  const base = box(-halfWidth, halfWidth, 0, counterY, 0.012, front, stone, true);
  base.name = 'Level7_KitchenetteBase';
  base.visible = false;

  // Side panels, recessed toe kick and a vent above the undercounter fridge.
  box(-0.33, -0.286, 0, 0.864, 0.018, 0.489, M.whiteLacquer);
  box(0.286, 0.33, 0, 0.864, 0.018, 0.489, M.whiteLacquer);
  box(-0.286, 0.286, 0, 0.077, 0.022, 0.434, M.wallPanels);
  box(-0.286, 0.286, 0.706, 0.864, 0.44, 0.475, M.whiteDesk);
  box(-0.217, 0.217, 0.741, 0.763, 0.475, 0.480, M.wallPanels);
  for (let i = -4; i <= 4; i++) {
    box(i * 0.046 - 0.018, i * 0.046 + 0.018, 0.749, 0.755, 0.480, 0.482, glass);
  }
  applianceShell(-0.277, 0.277, 0.081, 0.699, 0.108, 0.465, 0.026, M.whiteDesk);
  for (const height of [0.285, 0.463]) {
    box(-0.251, 0.251, height, height + 0.014, 0.137, 0.417, M.whiteDesk);
  }
  const fridgeLeaf = box(-0.269, 0.269, 0.091, 0.692, 0.465, 0.503, blush);
  fridgeLeaf.name = 'Level7_KitchenetteFridge';
  const fridge = hingedDoor(fridgeLeaf, [
    box(-0.187, 0.187, 0.619, 0.659, 0.503, 0.505, glass),
    box(-0.172, 0.172, 0.649, 0.659, 0.505, front, steel),
  ], 'mini-frigo');

  // The cutout is open so the steel bowl descends into the counter.
  const bowlHalfWidth = 0.212;
  const bowlBack = 0.127;
  const bowlFront = 0.436;
  const bowlDepth = 0.13;
  function rim(width, back, edge, low, high, material) {
    box(-width, width, low, high, back, bowlBack, material);
    box(-width, width, low, high, bowlFront, edge, material);
    box(-width, -bowlHalfWidth, low, high, bowlBack, bowlFront, material);
    box(bowlHalfWidth, width, low, high, bowlBack, bowlFront, material);
  }
  rim(halfWidth, 0.018, front, 0.864, counterY, stone);
  rim(bowlHalfWidth + 0.013, bowlBack - 0.013, bowlFront + 0.013, counterY, counterY + 0.004, steel);

  const bowlCenter = (bowlBack + bowlFront) / 2;
  const bowlY = counterY - bowlDepth;
  const bowlGeometry = new THREE.CylinderGeometry(1, 0.79, bowlDepth, 4, 1, true);
  bowlGeometry.rotateY(Math.PI / 4);
  bowlGeometry.scale((bowlFront - bowlBack) / Math.SQRT2, 1, bowlHalfWidth * Math.SQRT2);
  const bowlSteel = steel.clone();
  bowlSteel.side = THREE.DoubleSide;
  part(bowlGeometry, bowlSteel, 0, bowlY + bowlDepth / 2, bowlCenter).name = 'Level7_KitchenetteSink';
  box(-bowlHalfWidth * 0.79, bowlHalfWidth * 0.79, bowlY - 0.008, bowlY + 0.002,
    bowlCenter - (bowlCenter - bowlBack) * 0.79, bowlCenter + (bowlFront - bowlCenter) * 0.79, steel);
  part(new THREE.CylinderGeometry(0.026, 0.026, 0.004, 20), M.darkMetal, 0, bowlY + 0.004, 0.218);
  for (const z of [-0.011, 0, 0.011]) {
    box(z - 0.0017, z + 0.0017, bowlY + 0.006, bowlY + 0.007, 0.207, 0.229, steel);
  }

  // Gooseneck mixer on the rear deck and a splashback below the shelf.
  box(-halfWidth, halfWidth, counterY, shelfY - 0.03, 0.007, 0.022, blush);
  part(new THREE.CylinderGeometry(0.033, 0.035, 0.014, 20), steel, 0, counterY + 0.007, 0.072);
  const tap = new THREE.CurvePath();
  tap.add(new THREE.LineCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.13, 0)));
  tap.add(new THREE.CubicBezierCurve3(new THREE.Vector3(0, 0.13, 0), new THREE.Vector3(0, 0.22, 0),
    new THREE.Vector3(-0.17, 0.22, 0), new THREE.Vector3(-0.17, 0.12, 0)));
  part(new THREE.TubeGeometry(tap, 24, 0.012, 12, false), steel, 0, counterY + 0.012, 0.072);
  const spoutY = counterY + 0.125;
  const spoutDepth = 0.242;
  part(new THREE.CylinderGeometry(0.013, 0.013, 0.012, 16), M.darkMetal, 0, spoutY + 0.006, spoutDepth);
  const valve = box(0.018, 0.067, counterY + 0.048, counterY + 0.06, 0.065, 0.08, steel);
  valve.userData.dynamic = true;

  const water = new THREE.Group();
  water.name = 'Level7_KitchenetteWater';
  water.visible = false;
  group.add(water);
  const splashY = bowlY + 0.009;
  const stream = part(new THREE.CylinderGeometry(0.006, 0.009, spoutY - splashY, 12),
    new THREE.MeshStandardMaterial({
      color: 0xace2fb, emissive: 0x73c6e7, emissiveIntensity: 0.28,
      transparent: true, opacity: 0.78, roughness: 0.26, depthWrite: false,
    }), 0, (spoutY + splashY) / 2, spoutDepth);
  const ripples = Array.from({ length: 2 }, () => {
    const ripple = part(new THREE.RingGeometry(0.87, 1, 24),
      new THREE.MeshBasicMaterial({ color: 0xc3edff, transparent: true, depthWrite: false }),
      0, splashY, spoutDepth);
    ripple.rotation.x = -Math.PI / 2;
    return ripple;
  });
  for (const mesh of [stream, ...ripples]) {
    mesh.userData.dynamic = true;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    water.add(mesh);
  }
  let waterTime = 0;
  function updateWater(dt) {
    if (!water.visible) return;
    waterTime += dt;
    stream.material.opacity = 0.72 + 0.1 * Math.sin(waterTime * 23);
    for (const [index, ripple] of ripples.entries()) {
      const phase = (waterTime * 2.7 + 0.5 * index) % 1;
      ripple.scale.setScalar(0.009 + 0.047 * phase);
      ripple.material.opacity = 0.55 * (1 - phase);
    }
  }
  const faucet = {
    label: () => water.visible ? "Couper l’eau" : "Ouvrir le robinet",
    toggle() {
      water.visible = !water.visible;
      valve.rotation.x = water.visible ? -Math.PI / 4 : 0;
      waterTime = 0;
      updateWater(0);
      return true;
    },
  };

  const shelf = box(-halfWidth, halfWidth, shelfY - 0.03, shelfY, 0.012, 0.374, M.whiteDesk, true);
  shelf.name = 'Level7_KitchenetteShelf';
  box(-0.27, 0.27, shelfY - 0.035, shelfY - 0.03, 0.292, 0.318, M.warmWhiteGlow);
  const microwaveBody = box(-0.238, 0.238, shelfY + 0.012, shelfY + 0.294,
    0.036, 0.351, M.whiteLacquer, true);
  microwaveBody.name = 'Level7_KitchenetteMicrowave';
  microwaveBody.visible = false;
  applianceShell(-0.238, 0.238, shelfY + 0.012, shelfY + 0.294, 0.036, 0.351, 0.023, M.whiteLacquer);
  box(0.105, 0.215, shelfY + 0.035, shelfY + 0.271, 0.06, 0.351, M.wallPanels);
  part(new THREE.CylinderGeometry(0.11, 0.11, 0.009, 32), steel, -0.057, shelfY + 0.04, 0.205);
  for (const z of [-0.207, 0.207]) {
    box(z - 0.017, z + 0.017, shelfY, shelfY + 0.012, 0.073, 0.114, M.wallPanels);
    box(z - 0.017, z + 0.017, shelfY, shelfY + 0.012, 0.282, 0.323, M.wallPanels);
  }
  const microwaveLeaf = box(-0.234, 0.118, shelfY + 0.026, shelfY + 0.284, 0.351, 0.360, M.darkMetal);
  microwaveLeaf.name = 'Level7_KitchenetteMicrowaveDoor';
  const microwave = hingedDoor(microwaveLeaf, [
    box(-0.204, 0.074, shelfY + 0.054, shelfY + 0.252, 0.360, 0.362, glass),
    box(0.088, 0.102, shelfY + 0.072, shelfY + 0.235, 0.360, 0.373, steel),
  ], 'micro-ondes');
  box(0.127, 0.226, shelfY + 0.032, shelfY + 0.275, 0.351, 0.358, M.wallPanels);
  const dial = part(new THREE.CylinderGeometry(0.026, 0.026, 0.012, 20),
    steel, 0.176, shelfY + 0.112, 0.363);
  dial.rotation.z = Math.PI / 2;
  const displayMap = makeCanvas(128, 48, (ctx, w, h) => {
    ctx.fillStyle = '#141922';
    ctx.fillRect(0, 0, w, h);
    ctx.font = '32px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8ee3df';
    ctx.fillText('0:00', w / 2, h / 2);
  });
  const display = part(new THREE.PlaneGeometry(0.081, 0.032),
    new THREE.MeshBasicMaterial({ map: displayMap }), 0.176, shelfY + 0.225, 0.359);
  display.rotation.y = -Math.PI / 2;
  display.castShadow = false;

  return {
    update(dt, position) {
      fridge.update(dt, position);
      microwave.update(dt, position);
      updateWater(dt);
    },
    actionAt(position, direction) {
      const distance = wallX - front - position.x;
      if (Math.abs(position.y - floor) > 0.35 || Math.abs(position.z - centerZ) > 1.15 ||
          distance < 0.18 || distance > 1.35 || direction.x < 0.25) return null;
      // Extend the third-person aim from the camera rig's standing look height.
      const t = (wallX - 0.374 - position.x) / direction.x;
      const aimZ = position.z + direction.z * t;
      const aimY = position.y - floor + 1.35 + direction.y * t;
      if (Math.abs(aimZ - centerZ) > 0.42 || aimY < -0.12 || aimY > 2.12) return null;
      if (aimY < 0.74) return fridge;
      if (aimY < 1.47) return faucet;
      return microwave;
    },
  };
}

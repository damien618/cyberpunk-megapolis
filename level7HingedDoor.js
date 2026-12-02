import * as THREE from 'three';
import { PLAYER_HEIGHT, PLAYER_RADIUS } from './controller.js?v=5';

// The leaf runs along local +Z from its hinge. Its mesh, walking collider and
// swept-ray surface follow the same rotation.
export function buildHingedDoor({ hinge, leaf, bw, collisionMeshes, closedAngle = 0,
  openAngle = -Math.PI / 2, initiallyOpen = false, duration = 0.38, camBlock = false,
  deferWhenBlocked = false }) {
  const { width: thickness, height, depth: width } = leaf.geometry.parameters;
  const { x, y, z } = hinge.position;
  const halfThickness = thickness / 2;
  const halfWidth = width / 2;
  const reach = Math.hypot(width, halfThickness);
  const obb = { x, z, w: thickness, d: width, yaw: 0 };
  const bounds = {
    x0: x - reach, x1: x + reach, z0: z - reach, z1: z + reach,
    y0: y - height / 2, y1: y + height / 2, collide: true, prop: true, camBlock, obb,
  };
  // The spatial index covers the whole swing. The live bounds stay tight.
  bw.add(bounds);
  collisionMeshes.push(leaf);

  function setAngle(angle) {
    hinge.rotation.y = obb.yaw = angle;
    const sin = Math.sin(angle), cos = Math.cos(angle);
    obb.x = x + sin * halfWidth;
    obb.z = z + cos * halfWidth;
    const extentX = Math.abs(cos) * halfThickness + Math.abs(sin) * halfWidth;
    const extentZ = Math.abs(cos) * halfWidth + Math.abs(sin) * halfThickness;
    bounds.x0 = obb.x - extentX;
    bounds.x1 = obb.x + extentX;
    bounds.z0 = obb.z - extentZ;
    bounds.z1 = obb.z + extentZ;
    hinge.updateMatrixWorld(true);
  }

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

  let target = initiallyOpen ? openAngle : closedAngle;
  let waitingForClearance = false;
  setAngle(target);
  const angularSpeed = Math.abs(openAngle - closedAngle) / duration;
  return {
    isOpen: () => hinge.rotation.y === openAngle,
    targetOpen: () => target === openAngle,
    moving: () => hinge.rotation.y !== target,
    toggle(position) {
      const next = target === closedAngle ? openAngle : closedAngle;
      const blocked = swingBlocked(position, hinge.rotation.y, next);
      if (blocked && !deferWhenBlocked) return false;
      waitingForClearance = blocked;
      target = next;
      return !blocked;
    },
    update(dt, position) {
      const angle = hinge.rotation.y;
      if (angle === target) return;
      // Start a deferred swing only once the entire path is free. The player
      // can move away while waiting, including outside interaction range.
      if (waitingForClearance && swingBlocked(position, angle, target)) return;
      waitingForClearance = false;
      const step = dt * angularSpeed;
      const next = Math.abs(target - angle) <= step ? target : angle + Math.sign(target - angle) * step;
      if (!swingBlocked(position, angle, next)) setAngle(next);
    },
  };
}

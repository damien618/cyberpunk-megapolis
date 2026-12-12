// cameraRig.js — third-person cinematic camera (from the web-slinger reference):
// orbit, speed-reactive FOV/distance, velocity look-ahead, swing auto-yaw + banking,
// AABB occlusion pull-in.
import * as THREE from 'three';
import { segmentAABB } from './cityBoxes.js?v=3';

const _look = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _lat = new THREE.Vector3();
const _boomRay = new THREE.Vector3();
const _slideDir = new THREE.Vector3();

// When a wall leaves no room behind the player, slide the camera around them
// but stay in the rear quarter. An offset near PI parks the lens in front of
// the character: W then walks toward the camera while the corridor on screen
// runs the other way, so the keys feel backwards. Pull in close instead.
const CAMERA_YAW_OFFSETS = [0, 0.4, -0.4, 0.85, -0.85];

// Indoors, look along the wall first. Only use a front angle when neither
// shoulder has room for the boom, for example by the shower screen.
const SIDE_VIEW_OFFSETS = [
  ...CAMERA_YAW_OFFSETS, 1.2, -1.2, 1.48, -1.48, Math.PI / 2, -Math.PI / 2,
  2, -2, 2.4, -2.4, 2.8, -2.8, Math.PI,
];
const MIN_READABLE_BOOM = 1.2;

// Come forward progressively when approaching the edge of a partition.
// The inner box is a hard stop, the outer margin feathers the lateral
// approach. All distances are measured along the boom, in metres.
function indoorClearance(p, dir, b, limit) {
  const pad = .18, margin = .64;
  const x = Math.max(b.x0 - p.x, p.x - b.x1);
  const y = Math.max(b.y0 - p.y, p.y - b.y1);
  const z = Math.max(b.z0 - p.z, p.z - b.z1);
  const gap = Math.max(x, y, z);
  if (gap > limit + margin || gap <= 0) return limit;
  // Do not shorten the boom for walls on the far side of the player.
  if ((x === gap && (p.x < b.x0 ? dir.x >= 0 : dir.x <= 0)) ||
      (z === gap && (p.z < b.z0 ? dir.z >= 0 : dir.z <= 0)) ||
      (y === gap && (p.y < b.y0 ? dir.y >= 0 : dir.y <= 0))) return limit;
  _boomRay.copy(p).addScaledVector(dir, -limit);
  const near = segmentAABB(p, _boomRay, b, pad);
  if (near < 1) return near * limit;
  const outer = segmentAABB(p, _boomRay, b, margin);
  if (outer >= 1) return limit;
  // Find how closely the segment grazes the corner.
  let lo = pad, hi = margin;
  for (let i = 0; i < 5; i++) {
    const mid = (lo + hi) / 2;
    if (segmentAABB(p, _boomRay, b, mid) < 1) hi = mid;
    else lo = mid;
  }
  const contact = segmentAABB(p, _boomRay, b, hi);
  return limit * THREE.MathUtils.lerp(contact, 1, THREE.MathUtils.smoothstep(hi, pad, margin));
}

export class CameraRig {
  constructor(camera, boxWorld, sideViewArea = null, cameraFloor = null, streetCast = null) {
    this.sideViewArea = sideViewArea;
    this.cameraFloor = cameraFloor;
    this.streetCast = streetCast;
    this.camera = camera;
    this.bw = boxWorld;
    this.smoothLook = new THREE.Vector3();
    this.dist = 5;
    this.collT = 1;
    this.fov = camera.fov;
    this.roll = 0;
    this.keepHeading = false;
    this.indoorBoom = null;
    this.indoorBlend = 0;
    this.occlusionAngle = 0;
    this.returnFromSideView = false;
    this.prevYaw = null;
    this.initialized = false;

    // cinematic hand-off: blend from an external camera pose (the aerial menu
    // shot) into the rig's own framing over a short window
    this.fromPos = new THREE.Vector3();
    this.fromQuat = new THREE.Quaternion();
    this.blendT = 0;
    this.blendDur = 1;
  }

  blendFrom(camera, dur = 1.5) {
    this.fromPos.copy(camera.position);
    this.fromQuat.copy(camera.quaternion);
    this.blendT = this.blendDur = dur;
  }

  resetFraming(distance = this.dist) {
    this.dist = distance;
    this.collT = 1;
    this.occlusionAngle = 0;
    this.returnFromSideView = false;
    this.prevYaw = null;
    this.initialized = false;
  }

  forward(out, input) {
    const cp = Math.cos(input.pitch), sp = Math.sin(input.pitch);
    const cy = Math.cos(input.yaw), sy = Math.sin(input.yaw);
    return out.set(-sy * cp, sp, -cy * cp);
  }

  update(dt, input, ctrl, visualY = ctrl.pos.y, stairFraming = 0) {
    const cam = this.camera;
    const firstPose = !this.initialized;
    const speed = ctrl.vel.length();
    const speedN = Math.min(1, speed / 52);
    if (this.interiorView) this.indoorBlend = this.interiorView(ctrl, dt);
    const indoors = this.interiorView && this.indoorBlend > .5;
    const sideView = this.sideViewArea?.(ctrl.pos);
    const streetFollow = this.streetCast && !sideView && (ctrl.mode === 'ground' ||
      (ctrl.mode === 'air' && speed < 17 && Math.abs(ctrl.vel.y) < 10));
    const steadyHeading = (this.keepHeading || (indoors && !sideView)) && ctrl.mode !== 'sit';
    const fixedFollow = streetFollow || steadyHeading;

    // gentle auto-yaw toward travel direction while swinging/zipping
    if (ctrl.mode === 'swing' || ctrl.mode === 'zip') {
      const hsp = Math.hypot(ctrl.vel.x, ctrl.vel.z);
      if (hsp > 6) {
        const travelYaw = Math.atan2(-ctrl.vel.x, -ctrl.vel.z);
        let dy = travelYaw - input.yaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        input.yaw += dy * Math.min(1, 1.1 * dt);
      }
    }

    _look.copy(ctrl.pos);
    _look.y = visualY;
    if (ctrl.furnitureCamera?.target) _look.copy(ctrl.furnitureCamera.target);
    _look.y += ctrl.mode === 'lie' ? (ctrl.furnitureCamera?.lookHeight ?? 0.35)
      : ctrl.mode === 'sit' ? (ctrl.furnitureCamera?.lookHeight ?? 1.05)
      : ctrl.mode === 'kneel' ? 1.05
      : ctrl.mode === 'ride' ? 1.18
      : 1.35;
    _look.y += .14 * this.indoorBlend;
    if (!fixedFollow || (indoors && !streetFollow)) {
      _lat.copy(ctrl.vel).multiplyScalar(0.16 * (1 - this.indoorBlend));
      if (_lat.length() > 4.5) _lat.setLength(4.5);
      _look.add(_lat);
    }
    if (!this.initialized) {
      this.smoothLook.copy(_look);
      this.initialized = true;
    }
    const walking = streetFollow && speed < 6 && !stairFraming;
    if (walking && this.smoothLook.distanceToSquared(_look)>36) this.smoothLook.copy(_look);
    this.smoothLook.lerp(_look, 1 - Math.exp(-(walking ? 8.5 : 11) * dt));

    // Keep indoor rest framing inside the room, including its first frame.
    // Other maps and outdoor furniture keep their existing boom behavior.
    const room = ctrl.furnitureCamera?.interior;
    const keepInRoom = point => {
      if (!room) return;
      const c = Math.cos(room.yaw), s = Math.sin(room.yaw);
      const dx = point.x - room.x, dz = point.z - room.z;
      const x = THREE.MathUtils.clamp(c * dx - s * dz, -room.w / 2, room.w / 2);
      const z = THREE.MathUtils.clamp(s * dx + c * dz, -room.d / 2, room.d / 2);
      point.x = room.x + c * x + s * z;
      point.z = room.z - s * x + c * z;
      point.y = THREE.MathUtils.clamp(point.y, ctrl.furnitureCamera.minY, ctrl.furnitureCamera.maxY);
    };
    if (room) {
      this.smoothLook.copy(_look);
      keepInRoom(this.smoothLook);
      this.blendT = 0;
    }

    this.forward(_dir, input);

    let targetDist = 4.2 + speedN * 3.6 + (ctrl.mode === 'swing' ? 1.1 : 0);
    targetDist = THREE.MathUtils.lerp(targetDist, 2.45, this.indoorBlend);
    if (ctrl.mode === 'sit') targetDist = ctrl.furnitureCamera?.distance ?? 1.72;
    else if (ctrl.mode === 'ride') targetDist = 5.2;
    else if (ctrl.mode === 'kneel') targetDist = 2.4;
    else if (ctrl.mode === 'lie') targetDist = ctrl.furnitureCamera?.distance ?? 2.35;
    else if (stairFraming > 0) {
      // Shorten the boom before entering the flight, so it doesn't snap from
      // across the landing to the middle of the stairs when the slope catches it.
      targetDist = THREE.MathUtils.lerp(targetDist, 1.8, stairFraming);
    }
    this.dist += (targetDist - this.dist) * (1 - Math.exp(-4 * dt));
    const floor = this.cameraFloor?.(ctrl, sideView);
    if (Number.isFinite(floor)) {
      // Shortening the boom against the ground would put the lens back by
      // the avatar's feet. Limit the angle while keeping the camera back.
      const maxSlope = THREE.MathUtils.clamp((this.smoothLook.y - floor) / this.dist, 0, 1);
      if (_dir.y > maxSlope) {
        const horizontal = Math.sqrt(1 - maxSlope * maxSlope) / Math.hypot(_dir.x, _dir.z);
        _dir.set(_dir.x * horizontal, maxSlope, _dir.z * horizontal);
      }
    }

    // occlusion: snap in, ease back out. The Ferris ride looks at the bay
    // through the wheel; pulling in against the terrace would bury the
    // camera in the cabin.
    // The street grid is static. Include a safety border equal to the
    // maximum movement before the next query, even while the boom extends.
    const cache = this.nearbyCache;
    let nearby;
    const cacheable = streetFollow || indoors;
    const searchRadius = this.dist + (indoors && !streetFollow ? 1 : 12);
    if (cacheable && cache && cache.world===this.bw && cache.count===this.bw.aabbs.length &&
        cache.radius >= searchRadius && cache.center.distanceToSquared(this.smoothLook)<4) {
      nearby = cache.indices;
    } else {
      const radius = searchRadius + (cacheable ? 3 : 0);
      nearby = ctrl.mode==='ride' ? [] : this.bw.queryNearby(this.smoothLook.x,this.smoothLook.z,radius);
      if (cacheable) this.nearbyCache = {world:this.bw,count:this.bw.aabbs.length,
        radius:radius-2,center:this.smoothLook.clone(),indices:nearby};
    }
    let blockedBySurface = false;
    const collisionT = direction => {
      blockedBySurface = false;
      if (this.indoorBoom) return this.indoorBoom(this.smoothLook, direction, this.dist);
      if (ctrl.mode === 'ride') return 1;
      _desired.copy(this.smoothLook).addScaledVector(direction, -this.dist);
      if (Number.isFinite(ctrl.furnitureCamera?.minY)) _desired.y = Math.max(_desired.y, ctrl.furnitureCamera.minY);
      let result = 1;
      let verifyStreetWall = false;
      for (const idx of nearby) {
        const b = this.bw.aabbs[idx];
        if (!b.collide || b.camBlock === false) continue;
        // A table setting or a slim post must not swing the whole view.
        // Keep tall cabinets, walls, floors and authored camera surfaces.
        if (indoors && b.prop && !b.cameraSurface &&
            (b.y1 < this.smoothLook.y - .26 ||
             (b.x1 - b.x0 < .36 && b.z1 - b.z0 < .36))) continue;
        if (b.cameraSurface) {
          if (segmentAABB(this.smoothLook, _desired, b, 0) >= 1) continue;
          const hit = b.cameraSurface(this.smoothLook, _desired);
          if (hit < result) {
            result = hit;
            blockedBySurface = true;
          }
          continue;
        }
        if (streetFollow && !b.prop) {
          // A facade's bounding box can cover the open pavement beside it.
          // Use it as a broad-phase check before testing the actual geometry.
          if (segmentAABB(this.smoothLook, _desired, b, 0.28) < result) verifyStreetWall = true;
          continue;
        }
        // Some imported building materials have one coarse box around a
        // hollow interior. If the player is already inside that box it cannot
        // describe a wall between the player and camera; exact interior boxes
        // added by the apartment still stop the boom normally.
        const startsInside = this.smoothLook.x > b.x0 && this.smoothLook.x < b.x1 &&
          this.smoothLook.y > b.y0 && this.smoothLook.y < b.y1 &&
          this.smoothLook.z > b.z0 && this.smoothLook.z < b.z1;
        if (startsInside && (!b.prop || indoors)) continue;
        if (indoors && b.cameraSlideX) {
          result = Math.min(result, segmentAABB(this.smoothLook, _desired, b, .16));
          continue;
        }
        if (indoors) {
          const reach = indoorClearance(this.smoothLook, direction, b, this.dist * result);
          if (reach < result * this.dist) {
            result = reach / this.dist;
            blockedBySurface = false;
          }
          continue;
        }
        const hit = segmentAABB(this.smoothLook, _desired, b, 0.28);
        if (hit < result) {
          result = hit;
          blockedBySurface = false;
        }
      }
      if (verifyStreetWall) {
        _boomRay.copy(direction).negate();
        const hit = this.streetCast(this.smoothLook, _boomRay, this.dist * result);
        if (hit) {
          const fraction = Math.max(0, (hit.distance - 0.24) / this.dist);
          if (fraction < result) {
            result = fraction;
            blockedBySurface = false;
          }
        }
      }
      return result;
    };
    const rotatedDirection = (angle, out) => {
      const c = Math.cos(angle), s = Math.sin(angle);
      return out.set(_dir.x * c + _dir.z * s, _dir.y, -_dir.x * s + _dir.z * c).normalize();
    };

    // How fast the player is turning the view this frame. Manual rotation has
    // to move the camera, so the wall-dodge below is never allowed to run
    // against it.
    let yawRate = 0;
    if (this.prevYaw !== null && dt > 1e-5) {
      let dy = input.yaw - this.prevYaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      yawRate = Math.abs(dy) / dt;
    }
    this.prevYaw = input.yaw;
    // A brief pause while reversing a turn should not trigger a side swap.
    this.turnHold = indoors && !firstPose ? (yawRate > .2 ? .18 : Math.max(0, (this.turnHold || 0) - dt)) : 0;
    const turning = yawRate > 0.2 || this.turnHold > 0;

    const previousAngle = this.occlusionAngle;
    const readableBoom = indoors && sideView ? 1.26 : Math.min(1.75, this.dist * 0.72);
    rotatedDirection(this.occlusionAngle, _camDir);
    let currentBoom = fixedFollow ? 0 : this.dist * collisionT(_camDir) * 0.97;
    const surfaceTooClose = blockedBySurface && currentBoom < 0.9;
    let leveledUnderSurface = false;
    if (blockedBySurface && currentBoom < readableBoom && _dir.y < 0) {
      // A low overhead surface can block every orbit angle at the requested
      // pitch. Check a flatter boom before bringing the lens into the avatar.
      _camDir.y = 0;
      _camDir.normalize();
      const levelBoom = this.dist * collisionT(_camDir) * 0.97;
      if (levelBoom > currentBoom) {
        _dir.y = 0;
        currentBoom = levelBoom;
        leveledUnderSurface = true;
      }
    }

    if (fixedFollow || ctrl.mode === 'ride') {
      this.occlusionAngle = indoors ? this.occlusionAngle * Math.exp(-9 * dt) : 0;
    } else if (turning && (!surfaceTooClose || currentBoom >= 0.9)) {
      // Carry the offset through indoor turns so the view follows the full
      // input in either direction. Recenter once the turn ends and has room.
      if (!sideView) {
        const ease = Math.min(Math.abs(this.occlusionAngle), yawRate * 0.3 * dt);
        this.occlusionAngle -= Math.sign(this.occlusionAngle) * ease;
      }
    } else if (currentBoom < readableBoom) {
      // Standing still against a wall: slide around the player. Angles are only
      // searched here, and the current one is kept while it stays readable, so
      // the camera cannot swap sides on every small step.
      let bestAngle = 0;
      let bestBoom = -1;
      const offsets = sideView ? SIDE_VIEW_OFFSETS : CAMERA_YAW_OFFSETS;
      for (const angle of offsets) {
        if (Math.abs(angle) > Math.PI / 2 && bestBoom >= MIN_READABLE_BOOM) break;
        rotatedDirection(angle, _camDir);
        const available = this.dist * collisionT(_camDir) * 0.97;
        if (available > bestBoom) { bestBoom = available; bestAngle = angle; }
        if (available >= readableBoom) { bestAngle = angle; break; }
      }
      // Except when the current direction puts the lens inside the avatar:
      // escape that invalid pose immediately.
      if ((!indoors || firstPose) && currentBoom < (sideView ? MIN_READABLE_BOOM : 0.9)) this.occlusionAngle = bestAngle;
      else {
        let da = bestAngle - this.occlusionAngle;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        const step = da * (1 - Math.exp(-7 * dt));
        this.occlusionAngle += indoors ? THREE.MathUtils.clamp(step, -3 * dt, 3 * dt) : step;
      }
    } else if ((sideView || this.returnFromSideView) && Math.abs(previousAngle) > 0) {
      // Return behind the player as they clear the wall, while keeping enough
      // room at every intermediate angle. The margin avoids reselecting the
      // side angle on the next frame.
      const next = Math.abs(previousAngle) < 0.01 ? 0 : previousAngle * Math.exp(-5 * dt);
      rotatedDirection(next, _camDir);
      if (this.dist * collisionT(_camDir) * 0.97 >= readableBoom + 0.08) this.occlusionAngle = next;
    }
    this.returnFromSideView = Boolean((sideView || this.returnFromSideView) && this.occlusionAngle);

    rotatedDirection(this.occlusionAngle, _camDir);
    // Keep the requested heading while the lens slides along a shelf.
    // Test the adjusted ray against the remaining walls before placing it.
    _slideDir.copy(_camDir);
    if (indoors && steadyHeading) {
      const p = this.smoothLook;
      for (const idx of nearby) {
        const b = this.bw.aabbs[idx];
        if (!b.cameraSlideX || p.y > b.y1 + .2 || p.y < b.y0) continue;
        const lensZ = p.z - _camDir.z * this.dist;
        const overlap = Math.min(b.z1 - Math.min(p.z, lensZ), Math.max(p.z, lensZ) - b.z0);
        if (overlap < -1) continue;
        const weight = THREE.MathUtils.smoothstep(overlap, -1, -.2);
        let x = _slideDir.x;
        if (p.x > b.x1) x = Math.min(x, (p.x - b.x1 - .2) / this.dist);
        if (p.x < b.x0) x = Math.max(x, (p.x - b.x0 + .2) / this.dist);
        _slideDir.x = THREE.MathUtils.lerp(_slideDir.x, x, weight);
      }
    }
    const t = collisionT(_slideDir);
    if (ctrl.mode === 'ride') { this.collT = 1; this.occlusionAngle = 0; }
    // A collision fraction belongs to one ray only. Carrying the old fraction
    // onto a newly clear side angle would keep the lens trapped in the avatar.
    else if (!indoors && (leveledUnderSurface || Math.abs(this.occlusionAngle - previousAngle) > 0.001)) this.collT = t;
    else if (t < this.collT) this.collT = t;
    else this.collT += (t - this.collT) * (1 - Math.exp(-(walking ? 2.75 : 3.5) * dt));

    // Respect the exact space available. The angle search above normally keeps
    // enough distance to see the full player instead of entering their mesh.
    const boom = Math.max(0.05, this.dist * this.collT * 0.97);
    _desired.copy(this.smoothLook).addScaledVector(_slideDir, -boom);
    // An interior can supply its own floor below the city's street datum.
    _desired.y = Math.max(_desired.y, Number.isFinite(floor) ? Math.min(0.6, floor) : 0.6);
    if (Number.isFinite(ctrl.furnitureCamera?.minY)) _desired.y = Math.max(_desired.y, ctrl.furnitureCamera.minY);
    keepInRoom(_desired);
    if (ctrl.mode === 'swim' && Number.isFinite(ctrl.waterY)) _desired.y = Math.max(_desired.y, ctrl.waterY + .35);
    cam.position.copy(_desired);

    // The tight cabin and stair floors can clamp the lens off the boom.
    // Keep the requested view direction aligned with walking in that case.
    cam.lookAt(steadyHeading ? _desired.copy(cam.position).add(_camDir) : this.smoothLook);

    let targetRoll = 0;
    if (ctrl.mode === 'swing' || ctrl.mode === 'air' || ctrl.mode === 'zip') {
      const rightX = Math.cos(input.yaw), rightZ = -Math.sin(input.yaw);
      const lat = ctrl.vel.x * rightX + ctrl.vel.z * rightZ;
      targetRoll = THREE.MathUtils.clamp(-lat * 0.0035, -0.10, 0.10);
    }
    this.roll += (targetRoll - this.roll) * (1 - Math.exp(-5 * dt));
    cam.rotateZ(this.roll);

    const targetFov = 62 + speedN * 17 + (ctrl.diving ? 6 : 0);
    this.fov += (targetFov - this.fov) * (1 - Math.exp(-4.5 * dt));
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }

    // menu → dive hand-off: ease from the stored pose into the rig's framing
    if (this.blendT > 0) {
      this.blendT = Math.max(0, this.blendT - dt);
      const k = this.blendT / this.blendDur;       // 1 → 0
      const e = k * k * (3 - 2 * k);               // smooth both ends
      cam.position.lerp(this.fromPos, e);
      cam.quaternion.slerp(this.fromQuat, e);
    }
  }
}

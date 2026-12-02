// The east street ends at a building façade. Vehicles enter a loading bay
// here; the shutter hides their departure even when the player watches it.
import * as THREE from 'three';

const doorX = 80.6, centerZ = 3.65, backX = 91.25, height = 3;
export function buildTrafficDepot(world) {
  const metal = new THREE.MeshStandardMaterial({color: 0x394651, metalness: .56, roughness: .56});
  const geo = new THREE.BoxGeometry(1, 1, 1), matrix = new THREE.Matrix4();
  const casing = new THREE.InstancedMesh(geo, metal, 3);
  casing.userData.prefab = 'Traffic loading bay';
  casing.userData.prop = [true, true, true];
  const length = backX - doorX, centerX = (doorX + backX) / 2;
  for (const [i, [x, y, z, w, h, d]] of [
           [centerX, height / 2, centerZ - 2.02, length, height, .16],
           [centerX, height / 2, centerZ + 2.02, length, height, .16],
           [centerX, height + .03, centerZ, length + .22, .16, 4.25],
  ].entries()) {
    matrix.makeScale(w, h, d).setPosition(x, y, z);
    casing.setMatrixAt(i, matrix);
  }
  world.add(casing);

  const door = new THREE.Group();
  door.position.set(doorX, height, centerZ);
  const panel = new THREE.Mesh(geo, metal);
  panel.scale.set(.12, height, 3.95);
  panel.position.y = -height / 2;
  door.add(panel);
  const ribs = new THREE.InstancedMesh(
      geo, new THREE.MeshStandardMaterial({color: 0x64717a, metalness: .6, roughness: .48}), 13);
  for (let i = 0; i < 13; i++)
    ribs.setMatrixAt(i, matrix.makeScale(.16, .027, 3.94).setPosition(0, -.12 - i * .222, 0));
  door.add(ribs);
  const busy = (p) =>
      p.y < height + .45 && p.y > -.9 && p.x > doorX - 2 && p.x < backX + .3 && Math.abs(p.z - centerZ) < 2.6;
  let openness = 0, admitted = null;
  return {
    door,
    update(cars, dt, player, camera) {
      if (!admitted) {
        for (const c of cars)
          if (!c.offstage && c.position.x > doorX - 15 && (!admitted || c.position.x > admitted.position.x))
            admitted = c;
      }
      const arrived = admitted && admitted.distance >= admitted.track.length - .04;
      const held = busy(player) || busy(camera.position);
      const target = held || (admitted && !arrived) ? 1 : 0;
      openness = THREE.MathUtils.clamp(openness + Math.sign(target - openness) * dt * 1.4, 0, 1);
      door.scale.y = Math.max(.002, 1 - openness);
      if (arrived && openness === 0 && !held) {
        admitted.offstage = true;
        admitted = null;
      }
    },
    clearance(car) {
      if (car.position.x < doorX - 16 || car.position.x - car.half > doorX + .2) return Infinity;
      return admitted === car && openness > .88 ? Infinity :
                                                  Math.max(0, doorX - car.position.x - car.half - .85);
    }
  };
}

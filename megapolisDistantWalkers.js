// Beyond conversational distance the projected face is a few pixels high.
// These eight-angle walk cycles are baked from the actual close-up models.
import * as THREE from 'three';

export async function createDistantWalkers(capacity) {
  const map = await new THREE.TextureLoader().loadAsync('./textures/megapolis-pedestrians.webp');
  map.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(1.5, 2.1).translate(0, 1, 0);
  const cells = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
  cells.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('atlasCell', cells);
  const mat = new THREE.MeshLambertMaterial({map, alphaTest: .37});
  mat.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec2 atlasCell;\n' +
        shader.vertexShader.replace(
            '#include <uv_vertex>',
            '#include <uv_vertex>\n vMapUv = (atlasCell + vMapUv) / vec2(24.0,18.0);');
  };
  const mesh = new THREE.InstancedMesh(geo, mat, capacity), matrix = new THREE.Matrix4();
  mesh.name = 'Passants éloignés';
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return {
    mesh,
    begin() {
      mesh.count = 0;
    },
    add(p, camera) {
      const yaw = Math.atan2(camera.position.x - p.position.x, camera.position.z - p.position.z);
      const angle = THREE.MathUtils.euclideanModulo(Math.round((yaw - p.heading) * 4 / Math.PI), 8);
      const frame = p.gaitSpeed < .18 ? 8 : Math.floor(p.stridePhase * 8) % 8;
      const col = (p.cast % 3) * 8 + angle, row = Math.floor(p.cast / 3) * 9 + frame;
      const i = mesh.count++;
      cells.setXY(i, col, 17 - row);
      matrix.makeRotationY(yaw).scale(p.buildScale).setPosition(p.position);
      mesh.setMatrixAt(i, matrix);
    },
    end() {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      cells.needsUpdate = true;
    }
  };
}

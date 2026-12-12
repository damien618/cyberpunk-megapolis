import * as THREE from 'three';

// One draw for a field of soft translucent wisps. Each wisp faces the
// observer around its long axis so it never looks like a rotating card.
export function lightVeils(scene, { origins, axis, width, tint, opacity, reflection = false }) {
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, forceSinglePass: true,
    uniforms: {
      uTint: { value: new THREE.Color(tint) }, uAxis: { value: new THREE.Vector3(...axis) },
      uWidth: { value: width }, uOpacity: { value: opacity }, uTime: { value: 0 },
    },
    vertexShader: `
      uniform vec3 uAxis;
      uniform float uWidth;
      varying vec2 vUV;
      varying float vPhase, vFade;
      void main() {
        vec3 base = instanceMatrix[3].xyz;
        vec3 view = cameraPosition - base;
        float d = length(view);
        vFade = smoothstep(.5, 3., d) * (1.-smoothstep(26., 70., d));
        vPhase = float(gl_InstanceID) * 13.52;
        vUV = uv;
        vec3 ray = uAxis;
        ${reflection ? 'ray = normalize(vec3(view.x,.0001,view.z)) * length(uAxis); ray.y = 0.;' : ''}
        vec3 side = normalize(cross(ray, ${reflection ? 'vec3(0.,1.,0.)' : 'view'}) + vec3(.00001));
        float w = uWidth * (1. + .2 * sin(vPhase)) * (1. - .55 * uv.y);
        vec3 p = base + ray * uv.y + side * position.x * w;
        gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
      }`,
    fragmentShader: `
      uniform vec3 uTint;
      uniform float uTime, uOpacity;
      varying vec2 vUV;
      varying float vPhase, vFade;
      void main() {
        float s = vUV.x - .5;
        float t = vUV.y;
        float wave = sin(t * 43. + vPhase + 2. * uTime);
        float a = ${reflection ?
          'exp(-20.*s*s-3.*t) * (.36 + .64 * smoothstep(.2,.8, wave)) * (1. - smoothstep(.8,1.,t))' :
          'exp(-22.*s*s) * sin(t*3.14159) * (.83 + .17*sin(uTime*.71 + vPhase + s*9.))'};
        gl_FragColor = vec4(uTint, a * uOpacity * vFade);
      }`,
  });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, origins.length);
  const matrix = new THREE.Matrix4();
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  function place(i, x, y, z) {
    mesh.setMatrixAt(i, matrix.makeTranslation(x,y,z));
  }
  origins.forEach((v,i) => place(i, ...v));
  scene.add(mesh);
  return { place, update(time, enabled = true) {
    mesh.visible = enabled;
    if (!enabled) return;
    if (reflection) mesh.instanceMatrix.needsUpdate = true;
    material.uniforms.uTime.value = time;
  } };
}

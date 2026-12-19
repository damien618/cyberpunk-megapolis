import * as THREE from 'three';

// Short-range occlusion underneath objects. One draw for the moving street
// contacts, independent of the cadence of the cascaded directional shadows.
export function cityContacts(scene, interior, furniture, population, outdoor) {
  const geo=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  const material=new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2,
    vertexShader:`
      varying vec2 offset;
      void main(){
        offset = 2.*uv-1.;
        gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 offset;
      void main(){
        float d = dot(offset,offset);
        gl_FragColor=vec4(.008,.009,.017,.56*(1.-smoothstep(.02,1.,d)));
        #include <colorspace_fragment>
      }`
  });
  const matrix=new THREE.Matrix4(), scale=new THREE.Matrix4();
  const cars=population?.cars??[], people=population?.people??[];
  function batch(parent,capacity) {
    const mesh=new THREE.InstancedMesh(geo,material,capacity);
    mesh.count=0;
    mesh.frustumCulled=false;
    parent.add(mesh);
    return mesh;
  }
  const moving=batch(scene,cars.length+people.length+1);
  moving.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const still=batch(interior,furniture.length);
  function put(mesh,x,y,z,width,depth,angle=0) {
    matrix.makeRotationY(angle).multiply(scale.makeScale(width,1,depth));
    matrix.setPosition(x,y+.017,z);
    mesh.setMatrixAt(mesh.count++,matrix);
  }
  for(const seat of furniture) {
    if(!Number.isFinite(seat.approachY))continue;
    put(still,seat.x,seat.approachY,seat.z,(seat.footprintHalfX ?? .4)*3.1,(seat.footprintHalfZ ?? .4)*3.1);
  }
  still.computeBoundingSphere();
  still.frustumCulled=true;
  if (outdoor) {
    const fixed=batch(outdoor.root,outdoor.contacts.length);
    for (const contact of outdoor.contacts) put(fixed,...contact);
    fixed.computeBoundingSphere();
    fixed.frustumCulled=true;
  }
  return (eye,ctrl,street,playing)=>{
    moving.count=0;
    if(street && eye.y<35) {
      for(const car of cars) if(car.visible && eye.distanceToSquared(car.position)<46**2) {
        const {x,y,z}=car.position;
        put(moving,x,y,z,car.half*2.7,car.halfWidth*3.1,-Math.atan2(car.direction.z,car.direction.x));
      }
      for(const p of people) if(p.visible && eye.distanceToSquared(p.position)<32**2) {
        const {x,y,z}=p.position;
        put(moving,x,y,z,1.04,1.30,p.heading);
      }
    }
    const {x,y,z}=ctrl.pos;
    if(playing && ctrl.mode==='ground' && eye.distanceToSquared(ctrl.pos)<25**2)
      put(moving,x,y,z,1,1.22);
    moving.visible=moving.count>0;
    if(moving.visible)moving.instanceMatrix.needsUpdate=true;
  };
}

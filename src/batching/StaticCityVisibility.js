import * as THREE from 'three';

// Static, opaque batches only. Precompute local spheres instead of transforming
// every instance for each of the main camera and four shadow cameras. The
// multi-draw fields are specific to the vendored Three.js BatchedMesh layout.
export function prepareStaticVisibility(mesh) {
  if (mesh.material.transparent || !mesh._indirectTexture?.image?.data ||
    !mesh._multiDrawStarts || !mesh._multiDrawCounts || !mesh.getGeometryRangeAt) return;
  mesh.sortObjects=false;
  const count=mesh.instanceCount;
  const matrix=new THREE.Matrix4(), frustum=new THREE.Frustum();
  const stride=mesh.geometry.index?.array.BYTES_PER_ELEMENT || 1;
  const cells=new Map();
  for(let id=0;id<count;id++){
    const shape=mesh.getGeometryIdAt(id);
    const sphere=mesh.getBoundingSphereAt(shape,new THREE.Sphere()).applyMatrix4(mesh.getMatrixAt(id,matrix));
    const {x,y,z}=sphere.center;
    const key=[Math.floor(x/64),Math.floor(y/64),Math.floor(z/64)].join('/');
    let cell=cells.get(key);
    if(!cell){
      cell={bounds:sphere.clone(),items:[]};
      cells.set(key,cell);
    }else cell.bounds.union(sphere);
    const range=mesh.getGeometryRangeAt(shape);
    cell.items.push({id,sphere,start:range.start*stride,count:range.count});
  }
  const sectors=Array.from(cells.values());
  const previous=new THREE.Matrix4();
  const original=mesh.onBeforeRender;
  const version=mesh._matricesTexture.version;
  let valid=false;
  mesh.onBeforeRender=function(renderer,scene,camera,geometry,material,group){
    if(!this.perObjectFrustumCulled || this._matricesTexture.version!==version ||
       this.instanceCount!==count || this.sortObjects){
      valid=false;
      return original.call(this,renderer,scene,camera,geometry,material,group);
    }
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(this.matrixWorld);
    if(valid&&!this._visibilityChanged&&matrix.equals(previous)) return;
    previous.copy(matrix);
    frustum.setFromProjectionMatrix(matrix,renderer.coordinateSystem);
    const indices=this._indirectTexture.image.data;
    let size=0, changed=!valid;
    for(const sector of sectors){
      if(!frustum.intersectsSphere(sector.bounds))continue;
      for(const item of sector.items){
        if(!this.getVisibleAt(item.id)||!frustum.intersectsSphere(item.sphere))continue;
        if(!valid || indices[size]!==item.id || size>=this._multiDrawCount){
          this._multiDrawStarts[size]=item.start;
          this._multiDrawCounts[size]=item.count;
          indices[size]=item.id;
          changed=true;
        }
        size++;
      }
    }
    if(changed)this._indirectTexture.needsUpdate=true;
    this._multiDrawCount=size;
    this._visibilityChanged=false;
    valid=true;
  };
}

import * as THREE from 'three';

// Width and rake of the cab at each height, measured from the join with the
// straight carbody. The glazing and light recesses follow the same surface.
const PROFILE = [
  [-.17, 1.28, .96], [.20, 1.42, 1.27], [.65, 1.54, 1.43],
  [1.15, 1.59, 1.47], [1.57, 1.57, 1.40], [2.08, 1.53, 1.18],
  [2.60, 1.45, .90], [3.07, 1.32, .56],
];

function front(u, y, offset = 0) {
  y = THREE.MathUtils.clamp(y,PROFILE[0][0],PROFILE.at(-1)[0]);
  const upper = PROFILE.findIndex(row => row[0] >= y);
  const a = PROFILE[Math.max(0, upper-1)];
  const b = PROFILE[Math.max(0, upper)];
  const blend = a === b ? 0 : (y-a[0])/(b[0]-a[0]);
  const width = THREE.MathUtils.lerp(a[1],b[1],blend);
  const depth = THREE.MathUtils.lerp(a[2],b[2],blend);
  const shoulder = THREE.MathUtils.smoothstep(y,2.50,3.07);
  return [u*width,y-.23*shoulder*u*u,depth-.44*u*u+offset];
}

function surface(parent, material, point, columns = 28, rows = 30) {
  const position=[], uv=[], indices=[];
  for (let j=0; j<=rows; j++) for (let i=0; i<=columns; i++) {
    const u=i/columns, v=j/rows;
    position.push(...point(u*2-1,v));
    uv.push(u,v);
    if (i<columns && j<rows) {
      const n=j*(columns+1)+i;
      indices.push(n,n+1,n+columns+1,n+1,n+columns+2,n+columns+1);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  parent.add(new THREE.Mesh(geometry,material));
}

function patch(parent, material, width, bottom, top, offset) {
  surface(parent,material,(u,v)=>front(
    width(u,v)*u, THREE.MathUtils.lerp(bottom(u),top(u),v), offset,
  ));
}

function oval(parent, material, u, y, w, h, offset) {
  const shape=new THREE.CircleGeometry(1,28);
  const positions=shape.getAttribute('position');
  for (let i=0; i<positions.count; i++) {
    positions.setXYZ(i,...front(u+w*positions.getX(i),y+h*positions.getY(i),offset));
  }
  shape.computeVertexNormals();
  parent.add(new THREE.Mesh(shape,material));
}

export function buildMetroCab(parent, x, end, express, paint) {
  const {ivory,livery,gasket,glass,stainless,skirt,headlight,marker} = paint;
  const cab=new THREE.Group();
  cab.position.x=x;
  cab.rotation.y=end*Math.PI/2;
  parent.add(cab);

  patch(cab,ivory,()=>1,()=>PROFILE[0][0],()=>PROFILE.at(-1)[0],0);
  patch(cab,livery,()=>1,u=>.51+.27*u*u,()=>2.97,.008);
  patch(cab,gasket,(_,v)=>.74+.054*v,u=>.77+.22*u**4,u=>2.985-.043*u*u,.015);
  patch(cab,glass,(_,v)=>.69+.07*v,u=>1.51+.025*u*u,u=>2.53-.025*u*u,.026);

  for (const side of [-1,1]) {
    const wing=(u,y,offset=0)=>{
      const t=(1-u*side)/2, [px,py,pz]=front(side,y);
      const backWidth=1.644-.11*THREE.MathUtils.smoothstep(y,2.42,2.84);
      return [THREE.MathUtils.lerp(side*backWidth,px,t)+side*offset,
        THREE.MathUtils.lerp(y,py,t),THREE.MathUtils.lerp(-.065,pz,t)];
    };
    surface(cab,ivory,(u,v)=>wing(u,THREE.MathUtils.lerp(-.17,2.84,v)));
    surface(cab,livery,(u,v)=>wing(u,THREE.MathUtils.lerp(.78,2.45,v),.011));
    for (const [y,light] of [[1.14,headlight],[.89,marker]]) {
      oval(cab,stainless,side*.865,y,.074,.095,.023);
      oval(cab,gasket,side*.865,y,.057,.076,.031);
      oval(cab,light,side*.865,y,.037,.057,.042);
    }
  }

  surface(cab,ivory,(u,depth)=>{
    const v=1-depth;
    const [px,py,pz]=front(u,3.07);
    return [THREE.MathUtils.lerp(u*1.53,px,v),
      THREE.MathUtils.lerp(3.043-.24*u*u,py,v),THREE.MathUtils.lerp(-.067,pz,v)];
  });

  patch(cab,skirt,(_,v)=>.50+.035*v,u=>.105+.033*u*u,u=>.395-.025*u*u,.016);
  patch(cab,gasket,()=>.46,()=>.142,()=>.355,.024);
  for (const y of [.174,.224,.274,.324])
    patch(cab,stainless,()=>.45,()=>y,()=>y+.012,.033);

  const arm = new THREE.CatmullRomCurve3([
    new THREE.Vector3(...front(-.36,1.255,.047)),
    new THREE.Vector3(...front(-.16,1.415,.046)),
    new THREE.Vector3(...front(.12,1.56,.049)),
  ]);
  const blade = new THREE.CatmullRomCurve3([
    new THREE.Vector3(...front(-.15,1.53,.053)),
    new THREE.Vector3(...front(.11,1.585,.049)),
    new THREE.Vector3(...front(.34,1.635,.051)),
  ]);
  cab.add(new THREE.Mesh(new THREE.TubeGeometry(arm,9,.023,7,false),gasket));
  cab.add(new THREE.Mesh(new THREE.TubeGeometry(blade,9,.018,7,false),gasket));

  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=76;
  const context=canvas.getContext('2d');
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  patch(cab,new THREE.MeshBasicMaterial({map}),()=>.526,u=>2.678-.015*u*u,u=>2.849-.015*u*u,.027);

  let destination;
  return label => {
    const text=express?'EXPRESS':('M2    '+label.toUpperCase());
    if (text===destination) return;
    destination=text;
    context.fillStyle='#182329';
    context.fillRect(0,0,512,76);
    context.fillStyle='#ffd185';
    context.textAlign='center';
    context.textBaseline='middle';
    context.font='bold 43px monospace';
    context.fillText(text,256,40,472);
    map.needsUpdate=true;
  };
}

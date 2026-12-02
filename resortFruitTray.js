import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;

export function createResortFruitTray() {
  const parts = [];
  const color = new THREE.Color();
  function add(source, tint) {
    const geo = source.index ? source.toNonIndexed() : source;
    if (geo !== source) source.dispose();
    geo.deleteAttribute('uv');
    if (!geo.hasAttribute('normal')) geo.computeVertexNormals();
    const p = geo.attributes.position;
    const colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      if (typeof tint === 'function') tint(color, p.getX(i), p.getY(i), p.getZ(i));
      else color.setHex(tint);
      color.toArray(colors, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(geo);
  }
  function lathe(profile, segments = 36) {
    return new THREE.LatheGeometry(profile.map(([r,y]) => new THREE.Vector2(r,y)),segments);
  }
  function faces(vertices) {
    return new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(vertices.flat(),3));
  }

  // A shallow, glazed platter with a coloured rolled rim.
  add(lathe([[0,0],[.19,0],[.222,.009],[.246,.023],[.25,.034],
    [.246,.040],[.236,.037],[.22,.024],[.196,.017],[0,.017]]).scale(1,1,.78),
  (out,_x,y)=>out.setHex(y > .031 ? 0x52847d : 0xe9dbbc));

  const pineapple = [-.096, .018, -.050];
  const [px,py,pz] = pineapple;
  const skinProfile = [[0,0],[.043,.005],[.061,.026],[.067,.059],[.069,.095],
    [.064,.13],[.052,.161],[.031,.176],[0,.181]];
  add(lathe(skinProfile,36).translate(px,py,pz),0xa36b24);

  function skinRadius(y) {
    const i=skinProfile.findIndex(([,h])=>h>=y);
    const [ra,ya]=skinProfile[i-1], [rb,yb]=skinProfile[i];
    return THREE.MathUtils.lerp(ra,rb,(y-ya)/(yb-ya));
  }
  const rind = [];
  const rindColors = [];
  const rindTones=[0xc4872f,0xdd9c37,0xf2bc51,0xcd933b,0xe6a43b];
  for(let row=0;row<8;row++){
    const y=.020+row*.020,around=row<6?13:11;
    for(let i=0;i<around;i++){
      const a=TAU*(i+.5*(row%2))/around;
      const at=(angle,height,lift)=>[px+Math.cos(angle)*(skinRadius(height)+lift),py+height,
        pz+Math.sin(angle)*(skinRadius(height)+lift)];
      const spread=TAU/around*.46,h=.010;
      const corners=[at(a,y-h,.003),at(a-spread,y,.003),at(a,y+h,.003),at(a+spread,y,.003)];
      const eye=at(a+.018,y+.001,.007);
      const tone=rindTones[(row*7+i*3)%rindTones.length];
      for(let j=0;j<4;j++){
        rind.push(corners[j],corners[(j+1)%4],eye);
        rindColors.push(tone,tone,j<2?0xa67024:0xd9a047);
      }
    }
  }
  const eyeGeometry=faces(rind);
  eyeGeometry.setAttribute('color',new THREE.Float32BufferAttribute(
    rindColors.flatMap(hex=>color.setHex(hex).toArray()),3));
  eyeGeometry.computeVertexNormals();
  parts.push(eyeGeometry);

  // The crown has stiff pointed leaves, folded along their central ribs.
  for(let ring=0;ring<3;ring++){
    const count=ring===2?5:7;
    for(let i=0;i<count;i++){
      const a=TAU*(i+.39*ring)/count;
      const height=.086+ring*.038+Math.sin(i*12+ring)*.014;
      const reach=.089-ring*.024;
      const blade=[];
      let previous;
      for(let j=0;j<=5;j++){
        const t=j/5, r=.007+reach*t*t, y=py+.166+height*(t-.055*t*t);
        const w=.013*Math.sin(Math.PI*t)*(.95-.13*ring);
        const x=px+Math.cos(a)*r, z=pz+Math.sin(a)*r;
        const row=[
          [x-Math.sin(a)*w,y-.001,z+Math.cos(a)*w],
          [x+Math.cos(a)*w*.35,y+.001,z+Math.sin(a)*w*.35],
          [x+Math.sin(a)*w,y-.001,z-Math.cos(a)*w],
        ];
        if(previous)for(let k=0;k<2;k++)blade.push(previous[k],row[k],previous[k+1],previous[k+1],row[k],row[k+1]);
        previous=row;
      }
      add(faces(blade),(out,_x,y)=>out.setHex(ring===0?0x477938:0x608e42)
        .multiplyScalar(.76+.33*THREE.MathUtils.clamp((y-py-.166)/height,0,1)));
    }
  }

  const mangoA=new THREE.Color(0xefb53e),mangoB=new THREE.Color(0xbb4939);
  const mango=new THREE.SphereGeometry(1,18,12);
  add(mango.scale(.064,.046,.048).rotateY(-.48).translate(.111,.065,-.076),
    (out,x,y,z)=>out.copy(mangoA).lerp(mangoB,THREE.MathUtils.smoothstep(x-.6*(z+.076),.078,.174))
      .multiplyScalar(.93+1.5*(y-.025)));

  // Three tapered bananas, with a longitudinal curve and browned tips.
  const bananaYellow=new THREE.Color(0xf4cb44),bananaBrown=new THREE.Color(0x513b21);
  for(let i=0;i<3;i++){
    const z=.012+i*.034;
    const curve=new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-.053+i*.011,.048+i*.007,z-.023),
      new THREE.Vector3(.048+i*.012,.029,z+.056),
      new THREE.Vector3(.188-i*.013,.072+i*.007,z-.025),
    );
    const geo=new THREE.TubeGeometry(curve,14,.021,8,false);
    const p=geo.attributes.position;
    const centre=new THREE.Vector3();
    for(let j=0;j<p.count;j++){
      const t=Math.floor(j/9)/14;
      curve.getPointAt(t,centre);
      const r=.03+.97*Math.pow(Math.sin(Math.PI*t),.47);
      p.setXYZ(j,centre.x+(p.getX(j)-centre.x)*r,centre.y+(p.getY(j)-centre.y)*r,centre.z+(p.getZ(j)-centre.z)*r);
    }
    geo.computeVertexNormals();
    add(geo,(out,x)=>out.copy(bananaYellow).lerp(bananaBrown,Math.max(
      1-THREE.MathUtils.smoothstep(x,-.052+i*.011,-.030+i*.011),
      THREE.MathUtils.smoothstep(x,.177-i*.013,.190-i*.013),
    )*.88).multiplyScalar(1-i*.035));
  }

  // Half a papaya, cut side up with a shallow seed cavity.
  const papayaX=-.092,papayaZ=.098;
  const papaya=lathe([[0,0],[.026,.006],[.046,.016],[.055,.031],[.053,.038],
    [.049,.040],[.029,.036],[.022,.031],[0,.030]],24);
  add(papaya.scale(1.48,1,.70).rotateY(-.28).translate(papayaX,.017,papayaZ),
    (out,x,y,z)=>{
      const centre=Math.hypot((x-papayaX)*.69,(z-papayaZ)*1.31);
      return out.setHex(y<.052?0xe58941:centre>.046?0xf9aa54:0xf48139);
    });
  for(let i=0;i<14;i++){
    const a=i*2.39996,r=Math.sqrt((i+.5)/14);
    const g=new THREE.IcosahedronGeometry(.0040+(.0006*(i%3)),0)
      .translate(papayaX+Math.cos(a)*r*.035,.051+(i%3)*.0008,papayaZ+Math.sin(a)*r*.016);
    add(g,i%4===0?0x5d3525:0x37221c);
  }

  const geometry=mergeGeometries(parts);
  for(const geo of parts)geo.dispose();
  const material=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.72});
  return {geometry,material};
}

import * as THREE from 'three';

export function createBolMinuteDisplay() {
  const mat = (color, roughness = .62) => new THREE.MeshStandardMaterial({
    color, roughness, emissive: color, emissiveIntensity: .24,
  });
  const porcelain = mat(0xe4c49d,.39), charcoal = mat(0x303a3d,.41);
  const red = mat(0x9a4034,.41), broth = mat(0xa66c37,.34), noodles = mat(0xe6b768,.53);
  const white = mat(0xf6e2b9), yolk = mat(0xf3a830,.39), scallion = mat(0x74a054);
  const nori = mat(0x384733), pork = mat(0xa86346), fat = mat(0xd99c70), sauce = mat(0x56352c,.31);
  const steel = mat(0xa0a5a3,.36), ice = mat(0xd7b888,.28), tea = mat(0xb8753c,.34);
  const straw = mat(0xcf5745), bamboo = mat(0xb98551);
  const cube = new THREE.BoxGeometry(1,1,1);
  const sphere = new THREE.SphereGeometry(1,16,10);
  const eggHalf = new THREE.SphereGeometry(1,18,12,0,Math.PI*2,Math.PI/2,Math.PI/2);
  const disk = new THREE.CylinderGeometry(1,1,1,32);
  const lathe = points => new THREE.LatheGeometry(points.map(([r,y]) => new THREE.Vector2(r,y)),36);
  const bowl = lathe([
    [.09,0],[.103,.017],[.135,.024],[.184,.062],[.218,.108],[.23,.154],
    [.226,.166],[.215,.166],[.209,.151],[.192,.101],[.155,.054],[.096,.036],[0,.036],
  ]);
  const rim = new THREE.TorusGeometry(.221,.005,7,36).rotateX(-Math.PI/2);
  const saucer = lathe([
    [.09,0],[.115,.012],[.165,.024],[.221,.052],[.224,.066],[.215,.069],
    [.191,.051],[.137,.032],[0,.032],
  ]);
  const sauceDish = lathe([[0,0],[.048,0],[.067,.03],[.067,.044],[.060,.044],[.051,.023],[0,.023]]);
  const cup = lathe([[0,0],[.049,0],[.054,.014],[.076,.259],[.081,.268],[.081,.279],[.072,.279],[.07,.264],[0,.264]]);
  const cupBand = new THREE.CylinderGeometry(.071,.063,.09,32,1,true,-Math.PI);
  const canWrap = new THREE.CylinderGeometry(.058,.058,.176,28,1,true,-Math.PI);
  const pull = new THREE.TorusGeometry(.017,.004,6,14).rotateX(-Math.PI/2);
  const garnish = new THREE.TorusGeometry(1,.27,6,10).rotateX(-Math.PI/2);
  const dumplingDough = new THREE.MeshStandardMaterial({
    vertexColors:true, roughness:.74, emissive:0x9f7753, emissiveIntensity:.23,
  });

  function dumplingPoint(t, v) {
    const arc = Math.sin(Math.PI*t);
    const belly = Math.sin(Math.PI*v);
    return new THREE.Vector3(
      .184*(t-.5), (.006 + .064*arc**.72)*belly**.8,
      .037*(arc**.72)*Math.cos(Math.PI*v) + .043*arc,
    );
  }
  // The seam bends away from the straight base to form a crescent. Toast
  // colours follow the wrapper, including the folds at the pinched edge.
  const dumpling = new THREE.BufferGeometry();
  const positions=[], colors=[], indices=[];
  const raw = new THREE.Color(0xe4c393), browned = new THREE.Color(0xa56639);
  for (let j=0;j<=12;j++) for (let i=0;i<=24;i++) {
    const t=i/24, v=j/12;
    const point=dumplingPoint(t,v);
    point.y+=Math.sin(t*23*Math.PI)*.0026*Math.sin(Math.PI*v)**3;
    positions.push(...point);
    colors.push(...raw.clone().lerp(browned,.72*Math.sin(Math.PI*t)*Math.exp(-((v-.26)**2)*51)).toArray());
    if(i<24 && j<12) {
      const n=j*25+i;
      indices.push(n,n+1,n+25,n+1,n+26,n+25);
    }
  }
  dumpling.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  dumpling.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  dumpling.setIndex(indices);
  dumpling.computeVertexNormals();

  function label(title, sub, base, ink) {
    const canvas=document.createElement('canvas');
    canvas.width=256;
    canvas.height=128;
    const c=canvas.getContext('2d');
    c.fillStyle=base; c.fillRect(0,0,256,128);
    c.fillStyle=ink; c.fillRect(0,0,256,14); c.fillRect(0,113,256,15);
    c.strokeStyle=ink;
    c.lineWidth=2;
    for(let i=0;i<3;i++) {
      c.beginPath(); c.ellipse(128,96,24-i*5,9-i*2,0,0,2*Math.PI); c.stroke();
    }
    c.textAlign='center';
    c.font='bold 27px sans-serif'; c.fillText(title,128,49,103);
    c.font='bold 14px sans-serif'; c.fillText(sub,128,72,109);
    const map=new THREE.CanvasTexture(canvas);
    map.colorSpace=THREE.SRGBColorSpace;
    map.anisotropy=8;
    return new THREE.MeshStandardMaterial({map,emissive:0xffffff,emissiveMap:map,emissiveIntensity:.28,roughness:.48});
  }
  const drinks = [
    label('BOL MINUTE','THÉ GLACÉ','#edc882','#764832'),
    label('YUZU','SODA PÉTILLANT','#cfb853','#4c6446'),
    label('GINGEMBRE','SODA PÉTILLANT','#dcab70','#893b31'),
  ];

  function mesh(parent, geometry, material, x,y,z, sx=1,sy=1,sz=1) {
    const item=new THREE.Mesh(geometry,material);
    item.position.set(x,y,z);
    item.scale.set(sx,sy,sz);
    parent.add(item);
    return item;
  }
  function at(parent,x,y,z,yaw=0) {
    const group=new THREE.Group();
    group.position.set(x,y,z);
    group.rotation.y=yaw;
    parent.add(group);
    return group;
  }
  function cylinder(parent,material,x,y,z,r,h) {
    return mesh(parent,disk,material,x,y,z,r,h,r);
  }
  function ramen(parent,x,y,z,miso) {
    const g=at(parent,x,y,z,miso?.38:-.09);
    g.scale.setScalar(1.13);
    mesh(g,bowl,miso?red:charcoal,0,0,0);
    mesh(g,rim,porcelain,0,.160,0);
    cylinder(g,broth,0,.134,0,.197,.007);
    for(let i=0;i<16;i++) {
      const curve=new THREE.CatmullRomCurve3(Array.from({length:20},(_,j)=>{
        const t=j/19, a=i*.73+t*5.2;
        const r=.026+.126*t+Math.sin(j*.79+i)*.017;
        return new THREE.Vector3(Math.cos(a)*r,.146+Math.sin(t*25+i)*.006,Math.sin(a)*r);
      }));
      mesh(g,new THREE.TubeGeometry(curve,22,.0028,5,false),noodles,0,0,0);
    }
    for(const [i,dx] of [-.074,.003].entries()) {
      mesh(g,eggHalf,white,dx,.178,.095+i*.021,.043,.037,.057).rotation.y=-.44;
      mesh(g,sphere,yolk,dx-.003,.180,.101+i*.021,.025,.007,.031).rotation.y=-.44;
    }
    for(let i=0;i<3;i++) {
      mesh(g,sphere,pork,.100,.154+i*.004,-.051+i*.035,.066,.013,.047).rotation.y=.52;
      mesh(g,garnish,fat,.106,.166+i*.004,-.054+i*.035,.034,.014,.025).rotation.y=.52;
    }
    for(let i=0;i<13;i++) {
      const a=i*2.39, r=.02+i*.0041;
      mesh(g,garnish,scallion,-.039+Math.cos(a)*r,.151+((i%3)*.004),-.052+Math.sin(a)*r,.011,.003,.009);
    }
    for(let i=0;i<2;i++)
      mesh(g,cube,nori,-.125+i*.05,.21,-.104,.063,.133,.003).rotation.set(-.48,0,.12+i*.22);
    for(const dz of [0,.025]) mesh(g,cube,bamboo,.016,.176,.175+dz,.47,.008,.008).rotation.y=.18;
  }
  function gyozaPlate(parent,x,y,z) {
    const g=at(parent,x,y,z,.2);
    mesh(g,saucer,porcelain,0,0,0,1.22,1,.98);
    for(let i=0;i<5;i++) {
      const a=i*Math.PI*2/5;
      const piece=at(g,Math.cos(a)*.144,.043,Math.sin(a)*.114,-a+Math.PI/2);
      mesh(piece,dumpling,dumplingDough,0,0,0);
      for(let j=0;j<6;j++) {
        const t=.18+j*.127;
        const crease=new THREE.CatmullRomCurve3([.43,.49,.56,.63].map((v,k)=>{
          const point=dumplingPoint(t+k*.019,v);
          point.y+=.002;
          return point;
        }));
        mesh(piece,new THREE.TubeGeometry(crease,5,.0018,5,false),porcelain,0,0,0);
      }
    }
    mesh(g,sauceDish,charcoal,.006,.034,0);
    cylinder(g,sauce,.006,.060,0,.052,.009);
  }
  function beverage(parent,index,x,y,z) {
    const g=at(parent,x,y,z);
    if(index===0) {
      mesh(g,cup,tea,0,0,0);
      mesh(g,cupBand,drinks[0],0,.145,0);
      cylinder(g,ice,0,.271,0,.074,.009);
      for(let i=0;i<4;i++) mesh(g,cube,ice,Math.sin(i*2.4)*.042,.277,Math.cos(i*2.4)*.042,.031,.023,.023).rotation.y=i*.81;
      mesh(g,disk,straw,.023,.324,-.016,.005,.111,.005).rotation.z=-.19;
    } else {
      mesh(g,canWrap,drinks[index],0,.099,0);
      for(const h of [.009,.189]) cylinder(g,steel,0,h,0,.058,.018);
      mesh(g,pull,charcoal,0,.201,.011);
    }
  }

  return function stockBolMinute(parent,x) {
    const display=at(parent,x,0,10.77,Math.PI);
    const y=1.124;
    for(const [offset,w,d] of [[-1.59,1.39,.79],[-.03,1.34,.77],[1.55,1.30,.72]]) {
      mesh(display,cube,charcoal,offset,y+.018,.53,w,.036,d);
      mesh(display,cube,bamboo,offset,y+.017,.53+d/2+.009,w,.034,.017);
    }
    ramen(display,-1.89,y+.037,.58,false);
    ramen(display,-1.28,y+.037,.63,true);
    gyozaPlate(display,-.27,y+.037,.62);
    gyozaPlate(display,.37,y+.037,.50);
    beverage(display,0,1.20,y+.037,.62);
    beverage(display,1,1.44,y+.037,.68);
    beverage(display,2,1.64,y+.037,.63);
    beverage(display,0,1.88,y+.037,.58);

    // Prep counter, cookware and a row of chilled cans behind the tasting display.
    mesh(display,cube,charcoal,-1.35,.49,-.80,2.77,.98,.44);
    mesh(display,cube,steel,-1.35,1.015,-.80,2.85,.07,.53);
    for(const dx of [-2.13,-1.60]) {
      cylinder(display,steel,dx,1.184,-.80,.167,.265);
      cylinder(display,charcoal,dx,1.322,-.80,.169,.028);
      cylinder(display,steel,dx,1.34,-.80,.151,.016);
      mesh(display,cube,charcoal,dx,1.366,-.80,.095,.044,.026);
      for(const side of [-1,1]) mesh(display,cube,charcoal,dx+side*.193,1.267,-.80,.082,.027,.059);
    }
    for(let j=0;j<5;j++) mesh(display,bowl,porcelain,-.87,1.056+j*.038,-.80,.78,.85,.78);
    for(const sy of [1.08,1.48]) {
      mesh(display,cube,charcoal,1.59,sy-.025,-.83,1.91,.05,.41);
      for(let i=0;i<8;i++) beverage(display,i<4?1:2,.91+i*.195,sy,-.76);
    }
  };
}

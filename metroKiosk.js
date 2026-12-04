import * as THREE from 'three';

const papers = [
  { title: 'LE JOURNAL', type: 'paper', story: 'La ville à toute vitesse', base: '#eae2cc', accent: '#923937' },
  { title: 'LA TRIBUNE', type: 'paper', story: 'Le retour des marchés', scene: 'market', base: '#e6d9bb', accent: '#285e63' },
  { title: 'HORIZONS', type: 'travel', story: 'Les Alpes en train', base: '#8bb0ba', accent: '#d6a659' },
  { title: 'STUDIO', type: 'art', story: 'Les couleurs de la nuit', base: '#dfcfad', accent: '#a94b38' },
  { title: 'PIXEL', type: 'city', story: 'Mégapoles de demain', base: '#203c55', accent: '#efac77' },
  { title: 'LE WEEK-END', type: 'paper', story: 'À deux pas de chez vous', scene: 'market', base: '#efdfc3', accent: '#567244' },
];

const drinks = [
  { title: 'SOURCE', story: 'EAU MINÉRALE', base: '#c6e8ed', accent: '#236e9a', color: 0x92bbc6 },
  { title: 'INFUSÉ', story: 'THÉ PÊCHE', base: '#fadd9d', accent: '#8b452a', color: 0x9b622f },
  { title: 'CITRON', story: 'LIMONADE', base: '#e7daa0', accent: '#678745', color: 0x7d9c50 },
  { title: 'ORANGE', story: 'SODA PÉTILLANT', base: '#e1934f', accent: '#983f2c', color: 0xe1934f },
  { title: 'COLA', story: 'RECETTE ORIGINALE', base: '#c85851', accent: '#753536', color: 0xc85851 },
  { title: 'TONIC', story: 'EAU GAZEUSE', base: '#d5ddd8', accent: '#3e706d', color: 0xd5ddd8 },
];

const grocery = [
  { title: 'CHIPS', story: 'SEL MARIN', base: '#e5bc69', accent: '#7c482a', product: 'chips' },
  { title: 'CHIPS', story: 'PAPRIKA', base: '#c96959', accent: '#803730', product: 'chips' },
  { title: 'SABLÉS', story: 'BISCUITS AU BEURRE', base: '#eccf9e', accent: '#966349', product: 'biscuit' },
  { title: 'CAFÉ', story: 'TORRÉFIÉ', base: '#684942', accent: '#b7936b', product: 'coffee' },
  { title: 'TOMATES', story: 'ENTIÈRES PELÉES', base: '#ddcfa9', accent: '#913a38', product: 'tomato' },
  { title: 'ABRICOT', story: 'CONFITURE', base: '#eed5a6', accent: '#924c33', product: 'jam' },
];

const headings = ['PRESSE', 'BOISSONS', 'ÉPICERIE'];
const prices = ['1,50 €', '1,90 €', '2,40 €', '3,10 €'];
const boxGeometry = new THREE.BoxGeometry(1,1,1);
const plane = new THREE.PlaneGeometry(1,1);

function ellipse(c, x,y,rx,ry,angle,color) {
  c.fillStyle=color;
  c.beginPath();
  c.ellipse(x,y,rx,ry,angle,0,Math.PI*2);
  c.fill();
}

function cover(c, item) {
  const {title, type, story, base, accent}=item;
  c.fillStyle=base;
  c.fillRect(0,0,256,320);
  if (type==='paper') {
    c.fillStyle=accent;
    c.font='bold 41px Georgia, serif';
    c.fillText(title,12,56,231);
    c.fillRect(12,65,231,3);
    c.fillStyle='#414040';
    c.font='13px Georgia, serif';
    c.fillText('MÉGAPOLIS   •   ÉDITION DU MATIN',13,86,227);
    c.font='bold 21px Georgia, serif';
    c.fillText(story,13,116,230);
  } else {
    c.fillStyle=type==='art'?'#3a3434':'#f9efd8';
    c.font='bold 45px sans-serif';
    c.fillText(title,12,53,232);
    c.font='bold 16px sans-serif';
    c.fillText(story,13,81,230);
  }

  c.save();
  const top=type==='paper'?131:99, bottom=type==='paper'?222:320;
  c.beginPath();
  c.rect(type==='paper'?12:0,top,type==='paper'?232:256,bottom-top);
  c.clip();
  const sky=c.createLinearGradient(0,top,0,bottom);
  sky.addColorStop(0,type==='city'?'#345677':'#8ba4a7');
  sky.addColorStop(1,type==='city'?'#df946a':'#d7c09c');
  c.fillStyle=sky;
  c.fillRect(0,top,256,bottom-top);
  ellipse(c,179,top+36,23,23,0,'#eabb82');
  c.fillStyle=type==='city'?'#1f2942':'#456566';
  if (type==='travel') {
    for (const [x,y,w] of [[35,183,120],[114,158,142],[208,200,119]]) {
      c.beginPath();
      c.moveTo(x,y);
      c.lineTo(x-w,320);
      c.lineTo(x+w,320);
      c.fill();
      c.fillStyle='#e3e1cf';
      c.beginPath();
      c.moveTo(x,y);
      c.lineTo(x-25,y+36);
      c.lineTo(x+31,y+40);
      c.fill();
      c.fillStyle='#456566';
    }
    ellipse(c,133,305,124,29,-.10,'#7faaa2');
  } else if (type==='art') {
    c.fillStyle='#d5b882';
    c.fillRect(0,99,256,221);
    ellipse(c,147,214,129,64,-.51,accent);
    ellipse(c,85,200,61,72,.19,'#385a59');
    ellipse(c,164,258,64,26,-.53,'#262e3c');
  } else if (item.scene==='market') {
    for(let i=0;i<4;i++) {
      const x=10+i*67, y=top+39+(i%2)*10;
      c.fillStyle=i%2?'#728887':'#b77e58';
      c.fillRect(x,y,52,10);
      c.fillStyle='#776754';
      c.fillRect(x+5,y+10,4,50);
      c.fillRect(x+43,y+10,4,50);
      c.fillRect(x,y+39,52,8);
      for(let j=0;j<5;j++) ellipse(c,x+9+j*9,y+36,5,5,0,j%2?'#88a16a':'#cfa56d');
    }
  } else {
    for (let i=0;i<16;i++) {
      const x=i*17, y=top+32+((i*41)%80);
      c.fillStyle=i%3===0?'#344252':'#46585d';
      c.fillRect(x,y,13,bottom-y);
      c.fillStyle='#d8b27f';
      for (let j=y+9;j<bottom;j+=11) c.fillRect(x+4,j,3,3);
    }
  }
  c.restore();

  if (type==='paper') {
    c.fillStyle='#777269';
    for (let row=0; row<9; row++)
      for (let col=0; col<3; col++)
        c.fillRect(13+col*78,238+row*7,62-((row+col*3)*11)%23,2);
  }
  c.fillStyle=type==='paper'?'#ece7d9':'#f4eedc';
  c.fillRect(208,290,35,20);
  c.fillStyle='#494749';
  for(let i=0;i<11;i++) c.fillRect(211+i*2.7,293,1+i%2,13);
}

function packageLabel(c, item, wrapped) {
  const {title,story,base,accent,product}=item;
  c.fillStyle=base;
  c.fillRect(0,0,256,320);
  c.fillStyle=accent;
  c.fillRect(0,0,256,23);
  c.fillRect(0,246,256,74);
  const maxWidth=product==='chips'?87:wrapped?113:226;
  c.textAlign='center';
  c.fillStyle=accent;
  c.font='bold 35px sans-serif';
  c.fillText(title,128,105,maxWidth);
  c.font='bold 15px sans-serif';
  c.fillText(story,128,131,maxWidth);
  if (product==='biscuit' || product==='chips') {
    ellipse(c,117,185,44,28,-.45,'#ad7039');
    ellipse(c,133,191,40,28,.26,'#d7a353');
    for(let i=0;i<8;i++) ellipse(c,110+(i%4)*12,182+Math.floor(i/4)*13,3,2,i,'#9b6331');
  } else if (product==='tomato' || product==='jam') {
    ellipse(c,113,187,27,24,.29,product==='tomato'?'#b34c37':'#dc8c38');
    ellipse(c,144,191,24,24,-.41,product==='tomato'?'#cb593a':'#de9d4a');
    ellipse(c,126,163,15,5,-.35,'#527551');
  } else if (product==='coffee') {
    for (const [x,y,angle] of [[109,192,.65],[134,179,-.5],[150,202,-.79]]) {
      ellipse(c,x,y,15,9,angle,'#332c29');
      ellipse(c,x,y,11,1.3,angle,'#9d7151');
    }
  } else if (title==='SOURCE' || title==='TONIC') {
    c.strokeStyle=accent;
    c.lineWidth=7;
    for(const y of [177,190,203]) {
      c.beginPath();
      c.moveTo(91,y+6);
      c.bezierCurveTo(109,y-15,142,y+19,165,y);
      c.stroke();
    }
  } else if (title==='INFUSÉ') {
    ellipse(c,124,193,23,25,-.15,'#cb8239');
    ellipse(c,139,172,18,8,-.52,'#667750');
  } else if (title==='COLA') {
    c.fillStyle='#e7a68b';
    c.beginPath();
    c.moveTo(86,212);
    c.bezierCurveTo(114,156,135,212,176,166);
    c.bezierCurveTo(159,222,119,182,89,225);
    c.fill();
  } else {
    ellipse(c,128,193,28,29,0,accent);
    ellipse(c,128,193,23,24,0,'#e1ba64');
    c.strokeStyle=base;
    c.lineWidth=2;
    for(let i=0;i<8;i++) {
      const angle=Math.PI*i/4;
      c.beginPath();
      c.moveTo(128,193);
      c.lineTo(128+Math.cos(angle)*23,193+Math.sin(angle)*23);
      c.stroke();
    }
  }
  c.fillStyle='#f6ead1';
  c.font='17px sans-serif';
  c.fillText(product?'ÉPICERIE DU QUARTIER':'BOISSON RAFRAÎCHISSANTE',128,286,maxWidth);
  c.textAlign='start';
}

function createPrintAtlas() {
  const items = [
    ...papers.map(item => c => cover(c,item)),
    ...drinks.map(item => c => packageLabel(c,item,true)),
    ...grocery.map(item => c => packageLabel(c,item,['chips','jam','tomato'].includes(item.product))),
    ...headings.map(title => c => {
      c.fillStyle='#243b40'; c.fillRect(0,0,256,320);
      c.fillStyle='#e6e5d7'; c.font='bold 139px sans-serif'; c.fillText(title,26,207,204);
    }),
    ...prices.map(price => c => {
      c.fillStyle='#e6ddc9'; c.fillRect(0,0,256,320);
      c.fillStyle='#44423d'; c.font='bold 100px sans-serif'; c.fillText(price,23,196,211);
    }),
  ];
  const width=256, height=320, pitchX=260, pitchY=324, columns=5;
  const canvas=document.createElement('canvas');
  canvas.width=columns*pitchX;
  canvas.height=Math.ceil(items.length/columns)*pitchY;
  const c=canvas.getContext('2d');
  for (const [i,paint] of items.entries()) {
    c.save();
    c.translate(i%columns*pitchX+2,Math.floor(i/columns)*pitchY+2);
    paint(c);
    c.restore();
  }
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=8;
  const printed=new THREE.MeshStandardMaterial({
    map, emissive:0xffffff, emissiveMap:map, emissiveIntensity:.37, roughness:.74,
  });
  const foil=printed.clone();
  foil.roughness=.39;
  foil.metalness=.16;
  const remapped=new Map();

  function geometryFor(geometry,index) {
    const key=`${geometry.uuid}/${index}`;
    if (remapped.has(key)) return remapped.get(key);
    const copy=geometry.clone(), uv=copy.getAttribute('uv');
    const x=(index%columns)*pitchX+3, y=Math.floor(index/columns)*pitchY+3;
    for(let i=0;i<uv.count;i++)
      uv.setXY(i,(x+uv.getX(i)*(width-2))/canvas.width,1-(y+(1-uv.getY(i))*(height-2))/canvas.height);
    remapped.set(key,copy);
    return copy;
  }
  return {geometryFor,printed,foil};
}

function shapedBottle(radius,height) {
  return new THREE.LatheGeometry([
    [0,0],[.84*radius,0],[radius,.028*height],[radius,.16*height],
    [.95*radius,.19*height],[radius,.23*height],[radius,.66*height],
    [.92*radius,.73*height],[.69*radius,.81*height],[.46*radius,.88*height],
    [.46*radius,.95*height],[0,.95*height],
  ].map(p => new THREE.Vector2(...p)),16);
}

// The pouch is sealed flat at each end and inflated in the middle.
function pouch() {
  const rings=[
    [0,.151,.009],[.025,.155,.012],[.051,.149,.015],[.088,.143,.034],
    [.19,.14,.044],[.29,.138,.04],[.365,.143,.023],[.385,.151,.014],
    [.405,.151,.008],
  ];
  const sides=24, vertices=[], uv=[], indices=[];
  for(const [row,[y,w,d]] of rings.entries()) {
    for(let i=0;i<=sides;i++) {
      const angle=Math.PI*(i/sides*2-1);
      const sin=Math.sin(angle), cos=Math.cos(angle);
      vertices.push(w*sin,y,d*cos);
      uv.push(i/sides,y/.405);
      const a=row*(sides+1)+i;
      if(row<rings.length-1 && i<sides) indices.push(a,a+1,a+sides+1,a+1,a+sides+2,a+sides+1);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createKioskStock() {
  const atlas=createPrintAtlas();
  const material=(color,roughness=.63) => new THREE.MeshStandardMaterial({
    color, roughness, emissive:color, emissiveIntensity:.17,
  });
  const page=material(0xdacdb2), edge=material(0xa6a19a);
  const walnut=material(0x714f3d), oak=material(0xb79270);
  const fridge=material(0x344751), shelf=material(0x667783);
  const steel=new THREE.MeshStandardMaterial({
    color:0xb8bbba,metalness:.34,roughness:.36,emissive:0x9c9b95,emissiveIntensity:.18,
  });
  const cold=material(0xc9dce1), dark=material(0x2c363c);
  const led = new THREE.MeshBasicMaterial({color:0xcadfe0});
  const bottleMaterials=drinks.slice(0,3).map(item=>material(item.color,.28));
  const capMaterials=[cold,material(0xb36736),material(0x6a7645)];
  const bottleBody=shapedBottle(.065,.35);
  const bottleBand=new THREE.CylinderGeometry(.0658,.0658,.126,18,1,true,-Math.PI);
  const bottleCap=new THREE.CylinderGeometry(.036,.039,.037,20);
  const canWrap=new THREE.CylinderGeometry(.065,.065,.185,20,1,true,-Math.PI);
  const canTop=new THREE.CylinderGeometry(.059,.063,.021,20);
  const canBase=new THREE.CylinderGeometry(.065,.058,.018,20);
  const pull=new THREE.TorusGeometry(.015,.003,6,12).rotateX(-Math.PI/2);
  const tinWrap=new THREE.CylinderGeometry(.092,.092,.183,20,1,true,-Math.PI);
  const tinRim=new THREE.CylinderGeometry(.095,.095,.014,20);
  const jamBody=shapedBottle(.088,.248);
  const jamLabel=new THREE.CylinderGeometry(.089,.089,.092,20,1,true,-Math.PI);
  const jamCap=new THREE.CylinderGeometry(.076,.077,.034,20);
  const bag=pouch();
  const boxMats=grocery.slice(2,4).map(item=>material(item.base,.78));
  const bottleLabels=papers.length, groceryLabels=bottleLabels+drinks.length;
  const headerLabels=groceryLabels+grocery.length, priceLabels=headerLabels+headings.length;

  function mesh(parent,geometry,mat,x,y,z) {
    const object=new THREE.Mesh(geometry,mat);
    object.position.set(x,y,z);
    parent.add(object);
    return object;
  }
  function block(parent,x,y,z,w,h,d,mat) {
    const object=mesh(parent,boxGeometry,mat,x,y,z);
    object.scale.set(w,h,d);
    return object;
  }
  function print(parent,index,x,y,z,w,h) {
    const sheet=mesh(parent,atlas.geometryFor(plane,index),atlas.printed,x,y,z);
    sheet.scale.set(w,h,1);
    return sheet;
  }
  function publication(parent,index,x,y,z,w,h,tilt,turn=0) {
    const bundle=new THREE.Group();
    bundle.position.set(x,y,z);
    bundle.rotation.set(tilt,turn,0);
    parent.add(bundle);
    const thickness=papers[index].type==='paper'?.027:.019;
    block(bundle,0,0,-.008,w,h,thickness,page);
    block(bundle,0,-h/2+.006,.0005,w*.976,.003,thickness,edge);
    print(bundle,index,0,0,thickness*.5-.0065,w,h);
  }
  function bottle(parent,index,x,y,z) {
    mesh(parent,bottleBody,bottleMaterials[index],x,y,z);
    mesh(parent,atlas.geometryFor(bottleBand,bottleLabels+index),atlas.foil,x,y+.151,z);
    mesh(parent,bottleCap,capMaterials[index],x,y+.334,z);
  }
  function can(parent,index,x,y,z) {
    mesh(parent,atlas.geometryFor(canWrap,bottleLabels+index),atlas.foil,x,y+.104,z);
    mesh(parent,canBase,steel,x,y+.010,z);
    mesh(parent,canTop,steel,x,y+.201,z);
    mesh(parent,pull,edge,x,y+.213,z+.01);
  }
  function bagOfChips(parent,index,x,y,z,yaw) {
    mesh(parent,atlas.geometryFor(bag,groceryLabels+index),atlas.foil,x,y,z).rotation.y=yaw;
  }
  function carton(parent,index,x,y,z,short=false) {
    const [w,h,d]=short?[.221,.269,.092]:[.244,.328,.113];
    block(parent,x,y+h/2,z,w,h,d,boxMats[index-2]);
    block(parent,x,y+h-.014,z+d/2+.002,w*.96,.015,.006,edge);
    print(parent,groceryLabels+index,x,y+h/2,z+d/2+.001,w,h);
  }
  function jar(parent,index,x,y,z) {
    if(index===4) {
      mesh(parent,atlas.geometryFor(tinWrap,groceryLabels+index),atlas.foil,x,y+.10,z);
      mesh(parent,tinRim,steel,x,y+.199,z);
      mesh(parent,tinRim,steel,x,y+.009,z);
    } else {
      mesh(parent,jamBody,bottleMaterials[1],x,y,z);
      mesh(parent,atlas.geometryFor(jamLabel,groceryLabels+index),atlas.printed,x,y+.108,z);
      mesh(parent,jamCap,capMaterials[1],x,y+.228,z);
    }
  }

  return function stockKiosk(parent,x) {
    const display=new THREE.Group();
    display.position.set(x,0,11.91);
    display.rotation.y=Math.PI;
    parent.add(display);

    for(const [i,center] of [-2.08,0,2.08].entries()) {
      const chilled=i===1, backing=chilled?fridge:walnut;
      block(display,center,1.45,.12,1.99,2.17,.145,backing);
      for(const side of [-1,1]) block(display,center+side*.985,1.45,.37,.056,2.17,.48,backing);
      block(display,center,2.40,.41,1.99,.23,.48,backing);
      print(display,headerLabels+i,center,2.408,.655,1.22,.164);
      if(chilled) block(display,center,2.28,.47,1.83,.028,.08,led);
    }

    for(const [row,y] of [.97,1.40,1.85].entries()) {
      block(display,-2.08,y-.031,.44,1.93,.055,.51,oak);
      block(display,-2.08,y+.022,.694,1.93,.058,.035,walnut);
      const ids=[[5,3],[2,4,3],[0,1]][row];
      for(const [i,index] of ids.entries()) {
        const news=papers[index].type==='paper';
        const h=row===2?.435:news?.390:.370;
        const w=news?.475:.333;
        const px=-2.08+(i-(ids.length-1)/2)*(ids.length===3?.538:.85);
        publication(display,index,px,y+h*.49,.605,w,h,-.14,i===0?-.055:.09);
      }
    }

    for(const [row,y] of [1.081,1.511,1.941].entries()) {
      block(display,0,y-.029,.438,1.94,.054,.51,shelf);
      block(display,0,y-.035,.701,1.95,.067,.027,fridge);
      for(const [i,dx] of [-.67,-.23,.23,.67].entries())
        print(display,priceLabels+((i+row)%prices.length),dx,y-.03,.716,.178,.050);
      for(let i=0;i<11;i++) {
        const px=-.831+i*.165;
        const kind=Math.floor(i*3/11);
        if(row===1) can(display,kind+3,px,y,.59);
        else bottle(display,(kind+(row===2?0:1))%3,px,y,.60);
        if(i%3!==1) {
          if(row===1) can(display,kind+3,px+.017,y,.417);
          else bottle(display,(kind+(row===2?0:1))%3,px+.017,y,.417);
        }
      }
    }

    for(const [row,y] of [1.081,1.501,1.911].entries()) {
      block(display,2.08,y-.029,.436,1.93,.052,.51,oak);
      block(display,2.08,y-.032,.698,1.94,.060,.034,walnut);
      for(const [i,dx] of [-.64,.01,.64].entries())
        print(display,priceLabels+(i+1),2.08+dx,y-.027,.716,.176,.048);
      for(let i=0;i<6;i++) {
        const px=1.288+i*.313;
        if(row===2) bagOfChips(display,i<3?0:1,px,y,.56,(i-2.5)*.045);
        if(row===1) carton(display,i<3?2:3,px,y,.587,i>=3);
        if(row===0) jar(display,i<3?4:5,px,y,.59);
      }
    }

    // Folded copies and a few individual products at the front of the till.
    for(let i=0;i<4;i++) publication(display,0,-1.34,1.137+i*.024,1.98,.49,.385,-Math.PI/2,-.08);
    publication(display,2,-.64,1.152,2.025,.365,.466,-Math.PI/2,.13);
    publication(display,3,-.25,1.156,1.936,.326,.398,-Math.PI/2,-.17);
    bottle(display,0,.36,1.125,1.92);
    bottle(display,1,.544,1.125,1.87);
    can(display,3,.735,1.125,1.97);
    jar(display,5,1.11,1.125,1.87);
    bagOfChips(display,0,1.425,1.125,1.84,.12);
    block(display,2.05,1.155,1.91,.37,.06,.29,dark);
    block(display,2.05,1.257,1.89,.30,.156,.104,fridge).rotation.x=.34;
    block(display,2.05,1.264,1.947,.256,.090,.006,cold).rotation.x=.34;
  };
}

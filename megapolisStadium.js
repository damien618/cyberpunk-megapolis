import * as THREE from 'three';
import { createFootball } from './stadiumFootball.js';
import { createSpectators } from './stadiumSpectators.js';
import { createStadiumAudio } from './stadiumAudio.js';
import { stadiumFinishes } from './stadiumMaterials.js';

export const STADIUM = { x: -78, z: 169 };

// Local Z runs from goal to goal. Every ring shares the same two bend centres.
const STRAIGHT = 29;
const INFIELD = 29;
const LANE = 1;
const LANES = 8;
const FRONT = 41;
const ROWS = 24;
const TREAD = .69;
const RISE = .37;
const STAIR_PACE = 1.65;
const STAIR_APPROACH = 1.2;
const GATE_WIDTH = 2;
const BACK = FRONT + ROWS * TREAD;
const SHELL = 59;
const ROOF = 17;
const PI = Math.PI;
const ARC_STEPS = 80;
const SIDE_STEPS = 40;
const HALF = ARC_STEPS + SIDE_STEPS;
const COUNT = HALF * 2;

// Clockwise from the north goal, with uniform spacing on each straight.
function section(index) {
  const i = index % HALF;
  const sign = index < HALF ? 1 : -1;
  if (i >= ARC_STEPS / 2 && i < ARC_STEPS / 2 + SIDE_STEPS) {
    const t = (i - ARC_STEPS / 2) / SIDE_STEPS;
    return { nx: sign, nz: 0, z: sign * STRAIGHT * (2*t - 1) };
  }
  const angle = (i < ARC_STEPS / 2 ? i : i - SIDE_STEPS) * PI / ARC_STEPS;
  return { nx: sign * Math.sin(angle), nz: -sign * Math.cos(angle), z: sign * (i < ARC_STEPS / 2 ? -STRAIGHT : STRAIGHT) };
}

function point(s, radius, y) {
  return [s.nx * radius, y, s.z + s.nz * radius];
}

function canvasMap(width, height, draw, anisotropy) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;
  return map;
}

function wayfindingMaterials(anisotropy) {
  function sign(label,subtitle,background,border) {
    const map = canvasMap(1024,224,(ctx,w,h)=>{
      ctx.fillStyle = border;
      ctx.fillRect(0,0,w,h);
      ctx.fillStyle = background;
      ctx.fillRect(9,9,w-18,h-18);
      ctx.strokeStyle = border;
      ctx.lineWidth = 5;
      ctx.strokeRect(26,37,145,150);
      ctx.fillStyle = '#f2fff9';
      ctx.beginPath();
      ctx.moveTo(85,62); ctx.lineTo(112,62); ctx.lineTo(112,111);
      ctx.lineTo(144,111); ctx.lineTo(98,159); ctx.lineTo(52,111);
      ctx.lineTo(85,111); ctx.closePath(); ctx.fill();
      ctx.font = '900 102px Arial';
      ctx.fillText(label,215,119);
      ctx.font = '700 37px Arial';
      ctx.fillStyle = border;
      ctx.fillText(subtitle,220,172);
    },anisotropy);
    return new THREE.MeshBasicMaterial({map});
  }
  const floorArrow = canvasMap(128,192,(ctx,w,h)=>{
    ctx.fillStyle = '#09714e';
    ctx.beginPath();
    ctx.roundRect(5,5,w-10,h-10,15);
    ctx.fill();
    ctx.strokeStyle = '#82e8b2';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#edfff4';
    ctx.beginPath();
    ctx.moveTo(64,20); ctx.lineTo(102,68); ctx.lineTo(79,68);
    ctx.lineTo(79,120); ctx.lineTo(49,120); ctx.lineTo(49,68);
    ctx.lineTo(26,68); ctx.closePath(); ctx.fill();
    ctx.font = '900 24px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('SORTIE',64,157);
  },anisotropy);
  return {
    exit:sign('SORTIE','VERS LA RUE','#075b42','#95efbb'),
    entry:sign('ENTRÉE','PISTE ET TRIBUNES','#123951','#a3e6fb'),
    arrow:new THREE.MeshBasicMaterial({
      map:floorArrow,alphaTest:.5,polygonOffset:true,polygonOffsetFactor:-2,
    }),
  };
}

function paintGround(ctx, width, height) {
  ctx.translate(width/2, height/2);
  ctx.scale(width/(2*FRONT), height/(2*(FRONT+STRAIGHT)));
  function oval(radius, fill) {
    ctx.beginPath();
    ctx.arc(0, -STRAIGHT, radius, PI, 2*PI);
    ctx.arc(0, STRAIGHT, radius, 0, PI);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function line(x, z, endX, endZ) {
    ctx.beginPath();
    ctx.moveTo(x,z);
    ctx.lineTo(endX,endZ);
    ctx.stroke();
  }
  function arc(x, z, r, start=0, end=2*PI) {
    ctx.beginPath();
    ctx.arc(x,z,r,start,end);
    ctx.stroke();
  }
  ctx.fillStyle = '#74818b';
  ctx.fillRect(-42,-75,84,150);
  ctx.strokeStyle = '#fcf3dd';
  ctx.lineWidth = .068;
  oval(INFIELD+LANES*LANE+.8,'#983831');
  for (let i=LANES; i>=0; i--) {
    oval(INFIELD+i*LANE, i===0 ? '#31704a' : i%2 ? '#ad402f' : '#b44634');
    ctx.stroke();
  }
  // Staggered starts and lane numbers, on opposite straights.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold .77px Arial';
  ctx.fillStyle = '#fff9e7';
  for (let side=0; side<2; side++) {
    for (let i=0; i<LANES; i++) {
      const x = INFIELD+i*LANE;
      const z = -29+i*2.95;
      ctx.lineWidth = .11;
      line(x,z,x+LANE,z);
      ctx.fillText(String(i+1),x+LANE/2,z+1);
      ctx.lineWidth = .075;
      for (let mark=-25; mark<=25; mark+=5) line(x,mark,x+.2,mark);
      ctx.fillText(String(i+1),x+LANE/2,28);
    }
    ctx.lineWidth = .15;
    line(INFIELD,29,INFIELD+LANES*LANE,29);
    ctx.rotate(PI);
  }

  // Striped turf with goal boxes, penalty arcs and the corner quadrants.
  ctx.save();
  oval(INFIELD-.07,'#31704a');
  ctx.clip();
  for (let i=0; i<18; i++) {
    ctx.fillStyle = i%2 ? '#438d47' : '#509d50';
    ctx.fillRect(-27.5,-45+i*5,55,5.01);
  }
  ctx.restore();
  ctx.lineWidth = .14;
  ctx.strokeStyle = '#f8ffed';
  ctx.fillStyle = '#f8ffed';
  ctx.strokeRect(-26,-41,52,82);
  line(-26,0,26,0);
  arc(0,0,7.2);
  for (const z of [-32.4,0,32.4]) {
    ctx.beginPath();
    ctx.arc(0,z,.19,0,PI*2);
    ctx.fill();
  }
  for (let end=0; end<2; end++) {
    ctx.strokeRect(-15.7,-41,31.4,12.9);
    ctx.strokeRect(-7.2,-41,14.4,4.3);
    const angle = Math.asin(4.3/7.2);
    arc(0,-32.4,7.2,angle,PI-angle);
    arc(-26,-41,.95,0,PI/2);
    arc(26,-41,.95,PI/2,PI);
    ctx.rotate(PI);
  }

}

function paintBoard(ctx,w,h,match) {
  const gradient = ctx.createLinearGradient(0,0,w,h);
  gradient.addColorStop(0,'#103c94');
  gradient.addColorStop(.55,'#081334');
  gradient.addColorStop(1,'#2c2875');
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,w,h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#aeefff';
  ctx.font = 'bold 29px Arial';
  ctx.fillText('M E G A P O L I S    •    A R E N A',w/2,51);
  ctx.fillStyle = 'white';
  ctx.font = 'bold 126px Arial';
  ctx.fillText(match.score.join('   –   '),w/2,190);
  for (const side of [-1,1]) {
    const x = w/2+side*340;
    ctx.fillStyle = side<0 ? '#edf6ff' : '#ff3546';
    ctx.beginPath();
    ctx.moveTo(x-58,83); ctx.lineTo(x+58,83); ctx.lineTo(x+48,145);
    ctx.lineTo(x,181); ctx.lineTo(x-48,145); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#0c2663';
    ctx.font = '900 68px Arial';
    ctx.fillText(side<0?'M':'V',x,148);
  }
  ctx.fillStyle = '#ffcf75';
  ctx.font = 'bold 34px monospace';
  const minute = Math.floor(match.time/60);
  const second = Math.floor(match.time%60);
  const clock = [minute,second].map(n=>String(n).padStart(2,'0')).join(':');
  ctx.fillText(match.cheer>0 ? 'GOAL!' : clock,w/2,237);
}

// Build each architectural finish as a single indexed mesh. Profiles run
// radially from [radius, elevation] to the next pair around the bowl.
function surface() {
  const positions = [], indices = [], uv = [];
  function quad(a,b,c,d,u0=0,u1=1,v0=0,v1=1) {
    const i = positions.length/3;
    positions.push(...a,...b,...c,...d);
    indices.push(i,i+1,i+2,i,i+2,i+3);
    uv.push(u0,v0,u1,v0,u1,v1,u0,v1);
  }
  function geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }
  return { quad, geometry };
}

export async function buildStadium(world, streetY, anisotropy, bw, camera, renderer) {
  const base = streetY+.075;
  const root = new THREE.Group();
  root.name = 'Megapolis Arena';
  root.position.set(STADIUM.x,base,STADIUM.z);
  world.add(root);
  const walls = [];
  const lights = [];
  const details = new THREE.Group();
  root.add(details);
  function mesh(name,geo,material,parent=root) {
    const obj = new THREE.Mesh(geo,material);
    obj.name = name;
    parent.add(obj);
    return obj;
  }
  const finish = (color, options={}) => new THREE.MeshStandardMaterial({
    color, roughness:.76, side:THREE.DoubleSide, ...options,
  });
  const tiles = stadiumFinishes(anisotropy);
  const concrete = finish(0x959b9e,{
    ...tiles.concrete,normalScale:new THREE.Vector2(.49,.49),roughness:.89,
  });
  const aisleStone = concrete.clone();
  aisleStone.color.setHex(0x848786);
  const pavers = finish(0x8c979d,{...tiles.paving,roughness:.86});
  const nosing = finish(0x667380,{metalness:.61,roughness:.46});
  const obsidian = finish(0x162337);
  const silver = finish(0xc4d2df,{metalness:.46,roughness:.35});
  const white = finish(0xf7fafc);
  const gold = finish(0xffb442,{emissive:0xff9321});
  const blue = finish(0x135bd3,{emissive:0x1167fc});
  const lamp = finish(0xeefbff,{emissive:0xcceeff});
  const playingMap = canvasMap(2048,4096,paintGround,anisotropy);
  const fieldMaterials = [
    tiles.playingSurface(playingMap,tiles.grass,.55),
    tiles.playingSurface(playingMap,tiles.rubber,.85),
  ];
  const turf = surface(), track = surface(), apron = surface();
  const drain = surface(), stepEdges = surface(), stepGrooves = surface();
  const sections = Array.from({length:COUNT},(_,i)=>section(i));
  const deck = surface(), aisle = surface(), fascia = surface(), skin = surface();
  const trim = surface(), lighting = surface(), glass = surface(), shell = surface();
  const tunnel = surface(), passageFloor = surface(), lining = surface(), amber = surface();
  const lounges = surface(), banners = surface(), ribs = surface();
  // At most five seats fit in a segment of the uppermost row.
  const seatsData = new Float32Array(COUNT*ROWS*5*16);
  const colors = new Float32Array(COUNT*ROWS*5*3);
  let count = 0;
  const seatPalette = [0x0945a9,0x155ec9,0x1d71cf,0x0c3688,0xe1edff].map(c=>new THREE.Color(c));
  const dummy = new THREE.Object3D();
  let perimeterDistance = 0;

  for (let i=0; i<COUNT; i++) {
    const a = sections[i], b = sections[(i+1)%COUNT];
    const sector = i%(HALF/2);
    const gate = sector<GATE_WIDTH || sector>=HALF/2-GATE_WIDTH;
    const steps = i%10===4;
    const band = (target,r0,y0,r1,y1) => target.quad(
      point(a,r0,y0),point(b,r0,y0),point(b,r1,y1),point(a,r1,y1));
    const start = point(a,FRONT,0), end = point(b,FRONT,0);
    const u0 = perimeterDistance;
    perimeterDistance += Math.hypot(end[0]-start[0],end[2]-start[2]);
    const u1 = perimeterDistance;
    const texturedBand = (target,r0,y0,r1,y1,v) => target.quad(
      point(a,r0,y0),point(b,r0,y0),point(b,r1,y1),point(a,r1,y1),
      u0,u1,v,v+Math.hypot(r1-r0,y1-y0));
    const turfEdge = INFIELD - .025;
    const trackEdge = INFIELD+LANES*LANE+.8;
    turf.quad([0,0,0],point(a,turfEdge,0),point(b,turfEdge,0),[0,0,0]);
    band(track,turfEdge,0,trackEdge,0);
    texturedBand(apron,trackEdge,0,FRONT,0,0);
    texturedBand(drain,trackEdge+.11,.006,trackEdge+.25,.006,0);
    if (!gate) {
      for (let row=0; row<ROWS; row++) {
        const r = FRONT+row*TREAD, y = (row+1)*RISE;
        const surface = steps ? aisle : deck;
        texturedBand(surface,r,y-RISE,r,y,row*.19);
        texturedBand(surface,r,y,r+TREAD,y,row*.19+RISE);
        if (steps) {
          band(stepEdges,r-.007,y-.045,r-.007,y+.012);
          band(stepEdges,r-.007,y+.012,r+.119,y+.012);
          for (const offset of [.025,.052,.079]) {
            band(stepGrooves,r+offset,y+.014,r+offset+.009,y+.014);
          }
          band(amber,r+.109,y+.015,r+.126,y+.015);
          continue;
        }
        const left = point(a,r+.38,y), right = point(b,r+.38,y);
        const dx = right[0]-left[0], dz = right[2]-left[2];
        const n = Math.round(Math.hypot(dx,dz)/.52);
        const angle = Math.atan2(a.nx+b.nx,a.nz+b.nz);
        const stripe = row===10 || row===11 || (row>13 && (row+Math.floor(i/10)*2)%11===0);
        for (let j=0; j<n; j++) {
          const t = (j+.5)/n;
          dummy.position.set(left[0]+dx*t,y,left[2]+dz*t);
          dummy.rotation.y = angle;
          dummy.scale.x = Math.hypot(dx,dz)/n;
          dummy.updateMatrix();
          dummy.matrix.toArray(seatsData,count*16);
          seatPalette[stripe ? 4 : (i*13+j*7+row*3)%4].toArray(colors,count*3);
          count++;
        }
      }
      // Light and mullions behind the windows of the hospitality boxes.
      const windowBand = (radius,low,high) => {
        lounges.quad(point(a,radius,low),point(b,radius,low),
          point(b,radius,high),point(a,radius,high),i/4,(i+1)/4);
      };
      windowBand(BACK-.1,10.6,13.6);
      windowBand(SHELL+.025,.45,4.9);
      band(trim,SHELL+.12,4.92,SHELL+.12,5.08);
      band(amber,SHELL+.14,5.08,SHELL+.14,5.16);
      band(shell,SHELL,-.1,SHELL,6);
      band(glass,BACK,0,BACK,14.6);
      band(trim,BACK-.1,9.1,BACK-.1,9.35);
      banners.quad(point(a,BACK-.2,9.35),point(b,BACK-.2,9.35),
        point(b,BACK-.2,10.4),point(a,BACK-.2,10.4),i/10,(i+1)/10);
      band(lighting,BACK-.24,10.4,BACK-.24,10.51);
      band(trim,SHELL+.06,0,SHELL+.06,.4);
      if (i%3===0) {
        const post = {...a,nx:a.nx+.07*(b.nx-a.nx),nz:a.nz+.07*(b.nz-a.nz),z:a.z+.07*(b.z-a.z)};
        for (const radius of [BACK-.25,SHELL+.16])
          trim.quad(point(a,radius,0),point(post,radius,0),point(post,radius,14),point(a,radius,14));
      }
    } else {
      texturedBand(passageFloor,FRONT,0,SHELL+1,0,0);
      band(lining,FRONT,5.5,SHELL,5.5);
      for (let r=42;r<59;r+=3) band(lighting,r,5.43,r+.16,5.43);
      if (sector===GATE_WIDTH-1 || sector===HALF/2-GATE_WIDTH) {
        const edge = sector===GATE_WIDTH-1 ? b : a;
        tunnel.quad(point(edge,FRONT,0),point(edge,SHELL,0),point(edge,SHELL,9),point(edge,BACK,9),0,18,0,9);
        tunnel.quad(point(edge,FRONT,0),point(edge,BACK,9),point(edge,FRONT,5.5),point(edge,FRONT,0),0,17,0,5.5);
        for (const h of [.24,4.95]) {
          const inside = {...edge,nx:edge.nx*.989,z:edge.z*.989};
          amber.quad(point(inside,FRONT,h),point(inside,SHELL,h),point(inside,SHELL,h+.105),point(inside,FRONT,h+.105));
        }
      }
      band(glass,FRONT,5.5,FRONT,9.3);
      band(fascia,FRONT-.06,5.52,FRONT-.06,6.02);
      band(lighting,FRONT-.07,5.51,FRONT-.07,5.59);
      band(trim,FRONT,5.5,BACK,9.3);
      band(lining,BACK,9.3,BACK,14.6);
    }
    // Rippling polished louvres over recessed dark glazing. The two lines of
    // light follow the folds around the four vaulted entrances.
    const wave = s => .95*Math.cos(PI*s.z/STRAIGHT)+1.45*s.nz*s.nz;
    const edgeAt = (s,t,offset=0) => point(s,SHELL+1.3*Math.sin(PI*t)+offset,
      5.6+11.4*t+wave(s)*(1-t));
    band(lining,SHELL,5.35,SHELL,ROOF);
    for (let k=0;k<18;k++) {
      const t=k/18, end=(k+.83)/18;
      const target = k===2 || k===3 ? fascia : skin;
      target.quad(edgeAt(a,t,.32),edgeAt(b,t,.32),edgeAt(b,end),edgeAt(a,end));
      trim.quad(edgeAt(a,end),edgeAt(b,end),edgeAt(b,end,.16),edgeAt(a,end,.16));
    }
    band(lighting,SHELL+.11,ROOF-.16,SHELL+.11,ROOF+.03);
    // Seams are part of the roof, avoiding coplanar strips at altitude.
    band(i%10===0 ? trim : skin,40,ROOF,SHELL+.24,ROOF);
    band(lining,40,15.85,SHELL,14.55);
    band(trim,40,15.85,40,ROOF);
    band(fascia,39.95,16.05,39.95,16.55);
    if (i%3!==0) {
      band(lighting,39.88,15.39,39.43,15.97);
      band(lighting,39.46,16.75,40,16.81);
    }
    if (i%2===0) {
      // Open-web cantilever truss with a continuous bottom chord.
      const underside = r => 15.85-(r-40)*1.3/19;
      const chord = r => underside(r)-.26-(r-40)*.062;
      for (let j=0;j<10;j++) {
        const r=40+j*1.9, end=r+1.9;
        const y0=j%2 ? chord(r) : underside(r);
        const y1=j%2 ? underside(end) : chord(end);
        ribs.quad(point(a,r,y0),point(a,end,y1),point(a,end,y1-.12),point(a,r,y0-.12));
      }
      ribs.quad(point(a,40,chord(40)),point(a,SHELL,chord(SHELL)),
        point(a,SHELL,chord(SHELL)-.15),point(a,40,chord(40)-.15));
    }
  }

  const shadowReceivers = [];
  for (const [index, section] of [turf,track].entries()) {
    const geometry = section.geometry();
    const positions = geometry.getAttribute('position');
    const uvs = geometry.getAttribute('uv');
    const grain = new Float32Array(2*positions.count);
    for (let i=0;i<positions.count;i++) {
      const x = positions.getX(i), z = positions.getZ(i);
      uvs.setXY(i,.5+x/(2*FRONT),.5-z/(2*(FRONT+STRAIGHT)));
      grain[2*i] = x/(index ? .96 : 2);
      grain[2*i+1] = -z/(index ? .96 : 2);
    }
    geometry.setAttribute('uv1',new THREE.BufferAttribute(grain,2));
    shadowReceivers.push(mesh(index ? 'Eight-lane rubber track' : 'Football pitch',geometry,fieldMaterials[index]));
  }
  shadowReceivers.push(mesh('Paved perimeter',apron.geometry(),pavers));
  const grateMap = canvasMap(128,32,(ctx,w,h)=>{
    ctx.fillStyle = '#666f75';
    ctx.fillRect(0,0,w,h);
    for (let x=2;x<w;x+=8) {
      ctx.fillStyle = '#20262b';
      ctx.fillRect(x,3,4,h-6);
      ctx.fillStyle = '#9babb0';
      ctx.fillRect(x+4,3,1,h-6);
    }
  },anisotropy);
  grateMap.wrapS = THREE.RepeatWrapping;
  const grating = drain.geometry();
  const grateUvs = grating.getAttribute('uv');
  for (let i=0;i<grateUvs.count;i++) grateUvs.setY(i,grateUvs.getY(i)/.14);
  mesh('Track drainage grate',grating,finish(0xffffff,{map:grateMap,metalness:.47}));
  mesh('Concrete terraces',deck.geometry(),concrete);
  mesh('Concrete stair treads',aisle.geometry(),aisleStone);
  mesh('Brushed stair nosings',stepEdges.geometry(),nosing);
  mesh('Non-slip stair grooves',stepGrooves.geometry(),obsidian);
  mesh('Aluminium louvres',skin.geometry(),silver);
  mesh('Roof trusses',ribs.geometry(),silver);
  mesh('Balustrades and reveals',trim.geometry(),white);
  const suiteMap = canvasMap(1024,256,ctx=>{
    ctx.fillStyle='#152238';
    ctx.fillRect(0,0,1024,256);
    for (let i=0; i<8; i++) {
      const x = i*128;
      const glow = ctx.createLinearGradient(x,0,x,256);
      glow.addColorStop(0,i%3===1 ? '#a2c2de' : '#f4d9a5');
      glow.addColorStop(.32,i%3===1 ? '#47648a' : '#ad7d52');
      glow.addColorStop(1,'#1d2638');
      ctx.fillStyle=glow;
      ctx.fillRect(x+4,12,120,225);
      ctx.fillStyle='#152238';
      ctx.fillRect(x,65,128,6);
      ctx.fillRect(x+62,0,5,256);
      ctx.fillRect(x+18,168,84,42);
      ctx.fillRect(x+30,156,54,16);
      ctx.fillStyle='#fff5e1';
      ctx.fillRect(x+20,32,88,5);
    }
  },anisotropy);
  suiteMap.wrapS = THREE.RepeatWrapping;
  const suites = finish(0x9ca9ba,{map:suiteMap,emissive:0xffffff,emissiveMap:suiteMap});
  mesh('Glazed suites',lounges.geometry(),suites);
  const bannerMap = canvasMap(1024,64,ctx=>{
    ctx.fillStyle='#103b93';
    ctx.fillRect(0,0,1024,64);
    ctx.fillStyle='#ecf6ff';
    ctx.font='900 37px Arial';
    ctx.textAlign='center';
    ctx.fillText('M E G A P O L I S',512,46);
    for (const x of [30,730]) {
      for (let j=0;j<8;j++) {
        ctx.fillStyle=j===0 ? '#fec75b' : '#50aaff';
        ctx.beginPath();
        ctx.moveTo(x+j*32,56); ctx.lineTo(x+j*32+32,8);
        ctx.lineTo(x+j*32+47,8); ctx.lineTo(x+j*32+15,56); ctx.fill();
      }
    }
  },anisotropy);
  bannerMap.wrapS = THREE.RepeatWrapping;
  mesh('Club ribbon',banners.geometry(),new THREE.MeshBasicMaterial({map:bannerMap,side:THREE.DoubleSide}));
  mesh('Royal blue ribbon',fascia.geometry(),blue);
  mesh('Floodlight banks',lighting.geometry(),lamp);
  mesh('Step nosings and passage lights',amber.geometry(),gold);
  mesh('Roof soffit',lining.geometry(),obsidian);
  walls.push(mesh('Entrance paving',passageFloor.geometry(),pavers),
    mesh('Entrance passages',tunnel.geometry(),concrete),
    mesh('Concourse perimeter',shell.geometry(),obsidian),
    mesh('Club level',glass.geometry(),finish(0x203754,{metalness:.42,roughness:.18})));

  // The ribbed polypropylene shell is slightly dished at the base and
  // curves around the back. The two sides of the shell share one material.
  const profile = [
    [-.251,.32,.37],[-.239,.373,.45],[-.181,.405,.48],[.08,.39,.45],
    [.168,.43,.446],[.197,.56,.451],[.229,.738,.439],[.231,.785,.365],
  ];
  function seatShell(detailed) {
    const seat = surface();
    const rows = detailed ? [0,1,2,3,4,5,6,7] : [0,2,4,6,7];
    const across = detailed ? [-1,-.78,.78,1] : [-1,1];
    function shellPoint(row,t) {
      const [z,y,w] = profile[row];
      const lip = detailed ? Math.pow(Math.abs(t),3)*.035 : 0;
      return [t*w,y+lip*(y<.49 ? 1 : -.5),z-lip*(y>.49 ? 1 : 0)];
    }
    for (let row=1;row<rows.length;row++) {
      const previous = rows[row-1], current = rows[row];
      for (let col=1;col<across.length;col++) {
        const left = across[col-1], right = across[col];
        seat.quad(shellPoint(previous,left),shellPoint(previous,right),
          shellPoint(current,right),shellPoint(current,left),
          (left+1)*.5,(right+1)*.5,previous/7,current/7);
      }
    }
    for (const x of [-.24,.24]) {
      seat.quad([x-.078,0,.065],[x+.078,0,.065],[x+.078,.38,.065],[x-.078,.38,.065],0,1,1,1);
    }
    return seat.geometry();
  }
  const seatMap = canvasMap(128,128,(ctx,w,h)=>{
    const gradient = ctx.createLinearGradient(0,0,w,0);
    for (const [at,color] of [[0,'#7f8e9c'],[.11,'#ebeff0'],[.25,'#b7c3ca'],[.5,'#d7e1e6'],
      [.75,'#b7c3ca'],[.89,'#ebeff0'],[1,'#7f8e9c']]) gradient.addColorStop(at,color);
    ctx.fillStyle = gradient;
    ctx.fillRect(0,0,w,h);
    ctx.fillStyle = '#8598a7';
    for (const x of [31,57,70,96]) ctx.fillRect(x,15,2,81);
    ctx.fillStyle = '#a4b1ba';
    ctx.fillRect(51,5,26,6);
    ctx.fillStyle = '#6e8192';
    ctx.fillRect(0,h-4,w,4);
  },anisotropy);
  const detailedSeats = seatShell(true), distantSeats = seatShell(false);
  const seatMaterial = finish(0xffffff,{map:seatMap,roughness:.4,metalness:.03});
  seatMaterial.addEventListener('dispose',()=>{
    detailedSeats.dispose();
    distantSeats.dispose();
  });
  const seatBlocks = [];
  for (let first=0;first<count;first+=1280) {
    const end = Math.min(count,first+1280);
    const block = new THREE.InstancedMesh(distantSeats,seatMaterial,end-first);
    block.name = 'Blue and white seating';
    block.instanceMatrix.array.set(seatsData.subarray(first*16,end*16));
    block.instanceColor = new THREE.InstancedBufferAttribute(colors.slice(first*3,end*3),3);
    block.computeBoundingSphere();
    seatBlocks.push(block);
    details.add(block);
  }
  const seatMatrices = new THREE.InstancedBufferAttribute(seatsData,16);
  const [football,spectators] = await Promise.all([
    createFootball(details,renderer),
    createSpectators(details,seatMatrices,count,renderer),
  ]);
  const { match } = football;
  const audio = createStadiumAudio(camera,root);
  const drawBoard = (ctx,w,h) => paintBoard(ctx,w,h,match);
  const scoreMap = canvasMap(1024,256,drawBoard,anisotropy);
  const screen = new THREE.MeshBasicMaterial({map:scoreMap});
  let lastSecond = 0, celebrating = false;
  const entrance = new THREE.MeshBasicMaterial({ map: canvasMap(2048,256,(ctx,w,h)=>{
    ctx.fillStyle='#071736';
    ctx.fillRect(0,0,w,h);
    ctx.fillStyle='#ffbc4a';
    ctx.fillRect(0,0,w,9);
    ctx.textAlign='center';
    ctx.fillStyle='#f5fbff';
    ctx.font='900 146px Arial';
    ctx.fillText('M E G A P O L I S',w/2,156);
    ctx.fillStyle='#87dfff';
    ctx.font='bold 52px Arial';
    ctx.fillText('A   R   E   N   A',w/2,227);
  },anisotropy) });
  const wayfinding = wayfindingMaterials(anisotropy);
  const exitPanel = new THREE.PlaneGeometry(5.9,1.29);
  const entryPanel = new THREE.PlaneGeometry(5.9,1.29);
  const floorArrow = new THREE.PlaneGeometry(1.1,1.65).rotateX(-PI/2);
  const arrowPositions = [];
  for (let i=0;i<COUNT;i+=HALF/2) {
    const s = sections[i];
    const angle = Math.atan2(s.nx,s.nz);
    const sign = mesh('Arena entrance',new THREE.PlaneGeometry(18,2.25),entrance);
    sign.position.set(...point(s,60.75,8.45));
    sign.rotation.y = angle;
    const exit = mesh('Sortie du stade · vers la rue',exitPanel,wayfinding.exit);
    exit.position.set(...point(s,FRONT-.34,6.35));
    exit.rotation.y = angle+PI;
    const entry = mesh('Entrée du stade · piste et tribunes',entryPanel,wayfinding.entry);
    entry.position.set(...point(s,SHELL+.41,4.77));
    entry.rotation.y = angle;
    for (const radius of [FRONT+1.55,FRONT+8,SHELL-1.6]) {
      arrowPositions.push({position:point(s,radius,.012),yaw:angle+PI});
    }
    if (i%HALF===0) {
      const board = mesh('Match screen',new THREE.PlaneGeometry(17,4.25),screen);
      board.position.set(...point(s,40.1,12.9));
      board.rotation.y = angle+PI;
      const frame = mesh('Scoreboard frame',new THREE.BoxGeometry(17.5,4.75,.6),obsidian);
      frame.position.set(...point(s,40.45,12.9));
      frame.rotation.y = angle;
    }
  }

  // Lead players around the apron toward the nearest of the four passages.
  for (let i=4;i<COUNT;i+=8) {
    const sector = i%(HALF/2);
    if (sector<GATE_WIDTH || sector>=HALF/2-GATE_WIDTH) continue;
    const position = point(sections[i],FRONT-1.65,.012);
    const offset = sector<HALF/4 ? -1 : 1;
    const next = point(sections[(i+offset+COUNT)%COUNT],FRONT-1.65,.012);
    arrowPositions.push({position,yaw:Math.atan2(position[0]-next[0],position[2]-next[2])});
  }
  const arrows = new THREE.InstancedMesh(floorArrow,wayfinding.arrow,arrowPositions.length);
  arrows.name = 'Flèches de sortie au sol';
  arrowPositions.forEach(({position,yaw},index)=>{
    dummy.position.fromArray(position);
    dummy.rotation.set(0,yaw,0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    arrows.setMatrixAt(index,dummy.matrix);
  });
  root.add(arrows);

  const netMap = canvasMap(64,64,ctx=>{
    ctx.fillStyle='#ffffff';
    ctx.fillRect(0,0,6,64);
    ctx.fillRect(0,0,64,6);
  },anisotropy);
  netMap.wrapS = netMap.wrapT = THREE.RepeatWrapping;
  const net = surface();
  const posts = surface();
  const flags = surface();
  function beam(x,y,z,w,h,d) {
    const a=x-w/2, b=x+w/2, c=y-h/2, e=y+h/2, f=z-d/2, g=z+d/2;
    for (const u of [a,b]) posts.quad([u,c,f],[u,c,g],[u,e,g],[u,e,f]);
    for (const v of [c,e]) posts.quad([a,v,f],[b,v,f],[b,v,g],[a,v,g]);
    for (const t of [f,g]) posts.quad([a,c,t],[b,c,t],[b,e,t],[a,e,t]);
  }
  for (const side of [-1,1]) {
    const z = side*41, rear = side*43;
    beam(0,2.42,z,7.44,.12,.12);
    net.quad([-3.66,0,rear],[3.66,0,rear],[3.66,2.42,rear],[-3.66,2.42,rear],0,60,0,20);
    net.quad([-3.66,2.42,z],[3.66,2.42,z],[3.66,2.42,rear],[-3.66,2.42,rear],0,60,0,16);
    for (const sign of [-1,1]) {
      const x=sign*3.66;
      beam(x,1.21,z,.12,2.42,.12);
      beam(x,1.21,rear,.055,2.42,.055);
      beam(x,.04,42*side,.08,.08,2);
      net.quad([x,0,z],[x,0,rear],[x,2.42,rear],[x,2.42,z],0,16,0,20);
      const corner=sign*26;
      beam(corner,.79,z,.045,1.58,.045);
      flags.quad([corner,1.58,z],[corner+.54,1.5,z+.14],[corner+.5,1.18,z+.14],[corner,1.23,z]);
    }
  }
  walls.push(mesh('Goal frames',posts.geometry(),white,details));
  mesh('Corner flags',flags.geometry(),gold,details);
  mesh('Goal nets',net.geometry(),new THREE.MeshBasicMaterial({
    map:netMap,side:THREE.DoubleSide,alphaTest:.23,
  }),details);

  // Cross-light the playing area and its occupants. A low emissive floor
  // keeps the pitch legible even from the aerial views outside light range.
  for (const side of [-1,1]) {
    for (const end of [-1,1]) {
      const light = new THREE.SpotLight(0xe7f2ff,0,92,1.03,.84,2);
      light.position.set(side*39,15.7,end*26);
      light.target.position.set(side*7,0,end*23);
      root.add(light,light.target);
      lights.push(light);
    }
  }
  let lit = false;
  function setTime(name, level = name==='night' ? 1 : name==='dusk' ? .67 : 0) {
    lit = level > .01;
    for (const receiver of shadowReceivers) receiver.receiveShadow = name!=='night';
    for (const material of fieldMaterials) material.emissiveIntensity = level*.44;
    suites.emissiveIntensity = level*.67;
    lamp.emissiveIntensity = level*6;
    blue.emissiveIntensity = level*1.45;
    gold.emissiveIntensity = level*.98;
    for (const light of lights) light.intensity = level*1550;
  }
  const localEye = new THREE.Vector3(), localPlayer = new THREE.Vector3();
  // The stadium bowl hides players, spectators and chairs from a street camera.
  // Keep the game clock running, with no skeleton work behind the walls.
  const bounds = new THREE.Box3(
    new THREE.Vector3(STADIUM.x-SHELL,base,STADIUM.z-STRAIGHT-SHELL),
    new THREE.Vector3(STADIUM.x+SHELL,base+ROOF,STADIUM.z+STRAIGHT+SHELL));
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4();
  // Controller casts can precede the first rendered frame. Initialize
  // collision meshes in stadium coordinates, including the hidden goal frames.
  root.updateWorldMatrix(true,true);
  const updateMatrices = details.updateMatrixWorld;
  details.updateMatrixWorld = function(force) {
    if (this.visible) updateMatrices.call(this,force);
  };
  let deferredTime=0;
  function update(dt, playing, player) {
    const eye=camera.position;
    const distance = root.position.distanceToSquared(eye);
    const high = eye.y>base+ROOF;
    const dx=Math.abs(eye.x-STADIUM.x), dz=Math.abs(eye.z-STADIUM.z);
    const alongGate=dx<9 || dz<9;
    const near=Math.hypot(dx,Math.max(0,dz-STRAIGHT))<SHELL+6;
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    details.visible = world.visible && distance<260**2 && (high||near||alongGate) && frustum.intersectsBox(bounds);
    for (const light of lights) light.visible = lit && details.visible && distance<210**2;
    if (playing) deferredTime += dt;
    if (!details.visible) {
      if (deferredTime>.22) { match.update(deferredTime); deferredTime=0; }
      audio.update(match,playing && world.visible);
      return;
    }
    football.update(deferredTime);
    deferredTime=0;
    audio.update(match,playing);
    details.worldToLocal(localEye.copy(camera.position));
    for (const seats of seatBlocks) {
      seats.geometry = seats.boundingSphere.distanceToPoint(localEye)<5 ? detailedSeats : distantSeats;
    }
    details.worldToLocal(localPlayer.copy(player));
    spectators.update(localEye,localPlayer,match);
    const second = Math.floor(match.time);
    if (lastSecond!==second || celebrating!==(match.cheer>0)) {
      const canvas = scoreMap.image;
      drawBoard(canvas.getContext('2d'),canvas.width,canvas.height);
      scoreMap.needsUpdate = true;
      lastSecond = second;
      celebrating = match.cheer>0;
    }
  }

  function isEntrance(x,z,radius) {
    return z<GATE_WIDTH*2*STRAIGHT/SIDE_STEPS || x<radius*Math.sin(GATE_WIDTH*PI/ARC_STEPS);
  }

  function floorAt(worldX,worldZ,cap) {
    const x = Math.abs(worldX-STADIUM.x), z = Math.abs(worldZ-STADIUM.z);
    if (x>SHELL+.24 || z>STRAIGHT+SHELL+.24 || cap<base) return null;
    const r = Math.hypot(x,Math.max(0,z-STRAIGHT));
    if (r>SHELL+.24) return null;
    if (r>=40 && cap>=base+ROOF) return base+ROOF;
    if (r<FRONT) return base;
    if (isEntrance(x,z,r)) {
      const passageRoof = base+5.5+3.8*THREE.MathUtils.clamp((r-FRONT)/(BACK-FRONT),0,1);
      return cap>=passageRoof ? passageRoof : base;
    }
    const row = Math.min(ROWS,1+Math.floor((r-FRONT)/TREAD));
    const terrace = base+row*RISE;
    return terrace<=cap ? terrace : null;
  }

  function stairVisualHeight({x,y,z}) {
    x = Math.abs(x-STADIUM.x);
    z = Math.abs(z-STADIUM.z);
    const r = Math.hypot(x,Math.max(0,z-STRAIGHT));
    if (r<FRONT || r>BACK || isEntrance(x,z,r)) return;
    const step = (r-FRONT)/TREAD;
    const treadY = base+Math.min(ROWS,1+Math.floor(step))*RISE;
    if (Math.abs(y-treadY)>.04) return;
    // Keep the collision treads, but move the avatar and camera continuously
    // through their centres. Join the concourse at its exact height.
    const centre = .5*THREE.MathUtils.smoothstep(step,0,.85);
    return base+Math.min(ROWS,step+centre)*RISE;
  }

  function stairFraming({x,y,z}) {
    x = Math.abs(x-STADIUM.x);
    z = Math.abs(z-STADIUM.z);
    const r = Math.hypot(x,Math.max(0,z-STRAIGHT));
    if (r<FRONT-STAIR_APPROACH || r>BACK+STAIR_APPROACH || isEntrance(x,z,r)) return 0;
    const onFlight = THREE.MathUtils.clamp(r,FRONT,BACK);
    const slopeY = base+(onFlight-FRONT)/TREAD*RISE;
    if (Math.abs(y-slopeY)>.48) return 0;
    return 1-THREE.MathUtils.smoothstep(Math.abs(r-onFlight),0,STAIR_APPROACH);
  }

  function stairSpeedCap(position,desiredSpeed) {
    const framing = stairFraming(position);
    if (framing>0) return THREE.MathUtils.lerp(desiredSpeed,STAIR_PACE,framing);
  }
  // Keep the chase camera above the stepped rows and inside the passages.
  // Use the same spatial hash as other camera surfaces in the city.
  const ray = new THREE.Raycaster();
  const sample = new THREE.Vector3();
  function cameraSurface(from,to) {
    const length = from.distanceTo(to);
    if (!length) return 1;
    ray.set(from,sample.subVectors(to,from).normalize());
    ray.far = length;
    const wall = ray.intersectObjects(walls,false)[0];
    const limit = wall ? Math.max(0,(wall.distance-.25)/length) : 1;
    const steps = Math.ceil(length/.25);
    for (let i=1; i<=steps && i/steps<=limit; i++) {
      sample.lerpVectors(from,to,i/steps);
      const support = floorAt(sample.x,sample.z,from.y+2);
      if (support!==null && sample.y<support+.57) return (i-1)/steps;
    }
    return limit;
  }
  bw.add({
    x0:STADIUM.x-SHELL, x1:STADIUM.x+SHELL,
    z0:STADIUM.z-STRAIGHT-SHELL, z1:STADIUM.z+STRAIGHT+SHELL,
    y0:base, y1:base+ROOF, collide:true, groundOnly:true, cameraSurface,
  });

  // Arrive in a free aisle overlooking the pitch, with room for the chase camera.
  const approach = section(14.5);
  const [x,,z] = point(approach,FRONT+19.5*TREAD,0);
  const arrival = new THREE.Vector3(STADIUM.x+x,base+20*RISE,STADIUM.z+z);
  const arrivalYaw = Math.atan2(approach.nx,approach.nz);

  function dispose() {
    audio.dispose();
    spectators.dispose();
  }
  return { arrival, arrivalYaw, floorAt, stairFraming, stairSpeedCap, stairVisualHeight,
    setTime, update, walls, lights, dispose, silence:audio.silence, setVolume:audio.setVolume };
}

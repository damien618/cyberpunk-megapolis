// Geometry for the M2 shuttle. Platform coordinates run along X, with the
// tracks at Z=0 and the stairs rising behind the shops at positive Z.
import * as THREE from 'three';
import { mergeStaticAssembly } from './src/batching/StaticAssemblyMerger.js';
import { benchTimber, ceramicTiles, mineralSurface, stationPoster, tactilePaving } from './metroFinishes.js';
import { buildMetroTrain } from './metroTrain.js';
import { createKioskStock } from './metroKiosk.js';
import { createBolMinuteDisplay } from './metroBolMinute.js';
import { buildMetroAccess, METRO_ACCESSES, METRO_PLATFORM_Y } from './metroAccess.js';

export const DECK = METRO_PLATFORM_Y;
export const STOPS = [
  { name: 'Néon-Centre', x: -2.5, gateZ: 10, color: '#60ebcc' },
  { name: 'Avenue Ouest', x: -72, gateZ: 3.4, color: '#ffb66e' },
];

// Measure the vaults from the shared platform level, below the street paving.
const HALL_VAULT = { centerZ:-.6, radiusZ:12.7, shoulder:2.54, rise:1.66 };
const TUNNEL_VAULT = { centerZ:-2.375, radiusZ:4.55, shoulder:2.05, rise:2.10 };

function vaultHeight({centerZ,radiusZ,shoulder,rise}, z) {
  return shoulder + rise * Math.sqrt(Math.max(0, 1 - ((z-centerZ)/radiusZ)**2));
}

const solid = (color, glow = .2, metalness = .25) => new THREE.MeshStandardMaterial({
  color, emissive: color, emissiveIntensity: glow, metalness, roughness: .53,
});
const lamp = color => new THREE.MeshBasicMaterial({ color });
const cube = new THREE.BoxGeometry(1, 1, 1);

function box(parent, x, y, z, w, h, d, mat) {
  const mesh = new THREE.Mesh(cube, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  parent.add(mesh);
  return mesh;
}
function batch(group) {
  const {meshes} = mergeStaticAssembly(group, { replaceInPlace: true, disposeOriginalGeometries: false });
  // The city's tile and cladding maps are authored per metre. Project after
  // batching so a 30 m wall and a single stair tread have the same texel scale.
  for (const mesh of meshes) {
    const metres = mesh.material.userData.metresPerTile;
    if (!metres) continue;
    const {position, normal, uv} = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const wall = Math.abs(normal.getY(i)) < .65;
      const u = wall && Math.abs(normal.getX(i)) > .65 ? position.getZ(i) : position.getX(i);
      const v = wall ? position.getY(i) : position.getZ(i);
      uv.setXY(i, u / metres, v / metres);
    }
  }
}

function sign(parent, x, y, z, w, h, headline, sub, accent, reverse = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = Math.max(112, Math.round(1024 * h / w));
  const c = canvas.getContext('2d'), height = canvas.height;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  function paint(title, subtitle) {
    c.fillStyle = '#142c51'; c.fillRect(0, 0, 1024, height);
    c.fillStyle = accent; c.fillRect(0, 0, 8, height);
    if (subtitle) c.fillRect(35, height * .73, 944, 2);
    c.font = 'bold ' + Math.round(height * .53) + 'px sans-serif';
    c.fillStyle = '#f2fcf6'; c.fillText(title, 36, height * (subtitle ? .61 : .69), 946);
    c.font = 'bold ' + Math.round(height * .16) + 'px monospace';
    c.fillStyle = accent; c.fillText(subtitle, 39, height * .93, 945);
    map.needsUpdate = true;
  }
  paint(headline, sub);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map }));
  face.position.set(x, y, z);
  if (reverse) face.rotation.y = Math.PI;
  parent.add(face);
  return paint;
}

function mountedSign(parent, x, y, z, width, height, depth, housing, headline, sub, accent, reverse = false) {
  const facing = reverse ? -1 : 1;
  const rim = .045, recess = .04;
  // The readable face sits inside the bezel, in front of the recessed backing.
  const frontZ = z + facing * depth / 2;
  const bezelZ = frontZ - facing * recess / 2;
  box(parent, x, y, z - facing * recess / 2, width + 2 * rim, height + 2 * rim, depth - recess, housing);
  for (const side of [-1, 1]) {
    box(parent, x + side * (width + rim) / 2, y, bezelZ, rim, height, recess, housing);
    box(parent, x, y + side * (height + rim) / 2, bezelZ, width + 2 * rim, rim, recess, housing);
  }
  return sign(parent, x, y, frontZ - facing * .004, width, height, headline, sub, accent, reverse);
}

export function buildMetroEntrances(scene, bw, bakePrefab) {
  const prefab = bakePrefab('CP_Metro_Turnstile');
  return STOPS.map((stop,i) => buildMetroEntrance(scene,bw,prefab,stop,METRO_ACCESSES[i]));
}

function buildMetroEntrance(scene,bw,prefab,stop,layout) {
  const steel = solid(0x293b49), strip = lamp(0x86e5d3);
  const canopy = solid(0x40525c), status = lamp(0x82eac2);
  const gateGlass = new THREE.MeshStandardMaterial({
    color:0x84b7b9, transparent:true, opacity:.34, roughness:.23,
    metalness:.16, depthWrite:false, side:THREE.DoubleSide,
  });
  const portal = new THREE.Group();
  portal.position.set(stop.x, 0, stop.gateZ);
  if (!layout.rotated) portal.rotation.y = -Math.PI / 2;
  scene.add(portal);
  const x = 0, gateZ = 0;
  const addCollision = (lateral, depth, halfWidth, halfLength, height) => {
    const x = layout.gate-depth, z = layout.center+lateral;
    bw.add({...layout.bounds(x-halfLength,x+halfLength,z-halfWidth,z+halfWidth),
      y0:0,y1:height,prop:true,collide:true});
  };
  const wings = [];
  const laneHalf = layout.rotated ? .91 : .755;
  for (const side of [-1, 1]) {
    const postX = x + side * 1.53;
    const postZ = gateZ + .77;
    box(portal, postX, 1.40, postZ, .115, 2.80, .13, steel);
    box(portal, postX, 1.41, postZ - .071, .038, 2.63, .024, strip);
    box(portal, postX, .07, postZ, .21, .14, .21, steel);
    addCollision(postX,postZ,.075,.08,2.8);

    const readerX = x + side * laneHalf;
    const reader = new THREE.Group();
    reader.position.set(readerX, 0, gateZ);
    reader.rotation.y = -Math.PI / 2;
    reader.name = 'Valideur · '+stop.name;
    if (prefab?.merged.length) {
      for (const {geo,mat} of prefab.merged) reader.add(new THREE.Mesh(geo,mat));
    } else {
      box(reader, 0, .54, 0, 1.16, 1.08, .30, steel);
    }
    portal.add(reader);
    box(portal, readerX, .84, gateZ - .609, .19, .134, .035, steel);
    box(portal, readerX, .864, gateZ - .632, .099, .038, .014, status);
    box(portal, readerX, .81, gateZ - .634, .104, .015, .014, canopy);
    addCollision(readerX,gateZ,.17,.58,1.10);

    const hinge = new THREE.Group();
    const leaf = laneHalf-.215;
    hinge.position.set(x + side * (laneHalf-.17), 0, gateZ + .15);
    box(hinge, -side*leaf/2, .66, 0, leaf, .69, .033, gateGlass);
    box(hinge, -side*leaf/2, .992, 0, leaf, .033, .045, steel);
    box(hinge, -side*leaf/2, .33, 0, leaf, .034, .044, steel);
    wings.push({hinge,side});
  }
  box(portal, x, 2.78, gateZ + 1.06, 3.34, .18, 2.20, canopy);
  mountedSign(portal,x,2.52,gateZ-.02,3.21,.56,.14,steel,
    'M2   '+stop.name,'VALIDATION DES BILLETS',stop.color,true);
  sign(portal,x,2.35,gateZ+1.55,2.69,.39,'↑  Sortie',stop.name.toUpperCase(),'#b4d7f0');
  box(portal,x,2.675,gateZ+.72,2.6,.035,.092,strip);
  batch(portal);
  for (const {hinge} of wings) {
    portal.add(hinge);
    batch(hinge);
  }
  return {
    setOpen(amount) {
      for (const {hinge,side} of wings) hinge.rotation.y = side * amount * Math.PI / 2;
    },
  };
}

// Tile UVs run along the arch, so joints retain their size across the crown.
function vault(parent, halfLength, {centerZ,radiusZ,shoulder,rise}, material, opening) {
  const segments = 56;
  const samples = new Map(Array.from({length: segments + 1}, (_, i) => {
    const angle = Math.PI*i/segments;
    return [angle,centerZ+radiusZ*Math.cos(angle)];
  }));
  if (opening) {
    for (const z of [opening.z0,opening.z1]) {
      if (Math.abs(z-centerZ) < radiusZ) samples.set(Math.acos((z-centerZ)/radiusZ),z);
    }
  }
  const profile = [];
  let distance = 0;
  for (const [angle,z] of [...samples].sort(([a],[b]) => a-b)) {
    const y = shoulder + rise * Math.sin(angle);
    const previous = profile.at(-1);
    if (previous) distance += Math.hypot(y-previous.y,z-previous.z);
    profile.push({y, z, distance});
  }
  const spans = opening ? [-halfLength,opening.x0,opening.x1,halfLength] : [-halfLength,halfLength];
  const positions = [], uv = [], indices = [];
  for (const [i, point] of profile.entries()) {
    for (const x of spans) {
      positions.push(x, point.y, point.z);
      uv.push(x / .6, point.distance / .6);
    }
    if (i === profile.length - 1) continue;
    for (let j = 0; j < spans.length - 1; j++) {
      if (opening && j === 1 && point.z > opening.z0 && profile[i+1].z < opening.z1) continue;
      const a = i * spans.length + j, next = a + spans.length;
      indices.push(a, next, a + 1, a + 1, next, next + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  parent.add(new THREE.Mesh(geometry, material));
  return profile;
}

function endWall(parent, x, material) {
  const shape = new THREE.Shape();
  const hallEdge = HALL_VAULT.centerZ - HALL_VAULT.radiusZ;
  const nearRailEdge = TUNNEL_VAULT.centerZ + TUNNEL_VAULT.radiusZ;
  shape.moveTo(hallEdge,-1.2);
  for (let i=0; i<=48; i++) {
    const angle=Math.PI*i/48;
    const z=HALL_VAULT.centerZ-HALL_VAULT.radiusZ*Math.cos(angle);
    shape.lineTo(z,vaultHeight(HALL_VAULT,z));
  }
  shape.lineTo(HALL_VAULT.centerZ+HALL_VAULT.radiusZ,-1.2);
  shape.lineTo(nearRailEdge,-1.2);
  for (let i=0; i<=32; i++) {
    const angle=Math.PI*i/32;
    const z=TUNNEL_VAULT.centerZ+TUNNEL_VAULT.radiusZ*Math.cos(angle);
    shape.lineTo(z,vaultHeight(TUNNEL_VAULT,z));
  }
  shape.lineTo(TUNNEL_VAULT.centerZ-TUNNEL_VAULT.radiusZ,-1.2);
  shape.closePath();
  const geometry=new THREE.ShapeGeometry(shape);
  geometry.rotateY(-Math.PI/2);
  const mesh=new THREE.Mesh(geometry,material);
  mesh.position.x=x;
  parent.add(mesh);
}

export function buildMetroStairs(scene, stationBoxes, streetBoxes) {
  return METRO_ACCESSES.map(layout => buildMetroAccess(scene,stationBoxes,streetBoxes,layout,{box,batch,solid,lamp,sign}));
}

const BENCH_WIDTH = 3.55;
const BENCH_SUPPORT_X = 1.47;

function benchParts() {
  const slatDepth = .113, slatHeight = .046, bevel = .008;
  const halfWidth = BENCH_WIDTH/2-bevel, halfDepth = slatDepth/2-bevel;
  const profile = new THREE.Shape();
  profile.moveTo(-halfWidth,-halfDepth);
  profile.lineTo(halfWidth,-halfDepth);
  profile.lineTo(halfWidth,halfDepth);
  profile.lineTo(-halfWidth,halfDepth);
  profile.closePath();
  const slat = new THREE.ExtrudeGeometry(profile,{
    depth:slatHeight-2*bevel, bevelSize:bevel, bevelThickness:bevel, bevelSegments:2,
  }).translate(0,0,bevel-slatHeight/2).rotateX(-Math.PI/2);
  const {position,uv} = slat.attributes;
  for (let i=0; i<position.count; i++) {
    const cross = position.getZ(i)+position.getY(i)*.6;
    uv.setXY(i,.5+position.getX(i)/BENCH_WIDTH,.5+cross/(slatDepth+slatHeight*.6));
  }

  // Two cast end frames: wide at the seat, tapering to a bolted plinth.
  const frame = new THREE.Shape();
  frame.moveTo(-.30,.375);
  frame.lineTo(.28,.375);
  frame.quadraticCurveTo(.34,.375,.31,.31);
  frame.lineTo(.163,.058);
  frame.quadraticCurveTo(.151,.037,.12,.037);
  frame.lineTo(-.15,.037);
  frame.quadraticCurveTo(-.18,.037,-.19,.068);
  frame.lineTo(-.32,.32);
  frame.quadraticCurveTo(-.347,.375,-.30,.375);
  const opening = new THREE.Path();
  opening.moveTo(-.22,.306);
  opening.lineTo(-.129,.109);
  opening.quadraticCurveTo(-.122,.091,-.106,.091);
  opening.lineTo(.089,.091);
  opening.quadraticCurveTo(.106,.091,.116,.11);
  opening.lineTo(.227,.306);
  opening.closePath();
  frame.holes.push(opening);
  const foot = new THREE.ExtrudeGeometry(frame,{
    depth:.056, bevelSize:.006, bevelThickness:.006, bevelSegments:1, curveSegments:4,
  }).translate(0,0,-.028).rotateY(-Math.PI/2);
  return {slat,foot,wood:benchTimber()};
}

function platformBench(parent,x,z,parts,{steel,dark,accent}) {
  const bench = new THREE.Group();
  bench.position.set(x,0,z);
  // The two platforms face their respective tracks.
  if (z>0) bench.rotation.y = Math.PI;
  parent.add(bench);
  const b = (...args) => box(bench,...args);
  const piece = (geometry,material,x,y,z,tilt=0) => {
    const mesh = new THREE.Mesh(geometry,material);
    mesh.position.set(x,y,z);
    mesh.rotation.x = tilt;
    bench.add(mesh);
  };
  b(0,.375,0,3.31,.062,.43,dark);
  b(0,.385,.220,3.18,.023,.012,accent);
  for (let i=0; i<4; i++) piece(parts.slat,parts.wood,0,.433,(i-1.5)*.127);
  for (let i=0; i<3; i++) piece(parts.slat,parts.wood,0,.625+i*.126,-.228-i*.022,Math.PI/2-.16);

  for (const side of [-1,1]) {
    const end = side*BENCH_SUPPORT_X;
    piece(parts.foot,dark,end,0,0);
    b(end,.019,-.02,.19,.038,.46,steel);
    for (const bolt of [-.195,.153]) b(end,.042,bolt,.04,.012,.036,dark);
    b(end,.663,-.274,.068,.59,.068,dark).rotation.x = -.16;
    b(end,.543,-.196,.066,.20,.052,steel).rotation.x = .10;
    b(end,.588,-.085,.086,.045,.28,dark);
    b(end,.613,-.085,.092,.019,.26,accent);
    b(end,.513,.042,.068,.135,.048,dark);
  }
}

export function buildMetroScenery(root, bw) {
  const tile = ceramicTiles();
  const wall = tile.clone();
  wall.userData.metresPerTile = .6;
  const stone = mineralSurface('#6e7174', ['#65666a','#818486','#5c5e60'], '#54565a', 2.15);
  stone.userData.metresPerTile = 1.8;
  const ballast = mineralSurface('#3b3834', ['#282724','#504943','#5a5148'], null, 18);
  ballast.userData.metresPerTile = 2.4;
  const steel = solid(0x687275,.13,.45), dark = solid(0x262b30,.22),
    silver = solid(0xb9bdba,.18,.38), enamelBlue = solid(0x1e3657,.45),
    warm = lamp(0xe4c6a5), white = lamp(0xe4e0d6), jade = solid(0x27635a,.27),
    crimson = solid(0x7d4234,.22), yellow = solid(0xc4a864,.27),
    wood = solid(0x845d43,.22), rubber = solid(0x303131,.28);
  const half = 29.5, trackZ = -4.75, signal = lamp(0xe17762);
  const tactile = tactilePaving(half * 2 / .24);
  const posters = [stationPoster(true), stationPoster(false)];
  const stockKiosk = createKioskStock();
  const stockBolMinute = createBolMinuteDisplay();
  const bench = benchParts();
  function barrier(x,y,z,w,h,d, extra = {}) {
    bw.add({ x0:x-w/2, x1:x+w/2, z0:z-d/2, z1:z+d/2, y0:DECK+y-h/2, y1:DECK+y+h/2,
      collide:true, prop:true, ...extra });
  }
  const tunnel = new THREE.Group();
  root.add(tunnel);
  const mid = (STOPS[0].x + STOPS[1].x) / 2;
  const t = (...args) => box(tunnel,...args);
  const tunnelHalf = 145;
  t(mid,-1.37,-2.35,tunnelHalf*2,.44,10.3,ballast);
  const railSides = [-.78,.78];
  for (const track of [0,trackZ]) {
    for (const side of railSides) {
      t(mid,-.925,track+side,tunnelHalf*2,.17,.07,steel);
      t(mid,-.84,track+side,tunnelHalf*2,.045,.089,silver);
    }
    const powerZ = track - 1.31;
    t(mid,-.88,powerZ,tunnelHalf*2,.096,.10,steel);
    t(mid,-.814,powerZ,tunnelHalf*2,.035,.15,dark);
    for (let i=0, x=mid-tunnelHalf+1; x<mid+tunnelHalf; i++, x+=.72) {
      t(x,-1.073,track,.23,.14,2.14,rubber);
      for (const side of railSides) t(x,-.99,track+side,.18,.047,.22,steel);
      if (i%3===0) t(x,-1.02,powerZ,.17,.17,.12,silver);
    }
  }
  // Narrow, dark running tunnels begin just beyond the tiled station portals.
  const sortedStops = [...STOPS].sort((a,b) => a.x-b.x);
  const first = sortedStops[0].x, last = sortedStops[1].x;
  for (const [left,right] of [[mid-tunnelHalf,first-half],[first+half,last-half],[last+half,mid+tunnelHalf]]) {
    const segment = new THREE.Group();
    segment.position.x = (left+right)/2;
    tunnel.add(segment);
    const length = right-left;
    const liner = dark.clone();
    liner.side = THREE.DoubleSide;
    vault(segment,length/2,TUNNEL_VAULT,liner);
    for (const side of [-1,1]) {
      const z = TUNNEL_VAULT.centerZ + side*TUNNEL_VAULT.radiusZ;
      box(segment,0,(TUNNEL_VAULT.shoulder-1.08)/2,z,length,TUNNEL_VAULT.shoulder+1.08,.17,dark);
      for (let x=-length/2+2; x<length/2; x+=5.2)
        box(segment,x,1.07,z-side*.12,.76,.08,.08,warm);
    }
  }
  batch(tunnel);

  const boards = [];
  for (const [idx,s] of STOPS.entries()) {
    const hall = new THREE.Group();
    hall.position.x = s.x;
    root.add(hall);
    const frieze = idx ? crimson : jade;
    const b = (...args) => box(hall,...args);
    const block = (x,y,z,w,h,d,mat,extra) => {
      b(x,y,z,w,h,d,mat);
      barrier(s.x+x,y,z,w,h,d,extra);
    };
    const length = half * 2;
    const layout = METRO_ACCESSES[idx];
    const opening = {...layout.mouth,x0:layout.mouth.x0-s.x,x1:layout.mouth.x1-s.x};
    const arch = vault(hall,half,HALL_VAULT,tile,opening);
    // Match head collisions to the curved ceiling and leave the stair opening clear.
    const clearance = .42;
    const fullSpan = [[s.x-half,s.x+half]];
    const shaftSpans = [[s.x-half,s.x+opening.x0-clearance],[s.x+opening.x1+clearance,s.x+half]];
    for (let j=1; j<arch.length; j++) {
      const a=arch[j-1], c=arch[j];
      const z=(a.z+c.z)/2, y=Math.min(a.y,c.y)+.11;
      const spans = a.z>opening.z0-clearance && c.z<opening.z1+clearance ? shaftSpans : fullSpan;
      for (const [x0,x1] of spans)
        barrier((x0+x1)/2,y,z,x1-x0,.22,a.z-c.z,{ceiling:true});
    }
    for (const side of [-1, 1]) {
      const edge = side === 1 ? 1.77 : -6.73;
      const back = side === 1 ? 12.04 : -12.93;
      const lip = edge - .08 * side;
      // The coping, tactile paving and tiles share edges and cover separate
      // parts of the deck. Overlapping top faces flicker at grazing angles.
      b(0, -.625, (lip + back) / 2, length, .95, Math.abs(back - lip), stone);
      b(0, -.30, edge, length, .46, .24, dark);
      const spans = [
        [lip, edge + .15 * side, silver],
        [edge + .15 * side, edge + .22 * side, stone],
        [edge + .22 * side, edge + .58 * side, tactile],
        [edge + .58 * side, back, stone],
      ];
      for (const [near, far, material] of spans)
        b(0, -.075, (near + far) / 2, length, .15, Math.abs(far - near), material);
    }
    for (const x of [-23,-14,0,14,23]) {
      b(x,.008,2.90,.57,.017,.24,dark);
      for (let i=-3;i<=3;i++) b(x+i*.073,.018,2.9,.024,.016,.205,steel);
    }
    barrier(s.x,3,1.58,length,8,.12,{metroTrackGuard:true});

    for (const side of [-1,1]) {
      // Render a tiled bulkhead around a real opening across both tracks.
      const end = side*half;
      barrier(s.x+end,2.02,7.13,.32,4.6,10.1);
      endWall(hall,end,wall);
      b(end-side*.19,2.36,2.16,.33,2.9,.26,dark);
      b(end-side*.24,1.33,1.98,.17,.4,.18,dark);
      b(end-side*.33,1.39,1.98,.075,.09,.08,signal);
      b(end-side*.34,1.21,1.98,.075,.075,.075,steel);
    }
    // End the wall and its bands inside the return walls of the corridor.
    // A flush edge would overlay their end faces on the visible tiles.
    const joinInset = .05;
    const rearSpans = layout.rotated
      ? [[-half,layout.turn-s.x-joinInset],[layout.exitSide-s.x+joinInset,half]]
      : [[-half,half]];
    for (const [left,right] of rearSpans) {
      const x = (left+right)/2, width = right-left;
      block(x,1.28,12.06,width,2.56,.23,wall);
      b(x,.34,11.91,width,.45,.10,dark);
      b(x,2.28,11.91,width,.15,.1,frieze);
    }
    b(0,1.27,-13.28,length,2.55,.36,wall);
    b(0,.32,-13.055,length,.49,.1,dark);
    b(0,2.26,-13.045,length,.15,.08,frieze);
    const exitSign = layout.rotated ? {x:(layout.turn+layout.exitSide)/2-s.x,z:10.70} : {x:-9.6,z:5.68};
    mountedSign(hall,exitSign.x,3.04,exitSign.z,2.65,.53,.13,dark,
      '↑  Sortie',s.name.toUpperCase(),s.color,true);
    for (const z of [-9.9,5.65]) {
      const y = vaultHeight(HALL_VAULT,z)-.37;
      for (let x=-24;x<=24;x+=6) {
        b(x,y,z,5.6,.19,.31,enamelBlue);
        b(x,y-.15,z,5.43,.115,.23,white);
        for (const side of [-1,1]) b(x+side*1.9,y+.21,z,.063,.34,.063,steel);
      }
    }
    for (const x of [-21,0,21]) {
      mountedSign(hall,x,2.02,-13.00,4.30,.72,.127,enamelBlue,s.name,'','#a8bedb');
    }
    for (const [i,x] of [-14,-6.8,6.8,14].entries()) {
      b(x,1.67,-12.97,1.74,2.21,.16,silver);
      b(x,1.67,-12.86,1.52,1.98,.09,posters[i%2]);
    }
    for (const x of [-22,22]) {
      mountedSign(hall,x,2.02,11.89,4.30,.72,.132,enamelBlue,s.name,'','#a8bedb',true);
      const chartX=x-Math.sign(x)*3.95;
      mountedSign(hall,chartX,1.77,11.86,1.82,1.11,.132,silver,
        'M2    ━●━●━','PLAN DE LIGNE','#acd8db',true);
      for (const z of [9.94,-10.66]) {
        platformBench(hall,x,z,bench,{steel,dark,accent:frieze});
        const back = z+Math.sign(z)*.26;
        barrier(s.x+x,.393,z,BENCH_WIDTH,.132,.54);
        barrier(s.x+x,.715,back,BENCH_WIDTH,.46,.14);
        for (const side of [-1,1]) barrier(s.x+x+side*BENCH_SUPPORT_X,.18,z,.19,.36,.56);
      }
    }
    boards.push(mountedSign(hall,0,3.34,4.36,4.45,.78,.128,dark,
      'M2   '+STOPS[1-idx].name,'PROCHAINE RAME','#ffc581'));
    const boardRoof=vaultHeight(HALL_VAULT,4.36);
    for (const x of [-1.82,1.82]) b(x,(3.73+boardRoof)/2,4.36,.061,boardRoof-3.73,.061,steel);

    for (const food of [false,true]) {
      // Avenue Ouest needs the rear aisle clear around the exit vestibule.
      const kioskX = idx === 1 ? -1.9 : -9.1;
      const x=food?9.1:kioskX, brand=food?crimson:jade, color=food?'#ffd4aa':'#a2e3cc';
      b(x,2.83,10.36,6.83,.24,3.00,dark);
      for(const side of [-1,1]) {
        block(x+side*3.35,1.36,10.48,.21,2.72,3.10,wall);
        b(x+side*3.47,.36,10.48,.053,.54,3.1,dark);
        b(x+side*3.28,1.38,8.94,.18,2.76,.17,enamelBlue);
      }
      b(x,2.48,8.96,6.66,.08,.28,silver);
      mountedSign(hall,x,2.84,8.96,6.48,.56,.25,brand,food?'BOL MINUTE':'KIOSQUE 24',
        food?'NOUILLES  /  GYOZA  /  THÉ GLACÉ':'PRESSE  /  BOISSONS  /  ÉPICERIE',color,true);
      b(x,2.66,9.73,5.43,.052,.25,warm);
      block(x,.52,10.22,5.45,1.04,1.00,brand);
      b(x,1.075,10.22,5.55,.098,1.10,food?wood:silver);
      b(x,.17,9.707,5.40,.17,.052,steel);
      if(food) {
        stockBolMinute(hall,x);
        sign(hall,x,2.125,11.67,4.35,.57,'RAMEN  8 €   ·   GYOZAS  5 €',
          'THÉ GLACÉ   /   SODAS YUZU ET GINGEMBRE','#ffcda5',true);
      } else {
        stockKiosk(hall,x);
      }
    }
    batch(hall);
  }
  bench.slat.dispose();
  bench.foot.dispose();

  const subwayTools = {box,batch,solid,lamp,sign};
  const shuttle=buildMetroTrain(root,false,subwayTools);
  const express=buildMetroTrain(root,true,subwayTools);
  express.car.position.z=trackZ;
  const lamps = [-16,0,16].map(x => {
    const light=new THREE.PointLight(0xfff3e5,38,24,2);
    light.position.set(x,3.42,4.85);
    root.add(light);
    return light;
  });
  const cabinLight=new THREE.PointLight(0xe7eeff,5,7,2);
  root.add(cabinLight);
  return {shuttle,express,boards,lamps,cabinLight};
}

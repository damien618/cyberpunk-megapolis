// Walk-in grocery on the long parking-side facade of Combined_Building_11.
// Coordinates are world metres; the street-facing doorway looks toward +Z.
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { loadGuestRig } from './crowd.js?v=68';
import { fillMarketStock } from './marketStock.js?v=20260923-market';
import { createMarketCustomers, createMarketSteam } from './marketActivity.js';
import { addHotDrinkMachines } from './marketHotDrinks.js';

// Clear the old raised deck and utility poles from the authored shop interior.
export const MARKET_INTERIOR_VOID = {x0:-32.15,x1:-18.85,y0:-.045,y1:3.74,z0:-44.78,z1:-32.16};

function makeServiceWorktop(width, depth, thickness, anisotropy) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = Math.round(canvas.width * depth / width);
  const c = canvas.getContext('2d');
  c.fillStyle = '#bdb3a3';
  c.fillRect(0, 0, canvas.width, canvas.height);

  // Use two scales of aggregate, with the larger chips cut flat in the stone.
  let seed = 7293;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (let i = 0; i < 3400; i++) {
    const x = random() * canvas.width;
    const y = random() * canvas.height;
    c.fillStyle = i % 2 ? '#f5ead960' : '#65584d34';
    const size = .5 + random() * 1.7;
    c.fillRect(x, y, size, size);
  }
  const chips = ['#e8decc', '#d2c4b1', '#928476', '#70645c', '#a88572', '#d9cdbf'];
  for (let i = 0; i < 630; i++) {
    const x = random() * canvas.width;
    const y = random() * canvas.height;
    const radius = 1.2 + random() ** 2 * 4.1;
    const rotation = random() * Math.PI * 2;
    c.fillStyle = chips[i % chips.length];
    c.beginPath();
    for (let corner = 0; corner < 5; corner++) {
      const angle = rotation + corner * Math.PI * 2 / 5;
      const r = radius * (.5 + random() * .5);
      c.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
    }
    c.closePath();
    c.fill();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;

  const bevel = .012;
  const x = width / 2 - bevel;
  const z = depth / 2 - bevel;
  const outline = new THREE.Shape();
  outline.moveTo(-x, -z);
  outline.lineTo(x, -z);
  outline.lineTo(x, z);
  outline.lineTo(-x, z);
  outline.closePath();
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: thickness - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, bevel, 0);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, .5 + position.getX(i) / width, .5 - position.getZ(i) / depth);
  }
  const material = new THREE.MeshStandardMaterial({ map, roughness: .48 });
  const slab = new THREE.Mesh(geometry, material);
  slab.name = 'Hikari Konbini · plan de travail';
  return slab;
}

export async function buildNeonMarket({ scene, world, bw, renderer, MAXANISO = 8 }) {
  // Authored in a compact local plan; translate it onto the broad shopfront.
  const DX = 15.4, DZ = -4.5;
  const group = new THREE.Group();
  group.name = 'Konbini Hikari — walk-in market';
  scene.add(group);
  const batches = new Map();
  const mat = (color, metalness = 0.1, roughness = 0.55, emissive = 0x000000,
    emissiveIntensity = 0) => new THREE.MeshStandardMaterial({
    color, metalness, roughness, emissive, emissiveIntensity,
  });
  const charcoal = mat(0x151b29, 0.55, 0.38);
  const cladding = mat(0x525a60, 0.22, 0.66);
  const plaster = mat(0xc7ad8d, 0, 0.86);
  const ceiling = mat(0xbca893, 0, 0.86);
  const walnut = mat(0x80553a, 0.04, 0.76);
  const oak = mat(0xbd8d5c, 0, 0.71);
  const bronze = mat(0x9d784c, 0.43, 0.48);
  const tile = mat(0xffffff, 0.02, 0.78);
  const steel = mat(0x788a9e, 0.78, 0.25);
  const shelfMat = mat(0x282f3e, 0.68, 0.35);
  const cyan = mat(0x5af5f9, 0.3, 0.24, 0x08badb, 2.4);
  const pink = mat(0xff6cc9, 0.25, 0.3, 0xe71d89, 2.0);
  const warmDiffuser = mat(0xffe6ba, 0, 0.75, 0xffb86c, 1.15);
  const rubber = mat(0x3d3029, 0, 0.94);
  {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const c = canvas.getContext('2d');
    c.fillStyle = '#8c7866'; c.fillRect(0,0,256,256);
    c.fillStyle = '#ad9780'; c.fillRect(1,1,254,254);
    const chips = ['#b9a48d','#947865','#c4ab93','#a18c75'];
    for (let i=0; i<850; i++) {
      const x = 3+(i*71.27)%250, y=3+(i*123.17)%250;
      c.fillStyle = chips[i%chips.length];
      c.fillRect(x,y,.6+(i%5)*.39,.55+(i%4)*.48);
    }
    tile.map = new THREE.CanvasTexture(canvas);
    tile.map.colorSpace = THREE.SRGBColorSpace;
    tile.map.wrapS = tile.map.wrapT = THREE.RepeatWrapping;
    tile.map.repeat.set(20,19);
    tile.map.anisotropy = MAXANISO;
  }
  // no `transmission`: it re-renders the whole city behind the glass (2x draws)
  const glass = new THREE.MeshStandardMaterial({
    // one face per pane (FrontSide on a closed box) and a faint tint: the
    // double-sided 0.33 version stacked four layers and washed the street
    // into a flat blue-grey silhouette
    color: 0xc0d3d5, metalness: 0, roughness: 0.05, envMapIntensity: 0.35,
    transparent: true, opacity: 0.075, depthWrite: false,
  });

  function box(x0, x1, y0, y1, z0, z1, material, { collide = false, ground = false } = {}) {
    x0 += DX; x1 += DX; z0 += DZ; z1 += DZ;
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    if (ground || material === glass) {
      const mesh = new THREE.Mesh(g, material);
      (ground ? world : group).add(mesh);
    } else {
      const list = batches.get(material) || batches.set(material, []).get(material);
      list.push(g);
    }
    if (collide) {
      bw.add({ x0, x1, y0, y1, z0, z1, collide: true, prop: true,
        groundOnly: false, camBlock: true, tall: y1 - y0 > 9 });
    }
  }

  // Floor overlaps the original street by 4 cm: no step or unsupported seam.
  box(-47.35, -34.35, -0.13, 0.035, -40.15, -27.73, tile, { ground: true });
  // Closed walls and ceiling restore the hollowed ground floor below the
  // original building's upper storeys. Only the centre 2.8 m is open to street.
  box(-47.47, -47.23, 0.02, 3.82, -40.27, -27.82, plaster, { collide: true });
  box(-34.47, -34.23, 0.02, 3.82, -40.27, -27.82, plaster, { collide: true });
  box(-47.47, -34.23, 0.02, 3.82, -40.30, -40.08, plaster, { collide: true });
  box(-47.48, -34.22, 3.72, 3.87, -40.3, -27.77, ceiling);
  for (const x of [-47.23,-34.50]) {
    box(x,x+.03,.045,1.00,-40.08,-27.87,walnut);
    box(x-.01,x+.04,1.00,1.065,-40.08,-27.87,oak);
  }
  box(-47.20,-34.47,.045,1.00,-40.08,-40.04,walnut);
  box(-47.20,-34.47,1.00,1.065,-40.09,-40.03,oak);
  // Glass storefront, with an opening x=[-42.50,-39.70].
  for (const [x0, x1] of [[-47.4, -42.5], [-39.7, -34.3]]) {
    box(x0, x1, 0.02, 0.46, -27.86, -27.65, charcoal, { collide: true });
    // Clad the opaque base in panels that catch the light from the entrance.
    const panelWidth = (x1 - x0) / 4;
    for (let i = 0; i < 4; i++) {
      const left = x0 + i * panelWidth;
      box(left + 0.015, left + panelWidth - 0.015, 0.055, 0.43, -27.66, -27.62, cladding);
    }
    box(x0, x1, 0.46, 2.75, -27.78, -27.73, glass, { collide: true });
    box(x0, x1, 2.73, 3.70, -27.86, -27.65, charcoal, { collide: true });
    box(x0, x1, 0.45, 0.51, -27.65, -27.59, cyan);
  }
  box(-47.4, -34.3, 3.26, 3.72, -27.67, -27.48, charcoal);
  box(-42.55, -42.45, 0.02, 2.78, -27.70, -27.48, steel);
  box(-39.75, -39.65, 0.02, 2.78, -27.70, -27.48, steel);
  box(-42.5, -39.7, 2.73, 2.80, -27.70, -27.48, cyan);
  box(-47.45, -34.2, 3.57, 3.63, -27.42, -27.34, pink);
  // The washable runner defines the entrance and ends before the aisles.
  box(-42.49, -39.71, 0.035, 0.048, -27.80, -27.46, steel);
  box(-42.27,-39.93,.036,.051,-29.41,-27.88,rubber);
  for (let z=-29.29; z<-27.94; z+=.11)
    box(-42.17,-40.03,.051,.054,z,z+.014,walnut);

  function label(text, w, h, x, y, z, color = '#79faff', size = 47, printed = false) {
    const canvas = document.createElement('canvas');
    const height = canvas.height = 112;
    const width = canvas.width = Math.round(height * w / h);
    const c = canvas.getContext('2d');
    c.fillStyle = printed ? '#ead8ba' : '#09111d'; c.fillRect(0, 0, width, height);
    c.strokeStyle = color; c.lineWidth = 4; c.strokeRect(4, 4, width - 8, height - 8);
    c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `700 ${Math.round(size * 0.88)}px "Hiragino Sans", "Yu Gothic", sans-serif`;
    c.fillText(text, width / 2, height / 2, width * 0.9);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAXANISO;
    const m = printed
      ? new THREE.MeshStandardMaterial({map:tex,roughness:.82})
      : new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide});
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    mesh.position.set(x + DX, y, z + DZ);
    group.add(mesh);
    return mesh;
  }
  function aisleSign(text,w,h,x,y,z,color) {
    const sign = label(text,w,h,x,y,z+.02,color,60,true);
    const back = sign.clone();
    back.position.z -= .04;
    back.rotation.y = Math.PI;
    group.add(back);
    box(x-w/2-.015,x+w/2+.015,y-h/2-.012,y+h/2+.012,z-.016,z+.016,oak);
    for (const side of [-1,1]) {
      const hanger = x+side*w*.36;
      box(hanger-.012,hanger+.012,y+h/2,3.72,z-.012,z+.012,bronze);
    }
  }
  label('光 KONBINI · ALIMENTATION', 5.8, 0.48, -40.9, 3.47, -27.32, '#ff72cb', 78);
  label('いらっしゃいませ · BIENVENUE', 5.1, .48, -40.9, 3.18, -40.065, '#633724', 58, true);
  label('ENTRÉE  /  入口', 2.75, .34, -41.1, 3.02, -27.39, '#79faff', 61);
  label('お弁当 · LIVRAISON DU JOUR', 2.6, .47, -45.09, 2.35, -40.065, '#782f29', 63, true);
  label('玄米 · THÉ TORRÉFIÉ', 2.3, .44, -36.11, 2.19, -40.065, '#484a31', 61, true);

  // An open fruit island, a bed of fresh fish and stocked grocery shelves.
  // The 2.5 m central approach and the aisles remain clear for the camera.
  // Leave 1.70 m between the island and the rear FRESH FISH case.
  const fishIsland = { name: '鮮魚 · POISSON FRAIS', z0: -37.04, z1: -34.6 };
  const rows = [
    { x: -44.98, sections: [
      { name: '青果 · FRUITS ET LÉGUMES', z0: -34.1, z1: -30.6 },
      fishIsland] },
    { x: -41.15, sections: [
      { name: '飲料 · BOISSONS', z0: -34.1, z1: -30.6 },
      { name: 'お茶 · CAFÉ · CONSERVES', z0: -38.25, z1: -34.6 }] },
    { x: -37.45, sections: [
      { name: 'ラーメン · SNACKS', z0: -38.25, z1: -32.5 }] },
  ];
  for (const row of rows) for (const section of row.sections) {
    const { x } = row, { z0, z1 } = section;
    bw.add({ x0: x - 0.59 + DX, x1: x + 0.59 + DX, y0: 0.04,
      y1: x === -44.98 ? 1.25 : 2.09,
      z0: z0 + DZ, z1: z1 + DZ, collide: true, prop: true,
      groundOnly: false, camBlock: true, cameraSlideX: true });
    aisleSign(section.name, x === -44.98 ? 2.15 : 1.88, .30,
      x, x === -44.98 ? 2.45 : 2.31, z1 + 0.015,
      x === -37.45 ? '#87362b' : '#3f4830');
  }
  fillMarketStock({ group, box, label, DX, DZ, MAXANISO, fishIsland });

  // The rear case and refrigerator remain solid without colliding with the
  // aisle. The front island has no tall wall hiding its produce from the door.
  bw.add({ x0: -46.51 + DX, x1: -43.89 + DX, y0: .05, y1: 1.5,
    z0: -39.53 + DZ, z1: -38.74 + DZ, collide: true, prop: true,
    camBlock: true });
  bw.add({ x0: -39.77 + DX, x1: -37.98 + DX, y0: .05, y1: 2.30,
    z0: -39.91 + DZ, z1: -39.08 + DZ, collide: true, prop: true,
    camBlock: true });

  // Compact checkout to the right of the doorway, off the central route.
  box(-37.35, -34.95, 0.04, 1.0, -30.17, -29.37, walnut, { collide: true });
  box(-37.4, -34.9, 1.0, 1.09, -30.23, -29.32, oak);
  for (let x=-37.28; x<-35.03; x+=.102)
    box(x,x+.037,.13,.91,-29.37,-29.349,oak);
  box(-36.65, -35.9, 1.10, 1.14, -29.88, -29.47, charcoal);
  box(-36.62, -35.93, 1.14, 1.19, -29.86, -29.49, cyan);
  // Register, card terminal, receipt printer and a small customer basket.
  box(-37.12, -36.72, 1.10, 1.36, -29.94, -29.57, charcoal);
  box(-37.09, -36.75, 1.18, 1.32, -29.56, -29.54, cyan);
  box(-35.56, -35.36, 1.10, 1.21, -29.91, -29.64, charcoal);
  box(-35.54, -35.38, 1.21, 1.23, -29.89, -29.66, pink);
  box(-35.08, -34.88, 1.1, 1.27, -30.13, -29.69, charcoal);
  box(-35.07, -34.89, 1.27, 1.30, -30.13, -29.69, steel);
  aisleSign('レジ · CAISSE', 2.23,.38,-36.15,2.64,-28.92,'#813a2b');

  // Coffee and hot-water service on the window side, facing into the shop.
  const counterZ = -29.31;
  const worktopY = 1.035;
  box(-46.93,-44.02,.04,.96,counterZ,-28.48,walnut,{collide:true});
  const worktop = makeServiceWorktop(3.04, .925, worktopY - .972, MAXANISO);
  worktop.position.set(-45.48 + DX, .972, -28.8925 + DZ);
  group.add(worktop);
  box(-46.99,-43.97,.96,.976,counterZ-.037,-28.438,bronze);
  box(-46.87,-44.08,.12,.18,counterZ-.028,counterZ,bronze);
  for (let x=-46.82; x<-44.11; x+=.15)
    box(x,x+.038,.18,.91,counterZ-.025,counterZ,oak);
  // A low drip grate sits directly below the hot-water spout.
  const grate = mat(0xa6a7a4,.57,.45);
  box(-45.18,-44.79,worktopY,worktopY+.009,-29.326,-29.122,grate);
  box(-45.16,-44.81,worktopY+.008,worktopY+.011,-29.308,-29.147,charcoal);
  for (let i=0; i<10; i++) {
    const x = -45.15 + i*.035;
    box(x,x+.02,worktopY+.011,worktopY+.014,-29.301,-29.154,grate);
  }
  const vents = addHotDrinkMachines(group, DX, worktopY, DZ, MAXANISO);
  const cups = new THREE.InstancedMesh(new THREE.CylinderGeometry(.048,.034,.092,14,1,true), plaster,4);
  const cupPose = new THREE.Matrix4();
  for (let i=0; i<4; i++) {
    cupPose.makeTranslation(-44.37+DX,worktopY+.075+i*.028,-29.17+DZ);
    cups.setMatrixAt(i,cupPose);
  }
  group.add(cups);
  aisleSign('温かい飲み物 · BOISSONS CHAUDES', 2.45,.37,-45.52,2.21,-29.01,'#683728');
  const steam = createMarketSteam(group, vents);

  // Photoscanned Mixamo character already bundled with the game. Retargeted
  // idle keeps his arms down and gives the shopkeeper a natural living pose.
  const vendor = new THREE.Group();
  vendor.name = 'Vendeur japonais · Hikari Konbini';
  vendor.position.set(-36.13 + DX, 0.07, -30.92 + DZ);
  group.add(vendor);
  let vendorMixer = null;
  try {
    const guest = await loadGuestRig({
      model: './glb/visitors/ballroom/Leonard.glb',
      walk: './glb/visitors/ballroom/mixamo-clips.glb',
      idle: './glb/visitors/ballroom/mixamo-clips.glb',
      walkClipName: 'idle', idleClipName: 'idle',
      height: 1.77, recolor: 'keep', retarget: true, lit: true, renderer,
    });
    guest.scene.scale.setScalar(1.77 / guest.measured);
    vendor.add(guest.scene);
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(.18, .075),
      new THREE.MeshBasicMaterial({ color: 0xe9debb, side: THREE.DoubleSide }));
    badge.position.set(.11, 1.27, .191);
    vendor.add(badge);
    vendorMixer = new THREE.AnimationMixer(guest.scene);
    const idle = vendorMixer.clipAction(guest.idleClip);
    idle.timeScale = .72;
    idle.play();
    vendorMixer.update(0);
  } catch (error) {
    console.warn('[market] shopkeeper model could not load', error);
  }
  bw.add({ x0: -36.57 + DX, x1: -35.69 + DX, y0: 0.06, y1: 2.24,
    z0: -31.23 + DZ, z1: -30.65 + DZ,
    collide: true, prop: true, camBlock: true });

  // Warm, neutral task light makes faces, food and print legible against the
  // cool street. Retain neon only as an accent.
  const lights = [];
  for (const [x, z, color, intensity] of [
    [-45.2, -29.45, 0xffcea2, 26], [-44.0, -34.3, 0xffe3bc, 34],
    [-40.2, -36.5, 0xffe6ca, 35], [-36.5, -37.8, 0xffdfb7, 31],
    [-36.75, -30.1, 0xffd4a9, 31],
  ]) {
    const light = new THREE.PointLight(color, intensity, 7.1, 2);
    light.position.set(x + DX, 2.84, z + DZ);
    group.add(light);
    lights.push(light);
    box(x-.86,x+.86,3.39,3.47,z-.20,z+.20,walnut);
    box(x-.78,x+.78,3.365,3.39,z-.16,z+.16,warmDiffuser);
    for (const side of [-1,1])
      box(x+side*.64-.015,x+side*.64+.015,3.47,3.72,z-.015,z+.015,bronze);
  }
  // The exterior fixture sits below the entry sign and aims onto the
  // approach, keeping its light off the lettering and the upper facade.
  box(-41.8, -40.4, 2.72, 2.80, -27.49, -27.23, cladding);
  box(-41.75, -40.45, 2.70, 2.72, -27.42, -27.25,
    mat(0xffdfbc, 0, 0.62, 0xffdfbc, 0.5));
  const thresholdLight = new THREE.SpotLight(0xffd6ae, 34, 5.5, 0.62, 0.8, 2);
  thresholdLight.name = 'Hikari Konbini threshold light';
  thresholdLight.position.set(-41.1 + DX, 2.68, -27.28 + DZ);
  thresholdLight.target.position.set(-41.1 + DX, 0.15, -24.65 + DZ);
  group.add(thresholdLight, thresholdLight.target);
  lights.push(thresholdLight);

  for (const [material, geos] of batches) {
    const merged = geos.length === 1 ? geos[0] : BufferGeometryUtils.mergeGeometries(geos, false);
    if (merged) {
      const mesh = new THREE.Mesh(merged, material);
      group.add(mesh);
    }
  }
  const customers = createMarketCustomers(group,DX,DZ);
  const bounds = new THREE.Box3(
    new THREE.Vector3(-47.5+DX,0,-40.3+DZ),new THREE.Vector3(-34.2+DX,3.82,-27.4+DZ),
  );
  return {
    group, lights,
    addCustomers: sources => customers.add(sources,renderer),
    resolvePlayerMotion: (player,origin) => {
      if (bounds.distanceToPoint(origin)<3 || bounds.distanceToPoint(player.pos)<3)
        customers.resolvePlayerMotion(player,origin);
    },
    update(dt, camera, player) {
      const nearby = bounds.distanceToPoint(camera.position)<20;
      steam.update(dt,nearby);
      if (!nearby || dt<=0) return;
      vendorMixer?.update(dt);
      customers.update(dt,player);
    },
    dispose() {
      vendorMixer?.stopAllAction();
      if (vendorMixer) vendorMixer.uncacheRoot(vendorMixer.getRoot());
      customers.dispose();
    },
  };
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PANELS = 8;
const AROUND = PANELS * 8;
const RADIAL = 9;
const SKIRT = 3;
const RIM = 0.81; // The last part of the unwrapped texture covers the valance.

const STYLES = [
  { pattern: 'cabana', base: '#faecd1', dye: '#d97459', thread: '#9a4032', edge: '#a94b38', piping: '#f5cb92' },
  { pattern: 'riviera', base: '#f8ead2', dye: '#267180', thread: '#244d59', edge: '#1e535f', piping: '#edbc71' },
  { pattern: 'sunset', base: '#f5d894', dye: '#c06841', thread: '#995934', edge: '#ae563d', piping: '#fae5b3' },
  { pattern: 'gingham', base: '#f1ead4', dye: '#6f9781', thread: '#557868', edge: '#446d61', piping: '#e4c990' },
  { pattern: 'shell', base: '#f3d9ce', dye: '#bf6471', thread: '#923b55', edge: '#983f59', piping: '#ffdbac' },
];

function canvas2D(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d');
}

function weaveCanvas() {
  const ctx = canvas2D(128, 128);
  const image = ctx.createImageData(128, 128);
  let seed = 7949;
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const warp = (x % 4 === 0 ? 13 : -4) * (y % 4 < 2 ? 1 : .45);
      const weft = (y % 4 === 0 ? 13 : -4) * (x % 4 < 2 ? .45 : 1);
      const tone = 128 + warp + weft + (seed >>> 28) - 7;
      const index = (x + y * 128) * 4;
      image.data[index] = image.data[index + 1] = image.data[index + 2] = tone;
      image.data[index + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return ctx.canvas;
}

function fabricTexture(style, weave) {
  const width = 1024, height = 256, panel = width / PANELS;
  const rim = height * RIM;
  const ctx = canvas2D(width, height);
  const fill = (color, x, y, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  fill(style.base, 0, 0, width, height);

  if (style.pattern === 'gingham') {
    ctx.globalAlpha = .47;
    for (let i = 0; i < 32; i += 2) fill(style.dye, i * width / 32, 0, width / 32, rim);
    for (let i = 0; i < 12; i += 2) fill(style.dye, 0, i * rim / 12, width, rim / 12);
    ctx.globalAlpha = 1;
  } else if (style.pattern === 'sunset') {
    fill(style.dye, 0, .56 * rim, width, .095 * rim);
    fill(style.dye, 0, .72 * rim, width, .035 * rim);
    fill(style.thread, 0, .89 * rim, width, .020 * rim);
    fill(style.dye, 0, .93 * rim, width, .08 * rim);
  } else {
    for (let i = 0; i < PANELS; i++) {
      const x = i * panel;
      if (i % 2 === 0) fill(style.dye, x, 0, panel, rim);
      const accent = i % 2 === 0 ? style.base : style.dye;
      if (style.pattern === 'shell') {
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.5;
        for (const spread of [.18, .27, .36]) {
          ctx.beginPath();
          ctx.ellipse(x + panel / 2, rim * .86, panel * spread, rim * spread * .42, 0, Math.PI, 2 * Math.PI);
          ctx.stroke();
        }
      } else {
        const stripe = style.pattern === 'riviera' ? 3.7 : 6;
        fill(accent, x + .085 * panel, 0, stripe, rim);
        fill(accent, x + .915 * panel - stripe, 0, stripe, rim);
      }
    }
  }

  fill(style.edge, 0, rim, width, height - rim);
  if (style.pattern === 'cabana' || style.pattern === 'riviera') {
    for (let i = 1; i < PANELS; i += 2) {
      fill(style.base, i * panel, rim, panel, height - rim);
    }
  }
  fill(style.thread, 0, rim - 2, width, 3.5);
  fill(style.piping, 0, rim + 3, width, 3.2);
  fill(style.piping, 0, height - 6, width, 3.2);

  // The gore seams and hems are stitched into the print, with a woven grain
  // shared by the five fabrics.
  ctx.strokeStyle = 'rgba(58,36,26,.36)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= PANELS; i++) {
    const x = i * panel;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,244,218,.7)';
  ctx.lineWidth = 1.1;
  ctx.setLineDash([2.5, 3.4]);
  for (let i = 0; i < PANELS; i++) {
    const x = i * panel + 3.8;
    ctx.beginPath();
    ctx.moveTo(x, 6);
    ctx.lineTo(x, rim - 4);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, height - 8);
  ctx.lineTo(width, height - 8);
  ctx.stroke();

  ctx.globalCompositeOperation = 'soft-light';
  ctx.globalAlpha = .66;
  ctx.fillStyle = ctx.createPattern(weave, 'repeat');
  ctx.fillRect(0, 0, width, height);
  const texture = new THREE.CanvasTexture(ctx.canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function crownHeight(radius) {
  return 1 - .24 * radius - .76 * radius * radius;
}

function createCanopy() {
  const positions = [], uv = [], indices = [], flutter = [];
  const stride = AROUND + 1;
  for (let row = 0; row <= RADIAL + SKIRT; row++) {
    const r = Math.min(row / RADIAL, 1);
    const hem = Math.max(0, row - RADIAL) / SKIRT;
    for (let i = 0; i <= AROUND; i++) {
      const s = i / AROUND;
      const a = i % AROUND / AROUND * Math.PI * 2;
      const panelBow = Math.sin(Math.PI * ((s * PANELS) % 1)) ** 2;
      const radial = .5 * r * (1 - .055 * r ** 4 * panelBow) + hem * .012;
      const height = crownHeight(r) - .066 * r * Math.sin(r * 2.76) * panelBow
        - hem * (.060 + .081 * panelBow);
      const x = Math.sin(a) * radial, z = Math.cos(a) * radial;
      positions.push(x, height, z);
      uv.push(s, 1 - (r * RIM + hem * (1 - RIM)));

      // The crown and ribs tension the fabric. The loose lower hem still
      // flutters at the seams where it is hanging clear of the struts.
      const loose = r * r * panelBow;
      const phase = 7.3 * x - 5.2 * z + 2.7 * r;
      const ripple = 15.1 * x + 7.7 * z - 4.2 * hem;
      const billow = loose * .061 + hem * .029;
      const edge = loose * .017 + hem * .028;
      flutter.push(
        Math.cos(phase) * billow, Math.sin(phase) * billow,
        Math.cos(ripple) * edge, Math.sin(ripple) * edge,
        hem * .13 * Math.sin(a), hem * .13 * Math.cos(a),
      );

      if (row === 0 || i === 0) continue;
      const k = row * stride + i;
      const inner = k - stride;
      if (row > 1) indices.push(inner - 1, k - 1, inner);
      indices.push(inner, k - 1, k);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.attributes.normal.setUsage(THREE.DynamicDrawUsage);
  geo.computeBoundingBox();
  geo.boundingBox.expandByVector(new THREE.Vector3(.025, .16, .025));
  geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
  geo.userData.animatedFabric = true;
  return { geo, rest: new Float32Array(positions), flutter: new Float32Array(flutter) };
}

function animateCanopy({ geo, rest, flutter }, time, phase, gust) {
  const first = time * 2.4 + phase, second = time * 6.7 - phase * 1.6;
  const a = Math.sin(first), b = Math.cos(first), c = Math.sin(second), d = Math.cos(second);
  const attr = geo.attributes.position;
  const position = attr.array;
  const firstRing = AROUND + 1;
  for (let p = firstRing * 3, f = firstRing * 6; p < rest.length; p += 3, f += 6) {
    const movement = gust * (a * flutter[f] + b * flutter[f + 1])
      + c * flutter[f + 2] + d * flutter[f + 3];
    position[p] = rest[p] + movement * flutter[f + 4];
    position[p + 1] = rest[p + 1] + movement;
    position[p + 2] = rest[p + 2] + movement * flutter[f + 5];
  }
  attr.needsUpdate = true;
  geo.computeVertexNormals();
  const normals = geo.attributes.normal;
  const joined = new THREE.Vector3();
  for (let i = 0; i <= AROUND; i++) normals.setXYZ(i, 0, 1, 0);
  for (let row = 1; row <= RADIAL + SKIRT; row++) {
    const left = row * (AROUND + 1), right = left + AROUND;
    joined.set(
      normals.getX(left) + normals.getX(right),
      normals.getY(left) + normals.getY(right),
      normals.getZ(left) + normals.getZ(right),
    ).normalize();
    normals.setXYZ(left, joined.x, joined.y, joined.z);
    normals.setXYZ(right, joined.x, joined.y, joined.z);
  }
  normals.needsUpdate = true;
}

function makeRibs() {
  const ribs = [];
  for (let i = 0; i < PANELS; i++) {
    const angle = i * Math.PI * 2 / PANELS;
    const points = [];
    for (let j = 0; j <= 5; j++) {
      const r = .04 + j * .188;
      points.push(new THREE.Vector3(.5 * r * Math.sin(angle), crownHeight(r) - .038, .5 * r * Math.cos(angle)));
    }
    ribs.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 10, .004, 5));
  }
  const geometry = mergeGeometries(ribs);
  geometry.userData.visualOnly = true;
  for (const rib of ribs) rib.dispose();
  const material = new THREE.MeshStandardMaterial({ color: 0xb9a17c, roughness: .63, metalness: .16 });
  return { geometry, material };
}

export function createBeachParasols() {
  const weave = weaveCanvas();
  const bump = new THREE.CanvasTexture(weave);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(10, 5);
  bump.anisotropy = 4;
  const designs = STYLES.map(style => {
    const canopy = createCanopy();
    const map = fabricTexture(style, weave);
    const material = new THREE.MeshStandardMaterial({
      map, bumpMap: bump, bumpScale: .011, roughness: .88, side: THREE.DoubleSide,
    });
    return { ...canopy, material };
  });
  const ribs = makeRibs();
  function update(time) {
    const gust = .82 + .23 * Math.sin(time * .57) + .11 * Math.sin(time * 1.38 + .4);
    for (let i = 0; i < designs.length; i++) animateCanopy(designs[i], time, i * 1.23, gust);
  }
  update(0);
  return {
    designs, ribs, update,
    disposables: [bump, ribs.geometry, ribs.material, ...designs.flatMap(({ geo, material }) => [geo, material, material.map])],
  };
}

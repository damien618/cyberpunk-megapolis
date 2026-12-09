import * as THREE from 'three';

function texture(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return map;
}

export function ceramicTiles() {
  // Eight courses of 15 × 7.5 cm tiles with staggered joints.
  const map = texture(512, 512, c => {
    c.fillStyle = '#aaa699';
    c.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 8; row++) {
      for (let column = -1; column < 4; column++) {
        const x = column * 128 + (row % 2) * 64;
        const y = row * 64;
        const tone = 225 + ((row * 19 + (column + 4) * 27) % 12);
        c.fillStyle = '#f9f8ef';
        c.fillRect(x + 2, y + 2, 124, 60);
        c.fillStyle = '#bdb9ac';
        c.fillRect(x + 5, y + 9, 121, 53);
        const glaze = c.createLinearGradient(0, y + 8, 0, y + 56);
        glaze.addColorStop(0, '#f6f4eb');
        glaze.addColorStop(.24, `rgb(${tone},${tone - 2},${tone - 9})`);
        glaze.addColorStop(1, `rgb(${tone - 5},${tone - 7},${tone - 14})`);
        c.fillStyle = glaze;
        c.fillRect(x + 7, y + 8, 114, 48);
      }
    }
  });
  return new THREE.MeshStandardMaterial({
    map, color: 0xefeee5, roughness: .61, emissive: 0xc3bbab,
    emissiveMap: map, emissiveIntensity: .28, side: THREE.DoubleSide,
  });
}

export function tactilePaving(repeats) {
  const map = texture(192, 256, c => {
    c.fillStyle = '#b89c60';
    c.fillRect(0, 0, 192, 256);
    for (const y of [59, 128, 197]) {
      const relief = c.createRadialGradient(91, y - 6, 3, 98, y + 3, 27);
      relief.addColorStop(0, '#d7bd81');
      relief.addColorStop(.63, '#cfb477');
      relief.addColorStop(.80, '#ac8c55');
      relief.addColorStop(1, '#b89c60');
      c.fillStyle = relief;
      c.beginPath();
      c.arc(98, y + 3, 27, 0, Math.PI * 2);
      c.fill();
    }
  });
  // Mipmaps resolve the raised dots to an even band along the distant platform.
  map.repeat.x = repeats;
  map.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.MeshStandardMaterial({
    map, roughness: .88, emissive: 0xbb9f69, emissiveMap: map, emissiveIntensity: .25,
  });
}

export function mineralSurface(base, grain, joints, size) {
  const map = texture(512, 512, c => {
    c.fillStyle = base;
    c.fillRect(0, 0, 512, 512);
    let state = 23;
    const random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    for (let i = 0; i < 14500; i++) {
      c.fillStyle = grain[i % grain.length];
      const width = .6 + random() * size;
      c.fillRect(random() * 512, random() * 512, width, width * (.4 + random() * .55));
    }
    if (!joints) return;
    c.fillStyle = joints;
    for (let i = 0; i < 512; i += 128) {
      c.globalAlpha = .57;
      c.fillRect(i, 0, 3, 512);
      c.fillRect(0, i, 512, 3);
      c.globalAlpha = 1;
      c.fillRect(i + 1, 0, 1, 512);
      c.fillRect(0, i + 1, 512, 1);
    }
  });
  return new THREE.MeshStandardMaterial({
    map, roughness: .85, emissiveMap: map, emissive: 0xaaa39a, emissiveIntensity: .27,
  });
}

export function benchTimber() {
  const map = texture(512, 64, c => {
    c.fillStyle = '#b78351';
    c.fillRect(0, 0, 512, 64);
    c.lineWidth = .7;
    for (let i = 0; i < 42; i++) {
      const y = i * 1.55;
      const drift = Math.sin(i * 1.73) * 3;
      c.strokeStyle = i % 3 === 0 ? '#e7bc834f' : '#623b2740';
      c.beginPath();
      c.moveTo(0, y);
      c.bezierCurveTo(148, y + drift, 351, y - drift * .6, 512, y + drift * .3);
      c.stroke();
    }
  });
  return new THREE.MeshStandardMaterial({
    map, roughness: .58, emissiveMap: map, emissive: 0xc18e62, emissiveIntensity: .30,
  });
}

export function stationPoster(garden) {
  const map = texture(384, 512, c => {
    const sky = c.createLinearGradient(0, 0, 0, 512);
    sky.addColorStop(0, garden ? '#153a32' : '#27314b');
    sky.addColorStop(1, garden ? '#a4a965' : '#b86854');
    c.fillStyle = sky;
    c.fillRect(0, 0, 384, 512);
    c.fillStyle = garden ? '#ebd993' : '#f1b881';
    c.beginPath();
    c.arc(garden ? 276 : 266, 229, 61, 0, 2 * Math.PI);
    c.fill();
    c.fillStyle = garden ? '#31574a' : '#252c47';
    for (let i = 0; i < 15; i++) {
      const x = 26 * i, peak = 290 + ((i * 43) % 110);
      if (garden) {
        c.beginPath();
        c.moveTo(x + 15, peak);
        c.lineTo(x - 25, 490);
        c.lineTo(x + 60, 490);
        c.fill();
      } else {
        c.fillRect(x, peak, 21, 512 - peak);
      }
    }
    c.fillStyle = '#f5ead1';
    c.font = 'bold 17px sans-serif';
    c.fillText(garden ? 'VILLE DE MEGAPOLIS' : 'CINÉMA PANORAMA', 27, 44);
    c.font = 'bold 54px sans-serif';
    c.fillText(garden ? 'Jardins' : 'NUITS', 24, 111);
    c.fillText(garden ? 'suspendus' : 'D’ÉTÉ', 24, 171);
    c.font = 'bold 15px sans-serif';
    c.fillText(garden ? 'PARC MUNICIPAL' : 'CYCLE EN PLEIN AIR', 27, 475);
  });
  return new THREE.MeshBasicMaterial({ map, color: 0xc9c5b7 });
}

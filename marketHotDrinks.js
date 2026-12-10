import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function roundedProfile(path, x, y, width, height, radius) {
  const left = x - width / 2, right = x + width / 2;
  const bottom = y - height / 2, top = y + height / 2;
  path.moveTo(left + radius, bottom);
  path.lineTo(right - radius, bottom);
  path.quadraticCurveTo(right, bottom, right, bottom + radius);
  path.lineTo(right, top - radius);
  path.quadraticCurveTo(right, top, right - radius, top);
  path.lineTo(left + radius, top);
  path.quadraticCurveTo(left, top, left, top - radius);
  path.lineTo(left, bottom + radius);
  path.quadraticCurveTo(left, bottom, left + radius, bottom);
  path.closePath();
}

function controlDisplay(title, status, anisotropy) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const c = canvas.getContext('2d');
  c.fillStyle = '#172423';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#f5dcad';
  c.font = '700 52px system-ui, sans-serif';
  c.fillText(title, 24, 67, 464);
  c.fillStyle = '#a9cebd';
  c.font = '600 30px system-ui, sans-serif';
  c.fillText(status, 24, 116);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;
  return new THREE.MeshStandardMaterial({
    map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: .7, roughness: .36,
  });
}

export function addHotDrinkMachines(group, dx, dy, dz, anisotropy) {
  const mat = (color, roughness, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const clay = mat(0xaa5e49,.32);
  const sage = mat(0x567c70,.36);
  const cream = mat(0xdac6a6,.35);
  const dark = mat(0x252928,.58);
  const satin = mat(0xa3a59b,.37,.45);
  const brass = mat(0xba9561,.36,.48);
  const coffee = mat(0x512d19,.3);
  const light = new THREE.MeshStandardMaterial({
    color:0xf4ca8e, emissive:0xffba70, emissiveIntensity:1.15, roughness:.5,
  });
  const batches = new Map();
  const coffeeUnit = [-46.12, -28.865];
  const waterUnit = [-44.985, -28.88];

  // Appliances are drawn with +Z toward the customer, then turned into the aisle.
  function add(unit, material, geometry, x, y, z) {
    if (geometry.index) {
      const indexed = geometry;
      geometry = indexed.toNonIndexed();
      indexed.dispose();
    }
    geometry.rotateY(Math.PI);
    geometry.translate(unit[0] + dx - x, dy + y, unit[1] + dz - z);
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(geometry);
  }
  function body(unit, material, x, y, z, width, height, depth, radius, opening) {
    const bevel = Math.min(radius * .2, depth * .23);
    const shape = new THREE.Shape();
    roundedProfile(shape, 0, 0, width - 2 * bevel, height - 2 * bevel, radius - bevel);
    if (opening) {
      const hole = new THREE.Path();
      roundedProfile(hole, ...opening);
      shape.holes.push(hole);
    }
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: depth - 2 * bevel, bevelThickness: bevel, bevelSize: bevel,
      bevelSegments: 3, curveSegments: 5,
    });
    geometry.translate(0, 0, -depth / 2 + bevel);
    add(unit, material, geometry, x, y, z);
  }
  function cylinder(unit, material, x, y, z, radius, height, facingFront = false) {
    const geometry = new THREE.CylinderGeometry(radius, radius, height, 24);
    if (facingFront) geometry.rotateX(Math.PI / 2);
    add(unit, material, geometry, x, y, z);
  }
  function controls(unit, x, y, z, title, status) {
    body(unit, dark, x, y, z, .30, .092, .019, .025);
    add(unit, controlDisplay(title, status, anisotropy),
      new THREE.PlaneGeometry(.245, .069), x, y, z + .01);
    cylinder(unit, satin, x - .214, y, z, .039, .017, true);
    cylinder(unit, light, x - .214, y, z + .01, .029, .008, true);
    cylinder(unit, dark, x - .214, y, z + .015, .023, .009, true);
  }

  // Terracotta espresso machine with a recessed, lit cup bay.
  body(coffeeUnit, dark, 0,.025,0, .94,.05,.51,.025);
  body(coffeeUnit, clay, 0,.34,0, 1.02,.64,.54,.092, [0,-.116,.74,.336,.058]);
  body(coffeeUnit, dark, 0,.235,-.15, .81,.38,.096,.06);
  body(coffeeUnit, satin, 0,.088,.134, .70,.047,.337,.018);
  body(coffeeUnit, dark, 0,.112,.153, .636,.014,.274,.007);
  for (let i=0; i<10; i++) {
    const rib = new THREE.BoxGeometry(.035,.008,.252);
    add(coffeeUnit, satin, rib, (i-4.5)*.059,.121,.153);
  }
  body(coffeeUnit, cream, 0,.541,.272, .84,.126,.024,.044);
  controls(coffeeUnit, .064,.541,.294,'CAFÉ','PRÊT');
  body(coffeeUnit, light, 0,.374,.087, .54,.012,.021,.005);
  cylinder(coffeeUnit, satin, 0,.34,.19,.076,.064);
  cylinder(coffeeUnit, brass, 0,.296,.206,.036,.038);
  body(coffeeUnit, dark, 0,.66,-.054, .64,.016,.316,.008);
  for (let i=0; i<5; i++) {
    const rail = new THREE.BoxGeometry(.515,.006,.014);
    add(coffeeUnit, satin, rail, 0,.672,(i-2)*.049-.054);
  }

  const cup = new THREE.LatheGeometry([
    new THREE.Vector2(0,0), new THREE.Vector2(.043,0), new THREE.Vector2(.053,.081),
    new THREE.Vector2(.05,.088), new THREE.Vector2(.045,.088),
    new THREE.Vector2(.041,.079), new THREE.Vector2(.034,.009), new THREE.Vector2(0,.009),
  ], 28);
  add(coffeeUnit, cream, cup, 0,.125,.211);
  add(coffeeUnit, cream, new THREE.TorusGeometry(.025,.007,8,18), .055,.169,.211);
  cylinder(coffeeUnit, coffee, 0,.199,.211,.043,.004);

  // Sage hot-water dispenser. Its spout projects over the worktop grate.
  body(waterUnit, dark, 0,.018,-.003, .536,.036,.458,.018);
  body(waterUnit, sage, 0,.253,0, .582,.476,.488,.083);
  body(waterUnit, cream, 0,.502,-.001, .577,.085,.482,.038);
  body(waterUnit, dark, 0,.544,-.056, .244,.010,.09,.005);
  body(waterUnit, satin, 0,.553,-.056, .175,.017,.024,.008);
  controls(waterUnit, .036,.407,.25,'EAU CHAUDE','90 °C');
  body(waterUnit, dark, 0,.281,.264, .255,.11,.057,.032);
  body(waterUnit, satin, 0,.276,.316, .107,.056,.124,.022);
  cylinder(waterUnit, brass, 0,.232,.36,.033,.049);
  body(waterUnit, light, .209,.217,.245, .012,.091,.012,.005);
  body(waterUnit, dark, 0,.545,.019, .108,.009,.071,.004);

  const fixtures = new THREE.Group();
  fixtures.name = 'Hikari Konbini · café et eau chaude';
  for (const [material, pieces] of batches) {
    const geometry = mergeGeometries(pieces);
    pieces.forEach(piece => piece.dispose());
    fixtures.add(new THREE.Mesh(geometry, material));
  }
  group.add(fixtures);
  return [
    [coffeeUnit[0]+dx,dy+.214,coffeeUnit[1]+dz-.211],
    [waterUnit[0]+dx,dy+.55,waterUnit[1]+dz-.019],
  ];
}

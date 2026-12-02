import * as THREE from 'three';

const ROOMS = {
  tattoo:   { art: 0, wall: 0xd5c8bb, trim: 0x27343a, floor: 'terrazzo', title: 'TRADITIONAL FLASH', detail: 'WALK-INS WELCOME' },
  shades:   { art: 1, wall: 0xe7ded0, trim: 0x346d70, floor: 'oak',     title: 'SUNGLASSES', detail: 'POLARIZED  /  CLASSIC FRAMES' },
  tees:     { art: 2, wall: 0xe9dbc0, trim: 0x773c2c, floor: 'concrete', title: 'BOARDWALK PRINT SHOP', detail: 'VENICE  •  CALIFORNIA' },
  surf:     { art: 3, wall: 0xd8ded2, trim: 0x2a5862, floor: 'concrete', title: 'SURF & SKATE', detail: 'LOCAL DECKS  /  LONGBOARDS' },
  henna:    { art: 4, wall: 0xecd8bd, trim: 0x8c4d34, floor: 'oak',     title: 'HENNA STUDIO', detail: 'BOTANICAL DESIGNS  /  HAND PAINTED' },
  pizza:    { art: 5, wall: 0xf1dfc8, trim: 0x763225, floor: 'checker', title: 'PIZZA BY THE SLICE', detail: 'CHEESE  /  PEPPERONI  /  SICILIAN' },
  vintage:  { art: 6, wall: 0xe4cdb0, trim: 0x56434b, floor: 'walnut',  title: 'BOARDWALK VINTAGE', detail: 'RECORDS  /  DENIM  /  SECONDHAND' },
  souvenir: { art: 7, wall: 0xefe4ca, trim: 0x405e60, floor: 'terrazzo', title: 'VENICE SOUVENIRS', detail: 'POSTCARDS  /  GIFTS  /  BEACH MEMORIES' },
};

export function createBeachShopInteriors({ box, shape, prop, G, tex, ntex, canvasMat, keep }) {
  // Share the surface maps across rooms. Colour and trim communicate each
  // trade while the normal maps keep plaster, wood and tile readable up close.
  const plaster = tex('./textures/nature/stucco_diff.jpg', 4, 2);
  const plasterNormal = ntex('./textures/nature/stucco_n.jpg', 4, 2);
  const wood = tex('./textures/nature/wood_diff.jpg', 4, 2);
  const woodNormal = ntex('./textures/nature/wood_n.jpg', 4, 2);
  const material = options => keep(new THREE.MeshStandardMaterial(options));
  const painted = color => material({
    color, map: plaster, normalMap: plasterNormal, normalScale: new THREE.Vector2(.42, .42), roughness: .88,
  });
  const timber = color => material({ color, map: wood, normalMap: woodNormal, roughness: .77 });
  const warmWhite = painted(0xe4dcc8);
  const walnut = timber(0xb28b69);
  const oak = timber(0xe8c59d);
  const metal = material({ color: 0x373a38, metalness: .32, roughness: .52 });
  const brick = material({
    map: tex('./textures/CP_Brick_Wall_A.webp', 2, 1),
    normalMap: ntex('./textures/CP_Brick_Wall_N.webp', 2, 1),
    normalScale: new THREE.Vector2(.49, .49), roughness: .92,
  });
  const bulb = material({ color: 0xffe6be, emissive: 0xffd099, emissiveIntensity: .65 });
  const floor = {
    oak,
    walnut,
    concrete: material({
      color: 0xe8decb, map: tex('./textures/CP_Concrete_02_A.webp', 4, 2),
      normalMap: ntex('./textures/CP_Concrete_02_N.webp', 4, 2),
      normalScale: new THREE.Vector2(.60, .60), roughness: .89,
    }),
    checker: keep(canvasMat(512, 256, (g, w, h) => {
      g.fillStyle = '#b9aa94';
      g.fillRect(0, 0, w, h);
      for (let row = 0; row < 8; row++) for (let col = 0; col < 16; col++) {
        const color = (row + col) % 2 ? ['#ddd3bd','#e4dac7','#e8deca'] : ['#454a49','#51544e','#484743'];
        g.fillStyle = color[(col * 5 + row * 7) % color.length];
        g.fillRect(col * 32 + 1, row * 32 + 1, 30, 30);
      }
    })),
    terrazzo: keep(canvasMat(768, 384, (g, w, h) => {
      g.fillStyle = '#c9baaa';
      g.fillRect(0, 0, w, h);
      let seed = 327;
      const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
      const chips = ['#e9dfca','#9b887a','#65655c','#dfc098','#af795f'];
      for (let i = 0; i < 14500; i++) {
        const x = random() * w, y = random() * h, r = .5 + random() * 2.1;
        g.fillStyle = chips[i % chips.length];
        g.beginPath();
        g.moveTo(x, y - r);
        g.lineTo(x + r, y);
        g.lineTo(x + r * .35, y + r);
        g.lineTo(x - r, y + r * .5);
        g.fill();
      }
    })),
  };

  const print = material({ map: tex('./textures/beach-shop-prints.jpg'), roughness: .88 });
  const finishes = new Map();
  for (const room of Object.values(ROOMS)) {
    const { art, title, detail } = room;
    const geo = keep(new THREE.PlaneGeometry(1, 1));
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      // A small inset keeps the neighbouring print out of the texture filter.
      uv.setXY(i, (art % 4 + .018 + uv.getX(i) * .964) / 4,
        (1 - Math.floor(art / 4) + .018 + uv.getY(i) * .964) / 2);
    }
    const sign = keep(canvasMat(1024, 192, (g, w, h) => {
      g.fillStyle = '#' + room.trim.toString(16).padStart(6, '0');
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#cfb99a';
      g.lineWidth = 3;
      g.strokeRect(14, 14, w - 28, h - 28);
      g.fillStyle = '#fbf2da';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'bold 68px Georgia';
      g.fillText(title, w / 2, 73, w - 72);
      g.font = 'bold 30px sans-serif';
      g.fillText(detail, w / 2, 135, w - 64);
    }));
    finishes.set(room, { wall: painted(room.wall), trim: painted(room.trim), geo, sign });
  }

  return function shopInterior(kind, width, entrance, back) {
    const room = ROOMS[kind];
    const { wall, trim, geo, sign } = finishes.get(room);
    const innerWidth = width - .60;
    const roomDepth = back - entrance;
    const middleZ = (back + entrance) / 2;
    const ceiling = 3.75;
    const backWall = back - .10;

    box(floor[room.floor], 0, .034, middleZ, innerWidth, .068, roomDepth);
    box(warmWhite, 0, ceiling + .10, middleZ, innerWidth, .20, roomDepth);
    box(kind === 'vintage' ? brick : wall, 0, ceiling / 2 + .05, backWall + .05, innerWidth, ceiling - .10, .10);
    for (const direction of [-1, 1]) {
      const wallX = direction * (innerWidth / 2 - .025);
      box(wall, wallX, ceiling / 2 + .05, middleZ - .05, .05, ceiling - .10, roomDepth - .10);
      box(trim, wallX - direction * .042, .575, middleZ - .07, .039, 1.01, roomDepth - .14);
      box(walnut, wallX - direction * .053, 1.09, middleZ - .07, .059, .06, roomDepth - .14);
    }

    if (kind === 'pizza') {
      // Modular tiled backsplash and dark grout behind the counter.
      box(trim, 0, .82, backWall - .022, innerWidth - .15, 1.43, .04);
      for (let row = 0; row < 6; row++) for (let col = -12; col <= 12; col++) {
        const pitch = (innerWidth - .25) / 25;
        box(row === 4 ? trim : warmWhite, col * pitch, .21 + row * .216, backWall - .047, pitch - .013, .204, .012);
      }
    } else {
      box(walnut, 0, .63, backWall - .028, innerWidth - .09, 1.12, .05);
      box(walnut, 0, 1.20, backWall - .045, innerWidth - .10, .055, .086);
      const boards = Math.ceil((innerWidth - .12) / .42);
      const pitch = (innerWidth - .12) / boards;
      for (let i = 0; i < boards; i++)
        box(kind === 'surf' || kind === 'shades' ? oak : trim,
          (i - (boards - 1) / 2) * pitch, .63, backWall - .061, pitch - .014, 1.08, .03);
    }

    // The print, its frame and the transom sign are on separate surfaces.
    const artX = kind === 'pizza' ? -width * .27 : 0;
    const artWidth = kind === 'surf' ? 2.15 : 1.93;
    box(walnut, artX, 2.11, backWall - .08, artWidth + .12, 1.82, .11);
    shape(geo, print, artX, 2.11, backWall - .141, artWidth, 1.70, 1, { ry: Math.PI });
    box(trim, 0, 3.30, backWall - .077, innerWidth * .66, .53, .10);
    shape(G.card, sign, 0, 3.30, backWall - .135, innerWidth * .64, .48, 1, { ry: Math.PI });
    // Threshold and timber portal above the open shopfront.
    box(walnut, 0, .036, entrance - .055, innerWidth - .08, .069, .11);
    box(walnut, 0, ceiling - .10, entrance + .08, innerWidth - .08, .26, .21);
    for (const dx of [-innerWidth / 2 + .10, innerWidth / 2 - .10])
      box(walnut, dx, 1.8, entrance + .08, .12, 3.48, .21);

    // Low-profile pendants point toward the merchandise rather than putting
    // an emissive slab across the arcade.
    for (const x of [-innerWidth * .27, innerWidth * .27]) {
      shape(G.cylBase, metal, x, 3.28, middleZ, .035, .47, .035);
      shape(G.cyl, metal, x, 3.25, middleZ, .46, .10, .46);
      shape(G.disc, bulb, x, 3.188, middleZ, .36, .025, .36);
    }

    const shelf = (x, y, w, z = backWall - .27, d = .42) => {
      prop(() => {
        box(oak, x, y - .024, z, w, .048, d);
        for (const side of [-1, 1])
          box(metal, x + side * (w / 2 - .12), y - .14, z + d * .27, .04, .22, .09);
      });
    };
    const cabinet = (x, z, w, d, h) => {
      prop(() => {
        box(trim, x, (h + .07) / 2, z, w, h - .07, d);
        box(walnut, x, h + .035, z, w + .08, .07, d + .08);
        for (let i = 0; i < Math.round(w / .53); i++)
          box(oak, x - w / 2 + .265 + i * .53, h * .53, z - d / 2 - .012, .038, h * .57, .025);
      });
      return h + .07;
    };
    const sideSign = (mat, side) => {
      const x = side * (innerWidth / 2 - .09);
      box(walnut, x, 2.16, entrance + .64, .06, .53, 1.13);
      shape(G.card, mat, x - side * .036, 2.16, entrance + .64, 1.04, .46, 1, { ry: -side * Math.PI / 2 });
    };
    return { shelf, cabinet, sideSign, backWall };
  };
}

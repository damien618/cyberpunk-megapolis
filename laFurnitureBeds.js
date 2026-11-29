// laFurnitureBeds.js — Contemporary California Villa bedroom & bench builders.
// Pure procedural kit module: consumes { F, G, FG, M, frame, asProp, box, shape,
// contact, furnitureInteraction } from main-LA.js so all instances batch cleanly.

export function createBedFurniture(kit) {
  const {
    F, G, FG, M,
    frame, asProp, box, shape, contact, furnitureInteraction,
  } = kit;

  // Shared Architectural Digest bench builder (splayed tapered wood legs with
  // bronze ferrules, H-stretcher, beveled rail, piped cushion & saddle straps).
  function buildStrapBench(w, d, {
    seatH = 0.43,
    cushionMat = M.fabricOlive,
    woodMat = M.walnut,
    weltMat = M.linen,
    strapMat = M.fabricWarm,
  } = {}) {
    contact(w + 0.36, d + 0.34);

    const padH = 0.108;
    const railH = 0.054;
    const legH = seatH - padH - railH * 0.55;
    const lxOff = w / 2 - 0.115;
    const lzOff = d / 2 - 0.072;
    const splayX = 0.065;
    const splayZ = 0.065;

    // 4 splayed tapered legs + brushed bronze foot shoes
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const lx = sx * lxOff;
        const lz = sz * lzOff;
        const rot = { rx: -splayX * sz, rz: splayZ * sx };
        shape(FG.taperedLeg, woodMat, lx, F, lz, 0.050, legH + 0.022, 0.050, rot);
        shape(G.cylBase, M.bronze, lx, F, lz, 0.032, 0.044, 0.032, rot);
      }
      // Side cross-stretchers
      shape(
        G.cyl, woodMat,
        sx * (lxOff - 0.012), F + legH * 0.44, 0,
        0.022, d - 0.165, 0.022,
        { rx: Math.PI / 2 },
      );
    }
    // Brushed bronze center tie rod
    shape(
      G.cyl, M.bronze,
      0, F + legH * 0.44, 0,
      0.016, (lxOff - 0.012) * 2, 0.016,
      { rz: Math.PI / 2 },
    );

    // Beveled solid wood seat apron
    const railY = F + legH + railH * 0.5;
    shape(FG.bevelBox, woodMat, 0, railY, 0, w - 0.018, railH, d - 0.018);

    // Crowned upholstered bolster cushion + upper/lower perimeter welt cords
    const padY = F + seatH - padH * 0.5;
    const padW = w - 0.008;
    const padD = d - 0.008;
    shape(FG.benchPad, cushionMat, 0, padY, 0, padW, padH, padD);
    shape(FG.pipingLoop, weltMat, 0, F + seatH - 0.018, 0, padW - 0.012, 1, padD - 0.012);
    shape(FG.pipingLoop, weltMat, 0, padY - padH * 0.34, 0, padW - 0.012, 1, padD - 0.012);

    // Twin wraparound saddle-leather / architectural straps + bronze buckles
    for (const sx of [-1, 1]) {
      const bx = sx * (w * 0.27);
      shape(FG.bevelBox, strapMat, bx, padY - 0.004, 0, 0.044, padH + 0.016, padD + 0.010);
      for (const sz of [-1, 1]) {
        shape(
          FG.bevelBox, M.bronze,
          bx, railY + 0.004, sz * (d / 2 - 0.002),
          0.054, 0.026, 0.012,
        );
      }
    }
  }

  const bedroomBench = asProp(function bedroomBench(w = 1.56, d = 0.44) {
    const clampedD = Math.min(d, 0.45);
    buildStrapBench(w, clampedD, {
      seatH: 0.43,
      cushionMat: M.fabricOlive,
      woodMat: M.walnut,
      weltMat: M.fabric,
      strapMat: M.fabricWarm,
    });
  });

  const foyerBench = asProp(function foyerBench(w = 1.4, d = 0.42, cushionMat = M.fabricWarm) {
    buildStrapBench(w, d, {
      seatH: 0.46,
      cushionMat,
      woodMat: M.teak,
      weltMat: M.linen,
      strapMat: M.walnut,
    });
  });

  const nightstand = asProp(function nightstand() {
    contact(0.80, 0.70);

    const W = 0.56;
    const D = 0.45;
    const legH = 0.16;
    const caseH = 0.36;
    const caseY = F + legH + caseH * 0.5; // F + 0.34

    // 4 slender splayed walnut legs + bronze ferrules + slim stretcher rails
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const lx = sx * 0.215;
        const lz = sz * 0.16;
        const rot = { rx: -0.05 * sz, rz: 0.05 * sx };
        shape(FG.taperedLeg, M.walnut, lx, F, lz, 0.042, legH + 0.02, 0.042, rot);
        shape(G.cylBase, M.bronze, lx, F, lz, 0.026, 0.036, 0.026, rot);
      }
      shape(G.cyl, M.bronze, sx * 0.208, F + 0.068, 0, 0.011, 0.30, 0.011, { rx: Math.PI / 2 });
    }
    shape(G.cyl, M.bronze, 0, F + 0.068, -0.06, 0.011, 0.415, 0.011, { rz: Math.PI / 2 });

    // Beveled walnut carcass + dark recessed drawer reveal on +Z face
    shape(FG.bevelBox, M.walnut, 0, caseY, 0, W, caseH, D);
    box(M.black, 0, caseY, D / 2 - 0.008, W - 0.048, caseH - 0.044, 0.020);

    // 2 articulated beveled drawer fronts + slender horizontal bronze bar pulls
    for (const dy of [-0.081, 0.081]) {
      const zy = caseY + dy;
      shape(FG.bevelBox, M.walnut, 0, zy, D / 2 + 0.002, W - 0.060, 0.144, 0.020);
      // Standoffs + bar pull
      for (const px of [-0.068, 0.068]) {
        box(M.bronze, px, zy + 0.026, D / 2 + 0.016, 0.010, 0.010, 0.016);
      }
      shape(FG.bevelBox, M.bronze, 0, zy + 0.026, D / 2 + 0.026, 0.185, 0.011, 0.013);
    }

    // Subtle bronze shadow collar + bullnose marble overhang slab
    box(M.bronze, 0, F + 0.523, 0, W - 0.02, 0.008, D - 0.02);
    shape(FG.bevelBox, M.marble, 0, F + 0.542, 0, W + 0.024, 0.032, D + 0.024);

    // Lived-in styling: small stacked linen hardcover books on front corner
    const topY = F + 0.558;
    shape(FG.bevelBox, M.fabric, 0.135, topY + 0.011, 0.105, 0.17, 0.022, 0.13, { ry: 0.08 });
    shape(FG.bevelBox, M.sofaSage, 0.132, topY + 0.029, 0.103, 0.145, 0.016, 0.11, { ry: -0.05 });

    // Sculptural ceramic belly table lamp + warm linen drum shade with bronze rims
    const lx = -0.035;
    const lz = -0.035;
    shape(G.cylBase, M.bronze, lx, topY, lz, 0.105, 0.014, 0.105);
    shape(G.sphere, M.travertine, lx, topY + 0.115, lz, 0.195, 0.215, 0.195);
    shape(G.cylBase, M.bronze, lx, topY + 0.21, lz, 0.026, 0.105, 0.026);
    shape(G.sphere, M.lampShade, lx, topY + 0.33, lz, 0.064, 0.074, 0.064);
    shape(G.cyl, M.lampShade, lx, topY + 0.365, lz, 0.275, 0.205, 0.275);
    shape(FG.ring, M.bronze, lx, topY + 0.264, lz, 0.277, 0.14, 0.277);
    shape(FG.ring, M.bronze, lx, topY + 0.466, lz, 0.277, 0.14, 0.277);
    shape(G.cylBase, M.bronze, lx, topY + 0.466, lz, 0.018, 0.024, 0.018);
  });

  function bedsidePair(w = 2.0, l = 2.1) {
    const z = -l / 2 + 0.06;
    const x = w / 2 + 0.55;
    frame(-x, z, 0, () => nightstand());
    frame(x, z, 0, () => nightstand());
  }

  const bed = asProp(function bed(w = 2.0, l = 2.1, {
    linen = M.linen,
    throwMat = M.fabricWarm,
  } = {}) {
    // Exact player lie contract: plateau of duvet sits at F + 0.66
    furnitureInteraction('lie', w / 2, l / 2, l / 2 - 0.12, F + 0.66);
    contact(w + 0.55, l + 0.35);

    // 1. Recessed dark shadow plinth (F..F+0.10, inset 10 cm) + discreet bronze corner feet
    box(M.black, 0, F + 0.05, -0.02, w - 0.20, 0.10, l - 0.16);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        shape(
          G.cylBase, M.bronze,
          sx * (w / 2 - 0.09), F, sz * (l / 2 - 0.09),
          0.044, 0.105, 0.044,
        );
      }
    }

    // 2. Beveled walnut platform rail (F+0.10..F+0.34) with bronze under-reveal
    box(M.bronze, 0, F + 0.106, 0, w - 0.016, 0.012, l - 0.016);
    shape(FG.bevelBox, M.walnut, 0, F + 0.22, 0, w, 0.24, l);

    // 3. Plush sculpted mattress (F+0.33..F+0.63) + upper & lower tailored welt cords
    const mw = w - 0.06;
    const ml = l - 0.06;
    shape(FG.mattress, linen, 0, F + 0.48, 0, mw, 0.30, ml);
    shape(FG.pipingLoop, M.fabric, 0, F + 0.604, 0, mw - 0.008, 1, ml - 0.008);
    shape(FG.pipingLoop, M.fabric, 0, F + 0.356, 0, mw - 0.008, 1, ml - 0.008);

    // 4. Draped solid lofted duvet (plateau top at exact F + 0.66) + draped foot throw.
    // Nested concentric widths keep side overhangs <= 0.04m past mattress with zero z-fighting:
    //   mattress half-width: w/2 - 0.030
    //   duvet half-width:    w/2 - 0.004 (+2.6 cm outside mattress)
    //   throw half-width:    w/2 + 0.008 (+3.8 cm outside mattress, +1.2 cm outside duvet)
    const duvetLen = l - 0.64;
    const duvetZ = l / 2 - duvetLen / 2 + 0.004; // ~0.30, drapes 3.4 cm past mattress foot
    shape(FG.drapedDuvet, linen, 0, F + 0.66, duvetZ, w - 0.008, 0.22, duvetLen);
    shape(
      FG.drapedThrow, throwMat,
      0, F + 0.674, l / 2 - 0.44,
      w + 0.016, 0.23, 0.76,
    );

    // 5. Channeled upholstered headboard (+Z fluted face) framed in beveled walnut surround
    box(M.black, 0, F + 0.06, -l / 2 - 0.11, w + 0.36, 0.12, 0.15);
    shape(FG.bevelBox, M.walnut, 0, F + 0.74, -l / 2 - 0.13, w + 0.54, 1.24, 0.10);
    shape(FG.bevelBox, M.bronze, 0, F + 0.74, -l / 2 - 0.108, w + 0.485, 1.195, 0.09);
    shape(FG.channelHeadboard, M.fabric, 0, F + 0.74, -l / 2 - 0.09, w + 0.46, 1.18, 0.14);

    // 6. Six layered hotel pillows in 3 non-intersecting tiers (strictly z <= -l/2 + 0.56)
    const pw = w / 2 - 0.12;
    for (const side of [-1, 1]) {
      const px = side * (w / 4 - 0.008);

      // Back row: 2 tall Euro shams propped steeply against the fluted headboard
      shape(
        FG.pillow, M.fabric,
        px, F + 0.84, -l / 2 + 0.105,
        pw * 0.95, 0.135, 0.48,
        { rx: 1.02, ry: -side * 0.025, rz: side * 0.02 },
      );

      // Middle row: 2 plump sleeping pillows resting against the Euro shams
      shape(
        FG.pillow, linen,
        px, F + 0.735, -l / 2 + 0.285,
        pw * 0.91, 0.142, 0.38,
        { rx: 0.34, ry: side * 0.032, rz: -side * 0.018 },
      );

      // Front row: 2 tailored accent lumbar cushions (front-most edge at -l/2 + 0.55 <= -l/2 + 0.56)
      shape(
        FG.pillow, throwMat,
        px * 0.94, F + 0.712, -l / 2 + 0.42,
        pw * 0.62, 0.115, 0.24,
        { rx: 0.52, ry: -side * 0.035, rz: side * 0.015 },
      );
    }
  });

  return {
    bed,
    bedsidePair,
    nightstand,
    bedroomBench,
    foyerBench,
  };
}

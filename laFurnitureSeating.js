// laFurnitureSeating.js — Contemporary California Villa indoor & patio seating
// (Architectural Digest bouclé cloud sofas, sculpted barrel armchairs,
// steam-bent dining chairs, and bronze/walnut bouclé counter stools).

export function createSeatingFurniture(kit) {
  const { F, G, FG, M, asProp, shape, contact, furnitureInteraction } = kit;

  function weltMaterialFor(mat) {
    if (mat === M.sofaCream || mat === M.linen || mat === M.outdoorLinen) return M.fabric;
    return M.linen;
  }

  // ---------------------------------------------------------------------------
  // 1. Indoor Bouclé Cloud / Track-Arm Sofa
  // ---------------------------------------------------------------------------
  // Preserves exact sleeping-cat geometry contract on Great Room 4.6m cream sofa:
  //   - Pad count `n = Math.max(2, Math.round(len / 0.9))` & `side = arms ? 0.32 : 0.08`
  //     keeps seat pad `i = 0` centered at local `x ≈ -1.584, z ≈ +0.055`
  //     (world `(-4.65, -9.21)`).
  //   - `FG.seatPad` crown sits at exact `F + 0.45` (`y = F + 0.37, sy = 0.16`)
  //     so the cat (`min.y = F + 0.425`) nestles 2.5 cm into the pile.
  //   - Throw pillows (`FG.pillow`) are placed strictly at `x > -0.95`, leaving
  //     pad `i = 0` completely unobstructed.
  //   - Intentionally registers NO `furnitureInteraction`.
  function rawSofa(len, { depth = 0.95, mat = M.sofaCream, cushion = M.fabricWarm, arms = true } = {}) {
    contact(len + 0.75, depth + 0.75);
    const weltMat = weltMaterialFor(mat);

    // Tapered walnut bun feet with brushed bronze floor ferrules (+ center legs on long spans)
    const legX = len / 2 - 0.15;
    const legZ = depth / 2 - 0.14;
    const xCols = len > 3.2 ? [-legX, 0, legX] : [-legX, legX];
    for (const lx of xCols) {
      for (const lz of [-legZ, legZ]) {
        shape(FG.taperedLeg, M.walnut, lx, F, lz, 0.072, 0.115, 0.072);
        shape(G.cylBase, M.bronze, lx, F, lz, 0.044, 0.022, 0.044);
      }
    }

    // Recessed walnut shadow plinth + warm bronze reveal trim under the bouclé chassis
    shape(FG.bevelBox, M.walnut, 0, F + 0.088, 0.005, len - 0.22, 0.052, depth - 0.22);
    shape(FG.bevelBox, M.bronze, 0, F + 0.118, 0.005, len - 0.17, 0.014, depth - 0.18);

    // Softly radiused upholstered base chassis (F + 0.12 .. F + 0.30)
    shape(FG.bevelBox, mat, 0, F + 0.21, 0.01, len - 0.04, 0.18, depth - 0.06);

    // Sculpted wrap-around upholstered back shell with plush rolled top bolster
    const backW = arms ? len - 0.10 : len - 0.04;
    const backZ = -depth / 2 + 0.105;
    shape(FG.bevelBox, mat, 0, F + 0.48, backZ, backW, 0.46, 0.19);
    shape(FG.softArm, mat, 0, F + 0.665, backZ + 0.005, backW - 0.02, 0.17, 0.20);

    // Plush pillow-top track armrests (replaces legacy box + half-sphere pillars)
    if (arms) {
      for (const sx of [-1, 1]) {
        const ax = sx * (len / 2 - 0.155);
        shape(FG.bevelBox, mat, ax, F + 0.355, 0.01, 0.29, 0.33, depth - 0.06);
        shape(FG.softArm, mat, sx * (len / 2 - 0.145), F + 0.545, 0.015,
          0.31, 0.165, depth - 0.09, { rz: -sx * 0.055 });
        shape(FG.pipingLoop, weltMat, sx * (len / 2 - 0.148), F + 0.48, 0.015,
          0.295, 1, depth - 0.105);
      }
    }

    // Deep tailored seat cushions (crown = F + 0.450) & reclined back cushions
    const n = Math.max(2, Math.round(len / 0.9));
    const side = arms ? 0.32 : 0.08;
    const span = len - side * 2;
    const cw = span / n;
    const padW = cw - 0.016;
    const padD = depth - 0.27;
    const padZ = 0.055;

    for (let i = 0; i < n; i++) {
      const x = -span / 2 + cw * (i + 0.5);
      // Seat cushion: center F + 0.37, height 0.16 -> exact crown at F + 0.45
      shape(FG.seatPad, mat, x, F + 0.37, padZ, padW, 0.16, padD);
      shape(FG.pipingLoop, weltMat, x, F + 0.424, padZ, padW * 0.985, 1, padD * 0.985);
      shape(FG.pipingLoop, weltMat, x, F + 0.316, padZ, padW * 0.985, 1, padD * 0.985);

      // Reclined plush back cushion (top leans toward -Z via rx < 0)
      shape(FG.backPad, mat, x, F + 0.605, -depth / 2 + 0.26,
        padW * 0.97, 0.40, 0.185, { rx: -0.18 });
    }

    // Pinched knife-edge accent pillows — strictly x > -0.95 to keep cat pad i = 0 clear
    const pillowZ = -depth / 2 + 0.37;
    if (arms) {
      const rightCornerX = Math.max(0.24, len / 2 - 0.50);
      const midX = Math.max(-0.42, -len * 0.06);
      shape(FG.pillow, cushion, midX, F + 0.575, pillowZ + 0.01,
        0.41, 0.34, 0.135, { rx: -0.28, ry: 0.16, rz: -0.05 });
      shape(FG.pillow, M.fabricOlive, rightCornerX, F + 0.60, pillowZ,
        0.45, 0.40, 0.145, { rx: -0.24, ry: -0.40, rz: 0.08 });
      shape(FG.pillow, cushion, Math.max(-0.10, rightCornerX - 0.19), F + 0.555, pillowZ + 0.055,
        0.37, 0.31, 0.125, { rx: -0.32, ry: -0.20, rz: 0.04 });
    } else {
      const rightX = Math.max(0.18, len * 0.24);
      const innerX = Math.max(-0.05, rightX - 0.28);
      shape(FG.pillow, cushion, rightX, F + 0.59, pillowZ,
        0.43, 0.38, 0.14, { rx: -0.25, ry: -0.28, rz: 0.06 });
      shape(FG.pillow, M.fabricWarm, innerX, F + 0.55, pillowZ + 0.045,
        0.36, 0.30, 0.125, { rx: -0.32, ry: -0.12, rz: 0.04 });
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Sculptural California Barrel-Back Armchair
  // ---------------------------------------------------------------------------
  // Preserves exact interaction & clearance contracts:
  //   - `furnitureInteraction('sit', 0.26, 0.34, 0.06, F + 0.50)` verbatim.
  //   - `FG.seatPad` crown at `F + 0.50` (`y = F + 0.425, sy = 0.15, z = 0.04`).
  //   - Recessed under-seat rail (`front z <= 0.22`) with open shin clearance below.
  //   - Total width `0.71m` (`<= 0.74m`) so the 0.84m player capsule clears the TV aisle.
  function rawArmchair(mat = M.sofaSage) {
    furnitureInteraction('sit', 0.26, 0.34, 0.06, F + 0.50);
    contact(1.32, 1.26);
    const weltMat = weltMaterialFor(mat);

    // 4 splayed tapered walnut legs + brushed bronze ferrules
    const splay = 0.075;
    for (const sx of [-1, 1]) {
      for (const [lz, szSign] of [[-0.23, -1], [0.16, 1]]) {
        const lx = sx * 0.245;
        const rot = { rx: -szSign * splay, rz: sx * splay };
        shape(FG.taperedLeg, M.walnut, lx, F, lz, 0.048, 0.23, 0.048, rot);
        shape(G.cylBase, M.bronze, lx, F, lz, 0.031, 0.032, 0.031, rot);
      }
    }

    // Recessed walnut architectural plinth rail & upholstered seat deck (front z <= 0.22)
    shape(FG.bevelBox, M.walnut, 0, F + 0.225, -0.035, 0.54, 0.044, 0.43);
    shape(FG.bevelBox, mat, 0, F + 0.298, -0.01, 0.56, 0.125, 0.46);

    // Deep tailored seat cushion: center F + 0.425, height 0.15 -> crown at exact F + 0.50
    shape(FG.seatPad, mat, 0, F + 0.425, 0.04, 0.51, 0.15, 0.49);
    shape(FG.pipingLoop, weltMat, 0, F + 0.476, 0.04, 0.50, 1, 0.48);
    shape(FG.pipingLoop, weltMat, 0, F + 0.374, 0.04, 0.50, 1, 0.48);

    // Wrap-around barrel backrest shell (concave toward +Z, width 0.70m <= 0.74m)
    shape(FG.curvedBackrest, mat, 0, F + 0.565, -0.225, 0.70, 0.55, 0.155, { rx: -0.06 });

    // Sloped sculptural side arm wings flowing down from the barrel shell (total width ~0.71m)
    for (const sx of [-1, 1]) {
      shape(FG.softArm, mat, sx * 0.285, F + 0.485, -0.015,
        0.12, 0.33, 0.47, { rx: 0.14, ry: -sx * 0.05, rz: -sx * 0.035 });
    }

    // Reclined plush back cushion + contrast cognac/terracotta kidney lumbar pillow
    shape(FG.backPad, mat, 0, F + 0.635, -0.15, 0.47, 0.34, 0.135, { rx: -0.20 });
    shape(FG.pillow, M.fabricWarm, 0, F + 0.545, -0.075,
      0.33, 0.19, 0.095, { rx: -0.24 });
  }

  // ---------------------------------------------------------------------------
  // 3. Steam-Bent Sculpted Dining, Desk & Patio Chair (18 instances)
  // ---------------------------------------------------------------------------
  // Preserves `furnitureInteraction('sit', 0.25, 0.25, 0, F + 0.495)` verbatim
  // and keeps footprint strictly within `0.50m × 0.50m` (`<= 0.52 × 0.54m`).
  function rawChair(mat = M.fabric, wood = M.walnut) {
    furnitureInteraction('sit', 0.25, 0.25, 0, F + 0.495);
    contact(0.92, 0.92);
    const weltMat = weltMaterialFor(mat);

    // 4 splayed tapered round wood legs with subtle bronze foot glides
    for (const sx of [-1, 1]) {
      const fRot = { rx: -0.055, rz: sx * 0.055 };
      shape(FG.taperedLeg, wood, sx * 0.205, F, 0.195, 0.042, 0.43, 0.042, fRot);
      shape(G.cylBase, M.bronze, sx * 0.205, F, 0.195, 0.025, 0.020, 0.025, fRot);

      const bRot = { rx: 0.068, rz: sx * 0.055 };
      shape(FG.taperedLeg, wood, sx * 0.205, F, -0.205, 0.044, 0.43, 0.044, bRot);
      shape(G.cylBase, M.bronze, sx * 0.205, F, -0.205, 0.026, 0.020, 0.026, bRot);

      // Delicate side under-seat H-stretcher rails
      shape(FG.bevelBox, wood, sx * 0.19, F + 0.175, -0.005, 0.022, 0.026, 0.36);

      // Continuous raked rear wood stiles rising to the curved crest rail
      shape(FG.bevelBox, wood, sx * 0.202, F + 0.61, -0.212,
        0.036, 0.39, 0.038, { rx: -0.105, rz: sx * 0.02 });
    }
    shape(FG.bevelBox, wood, 0, F + 0.175, -0.02, 0.365, 0.022, 0.024);

    // Sculpted wood seat apron + contoured upholstered seat pad (crown = F + 0.495)
    shape(FG.bevelBox, wood, 0, F + 0.424, 0.008, 0.455, 0.042, 0.445);
    shape(FG.seatPad, mat, 0, F + 0.460, 0.008, 0.475, 0.070, 0.455);
    shape(FG.pipingLoop, weltMat, 0, F + 0.478, 0.008, 0.466, 1, 0.446);

    // Steam-bent curved wood backrest crest + inset upholstered comfort pad
    shape(FG.curvedBackrest, wood, 0, F + 0.745, -0.212, 0.485, 0.185, 0.062, { rx: -0.10 });
    shape(FG.curvedBackrest, mat, 0, F + 0.742, -0.196, 0.425, 0.142, 0.048, { rx: -0.10 });
  }

  // ---------------------------------------------------------------------------
  // 4. Designer Bouclé, Walnut & Brushed-Bronze Counter Stool (7 instances)
  // ---------------------------------------------------------------------------
  // Note on call-site orientation in `main-LA.js`: both Kitchen Island (`ry = 0`,
  // island at `-Z`) and BBQ Counter (`ry = Math.PI`, counter at `+Z` world = `-Z`
  // local) place the bar on local `-Z`, so the sitter's lumbar lip sits on `+Z`
  // (`ry: Math.PI` turns `FG.curvedBackrest` concave toward `-Z`).
  function rawStool(h = 0.72) {
    contact(0.68, 0.68);
    const legH = Math.max(0.45, h - 0.072);
    const splay = 0.055;

    // 4 slender splayed tapered walnut legs with brushed bronze foot ferrules
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const lx = sx * 0.145, lz = sz * 0.145;
        const rot = { rx: -sz * splay, rz: sx * splay };
        shape(FG.taperedLeg, M.walnut, lx, F, lz, 0.038, legH, 0.038, rot);
        shape(G.cylBase, M.bronze, lx, F, lz, 0.024, 0.034, 0.024, rot);
      }
    }

    // Open circular brushed-bronze halo footrest (diam = 0.36m) + crossed tie spokes
    const footY = F + Math.min(0.25, h * 0.34);
    shape(FG.ring, M.bronze, 0, footY, 0, 0.36, 0.24, 0.36);
    shape(FG.bevelBox, M.bronze, 0, footY, 0, 0.255, 0.013, 0.013, { ry: Math.PI / 4 });
    shape(FG.bevelBox, M.bronze, 0, footY, 0, 0.255, 0.013, 0.013, { ry: -Math.PI / 4 });

    // Turned walnut under-seat collar + crowned circular bouclé cushion + welt seam
    const cSy = 0.086 / 0.27; // G.cushion top = +0.18*sy, bottom = -0.09*sy
    const cY = F + h + 0.015 - 0.18 * cSy;
    shape(G.cyl, M.walnut, 0, F + h - 0.068, 0, 0.365, 0.030, 0.365);
    shape(G.cushion, M.sofaCream, 0, cY, 0, 0.388, cSy, 0.388);
    shape(FG.ring, M.fabric, 0, F + h - 0.020, 0, 0.392, 0.15, 0.392);

    // Brushed bronze spine bracket + sleek low wrap-around lumbar lip (0.14m tall)
    shape(FG.bevelBox, M.bronze, 0, F + h - 0.068, 0.095, 0.036, 0.015, 0.15);
    shape(FG.bevelBox, M.bronze, 0, F + h + 0.032, 0.186, 0.034, 0.185, 0.018, { rx: 0.14 });
    shape(FG.curvedBackrest, M.sofaCream, 0, F + h + 0.092, 0.166,
      0.355, 0.14, 0.054, { ry: Math.PI, rx: -0.10 });
    shape(FG.curvedBackrest, M.bronze, 0, F + h + 0.092, 0.178,
      0.362, 0.028, 0.048, { ry: Math.PI, rx: -0.10 });
  }

  return {
    sofa: asProp(rawSofa),
    armchair: asProp(rawArmchair),
    chair: asProp(rawChair),
    stool: asProp(rawStool),
  };
}

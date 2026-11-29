// =============================================================================
// Architectural Digest California Villa — Casegoods & Tables
// =============================================================================
// Remodeled casegoods and table collections:
// - lowTable: organic stadium/pill bullnose coffee table on twin fluted drum
//   pedestals with bronze plinths, inset travertine top, and styled art-book tray.
// - diningTable: sleek beveled walnut trestle table with architectural splayed
//   tapered columns, bridge aprons, walnut mid-braces, and bronze central stretcher.
// - dresser: beveled walnut carcass on slender bronze leg frame, overhanging
//   bullnose marble top, and 6 articulated drawer fronts with 1.2 cm shadow gaps.
// - wardrobe: architectural carcass with recessed plinth and cornice, paneled
//   doors with full-height bronze pulls, open bays with steel hanging rod,
//   sculpted draped garments, and folded linen stacks on shelves.
// - consoleTable: slim bullnose pill console with inset stone medallion on twin
//   sculptural tapered-leg arch frames with low bronze stretcher.
// - writingDesk: beveled desktop with two under-top drawers and bronze pulls,
//   supported on 4 splayed tapered legs with bronze ferrules, plus notebook accent.
// - nookTable: round bistro table with chamfered marble top and bronze rim band
//   on a fluted tapered pedestal with weighted bronze disc base.
// =============================================================================

export function createCasegoodsFurniture(kit) {
  const {
    THREE, F, G, FG, M, withUV2, frame, prop, asProp, box, shape, contact, furnitureInteraction
  } = kit;

  // ---------------------------------------------------------------------------
  // 1. lowTable (Living Room focal coffee table)
  // ---------------------------------------------------------------------------
  function lowTable(w = 1.8, d = 1.0, mat = M.walnut) {
    contact(w + 0.1, d + 0.1);

    // Twin sculptural fluted drum pedestals
    const pedX = w * 0.27;
    const pedR = Math.min(d * 0.26, 0.22);
    const hPed = 0.315;
    const yPed = F + 0.03 + hPed / 2;
    const numFlutes = 12;
    const fluteDiam = (2 * Math.PI * pedR / numFlutes) * 0.72;

    for (const px of [-pedX, pedX]) {
      // Recessed bronze base plinth ring
      shape(G.cyl, M.bronze, px, F + 0.015, 0, (pedR + 0.02) * 2, 0.03, (pedR + 0.02) * 2);
      // Main drum core
      shape(G.cyl, mat, px, yPed, 0, pedR * 2, hPed, pedR * 2);
      // Ring of 12 vertical half-round flutes
      for (let k = 0; k < numFlutes; k++) {
        const a = (k * Math.PI * 2) / numFlutes;
        const fx = px + Math.sin(a) * pedR;
        const fz = Math.cos(a) * pedR;
        shape(G.cyl, mat, fx, yPed, fz, fluteDiam, hPed, fluteDiam);
      }
      // Top mounting collar
      shape(G.cyl, M.bronze, px, F + 0.342, 0, (pedR + 0.015) * 2, 0.014, (pedR + 0.015) * 2);
    }

    // Lower floating shelf
    shape(FG.pillSlab, mat, 0, F + 0.16, 0, w * 0.75, 0.025, d * 0.68);

    // Bullnose stadium/oblong pill tabletop slab
    shape(FG.pillSlab, mat, 0, F + 0.375, 0, w, 0.055, d);
    // Inset travertine / marble top medallion
    const stoneMat = M.travertine || M.marble;
    shape(FG.pillSlab, stoneMat, 0, F + 0.376, 0, w * 0.72, 0.056, d * 0.68);

    // Tabletop styling
    // Low beveled bronze tray
    shape(FG.bevelBox, M.bronze, -w * 0.15, F + 0.408, -d * 0.04, 0.36, 0.012, 0.26, { ry: 0.05 });
    // Stack of two Architectural Digest art books inside tray
    shape(FG.bevelBox, M.linen, -w * 0.15, F + 0.418, -d * 0.04, 0.28, 0.018, 0.21, { ry: 0.08 });
    shape(FG.bevelBox, M.fabricOlive, -w * 0.153, F + 0.433, -d * 0.042, 0.25, 0.016, 0.19, { ry: -0.04 });

    // Sculptural porcelain shallow bowl
    shape(G.sphere, M.porcelain, w * 0.18, F + 0.418, d * 0.06, 0.20, 0.055, 0.20);
    shape(FG.ring, M.porcelain, w * 0.18, F + 0.442, d * 0.06, 0.19, 0.024, 0.19);
  }

  // ---------------------------------------------------------------------------
  // 2. diningTable (Great Room dining table)
  // ---------------------------------------------------------------------------
  function diningTable(w = 2.8, d = 1.1, mat = M.walnut) {
    contact(w, d);

    // Sleek bullnose/beveled tabletop slab
    shape(FG.bevelBox, mat, 0, F + 0.75, 0, w, 0.055, d);

    // Twin architectural sculptural trestle bases
    const trestleX = w / 2 - 0.42;
    const legH = 0.635;

    for (const tx of [-trestleX, trestleX]) {
      // Floor runner / foot
      shape(FG.bevelBox, mat, tx, F + 0.025, 0, 0.10, 0.05, d * 0.72);

      // Top bridge / apron under tabletop
      shape(FG.bevelBox, mat, tx, F + 0.70, 0, 0.10, 0.045, d * 0.68);

      // Mid-brace in walnut connecting the two legs in Z
      shape(FG.bevelBox, mat, tx, F + 0.18, 0, 0.07, 0.04, d * 0.44);

      // Twin angled tapered leg columns
      const tz = d * 0.22;
      for (const [zSign, tilt] of [[-1, 0.05], [1, -0.05]]) {
        const cz = zSign * tz;
        shape(FG.taperedLeg, mat, tx, F + 0.05, cz, 0.09, legH, 0.09, { rx: tilt });
        // Bronze base collar
        shape(G.cylBase, M.bronze, tx, F + 0.05, cz, 0.065, 0.035, 0.065);
      }
    }

    // Bronze central stretcher bar connecting the two trestles
    // sy is cylinder length along the cylinder axis before rz rotation
    const span = trestleX * 2;
    shape(G.cyl, M.bronze, 0, F + 0.18, 0, 0.036, span, 0.036, { rz: Math.PI / 2 });
    shape(FG.bevelBox, M.bronze, -trestleX, F + 0.18, 0, 0.015, 0.055, 0.055);
    shape(FG.bevelBox, M.bronze, trestleX, F + 0.18, 0, 0.015, 0.055, 0.055);
  }

  // ---------------------------------------------------------------------------
  // 3. dresser (Foyer & Bedroom dressers)
  // ---------------------------------------------------------------------------
  function dresser(w = 1.7) {
    contact(w + 0.08, 0.56);

    const d = 0.50;
    const carcassH = 0.70;
    const carcassY = F + 0.47;

    // Recessed bronze leg frame (0.12m tall)
    const legX = w / 2 - 0.12;
    const legZ = d / 2 - 0.08;
    for (const lx of [-legX, legX]) {
      for (const lz of [-legZ, legZ]) {
        shape(FG.taperedLeg, M.bronze, lx, F, lz, 0.045, 0.12, 0.045);
      }
    }
    // Bronze apron frame
    shape(FG.bevelBox, M.bronze, 0, F + 0.105, 0, w - 0.16, 0.025, d - 0.10);

    // Beveled walnut carcass
    shape(FG.bevelBox, M.walnut, 0, carcassY, 0, w, carcassH, d);

    // Recessed dark front face so drawer fronts pop cleanly
    shape(G.box, M.black, 0, carcassY, d / 2 - 0.005, w - 0.06, carcassH - 0.06, 0.015);

    // 6 articulated walnut drawer fronts (3 columns x 2 rows with 1.2 cm shadow gaps)
    const gap = 0.012;
    const cols = 3;
    const rows = 2;
    const totalW = w - 0.08;
    const colW = (totalW - (cols - 1) * gap) / cols;
    const totalH = carcassH - 0.08;
    const rowH = (totalH - (rows - 1) * gap) / rows;

    for (let c = 0; c < cols; c++) {
      const cx = -totalW / 2 + colW / 2 + c * (colW + gap);
      for (let r = 0; r < rows; r++) {
        const cy = carcassY - totalH / 2 + rowH / 2 + r * (rowH + gap);
        // Beveled walnut drawer face
        shape(FG.bevelBox, M.walnut, cx, cy, d / 2 + 0.006, colW, rowH, 0.022);
        // Slender bronze linear pull
        const pullW = Math.min(0.22, colW * 0.55);
        shape(FG.bevelBox, M.bronze, cx, cy, d / 2 + 0.020, pullW, 0.012, 0.014);
      }
    }

    // Overhanging marble bullnose top
    shape(FG.bevelBox, M.marble, 0, F + 0.84, 0, w + 0.06, 0.04, d + 0.04);
  }

  // ---------------------------------------------------------------------------
  // 4. wardrobe (Built-in & freestanding wardrobes)
  // ---------------------------------------------------------------------------
  function wardrobe(w, d = 0.62, h = 2.35, { open = [] } = {}) {
    contact(w + 0.1, d + 0.1);

    // Exact bay calculation per brief contract
    const bays = Math.max(2, Math.round(w / 0.58));
    const bw = (w - 0.06) / bays;

    // Recessed plinth kick
    shape(FG.bevelBox, M.cabinet, 0, F + 0.045, -0.02, w - 0.04, 0.09, d - 0.04);

    // Carcass bottom shelf
    shape(FG.bevelBox, M.cabinet, 0, F + 0.10, 0, w, 0.035, d);

    // Carcass top slab and architectural cornice
    shape(FG.bevelBox, M.cabinet, 0, F + h - 0.02, 0, w, 0.035, d);
    shape(FG.bevelBox, M.cabinet, 0, F + h + 0.025, 0, w + 0.06, 0.05, d + 0.04);

    // Carcass back panel
    box(M.cabinet, 0, F + h / 2, -d / 2 + 0.015, w, h, 0.02);

    // Outer side panels
    shape(FG.bevelBox, M.cabinet, -w / 2 + 0.015, F + h / 2, 0, 0.03, h, d);
    shape(FG.bevelBox, M.cabinet, w / 2 - 0.015, F + h / 2, 0, 0.03, h, d);

    // Interior bay dividers
    for (let i = 1; i < bays; i++) {
      const divX = -w / 2 + 0.03 + i * bw;
      shape(FG.bevelBox, M.cabinet, divX, F + h / 2, 0, 0.025, h - 0.11, d - 0.02);
    }

    const cloth = [M.linen, M.fabric, M.fabricOlive, M.fabricWarm];

    // Bays: doors or styled open interior
    for (let i = 0; i < bays; i++) {
      const cx = -w / 2 + 0.03 + bw * (i + 0.5);

      if (!open.includes(i)) {
        // Closed bay door with subtle recessed panel bevel
        shape(FG.bevelBox, M.cabinet, cx, F + h / 2 + 0.01, d / 2 + 0.012, bw - 0.012, h - 0.16, 0.024);
        shape(FG.bevelBox, M.cabinet, cx, F + h / 2 + 0.01, d / 2 + 0.024, bw - 0.08, h - 0.22, 0.008);
        // Long slender vertical bronze pull
        const pullX = cx + bw * 0.38;
        shape(FG.bevelBox, M.bronze, pullX, F + 1.10, d / 2 + 0.035, 0.018, 0.48, 0.022);
      } else {
        // Open bay: upper shelf with folded linen stacks
        shape(FG.bevelBox, M.cabinet, cx, F + h - 0.42, 0, bw - 0.01, 0.025, d - 0.06);
        shape(FG.benchPad, M.linen, cx - bw * 0.22, F + h - 0.34, 0, bw * 0.40, 0.12, d * 0.55);
        shape(FG.benchPad, M.fabricWarm, cx + bw * 0.22, F + h - 0.35, 0, bw * 0.36, 0.10, d * 0.50);

        // Lower shelf with folded knitwear
        shape(FG.bevelBox, M.cabinet, cx, F + 0.40, 0, bw - 0.01, 0.025, d - 0.06);
        shape(FG.benchPad, M.fabricOlive, cx, F + 0.46, 0, bw * 0.50, 0.09, d * 0.50);

        // Steel hanging rod (sy is length in X with rz: PI/2) + bronze mounting flanges
        shape(G.cyl, M.steel, cx, F + h - 0.60, 0, 0.022, bw - 0.02, 0.022, { rz: Math.PI / 2 });
        shape(G.cyl, M.bronze, cx - bw / 2 + 0.015, F + h - 0.60, 0, 0.035, 0.015, 0.035, { rz: Math.PI / 2 });
        shape(G.cyl, M.bronze, cx + bw / 2 - 0.015, F + h - 0.60, 0, 0.035, 0.015, 0.035, { rz: Math.PI / 2 });

        // Sculpted rounded-shoulder garment silhouettes on hangers
        const k = Math.max(2, Math.floor((bw - 0.06) / 0.14));
        for (let j = 0; j < k; j++) {
          const gx = cx - (bw - 0.18) / 2 + (j * (bw - 0.18)) / (k - 1);
          const yaw = j % 2 ? 0.06 : -0.05;
          // Bronze hanger hook and bar
          shape(G.cyl, M.bronze, gx, F + h - 0.63, 0, 0.012, 0.05, 0.012);
          shape(FG.bevelBox, M.bronze, gx, F + h - 0.66, 0, 0.02, 0.015, 0.38);

          // Drape garment body and folded hem
          const cmat = cloth[(i + j) % cloth.length];
          shape(FG.bevelBox, cmat, gx, F + h - 1.08, 0.01, 0.045, 0.78, 0.36, { ry: yaw });
          shape(FG.pillow, cmat, gx, F + h - 1.25, 0.01, 0.048, 0.36, 0.33, { ry: yaw });
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 5. consoleTable (Foyer entry console)
  // ---------------------------------------------------------------------------
  function consoleTable(w = 1.6, d = 0.40) {
    contact(w + 0.06, d + 0.06);

    // Height strictly <= F + 0.83 so foyer mirror at y = F + 1.55 is untouched
    // Bullnose pill slab walnut console top
    shape(FG.pillSlab, M.walnut, 0, F + 0.80, 0, w, 0.045, d);
    // Inset marble slab medallion
    shape(FG.pillSlab, M.marble, 0, F + 0.805, 0, w * 0.88, 0.046, d * 0.76);

    // Twin sculptural tapered leg arch frames
    const archX = w / 2 - 0.22;
    const legZ = d / 2 - 0.08;

    for (const ax of [-archX, archX]) {
      // Walnut side foot bridge
      shape(FG.bevelBox, M.walnut, ax, F + 0.03, 0, 0.065, 0.04, d - 0.10);
      // Walnut side top apron
      shape(FG.bevelBox, M.walnut, ax, F + 0.765, 0, 0.06, 0.035, d - 0.12);

      // Tapered legs front and back
      for (const lz of [-legZ, legZ]) {
        shape(FG.taperedLeg, M.walnut, ax, F, lz, 0.05, 0.77, 0.05);
      }
    }

    // Low bronze stretcher bar connecting the two arches directly at foot bridge height
    // sy is cylinder length along X with rz: PI/2
    const stretcherW = archX * 2;
    shape(G.cyl, M.bronze, 0, F + 0.035, 0, 0.022, stretcherW, 0.022, { rz: Math.PI / 2 });
    shape(FG.bevelBox, M.bronze, -archX, F + 0.035, 0, 0.015, 0.03, 0.03);
    shape(FG.bevelBox, M.bronze, archX, F + 0.035, 0, 0.015, 0.03, 0.03);
  }

  // ---------------------------------------------------------------------------
  // 6. writingDesk (Guest Bedroom desk)
  // ---------------------------------------------------------------------------
  function writingDesk(w = 1.3, d = 0.58) {
    contact(w + 0.06, d + 0.06);

    // Beveled walnut desktop slab
    shape(FG.bevelBox, M.walnut, 0, F + 0.74, 0, w, 0.04, d);

    // Under-top drawer case
    const cw = w - 0.12;
    const ch = 0.09;
    const cd = d - 0.08;
    shape(FG.bevelBox, M.walnut, 0, F + 0.67, -0.01, cw, ch, cd);

    // Recessed dark gap between drawers
    shape(G.box, M.black, 0, F + 0.67, d / 2 - 0.046, 0.012, 0.076, 0.01);

    // Two slim walnut drawer fronts + bronze pulls
    const dw = (cw - 0.05) / 2;
    for (const dx of [-dw / 2 - 0.008, dw / 2 + 0.008]) {
      shape(FG.bevelBox, M.walnut, dx, F + 0.67, d / 2 - 0.045, dw - 0.01, 0.074, 0.016);
      shape(FG.bevelBox, M.bronze, dx, F + 0.67, d / 2 - 0.034, Math.min(0.18, dw * 0.45), 0.012, 0.014);
    }

    // 4 splayed round tapered legs with bronze ferrules
    const legX = w / 2 - 0.10;
    const legZ = d / 2 - 0.09;
    for (const lx of [-legX, legX]) {
      for (const lz of [-legZ, legZ]) {
        const rz = lx > 0 ? -0.045 : 0.045;
        const rx = lz > 0 ? 0.045 : -0.045;
        shape(FG.taperedLeg, M.walnut, lx, F, lz, 0.052, 0.71, 0.052, { rx, rz });
        shape(G.cylBase, M.bronze, lx, F, lz, 0.036, 0.07, 0.036, { rx, rz });
      }
    }

    // Desktop open notebook and pen accent
    shape(FG.bevelBox, M.linen, -w * 0.20, F + 0.768, 0.02, 0.24, 0.012, 0.18, { ry: 0.10 });
    shape(FG.bevelBox, M.bronze, -w * 0.20, F + 0.771, 0.02, 0.01, 0.013, 0.18, { ry: 0.10 });
    shape(G.cyl, M.bronze, -w * 0.06, F + 0.767, 0.04, 0.01, 0.13, 0.01, { rx: Math.PI / 2, ry: 0.25 });
  }

  // ---------------------------------------------------------------------------
  // 7. nookTable (Breakfast Nook cafe bistro table)
  // ---------------------------------------------------------------------------
  function nookTable(diam = 1.05) {
    contact(diam, diam);

    // Marble round bistro tabletop with bronze rim edge band
    shape(G.cyl, M.marble, 0, F + 0.74, 0, diam, 0.04, diam);
    shape(FG.ring, M.bronze, 0, F + 0.74, 0, diam + 0.005, 0.042, diam + 0.005);
    // Sub-top walnut mounting collar
    shape(G.cyl, M.walnut, 0, F + 0.715, 0, diam * 0.65, 0.02, diam * 0.65);

    // Weighted bronze disc base
    shape(G.cyl, M.bronze, 0, F + 0.02, 0, diam * 0.52, 0.04, diam * 0.52);
    // Upper stepped plinth ring
    shape(G.cyl, M.bronze, 0, F + 0.045, 0, diam * 0.38, 0.03, diam * 0.38);

    // Central tapered walnut pedestal column
    shape(FG.taperedLeg, M.walnut, 0, F + 0.06, 0, 0.16, 0.64, 0.16);

    // 10 vertical walnut flutes around the column
    const flutes = 10;
    const rPed = 0.075;
    for (let k = 0; k < flutes; k++) {
      const a = (k * Math.PI * 2) / flutes;
      shape(G.cylBase, M.walnut, Math.sin(a) * rPed, F + 0.06, Math.cos(a) * rPed, 0.018, 0.63, 0.018);
    }

    // Top bronze collar under mounting plate
    shape(G.cyl, M.bronze, 0, F + 0.70, 0, 0.18, 0.02, 0.18);
  }

  return {
    lowTable: asProp(lowTable),
    diningTable: asProp(diningTable),
    dresser: asProp(dresser),
    wardrobe: asProp(wardrobe),
    consoleTable: asProp(consoleTable),
    writingDesk: asProp(writingDesk),
    nookTable: asProp(nookTable),
  };
}

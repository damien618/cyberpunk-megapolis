/**
 * laFurnitureOutdoor.js - Architectural Digest / Contemporary California Villa
 * Outdoor Furniture Collection for main-LA.js
 *
 * Exports createOutdoorFurniture(kit) returning:
 *   - lounger: Luxury resort pool chaise longue with wheels, reclining backrest,
 *              tailored cushions, hinge bolster, headrest pillow, and interactive lying spot
 *   - outdoorSofa: Airy slatted teak terrace lounge sofa with segmented piped cushions & throw pillows
 *   - outdoorDining: Slatted teak dining table with shadow gaps, breadboard ends, bronze apron & splayed legs
 *   - firePit: Architectural travertine stepped fire table with dark marble coping, lava rocks, glow & glass wind guard
 *   - poolTowelBench: Slatted teak bench with cushion, stacked folded towels & rolled spa towels
 *   - towelLadder: Leaning teak dowel ladder with 3 draped soft towels
 */

export function createOutdoorFurniture(kit) {
  const {
    F,
    G,
    FG,
    M,
    shape,
    contact,
    asProp,
    furnitureInteraction,
  } = kit;

  /**
   * 1. lounger() - Pool chaise longue (head at -Z, foot at +Z)
   * Length ~2.12m, width ~0.78m, ergonomic recline ~24° (tilt = 0.42 rad)
   */
  function lounger() {
    const tilt = 0.42;

    // Contact shadow
    contact(0.86, 2.20);

    // Interactive lying spot (single-button prompt, back angle recline)
    furnitureInteraction('lie', 0.38, 0.98, 0.84, F + 0.47, {
      label: "S'allonger",
      promptMode: 'single',
      liePose: { backAngle: tilt },
    });

    // Frame & Hardware:
    // Sleek beveled teak side rails (sx = ±0.37, y = F + 0.30, z = 0.04, 0.055 × 0.085 × 2.08)
    shape(FG.bevelBox, M.teak, -0.37, F + 0.30, 0.04, 0.055, 0.085, 2.08);
    shape(FG.bevelBox, M.teak, 0.37, F + 0.30, 0.04, 0.055, 0.085, 2.08);

    // End cross-rails
    shape(FG.bevelBox, M.teak, 0, F + 0.30, -0.98, 0.69, 0.085, 0.055);
    shape(FG.bevelBox, M.teak, 0, F + 0.30, 1.06, 0.69, 0.085, 0.055);

    // 11 inset beveled cross-slats
    for (let i = 0; i < 11; i++) {
      const sz = -0.78 + i * 0.165;
      shape(FG.bevelBox, M.teak, 0, F + 0.285, sz, 0.68, 0.022, 0.055);
    }

    // Front legs (z = +0.86, x = ±0.34) w/ bronze foot caps
    for (const sx of [-0.34, 0.34]) {
      shape(FG.taperedLeg, M.teak, sx, F, 0.86, 0.065, 0.27, 0.065);
      shape(G.cylBase, M.bronze, sx, F, 0.86, 0.042, 0.03, 0.042);
    }

    // Rear wheels (z = -0.86, x = ±0.405)
    for (const sx of [-0.405, 0.405]) {
      // Teak wheel hub disc
      shape(G.cyl, M.teak, sx, F + 0.11, -0.86, 0.21, 0.032, 0.21, { rz: Math.PI / 2 });
      // Dark bronze rubber tire ring
      shape(FG.ring, M.bronze, sx, F + 0.11, -0.86, 0.22, 0.5, 0.22, { rz: Math.PI / 2 });
    }
    // Dark bronze rear axle & hub caps
    shape(G.cyl, M.bronze, 0, F + 0.11, -0.86, 0.024, 0.84, 0.024, { rz: Math.PI / 2 });
    shape(G.cyl, M.bronze, -0.425, F + 0.11, -0.86, 0.04, 0.015, 0.04, { rz: Math.PI / 2 });
    shape(G.cyl, M.bronze, 0.425, F + 0.11, -0.86, 0.04, 0.015, 0.04, { rz: Math.PI / 2 });

    // Teak axle struts connecting axle up to side rails
    shape(FG.bevelBox, M.teak, -0.37, F + 0.185, -0.86, 0.05, 0.15, 0.06);
    shape(FG.bevelBox, M.teak, 0.37, F + 0.185, -0.86, 0.05, 0.15, 0.06);

    // Inclined teak backrest slatted frame (z ≈ -0.64, y ≈ F + 0.49, { rx: tilt })
    shape(FG.bevelBox, M.teak, -0.31, F + 0.49, -0.64, 0.045, 0.035, 0.82, { rx: tilt });
    shape(FG.bevelBox, M.teak, 0.31, F + 0.49, -0.64, 0.045, 0.035, 0.82, { rx: tilt });
    for (let k = 0; k < 6; k++) {
      const localZ = -0.30 + k * 0.12;
      const ySlat = F + 0.49 - localZ * Math.sin(tilt);
      const zSlat = -0.64 + localZ * Math.cos(tilt);
      shape(FG.bevelBox, M.teak, 0, ySlat, zSlat, 0.58, 0.02, 0.05, { rx: tilt });
    }

    // Dual bronze ratchet struts supporting the reclining back
    for (const sx of [-0.33, 0.33]) {
      shape(G.cyl, M.bronze, sx, F + 0.40, -0.55, 0.024, 0.32, 0.024, { rx: Math.PI / 2 - tilt });
    }

    // Tailored Cushions:
    // Lower body pad w/ welt cord
    shape(FG.loungerPad, M.outdoorLinen, 0, F + 0.405, 0.40, 0.70, 0.12, 1.24);
    shape(FG.pipingLoop, M.fabric, 0, F + 0.44, 0.40, 0.70, 1, 1.24);

    // Cylindrical hinge bolster bridging the hinge seamlessly with zero gap
    shape(FG.bolster, M.outdoorLinen, 0, F + 0.415, -0.23, 0.70, 0.11, 0.11);

    // Reclining upper pad w/ matching piping loop welt
    shape(FG.loungerPad, M.outdoorLinen, 0, F + 0.575, -0.62, 0.70, 0.12, 0.82, { rx: tilt });
    shape(FG.pipingLoop, M.fabric, 0, F + 0.575, -0.62, 0.70, 1, 0.82, { rx: tilt });

    // Strapped headrest pillow w/ fabric wrap strap & bronze clasp
    shape(FG.pillow, M.fabricWarm, 0, F + 0.72, -0.78, 0.48, 0.11, 0.26, { rx: tilt });
    shape(FG.bevelBox, M.fabric, 0, F + 0.72, -0.78, 0.50, 0.016, 0.04, { rx: tilt });
    shape(G.cyl, M.bronze, 0.23, F + 0.72, -0.78, 0.012, 0.025, 0.012, { rx: tilt });
  }

  /**
   * 2. outdoorSofa(len) - Airy luxury California teak lounge sofa (depth = 0.96m)
   */
  function outdoorSofa(len = 2.4) {
    contact(len + 0.14, 1.04);

    // 4 to 6 sturdy tapered teak legs with bronze ferrules
    const legCount = len >= 2.8 ? 3 : 2;
    for (let ix = 0; ix < legCount; ix++) {
      const lx = -len / 2 + 0.14 + (ix / (legCount - 1)) * (len - 0.28);
      for (const lz of [-0.38, 0.38]) {
        shape(FG.taperedLeg, M.teak, lx, F, lz, 0.07, 0.18, 0.07);
        shape(G.cylBase, M.bronze, lx, F, lz, 0.046, 0.025, 0.046);
      }
    }

    // Beveled teak perimeter platform rails (y = F + 0.21, sy = 0.06)
    shape(FG.bevelBox, M.teak, 0, F + 0.21, 0.44, len, 0.06, 0.08);
    shape(FG.bevelBox, M.teak, 0, F + 0.21, -0.44, len, 0.06, 0.08);
    shape(FG.bevelBox, M.teak, -len / 2 + 0.04, F + 0.21, 0, 0.08, 0.06, 0.80);
    shape(FG.bevelBox, M.teak, len / 2 - 0.04, F + 0.21, 0, 0.08, 0.06, 0.80);

    // Seat deck platform
    shape(FG.bevelBox, M.teak, 0, F + 0.22, 0, len - 0.10, 0.025, 0.80);

    // Vertical slatted teak back frame (z = -0.43)
    shape(FG.bevelBox, M.teak, 0, F + 0.24, -0.43, len - 0.08, 0.04, 0.05);
    shape(FG.bevelBox, M.teak, 0, F + 0.76, -0.43, len, 0.04, 0.07);
    const slatCount = Math.max(3, Math.round((len - 0.20) / 0.16));
    for (let s = 0; s < slatCount; s++) {
      const sx = -len / 2 + 0.12 + (s / (slatCount - 1)) * (len - 0.24);
      shape(FG.bevelBox, M.teak, sx, F + 0.50, -0.43, 0.035, 0.48, 0.022);
    }

    // Low slatted side arms (x = ±(len / 2 - 0.06))
    for (const side of [-1, 1]) {
      const ax = side * (len / 2 - 0.06);
      shape(FG.bevelBox, M.teak, ax, F + 0.54, 0.02, 0.065, 0.035, 0.84);
      for (const az of [-0.36, -0.12, 0.12, 0.36]) {
        shape(FG.bevelBox, M.teak, ax, F + 0.38, az, 0.04, 0.28, 0.04);
      }
    }

    // Segmented plush cushions
    const n = Math.max(2, Math.round(len / 0.95));
    const wAvail = len - 0.18;
    const wPad = wAvail / n;
    for (let i = 0; i < n; i++) {
      const cx = -wAvail / 2 + (i + 0.5) * wPad;

      // Seat pad (sy = 0.16, y = F + 0.35, top at F + 0.43)
      shape(FG.seatPad, M.outdoorLinen, cx, F + 0.35, 0.04, wPad - 0.015, 0.16, 0.74);
      shape(FG.pipingLoop, M.fabric, cx, F + 0.41, 0.04, wPad - 0.015, 1, 0.74);

      // Back pad (rx = -0.16)
      shape(FG.backPad, M.outdoorLinen, cx, F + 0.57, -0.34, wPad - 0.015, 0.36, 0.16, { rx: -0.16 });
      shape(FG.pipingLoop, M.fabric, cx, F + 0.57, -0.34, wPad - 0.015, 1, 0.16, { rx: -0.16 });

      // Alternating olive & warm fabric knife-edge throw pillow
      const pillowMat = (i % 2 === 0) ? M.fabricOlive : M.fabricWarm;
      shape(FG.pillow, pillowMat, cx, F + 0.52, -0.22, 0.38, 0.34, 0.12, {
        rx: -0.22,
        ry: (i % 2 === 0 ? 0.08 : -0.08),
      });
    }
  }

  /**
   * 3. outdoorDining(w, d) - Slatted teak outdoor dining table
   */
  function outdoorDining(w = 3.0, d = 1.2) {
    contact(w + 0.1, d + 0.1);

    // Slatted teak tabletop with 8mm shadow gaps & end-breadboards at y = F + 0.74
    const breadW = 0.09;
    const wInner = w - 2 * breadW;
    shape(FG.bevelBox, M.teak, -w / 2 + breadW / 2, F + 0.74, 0, breadW, 0.045, d);
    shape(FG.bevelBox, M.teak, w / 2 - breadW / 2, F + 0.74, 0, breadW, 0.045, d);

    const gap = 0.008;
    const totalPlankZ = d - 6 * gap;
    const plankZ = totalPlankZ / 7;
    for (let k = 0; k < 7; k++) {
      const pz = -d / 2 + plankZ / 2 + k * (plankZ + gap);
      shape(FG.bevelBox, M.teak, 0, F + 0.74, pz, wInner - 0.006, 0.045, plankZ - 0.002);
    }

    // Recessed dark bronze under-apron
    shape(FG.bevelBox, M.bronze, 0, F + 0.69, d / 2 - 0.15, w - 0.36, 0.045, 0.03);
    shape(FG.bevelBox, M.bronze, 0, F + 0.69, -d / 2 + 0.15, w - 0.36, 0.045, 0.03);
    shape(FG.bevelBox, M.bronze, w / 2 - 0.15, F + 0.69, 0, 0.03, 0.045, d - 0.36);
    shape(FG.bevelBox, M.bronze, -w / 2 + 0.15, F + 0.69, 0, 0.03, 0.045, d - 0.36);

    // 4 slightly splayed tapered teak legs with bronze foot ferrules
    const lx = w / 2 - 0.22, lz = d / 2 - 0.20;
    const legH = 0.71;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      shape(FG.taperedLeg, M.teak, sx * lx, F, sz * lz, 0.085, legH, 0.085, {
        rx: sz * 0.035,
        rz: -sx * 0.035,
      });
      shape(G.cylBase, M.bronze, sx * lx, F, sz * lz, 0.054, 0.035, 0.054, {
        rx: sz * 0.035,
        rz: -sx * 0.035,
      });
    }
  }

  /**
   * 4. firePit() - Architectural travertine & dark marble fire table
   */
  function firePit() {
    contact(1.55, 1.55);

    // Architectural stepped travertine base (1.44 × 0.34 × 1.44 total)
    shape(FG.bevelBox, M.travertine, 0, F + 0.05, 0, 1.48, 0.10, 1.48);
    shape(FG.bevelBox, M.travertine, 0, F + 0.22, 0, 1.44, 0.24, 1.44);

    // Overhanging dark marble bullnose coping (1.52 × 0.07 × 1.52)
    shape(FG.bevelBox, M.marbleDark, 0, F + 0.375, 0, 1.52, 0.07, 1.52);

    // Recessed matte black burner pan
    shape(FG.bevelBox, M.black, 0, F + 0.39, 0, 0.88, 0.04, 0.88);
    shape(G.cyl, M.black, 0, F + 0.405, 0, 0.62, 0.02, 0.62);

    // Glowing ember coals
    shape(G.blob, M.ember, 0, F + 0.42, 0, 0.42, 0.06, 0.42);

    // Organic bed of 12 lava rocks nestled around glowing coals
    const rocks = [
      [-0.26, 0.43, -0.22, 0.12, 0.07, 0.10, M.black],
      [0.24, 0.43, -0.20, 0.11, 0.08, 0.12, M.marbleDark],
      [-0.22, 0.43, 0.24, 0.13, 0.06, 0.11, M.marbleDark],
      [0.26, 0.43, 0.22, 0.10, 0.07, 0.13, M.black],
      [0.0, 0.44, -0.28, 0.14, 0.08, 0.11, M.black],
      [0.0, 0.44, 0.27, 0.12, 0.07, 0.13, M.marbleDark],
      [-0.29, 0.43, 0.02, 0.11, 0.07, 0.12, M.marbleDark],
      [0.28, 0.43, -0.02, 0.13, 0.08, 0.10, M.black],
      [-0.14, 0.44, -0.15, 0.09, 0.06, 0.09, M.ember],
      [0.15, 0.44, -0.12, 0.10, 0.07, 0.09, M.black],
      [-0.12, 0.44, 0.14, 0.09, 0.06, 0.10, M.black],
      [0.13, 0.44, 0.13, 0.10, 0.07, 0.08, M.marbleDark],
    ];
    for (const [rx, ry, rz, sx, sy, sz, rMat] of rocks) {
      shape(G.blob, rMat, rx, F + ry, rz, sx, sy, sz);
    }

    // Low 4-pane tempered glass wind guard (0.86 × 0.16 × 0.86)
    shape(FG.bevelBox, M.glass, 0, F + 0.49, -0.424, 0.86, 0.16, 0.012);
    shape(FG.bevelBox, M.glass, 0, F + 0.49, 0.424, 0.86, 0.16, 0.012);
    shape(FG.bevelBox, M.glass, -0.424, F + 0.49, 0, 0.012, 0.16, 0.836);
    shape(FG.bevelBox, M.glass, 0.424, F + 0.49, 0, 0.012, 0.16, 0.836);

    // Bronze corner clips
    for (const cx of [-0.424, 0.424]) {
      for (const cz of [-0.424, 0.424]) {
        shape(FG.bevelBox, M.bronze, cx, F + 0.43, cz, 0.028, 0.04, 0.028);
        shape(FG.bevelBox, M.bronze, cx, F + 0.55, cz, 0.028, 0.03, 0.028);
      }
    }
  }

  /**
   * 5. poolTowelBench() - Slatted teak bench with cushion, stacked folded towels & rolled spa towels
   * Replaces inline 2.2m bench at (2.0, -16.2)
   */
  function poolTowelBench() {
    contact(2.34, 0.62);

    // 6 tapered teak legs with bronze foot ferrules
    const legH = 0.24;
    for (const lx of [-0.92, 0, 0.92]) {
      for (const lz of [-0.17, 0.17]) {
        shape(FG.taperedLeg, M.teak, lx, F, lz, 0.065, legH, 0.065);
        shape(G.cylBase, M.bronze, lx, F, lz, 0.044, 0.025, 0.044);
      }
    }

    // Teak perimeter frame & center stretcher (y = F + 0.26)
    shape(FG.bevelBox, M.teak, 0, F + 0.26, -0.21, 2.20, 0.05, 0.06);
    shape(FG.bevelBox, M.teak, 0, F + 0.26, 0.21, 2.20, 0.05, 0.06);
    shape(FG.bevelBox, M.teak, -1.07, F + 0.26, 0, 0.06, 0.05, 0.36);
    shape(FG.bevelBox, M.teak, 1.07, F + 0.26, 0, 0.06, 0.05, 0.36);
    shape(FG.bevelBox, M.teak, 0, F + 0.26, 0, 0.06, 0.05, 0.36);

    // 4 lengthwise teak slats
    for (let s = 0; s < 4; s++) {
      const sz = -0.15 + s * 0.10;
      shape(FG.bevelBox, M.teak, 0, F + 0.29, sz, 2.16, 0.025, 0.08);
    }

    // Left half (x < 0): crowned bench cushion with piping welt
    shape(FG.benchPad, M.outdoorLinen, -0.52, F + 0.35, 0, 1.02, 0.09, 0.44);
    shape(FG.pipingLoop, M.fabric, -0.52, F + 0.38, 0, 1.02, 1, 0.44);

    // Right half (x > 0): neatly stacked folded towels
    shape(FG.benchPad, M.linen, 0.38, F + 0.325, 0, 0.44, 0.04, 0.36);
    shape(FG.benchPad, M.fabricWarm, 0.38, F + 0.365, 0, 0.42, 0.04, 0.35);
    shape(FG.benchPad, M.linen, 0.38, F + 0.405, 0, 0.40, 0.04, 0.34);

    // Rolled spa towels side-by-side and one on top
    shape(FG.bolster, M.linen, 0.70, F + 0.345, 0, 0.36, 0.08, 0.08, { ry: Math.PI / 2 });
    shape(FG.bolster, M.fabricWarm, 0.80, F + 0.345, 0, 0.36, 0.08, 0.08, { ry: Math.PI / 2 });
    shape(FG.bolster, M.fabricOlive, 0.75, F + 0.41, 0, 0.36, 0.07, 0.07, { ry: Math.PI / 2 });
  }

  /**
   * 6. towelLadder(h) - Teak towel ladder leaning against wall on -Z
   */
  function towelLadder(h = 1.7) {
    contact(0.60, 0.40);

    const tilt = -0.10;
    const w = 0.50;
    const centerY = F + (h / 2) * Math.cos(tilt);
    const centerZ = 0.12 - (h / 2) * Math.sin(-tilt);

    // Leaning cylindrical teak side rails
    for (const side of [-1, 1]) {
      shape(G.cyl, M.teak, side * (w / 2), centerY, centerZ, 0.038, h, 0.038, { rx: tilt });
    }

    // 5 cylindrical teak dowel rungs
    for (let i = 0; i < 5; i++) {
      const d = 0.30 + i * 0.28;
      const ry = F + d * Math.cos(tilt);
      const rz = 0.12 - d * Math.sin(-tilt);
      shape(G.cyl, M.teak, 0, ry, rz, 0.028, w - 0.02, 0.028, { rz: Math.PI / 2 });
    }

    // 3 draped soft towels hung over rungs 1, 2, 3
    const towelMats = [M.linen, M.fabricWarm, M.fabricOlive];
    for (let t = 0; t < 3; t++) {
      const rungIdx = t + 1;
      const d = 0.30 + rungIdx * 0.28;
      const ry = F + d * Math.cos(tilt);
      const rz = 0.12 - d * Math.sin(-tilt);
      const mat = towelMats[t];
      const towelW = w - 0.10;

      // Soft rounded fold over the dowel rung
      shape(FG.bolster, mat, 0, ry + 0.012, rz, towelW, 0.045, 0.05);
      // Front hanging drape
      shape(FG.benchPad, mat, 0, ry - 0.11, rz + 0.02, towelW, 0.22, 0.02, { rx: tilt * 0.6 });
      // Back hanging drape
      shape(FG.benchPad, mat, 0, ry - 0.075, rz - 0.018, towelW, 0.15, 0.02, { rx: tilt * 0.6 });
    }
  }

  return {
    lounger: asProp(lounger),
    outdoorSofa: asProp(outdoorSofa),
    outdoorDining: asProp(outdoorDining),
    firePit: asProp(firePit),
    poolTowelBench: asProp(poolTowelBench),
    towelLadder: asProp(towelLadder),
  };
}

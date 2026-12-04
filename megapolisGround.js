// Ground kit pieces whose top faces overlap another authored placement.
// Translations are in scene.json coordinates. The small height corrections
// apply to both the rendered surface and its collision geometry.
const groundHeightAdjustments = new Map(Object.entries({
  CP_Broken_Asphalt_05: [
    [-28.996, -0.1, 5.059, -0.024],
  ],
  CP_Broken_Asphalt_08: [
    [-28.5455, -0.1, -7.4902, -0.02],
    [-28.5223, -0.1, -52.1259, -0.02],
    [38.516, -0.1, -24.581, -0.02],
  ],
  CP_Curbstone_4m_01: [
    [-54, -0.1, -13, -0.02],
    [-48.052, -0.1, -15.074, -0.037],
    [-36, -0.1, -46, -0.02],
  ],
  CP_Curbstone_4m_02: [
    [28.7518, -0.1, 17.384, -0.02],
    [34.75, -0.1, 13, -0.02],
  ],
  CP_Curbstone_4m_03: [
    [-20, -0.1, -5, -0.037],
    [1.98, -0.1, 3, -0.02],
    [26.73, -0.1, 3, 0.012],
    [52.75, -0.1, 3, 0.013],
  ],
  CP_Curbstone_8m_01: [
    [-77.5, -0.1, -0.5, -0.02],
    [4, -0.1, -21, -0.024],
    [25.5, -0.1, -21, -0.02],
    [85.25, -0.1, 3, -0.037],
  ],
  CP_Curbstone_Angle_Out_02: [
    [36, -0.1, -7, -0.02],
  ],
  CP_Floor_Grate_03: [
    [-43.4199, -0.1, -18.977, 0.014],
    [-29.049, -0.1, -34.7863, 0.014],
    [23.503, -0.089, 2.946, 0.014],
  ],
  CP_Manhole_01: [
    [-35.565, -0.109, -56.498, 0.012],
  ],
  CP_Road_4x4m: [
    [4.75, -0.1, -35, -0.02],
  ],
  CP_Road_8x8m: [
    [-92, -0.1, 7.5, -0.02],
  ],
  CP_Sidewalk_A_8x4m: [
    [-24, 0, 31, -0.02],
    [-20, 0, 15, -0.02],
    [-20, 0, 23, -0.02],
    [-20, 0, 39, -0.02],
    [-20, 0.03, 23, -0.02],
    [-12, 0, -21, -0.02],
    [-4, 0, -21, -0.02],
    [4, 0, -17, -0.02],
    [52, 0, 7, -0.012],
    [60, 0, 11, -0.02],
    [68, 0, 11, -0.02],
    [76, 0, 11, -0.02],
    [84, 0, 7, -0.02],
    [92, 0, 11, -0.02],
    [100, 0, 7, -0.02],
    [108, 0, 7, -0.02],
    [116, 0, 7, -0.02],
  ],
  CP_Sidewalk_B_8x4m: [
    [-48, 0, -53, -0.02],
    [-48, 0, -45, -0.02],
    [-44, 0, -101, -0.02],
    [-44, 0, -93, -0.02],
    [-40, 0, -69, -0.02],
    [-40, 0, -61, -0.02],
    [-40, 0, -53, -0.02],
    [-40, 0, -45, -0.02],
    [-28, 0, -101, -0.02],
    [-28, 0, -93, -0.02],
    [27.25, 0, 21, -0.02],
    [36.75, 0, 11, -0.02],
  ],
  CP_Sidewalk_C_2x4m: [
    [-58, 0, -4.5, -0.02],
    [-46, 0, -13, -0.02],
    [26.75, 0, 7, -0.02],
    [32.75, 0, 17.25, -0.012],
  ],
  CP_Sidewalk_C_4x4m: [
    [-54, 0, -0.5, -0.02],
  ],
  CP_Sidewalk_C_8x4m: [
    [-5.25, 0, 7, -0.02],
    [10.75, 0, 7, -0.02],
    [20.75, 0, 15, -0.02],
    [20.75, 0, 23, -0.02],
    [32, 0, -5, -0.02],
    [62, 0, -5, -0.02],
    [74, 0, -5, -0.02],
    [82, 0, -5, -0.02],
    [90, 0, -5, -0.02],
    [98, 0, -5, -0.02],
    [106, 0, -5, -0.02],
    [114, 0, -5, -0.02],
  ],
  CP_Sidewalk_Refuge_02: [
    [-4.25, -0.1, -5, -0.034],
  ],
  // The concrete deck extends under the sidewalk along the district's edge.
  CP_Slums_Pack_100x100_01: [
    [-149.4, 0, -102.2899, -0.028, 'CP_Deck'],
  ],
  CP_Vent_Grate_03: [
    [16.287, -0.142, -32.919, 0.014],
  ],
}).flatMap(([prefab, placements]) => placements.map(([x, y, z, delta, material = '']) =>
  [`${prefab}|${x},${y},${z}|${material}`, delta])));

export function adjustGroundPlacement(placement, material = '') {
  const delta = groundHeightAdjustments.get(`${placement.p}|${placement.t.join(',')}|${material}`);
  if (delta === undefined) return placement;
  const [x, y, z] = placement.t;
  return { ...placement, t: [x, y + delta, z] };
}

// Grid lines coincide with the edges of both authored underground openings.
// Store one height per vertex; foot support interpolates the rendered triangles.
export function buildStreetShoulders(footprints, holes, baseY) {
  const step = 2, flat = 3, run = 8;
  const x0 = Math.floor((Math.min(...footprints.map(r => r.min.x)) - flat - run) / step) * step - step;
  const z0 = Math.floor((Math.min(...footprints.map(r => r.min.z)) - flat - run) / step) * step - step;
  const cols = Math.ceil((Math.max(...footprints.map(r => r.max.x)) + flat + run - x0) / step) + 2;
  const rows = Math.ceil((Math.max(...footprints.map(r => r.max.z)) + flat + run - z0) / step) + 2;
  const heights = new Float32Array(cols * rows).fill(baseY - 0.04);
  for (const {min, max} of footprints) {
    for (let j = Math.floor((min.z - flat - run - z0) / step); j <= Math.ceil((max.z + flat + run - z0) / step); j++) {
      const z = z0 + j * step;
      for (let i = Math.floor((min.x - flat - run - x0) / step); i <= Math.ceil((max.x + flat + run - x0) / step); i++) {
        const x = x0 + i * step;
        const distance = Math.hypot(Math.max(min.x - x, x - max.x, 0), Math.max(min.z - z, z - max.z, 0));
        const t = Math.max(0, Math.min(1, (distance - flat) / run));
        const height = -0.16 + (baseY - 0.04 + 0.16) * t;
        const k = j * cols + i;
        heights[k] = Math.max(heights[k], height);
      }
    }
  }
  const positions = [], uvs = [], indices = [];
  const cells = new Uint8Array(cols * rows);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i, x = x0 + i * step, z = z0 + j * step;
      positions.push(x, heights[k], z);
      uvs.push(x, z);
      if (i + 1 >= cols || j + 1 >= rows) continue;
      if (holes.some(h => x >= h.x0 && x < h.x1 && z >= h.z0 && z < h.z1)) continue;
      const a = k, b = k + cols, c = b + 1, d = a + 1;
      if (Math.max(heights[a], heights[b], heights[c], heights[d]) <= baseY) continue;
      cells[k] = 1;
      indices.push(a, b, d, b, c, d);
    }
  }
  function heightAt(x, z) {
    const u = (x - x0) / step, v = (z - z0) / step;
    const i = Math.floor(u), j = Math.floor(v), k = j * cols + i;
    if (i < 0 || j < 0 || i >= cols - 1 || j >= rows - 1 || !cells[k]) return baseY;
    const dx = u - i, dz = v - j;
    const a = heights[k], b = heights[k + cols], c = heights[k + cols + 1], d = heights[k + 1];
    return Math.max(baseY, dx + dz <= 1
      ? a + dx * (d - a) + dz * (b - a)
      : c + (1 - dx) * (b - c) + (1 - dz) * (d - c));
  }
  return {positions, uvs, indices, heightAt};
}

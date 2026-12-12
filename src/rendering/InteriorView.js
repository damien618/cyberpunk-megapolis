import { MathUtils } from 'three';

// Signed clearance from the nearest wall. Negative in the approach band.
// Coordinates are in the same frame as the building's floor plan.
export function room(x, z, width, depth, floor, ceiling, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return p => {
    if (p.y < floor - .35 || p.y > ceiling) return -Infinity;
    const dx = p.x - x, dz = p.z - z;
    return Math.min(width * .5 - Math.abs(dx * c - dz * s),
                    depth * .5 - Math.abs(dx * s + dz * c));
  };
}

export function interiorView(rig, quality, rooms, occupied = null) {
  function proximity(pos) {
    let edge = -Infinity;
    for (const distance of rooms) {
      edge = Math.max(edge, distance(pos));
      if (edge >= 0) return 1;
    }
    return MathUtils.smoothstep(edge, -2.6, 0);
  }
  let detailed = false;
  function detail(amount) {
    // Separate thresholds avoid reallocating render targets at the entrance.
    detailed = amount > (detailed ? .18 : .58);
    quality.setDetailView(detailed);
    quality.interiorClarity = amount;
  }
  quality.photoDetail = pos => detail(occupied?.(pos) ? 1 : proximity(pos));
  rig.interiorView = (ctrl, dt) => {
    const amount = occupied?.(ctrl.pos) ? 1 : proximity(ctrl.pos);
    detail(amount);
    if (ctrl.mode !== 'ground' && ctrl.mode !== 'air') return 0;
    return rig.initialized ? MathUtils.damp(rig.indoorBlend, amount, 10, dt) : amount;
  };
}

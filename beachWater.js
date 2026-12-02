import * as THREE from 'three';
import { gerstnerGLSL, resolveWaves } from './oceanSurface.js';

const waves = {
  waves: [
    { dir: [.06, .998], len: 48, amp: .31, steep: 0, phase: 1.1 },
    { dir: [.31, .951], len: 72, amp: .23, steep: 0, phase: 3.5 },
    { dir: [-.39, .921], len: 20, amp: .105, steep: 0, phase: 0.6 },
    { dir: [.18, .984], len: 10, amp: .039, steep: 0, phase: 4.2 },
  ],
};
const shoreBands = [[.0163, 5.5, 'sin'], [.0071, 3.5, 'cos']];
const breakerSpeed = .142, breakerStart = -33, breakerRun = 26;
const breakerDrift = (x, t) => t * breakerSpeed + Math.sin(x * .038) * .14 + Math.sin(x * .086 + .7) * .046;

function breakerLift(shoreDistance, phase, depth) {
  const delta = shoreDistance - (breakerStart + breakerRun * phase);
  const shape = delta / (delta < 0 ? 1.64 : .93);
  return .21 * Math.sin(Math.PI * phase) * depth * Math.exp(-shape * shape);
}

export function createBeachWater(shoreZ, shelfZ, shelfY, seaY) {
  const { clamp, smoothstep } = THREE.MathUtils;
  const [[sinFreq, sinAmp], [cosFreq, cosAmp]] = shoreBands;
  const shoreAt = x => shoreZ + Math.sin(sinFreq * x) * sinAmp + Math.cos(cosFreq * x) * cosAmp;
  const oceanWaves = resolveWaves(waves);
  const depthAt = (shore, z) => {
    const t = clamp((shore - z) / (shore - shelfZ), 0, 1);
    return (seaY - shelfY) * t * (.35 + .65 * t) + Math.max(0, shelfZ - z) * .09;
  };
  function heightAt(x, z, time, intensity) {
    const shore = shoreAt(x);
    const depth = depthAt(shore, z);
    const scale = smoothstep(depth, .12, 2.45) * (1 + .21 * (1 - smoothstep(depth, 2.45, 7))) *
      smoothstep(z, -475, -205);
    let waveY = 0;
    for (const { amp, k, dir, omega, phase } of oceanWaves)
      waveY += amp * Math.sin(k * (dir[0] * x + dir[1] * z) - omega * time + phase);
    const phase = breakerDrift(x, time);
    let breaker = 0;
    if (depth > .18 && depth < 4.1) {
      const draft = smoothstep(depth, .18, 1.20);
      breaker = breakerLift(z - shore, phase - Math.floor(phase), draft) +
        breakerLift(z - shore, phase + .5 - Math.floor(phase + .5), draft);
    }
    return seaY + (waveY * scale + breaker) * intensity;
  }

  const number = x => x.toFixed(5);
  const shoreTerms = shoreBands.map(([f, a, fn]) => ` + ${number(a)} * ${fn}(x * ${number(f)})`).join('');
  const shoreGLSL = `float beachShore(float x) { return ${number(shoreZ)}${shoreTerms}; }`;
  const breakerGLSL = `
    float beachBreakerDrift(float x, float time) {
      return time * ${number(breakerSpeed)} + sin(x * .038) * .14 + sin(x * .086 + .7) * .046;
    }
    float beachBreakerCenter(float phase) {
      return ${number(breakerStart)} + ${number(breakerRun)} * phase;
    }`;
  const surfaceGLSL = `
    ${gerstnerGLSL(waves)}
    ${breakerGLSL}
    ${shoreGLSL}
    float beachDepth(vec2 p) {
      float shore = beachShore(p.x);
      float t = clamp((shore - p.y) / (shore - ${number(shelfZ)}), 0.0, 1.0);
      return ${number(seaY - shelfY)} * t * (.35 + .65 * t) + max(0.0, ${number(shelfZ)} - p.y) * .09;
    }
    void beachBreakingWave(float d, float phase, float draft, float dx, inout float y, inout vec2 gradient) {
      float delta = d - beachBreakerCenter(phase);
      float width = delta < 0.0 ? 1.64 : .93;
      float scaled = delta / width;
      float h = .21 * sin(3.14159265 * phase) * draft * exp(-scaled * scaled) * uWaveScale;
      y += h;
      gradient += vec2(dx, 1.0) * (-2.0 * delta / (width * width)) * h;
    }
    void beachSwell(vec2 p, float time, out float height, out vec2 gradient) {
      float dep = beachDepth(p);
      float scale = smoothstep(.12, 2.45, dep) * (1.0 + .21 * (1.0 - smoothstep(2.45, 7.0, dep))) *
        smoothstep(-475.0, -205.0, p.y);
      vec2 drift;
      float compression;
      seaGerstner(p, time, scale, height, drift, gradient, compression);
      if (dep > .18 && dep < 4.1) {
        float phase = beachBreakerDrift(p.x, time);
        float shoreDist = p.y - beachShore(p.x);
        float dx = -(${number(sinFreq * sinAmp)} * cos(p.x * ${number(sinFreq)}) -
          ${number(cosFreq * cosAmp)} * sin(p.x * ${number(cosFreq)}) + ${number(breakerRun)} *
          (.038 * .14 * cos(p.x * .038) + .086 * .046 * cos(p.x * .086 + .7)));
        float draft = smoothstep(.18, 1.2, dep);
        beachBreakingWave(shoreDist, fract(phase), draft, dx, height, gradient);
        beachBreakingWave(shoreDist, fract(phase + .5), draft, dx, height, gradient);
      }
    }`;
  return { shoreAt, heightAt, shoreGLSL, surfaceGLSL, breakerGLSL };
}

function segmentedAxis(bands) {
  const values = [bands[0][0]];
  for (const [from, to, count] of bands)
    for (let i = 1; i <= count; i++) values.push(from + (to - from) * i / count);
  return values;
}

// The waves need close-spaced rows under the breakers. Out at sea the swell
// is broader and flatter, so keep that geometry sparse.
export function beachSeaGeometry() {
  const xs = segmentedAxis([[-900, -180, 39], [-180, 180, 128], [180, 900, 39]]);
  const zs = segmentedAxis([[-1220, -345, 27], [-345, -117, 39], [-117, -20, 94]]);
  const geometry = new THREE.PlaneGeometry(1, 1, xs.length - 1, zs.length - 1);
  const { position, uv } = geometry.attributes;
  for (let row = 0; row < zs.length; row++) {
    for (let col = 0; col < xs.length; col++) {
      const i = row * xs.length + col;
      position.setXYZ(i, xs[col], -zs[row], 0);
      uv.setXY(i, xs[col] / 10, -zs[row] / 10);
    }
  }
  return geometry;
}

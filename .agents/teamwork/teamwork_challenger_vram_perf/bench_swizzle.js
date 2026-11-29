// Benchmark packMetalRough swizzling loop on Apple JavaScriptCore
const width = 1024;
const height = 1024;
const byteLength = width * height * 4; // 4,194,304 bytes

print(`=== packMetalRough Swizzling Stress Test ===`);
print(`Texture dimensions: ${width}x${height}`);
print(`Total texels (pixels): ${width * height}`);
print(`TypedArray length (Uint8ClampedArray): ${byteLength}`);

// 1. Exact iteration count and memory operations
let loopIterations = 0;
let arrayReads = 0;
let arrayWrites = 0;

const px = new Uint8ClampedArray(byteLength);
// Pre-fill with sample Unity MetallicSmoothness data
for (let i = 0; i < byteLength; i += 4) {
  px[i] = 180;     // R = metallic
  px[i + 1] = 0;   // G = unused in Unity
  px[i + 2] = 0;   // B = unused in Unity
  px[i + 3] = 210; // A = smoothness
}

const tStart = Date.now();
for (let i = 0; i < px.length; i += 4) {
  loopIterations++;
  const metal = px[i], smooth = px[i + 3];
  arrayReads += 2;
  px[i + 1] = 255 - smooth;   // G = roughness
  px[i + 2] = metal;          // B = metalness
  px[i] = 0;
  px[i + 3] = 255;
  arrayWrites += 4;
}
const tElapsed = Date.now() - tStart;

print(`Loop iterations executed: ${loopIterations.toLocaleString()}`);
print(`Array read operations: ${arrayReads.toLocaleString()}`);
print(`Array write operations: ${arrayWrites.toLocaleString()}`);
print(`Total array operations (reads + writes): ${(arrayReads + arrayWrites).toLocaleString()}`);
print(`Single execution time: ${tElapsed} ms`);

// 2. High-precision timing across 20 iterations
const N = 20;
const times = [];
for (let run = 0; run < N; run++) {
  const buf = new Uint8ClampedArray(byteLength);
  const t0 = Date.now();
  for (let i = 0; i < buf.length; i += 4) {
    const metal = buf[i], smooth = buf[i + 3];
    buf[i + 1] = 255 - smooth;
    buf[i + 2] = metal;
    buf[i] = 0;
    buf[i + 3] = 255;
  }
  const t1 = Date.now();
  times.push(t1 - t0);
}

const sum = times.reduce((a, b) => a + b, 0);
const avg = sum / N;
const min = Math.min(...times);
const max = Math.max(...times);
print(`\n--- 20-run Benchmark Stats ---`);
print(`Average loop time: ${avg.toFixed(2)} ms`);
print(`Min loop time: ${min} ms`);
print(`Max loop time: ${max} ms`);

// 3. Memory calculation per 1024x1024 texture swizzle
// In browser:
// 1. img: HTMLImageElement (CPU bitmap buffer): 1024 * 1024 * 4 = 4.19 MB
// 2. canvas: HTMLCanvasElement backing 2D store: 1024 * 1024 * 4 = 4.19 MB
// 3. getImageData ImageData.data Uint8ClampedArray: 1024 * 1024 * 4 = 4.19 MB
// 4. THREE.CanvasTexture creates upload copy: 1024 * 1024 * 4 = 4.19 MB
// Total transient CPU memory before GC: ~16.78 MB per 1K texture!
const transientCpuMemoryMB = (4 * byteLength) / (1024 * 1024);
print(`\n--- Memory Footprint Analysis ---`);
print(`Transient CPU memory allocated during one packMetalRough() call: ${transientCpuMemoryMB.toFixed(2)} MB`);

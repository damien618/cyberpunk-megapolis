// Patch the authored PBR surface before CSM registers it. World coordinates
// keep the detail continuous across instanced tiles and merged meshes.
function surface(material, key, uniforms, declarations, code) {
  const prior = material.onBeforeCompile;
  const priorKey = material.customProgramCacheKey();
  material.customProgramCacheKey = () => priorKey + '|' + key;
  material.onBeforeCompile = function(shader, renderer) {
    prior.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 vSurface;\n' + shader.vertexShader.replace(
      '#include <worldpos_vertex>', `#include <worldpos_vertex>
      vec4 surfacePoint = vec4(transformed, 1.);
      #ifdef USE_BATCHING
        surfacePoint = batchingMatrix * surfacePoint;
      #endif
      #ifdef USE_INSTANCING
        surfacePoint = instanceMatrix * surfacePoint;
      #endif
      vSurface = (modelMatrix * surfacePoint).xyz;`);
    shader.fragmentShader = 'varying vec3 vSurface;\n' + declarations + '\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', code + '\n#include <opaque_fragment>');
  };
}

export function marble(material) {
  surface(material, 'calacatta', {}, '', `
    vec2 slab = vSurface.xz + vSurface.y * vec2(.4, 1.);
    float seam = dot(slab, vec2(3.7, 5.2)) + sin(slab.y * 4. + sin(slab.x * 2.3))
      + .22 * sin(13. * slab.x + 2. * sin(slab.y * 7.)) + .07 * sin(41. * slab.y);
    float vein = abs(sin(seam));
    float edge = max(.035, fwidth(seam));
    outgoingLight *= 1. - (.13 * exp(-vein * 6.) + .19 * (1. - smoothstep(0.,edge,vein)))
      * (1. - smoothstep(.1, .6, edge));`);
}

export function caustics(material, time) {
  surface(material, 'pool-tile', { uPoolClock: time }, 'uniform float uPoolClock;', `
    vec3 nTile = abs(inverseTransformDirection(normal, viewMatrix));
    vec2 uvTile = nTile.y > .5 ? vSurface.xz : (nTile.x > .5 ? vSurface.zy : vSurface.xy);
    vec2 p = uvTile * 5.2;
    vec2 flow = uPoolClock * vec2(.43, -.32);
    vec2 bend = sin(p.yx + flow + .65 * sin(p * 1.37 - flow.yx));
    vec2 mosaic = (uvTile + .012 * bend) * 7.;
    vec2 grout = abs(fract(mosaic) - .5);
    vec2 aa = max(fwidth(mosaic), vec2(.001));
    vec2 joint = smoothstep(.47 - aa * .5, .47 + aa * .5, grout);
    float tone = fract(52.982 * fract(dot(floor(mosaic),vec2(.06711,.005837))));
    float detail = 1. - smoothstep(.14, .65, max(aa.x, aa.y));
    outgoingLight *= 1. + detail * (.15 * (tone - .5) - .24 * max(joint.x, joint.y));
    vec2 lens = p + 1.35 * bend + .45 * sin(p.yx * 1.8 - flow);
    float band = abs(sin(lens.x + flow.x) + cos(lens.y - flow.y));
    outgoingLight *= vec3(.87,.99,1.) + vec3(.40,.56,.52) * exp(-band * 8.) * detail;`);
}

export function poolSurface(material, time, optics) {
  material.clearcoat = 0;
  material.ior = 1.333;
  material.roughness = .19;
  material.metalness = 0;
  material.color.setHex(0x108ba8);
  material.opacity = .46;
  material.normalScale.setScalar(.16);
  surface(material, 'villa-pool', { uWaterTime: time, ...optics }, `
    uniform float uWaterTime;
    uniform vec4 uPoolBounds;
    uniform sampler2D uMirror, uBasin;
    uniform mat4 uProject;
    uniform bool uOptics;`, `
    if (uOptics) {
      vec2 pos = vSurface.xz;
      vec2 wind = vec2(.014, -.009) * uWaterTime;
      vec2 slope = texture2D(normalMap, pos * vec2(.12,.22) + wind).rg - .5;
      slope += .56 * (texture2D(normalMap, pos.yx * vec2(.27,-.18) - wind.yx).gr - .5);
      vec3 eye = normalize(cameraPosition - vSurface);
      vec3 waveNormal = normalize(vec3(slope.x, 2.4, slope.y));
      float angle = clamp(dot(eye, waveNormal), 0., 1.);
      float fresnel = .02 + .98 * pow(1. - angle, 5.);
      vec2 ripple = (mat3(viewMatrix) * vec3(slope.x,0.,slope.y)).xy;
      ripple.y += .65 * dot(slope, eye.xz);
      vec4 projected = uProject * vec4(vSurface, 1.);
      vec2 uv = projected.xy / projected.w + vec2(-.105,.18) * ripple;
      vec3 reflected = texture2D(uMirror, uv).rgb;
      vec2 edge = min(uv, 1. - uv);
      float valid = smoothstep(0., .04, min(edge.x,edge.y));
      vec2 screen = gl_FragCoord.xy / vec2(textureSize(uBasin, 0));
      vec2 rim = uPoolBounds.zw - abs(pos - uPoolBounds.xy);
      float depth = smoothstep(.0,.45,min(rim.x,rim.y));
      vec3 bottom = texture2D(uBasin, screen + ripple * .048 * depth).rgb;
      // Longer paths through water absorb red light first.
      float path = depth / max(.45, sqrt(1. - .56 * (1. - angle * angle)));
      vec3 water = bottom * exp(-vec3(.75,.24,.085) * path) + outgoingLight * .12;
      outgoingLight = mix(water, reflected, valid * (.07 + .93 * fresnel));
      diffuseColor.a = 1.;
    }`);
}

export function ripples(material, time) {
  surface(material, 'capillary', { uRippleClock: time }, 'uniform float uRippleClock;', `
    vec2 w = vSurface.xz;
    float wave = sin(w.y * 12. + w.x * 3. + uRippleClock * 1.8 + sin(w.x * 4. - uRippleClock))
               + sin(w.x * 9. - w.y * 7. + uRippleClock * 1.4);
    float fresnel = pow(1. - clamp(dot(normalize(vViewPosition),normal),0.,1.), 3.);
    float detail = 1. - smoothstep(15., 55., length(vViewPosition));
    outgoingLight *= 1. + detail * (.045 * wave + .35 * smoothstep(1.45,2.,wave));
    diffuseColor.a = mix(diffuseColor.a, .98, fresnel * .72);`);
}

export function tintedGlass(material) {
  surface(material, 'terminal-glass', {}, '', `
    float grazing = 1. - abs(dot(normalize(vViewPosition), normal));
    float pane = .5 + .5 * sin(floor(vSurface.x / 3.) * 15. + floor(vSurface.z / 3.) * 29.);
    diffuseColor.a = min(.8, diffuseColor.a + .42 * pow(grazing, 3.) + .035 * pane);
    outgoingLight *= mix(vec3(.86,.95,1.),vec3(.99,1.,1.),pane);`);
}

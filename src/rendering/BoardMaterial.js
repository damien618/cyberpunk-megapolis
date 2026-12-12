// Shared box UVs stretch a single wood texture across boards up to 17 m wide.
// Scale the two face axes in metres, keeping colour and relief registered.
export function boardMaterial(source) {
  const mat = source.clone();
  mat.customProgramCacheKey = () => 'metric-board-v1';
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      #ifdef USE_INSTANCING
        vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz),
                         length(instanceMatrix[2].xyz));
        vec2 face = abs(normal.y) > .5 ? size.xz : (abs(normal.x) > .5 ? size.zy : size.xy);
        vec2 grain = uv * face / 1.65 + fract(instanceMatrix[3].xz * .37);
        vMapUv = grain;
        vNormalMapUv = grain;
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = grain;
        #endif
      #endif
    `);
  };
  return mat;
}

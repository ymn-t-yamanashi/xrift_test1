import { MeshStandardMaterial, Vector3 } from 'three'

// 遠方の海面を空の地平線色へなじませる。
export const createSeaMaterial = (color: string) => {
  const material = new MeshStandardMaterial({ color, roughness: 1, metalness: 0.05, toneMapped: false })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.seaSkyLow = { value: new Vector3(113 / 255, 131 / 255, 138 / 255) }
    shader.uniforms.seaSkyHorizon = { value: new Vector3(216 / 255, 228 / 255, 233 / 255) }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSeaWorldPosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeaWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSeaWorldPosition;\nuniform vec3 seaSkyLow;\nuniform vec3 seaSkyHorizon;')
      .replace('#include <opaque_fragment>', `
        vec3 seaRay = vSeaWorldPosition - cameraPosition;
        float seaDistance = length(seaRay);
        vec3 skySrgb = mix(seaSkyLow, seaSkyHorizon, smoothstep(-0.32, 0.0, normalize(seaRay).y));
        vec3 skyColor = pow((skySrgb + 0.055) / 1.055, vec3(2.4));
        outgoingLight = mix(outgoingLight, skyColor, smoothstep(1400.0, 3600.0, seaDistance));
        #include <opaque_fragment>
      `)
  }
  return material
}

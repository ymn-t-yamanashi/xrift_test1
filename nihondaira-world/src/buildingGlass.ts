import { DoubleSide, MeshStandardMaterial } from 'three'

/** Approximate the sky and ground in the direction reflected by each pane. */
export function createBuildingGlassMaterial() {
  const material = new MeshStandardMaterial({
    vertexColors: true, roughness: 0.28, metalness: 0.08, side: DoubleSide,
  })
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 windowEye = normalize(vViewPosition);
      vec3 windowReflection = inverseTransformDirection(reflect(-windowEye, normal), viewMatrix);
      float windowSky = smoothstep(-0.12, 0.12, windowReflection.y);
      vec3 windowSkyColor = mix(vec3(0.68, 0.77, 0.81), vec3(0.25, 0.43, 0.65),
        smoothstep(0.0, 0.85, windowReflection.y));
      vec3 windowGroundColor = mix(vec3(0.045, 0.072, 0.037), vec3(0.12, 0.16, 0.09),
        smoothstep(-0.75, 0.0, windowReflection.y));
      float windowPane = smoothstep(0.025, 0.065, diffuseColor.b - diffuseColor.r);
      float windowFresnel = 0.10 + 0.48 * pow(1.0 - clamp(dot(normal, windowEye), 0.0, 1.0), 5.0);
      outgoingLight = mix(outgoingLight, mix(windowGroundColor, windowSkyColor, windowSky),
        windowPane * windowFresnel);
      #include <opaque_fragment>
    `)
  }
  material.customProgramCacheKey = () => 'building-glass-sky-ground-v1'
  return material
}

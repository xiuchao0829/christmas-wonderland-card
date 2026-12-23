import * as THREE from 'three';
import { GeometryBatch } from './sculptKit';

// Both surfaces are smooth. Keep them independent of the wool and powder
// batches that generate strands on the cottages, characters and garlands.
export class PineBatches {
  readonly glaze = new GeometryBatch();
  readonly snow = new GeometryBatch();
}

export function pineMaterial(snow: boolean, grain: THREE.DataTexture) {
  const material = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: snow ? .78 : .68,
    clearcoat: snow ? .04 : .08,
    clearcoatRoughness: snow ? .72 : .65,
    metalness: 0,
    envMapIntensity: snow ? .36 : .45,
    specularIntensity: snow ? .24 : .32,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.pineGrain = { value: grain };
    shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform sampler2D pineGrain;')
    .replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      vec3 treePos = cameraPosition - (vec4(vViewPosition, 0.) * viewMatrix).xyz;
      float frost = smoothstep(62., 70., -treePos.z);
      vec2 grainUv = treePos.xy + treePos.z * vec2(.71,-.53);
      vec3 powder = texture2D(pineGrain, grainUv * 1.72).rgb;
      float flecks = texture2D(pineGrain, grainUv * .42).r;
      diffuseColor.rgb *= 1. + frost * (.18*(flecks-.5) + .28*(powder.g-.5));
      roughnessFactor = mix(roughnessFactor, .91, frost);

    `)
    .replace('#include <lights_physical_fragment>', `
      #include <lights_physical_fragment>
      material.clearcoat *= 1. - frost * .85;
    `)
    .replace('#include <opaque_fragment>', `
      vec3 eye = normalize(vViewPosition);
      float rim = pow(1. - clamp(dot(eye,normal),0.,1.), 2.6);
      // Soft matte velvet sheen instead of glossy plastic highlights
      vec3 refl = reflect(-eye, normal);
      float softbox = pow(max(0.,dot(refl,normalize(vec3(-.64,.67,.49)))), 9.);
      float glint = pow(max(0.,dot(refl,normalize(vec3(.58,.4,.68)))), 16.);
      vec3 fill = diffuseColor.rgb * vec3(.215,.215,.245) + vec3(.016,.014,.027);
      outgoingLight = .82 * outgoingLight + fill;
      outgoingLight += rim * (1. - .55*frost) * vec3(.16,.19,.23);
      outgoingLight += vec3(1.,.965,.92) * (1. - frost * .7) * (softbox + glint * .45) * ${snow ? '.04' : '.085'};
      outgoingLight += frost * (powder.b*.16 + .07*(powder.r-.5)) * diffuseColor.rgb;\n      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey = () => snow ? 'pine-icing' : 'pine-glaze';
  return material;
}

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
    roughness: snow ? .42 : .295,
    clearcoat: snow ? .26 : .46,
    clearcoatRoughness: snow ? .35 : .23,
    metalness: 0,
    envMapIntensity: snow ? .6 : .93,
    specularIntensity: snow ? .54 : .78,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.pineGrain = { value: grain };
    shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform sampler2D pineGrain;')
    .replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      vec3 treePos = cameraPosition - (vec4(vViewPosition, 0.) * viewMatrix).xyz;
      float frost = smoothstep(62.,70.,-treePos.z)*(1.-smoothstep(99.,107.,-treePos.z));
      vec2 grainUv = treePos.xy + treePos.z * vec2(.71,-.53);
      vec3 powder = texture2D(pineGrain, grainUv * 1.72).rgb;
      float flecks = texture2D(pineGrain, grainUv * .42).r;
      diffuseColor.rgb *= 1. + frost * (.23*(flecks-.5) + .38*(powder.g-.5));
      roughnessFactor = mix(roughnessFactor,.87,frost);

    `)
    .replace('#include <lights_physical_fragment>', `
      #include <lights_physical_fragment>
      material.clearcoat *= 1. - frost;
    `)
    .replace('#include <opaque_fragment>', `
      vec3 eye = normalize(vViewPosition);
      float rim = pow(1. - clamp(dot(eye,normal),0.,1.), 2.6);
      // Wide softbox reflections travel around the polished, curved lip
      // with the view. Reflected snow fills the underside of each tier.
      vec3 refl = reflect(-eye, normal);
      float softbox = pow(max(0.,dot(refl,normalize(vec3(-.64,.67,.49)))), 13.);
      float glint = pow(max(0.,dot(refl,normalize(vec3(.58,.4,.68)))), 24.);
      vec3 fill = diffuseColor.rgb * vec3(.205,.205,.24) + vec3(.016,.014,.027);
      outgoingLight = .79 * outgoingLight + fill;
      outgoingLight += rim * (1. - .74*frost) * vec3(.19,.23,.27);
      outgoingLight += vec3(1.,.965,.92) * (1. - frost) * (softbox + glint * .69) * ${snow ? '.126' : '.35'};
      outgoingLight += frost * (powder.b*.23 + .09*(powder.r-.5)) * diffuseColor.rgb;\n      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey = () => snow ? 'pine-icing' : 'pine-glaze';
  return material;
}

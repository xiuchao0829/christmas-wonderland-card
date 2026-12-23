import * as THREE from 'three';
import type { HaloPointInput } from './dreamMaterials';

// A low-resolution irradiance volume follows the walkable corridor. The many
// small stationary lanterns can tint snow and felt with one trilinear sample.
export function bakeLightField(lamps: HaloPointInput[]) {
  const w = 80, h = 68, d = 608;
  const bytes = new Uint8Array(w * h * d);
  for (const lamp of lamps) {
    const { x, y, z } = lamp.pos;
    const size = lamp.size ?? 1;
    const window = lamp.color === '#ffac56';
    const overhead = z > -31 && y > 4.45;
    const radius = Math.min(2.4, window ? 1.22 : .34 + .62 * size);
    const energy = overhead ? .065 : window ? .24 : size > 1.5 ? .7 : .28;
    const cx = (x + 10) * 4 - .5, cy = (y + 1) * 4 - .5, cz = (z + 144) * 4 - .5;
    const r = Math.ceil(radius * 4);
    for (let k = Math.max(0, Math.floor(cz) - r); k <= Math.min(d - 1, cz + r); k++) {
      for (let j = Math.max(0, Math.floor(cy) - r); j <= Math.min(h - 1, cy + r); j++) {
        for (let i = Math.max(0, Math.floor(cx) - r); i <= Math.min(w - 1, cx + r); i++) {
          const t = ((i-cx)**2 + (j-cy)**2 + (k-cz)**2) / (16 * radius * radius);
          if (t >= 1) continue;
          const idx = (k * h + j) * w + i;
          const incident = energy * (1-t)**2 / (.82 + 7*t);
          bytes[idx] = Math.min(255, bytes[idx] + Math.round(incident * 195));
        }
      }
    }
  }
  const texture = new THREE.Data3DTexture(bytes, w, h, d);
  texture.format = THREE.RedFormat;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function receiveWarmLight(material: THREE.MeshStandardMaterial, field: THREE.Data3DTexture, illumination = { value: 1 }) {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '-lamp';
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.uLamps = { value: field };
    shader.uniforms.uTreeLight = illumination;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform highp sampler3D uLamps;
        uniform float uTreeLight;`)
      .replace('#include <opaque_fragment>', `
        vec3 wp = cameraPosition - (vec4(vViewPosition, 0.) * viewMatrix).xyz;
        vec3 lampUv = (wp + vec3(10.,1.,144.)) / vec3(20.,17.,152.);
        float illumination = texture(uLamps, lampUv).r;
        if (wp.z < -103.) {
          float clearing = smoothstep(103.,112.,-wp.z);
          float stepAt = .79 * (1.-clamp(wp.y / 14.2, 0.,1.));
          float wake = smoothstep(0.,.16,uTreeLight-stepAt);
          float tree = 1.-smoothstep(4.5,7.,length(wp.xz-vec2(0.,-128.5)));
          // Keep the clearing in cool moonlight. Only the tree picks up the
          // travelling reflection, with local amber pools from the real bulbs.
          vec3 moon = mix(vec3(.36,.46,.72), vec3(.70,.78,.96), tree);
          outgoingLight *= mix(vec3(1.), moon, clearing);
          outgoingLight += tree * wake * vec3(.135,.068,.026) * diffuseColor.rgb;
          // Let the low mushroom lamps warm the path more than the canopy.
          float canopy = tree * smoothstep(.65,1.8,wp.y);
          illumination *= mix(1., wake * (1. - .59 * canopy), clearing);
        }
        outgoingLight += vec3(1.25, .59, .195) * illumination * (.21 + .79 * diffuseColor.rgb);
        #include <opaque_fragment>`);
  };
}

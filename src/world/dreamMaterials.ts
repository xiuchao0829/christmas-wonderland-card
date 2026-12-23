import * as THREE from 'three';

/**
 * Shared atmospheric sky & ground horizon color GLSL snippet so distant snow terrain
 * blends seamlessly into the sky dome at every elevation and 360° orbit angle.
 */
export const SHARED_SKY_GLSL = /* glsl */ `
uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyHorizon;
uniform float uStarVis;
uniform float uTime;

float hash21Sky(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec3 computeDreamSky(vec3 dir, bool withStars) {
  float h = clamp(dir.y, -0.15, 1.0);
  float tLow = smoothstep(-0.04, mix(.19,.28,uStarVis), h);
  float tHigh = smoothstep(.15, mix(.52,.58,uStarVis), h);
  vec3 col = mix(uSkyHorizon, uSkyMid, tLow);
  col = mix(col, uSkyTop, tHigh);

  // Concentrate sunlight around a small solar disc, keeping the rest of the sky blue.
  if (withStars) {
    float d = length(dir - normalize(vec3(-.065,.424,-1.)));
    float daylight = 1. - smoothstep(0.,.55,uStarVis);
    float disc = 1. - smoothstep(.027,.031,d);
    float halo = .57 * exp(-75.*d*d) + 1.36 * exp(-600.*d*d);
    col += daylight * vec3(1.,.88,.64) * (disc * 2.8 + halo);
  }

  if (withStars && h > .03 && uStarVis > .22) {
    // Pleated curtains in spherical coordinates, so an orbit never meets
    // the edge of a sky card. Fade out gracefully at both poles.
    float lon = atan(dir.x, -dir.z);
    float w = lon + .018*sin(lon*12. + uTime*.31);
    float hem = .245 + .064*sin(w*6.+.09*uTime) - .033*cos(w*13.-.14*uTime);
    float height = h - hem;
    float fold = .42 + .28*cos(w*18.+.37*uTime) + .15*sin(w*34.-.4*uTime)
                + .09*sin(w*117.+uTime*.72);
    float aurora = (smoothstep(-.024,.034,height) * exp(-max(0.,height)*10.)
                   + .19 * exp(-abs(height)*12.)) * fold * smoothstep(.3,.97,uStarVis);
    vec3 hue = mix(vec3(.075,.62,.72), vec3(.49,.19,.78), .5+.5*sin(5.*w + 7.*h));
    col += hue * aurora * .245;
  }

  if (withStars && h > 0.06 && uStarVis > 0.05) {
    vec2 starUv = dir.xz / (dir.y + 0.38) * 31.0;
    vec2 cell = floor(starUv);
    vec2 f = fract(starUv) - 0.5;
    float rnd = hash21Sky(cell);
    if (rnd > 0.76) {
      vec2 jitter = (vec2(rnd, fract(rnd * 17.3)) - 0.5) * 0.55;
      float d = length(f - jitter);
      float twinkle = 0.65 + 0.35 * sin(uTime * (1.8 + rnd * 3.5) + rnd * 40.0);
      vec2 axes = abs(f - jitter);
      // Only the brightest points have visible diffraction spikes.
      float glimmer = smoothstep(.91, .99, rnd) *
                      exp(-42. * min(axes.x, axes.y) - 12. * max(axes.x, axes.y));
      float spark = ((1. - smoothstep(.006, .065, d)) + glimmer * 1.32 + .08 * exp(-9. * d))
                    * smoothstep(0.03, 0.22, h);
      col += vec3(1.0, 0.96, 0.88) * spark * twinkle * uStarVis * (.21 + 1.32 * smoothstep(.83, 1., rnd));
    }
  }
  return col;
}
`;

export interface DreamSharedUniforms {
  uTime: { value: number };
  uSkyTop: { value: THREE.Color };
  uSkyMid: { value: THREE.Color };
  uSkyHorizon: { value: THREE.Color };
  uStarVis: { value: number };
  uRippleCenter: { value: THREE.Vector3 };
}

/**
 * Generates ONE shared 256x256 4-channel seamless DataTexture (`grainField`):
 * R: Soft hand-felted wool / clay mottling
 * G: Fine wool fiber / sugar-frost micro-grain
 * B: Crisp diamond ice-sparkle flecks
 * A: Micro-crevice pores
 */
export function createSharedGrainField(): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);

  // Tileable periodic value noise helper
  const hash = (x: number, y: number, seed: number) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    let n = wx * 374761393 + wy * 668265263 + seed * 1442695041;
    n = (n ^ (n >> 13)) * 1274126177;
    return ((n ^ (n >> 16)) >>> 0) / 4294967295;
  };

  const smoothTileNoise = (fx: number, fy: number, period: number, seed: number) => {
    const px = fx * period;
    const py = fy * period;
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const tx = px - ix;
    const ty = py - iy;
    const ux = tx * tx * (3 - 2 * tx);
    const uy = ty * ty * (3 - 2 * ty);

    const wrap = (v: number) => ((v % period) + period) % period;
    const a = hash(wrap(ix), wrap(iy), seed);
    const b = hash(wrap(ix + 1), wrap(iy), seed);
    const c = hash(wrap(ix), wrap(iy + 1), seed);
    const d = hash(wrap(ix + 1), wrap(iy + 1), seed);
    return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
  };

  for (let y = 0; y < size; y++) {
    const fy = y / size;
    for (let x = 0; x < size; x++) {
      const fx = x / size;
      const idx = (y * size + x) * 4;

      const mottle =
        smoothTileNoise(fx, fy, 8, 11) * 0.55 +
        smoothTileNoise(fx, fy, 16, 23) * 0.3 +
        smoothTileNoise(fx, fy, 32, 37) * 0.15;

      const fiber =
        smoothTileNoise(fx, fy, 48, 53) * 0.55 +
        smoothTileNoise(fx, fy, 96, 71) * 0.45;

      const rawSpark = hash(x, y, 97);
      const sparkle = rawSpark > 0.965 ? Math.min(1, (rawSpark - 0.965) * 28.5) : 0;

      const pore = smoothTileNoise(fx, fy, 64, 113);

      data[idx] = Math.round(mottle * 255);
      data[idx + 1] = Math.round(fiber * 255);
      data[idx + 2] = Math.round(sparkle * 255);
      data[idx + 3] = Math.round(pore * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Pure-code 256x128 HalfFloatType Equirectangular HDR reflection probe (`threejs-dream-architecture`):
 * Gives pearls, antique brass streetlamps, crystal ice droplets, and glass ornaments natural catchlights
 * with zero external .hdr asset loading delay.
 */
export function createCodeHdrEnvironment(): THREE.DataTexture {
  const w = 256;
  const h = 128;
  const data = new Uint16Array(w * h * 4);

  const keyDir = new THREE.Vector3(-0.38, 0.64, 0.66).normalize();
  const fillDir = new THREE.Vector3(0.55, 0.35, -0.75).normalize();
  const dir = new THREE.Vector3();

  for (let y = 0; y < h; y++) {
    const v = 1.0 - (y + 0.5) / h;
    const theta = (1.0 - v) * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const phi = u * Math.PI * 2.0;
      dir.set(-sinT * Math.sin(phi), cosT, -sinT * Math.cos(phi)).normalize();

      // Cool pastel sky zenith + warm blush snow ground bounce
      const upMix = THREE.MathUtils.smoothstep(dir.y, -0.25, 0.75);
      let r = THREE.MathUtils.lerp(0.95, 0.78, upMix);
      let g = THREE.MathUtils.lerp(0.84, 0.85, upMix);
      let b = THREE.MathUtils.lerp(0.87, 0.98, upMix);

      // Focused warm key winter sun catchlight
      const keySpot = Math.pow(Math.max(0, dir.dot(keyDir)), 96) * 4.8;
      // Soft rose-lavender secondary fill window
      const fillSpot = Math.pow(Math.max(0, dir.dot(fillDir)), 36) * 1.45;

      r += keySpot * 1.05 + fillSpot * 0.95;
      g += keySpot * 0.96 + fillSpot * 0.82;
      b += keySpot * 0.85 + fillSpot * 0.96;

      const idx = (y * w + x) * 4;
      data[idx] = THREE.DataUtils.toHalfFloat(r);
      data[idx + 1] = THREE.DataUtils.toHalfFloat(g);
      data[idx + 2] = THREE.DataUtils.toHalfFloat(b);
      data[idx + 3] = THREE.DataUtils.toHalfFloat(1.0);
    }
  }

  const envTex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  envTex.minFilter = THREE.LinearFilter;
  envTex.magFilter = THREE.LinearFilter;
  envTex.needsUpdate = true;
  return envTex;
}

/**
 * Tactile Needle-Felt / Clay / Brass-Auto-Detect Material (`finishRide` + `grainField` pattern):
 * Used on felt cottages, marshmallow pine lobes, yarn pom-poms, snowmen, elves, and bronze streetlamps.
 */
export function createFeltMaterial(
  grainTex: THREE.DataTexture,
  options: {
    roughness?: number;
    sheenStrength?: number;
    autoDetectBrass?: boolean;
    vertexColors?: boolean;
    color?: THREE.ColorRepresentation;
  } = {}
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: options.color ?? '#ffffff',
    vertexColors: options.vertexColors ?? true,
    roughness: options.roughness ?? 0.84,
    metalness: 0.04,
  });

  const sheenStrength = options.sheenStrength ?? 0.34;
  const detectBrass = options.autoDetectBrass ? 1.0 : 0.0;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGrainTex = { value: grainTex };
    shader.uniforms.uSheenStrength = { value: sheenStrength };
    shader.uniforms.uDetectBrass = { value: detectBrass };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vWorldPos;
         varying vec3 vWorldNorm;
         varying float vPaverEdge;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vPaverEdge = 0.;
         #ifdef USE_INSTANCING
           if (instanceMatrix[3].z > -30.) {
             vPaverEdge = max(abs(position.x)/.185,abs(position.z)/.149);
           }
         #endif
         vec4 wpFelt = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           wpFelt = instanceMatrix * wpFelt;
         #endif
         wpFelt = modelMatrix * wpFelt;
         vWorldPos = wpFelt.xyz;
         vec3 wnFelt = objectNormal;
         #ifdef USE_INSTANCING
           wnFelt = mat3(instanceMatrix) * wnFelt;
         #endif
         vWorldNorm = normalize(mat3(modelMatrix) * wnFelt);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform sampler2D uGrainTex;
         uniform float uSheenStrength;
         uniform float uDetectBrass;
         varying vec3 vWorldPos;
         varying vec3 vWorldNorm;
         varying float vPaverEdge;

         vec4 sampleTriplanarFelt(vec3 p, vec3 n, float scale) {
           vec3 w = pow(abs(normalize(n)), vec3(3.0));
           w /= max(w.x + w.y + w.z, 0.0001);
           return texture2D(uGrainTex, p.yz * scale) * w.x
                + texture2D(uGrainTex, p.xz * scale) * w.y
                + texture2D(uGrainTex, p.xy * scale) * w.z;
         }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         vec4 feltG = sampleTriplanarFelt(vWorldPos, vWorldNorm, 0.62);
         float feltMicro = (feltG.g - 0.5) * 0.16 + (feltG.r - 0.5) * 0.10;
         diffuseColor.rgb *= (0.99 + (feltG.r - .5) * .27 + (feltG.g - .5) * .35 + (feltG.a - .5) * .12);

         // Windblown powder collects at the edges of individual cobbles.
         float frost = smoothstep(.64,1.06,vPaverEdge + .41*(feltG.r-.5) + .55*(feltG.g-.5));
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.99,.97,1.)*(.85+.35*feltG.a), frost);

         // Optional brass pigment auto-detection (for antique bronze streetlamps & door hardware)
         float brassMask = 0.0;
         if (uDetectBrass > 0.5) {
           brassMask = smoothstep(0.055, 0.16, diffuseColor.g - diffuseColor.b)
                     * smoothstep(0.035, 0.15, diffuseColor.r - diffuseColor.g)
                     * (1.0 - smoothstep(0.72, 0.90, diffuseColor.b));
         }
         roughnessFactor = clamp(mix(roughnessFactor + feltMicro, 0.36, brassMask), 0.28, 0.96);`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
         if (uDetectBrass > 0.5) {
           float bMask = smoothstep(0.055, 0.16, diffuseColor.g - diffuseColor.b)
                       * smoothstep(0.035, 0.15, diffuseColor.r - diffuseColor.g)
                       * (1.0 - smoothstep(0.72, 0.90, diffuseColor.b));
           metalnessFactor = mix(metalnessFactor, 0.44, bMask);
         }`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         float microH = feltG.g * 0.7 + feltG.a * 0.3;
         vec2 feltSlope = vec2(dFdx(microH), dFdy(microH));
         normal = normalize(normal - vec3(feltSlope, 0.) * .82);`
      )
      .replace(
        '#include <opaque_fragment>',
        `// Soft pastel needle-felt Fresnel rim sheen so cushions & pines look fluffy, never plastic
         float ndvFelt = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
         float feltRim = pow(1.0 - ndvFelt, 2.4);
         float nap = .55 + .9 * feltG.g;
         float canopy = smoothstep(114.,122.,-vWorldPos.z)*smoothstep(1.4,2.6,vWorldPos.y);
         outgoingLight += canopy * (diffuseColor.rgb * vec3(.27,.30,.29) + vec3(.019,.012,.009));
         outgoingLight += (diffuseColor.rgb + vec3(.20, .16, .19)) * uSheenStrength * .83 * feltRim * nap;
         #include <opaque_fragment>`
      );
  };

  mat.customProgramCacheKey = () => `felt-${sheenStrength}-${detectBrass}`;
  return mat;
}

/**
 * Plush Whipped-Cream Frosting Snow Material (for roof snow caps, pine snow trim, mailbox snow hats):
 * Preserves creamy warm-blush 3D shading with subtle diamond frost sparkles & plush rim glow.
 */
export function createPlushSnowMaterial(
  grainTex: THREE.DataTexture,
  vertexColors = true
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#fdf9fb',
    vertexColors,
    roughness: 0.78,
    metalness: 0.02,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGrainTex = { value: grainTex };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vSnowWPos;
         varying vec3 vSnowWNorm;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 wpS = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           wpS = instanceMatrix * wpS;
         #endif
         wpS = modelMatrix * wpS;
         vSnowWPos = wpS.xyz;
         vec3 wnS = objectNormal;
         #ifdef USE_INSTANCING
           wnS = mat3(instanceMatrix) * wnS;
         #endif
         vSnowWNorm = normalize(mat3(modelMatrix) * wnS);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform sampler2D uGrainTex;
         varying vec3 vSnowWPos;
         varying vec3 vSnowWNorm;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         vec3 sw = pow(abs(normalize(vSnowWNorm)), vec3(3.0));
         sw /= max(sw.x + sw.y + sw.z, 0.0001);
         vec4 sg = texture2D(uGrainTex, vSnowWPos.yz * 0.85) * sw.x
                 + texture2D(uGrainTex, vSnowWPos.xz * 0.85) * sw.y
                 + texture2D(uGrainTex, vSnowWPos.xy * 0.85) * sw.z;
         vec4 sgFine = texture2D(uGrainTex, vSnowWPos.xz * 2.7 + vSnowWPos.xy * 1.1);
         diffuseColor.rgb *= (1.02 + (sg.r - .5) * .24 + (sg.g - .5) * .27 + (sg.a - .5) * .13);
         roughnessFactor = clamp(0.76 + (sg.g - 0.5) * 0.14 - sgFine.b * 0.35, 0.32, 0.92);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         // Low-frequency clumps are still visible at the scale of a whole roof.
         float sh = sg.g * .44 + sg.r * .56 + sg.a * .21;
         normal = normalize(normal + vec3(dFdx(sh), dFdy(sh), 0.0) * 1.36);`
      )
      .replace(
        '#include <opaque_fragment>',
        `float ndvS = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
         float rimS = pow(1.0 - ndvS, 2.5);
         // Subtle sugar-crystal glints + soft warm-lavender snow subsurface lift (strictly below bloom threshold!)
         float glint = (sg.b + .28 * sgFine.b) * (1.2 - .64*ndvS);
         outgoingLight += vec3(.26, .29, .37) * rimS * (.41 + sg.a);
         outgoingLight += reflectedLight.indirectDiffuse * (0.14 * rimS) + vec3(0.95, 0.92, 0.90) * glint;
         #include <opaque_fragment>`
      );
  };

  mat.customProgramCacheKey = () => 'plush-snow-v1';
  return mat;
}

/**
 * Unified Shadow-Receiving Snow & Frosted-Ice Ground Material (`threejs-dream-architecture` Rule #5):
 * Built on MeshStandardMaterial + onBeforeCompile so cottages, mushrooms, trees, and lanterns cast
 * real soft shadows and warm light pools, while:
 * - Act 2 (`z in [-69, -34]`) transforms the central path into a gleaming frosted ice sheet with
 *   Fresnel pastel reflections + animated concentric golden ripples around the baby mushroom!
 * - Distant terrain blends seamlessly into `computeDreamSky(viewRay, false)` to erase any horizon seam.
 */
export function createUnifiedGroundMaterial(
  grainTex: THREE.DataTexture,
  shared: DreamSharedUniforms
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#faf6f9',
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.03,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGrainTex = { value: grainTex };
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uSkyTop = shared.uSkyTop;
    shader.uniforms.uSkyMid = shared.uSkyMid;
    shader.uniforms.uSkyHorizon = shared.uSkyHorizon;
    shader.uniforms.uStarVis = shared.uStarVis;
    shader.uniforms.uRippleCenter = shared.uRippleCenter;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vGroundWPos;
         varying float vIceMask;
         varying vec2 vTrail;`
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
         // Vertex color B channel encodes ice-stream mask in Act 2; R/G encode path cobble/footprint tint
         #ifdef USE_COLOR
           vIceMask = clamp((vColor.b - vColor.r) * 3.2, 0.0, 1.0);
         #else
           vIceMask = 0.0;
         #endif`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vTrail = uv;
         vGroundWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform sampler2D uGrainTex;
         uniform vec3 uRippleCenter;
         varying vec3 vGroundWPos;
         varying float vIceMask;
         varying vec2 vTrail;
         ${SHARED_SKY_GLSL}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         vec4 gg = texture2D(uGrainTex, vGroundWPos.xz * 0.65);
         vec4 ggFine = texture2D(uGrainTex, vGroundWPos.xz * 2.9);

         float iceAmt = smoothstep(.08, .63, vIceMask);
         float snowGrain = (gg.g - .5) * .33 + (gg.r - .5) * .32 + (gg.a - .5) * .23;
         diffuseColor.rgb *= (1. + snowGrain);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.49,.46,.55) + snowGrain * .66, iceAmt);
         // Staggered shallow boot impressions follow the centreline through
         // the pine village and continue to the gifts in the clearing.
         float spacing = mix(.47, .62, smoothstep(100., 117., vTrail.y));
         float k = min(vTrail.y, 107.) / .47 + max(0., vTrail.y-107.) / .62;
         float side = mod(floor(k), 2.) * 2. - 1.;
         vec2 q = vec2(vTrail.x - side * .105 - .16*sin(vTrail.y * .83), (fract(k)-.5)*spacing);
         q.x -= side * q.y * .24;
         float plazaPrint = smoothstep(104., 113., vTrail.y);
         float printDist = length(q * mix(vec2(12.5, 7.3), vec2(8.6, 5.3), plazaPrint)) + (gg.g - .5)*.28;
         float printMask = smoothstep(67., 71., vTrail.y) * (1. - smoothstep(124., 126., vTrail.y));
         float depression = (1. - smoothstep(.45, 1.16, printDist)) * printMask;
         float ridge = exp(-pow(abs(printDist - 1.1)*4., 2.)) * printMask;
         diffuseColor.rgb *= 1. + ridge*.09 - depression * vec3(.34,.31,.23) * (1. + .57 * plazaPrint);
         roughnessFactor = mix(
           clamp(0.82 + (gg.g - 0.5) * 0.12 - ggFine.b * 0.28, 0.36, 0.94),
           0.15 + gg.g * 0.10,
           iceAmt
         );`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         float gh = mix(.44 * gg.g + .28*gg.r + .28*gg.a, gg.r * .58 + gg.g*.4, iceAmt);
         gh += ridge*.26 - depression * .93;
         normal = normalize(normal + vec3(dFdx(gh), dFdy(gh), 0.0) * mix(1.43, .62, iceAmt));`
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 viewToFrag = vGroundWPos - cameraPosition;
         float fragDist = length(viewToFrag);
         vec3 viewRay = viewToFrag / max(fragDist, 0.001);

         // Act 2 frosted ice pastel reflection + concentric golden glowing ripples!
         float iceF = iceAmt;
         if (iceF > 0.02) {
           float ndvI = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
           float fresnelI = pow(1.0 - ndvI, 2.4);
           // Soft reflected warm-gold & pastel-pink mushroom canopy glow on the ice road
           float glowBands = 0.5 + 0.5 * sin(vGroundWPos.z * 0.55 + vGroundWPos.x * 0.8);
           vec3 mushroomRefl = mix(vec3(.76,.52,.76), vec3(1.,.72,.31), glowBands);
           outgoingLight += mushroomRefl * (.018 + .33 * fresnelI) * iceF;

           // Concentric golden light ripples around the glowing baby mushroom in Act 2
           float rDist = length(vGroundWPos.xz - uRippleCenter.xz);
           if (rDist < 2.4) {
             float phase = (rDist + (gg.g-.5)*.041)*24. - uTime*1.7;
             float wave = .5 + .5*cos(phase);
             float ring = pow(wave, 8.) * (.65 + gg.g * .54) * smoothstep(.3,.48,rDist) * (1. - smoothstep(.66,1.23,rDist));
             vec2 specUV = vGroundWPos.xz * vec2(.92,2.4);
             vec4 fractured = texture2D(uGrainTex, specUV);
             float distort = (gg.r-.5)*.15 + (fractured.r-.5)*.28;
             float gleam = exp(-pow(abs(vGroundWPos.x-uRippleCenter.x + distort)*7., 2.))
                         * (.18 + pow(fractured.g, 3.)*7.5 + .26 * gg.a);
             float corePool = exp(-rDist * rDist * 2.) * .69;
             // Broken vertical caustic beneath the tiny glowing stalk.
             vec2 ray = normalize(cameraPosition.xz - uRippleCenter.xz);
             vec2 delta = vGroundWPos.xz - uRippleCenter.xz;
             float across = dot(delta, vec2(ray.y, -ray.x)) + distort;
             float spec = exp(-across * across * 54.) * smoothstep(.0,.32,dot(ray, delta))
                        * (1. - smoothstep(.75, 2.4, rDist));
             float fleck = smoothstep(.57, .87, gg.a) + 3.5 * gg.b;
             outgoingLight += vec3(3.6, 1.95, .52) * spec * (.09 + 2.2 * fleck) * iceF;
             outgoingLight += vec3(2.6, 1.39, .33) * (ring*.88 + corePool*.77 + gleam*.44) * iceF;
           }
         }

         // Diamond snow crystal micro-sparkles near camera
         float nearSpark = (gg.b + ggFine.b * .25) * (1.0 - smoothstep(3.0, 18.0, fragDist)) * 1.37;
         outgoingLight += vec3(1.0, 0.98, 0.95) * nearSpark;
         outgoingLight += vec3(.15,.124,.105) * smoothstep(68.,72.,vTrail.y) * (1. - smoothstep(91.,98.,vTrail.y));

         // Seamless horizon blend into sky backdrop so zero hard ground edge ever exists
         float horizonFade = smoothstep(34.0, 68.0, fragDist);
         vec3 skyBackdrop = computeDreamSky(normalize(vec3(viewRay.x, max(viewRay.y, 0.02), viewRay.z)), false);
         outgoingLight = mix(outgoingLight, skyBackdrop, horizonFade);

         #include <opaque_fragment>`
      );
  };

  mat.customProgramCacheKey = () => 'unified-snow-ice-ground-v1';
  return mat;
}

/**
 * Translucent Bioluminescent Mushroom Material (Act 2):
 * Vertex colors encode cap pastel hue (pink / lavender / ice-mint / peach) while
 * shader injects warm golden subsurface glow radiating from the gills & inner stem!
 */
export function createBiolumMushroomMaterial(grainTex: THREE.DataTexture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.02,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGrainTex = { value: grainTex };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vMushWPos;
         varying vec3 vMushWNorm;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vMushWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vMushWNorm = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform sampler2D uGrainTex;
         varying vec3 vMushWPos;
         varying vec3 vMushWNorm;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         vec4 mg = texture2D(uGrainTex, vMushWPos.xz * 1.2 + vMushWPos.xy * 0.8);
         diffuseColor.rgb *= .84 + .25 * mg.r + .16 * (mg.g - .5);
         roughnessFactor = clamp(0.23 + mg.g * 0.24, 0.25, 0.72);`
      )
      .replace(
        '#include <opaque_fragment>',
        `// Downward-facing normals (gills & under-cap) + thin rim glow with warm golden bioluminescence!
         float underFacing = 1. - smoothstep(-.65, .25, vMushWNorm.y);
         float ndvM = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
         float sssRim = pow(1.0 - ndvM, 1.85);
         vec3 warmGillGlow = mix(diffuseColor.rgb * vec3(1.08, 0.96, 1.02), vec3(1.22, 0.96, 0.66), 0.72);
         outgoingLight += warmGillGlow * (underFacing * 0.43 + sssRim * 0.32);
         #include <opaque_fragment>`
      );
  };

  mat.customProgramCacheKey = () => 'biolum-mushroom-v1';
  return mat;
}

/**
 * Warm Creamy Iridescent Pearl Material (`threejs-dream-architecture` anti-grey-steel rule:
 * metalness <= 0.10, high clearcoat, iridescence!).
 */
export function createPearlMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: '#fff6f0',
    roughness: 0.14,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    iridescence: 0.78,
    iridescenceIOR: 1.32,
    sheen: 0.35,
    sheenColor: new THREE.Color('#ffdce8'),
  });
}

/**
 * Frosted Crystal Ice Material (for hanging mushroom rim water droplets, ice blossoms, & frost arch).
 */
export function createCrystalIceMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: '#eef8ff',
    vertexColors: true,
    roughness: 0.1,
    metalness: 0.04,
    transmission: 0,
    transparent: true,
    opacity: 0.56,
    ior: 1.36,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    iridescence: 0.42,
  });
}

/**
 * Seamless Sky Dome sharing `SHARED_SKY_GLSL` + proper tonemapping & colorspace chunks.
 */
export function createSkyDomeMesh(shared: DreamSharedUniforms): THREE.Mesh {
  const geo = new THREE.SphereGeometry(150, 40, 28);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: true,
    uniforms: {
      uSkyTop: shared.uSkyTop,
      uSkyMid: shared.uSkyMid,
      uSkyHorizon: shared.uSkyHorizon,
      uStarVis: shared.uStarVis,
      uTime: shared.uTime,
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      ${SHARED_SKY_GLSL}
      void main() {
        // Output linear HDR color directly into HalfFloat EffectComposer (OutputPass applies tonemap + sRGB once!)
        vec3 col = computeDreamSky(normalize(vDir), true);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/**
 * Scalable Local-Space Point Light Halos (`halos.js` from threejs-dream-architecture):
 * Packs hundreds of fairy bulbs, cable-car string lights, pine garland lights, and tree sparkles
 * into ONE draw call with sub-pixel anti-flicker attenuation and proper color space output.
 */
export interface HaloPointInput {
  pos: THREE.Vector3;
  color?: THREE.ColorRepresentation;
  size?: number;
  phase?: number;
}

export function createPointHalos(
  bulbs: HaloPointInput[],
  sharedTime: { value: number },
  pixelHeight: { value: number },
  illumination = { value: 1 },
  finaleStart = bulbs.length
): THREE.Points {
  const count = bulbs.length;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const extras = new Float32Array(count * 2); // [size, phase]
  const activation = new Float32Array(count);
  const c = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const b = bulbs[i];
    positions[i * 3] = b.pos.x;
    positions[i * 3 + 1] = b.pos.y;
    positions[i * 3 + 2] = b.pos.z;

    c.set(b.color ?? '#ffe6a3');
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;

    extras[i * 2] = b.size ?? 1.0;
    extras[i * 2 + 1] = b.phase ?? i * 1.37;
    const distance = Math.hypot(b.pos.x, b.pos.z + 128.5);
    activation[i] = i < finaleStart ? -1 : distance < 6 ?
      .8 * (1 - THREE.MathUtils.clamp(b.pos.y / 14.2, 0, 1)) : .75 + .14 * Math.min(1, distance / 36);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aExtra', new THREE.BufferAttribute(extras, 2));
  geo.setAttribute('activation', new THREE.BufferAttribute(activation, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: sharedTime,
      uViewportH: pixelHeight,
      illumination,
    },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      attribute vec2 aExtra;
      attribute float activation;
      uniform float illumination;
      uniform float uTime;
      uniform float uViewportH;
      varying vec3 vColor;
      varying float vFade;

      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        // Pull slightly toward eye so bulb halo never clips into snow/pine surface
        mv.xyz -= normalize(mv.xyz) * min(.4, aExtra.x * .15);
        float dist = max(-mv.z, 0.4);
        float twinkle = 0.86 + 0.14 * sin(uTime * 2.4 + aExtra.y);
        float rawSize = (aExtra.x * 142.0 * projectionMatrix[1][1] * (uViewportH / 900.0)) / dist;
        gl_PointSize = clamp(rawSize * twinkle, 2.5, 280.0);
        vFade = smoothstep(2., 9., rawSize) * (1.0 - smoothstep(23.0, 45.0, dist));
        if (activation >= 0.) {
          float wave = smoothstep(0., .10, illumination-activation);
          float spark = pow(.5+.5*sin(uTime*2.6+aExtra.y),5.);
          vFade = wave * (1. - smoothstep(42., 70., dist)) * (.74 + .55*spark);
          gl_PointSize = min(300., gl_PointSize * (1.02 + .19*spark));
        }
        vColor = color * (0.9 + 0.16 * twinkle);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float core = 2.65 * exp(-d*d*220.);
        float halo = .61 * exp(-d*d*12.) + .135 * exp(-d*d*3.);
        gl_FragColor = vec4(vColor * (core + halo), vFade);
      }
    `,
  });

  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

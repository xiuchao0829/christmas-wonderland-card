import * as THREE from 'three';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Reconstruct view-space positions from the scene's depth buffer. The sampling
// radius is in metres, so a window sill darkens the wall just below it without
// leaving a dark outline against the sky. No second geometry pass is needed.
export const ContactAndFocus = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    lens: { value: new THREE.Vector2() },
    clipping: { value: new THREE.Vector2() },
    focus: { value: 7 },
    softShadows: { value: 0 },
  },
  vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse, tDepth;
    uniform vec2 lens, clipping;
    uniform float focus, softShadows;
    varying vec2 vUv;

    vec3 viewAt(vec2 uv) {
      float depth = texture2D(tDepth, uv).x;
      float z = clipping.x / (1. - depth * (1. - clipping.x / clipping.y));
      return vec3((uv * 2. - 1.) * lens, -1.) * z;
    }

    const mat2 turn = mat2(-.737369, .67549, -.67549, -.737369);
    void main() {
      vec3 p = viewAt(vUv);
      vec3 dx = dFdx(p), dy = dFdy(p);
      vec3 n = cross(dx,dy);
      n *= inversesqrt(max(dot(n,n), 1.e-24));
      // A depth discontinuity is not a surface normal. Reject it rather
      // than drawing a dark, stippled outline along the sky and garlands.
      float valid = 1. - smoothstep(.012, .055, max(abs(dx.z),abs(dy.z))/max(.1,-p.z));
      vec2 pixel = 1. / vec2(textureSize(tDepth, 0));
      float depth = -p.z;
      float noise = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      vec2 d = vec2(cos(noise * 6.2832), sin(noise * 6.2832));
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float contactShade = 1.;
      if (depth < 44.) {
        float occ = 0.;
        float radius = .45 + min(1., depth * .035) * .73;
        vec2 extent = min(vec2(.077), radius * .5 / (lens * depth));
        for (int i = 0; i < 16; i++) {
          float r = (float(i) + .8 + noise * .4) / 16.;
          vec2 off = round(d * (1. + extent * r * r / pixel)) * pixel;
          vec3 diff = viewAt(vUv + off) - p;
          float dist = max(.0001, length(diff));
          float angle = max(0., (dot(diff, n) - .00035 * depth) / dist - .055);
          occ += angle * (1. - smoothstep(0., radius, dist));
          d = turn * d;
        }
        // Keep foreground contact shadows soft independently of the focus threshold.
        float contact = mix(.085, 1., smoothstep(4.5, 8., depth));
        contactShade = exp(-occ * valid * contact * mix(.46, .205, softShadows) * (1. - smoothstep(28., 44., depth)));

      }

      // A shallow focus falloff for distant scenery. Keep the entire subject
      // in focus and reject nearer objects at silhouettes.
      float coc = smoothstep(focus * 1.65, focus * 4.1, depth) * .0038
                + (1. - smoothstep(.3, 2.8, depth)) * .006;
      if (depth < 100. && coc > pixel.y * .35) {
        vec3 blur = vec3(0.);
        float weight = 0.;
        for (int i = 0; i < 12; i++) {
          vec2 uv = vUv + d * (pixel / pixel.y) * coc * sqrt((float(i) + .5) / 12.);
          float w = smoothstep(depth * .42, depth * .87, -viewAt(uv).z);
          blur += texture2D(tDiffuse, uv).rgb * w;
          weight += w;
          d = turn * d;
        }
        float blend = .91 * smoothstep(.35, 1.4, coc / pixel.y);
        c = mix(c, (blur + c) / (1. + weight), blend);
        // Distant out-of-focus detail needs less occlusion.
        contactShade = mix(contactShade, 1., blend * smoothstep(focus, focus * 1.65, depth));
      }
      c *= mix(vec3(.095, .065, .115), vec3(1.), contactShade);
      // A single invalid HDR pixel can contaminate every mip of the bloom pass.
      if (any(isnan(c)) || any(isinf(c))) {
        c = texture2D(tDiffuse, vUv + pixel).rgb;
        if (any(isnan(c)) || any(isinf(c))) c = vec3(.55,.45,.55);
      }
      gl_FragColor = vec4(clamp(c, 0., 256.), 1.);
    }
  `,
};

export const PrintGrade = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec3 c = max(vec3(0.), texture2D(tDiffuse, vUv).rgb);
      vec2 edge = vUv - .5;
      c *= 1.12 - dot(edge, edge) * .46;
      float y = dot(c,vec3(.2126,.7152,.0722));
      c = mix(vec3(y), c, 1.02);
      c = max(vec3(.0), c - .024);
      // Keep midtone contrast but roll off bright snow and lamps gradually.
      c = (c * (2.12 * c + .39)) / (c * (1.99 * c + .85) + .41);
      c += vec3(.012, .009, .018) * (1. - c);
      float grain = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      gl_FragColor = vec4(c + (grain - .5) * .012, 1.);
      #include <colorspace_fragment>
    }
  `,
};

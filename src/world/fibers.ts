import * as THREE from 'three';

// Scatter short tufts in triangle space. They stay attached to the surface as
// the viewer walks past it, and soften the actual silhouette of the model.
export function scatterTufts(geo: THREE.BufferGeometry, snow: boolean) {
  const { position: pos, normal: norm, color } = geo.attributes;
  const index = geo.index!;
  const positions: number[] = [], normals: number[] = [], tints: number[] = [];
  const a = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
  const cross = new THREE.Vector3();
  let seed = 4597;
  const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  for (let k = 0; k < index.count; k += 3) {
    const i = index.getX(k), j = index.getX(k+1), l = index.getX(k+2);
    a.fromBufferAttribute(pos, i);
    if (Math.abs(a.x) > 8 || a.z < -137 || a.y < -.1) continue;
    const plaza = a.z < -115;
    const pine = a.z < -62 && a.y > 1.6;
    if (!snow && !pine && (color.getY(i) < .3 || a.y > 3.2)) continue;
    ab.fromBufferAttribute(pos, j).sub(a);
    ac.fromBufferAttribute(pos, l).sub(a);
    const area = .5 * cross.crossVectors(ab, ac).length();
    const density = plaza ? 365 : snow ? 325 : pine ? 195 : 65;
    const number = Math.min(90, Math.floor(density * area + random()));
    for (let m = 0; m < number; m++) {
      let u = random(), v = random();
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const w = 1 - u - v;
      positions.push(a.x + u*ab.x + v*ac.x, a.y + u*ab.y + v*ac.y, a.z + u*ab.z + v*ac.z);
      normals.push(
        norm.getX(i)*w + norm.getX(j)*u + norm.getX(l)*v,
        norm.getY(i)*w + norm.getY(j)*u + norm.getY(l)*v,
        norm.getZ(i)*w + norm.getZ(j)*u + norm.getZ(l)*v
      );
      tints.push(color.getX(i), color.getY(i), color.getZ(i), random());
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute('tint', new THREE.Float32BufferAttribute(tints, 4));
  return out;
}

export function fiberMaterial(height: { value: number }, illumination: { value: number }) {
  return new THREE.ShaderMaterial({
    uniforms: { screenHeight: height, illumination },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 tint;
      uniform float screenHeight, illumination;
      varying vec4 tuft;
      varying vec2 axis;
      void main() {
        vec3 n = normalize(normal + vec3(0.,.001,0.));
        float scale = position.z < -115. ? .042 : .021;
        vec4 p = viewMatrix * vec4(position + n * scale * (.17 + .68 * tint.w), 1.);
        vec3 facing = mat3(viewMatrix) * n;
        float a = tint.w * 53.;
        axis = normalize(facing.xy * vec2(1.,-1.) + vec2(cos(a),sin(a))*.64);
        float edge = 1. - abs(dot(facing, normalize(-p.xyz)));
        float fade = 1. - smoothstep(12., 24., -p.z * (position.z < -115. ? .56 : 1.));
        float light = .43 + .29 * n.y + .055 * n.x + .34 * tint.w;
        tuft.rgb = mix(tint.rgb, vec3(1., .91, .81), .115) * light;
        if (position.z < -103.) {
          float trigger = .79 * (1. - clamp(position.y / 14.2, 0., 1.));
          float wake = mix(1.,smoothstep(0.,.16,illumination-trigger),smoothstep(103.,112.,-position.z));
          tuft.rgb *= mix(vec3(.105, .14, .25),vec3(.55, .46, .54),wake);
          fade *= .42 + .58 * wake;
        }
        tuft.a = fade * (.19 + .64 * edge * edge);
        gl_PointSize = clamp(scale * (.68 + .55 * tint.w) * screenHeight * projectionMatrix[1][1] / max(.2,-p.z), 1., 9.);
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec4 tuft;
      varying vec2 axis;
      void main() {
        vec2 uv = gl_PointCoord * 2. - 1.;
        vec2 p = vec2(dot(uv, axis), dot(uv, vec2(-axis.y,axis.x)));
        p.y += .23 * p.x * p.x;
        float fibre = max(0., 1. - length(p*vec2(1., 4.1)));
        float fluff = max(0., 1. - length(uv));
        gl_FragColor = vec4(tuft.rgb, tuft.a * (fibre + .16 * fluff));
      }
    `,
  });
}

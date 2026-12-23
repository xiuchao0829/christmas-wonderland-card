import * as THREE from 'three';

type Scalar = { value: number };

// UV radius is the distance along a cap from the crown to its rolled lip.
// Using a disc instead of a wrapped angle keeps the radial veins continuous.
export function capMaterial(grain: THREE.DataTexture, time: Scalar) {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.28, transparent: true, depthWrite: true,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.grain = { value: grain };
    shader.uniforms.groveTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 capUV;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\ncapUV = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 capUV;
        uniform sampler2D grain;
        uniform float groveTime;`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        vec3 grainSample = texture2D(grain, capUV * .62).rgb;
        float t = length(capUV);
        float a = atan(capUV.y, abs(capUV.x) < .00001 ? .00001 : capUV.x);
        float lip = smoothstep(.69, 1., t);
        float rim = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 2.4);
        float veins = pow(.5 + .5*cos(a*9. + .6*grainSample.r + .4*t), 6.)
                    * smoothstep(.36,.79,t) * (1. - smoothstep(.96,1.,t));
        float flicker = .93 + .07 * sin(groveTime * 1.2 + a*3. + 5.*grainSample.r);
        // Soft inclusions under the surface, with a few pinpoint reflections.
        vec2 cell = capUV*9.;
        vec2 ij = floor(cell);
        vec2 jitter = fract(sin(vec2(dot(ij,vec2(17.1,33.4)),dot(ij,vec2(41.7,9.3))))*3162.56);
        vec2 offset = fract(cell) - .21 - jitter*.58;
        float r2 = dot(offset,offset);
        float spots = (exp(-r2*49.) + .25*exp(-r2*9.)) * smoothstep(.56,.95,jitter.x)
                    * smoothstep(.35,.56,t) * (1.-smoothstep(.73,.95,t));
        vec3 tissue = diffuseColor.rgb * (.75 + .43*grainSample.r);
        vec3 nectar = mix(vec3(1.,.47,.19), vec3(.67,1.,.79), smoothstep(.14,.52,tissue.g-tissue.r));
        vec3 scatter = mix(tissue, nectar, .16 + .49*lip);
        vec3 pearl = mix(vec3(1.,.79,.64),vec3(.52,.79,1.), .5+.5*sin(t*13.+a*2.));
        outgoingLight = outgoingLight * .51 + tissue * .26
          + scatter * (.17 + lip*.50 + veins*.1) * flicker
          + pearl * (.46*rim + .21*smoothstep(.964,1.,t))
          + vec3(1.,.82,.66) * (spots*.47 + grainSample.b*1.32);
        // Most transmitted light is diffuse. Preserve just a trace of the
        // background, even on thin edges, so branches cannot cut across a cap.
        diffuseColor.a = clamp(.962 - .11*lip - .036*veins + .055*rim, .81, 1.);
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'grove-caps';
  return material;
}

// Each cluster belongs to a cap in world space. A single draw call carries
// both the drifting pollen and a few winged lights with independent phases.
export function groveSprites(centres: THREE.Vector3[], time: Scalar, screenHeight: Scalar) {
  const positions: THREE.Vector3[] = [];
  for (const centre of centres) {
    for (let j = 0; j < 10; j++) positions.push(centre);
  }
  const geo = new THREE.BufferGeometry().setFromPoints(positions);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { time, screenHeight },
    vertexShader: /* glsl */ `
      uniform float time, screenHeight;
      varying float wing, beat, fade, phase;
      void main() {
        float id = float(gl_VertexID);
        phase = id * 2.39996;
        float seed = fract(id * .618034);
        wing = 1. - step(.5, mod(id,10.));
        float t = time * (.37 + .38*seed) + phase;
        vec3 p = position;
        p.x += .43*sin(t*1.27) + .23*cos(t*2.7);
        p.y += .18*sin(t*2.11) - .9*seed + .08*cos(t*4.);
        p.z += .55*cos(t) + .28*sin(phase*2.3);
        vec4 mv = modelViewMatrix * vec4(p,1.);
        float depth = max(.1,-mv.z);
        beat = .5 + .5*sin(phase + 14.*time);
        float pulse = pow(.5+.5*cos(phase*3.+time*1.8), 2.);
        fade = smoothstep(.85,2.15,depth)*(1.-smoothstep(8.,16.,depth))
             * mix(.12+.76*pulse, .82+.17*pulse, wing);
        gl_PointSize = clamp((.074 + seed*.06 + wing*.36) * screenHeight / depth, 4., 156.);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float wing, beat, fade, phase;
      void main() {
        vec2 q = gl_PointCoord*2.-1.;
        float r = dot(q,q);
        if (r>1.) discard;
        float core = exp(-r*(54.+110.*wing));
        vec3 c = vec3(1.8,1.13,.39)*core + vec3(.36,.17,.04)*exp(-r*6.);
        if (wing>.5) {
          float a = .55*sin(phase+beat*.3);
          q = mat2(cos(a),sin(a),-sin(a),cos(a))*q;
          q.x = abs(q.x);
          vec2 w = vec2(q.x/(.53+.47*beat),q.y);
          vec2 upper = vec2(w.x-w.y-.55, w.x+w.y+.07) * vec2(2.3,5.);
          vec2 lower = vec2(w.x-.22,w.y-.09-.22*w.x) * vec2(4.8,10.);
          float wings = exp(-dot(upper,upper)) + .64*exp(-dot(lower,lower));
          c += mix(vec3(.47,1.45,1.82),vec3(1.72,.63,1.11),.5+.5*cos(phase))*wings;
        }
        gl_FragColor = vec4(c, fade);
      }`,
  });
  const lights = new THREE.Points(geo, mat);
  lights.renderOrder = 2;
  return lights;
}

import * as THREE from 'three';

// A world-space history of the guide's flight. The emitter writes only new
// particles. Existing flecks keep their origin, even when the camera moves.
const capacity = 320;
export class GuideTrail {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly origins = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
  private readonly birth = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
  private readonly time = { value: 0 };
  private readonly previous = new THREE.Vector3();
  private readonly sample = new THREE.Vector3();
  private cursor = 0;
  private remainder = 0;
  private expiry = 0;

  constructor(screenHeight: {value: number}) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.origins.setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('birth', this.birth.setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { screenHeight, now: this.time },
      vertexShader: /* glsl */ `
        uniform float screenHeight, now;
        attribute vec3 birth;
        varying float alpha, glint;
        void main() {
          float age = now - birth.x;
          float life = age / max(.001,birth.y);
          if (life >= 1. || birth.y <= 0.) {
            gl_Position = vec4(2.,2.,2.,1.);
            gl_PointSize = 1.;
            return;
          }
          float seed = float(gl_VertexID) * 2.39996;
          float noise = fract(seed * 17.87);
          float plume = (.017 + age * .15) * birth.z * (.25 + noise);
          vec3 p = position + vec3(cos(seed),sin(seed),sin(3.*seed)) * plume;
          p.y -= age * age * .31;
          vec4 mv = viewMatrix * vec4(p,1.);
          float depth = max(.1, -mv.z);
          float flicker = .68 + .32 * cos(seed*7. + age*15.);
          glint = step(.84, noise);
          alpha = flicker * smoothstep(.95, 2.95, depth) * (1.-smoothstep(.2,1.,life));
          float size = (.036 + noise*.047) * birth.z * (1. - life*.45);
          gl_PointSize = clamp(size * screenHeight / depth, 4., 25.) * (1.+glint*.8);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float alpha, glint;
        void main() {
          vec2 q = abs(gl_PointCoord*2.-1.);
          float r = dot(q,q);
          float hot = exp(-r * (10.+glint*23.));
          float rays = exp(-min(q.x,q.y)*29.-r*4.)*glint;
          vec3 gold = mix(vec3(1.11,.43,.045), vec3(2.55,2.03,.93), hot);
          gl_FragColor = vec4(gold, alpha * min(1.,hot+.39*exp(-4.*r)+rays));
        }
      `,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.reset(this.previous);
  }

  reset(at: THREE.Vector3) {
    this.previous.copy(at);
    this.cursor = this.expiry = this.remainder = 0;
    this.birth.array.fill(0);
    this.birth.needsUpdate = true;
    this.points.visible = false;
  }

  update(at: THREE.Vector3, dt: number, scale: number, flying: boolean) {
    const now = this.time.value += dt;
    const distance = this.previous.distanceTo(at);
    // Distance controls density. Cap the rate on a fast swipe and never
    // bridge a teleport. A hovering star leaves no stationary light cloud.
    if (flying && distance > .16*dt && distance < 4) {
      const amount = Math.min(distance * 115 / scale, dt * 290);
      const total = amount + this.remainder;
      const count = Math.floor(total);
      for (let j = 0; j < count; j++) {
        const t = (j + 1 - this.remainder) / amount;
        const p = this.sample.lerpVectors(this.previous, at, t);
        const i = this.cursor++ % capacity;
        const life = .62 + .41 * Math.random();
        this.origins.setXYZ(i, p.x,p.y,p.z);
        this.birth.setXYZ(i, now - (1-t)*dt, life, scale);
        this.expiry = Math.max(this.expiry, now + life);
      }
      this.remainder = total - count;
      if (count) this.origins.needsUpdate = this.birth.needsUpdate = true;
    }
    this.previous.copy(at);
    this.points.visible = now < this.expiry;
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

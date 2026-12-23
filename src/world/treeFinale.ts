import * as THREE from 'three';
import { TREE_CENTER, getGroundHeight } from './splinePath';
import { TreeFireworks } from './treeFireworks';

const smooth = THREE.MathUtils.smoothstep;
const base = getGroundHeight(TREE_CENTER.x, TREE_CENTER.z);
const crown = new THREE.Vector3(TREE_CENTER.x, base + 13.95, TREE_CENTER.z);
export const LANDING = 3.05;
export const FINALE_LENGTH = LANDING + 2.45;

// The last part of the walk, the star flight and the descending wave of
// light all use the same clock. No timers survive leaving or replaying.
export class TreeFinale {
  readonly light = { value: 0 };
  readonly time = { value: -LANDING };
  readonly group = new THREE.Group();
  private flight = new THREE.CatmullRomCurve3([]);
  private start = new THREE.Vector3();
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly sparks: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly aura: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private fireworks: TreeFireworks | null = null;
  private readonly pixelHeightRef: { value: number };
  private readonly clockRef: { value: number };
  private fireworksTimer: number | null = null;
  active = false;
  get running() { return this.active && this.time.value < FINALE_LENGTH - LANDING; }
  get flash() { return Math.exp(-Math.pow((this.time.value - .14) * 4.5, 2)); }
  get ascension() { return smooth(this.time.value, -LANDING, 0); }
  get settled() { return this.time.value >= 0; }

  constructor(scene: THREE.Scene, height: {value: number}, clock: {value: number}) {
    const uniforms = { t: this.time, light: this.light, height, clock };
    // Diffuse light scattered through the mist behind the crown.
    this.aura = new THREE.Mesh(new THREE.PlaneGeometry(8,8), new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 coord;
        void main() {
          vec4 v = modelViewMatrix * vec4(0.,0.,0.,1.);
          coord = uv * 2. - 1.;
          v.xy += position.xy;
          v.z += .12;
          gl_Position = projectionMatrix * v;
        }
      `,
      fragmentShader: `
        varying vec2 coord;
        uniform float t, clock;
        void main() {
          float r = length(coord);
          float age = max(0., t);
          float pulse = smoothstep(0.,.23,age) * exp(-2.35 * max(age-.23,0.));
          float radius = .27 + .19 * (1. - exp(-2.8 * age));
          float veil = exp(-r*r/(radius*radius));
          float breath = .93 + .07*cos(clock*1.55);
          vec3 mist = vec3(1.,.47,.19) * veil * (.17*breath + .62*pulse);
          vec3 core = vec3(1.,.77,.45) * exp(-r*r*35.) * (.52 + pulse);
          gl_FragColor = vec4(mist + core, smoothstep(-.08,.12,t) * (1.-smoothstep(.7,1.,r)));
        }
      `,
    }));
    this.aura.position.copy(crown);
    this.aura.renderOrder = 6;
    // Golden seeds cast off the crown under gravity, with a second, slower
    // population of glints drifting up from the clearing after it lights.
    let seed = 49377;
    const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const values: number[] = [], kinds: number[] = [];
    for (let i = 0; i < 1480; i++) {
      values.push(rand(), rand(), rand());
      kinds.push(i < 220 ? -rand() : rand());
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(values,3));
    geo.setAttribute('seed4', new THREE.Float32BufferAttribute(kinds,1));
    const mat = new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float seed4;
        uniform float t, height, light, clock;
        varying float power, glint;
        void main() {
          vec3 s = position.xyz;
          float seed = seed4;
          float a = s.x * 6.283185;
          vec2 dir = vec2(cos(a),sin(a));
          vec3 p;
          float size;
          float pulse = pow(.5+.5*cos(clock*3.5+s.y*45.),4.);
          if (seed<0.) {
            float u = max(0., t - s.z*.32);
            float speed = 1.1 + 3.7 * pow(-seed,.65);
            float h = s.y * 1.85 - 1.;
            float reach = speed*sqrt(max(0.,1.-h*h))*(1.-exp(-1.55*u));
            p.xz = dir * reach;
            p.y = 13.95 + speed*h*u - 2.25*u*u;
            power = smoothstep(0.,.07,u)*(1.-smoothstep(.65,1.3+s.z*.95,u))*(.48+1.5*pulse);
            size = .057 + .087*s.z;
          } else {
            float cycle = fract(s.z + clock * (.027 + .023*s.x));
            p.xz = (2. + s.y*s.y*10.) * dir + .33*vec2(sin(clock*.8+a), cos(clock*.53+s.y*19.));
            p.y = .2 + cycle*(2. + seed*11.);
            power = smoothstep(.33,1.,light)*sin(cycle*3.14159)*(.12+1.12*pulse)*(.4+.6*seed);
            size = .046+.132*seed*seed;
          }
          vec4 v = modelViewMatrix * vec4(p,1.);
          glint = step(.975,s.x);
          gl_Position = projectionMatrix * v;
          gl_PointSize = clamp(size * (1.+glint*2.) * height / max(1.,-v.z), 1.8, 39.);
          if (power < .006) gl_Position.w = -1.;
        }
      `,
      fragmentShader: `
        varying float power, glint;
        void main(){
          vec2 d = abs(gl_PointCoord*2.-1.);
          float r = dot(d,d);
          float point = exp(-r*(9.+glint*42.)) + .10*exp(-r*3.);
          point += glint*exp(-min(d.x,d.y)*21. - r*3.8);
          gl_FragColor = vec4(2.9,1.58,.39, point * power);
        }
      `,
    });
    this.sparks = new THREE.Points(geo, mat);
    this.sparks.position.copy(TREE_CENTER);
    this.sparks.position.y = base;
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 7;
    this.pixelHeightRef = height;
    this.clockRef = clock;
    this.group.add(this.aura, this.sparks);
    // Keep group visible from startup so WebGL compiles shaders & uploads buffers ahead of time
    // (all particles & aura are culled/invisible while time < -0.08, zero visual cost and zero stall at tree arrival!)
    this.group.visible = !this.reduced;
    scene.add(this.group);

    // Defer fireworks particle sampling until after the first 3D frame renders, then pre-warm GPU
    this.fireworksTimer = window.setTimeout(() => {
      this.ensureFireworks();
    }, 900);
  }

  private ensureFireworks() {
    if (this.fireworks) return;
    if (this.fireworksTimer !== null) {
      window.clearTimeout(this.fireworksTimer);
      this.fireworksTimer = null;
    }
    this.fireworks = new TreeFireworks(this.time, this.pixelHeightRef, this.clockRef);
    this.fireworks.group.visible = !this.reduced;
    this.group.add(this.fireworks.group);
  }

  begin(star: THREE.Vector3) {
    this.ensureFireworks();
    this.reset();
    this.active = true;
    this.start.copy(star);
    this.flight = new THREE.CatmullRomCurve3([
      this.start,
      ...[
        [-1.45,2.2,9.7],[-2.98,3.65,6.55],[-2.1,5.72,5.1],
        [1.55,7.22,4.76],[2.85,8.46,3.08],[1.54,10.14,3.0],
        [-1.53,11.4,2.64],[-1.83,12.72,1.16],[-1.01,13.81,.54],
      ].map(([x,y,z]) => new THREE.Vector3(TREE_CENTER.x+x,base+y,TREE_CENTER.z+z)),
      crown,
    ]);
    if (this.reduced) this.time.value = -.38;
  }

  reset() {
    this.active = false;
    this.time.value = -LANDING;
    this.light.value = 0;
    this.group.visible = !this.reduced;
  }

  advance(dt: number) {
    if (!this.active) return false;
    const previous = this.time.value;
    this.time.value = previous + dt * (this.reduced ? 2 : 1.4);
    this.light.value = smooth(this.time.value, -.04, 1.96);
    this.group.visible = !this.reduced || this.time.value > -.08;
    this.sparks.visible = !this.reduced;
    if (this.fireworks) this.fireworks.group.visible = !this.reduced;
    return previous < 0 && this.time.value >= 0;
  }

  faceCamera(cameraPos: THREE.Vector3) {
    this.fireworks?.faceCamera(cameraPos);
  }

  sample(target: THREE.Vector3) {
    const t = this.time.value;
    if (this.reduced) return target.copy(this.start).lerp(crown, smooth(t, -.38,0));
    return this.flight.getPointAt(smooth(t, -LANDING, 0), target);
  }

  dispose() {
    if (this.fireworksTimer !== null) {
      window.clearTimeout(this.fireworksTimer);
      this.fireworksTimer = null;
    }
    for (const object of [this.sparks, this.aura]) {
      object.geometry.dispose();
      object.material.dispose();
    }
    this.fireworks?.dispose();
  }
}

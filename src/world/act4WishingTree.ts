import type { PineBatches } from './glazedPines';
import * as THREE from 'three';
import {
  GeometryBatch,
  createBeveledBox,
  createSoftStar,
  ringSurface,
} from './sculptKit';
import { TREE_CENTER, getGroundHeight } from './splinePath';
import type { HaloPointInput } from './dreamMaterials';
import { addFeltSnowman, addLanternElf, composeMatrix } from './propsAndCharacters';
import type { WishCard } from '../types/wish';
import { TreeOrnaments } from './treeOrnaments';

export interface TreeWishAnchorSlot {
  slotIndex: number;
  position: THREE.Vector3;
  outwardYaw: number;
  isPolaroidStyle: boolean;
  isHeroSlot?: boolean;
  scale: number;
}

export interface MountedTreeWishNode {
  wish: WishCard;
  slot: TreeWishAnchorSlot;
  root: THREE.Group;
  baseScale: number;
  pulsePhase: number;
  tilt: number;
}

export interface Act4BuildResult {
  crownStarMesh: THREE.Mesh;
  spiralRibbonPoints: THREE.Points;
  treeSlots: TreeWishAnchorSlot[];
  framingPines: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>; dx: number; dz: number }[];
  wishContainer: TreeOrnaments;
  syncWishesToTree: (wishes: WishCard[], heroWishId?: string | null) => MountedTreeWishNode[];
  dispose: () => void;
}

const TAU = Math.PI * 2;
const tiers = [
  { y: 1.74, r: 4.14, count: 15, height: 1.02, offset: 0.61, color: '#fc88ab' },
  { y: 3.35, r: 4.03, count: 14, height: 1.04, offset: 0.10, color: '#f47fb3' },
  { y: 4.96, r: 3.68, count: 13, height: 1.05, offset: 0.50, color: '#e273bc' },
  { y: 6.67, r: 3.12, count: 12, height: 0.98, offset: 0.03, color: '#9f65e1' },
  { y: 8.16, r: 2.61, count: 11, height: 0.92, offset: 0.36, color: '#5399e6' },
  { y: 9.58, r: 2.04, count: 10, height: 0.82, offset: 0.78, color: '#2eafbf' },
  { y: 10.85, r: 1.54, count: 8, height: 0.76, offset: 0.19, color: '#37c1ac' },
  { y: 11.99, r: 1.08, count: 7, height: 0.72, offset: 0.42, color: '#58cfb4' },
];

function radial(angle: number, radius: number, y: number) {
  return new THREE.Vector3(
    TREE_CENTER.x + Math.sin(angle) * radius, y, TREE_CENTER.z + Math.cos(angle) * radius
  );
}

// Radii and elevations along a turned profile. Both skins follow the
// same scallop, giving the coloured lip a clean, continuous rolled edge.
const glazeProfile = [
  [0,.43], [.48,.28], [.71,.125], [.82,.105], [.928,.15],
  [.982,.26], [1,.4], [.985,.55], [.925,.724], [.825,.91],
  [.718,1.15], [.605,1.44], [.475,1.76], [.31,1.95], [0,2.08],
];
const icingProfile = [
  [.93,.515], [.983,.493], [1.015,.54], [1.026,.615],
  [1.015,.692], [.976,.792], [.906,.914], [.821,1.036],
  [.742,1.09], [.681,1.066],
];

function branchVariation(theta: number, level: number) {
  return .044 * Math.sin(theta * 3 + level) + .028 * Math.cos(theta * 5 - level);
}

function sculptTier(level: number, icing: boolean) {
  const { count, offset, r, height, y } = tiers[level];
  const profile = icing ? icingProfile : glazeProfile;
  const arc = new THREE.CatmullRomCurve3(profile.map(([radius,h]) => new THREE.Vector3(radius,h,0)));
  const rows = (profile.length - 1) * 3;
  const samples = arc.getPoints(rows);
  const top = level === tiers.length - 1;
  return ringSurface(count * 24, rows, (angle, v) => {
    const pt = samples[Math.round(v * rows)];
    const theta = Math.PI / 2 - angle;
    const phase = count * theta - TAU * offset;
    const tip = .5 + .5 * Math.cos(phase + .085 * Math.sin(3 * theta + level));
    const fold = THREE.MathUtils.lerp(tip, THREE.MathUtils.smoothstep(tip, 0, 1), .26);
    const edge = pt.x * pt.x;
    const uneven = branchVariation(theta, level);
    const fluting = .811 + .192 * fold + uneven * .52;
    const width = pt.x * r * THREE.MathUtils.lerp(.95, fluting, pt.x);
    const scallop = edge * (.21 - .462 * fold + uneven);
    const overhang = icing ? (.054 * Math.cos(phase * 2 + level) - .047 * fold) * edge : 0;
    const z = (pt.y + scallop + overhang) * height;
    const shade = icing
      ? .89 + .11 * THREE.MathUtils.smoothstep(v, .04,.43)
      : .64 + .30 * fold * edge + .09 * THREE.MathUtils.smoothstep(v,.14,.57);
    return {
      x: width * Math.cos(angle),
      y: y + z * (top ? .87 : 1),
      z: width * Math.sin(angle),
      shade,
    };
  }, '#ffffff', 'bottom-up');
}

function addCanopy(pines: PineBatches, lights: GeometryBatch, base: number, bulbs: HaloPointInput[]) {
  const slots: TreeWishAnchorSlot[] = [];
  const pin = new THREE.SphereGeometry(1, 8, 6);
  const center = composeMatrix(TREE_CENTER.x,base,TREE_CENTER.z);
  tiers.forEach((tier, t) => {
    const { r, count, height, color } = tier;
    const step = TAU / count;
    const wy = base + tier.y;
    const shell = sculptTier(t, false);
    const icing = sculptTier(t, true);
    pines.glaze.add(shell, center, color);
    pines.snow.add(icing, center, '#fffcff');
    shell.dispose();
    icing.dispose();
    if (!t) return;
    const tips: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      const a = step * (i + tier.offset);
      // Keep the gold wire just outside the curved lip, even on the wider folds.
      const wave = branchVariation(a, t);
      const lip = r * (1.003 + wave * .52);
      const tip = radial(a, lip + .032, wy + height * (.065 + wave));
      tips.push(tip);
      const hook = new THREE.LineCurve3(radial(a, lip - .11, tip.y + .055), tip);
      const fastener = new THREE.TubeGeometry(hook, 1, .018, 5, false);
      pines.glaze.add(fastener, undefined, '#e7b466');
      fastener.dispose();
    }

    // Suspend letters in the valleys and pearls from the tips. The cord, jewel
    // caps and clothespins all use the same world-space attachment points.
    for (let i = 0; i < count; i++) {
      const a = step * (i + tier.offset);
      const start = tips[i];
      const end = tips[(i + 1) % count];
      const mid = radial(a + step * 0.5, r + 0.105 + Math.max(0, t - 3) * 0.09, (start.y + end.y) * 0.5 - 0.215 * height);
      const cord = new THREE.CatmullRomCurve3([start, mid, end]);
      const rope = new THREE.TubeGeometry(cord, 10, 0.016, 5, false);
      // Individually lit glass beads on the garland, including the far side.
      for (let j = 0; j < 3; j++) {
        const point = cord.getPoint(.17 + j * .33);
        const angle = a + step * (.17 + j * .33);
        point.x += .022 * Math.sin(angle);
        point.z += .022 * Math.cos(angle);
        const sz = j === 1 ? .042 : .033;
        lights.add(pin, composeMatrix(point.x,point.y,point.z,0,0,0,sz,sz,sz),'#ffe598');
        bulbs.push({ pos: point, color: j === 1 ? '#ffae46' : '#ffdd83', size: j === 1 ? 1.85 : 1.26 });
      }
      pines.glaze.add(rope, undefined, '#f0ca89');
      rope.dispose();

      const hero = t === 2 && i === count - 1;
      const card = hero || (t === 2 ? i % 2 === 0 && i > 0 && i < count - 2 : (i + t) % 2 === 0);
      const scale = card ? 1.32 * Math.sqrt(height) : 1.06 * Math.sqrt(height);
      slots.push({
        position: mid.clone().add(new THREE.Vector3(0, -0.248 * scale, 0)),
        outwardYaw: a + step * 0.5, slotIndex: slots.length, isPolaroidStyle: card, scale, isHeroSlot: hero,
      });
      const light = start;
      lights.add(pin, composeMatrix(light.x, light.y, light.z, 0, 0, 0, 0.034, 0.034, 0.034), '#ffcd72');
      // Thin out the secondary pearls as the circumference shortens.
      const addPearl = t < 4 ? (i + t) % 3 !== 0 : t <= 5 && i % 2 === 0;
      if (addPearl) {
        const sc = (1.065 + Math.sin(i * 4.5 + t) * 0.105) * Math.sqrt(height);
        slots.push({
          position: start.clone().add(new THREE.Vector3(0, -0.279 * sc, 0)),
          outwardYaw: a, slotIndex: slots.length, isPolaroidStyle: false, scale: sc,
        });
      }
    }
  });

  pin.dispose();

  const crown = ringSurface(56, 14, (a, v) => {
    const ripple = Math.cos(a * 7);
    const r = (0.675 + 0.066 * ripple) * Math.pow(1 - v, 0.60);
    return {
      x: Math.cos(a) * r, y: v * 0.98 - ripple * (1 - v) * 0.057, z: Math.sin(a) * r,
      shade: 0.94 + 0.06 * ripple,
    };
  });
  pines.snow.add(crown, composeMatrix(TREE_CENTER.x, base + 12.52, TREE_CENTER.z), '#fff9f0');
  crown.dispose();

  // Keep the nearest letters first, with the dedicated new-wish slot on the center line.
  const priority = (slot: TreeWishAnchorSlot) => slot.isHeroSlot ? -100 :
    slot.position.z * -1 + 0.33 * Math.abs(slot.position.y - base - 4.5);
  slots.sort((a, b) => priority(a) - priority(b));
  slots.forEach((slot, i) => { slot.slotIndex = i; });
  return slots;
}

function createRibbon(base: number, sharedTime: { value: number }, illumination: { value: number }) {
  function path(t: number, offset = 0, height = 0) {
    return radial(-1.78 + t * 13.3, 4.61 - 3.23 * t + offset, base + 5.11 + 8.19 * t + height);
  }

  // Expand the spiral perpendicular to its projected tangent, so the luminous
  // center stays continuous even where the dust motes spread apart.
  const curve = new THREE.BufferGeometry();
  const points: number[] = [], tangents: number[] = [], uvs: number[] = [], indices: number[] = [];
  const segments = 384;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = path(t);
    const tangent = path(t + 0.001).sub(path(t - 0.001)).normalize();
    for (const side of [-1, 1]) {
      points.push(p.x, p.y, p.z);
      tangents.push(tangent.x, tangent.y, tangent.z);
      uvs.push(t, side);
    }
    const k = 2 * i;
    if (i > 0) indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
  }
  curve.setIndex(indices);
  curve.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  curve.setAttribute('along', new THREE.Float32BufferAttribute(tangents, 3));
  curve.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));

  const common = {
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: sharedTime, illumination },
  };
  const gold = new THREE.ShaderMaterial({
    ...common, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 along;
      varying vec2 vUv;
      varying float vFade;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        vec3 tangent = mat3(modelViewMatrix) * along;
        vec2 d = tangent.xy * -mv.z + mv.xy * tangent.z;
        mv.xy += normalize(vec2(-d.y, d.x) + vec2(0.0001)) * uv.y * .108;
        vUv = uv;
        vFade = 1. - smoothstep(38., 74., -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, illumination;
      varying vec2 vUv;
      varying float vFade;
      void main() {
        float r2 = vUv.y * vUv.y;
        float line = exp(-r2 * 53.);
        float aureole = exp(-r2 * 4.5);
        float wave = .86 + .14 * sin(37. * vUv.x - uTime * 2.7);
        float tips = smoothstep(0., .042, vUv.x) * (1. - smoothstep(.968, 1., vUv.x));
        vec3 color = vec3(1.82, .95, .24) * line + vec3(.34, .15, .025) * aureole;
        float front = illumination * 1.25 + vUv.x - 1.;
        float wake = smoothstep(0., .16, front) * (1. + 1.35 * exp(-25.*abs(front-.12)));
        gl_FragColor = vec4(color, wave * vFade * tips * wake);
      }
    `,
  });
  gold.forceSinglePass = true;
  const filament = new THREE.Mesh(curve, gold);
  filament.renderOrder = 5;

  const count = 1540;
  const positions = new Float32Array(count * 3);
  const sparks = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const spread = i % 4 === 0 ? 0.64 : 0.174;
    path(t, spread * (Math.random() - 0.5), spread * (Math.random() - 0.5)).toArray(positions, 3 * i);
    sparks.set([t, Math.random() * TAU, i % 29 === 0 ? 4.2 : 0.88 + Math.random() * 1.27], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('spark', new THREE.BufferAttribute(sparks, 3));
  const material = new THREE.ShaderMaterial({
    ...common,
    vertexShader: /* glsl */ `
      attribute vec3 spark;
      uniform float uTime, illumination;
      varying float vLight;
      varying float vSize;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        float d = max(0.1, -mv.z);
        vSize = spark.z;
        float pulse = sin(3. * uTime - spark.x * 69. + spark.y);
        float wave = pow(.5 + .5 * cos(3. * uTime - spark.x * 30.), 5.);
        float fade = (1. - smoothstep(38., 74., d)) * smoothstep(0., .06, spark.x);
        vLight = (.68 + .37 * pulse + .55 * wave) * fade * (1. - smoothstep(.965, 1., spark.x));
        vLight *= smoothstep(0., .16, illumination * 1.25 + spark.x - 1.);
        mv.y += .026 * pulse * (spark.z - 1.);
        gl_PointSize = clamp(97. * spark.z / d, 2.5, 26.);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vLight;
      varying float vSize;
      void main() {
        vec2 p = gl_PointCoord * 2. - 1.;
        float d2 = dot(p, p);
        if (d2 > 1.) discard;
        float pin = exp(-d2 * 9.5 * vSize);
        float halo = exp(-d2 * 5.) * .075;
        float glint = exp(-min(abs(p.x), abs(p.y)) * 28. - 4. * d2);
        float strength = (pin + halo + step(3.5, vSize) * glint) * vLight;
        gl_FragColor = vec4(1.86, 1.13, .36, strength);
      }
    `,
  });
  const dust = new THREE.Points(geometry, material);
  dust.renderOrder = 6;
  return { filament, dust };
}

function addGiftBox(
  feltBatch: GeometryBatch,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  yaw: number,
  boxColor: string,
  ribbonColor: string
) {
  const boxGeo = createBeveledBox(1, 1, 1, 0.09, 2);
  const torus = new THREE.TorusGeometry(1, 0.24, 7, 16);
  const baseM = composeMatrix(x, y, z, 0, yaw, 0, 1, 1, 1);

  const place = (g: THREE.BufferGeometry, lx: number, ly: number, lz: number, rx: number, ry: number, rz: number, sx: number, sy: number, sz: number, col: string) => {
    feltBatch.add(
      g,
      new THREE.Matrix4().multiplyMatrices(baseM, composeMatrix(lx, ly, lz, rx, ry, rz, sx, sy, sz)),
      col,
      0.12
    );
  };

  place(boxGeo, 0, h * 0.5, 0, 0, 0, 0, w, h, d, boxColor);
  // Lid overhang
  place(boxGeo, 0, h * 0.92, 0, 0, 0, 0, w * 1.06, h * 0.2, d * 1.06, boxColor);
  // Cross ribbons
  place(boxGeo, 0, h * 0.52, 0, 0, 0, 0, w * 1.08, h * 1.04, 0.11, ribbonColor);
  place(boxGeo, 0, h * 0.52, 0, 0, 0, 0, 0.11, h * 1.04, d * 1.08, ribbonColor);
  // Bow loops on top
  place(torus, -0.1, h + 0.09, 0, 0, 0.2, -0.45, 0.143, 0.073, 0.118, ribbonColor);
  place(torus, 0.1, h + 0.09, 0, 0, -0.2, 0.45, 0.143, 0.073, 0.118, ribbonColor);

  boxGeo.dispose();
  torus.dispose();
}

function addSnowyClearing(
  snow: GeometryBatch,
  scene: THREE.Scene,
  material: THREE.MeshPhysicalMaterial,
  bulbs: HaloPointInput[]
) {
  const pines: Act4BuildResult['framingPines'] = [];
  const cx = TREE_CENTER.x;
  const cz = TREE_CENTER.z;
  const drift = new THREE.SphereGeometry(1, 12, 7);

  // Roll the tips down, return underneath and tint the lower lip with the
  // needles showing through. Independent rotations keep each layer distinct.
  const profile = [
    [0, 0.11], [0.61, 0.065], [0.91, 0], [1, 0.074], [0.95, 0.212],
    [0.65, 0.415], [0.39, 0.678], [0.18, 0.93], [0, 1],
  ];
  const tier = (lobes: number, samples: number) => {
    const geo = ringSurface(lobes * samples, profile.length - 1, (a, v) => {
      const [width, y] = profile[Math.round(v * (profile.length - 1))];
      const lobe = Math.cos(lobes * a + 0.17 * Math.sin(3 * a));
      const r = width * (0.945 + width * (0.084 * lobe + 0.022 * Math.sin(2 * a)));
      return {
        x: r * Math.cos(a),
        y: y - width * (0.069 * lobe + 0.032 * Math.cos(a)),
        z: r * Math.sin(a),
        shade: 0.73 + 0.26 * THREE.MathUtils.smoothstep(v, 0.23, 0.63) + 0.042 * lobe * width,
      };
    }, '#ffffff', 'bottom-up');
    const tint = geo.attributes.color;
    for (let i = 0; i < tint.count; i++) {
      const v = geo.attributes.uv.getY(i);
      const edge = THREE.MathUtils.smoothstep(v, 0.26, 0.49);
      const shade = tint.getX(i);
      tint.setXYZ(i, shade * (0.73 + 0.27 * edge), shade * (0.87 + 0.13 * edge), shade);
    }
    return geo;
  };
  const foreground = tier(7, 10);
  const horizon = tier(5, 3);
  const fir = (
    batch: GeometryBatch, geo: THREE.BufferGeometry, p: THREE.Vector3, height: number,
    width: number, layers: number, seed: number, color: THREE.Color
  ) => {
    const rise = height / (layers + 0.83);
    for (let j = 0; j < layers; j++) {
      const t = j / (layers - 1);
      const r = width * (1 - t * 0.63);
      const h = rise * (2.32 - 0.49 * t);
      const tone = color.clone().lerp(new THREE.Color('#fff8f3'), 0.15 * t);
      batch.add(geo, composeMatrix(
        p.x + r * 0.045 * Math.sin(j + seed), p.y + j * rise, p.z,
        0, seed + j * 0.57, 0.033 * Math.sin(seed + j), r, h, r
      ), tone);
    }
  };

  // Close trees frame the gifts, with an open central aisle from the village.
  // Each crown retains its own material for the orbit's line-of-sight fade.
  const nearColors = ['#f1f6ff', '#d4eceb', '#e6def5', '#e0ebfb'];
  const framing = [
    [3.89, 5.83, 4.03, 1.57], [7.08, 3.64, 4.63, 1.72],
    [8.16, -0.81, 3.41, 1.36], [6.74, -4.22, 4.05, 1.62],
    [3.74, -6.86, 2.93, 1.12], [1.29, -7.93, 2.02, 0.82],
  ];
  for (const side of [-1, 1]) {
    for (const [i, [dx, dz, h, w]] of framing.entries()) {
      const seed = i * 4.57 + side;
      const x = cx + side * dx;
      const z = cz + dz + 0.32 * Math.sin(seed);
      const y = getGroundHeight(x, z);
      const branches = new GeometryBatch();
      const color = new THREE.Color(nearColors[(i + (side > 0 ? 0 : 1)) % 4]);
      fir(branches, foreground, new THREE.Vector3(x, y + 0.1, z),
        h * (1 + 0.057 * Math.sin(seed)), w, i % 2 ? 5 : 4, seed, color);
      const mat = material.clone();
      mat.onBeforeCompile = material.onBeforeCompile;
      mat.customProgramCacheKey = material.customProgramCacheKey;
      mat.transparent = true;
      const mesh = new THREE.Mesh(branches.finish(), mat);
      mesh.receiveShadow = true;
      scene.add(mesh);
      pines.push({ mesh, dx: x - cx, dz: z - cz });
      snow.add(drift, composeMatrix(x, y - 0.13, z, 0, seed, 0, 1.43 * w, 0.48, 1.25 * w), '#eef2ff');
    }
  }

  // Leave full headroom inside the 10.5–25 m camera orbit. Low snowbanks
  // pick up clusters of warm light along the outer edge of the clearing.
  for (let i = 0; i < 32; i++) {
    const a = TAU * (i + 0.23 * Math.cos(i * 3.71)) / 32;
    if (Math.cos(a) > 0.93) continue;
    const radius = 14.3 + 1.57 * Math.cos(5 * a + 0.51);
    const bank = radial(a, radius, 0);
    const y = getGroundHeight(bank.x, bank.z);
    const h = 0.48 + 0.22 * Math.sin(i * 2.27);
    snow.add(drift, composeMatrix(bank.x, y - 0.12, bank.z, 0, a, 0, 2.89, h, 2.44), '#e7edfc');
    if (i % 3 !== 1) {
      for (let j = 0; j < 3; j++) {
        const lamp = radial(a + (j - 1) * 0.046, radius - 1.59, y + h * 0.76);
        const r = 0.091 + 0.045 * Math.cos(j * 2.1 + i);
        snow.add(drift, composeMatrix(lamp.x, lamp.y - r, lamp.z, 0, 0, 0, r, r * 1.23, r), '#f2d7b3');
        bulbs.push({ pos: lamp, size: 0.89 + 0.33 * j, color: '#ffd18a', phase: a * 11 + j });
      }
    }
  }

  // Offset rings of snow-covered firs. Dancing heights form small groves
  // rather than a level wall. The furthest ridge fades into blue lavender.
  const bands = [
    { count: 48, radius: 28.9, height: 3.61, colors: ['#bededc', '#d7e2f5', '#ced0e7'] },
    { count: 59, radius: 33.9, height: 5.85, colors: ['#a4bcd7', '#afcccc', '#beb7da'] },
    { count: 61, radius: 39.1, height: 7.84, colors: ['#a7abc8', '#9aafcc', '#b6b3d1'] },
  ];
  for (const [b, band] of bands.entries()) {
    for (let i = 0; i < band.count; i++) {
      const seed = 2.397 * i + 1.35 * b;
      const angle = TAU * (i + b * 0.46 + 0.24 * Math.cos(seed)) / band.count;
      const radius = band.radius + 1.15 * Math.sin(seed * 1.71);
      const p = radial(angle, radius, 0);
      if (p.z > cz && Math.abs(p.x - cx) < 7.6) continue;
      const rise = 0.5 + 0.5 * Math.sin(angle * 5 + 1.49 * b);
      const hill = 0.54 + 0.52 * rise + 0.12 * Math.cos(seed);
      const ground = getGroundHeight(p.x, p.z);
      const h = band.height * (0.62 + rise * 0.36 + 0.21 * Math.cos(seed * 2.07));
      const w = Math.min(2.64, 0.56 + h * (0.24 + 0.041 * Math.sin(seed)));
      const color = new THREE.Color(band.colors[(i + b) % band.colors.length]);
      // Overlap the drifts beyond the rectangular terrain edge as well.
      snow.add(drift, composeMatrix(p.x, ground - 0.69, p.z, 0, angle, 0, 4.46, hill + 0.69, 4.18), color);
      p.y = ground + hill - 0.22;
      fir(snow, horizon, p, h, w, b === 0 ? 3 : 4, seed, color);

      if (b === 0 && i % 3 !== 0) {
        const yaw = angle + Math.PI;
        for (let j = 0; j < 5; j++) {
          const slope = (j - 2) * 0.59;
          const point = p.clone();
          point.x += Math.sin(yaw + slope) * w * 0.95;
          point.z += Math.cos(yaw + slope) * w * 0.95;
          point.y += h * (0.22 + 0.063 * slope * slope + 0.038 * Math.sin(seed));
          bulbs.push({ pos: point, size: 2.5 + 0.56 * Math.cos(j + seed), color: '#ffc16e', phase: seed + j * 0.31 });
        }
      }
    }
  }
  drift.dispose();
  foreground.dispose();
  horizon.dispose();
  return pines;
}

function addPresentsAndLights(
  felt: GeometryBatch, snow: GeometryBatch, mush: GeometryBatch, glow: GeometryBatch, bulbs: HaloPointInput[]
) {
  const cx = TREE_CENTER.x;
  const cz = TREE_CENTER.z;
  const gifts: [number, number, number, number, string, string][] = [
    [-1.92, 1.28, 0.86, 0.79, '#f2a0ae', '#cd924f'],
    [-1.35, 2.24, 0.62, 0.42, '#a2d4c7', '#87a4c5'],
    [-1.21, 0.75, 0.64, 0.71, '#f0d3af', '#ca7b8e'],
    [0.99, 2.14, 0.67, 0.58, '#f5a2b7', '#cc9958'],
    [1.56, 1.23, 0.75, 0.88, '#a0c9c3', '#c88d52'],
    [1.79, 2.30, 0.65, 0.37, '#ccace5', '#dd869e'],
    [2.42, 1.32, 0.76, 0.68, '#fed59e', '#c85670'],
    [1.88, -1.42, 0.82, 0.70, '#f49eb2', '#dd9a46'],
    [1.00, -2.31, 0.63, 0.55, '#9ed1c2', '#f99d8b'],
    [-1.69, -1.25, 0.76, 0.72, '#a9ddd4', '#e298a8'],
    [-0.45, -2.32, 0.85, 0.69, '#d0bcec', '#d6a564'],
  ];
  gifts.forEach(([dx, dz, w, h, paper, ribbon], i) => {
    const x = cx + dx;
    const z = cz + dz;
    addGiftBox(felt, x, getGroundHeight(x, z) - 0.034, z, w, h, w * 0.88, 0.44 * Math.cos(i * 2.6), paper, ribbon);
  });
  const stalk = new THREE.CylinderGeometry(0.046, 0.071, 0.55, 9);
  const cap = ringSurface(15, 9, (a, v) => {
    const r = Math.sin(Math.PI * v) * 0.255;
    return {
      x: r * Math.cos(a), y: 0.51 + (v < 0.5 ? -0.039 : 0.205) * Math.abs(Math.cos(Math.PI * v)), z: r * Math.sin(a),
    };
  });
  for (const [dx, dz, scale] of [[-2.38, 3.89, 1], [2.4, 4.12, 0.91], [-0.60, 2.28, 0.53], [2.96, -0.7, 0.64], [-2.22, -2.3, 0.9], [0.37, -3.25, 0.83]]) {
    for (const [ox, oz, h] of [[0, 0, 1], [0.34, 0.26, 0.63], [-0.32, -0.1, 0.5]]) {
      const x = cx + dx + ox * scale;
      const z = cz + dz + oz * scale;
      const y = getGroundHeight(x, z);
      const s = scale * h;
      glow.add(stalk, composeMatrix(x, y + 0.234 * s, z, 0, 0, 0, s, s, s), '#ffda8c');
      mush.add(cap, composeMatrix(x, y, z, 0, 0, 0, s, s, s), '#ffbf93');
      bulbs.push({ pos: new THREE.Vector3(x, y + 0.385 * s, z), color: '#ffc366', size: 2.5 * s });
    }
  }
  cap.dispose();
  stalk.dispose();

  // The two small spectators are revealed when orbiting to the far side.
  addFeltSnowman(felt, snow, composeMatrix(cx - 3.1, 0, cz - 2.6, 0, 0.84),
    { scarfColor: '#e47482', hatColor: '#eb8f9b', scale: 0.86, lookUp: true });
  addLanternElf(felt, snow, glow, bulbs,
    composeMatrix(cx + 3.1, 0, cz - 2.75, 0, -0.82),
    { coatColor: '#a2dad1', hatColor: '#cbaee8', scale: 0.88 });
}

export function buildAct4WishingTree(
  scene: THREE.Scene,
  feltBatch: GeometryBatch,
  snowBatch: GeometryBatch,
  mushBatch: GeometryBatch,
  glowBatch: GeometryBatch,
  bulbs: HaloPointInput[],
  sharedTime: { value: number },
  snowMaterial: THREE.MeshPhysicalMaterial,
  pines: PineBatches,
  illumination = { value: 1 }
): Act4BuildResult {
  const cx = TREE_CENTER.x;
  const cz = TREE_CENTER.z;
  const baseY = getGroundHeight(cx, cz);

  // The trunk widens at the roots and splits into fluted ridges.
  const trunkGeo = ringSurface(
    192,
    48,
    (a, v) => {
      // v = 0 ground flare -> v = 1 upper trunk hidden inside foliage
      const rootFlute = 0.5 + 0.5 * Math.cos(a * 7 + v * 1.2);
      const rootFlare = Math.pow(1 - v, 2.4) * 0.72 * (0.65 + 0.55 * rootFlute);
      const grain = 23*a + 1.6*Math.sin(5*a+v*4) + .44*Math.sin(9*a-v*10);
      const barkGroove = .012*Math.sin(grain) + .006*Math.sin(2*grain+v*6);
      const r = THREE.MathUtils.lerp(0.96, 0.55, Math.pow(v, 0.65)) + rootFlare + barkGroove;
      const py = v * 2.85;
      return {
        x: Math.cos(a) * r,
        y: py,
        z: Math.sin(a) * r,
        shade: 0.86 + 0.12 * rootFlute + 5 * barkGroove - .13 * Math.cos(3*grain + v*9)**8,
      };
    },
    '#a66954'
  );
  const bark = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .98, metalness: 0, envMapIntensity: .12,
  });
  bark.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      outgoingLight = outgoingLight * .76 + diffuseColor.rgb * vec3(.29,.24,.21);
      #include <opaque_fragment>`);
  };
  const trunk = new THREE.Mesh(trunkGeo, bark);
  trunk.position.set(cx, baseY-.15, cz);
  trunk.castShadow = trunk.receiveShadow = true;
  scene.add(trunk);

  const treeSlots = addCanopy(pines, glowBatch, baseY, bulbs);
  addPresentsAndLights(feltBatch, snowBatch, mushBatch, glowBatch, bulbs);
  const framingPines = addSnowyClearing(pines.snow, scene, snowMaterial, bulbs);

  // Crown ornament
  const crownStarMesh = createSoftStar(.82);
  const {geometry: crownStarGeo, material: crownStarMat} = crownStarMesh;
  crownStarMesh.position.set(cx, baseY + 13.95, cz);
  scene.add(crownStarMesh);
  bulbs.push({ pos: crownStarMesh.position.clone(), color: '#ffcf85', size: 4.4 });
  // A few tiny lamps sit inside the pearl strands, lighting the curved branches too.
  for (const slot of treeSlots) {
    if (slot.isPolaroidStyle || slot.slotIndex % 3 !== 0) continue;
    bulbs.push({ pos: slot.position.clone(), color: '#ffba72', size: 3.14 * slot.scale });
  }

  const { filament, dust: spiralRibbonPoints } = createRibbon(baseY, sharedTime, illumination);
  const wishContainer = new TreeOrnaments(treeSlots);
  scene.add(filament, spiralRibbonPoints, wishContainer);

  return {
    crownStarMesh,
    spiralRibbonPoints,
    treeSlots,
    framingPines,
    wishContainer,
    syncWishesToTree: (wishes, heroId) => wishContainer.sync(wishes, heroId),
    dispose: () => {
      for (const { mesh } of framingPines) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
      trunkGeo.dispose();
      bark.dispose();
      crownStarGeo.dispose();
      crownStarMat.dispose();
      filament.geometry.dispose();
      filament.material.dispose();
      spiralRibbonPoints.geometry.dispose();
      spiralRibbonPoints.material.dispose();
      wishContainer.dispose();
    },
  };
}

import type { PineBatches } from './glazedPines';
import * as THREE from 'three';
import { addDistantPine } from './distantGroves';
import {
  GeometryBatch,
  InstanceCollector,
  createBeveledBox,
  ringSurface,
} from './sculptKit';
import { getGroundHeight, getPathFrame } from './splinePath';
import type { HaloPointInput } from './dreamMaterials';
import {
  addFeltSnowman,
  composeMatrix,
  createInteractivePolaroidNode,
} from './propsAndCharacters';
import type { VignetteAnchor } from './act1Alley';

export interface SwayingGarlandItem {
  mesh: THREE.Object3D;
  baseY: number;
  phase: number;
  amp: number;
}

export interface Act3BuildResult {
  vignettes: VignetteAnchor[];
  pearlInstanced: THREE.InstancedMesh;
  swayingItems: SwayingGarlandItem[];
}

const tau = 2 * Math.PI;
const fairyBulb = new THREE.SphereGeometry(1, 6, 4);

// Radial profiles roll under the branch instead of leaving an open cone.
const skirt: [number, number][] = [
  [0, 1.03], [0.18, 0.87], [0.39, 0.64], [0.61, 0.42], [0.81, 0.24],
  [0.95, 0.14], [1, 0.08], [0.99, 0.03], [0.93, 0], [0.74, -0.01], [0, 0.05],
];
const snowBand: [number, number][] = [
  [0.68, 0.34], [0.77, 0.315], [0.862, 0.273], [0.95, 0.244], [1.026, 0.197],
  [1.046, 0.149], [1.019, 0.103], [0.96, 0.077], [0.84, 0.084],
];

function addGlazedPine(
  glazeBatch: GeometryBatch,
  snowBatch: GeometryBatch,
  glowBatch: GeometryBatch,
  pearls: InstanceCollector,
  bulbs: HaloPointInput[],
  x: number,
  y: number,
  z: number,
  scale: number,
  pigment: string,
  seed: number,
  lean: number
) {
  const trunk = new THREE.CylinderGeometry(0.15, 0.26, 1.36, 12);
  glazeBatch.add(trunk, composeMatrix(x + lean, y + 0.5 * scale, z, 0, seed, 0, scale, scale, scale), '#79503f', 0.25);
  trunk.dispose();
  const tiers = scale < 0.8 ? 4 : 6;
  const compact = tiers === 4;
  for (let i = 0; i < tiers; i++) {
    const f = i / (tiers - 1);
    const lobes = i >= tiers - 2 ? 6 : 8;
    const width = (1.72 - 1.15 * f) * (compact ? 0.91 : 1);
    const neck = i === tiers - 1 ? 0 : 0.5 - 0.35 * f;
    const height = 1.64 - 0.17 * f;
    // The lowest boughs lean away from the lamps to reveal both cottage doors.
    const axis = x + lean * (1 - f) ** 2;
    const frame = composeMatrix(axis, y + (0.63 + 1.06 * i) * scale, z, 0, seed + i * 0.4, 0, scale, scale, scale);
    const surface = (a: number, radial: number, up: number) => {
      const lobe = 0.5 + 0.5 * Math.cos(a * lobes + .52 * Math.sin(3*a + seed + i));
      const wave = 0.037 * Math.cos(3 * a + seed) + 0.012 * Math.sin(a * 11 + i);
      const r = (neck + radial * (width - neck)) * (1 + radial * (0.142 * lobe - 0.096 + wave));
      return {
        x: Math.cos(a) * r, z: Math.sin(a) * r,
        y: up * height - (0.265 - 0.09 * f) * radial * lobe + wave * radial,
        shade: 0.72 + 0.21 * lobe + 0.09 * radial,
      };
    };
    const profile = (rows: [number, number][], batch: GeometryBatch, color: string) => {
      const tier = ringSurface(lobes * 12, rows.length - 1, (a, v) => {
        const [r, h] = rows[Math.round(v * (rows.length - 1))];
        const p = surface(a, r, h);
        if (rows === snowBand) {
          const drift = .063 * Math.sin(4*a + seed + i) + .031 * Math.cos(9*a - i) + .014 * Math.sin(19*a + seed);
          p.y += drift * (.58 + .42 * Math.cos(v * Math.PI));
        }
        if (v > 0.78) p.shade *= 1 - (v - 0.78) * 1.56;
        return p;
      }, color);
      batch.add(tier, frame);
      tier.dispose();
    };
    profile(skirt, glazeBatch, pigment);
    profile(snowBand, snowBatch, '#fffdfb');

    if (i === tiers - 1) {
      profile([[0, 1.05], [0.1, 1.04], [0.16, 1.0], [0.28, 0.86], [0.4, 0.7], [0.43, 0.64], [0.35, 0.6]], snowBatch, '#fffdfb');
      continue;
    }

    // Each wire and all its beads use the same coordinates as the sculpted tier.
    // Bake the vertices in tree-local space, then rotate the whole tier once.
    const count = Math.round(13 - 6 * f);
    const cord: THREE.Vector3[] = [];
    for (let k = 0; k < lobes * 6; k++) {
      const a = k * tau / (lobes * 6);
      const sag = 0.037 * Math.sin(3 * a + seed);
      const p = surface(a, 0.716 + sag, 0.406 - sag);
      cord.push(new THREE.Vector3(p.x, p.y, p.z));
    }
    const wire = new THREE.CatmullRomCurve3(cord, true);
    const tube = new THREE.TubeGeometry(wire, lobes * 6, 0.009, 4, true);
    glazeBatch.add(tube, frame, '#cf9e5e');
    tube.dispose();

    for (let k = 0; k < count; k++) {
      const p = wire.getPointAt(k / count).applyMatrix4(frame);
      const r = scale * (0.083 + 0.013 * Math.sin(seed + k));
      pearls.add(composeMatrix(p.x, p.y, p.z, 0, 0, 0, r, r, r), '#fff0e6');
      const b = wire.getPointAt((k + 0.5) / count).applyMatrix4(frame);
      const size = 0.049 * scale;
      glowBatch.add(fairyBulb, composeMatrix(b.x, b.y, b.z, 0, 0, 0, size, size, size), '#ffe3a5');
      bulbs.push({ pos: b, color: '#ffd27e', size: 1.64 * scale });
    }
  }
}

function addSugarSpireCottage(
  feltBatch: GeometryBatch,
  snowBatch: GeometryBatch,
  glowBatch: GeometryBatch,
  bulbs: HaloPointInput[],
  m: THREE.Matrix4,
  wallColor: string
) {
  const wood = '#855239';
  const cedar = '#a56a4d';
  const snow = '#fff8fb';
  const brick = createBeveledBox(1, 1, 1, 0.09, 3);
  const sphere = new THREE.SphereGeometry(1, 12, 8);
  const disk = new THREE.CylinderGeometry(1, 1, 1, 24).rotateX(Math.PI * 0.5);

  const put = (b: GeometryBatch, geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number,
    sx: number, sy: number, sz: number) => {
    b.add(geo, m.clone().multiply(composeMatrix(x, y, z, 0, 0, 0, sx, sy, sz)), color);
  };
  const arch = (b: GeometryBatch, points: number[][], radius: number, color: string) => {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    const tube = new THREE.TubeGeometry(curve, 22, radius, 9);
    b.add(tube, m, color);
    tube.dispose();
    for (const p of [points[0], points[points.length - 1]]) {
      put(b, sphere, color, p[0], p[1], p[2], radius, radius, radius);
    }
  };
  const shape = new THREE.Shape();
  shape.moveTo(-1.16, -0.3);
  shape.lineTo(-1.16, 2.41);
  shape.bezierCurveTo(-0.83, 2.92, -0.32, 4.32, 0, 4.72);
  shape.bezierCurveTo(0.32, 4.32, 0.83, 2.92, 1.16, 2.41);
  shape.lineTo(1.16, -0.3);
  shape.closePath();
  const house = new THREE.ExtrudeGeometry(shape, { depth: 1.99, bevelThickness: 0.08, bevelSize: 0.09, bevelSegments: 3, curveSegments: 8 });
  house.translate(0, 0, -1);
  feltBatch.add(house, m, wallColor, 0.16);
  house.dispose();

  // Bowed ridge and snow cover sweep continuously over both slopes.
  const roof = [[-1.52, 2.23], [-1.12, 2.9], [-0.38, 4.49], [0, 4.95], [0.38, 4.49], [1.12, 2.9], [1.52, 2.23]];
  arch(feltBatch, roof.map(([x, y]) => [x, y, 1.24]), 0.19, wood);
  const roofCurve = new THREE.CatmullRomCurve3(roof.map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const roofSurface = new THREE.PlaneGeometry(1, 1, 32, 6);
  const pos = roofSurface.attributes.position;
  const uv = roofSurface.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const p = roofCurve.getPointAt(uv.getX(i));
    pos.setXYZ(i, p.x, p.y + 0.26 + 0.06 * Math.sin(uv.getY(i) * 9), 1.34 - uv.getY(i) * 2.73);
  }
  roofSurface.computeVertexNormals();
  snowBatch.add(roofSurface, m, snow);
  roofSurface.dispose();
  arch(snowBatch, roof.map(([x, y]) => [x, y + 0.32, 1.3]), 0.26, snow);
  for (const side of [-1, 1]) {
    put(feltBatch, brick, cedar, 1.5 * side, 2.25, 0, 0.3, 0.21, 2.58);
    put(snowBatch, sphere, snow, 1.5 * side, 2.5, 0, 0.29, 0.32, 1.51);
    put(feltBatch, brick, cedar, 1.25 * side, 1.18, 0, 0.09, 2.36, 0.1);
    for (let i = 0; i < 3; i++) {
      put(feltBatch, brick, i % 2 ? '#cd8f78' : '#edb08c', side * (1.05 - i * 0.08), 0.45 + i * 0.18, 1.06, 0.29, 0.17, 0.09);
    }
  }

  const spire = ringSurface(24, 12, (a, t) => {
    const w = 0.5 + 0.5 * Math.cos(a * 6);
    const r = 0.83 * Math.pow(t, 0.59) * (0.85 + 0.12 * w) + 0.13 * t ** 3;
    return { x: r * Math.cos(a), y: 1.83 * (1 - t) - 0.18 * t * w, z: r * Math.sin(a), shade: 0.87 + 0.14 * w };
  });
  put(feltBatch, brick, '#d5a38b', -0.46, 4.22, -0.3, 1.08, 1.49, 1.05);
  put(snowBatch, spire, snow, -0.46, 4.8, -0.3, 1, 1, 1);
  spire.dispose();

  put(feltBatch, disk, wood, 0, 3.06, 1.11, 0.42, 0.48, 0.15);
  put(glowBatch, disk, '#ffd183', 0, 3.06, 1.18, 0.33, 0.383, 0.06);
  put(feltBatch, brick, cedar, 0, 3.06, 1.24, 0.067, 0.84, 0.048);
  put(feltBatch, brick, cedar, 0, 3.06, 1.24, 0.67, 0.065, 0.048);

  put(feltBatch, brick, wood, 0, 0.72, 1.12, 0.98, 1.48, 0.17);
  put(feltBatch, disk, wood, 0, 1.42, 1.12, 0.49, 0.49, 0.15);
  for (let i = -2; i <= 2; i++) {
    const h = 1.35 + Math.sqrt(0.45 ** 2 - (0.17 * i) ** 2);
    put(feltBatch, brick, i % 2 ? '#af7452' : '#9c6246', i * 0.17, h * 0.5, 1.2, 0.164, h, 0.092);
  }
  put(glowBatch, disk, '#ffe1a0', 0, 1.37, 1.257, 0.24, 0.25, 0.054);
  put(feltBatch, brick, wood, 0, 1.37, 1.29, 0.045, 0.53, 0.043);
  put(feltBatch, brick, wood, 0, 1.37, 1.29, 0.52, 0.042, 0.043);
  put(feltBatch, sphere, '#dba356', -0.32, 0.81, 1.32, 0.081, 0.081, 0.082);
  put(feltBatch, brick, '#947571', 0, 0.034, 1.49, 1.24, 0.19, 0.82);
  const porch = [[-0.78, 1.68], [-0.52, 1.84], [0, 2.28], [0.52, 1.84], [0.78, 1.68]];
  arch(feltBatch, porch.map(([x, y]) => [x, y, 1.46]), 0.15, cedar);
  arch(snowBatch, porch.map(([x, y]) => [x, y + 0.19, 1.43]), 0.202, snow);
  for (const y of [1.37, 3.06]) bulbs.push({ pos: new THREE.Vector3(0, y, 1.34).applyMatrix4(m), color: '#ffd485', size: 1.78 });
  brick.dispose();
  sphere.dispose();
  disk.dispose();
}

function addVintageBronzeStreetlamp(
  feltBatch: GeometryBatch,
  snowBatch: GeometryBatch,
  glowBatch: GeometryBatch,
  bulbs: HaloPointInput[],
  baseMatrix: THREE.Matrix4,
  withBannerArm = false
): { finialTop: THREE.Vector3; bannerHook: THREE.Vector3 } {
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 14);
  const taper = new THREE.CylinderGeometry(0.72, 1.0, 1, 6);
  const torus = new THREE.TorusGeometry(1, 0.22, 8, 18, Math.PI * 1.35);
  const sph = new THREE.SphereGeometry(1, 14, 10);
  const bev = createBeveledBox(1, 1, 1, 0.04, 2);

  const brass = '#99704b';
  const darkBrass = '#594030';

  const place = (
    b: GeometryBatch,
    g: THREE.BufferGeometry,
    lx: number,
    ly: number,
    lz: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number,
    col: string
  ) => {
    b.add(
      g,
      new THREE.Matrix4().multiplyMatrices(baseMatrix, composeMatrix(lx, ly, lz, rx, ry, rz, sx, sy, sz)),
      col,
      0.08
    );
  };

  // Fluted octagonal antique pedestal + collar moldings + slender pole
  place(feltBatch, taper, 0, 0.28, 0, 0, 0, 0, 0.22, 0.58, 0.22, darkBrass);
  place(snowBatch, sph, 0, 0.58, 0, 0, 0, 0, 0.19, 0.06, 0.19, '#fffdfd');
  place(feltBatch, cyl, 0, 1.38, 0, 0, 0, 0, 0.068, 1.65, 0.068, brass);
  place(feltBatch, sph, 0, 2.18, 0, 0, 0, 0, 0.11, 0.08, 0.11, darkBrass);

  // Decorative scrollwork brackets under lantern head (`雕花卷草托架`)
  place(feltBatch, torus, -0.14, 2.24, 0, 0, 0, 0.3, 0.12, 0.12, 0.09, brass);
  place(feltBatch, torus, 0.14, 2.24, 0, 0, Math.PI, 0.3, 0.12, 0.12, 0.09, brass);

  // Optional extended scrollwork side arm for hanging ribbon Polaroid card!
  if (withBannerArm) {
    place(feltBatch, bev, 0.34, 2.14, 0, 0, 0, 0, 0.62, 0.042, 0.042, brass);
    place(feltBatch, torus, 0.24, 2.02, 0, 0, 0, 0.5, 0.12, 0.12, 0.08, darkBrass);
    place(feltBatch, sph, 0.64, 2.14, 0, 0, 0, 0, 0.045, 0.045, 0.045, brass);
  }

  for (const [y, r] of [[0.058, 0.226], [0.52, 0.167], [0.62, 0.13], [1.04, 0.085], [2.07, 0.097], [2.23, 0.121]]) {
    place(feltBatch, cyl, 0, y, 0, 0, 0, 0, r, 0.039, r, darkBrass);
    place(feltBatch, cyl, 0, y + 0.03, 0, 0, 0, 0, r * 0.94, 0.022, r * 0.94, brass);
  }

  // Bronze ribs lean outwards to meet the four corners of the lantern hood.
  place(feltBatch, bev, 0, 2.34, 0, 0, 0, 0, 0.415, 0.071, 0.415, darkBrass);
  place(feltBatch, bev, 0, 2.395, 0, 0, 0, 0, 0.37, 0.04, 0.37, brass);
  place(glowBatch, sph, 0, 2.64, 0, 0, 0, 0, 0.146, 0.256, 0.146, '#ffe29f');
  for (const ix of [-1, 1]) {
    for (const iz of [-1, 1]) {
      place(feltBatch, cyl, ix * 0.201, 2.64, iz * 0.201, iz * 0.173, 0, -ix * 0.173, 0.024, 0.58, 0.024, darkBrass);
    }
  }
  place(feltBatch, bev, 0, 2.915, 0, 0, 0, 0, 0.56, 0.08, 0.56, darkBrass);
  place(feltBatch, bev, 0, 2.964, 0, 0, 0, 0, 0.61, 0.035, 0.61, brass);
  place(snowBatch, sph, 0, 3.03, 0, 0, 0, 0, 0.38, 0.185, 0.38, '#fffdfd');
  for (let k = 0; k < 11; k++) {
    const a = k * tau / 11;
    place(snowBatch, sph, Math.cos(a) * 0.299, 3.003, Math.sin(a) * 0.299, 0, 0, 0, 0.095, 0.085 + 0.034 * Math.cos(3 * a), 0.094, '#fffdfd');
  }
  place(feltBatch, sph, 0, 3.228, 0, 0, 0, 0, 0.065, 0.085, 0.065, brass);

  const bulbPos = new THREE.Vector3(0, 2.64, 0.185).applyMatrix4(baseMatrix);
  bulbs.push({ pos: bulbPos, color: '#ffe5a8', size: 2.4 });

  cyl.dispose();
  taper.dispose();
  torus.dispose();
  sph.dispose();
  bev.dispose();

  return {
    finialTop: new THREE.Vector3(0, 3.5, 0).applyMatrix4(baseMatrix),
    bannerHook: new THREE.Vector3(0.56, 2.12, 0).applyMatrix4(baseMatrix),
  };
}

export function buildAct3CandyPines(
  scene: THREE.Scene,
  feltBatch: GeometryBatch,
  snowBatch: GeometryBatch,
  glowBatch: GeometryBatch,
  pearlMaterial: THREE.Material,
  bulbs: HaloPointInput[],
  pines: PineBatches
): Act3BuildResult {
  const vignettes: VignetteAnchor[] = [];
  const pearls = new InstanceCollector();
  const swayingItems: SwayingGarlandItem[] = [];

  // Short mint saplings frame the trail. Behind the lantern, the tall trees
  // are staggered to leave sight lines to the cottage doors at each bend.
  const pink = '#ff91af', mint = '#6cd6c1', lilac = '#c4a6f2', butter = '#ffce69';
  const pineSpecs: [number, number, number, string][] = [
    [0.565, -3.18, 1.06, lilac], [0.572, 3.2, 1.08, pink],
    [0.61, -2.27, 0.63, mint], [0.619, 2.02, 0.73, mint],
    [0.647, -2.07, 0.94, pink], [0.654, 2.97, 1.01, butter],
    [0.699, -2.32, 1.02, mint], [0.693, 3.13, 1.02, lilac],
    [0.73, -3.34, 1.24, butter], [0.736, 3.18, 1.19, pink],
    [0.779, -3.22, 1.21, lilac], [0.789, 2.95, 1.13, mint],
    [0.815, -3.52, 1.19, pink], [0.823, 3.51, 1.16, butter],
  ];
  for (const [i, [u, lateral, scale, color]] of pineSpecs.entries()) {
    const f = getPathFrame(u);
    const p = f.pos.addScaledVector(f.right, lateral);
    addGlazedPine(pines.glaze, pines.snow, glowBatch, pearls, bulbs,
      p.x, getGroundHeight(p.x, p.z) - 0.07, p.z, scale, color, i * 0.75,
      u === 0.647 ? -0.33 : u === 0.654 ? 0.37 : 0);
  }

  const cottages: [number, number, number, string][] = [
    [0.677, 1.82, 0.62, '#f1c5b0'], [0.679, -1.27, 0.50, '#a1d4cb'],
    [0.716, -1.8, 0.52, '#f2bebc'],
    [0.714, 2.3, 0.66, '#f0b9ce'], [0.754, -2.45, 0.71, '#ffdeb3'],
    [0.768, 2.26, 0.61, '#b4dcd9'], [0.801, -2.49, 0.65, '#ecbcc5'],
  ];
  for (const [u, lateral, scale, wall] of cottages) {
    const f = getPathFrame(u);
    const p = f.pos.addScaledVector(f.right, lateral);
    const yaw = Math.atan2(-f.tangent.x, -f.tangent.z) - Math.sign(lateral) * (Math.abs(lateral) < 1.9 ? 0.20 : 0.47);
    const m = composeMatrix(p.x, getGroundHeight(p.x, p.z) - 0.04, p.z, 0, yaw, 0, scale, scale, scale);
    addSugarSpireCottage(feltBatch, snowBatch, glowBatch, bulbs, m, wall);
  }

  // Outer dense snow-pine forest curtain behind Act 3 so wide monitors stay 100% enclosed
  for (let i = 0; i < 11; i++) {
    const u = 0.545 + (i / 10) * 0.265;
    const f = getPathFrame(u);
    for (const side of [-1, 1]) {
      const dist = 6.4 + (i % 3) * 1.35;
      const px = f.pos.x + f.right.x * side * dist;
      const pz = f.pos.z + f.right.z * side * dist;
      addDistantPine(
        pines.glaze,
        pines.snow,
        px,
        getGroundHeight(px, pz) - 0.15,
        pz,
        2.15 + (i % 2) * 0.36,
        ['#f0cad6', '#bfe2dc', '#d5c7eb', '#f5e4b8'][(i + (side > 0 ? 1 : 0)) % 4],
        i * 0.9
      );
    }
  }

  // Keep the avenue lamps clear of the cottage porches.
  const lampSchedule = [
    { u: 0.578, side: 1, hero: false },
    { u: 0.618, side: -1, hero: true }, // Vignette #5 with hanging ribbon Polaroid & looking-up Snowman!
    { u: 0.697, side: 1, hero: false },
    { u: 0.742, side: -1, hero: false },
    { u: 0.751, side: 1, hero: false },
    { u: 0.786, side: -1, hero: false },
  ];

  for (const ls of lampSchedule) {
    const f = getPathFrame(ls.u);
    const offset = ls.hero ? 1.125 : 1.67;
    const lx = f.pos.x + f.right.x * ls.side * offset;
    const lz = f.pos.z + f.right.z * ls.side * offset;
    const ly = getGroundHeight(lx, lz);
    // Point cross-arm inward toward the snowy avenue centerline!
    const inwardYaw = Math.atan2(-f.right.x * ls.side, -f.right.z * ls.side) - Math.PI * 0.5;
    const lampM = composeMatrix(lx, ly, lz, 0, inwardYaw + 0.14, 0, 0.92, 0.762, 0.92);
    const anchors = addVintageBronzeStreetlamp(feltBatch, snowBatch, glowBatch, bulbs, lampM, ls.hero);

    if (ls.hero) {
      // Mint-scarf felt snowman standing beside the streetlamp gazing up at the ribbon Polaroid!
      const smX = lx + f.tangent.x * 0.54 - f.right.x * 0.49;
      const smZ = lz + f.tangent.z * 0.54 - f.right.z * 0.49;
      const smYaw = Math.atan2(anchors.bannerHook.x - smX, anchors.bannerHook.z - smZ);
      addFeltSnowman(
        feltBatch,
        snowBatch,
        composeMatrix(smX, getGroundHeight(smX, smZ), smZ, 0, smYaw, 0, 1, 1, 1),
        {
          scarfColor: '#88cfc3',
          hatColor: '#9ad8ce',
          scale: 0.72,
          lookUp: true,
        }
      );

      // Champagne-gold ribbon + swaying Polaroid card suspended from the scrollwork arm!
      const ribbonGroup = new THREE.Group();
      ribbonGroup.position.copy(anchors.bannerHook);
      const faceTravelerYaw = Math.atan2(-f.tangent.x, -f.tangent.z);
      ribbonGroup.rotation.y = faceTravelerYaw;

      const ribbonMat = new THREE.MeshStandardMaterial({
        color: '#ecc174',
        roughness: 0.45,
        metalness: 0.25,
      });
      const ribbonStrap = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.36, 0.012), ribbonMat);
      ribbonStrap.position.set(0, -0.18, 0);
      ribbonGroup.add(ribbonStrap);

      const cardNode = createInteractivePolaroidNode('gold', true, 1.54);
      cardNode.position.set(0, -0.66, 0);
      ribbonGroup.add(cardNode);

      const hitSphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.82, 8, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitSphere.position.set(0, -0.42, 0);
      ribbonGroup.add(hitSphere);
      ribbonGroup.userData = { vignetteId: 'pine-streetlamp', wishIndex: 4 };
      scene.add(ribbonGroup);

      swayingItems.push({
        mesh: ribbonGroup,
        baseY: anchors.bannerHook.y,
        phase: 0.7,
        amp: 0.07,
      });

      vignettes.push({
        id: 'pine-streetlamp',
        u: ls.u,
        starPerch: anchors.finialTop,
        cardCenter: anchors.bannerHook.clone().add(new THREE.Vector3(0, -0.66, 0)),
        clickableObject: ribbonGroup,
      });
    }
  }

  // The garlands cross at different heights and depths. Geometry is local
  // to each span, so a breeze never swings the whole street around the origin.
  const pomColors = ['#f98ca8', '#6db9b7', '#b79ed5', '#f9cc74'];
  const pomGroupMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  const pomStrandMat = new THREE.MeshStandardMaterial({ color: '#ad8069', roughness: 0.82 });
  const pomSpans = [
    { a: 0.565, b: 0.572, h: 5.7, sag: 0.67, rise: 0.21 },
    { a: 0.647, b: 0.654, h: 6.88, sag: 0.72, rise: 0.41 },
    { a: 0.647, b: 0.693, h: 5.27, sag: 0.81, rise: 1.9 },
    { a: 0.699, b: 0.693, h: 5.89, sag: 1.04, rise: -0.84 },
    { a: 0.73, b: 0.693, h: 6.2, sag: 0.85, rise: -0.12 },
    { a: 0.73, b: 0.736, h: 5.48, sag: 1.12, rise: 0.9 },
    { a: 0.779, b: 0.736, h: 6.95, sag: 1.08, rise: -1.06 },
    { a: 0.779, b: 0.789, h: 5.52, sag: 0.82, rise: 0.12 },
    { a: 0.815, b: 0.823, h: 5.93, sag: 0.85, rise: -0.65 },
  ];
  const pom = new THREE.SphereGeometry(1, 18, 11);
  const pomPos = pom.attributes.position;
  const tint = new Float32Array(pomPos.count * 3);
  for (let i = 0; i < pomPos.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(pomPos, i);
    const scale = 1 + 0.052 * Math.sin(22 * p.x + 6 * p.y) * Math.cos(19 * p.z - 7 * p.y) + 0.038 * Math.sin(24 * p.y);
    p.multiplyScalar(scale);
    pomPos.setXYZ(i, p.x, p.y, p.z);
    tint.fill(1 + (scale - 1) * 2.6, i * 3, i * 3 + 3);
  }
  pom.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  pom.computeVertexNormals();

  // Fine tapered fibers break the silhouette. Generate one combed template
  // and merge rotated copies with the yarn so it costs no extra draw calls.
  const fibers = new THREE.BufferGeometry();
  const strands: number[] = [];
  for (let i = 0; i < 184; i++) {
    const phase = i * 2.399963;
    const y = 2 * (i + 0.5) / 184 - 1;
    const radius = Math.sqrt(1 - y * y);
    const p = new THREE.Vector3(Math.cos(phase) * radius, y, Math.sin(phase) * radius);
    const tangent = new THREE.Vector3(-Math.sin(phase), 0, Math.cos(phase));
    const bitangent = new THREE.Vector3().crossVectors(p, tangent);
    const tip = p.clone().multiplyScalar(1.055 + 0.088 * Math.sin(i * 1.9) ** 2).addScaledVector(tangent, 0.08);
    const base = p.clone().multiplyScalar(0.93);
    for (const dir of [tangent, bitangent]) {
      strands.push(...base.clone().addScaledVector(dir, 0.052).toArray(), ...base.clone().addScaledVector(dir, -0.052).toArray(), ...tip.toArray());
    }
  }
  const fiberPos = new THREE.Float32BufferAttribute(strands, 3);
  fibers.setAttribute('position', fiberPos);
  const radialNormals = new THREE.Float32BufferAttribute(strands, 3);
  for (let i = 0; i < radialNormals.count; i++) {
    const n = new THREE.Vector3().fromBufferAttribute(radialNormals, i).normalize();
    radialNormals.setXYZ(i, n.x, n.y, n.z);
  }
  fibers.setAttribute('normal', radialNormals);
  function tiePoint(u: number, height: number) {
    const f = getPathFrame(u);
    const tree = pineSpecs.find(row => row[0] === u)!;
    return f.pos.addScaledVector(f.right, tree[1]).setY(height);
  }
  for (const [i, span] of pomSpans.entries()) {
    const start = tiePoint(span.a, span.h);
    const end = tiePoint(span.b, span.h + span.rise);
    const garland = new THREE.Group();
    garland.position.lerpVectors(start, end, 0.5);
    start.sub(garland.position);
    end.sub(garland.position);
    const batch = new GeometryBatch();
    const pts: THREE.Vector3[] = [];
    const count = Math.round(start.distanceTo(end) / 0.54);
    for (let k = 0; k <= count; k++) {
      const t = k / count;
      const p = new THREE.Vector3().lerpVectors(start, end, t);
      p.y -= Math.sin(t * Math.PI) * span.sag;
      pts.push(p);
      if (k === 0 || k === count) continue;
      const r = 0.162 + 0.011 * Math.cos(k * 1.1);
      const m = composeMatrix(p.x, p.y, p.z, k * 1.6, i * 0.6, k * 0.58, r, r, r);
      const color = pomColors[(k + i) % 4];
      batch.add(pom, m, color);
      batch.add(fibers, m, color);
    }
    const cord = new THREE.CatmullRomCurve3(pts);
    garland.add(new THREE.Mesh(new THREE.TubeGeometry(cord, 22, 0.014, 5), pomStrandMat));
    const yarn = new THREE.Mesh(batch.finish(), pomGroupMat);
    yarn.castShadow = true;
    garland.add(yarn);
    scene.add(garland);
    swayingItems.push({ mesh: garland, baseY: garland.position.y, phase: i * 1.1, amp: 0.008 });
  }
  pom.dispose();
  fibers.dispose();

  // =========================================================================
  // 6. ACT 3 INTERACTIVE WISH VIGNETTE #6: Pearl Garland & Clothespin Polaroid on Low Pink Pine Bough
  //    Right side at u = 0.735 (`珍珠彩松低枝小木夹贺卡` — foreshadowing the Giant Wishing Tree!)
  // =========================================================================
  {
    const u = 0.735;
    const f = getPathFrame(u);
    const bx = f.pos.x + f.right.x * 1.18;
    const bz = f.pos.z + f.right.z * 1.18;
    const by = getGroundHeight(bx, bz) + 1.58;


    // Delicate golden pearl cord draped between the pink pine's lower branches
    const cordStart = new THREE.Vector3(bx + f.right.x * 0.45 - f.tangent.x * 0.45, by + 0.24, bz + f.right.z * 0.45 - f.tangent.z * 0.45);
    const cordMid = new THREE.Vector3(bx, by + 0.06, bz);
    const cordEnd = new THREE.Vector3(bx + f.right.x * 0.5 + f.tangent.x * 0.48, by + 0.28, bz + f.right.z * 0.5 + f.tangent.z * 0.48);
    const cordCurve = new THREE.CatmullRomCurve3([cordStart, cordMid, cordEnd]);
    const cordMesh = new THREE.Mesh(
      new THREE.TubeGeometry(cordCurve, 12, 0.014, 5, false),
      pomStrandMat
    );
    scene.add(cordMesh);

    for (let k = 1; k <= 5; k++) {
      const pt = cordCurve.getPointAt(k / 6);
      pearls.add(composeMatrix(pt.x, pt.y, pt.z, 0, 0, 0, 0.065, 0.065, 0.065), '#fff7f1');
    }


  }

  const pearlGeo = new THREE.SphereGeometry(1, 9, 7);
  const pearlInstanced = pearls.build(pearlGeo, pearlMaterial, false, false);
  scene.add(pearlInstanced);

  return {
    vignettes,
    pearlInstanced,
    swayingItems,
  };
}

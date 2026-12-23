import { VIGNETTE_SPOTS } from '../data/defaultWishes';
import type { PineBatches } from './glazedPines';
import * as THREE from 'three';
import { GeometryBatch, InstanceCollector, createBeveledBox } from './sculptKit';
import { getGroundHeight, getPathFrame } from './splinePath';
import type { HaloPointInput } from './dreamMaterials';
import {
  addFeltSnowman,
  addSnowHoodedPine,
  composeMatrix,
  createInteractivePolaroidNode,
} from './propsAndCharacters';

export interface AnimatedCableCar {
  mesh: THREE.Group;
  start: THREE.Vector3;
  end: THREE.Vector3;
  sag: number;
  speed: number;
  phase: number;
}

export interface SmokePuff {
  mesh: THREE.Mesh;
  origin: THREE.Vector3;
  phase: number;
}

export interface VignetteAnchor {
  id: string;
  u: number;
  starPerch: THREE.Vector3;
  cardCenter: THREE.Vector3;
  clickableObject: THREE.Object3D;
}

export interface Act1BuildResult {
  cableCars: AnimatedCableCar[];
  smokePuffs: SmokePuff[];
  vignettes: VignetteAnchor[];
  cobbleInstanced: THREE.InstancedMesh;
}

// Smooth, cupped petals with a narrow root and a softly folded outer lip.
function flowerSurface(leaf: boolean) {
  const geo = new THREE.SphereGeometry(1, 24, 16);
  const pos = geo.attributes.position;
  const colors = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const t = (x + 1) / 2;
    const fold = Math.exp(-y*y*48);
    if (leaf) {
      pos.setXYZ(i, x, y*(1-.43*x*x), z*.58 + .29*fold + .65*x*x);
    } else {
      pos.setXYZ(i, x - .028*fold*t**6, y*(.82+.32*t),
        z*1.06 + .69*t*t + .33*y*y - .07*fold*t);
    }
    const shade = .74 + .36*t + (leaf ? .14*fold : .06*y*y);
    colors.push(shade,shade,shade);
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  return geo;
}
const closePetal = flowerSurface(false);
const closeLeaf = flowerSurface(true);
const pollen = new THREE.SphereGeometry(1, 20, 14);

const brick = createBeveledBox(1, 1, 1, 0.13, 2);
const round = new THREE.SphereGeometry(1, 10, 6);
const petal = new THREE.SphereGeometry(1, 6, 4);
const pin = new THREE.CylinderGeometry(1, 1, 1, 8);
const board = new THREE.BoxGeometry();
const snow = '#fffafd';
const timber = '#c48e74';
const ginger = '#d7a17b';
const iron = '#916b67';

function model(batch: GeometryBatch, frame: THREE.Matrix4) {
  return (shape: THREE.BufferGeometry, color: string, x = 0, y = 0, z = 0,
    sx = 1, sy = 1, sz = 1, rz = 0, rx = 0, ry = 0) => {
    const local = composeMatrix(x, y, z, rx, ry, rz, sx, sy, sz);
    batch.add(shape, local.premultiply(frame), color, 0.12);
  };
}

// Drape a rounded slab over the curved rafters. Reuse the rim vertices on
// the underside so the normals roll over the eaves in one continuous surface.
function blanket(span: number, depth: number, loft: number, height: (x: number) => number) {
  const cols = span > 2 ? 32 : span > 1.5 ? 24 : span > 0.5 ? 16 : 14;
  const rows = depth > 2 ? 26 : 12;
  const vertices: number[] = [];
  const indices: number[] = [];
  const tint: number[] = [];
  const rounded = (i: number, n: number, extent: number) => {
    const lip = Math.min(extent * 0.46, loft * 1.12);
    const end = Math.min(i, n - i);
    const t = Math.max(0, 1 - end / 4) * Math.PI / 2;
    const mid = (extent - lip) * THREE.MathUtils.clamp((2 * i - n) / (n - 8), -1, 1);
    return { p: mid + Math.sign(mid) * lip * Math.sin(t), h: Math.cos(t) };
  };
  for (const top of [true, false]) {
    const grid: number[] = [];
    for (let j = 0; j <= rows; j++) {
      const v = rounded(j, rows, depth * 0.5);
      for (let i = 0; i <= cols; i++) {
        const u = rounded(i, cols, span);
        const edge = i === 0 || i === cols || j === 0 || j === rows;
        const index = j * (cols + 1) + i;
        if (!top && edge) {
          grid.push(index);
        } else {
          const side = (u.p / span) ** 4;
          const front = (2 * v.p / depth) ** 4;
          const wave = Math.sin(v.p * 5.5 + 0.9) + 0.4 * Math.sin(v.p * 9.1);
          const ripple = Math.sin(u.p * 5.2 - 0.72) + 0.45 * Math.cos(u.p * 9.6);
          const radius = Math.min(loft * 1.25, span * 0.47, depth * 0.27);
          const sx = Math.max(0, 1 - (span - Math.abs(u.p)) / radius);
          const sz = Math.max(0, 1 - (depth * 0.5 - Math.abs(v.p)) / radius);
          const x = u.p - Math.sign(u.p) * sx * radius * (1 - Math.sqrt(1 - sz * sz * 0.5))
            + Math.sign(u.p) * 0.067 * wave * loft * side;
          const z = v.p - Math.sign(v.p) * sz * radius * (1 - Math.sqrt(1 - sx * sx * 0.5))
            + front * ripple * loft * 0.16;
          const droop = (wave * 0.215 - 0.195) * side + (ripple * 0.18 - 0.18) * front;
          const thickness = u.h * v.h * (1.03 + 0.11 * Math.sin(x * 4 + z * 3));
          const y = height(x) + loft * (droop + (top ? 1.14 : -0.87) * thickness);
          grid.push(vertices.length / 3);
          vertices.push(x, y, z);
          const shade = edge ? 0.93 : top ? 1 : 0.79;
          tint.push(shade, shade, shade);
        }
        if (i && j) {
          const a = grid[index - cols - 2], b = grid[index - cols - 1];
          const c = grid[index - 1], d = grid[index];
          if (top) indices.push(a, c, b, b, c, d);
          else indices.push(a, b, c, b, d, c);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// An arched opening shared by the glazed windows, door and timber reveals.
function arch(width: number, height: number, depth: number) {
  const r = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-r, 0);
  shape.lineTo(r, 0);
  shape.lineTo(r, height - r);
  shape.absarc(0, height - r, r, 0, Math.PI);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: false, curveSegments: 8,
  });
}

interface Cottage {
  u: number;
  side: number;
  inset: number;
  angle: number;
  width: number;
  height: number;
  wall: string;
  trim: string;
  door: string;
  roof: 'gable' | 'round' | 'alpine';
  attic: 'shutters' | 'porthole' | 'clock' | 'twins' | 'balcony' | 'arch';
  porch: 'hood' | 'awning' | 'ledge';
  accent: string;
  snowman?: boolean;
}

function addCottage(
  feltBatch: GeometryBatch,
  snowBatch: GeometryBatch,
  glowBatch: GeometryBatch,
  bulbs: HaloPointInput[],
  chimneyTops: THREE.Vector3[],
  flowers: GeometryBatch,
  spec: Cottage
) {
  // Local +Z points out through the front door. Anchor to the threshold
  // instead of the centre of the building, where the snowbank is higher.
  const f = getPathFrame(spec.u);
  const front = f.pos.clone().addScaledVector(f.right, spec.side * spec.inset);
  const yaw = Math.atan2(-f.tangent.x, -f.tangent.z) - spec.side * spec.angle;
  const base = composeMatrix(front.x, getGroundHeight(front.x, front.z) - 0.03, front.z, 0, yaw);
  const solid = model(feltBatch, base);
  const frost = model(snowBatch, base);
  const world = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(base);
  const { width, height, wall, trim, door, roof, attic, porch, accent } = spec;
  const depth = 3.45;
  const span = width * 0.5 + 0.29;
  // Keep the same profile for the wall, rafters and snow, including the
  // shallow barrel roofs on the wider houses.
  const roofLine = (x: number) => {
    const t = Math.min(1, Math.abs(x) / span);
    if (roof === 'round') return height - (height - 3.03) * (0.58 * t ** 2 + 0.42 * t ** 4);
    const tip = roof === 'alpine' ? 0.085 : 0.18;
    const slope = (Math.hypot(1, tip) - Math.hypot(t, tip)) / (Math.hypot(1, tip) - tip);
    return 3.03 + (height - 3.03) * slope ** (roof === 'alpine' ? 0.91 : 1.13);
  };

  // Curve the upper wall directly to the rafters. Soft baked occlusion under
  // the overhang and around the jambs keeps the plaster from looking flat.
  const plaster = new THREE.BoxGeometry(width, 1, depth, 20, 18, 4);
  const pos = plaster.attributes.position;
  const tint: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i) - depth / 2;
    const y = (pos.getY(i) + 0.5) * (roofLine(x) + 0.35) - 0.35;
    const edge = Math.max(0, Math.abs(x) * 2 / width - 0.9);
    const glow = Math.exp(-x * x * 1.5 - (y - 4.05) ** 2 / 0.85);
    const cavity = Math.exp(-((y - 2.5) ** 2) * 4 - x * x * 0.85);
    const shade = 1 - 0.29 * Math.exp((y - roofLine(x)) * 2.7) - 0.19 * cavity -
      0.31 * Math.exp(-Math.max(y, 0) * 2.2) - edge * 0.6;
    tint.push(shade + 0.18 * glow, shade + 0.075 * glow, shade);
    pos.setXYZ(i, x, y, z - edge ** 2 * 5);
  }
  plaster.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  plaster.computeVertexNormals();
  solid(plaster, wall);
  solid(blanket(span, depth + 0.6, 0.16, roofLine), timber, 0, 0, -depth / 2 + 0.05);
  const snowLine = (x: number) => roofLine(x * 0.951) + 0.08 * Math.sin(x * 3.8);
  frost(blanket(span + 0.19, depth + 1.26, 0.434, snowLine), snow, 0, 0.36, -depth / 2 + 0.065);

  const archedGlass = (x: number, y: number, z: number, w: number, h: number, frame = base) => {
    const solid = model(feltBatch, frame);
    const lit = model(glowBatch, frame);
    const bar = Math.min(0.055, w * 0.11);
    solid(arch(w + bar * 3, h + bar * 3, 0.075), timber, x, y - bar * 1.5, z);
    solid(arch(w + bar * 1.2, h + bar * 1.2, 0.04), ginger, x, y - bar * 0.6, z + 0.06);
    lit(arch(w, h, 0.035), '#ffba60', x, y, z + 0.068);
    solid(brick, ginger, x, y + h / 2, z + 0.12, bar, h + bar, 0.075);
    solid(brick, ginger, x, y + h * 0.52, z + 0.12, w + bar, bar, 0.075);
    for (const side of [-1, 1]) {
      bulbs.push({ pos: new THREE.Vector3(x + side * w * 0.21, y + h * 0.25, z + 0.135).applyMatrix4(frame), color: '#ffac56', size: w * 1.7 });
    }
  };

  const masonry = (x: number, y: number, r: number, bottom: number, thickness: number) => {
    const count = r < 0.5 ? 7 : 9;
    for (let i = 0; i < count; i++) {
      const a = (i + 0.5) * Math.PI / count;
      solid(brick, i % 3 === 1 ? '#f2ceb2' : trim, x + r * Math.cos(a), y + r * Math.sin(a),
        0.075, r * 3.3 / count, thickness, 0.18, a - Math.PI / 2);
    }
    const rows = Math.max(2, Math.round((y - bottom) / 0.28));
    const step = (y - bottom) / rows;
    for (const s of [-1, 1]) {
      for (let i = 0; i < rows; i++) {
        solid(brick, i % 3 === 1 ? '#ffe0b6' : trim, x + s * r, bottom + (i + 0.5) * step,
          0.075, thickness, step * 1.05, 0.18);
      }
    }
  };

  const window = (x: number, y: number, w: number, h: number, stone: boolean) => {
    archedGlass(x, y, -0.012, w, h);
    if (stone) masonry(x, y + h - w / 2, w / 2 + 0.115, y, 0.16);
    solid(brick, ginger, x, y - 0.05, 0.12, w + 0.38, 0.17, 0.32);
    frost(round, snow, x, y + 0.045, 0.18, w * 0.64, 0.094, 0.14);
    frost(round, snow, x + w * 0.27, y + 0.036, 0.22, w * 0.32, 0.115, 0.095);
  };
  const lit = model(glowBatch, base);
  if (attic === 'porthole' || attic === 'clock') {
    const isClock = attic === 'clock';
    const y = isClock ? 3.89 : 3.74;
    const r = isClock ? 0.54 : 0.51;
    const disc = new THREE.CylinderGeometry(1, 1, 1, 32);
    solid(disc, timber, 0, y, 0.055, r + 0.13, 0.15, r + 0.13, 0, Math.PI / 2);
    solid(new THREE.TorusGeometry(r + 0.048, 0.073, 8, 32), accent, 0, y, 0.13);
    if (isClock) {
      solid(disc, '#ffedc3', 0, y, 0.134, r, 0.03, r, 0, Math.PI / 2);
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6;
        solid(brick, timber, 0.41 * Math.sin(a), y + 0.41 * Math.cos(a), 0.16,
          0.045, i % 3 ? 0.06 : 0.115, 0.03, -a);
      }
      for (const [angle, length] of [[1.05, 0.25], [-1.05, 0.35]]) {
        solid(brick, iron, -Math.sin(angle) * length / 2, y + Math.cos(angle) * length / 2,
          0.19, 0.056, length, 0.045, angle);
      }
      solid(round, '#df9544', 0, y, 0.228, 0.065, 0.065, 0.04);
    } else {
      lit(disc, '#ffbc68', 0, y, 0.12, r, 0.04, r, 0, Math.PI / 2);
      for (const a of [0, Math.PI / 2]) {
        solid(brick, ginger, 0, y, 0.16, r * 2, 0.066, 0.07, a);
      }
      bulbs.push({ pos: world(0, y, 0.18), color: '#ffb357', size: 1.35 });
    }
    frost(round, snow, -0.07, y + r + 0.082, 0.14, 0.38, 0.096, 0.12, 0.11);
  } else if (attic === 'twins' || attic === 'balcony') {
    const balcony = attic === 'balcony';
    const sill = balcony ? 3.02 : 3.37;
    for (const side of [-1, 1]) {
      archedGlass(side * 0.38, sill, -0.012, 0.54, balcony ? 1.35 : 0.95);
    }
    solid(brick, timber, 0, sill - 0.08, 0.15, 1.87, 0.16, balcony ? 0.91 : 0.38);
    if (balcony) {
      for (let j = -4; j <= 4; j++) {
        solid(brick, j % 2 ? ginger : accent, j * 0.205, sill + 0.22, 0.51, 0.125, 0.54, 0.1);
      }
      solid(brick, timber, 0, sill + 0.49, 0.51, 1.88, 0.109, 0.17);
      for (const side of [-1, 1]) {
        solid(brick, timber, side * 0.825, sill + 0.49, 0.26, 0.14, 0.11, 0.54);
        frost(round, snow, side * 0.825, sill + 0.56, 0.27, 0.09, 0.077, 0.29);
      }
    }
    frost(round, snow, 0, sill + (balcony ? 0.57 : 0.015), balcony ? 0.51 : 0.22, 0.95, 0.1, 0.135);
  } else {
    window(0, 3.43, 0.69, Math.min(1.16, height - 4.33), attic === 'arch');
    if (attic === 'shutters') {
      for (const side of [-1, 1]) {
        const x = side * 0.603;
        solid(brick, accent, x, 3.88, 0.08, 0.32, 0.91, 0.109);
        for (const y of [3.61, 4.17]) solid(brick, door, x, y, 0.144, 0.32, 0.074, 0.055);
        frost(round, snow, x, 4.35, 0.107, 0.186, 0.068, 0.09);
      }
    }
  }
  // The return wall stays in the landscape frame long after the doorway
  // has moved off screen. Continue the lit bays and eaves around the corner.
  const sideWall = base.clone().multiply(composeMatrix(spec.side * width / 2, 0, -depth / 2, 0, spec.side * Math.PI / 2));
  const sideWood = model(feltBatch, sideWall);
  const sideSnow = model(snowBatch, sideWall);
  for (const s of [-1, 1]) {
    const x = s * 0.77;
    archedGlass(x, 0.98, -0.01, 0.69, 1.09, sideWall);
    sideWood(brick, timber, x, 0.92, 0.1, 1.08, 0.15, 0.28);
    sideSnow(round, snow, x, 1.012, 0.17, 0.47, 0.104, 0.15);
    sideWood(brick, ginger, s * 1.31, 2.27, 0.174, 0.1, 0.66, 0.115, 0, 0.61);
    for (let j = 0; j < 3; j++) {
      sideWood(brick, trim, s * (1.43 - (j % 2) * 0.12), 0.46 + 0.14 * j, 0.014, 0.28, 0.138, 0.084);
    }
  }
  const sideArc = (x: number) => 2.63 + 0.048 * Math.cos(3.7 * x);
  sideWood(blanket(1.82, 0.67, 0.091, sideArc), timber, 0, 0, 0.24);
  sideSnow(blanket(1.89, 0.84, 0.184, sideArc), snow, 0, 0.17, 0.27);
  for (const side of [-1, 1]) {
    const wx = side * width * 0.326;
    if (porch === 'awning') window(wx, 0.73, 0.76, 1.14, false);
    else window(wx, 0.86, 0.52, 0.93, porch === 'ledge');
    for (let j = 0; j < 4; j++) {
      const px = side * (width * 0.43 - (j % 2) * 0.13);
      solid(brick, j === 1 ? '#ebc9a4' : trim, px, 0.22 + j * 0.15, 0.004, 0.26, 0.15, 0.095, j * 0.02);
    }
    if (porch === 'hood') {
      solid(brick, timber, side * 0.56, 2.13, 0.12, 0.135, 0.63, 0.15, -side * 0.59);
      solid(brick, timber, side * 0.69, 2.18, 0.29, 0.105, 0.64, 0.12, 0, 0.72);
    }
    if (roof === 'alpine') {
      solid(brick, ginger, side * width * 0.38, 2.91, 0.054, width * 0.245, 0.16, 0.17);
      solid(brick, ginger, side * width * 0.345, 3.33, 0.052, 0.13, 0.96, 0.13, -side * 0.51);
    }
  }

  solid(arch(1.06, 1.93, 0.09), '#a16c59', 0, 0.15, -0.02);
  solid(arch(0.86, 1.8, 0.06), door, 0, 0.18, 0.04);
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.158;
    const h = 1.36 + Math.sqrt(0.43 ** 2 - x * x);
    solid(board, '#b88067', x, 0.19 + h / 2, 0.102, 0.012, h, 0.009);
  }
  masonry(0, 1.56, 0.61, 0.14, 0.21);
  if (attic === 'clock') {
    solid(brick, '#edb864', 0, 1.12, 0.13, 0.43, 0.135, 0.057);
    solid(brick, iron, 0, 1.12, 0.16, 0.32, 0.052, 0.02);
    solid(brick, '#fff2d2', 0, 1.55, 0.124, 0.48, 0.31, 0.039);
    for (const side of [-1, 1]) {
      solid(brick, ginger, 0.114 * side, 1.603, 0.152, 0.28, 0.027, 0.02, side * 0.59);
    }
    solid(round, door, 0, 1.51, 0.17, 0.052, 0.052, 0.022);
  } else {
    archedGlass(0, 1.27, 0.103, 0.35, 0.48);
  }
  solid(round, iron, 0.299, 0.95, 0.122, 0.049, 0.12, 0.025);
  solid(round, '#db9d50', 0.30, 0.99, 0.171, 0.051, 0.053, 0.053);
  for (const y of [0.47, 1.17]) {
    solid(brick, iron, -0.35, y, 0.127, 0.224, 0.075, 0.045);
    solid(round, '#eab979', -0.29, y, 0.15, 0.021, 0.021, 0.019);
  }
  solid(brick, '#d1bcb2', 0, 0.031, 0.37, 1.45, 0.157, 0.8);
  solid(brick, '#e0d0be', 0, 0.156, 0.22, 1.24, 0.15, 0.55);

  if (porch === 'ledge') {
    solid(brick, timber, 0, 2.39, 0.29, width + 0.12, 0.13, 0.82, 0, 0.13);
    frost(blanket(span - 0.12, 1, 0.17, x => 2.57 + 0.036 * Math.cos(x * 4)), snow, 0, 0, 0.32);
  } else if (porch === 'awning') {
    // Keep the scalloped lip out of the camera's path on the inside bend.
    const stripe = (width - 0.38) / 9;
    const reach = Math.min(0.94, spec.inset - 1.31);
    const pitch = Math.atan2(0.6, reach);
    for (let i = -4; i <= 4; i++) {
      const color = i % 2 ? '#fff1d8' : accent;
      const x = i * stripe;
      solid(brick, color, x, 2.48, reach / 2, stripe + 0.02, 0.09, Math.hypot(reach, 0.6) + 0.05, 0, pitch);
      solid(round, color, x, 2.169, reach, stripe * 0.51, 0.155, 0.058);
    }
    frost(round, snow, 0, 2.82, 0.09, width / 2 - 0.11, 0.138, 0.18);
  } else {
    const bow = (x: number) => 2.58 - 0.36 * x * x;
    solid(blanket(0.94, 1.08, 0.106, bow), timber, 0, 0, 0.42);
    frost(blanket(1.025, 1.26, 0.208, bow), snow, 0, 0.219, 0.44);
  }

  const chimX = spec.side * width * (roof === 'round' ? 0.29 : spec.u < .11 ? .06 : .24);
  const chimZ = -1.18;
  const top = height + 0.7;
  solid(brick, '#bc8975', chimX, top - 1.18, chimZ, 0.57, 2.25, 0.61);
  for (let k = 0; k < 9; k++) {
    const y = top - 0.18 * k;
    const offsets = k % 2 ? [-0.23, 0, 0.23] : [-0.158, 0.158];
    for (const offset of offsets) {
      const w = Math.abs(offset) > 0.2 ? 0.16 : 0.32;
      const color = k % 3 === 1 ? '#efc6b3' : '#deab97';
      solid(brick, color, chimX + offset, y, chimZ + 0.28, w, 0.18, 0.092);
      solid(brick, color, chimX + spec.side * 0.276, y, chimZ + offset, 0.092, 0.18, w);
    }
  }
  solid(brick, trim, chimX, top + 0.05, chimZ, 0.73, 0.15, 0.7);
  frost(blanket(0.425, 0.83, 0.138, () => 0), snow, chimX, top + 0.17, chimZ);
  frost(round, snow, chimX, top + 0.21, chimZ, 0.405, 0.17, 0.39);
  chimneyTops.push(world(chimX, top + 0.33, chimZ));

  // Snow-tipped clusters of five-petal felt primroses around each step.
  function primroses(frame: THREE.Matrix4, px: number) {
    const close = spec.side < 0 && spec.u < .21;
    const frost = model(snowBatch, frame);
    const seed = spec.u * 393 + px * 4 + spec.side;
    const colors = ['#ffafc8', '#fff9ec', '#dfbdf5', '#ffbea6'];
    const mirror = Math.sin(seed) > 0 ? 1 : -1;
    const count = 5;
    const foliage = model(flowers, frame);
    const foot = new THREE.Vector3(px,0,.55).applyMatrix4(frame);
    const baseY = Math.max(frame === sideWall ? .28 : .04, getGroundHeight(foot.x,foot.z)-foot.y);
    frost(pollen, snow, px, baseY+.04,.49,.42,.17,.27);
    for(let k=0;k<11;k++){
      const a=k*2.4+seed;
      foliage(closeLeaf,k%2?'#99bea3':'#a4cbb8',px+.29*Math.cos(a),baseY+.075,.54+.12*Math.sin(a),
        .155,.075,.047,1.57-.93*Math.cos(a),.25);
    }
    // Stagger the roots in depth, keeping the tallest blooms behind the low ones.
    for (let i = 0; i < count; i++) {
      const phase = seed + i * 2.39;
      const x = px + mirror * [-.105, .16, -.275, .01,.292][i] + .04 * Math.sin(phase);
      const z = [.62,.64,.74,.82,.77][i] + .034 * Math.cos(phase);
      const root = new THREE.Vector3(x, 0, z).applyMatrix4(frame);
      const y = Math.max(frame === sideWall ? .29 : .04, getGroundHeight(root.x, root.z) - root.y);
      const h = [.34,.305,.24,.155,.19][i] + .035 * Math.sin(phase * 2);
      const lean = .15 * Math.sin(phase);
      const size = [.64,.61,.49,.49,.41][i] + .055 * Math.cos(phase);
      const color = colors[(i + Math.floor(Math.abs(seed))) % colors.length];
      const stem = frame.clone().multiply(composeMatrix(x, y, z, 0, 0, lean));
      const sprout = model(flowers, stem);
      sprout(pin, '#8cb99a', 0, h/2 - .06, 0, .024, h + .12, .024);
      for (const sign of [-1, 1]) {
        sprout(close ? closeLeaf : round, sign > 0 ? '#accda0' : '#86b8a1', sign*.071, h*.16 + .02, -.045,
          .099, .047, .035, Math.PI/2 - sign*.83, .26);
      }
      frost(close ? pollen : round, snow, x, y - .026, z, .21, .09, .157);
      const face = stem.clone().multiply(composeMatrix(0,h,0,-.38 + .32*Math.cos(phase),
        .58*Math.sin(phase) + (frame === base ? spec.side*.42 : 0), phase, size,size,size));
      const bloom = model(flowers, face);
      for (let j = 0; j < 5; j++) {
        const a = j * Math.PI * .4 + .046*Math.sin(j*2+phase);
        const length = .128 + .008*Math.sin(phase+j*4);
        bloom(close ? closePetal : round, color, Math.cos(a)*.124, Math.sin(a)*.124, .016*Math.sin(phase+j*2.4), length, .106, .073, a, .17*Math.cos(phase+j), -.15*Math.sin(phase+j));

      }
      bloom(close ? pollen : round, '#ffce69', 0, 0, .084, .055, .055, .052);
    }
  }
  if (!spec.snowman) primroses(base, -width * 0.307);
  primroses(base, width * 0.307);
  primroses(sideWall, -spec.side * 0.91);
  sideSnow(round, snow, spec.side * 0.07, 0.01, 0.46, 1.67, 0.348, 1.009);
  sideSnow(round, snow, spec.side * 1.01, -0.052, 1.021, 1.256, 0.38, 0.877);
}

// Two merged meshes per car. The windows wrap around the ends of the
// cabin, so the car stays lit when viewed from directly underneath.
function createRedCableCarNode() {
  const body = new GeometryBatch();
  const glass = new GeometryBatch();
  const m = new THREE.Matrix4();
  const steel = '#998088';
  const red = '#eb686a';
  const solid = model(body, m);
  const lit = model(glass, m);
  const cabin = createBeveledBox(1.28, 0.96, 0.93, 0.24, 5);
  solid(cabin, red, 0, -0.95, 0);
  solid(createBeveledBox(1.31, 0.065, 0.95, 0.028), '#b1515d', 0, -1.061, 0);
  solid(createBeveledBox(1.318, 0.026, 0.956, 0.011), '#ebad7b', 0, -1.031, 0);
  solid(round, snow, 0, -0.48, 0, 0.635, 0.146, 0.464);
  solid(brick, steel, 0, -0.018, 0, 0.47, 0.08, 0.108);
  solid(pin, steel, 0.04, -0.225, 0, 0.037, 0.46, 0.037, 0.22);
  const pane = createBeveledBox(0.222, 0.403, 0.978, 0.067, 4);
  const windscreen = createBeveledBox(1.334, 0.40, 0.604, 0.073, 4);
  lit(windscreen, '#ffcd71', 0, -0.806, 0);
  for (const s of [-1, 1]) {
    solid(pin, steel, s * 0.15, 0.04, 0, 0.087, 0.14, 0.087, 0, Math.PI / 2);
    solid(pin, '#be9880', s * 0.15, 0.04, 0, 0.037, 0.147, 0.037, 0, Math.PI / 2);
    lit(pane, '#ffcb76', s * 0.138, -0.814, 0);
    lit(pane, '#ffe1a3', s * 0.411, -0.814, 0, 1, 1, 0.992);
    for (const side of [-1, 1]) {
      solid(brick, '#b95262', side * 0.274, -0.968, s * 0.466, 0.015, 0.692, 0.014);
      solid(round, '#be7c42', side * 0.451, -1.168, s * 0.454, 0.081, 0.08, 0.04);
      lit(round, '#fff7c4', side * 0.451, -1.168, s * 0.479, 0.051, 0.051, 0.026);
      solid(round, '#efa654', s * 0.615, -1.171, side * 0.227, 0.056, 0.093, 0.093);
      lit(round, '#fff4b7', s * 0.648, -1.171, side * 0.227, 0.041, 0.066, 0.066);
    }
  }
  const car = new THREE.Group();
  const cabinMesh = new THREE.Mesh(body.finish(), new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.45, metalness: 0.18,
  }));
  cabinMesh.castShadow = true;
  car.add(cabinMesh);
  car.add(new THREE.Mesh(glass.finish(), new THREE.MeshStandardMaterial({
    vertexColors: true, emissive: '#ffb551', emissiveIntensity: 2.45, roughness: 0.29,
  })));
  car.scale.setScalar(0.544);
  return car;
}

function buildSkyway(
  scene: THREE.Scene, feltBatch: GeometryBatch, glowBatch: GeometryBatch, bulbs: HaloPointInput[]
) {
  const template = createRedCableCarNode();
  const cars: AnimatedCableCar[] = [];
  const brass = '#c3997a';
  const lamp = model(glowBatch, new THREE.Matrix4());
  const hardware = model(feltBatch, new THREE.Matrix4());
  type Route = { left: number; right: number; phase: number; speed: number };
  function span(u: number, height: number, tilt: number, routes: Route[]) {
    const frame = getPathFrame(u);
    const point = (x: number) => new THREE.Vector3(
      frame.pos.x + x, height + tilt * x + 0.059 * x * x, frame.pos.z + (u < 0.1 ? 0.29 + 0.53 * x : 0.25 * x)
    );
    // Keep each car on its own section of a single sagging cable.
    for (const route of routes) {
      const start = point(route.left);
      const end = point(route.right);
      const sag = (start.y + end.y) / 2 - point((route.left + route.right) / 2).y;
      const mesh = template.clone();
      scene.add(mesh);
      cars.push({ mesh, start, end, sag, speed: route.speed, phase: route.phase });
    }
    const points = Array.from({ length: 29 }, (_, i) => point(i * 0.5 - 7));
    const wire = new THREE.CatmullRomCurve3(points);
    feltBatch.add(new THREE.TubeGeometry(wire, 46, 0.014, 5, false), undefined, brass);
    const festoon = points.map((p, i) => p.clone().add(new THREE.Vector3(0, i % 2 ? -0.07 : -0.012, 0.03)));
    feltBatch.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(festoon), 72, 0.0075, 4, false), undefined, '#d2a467');
    for (const p of festoon) {
      lamp(petal, '#ffe584', p.x, p.y, p.z, 0.032, 0.036, 0.032);
      bulbs.push({ pos: p, color: '#ffe1a1', size: 1.6 });
    }
    for (const p of [points[0], points[points.length - 1]]) {
      hardware(pin, timber, p.x, p.y / 2, p.z, 0.086, p.y + 0.21, 0.086);
      hardware(round, '#f1b470', p.x, p.y + 0.105, p.z, 0.106, 0.14, 0.106);
    }
  }
  span(0.079, 5.13, 0.17, [
    { left: -1.43, right: 0.01, phase: 0.32, speed: 0.031 },
    { left: 1.04, right: 1.64, phase: 0.92, speed: -0.034 },
  ]);
  span(0.163, 6.2, -0.15, [{ left: -1.74, right: 2.11, phase: 0.07, speed: 0.043 }]);
  span(0.228, 6.27, 0.04, [{ left: -2.45, right: 2.45, phase: 0.25, speed: -0.033 }]);
  return cars;
}

function addMailbox(
  scene: THREE.Scene,
  feltBatch: GeometryBatch,
  snowBatch: GeometryBatch,
  glowBatch: GeometryBatch,
  bulbs: HaloPointInput[]
): VignetteAnchor {
  // The viewing point lies about four metres before the mailbox.
  const u = VIGNETTE_SPOTS.find(spot => spot.id === 'alley-mailbox')!.u;
  const f = getPathFrame(u);
  const p = f.pos.clone().addScaledVector(f.right, -0.824);
  p.y = getGroundHeight(p.x, p.z) - .045;
  const yaw = 0.87;
  const base = composeMatrix(p.x, p.y, p.z, 0, yaw);
  const world = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(base);
  const wood = model(feltBatch, base);
  const frost = model(snowBatch, base);
  const light = model(glowBatch, base);

  frost(round, snow, -0.22, -0.09, -0.25, 0.83, 0.23, 0.7);
  wood(brick, timber, 0, 0.335, 0, 0.128, 0.745, 0.13);
  for (const s of [-1, 1]) {
    wood(brick, ginger, s * 0.09, 0.506, 0, 0.048, 0.287, 0.057, -s * 0.723);
    wood(brick, ginger, 0, 0.506, s * 0.105, 0.047, 0.31, 0.062, 0, s * 0.78);
  }
  wood(brick, '#cd997c', 0, 0.66, 0, 0.497, 0.063, 0.63);
  frost(brick, snow, 0, 0.69, 0, 0.482, 0.042, 0.642);
  wood(arch(0.398, 0.42, 0.345), '#d8b596', 0, 0.69, -0.27);
  wood(brick, '#ef7179', -0.204, 0.855, -0.089, 0.027, 0.13, 0.193);
  wood(brick, '#b85d68', -0.22, 0.86, -0.09, 0.012, 0.049, 0.164);
  const hood = (x: number) => 1.08 - 2.24 * x * x;
  wood(blanket(0.246, 0.568, 0.041, hood), timber, 0, 0, -0.012);
  frost(blanket(0.31, 0.681, 0.122, hood), snow, 0, 0.088, -0.005);
  light(brick, '#ffbd47', 0, 0.836, 0.165, 0.241, 0.24, 0.196);
  for (const s of [-1, 1]) {
    wood(brick, iron, 0, 0.837 + s * 0.125, 0.17, 0.304, 0.041, 0.232);
    for (const t of [-1, 1]) {
      wood(brick, '#b37d5e', s * 0.125, 0.839, 0.17 + t * 0.091, 0.027, 0.217, 0.028);
    }
  }
  bulbs.push({ pos: world(-0.056, 0.839, 0.274), color: '#ffd486', size: 2.2 });

  const group = new THREE.Group();
  group.position.copy(p);
  group.rotation.y = yaw;
  const letter = createInteractivePolaroidNode('pink', false, 1.37);
  letter.position.set(-0.38, 0.766, -0.022);
  letter.rotation.set(-0.15, -1.22, 0.13);
  group.add(letter);
  const hit = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 0.99, 0.79),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hit.position.y = 0.895;
  group.add(hit);
  group.userData = { vignetteId: 'alley-mailbox', wishIndex: 0 };
  scene.add(group);
  return {
    id: 'alley-mailbox', u, starPerch: world(0, 1.447, 0), cardCenter: letter.getWorldPosition(new THREE.Vector3()),
    clickableObject: group,
  };
}

export function buildAct1Alley(
  scene: THREE.Scene,
  feltBatch: GeometryBatch,
  snowBatch: GeometryBatch,
  glowBatch: GeometryBatch,
  feltMaterial: THREE.Material,
  bulbs: HaloPointInput[],
  pines: PineBatches,
  flowers: GeometryBatch
): Act1BuildResult {
  const chimneyTops: THREE.Vector3[] = [];
  let seed = 17;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const cobbles = new InstanceCollector();
  const cobble = createBeveledBox(0.37, 0.115, 0.298, 0.047, 3);
  const pos = cobble.attributes.position;
  const tint: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const shade = 0.82 + 2.8 * y;
    tint.push(shade, shade, shade);
    pos.setXYZ(i, x * (1 - z * 0.45), y + Math.sin(z * 25 + x * 37) * 0.003, z * (1 + x * 0.2));
  }
  cobble.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  cobble.computeVertexNormals();
  const stones = ['#dfcbbd', '#eedac4', '#cdbcb8', '#ebdfd9', '#dac6c1', '#f1e6dc'];
  const shelf = model(snowBatch, new THREE.Matrix4());
  for (let i = 0; i < 112; i++) {
    const u = i * 0.00236;
    const frame = getPathFrame(u);
    const yaw = Math.atan2(-frame.tangent.x, -frame.tangent.z);
    const width = 1.49 + 0.13 * Math.sin(i * 0.33);
    const columns = 4 + i % 2;
    for (let j = 0; j < columns; j++) {
      const lateral = ((j + 0.5) / columns - 0.5) * width + (rand() - 0.5) * 0.073;
      const p = frame.pos.clone().addScaledVector(frame.right, lateral).addScaledVector(frame.tangent, (rand() - 0.5) * 0.036);
      const y = getGroundHeight(p.x, p.z) - 0.026 - Math.pow(Math.abs(lateral), 3) * 0.06;
      cobbles.add(
        composeMatrix(p.x, y, p.z, (rand() - 0.5) * 0.066, yaw + (rand() - 0.5) * 0.33,
          (rand() - 0.5) * 0.071, width / columns * 2.69, 0.84 + rand() * 0.31, 0.89 + rand() * 0.13),
        stones[Math.floor(rand() * stones.length)]
      );
    }
    if (i % 2 === 0) {
      for (const side of [-1, 1]) {
        const dist = 1.445 + 0.15 * Math.sin(i * 0.42 + side) + rand() * 0.185;
        const p = frame.pos.clone().addScaledVector(frame.right, side * dist);
        const y = getGroundHeight(p.x, p.z);
        shelf(round, snow, p.x, y - 0.194, p.z, 0.846 + rand() * 0.25, 0.243 + rand() * 0.105, 0.733 + 0.53 * rand(), 0, 0, yaw);
        const lump = p.clone().addScaledVector(frame.right, -side * (0.42 + rand() * 0.21));
        shelf(round, snow, lump.x, y - 0.062, lump.z, 0.22 + rand() * 0.31, 0.11 + rand() * 0.102, 0.32 + rand() * 0.42, 0, 0, yaw);
      }
    }
  }
  const cobbleInstanced = cobbles.build(cobble, feltMaterial, false, true);
  scene.add(cobbleInstanced);

  const cottages: Cottage[] = [
    { u: 0.097, side: -1, inset: 2.44, angle: 1.21, width: 3.5, height: 5.81,
      roof: 'gable', attic: 'shutters', porch: 'hood', accent: '#a4d7c7', wall: '#ffebc8', trim: '#efae9c', door: '#81baa9' },
    { u: 0.086, side: 1, inset: 1.95, angle: 1.12, width: 3.4, height: 4.64,
      roof: 'round', attic: 'porthole', porch: 'awning', accent: '#f599a5', wall: '#ffd6cb', trim: '#eea897', door: '#d27c72' },
    { u: 0.146, side: -1, inset: 2.44, angle: 0.94, width: 3.52, height: 5.59,
      roof: 'alpine', attic: 'clock', porch: 'ledge', accent: '#f3c67d', wall: '#ffdfbc', trim: '#e9a292', door: '#df717a' },
    { u: 0.145, side: 1, inset: 2.20, angle: 1.01, width: 3.71, height: 5.6,
      roof: 'gable', attic: 'twins', porch: 'awning', accent: '#9fd4bc', wall: '#c3e8d7', trim: '#eeb29e', door: '#d39470' },
    { u: 0.199, side: -1, inset: 2.08, angle: 1.12, width: 3.36, height: 5.22,
      roof: 'gable', attic: 'arch', porch: 'hood', accent: '#f1c1aa', wall: '#ffe4d9', trim: '#f1c1aa', door: '#dda586' },
    { u: 0.199, side: 1, inset: 2.36, angle: 1.04, width: 3.92, height: 5.06,
      roof: 'round', attic: 'balcony', porch: 'ledge', accent: '#eb94a0', wall: '#ffd0df', trim: '#f2a5b7', door: '#d89b88', snowman: true },
    { u: 0.244, side: 1, inset: 2.15, angle: 1.1, width: 3.65, height: 5.71,
      roof: 'alpine', attic: 'shutters', porch: 'hood', accent: '#f09d93', wall: '#ffe6c1', trim: '#f2b5a7', door: '#d97f74' },
    { u: 0.248, side: -1, inset: 2.42, angle: 1.0, width: 3.64, height: 4.84,
      roof: 'round', attic: 'twins', porch: 'awning', accent: '#89c6cf', wall: '#c6e7ea', trim: '#f0be9d', door: '#d89970' },
  ];
  for (const c of cottages) addCottage(feltBatch, snowBatch, glowBatch, bulbs, chimneyTops, flowers, c);
  for (let i = 0; i < 9; i++) {
    const frame = getPathFrame(0.03 + i * 0.028);
    for (const side of [-1, 1]) {
      // Keep the entrance open. Only the distant hills have snowy evergreens.
      const dist = 9.1 + rand() * 1.6;
      const p = frame.pos.clone().addScaledVector(frame.right, side * dist);
      addSnowHoodedPine(pines.glaze, pines.snow, p.x, getGroundHeight(p.x, p.z) - 0.16,
        p.z, 1.16 + rand() * 0.76, i % 2 ? '#bbd1cb' : '#aec2ca', i * 1.5);
    }
  }

  const cableCars = buildSkyway(scene, feltBatch, glowBatch, bulbs);
  const smokePuffs: SmokePuff[] = [];
  const smokeGeo = new THREE.SphereGeometry(0.18, 10, 8);
  const smokeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying float density;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        density = max(0., dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float density;
      void main() {
        gl_FragColor = vec4(1.36, 1.14, 1.02, density * density * 0.52);
      }`,
  });
  for (const origin of chimneyTops) {
    for (let k = 0; k < 5; k++) {
      const mesh = new THREE.Mesh(smokeGeo, smokeMat);
      mesh.position.copy(origin);
      scene.add(mesh);
      smokePuffs.push({ mesh, origin, phase: k * 0.2 });
    }
  }

  const vignettes = [addMailbox(scene, feltBatch, snowBatch, glowBatch, bulbs)];

  {
    const u = 0.205;
    const f = getPathFrame(u);
    const sx = f.pos.x + f.right.x * 1.62;
    const sz = f.pos.z + f.right.z * 1.62;
    const sy = getGroundHeight(sx, sz);
    const lookAtX = f.pos.x - f.tangent.x * 2.2;
    const lookAtZ = f.pos.z - f.tangent.z * 2.2;
    const yaw = Math.atan2(lookAtX - sx, lookAtZ - sz);

    const smMatrix = composeMatrix(sx, sy, sz, 0, yaw, 0, 1, 1, 1);
    addFeltSnowman(feltBatch, snowBatch, smMatrix, {
      scarfColor: '#f592a1',
      hatColor: '#ffabb9',
      scale: 1.08,

    });
  }

  return {
    cableCars,
    smokePuffs,
    vignettes,
    cobbleInstanced,
  };
}

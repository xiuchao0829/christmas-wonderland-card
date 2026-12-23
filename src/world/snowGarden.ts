import * as THREE from 'three';
import { composeMatrix } from './propsAndCharacters';
import { GeometryBatch, InstanceCollector, ringSurface } from './sculptKit';

type Point = [number, number, number];

// The paths and closed leaf surfaces are shared by every stretch of snowbank.
function shoot(points: Point[], radius: number, segments: number) {
  const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  return new THREE.TubeGeometry(path, segments, radius, 6);
}

const bead = new THREE.SphereGeometry(1, 7, 5);
const leaf = ringSurface(8, 5, (a, t) => {
  const w = Math.sin(Math.PI * t) ** 0.74;
  return {
    x: 0.225 * Math.cos(a) * w,
    y: t,
    z: 0.077 * Math.sin(a) * w + 0.17 * t * t,
    shade: 0.63 + 0.51 * t + 0.13 * Math.abs(Math.sin(a)),
  };
}, '#ffffff', 'bottom-up');

// A crozier and its much younger companion with a pair of glass leaves.
const curl = shoot([
  [0, -0.08, 0], [0.014, 0.18, 0.02], [0.12, 0.38, 0.035],
  [0.158, 0.513, 0.03], [0.125, 0.6, 0.02], [0.053, 0.61, 0.01],
  [0.018, 0.565, 0.008], [0.034, 0.524, 0], [0.067, 0.528, 0],
], 0.017, 24);
const sprout = shoot([[-0.012, -0.065, 0], [-0.055, 0.15, -0.04], [-0.136, 0.263, -0.03]], 0.015, 6);

const twig = shoot([
  [0, -0.07, 0], [-0.047, 0.134, 0.026], [0.026, 0.329, 0], [0.103, 0.455, -0.018],
], 0.016, 9);
const fork = shoot([[-0.038, 0.18, 0.02], [-0.097, 0.283, 0.058], [-0.192, 0.329, 0.064]], 0.012, 5);
const fruit: Point[] = [[0.103, 0.455, -0.018], [-0.192, 0.329, 0.064], [0.026, 0.329, 0]];

const arch = shoot([
  [0, -0.08, 0], [-0.032, 0.22, 0.018], [0.015, 0.486, -0.004],
  [0.102, 0.569, -0.015], [0.174, 0.55, -0.005], [0.197, 0.489, 0],
], 0.014, 13);
const petal = ringSurface(8, 6, (a, t) => {
  const w = Math.sin(Math.PI * t) ** 0.6;
  return {
    x: 0.075 * w * Math.cos(a),
    y: t * 0.18,
    z: 0.015 * w * Math.sin(a) + 0.075 * t + 0.022 * w + 0.035 * t ** 5,
    shade: 0.74 + 0.62 * t,
  };
}, '#ffffff', 'bottom-up');

export function addSnowPlant(
  felt: GeometryBatch,
  snow: GeometryBatch,
  glow: GeometryBatch,
  crystal: InstanceCollector,
  frame: THREE.Matrix4,
  species: 'fern' | 'berry' | 'bell',
  seed: number
) {
  const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
    composeMatrix(x, y, z, rx, ry, rz, sx, sy, sz).premultiply(frame);
  const sway = Math.sin(seed * 3.17);
  const mint = sway > 0 ? '#99cbb4' : '#a7d5d6';

  // Turn each fan independently so the low leaves spread in depth as well.
  const blades = species === 'bell' ? 5 : 3;
  for (let i = 0; i < blades; i++) {
    const yaw = i * 2.4 + seed;
    const length = (species === 'bell' ? 0.31 : 0.19) + 0.047 * Math.sin(yaw * 3);
    const lean = 0.72 + 0.33 * Math.cos(yaw + seed);
    felt.add(leaf, at(0, -0.024, 0, 0, yaw, lean, length, length, length), i % 2 ? mint : '#83bcab');
  }

  if (species === 'fern') {
    felt.add(curl, frame, '#a1d4c6', 0.24);
    felt.add(sprout, frame, mint);
    crystal.add(at(0.067, 0.528, 0, 0, 0, 0, 0.033, 0.035, 0.033), '#d9faff');
    for (const sign of [-1, 1]) {
      crystal.add(at(-0.136 + sign * 0.068, 0.299, -0.03 + sign * 0.016, 0, -0.23,
        sign * (0.44 + 0.14 * sway), 0.091, 0.042, 0.06), '#b4edcf');
    }
    snow.add(bead, at(0.09, 0.619, 0.016, 0, 0, -0.16, 0.052, 0.019, 0.022), '#faffff');
  } else if (species === 'berry') {
    felt.add(twig, frame, '#929364');
    felt.add(fork, frame, '#929364');
    felt.add(leaf, at(0.024, 0.326, 0, 0, 0.18, -1.23, 0.213, 0.213, 0.213), mint);
    felt.add(leaf, at(-0.1, 0.282, 0.057, 0, -0.6, 0.32, 0.163, 0.163, 0.163), mint);
    fruit.forEach(([x, y, z], i) => {
      const r = 0.067 + 0.012 * Math.cos(seed + i * 2.4);
      felt.add(bead, at(x, y, z, 0, 0, 0, r, r * 1.08, r), i === 1 ? '#ed8395' : '#f88c9a', 0.31);
      if (i !== 2) {
        snow.add(bead, at(x, y + 0.87 * r, z, 0, 0, 0.19, 0.81 * r, 0.34 * r, 0.73 * r), '#fff6fb');
      }
    });
  } else {
    felt.add(arch, frame, mint, 0.21);
    const head = at(0.197, 0.489, 0, Math.PI + 0.2 * sway, 0, -0.17);
    for (let i = 0; i < 5; i++) {
      const pose = composeMatrix(0, 0, 0, 0, seed + i * Math.PI * 0.4, 0).premultiply(head);
      felt.add(petal, pose, i % 2 ? '#fff0d9' : (sway < 0 ? '#ffadc3' : '#dbb4ee'));
    }
    felt.add(bead, at(0.197, 0.486, 0, 0, 0, 0, 0.04, 0.033, 0.04), mint);
    glow.add(bead, composeMatrix(0, 0.138, 0, 0, 0, 0, 0.029, 0.045, 0.029).premultiply(head), '#ffdb92');
    crystal.add(composeMatrix(0, 0.204, 0, 0, 0, 0, 0.025, 0.033, 0.025).premultiply(head), '#ffedb8');
  }
}

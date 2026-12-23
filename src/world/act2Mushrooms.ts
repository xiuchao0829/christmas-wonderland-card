import type { PineBatches } from './glazedPines';
import * as THREE from 'three';
import { addSnowPlant } from './snowGarden';
import { addDistantPine } from './distantGroves';
import { GeometryBatch, InstanceCollector, ringSurface } from './sculptKit';
import { getGroundHeight, getPathFrame } from './splinePath';
import type { HaloPointInput } from './dreamMaterials';
import {
  addLanternElf,
  composeMatrix,
  createInteractivePolaroidNode,
} from './propsAndCharacters';
import type { VignetteAnchor } from './act1Alley';

export interface Act2BuildResult {
  caps: GeometryBatch;
  centres: THREE.Vector3[];
  vignettes: VignetteAnchor[];
  rippleCenter: THREE.Vector3;
  dropletInstanced: THREE.InstancedMesh;
}

const tau = 2 * Math.PI;
const blush = '#f594b0', lilac = '#c5a1db', mint = '#8fd5c5', peach = '#ffa286';
// Wild caps share the canopy's material and radial gills. The profile
// defines the vertical section from the crown to the rolled edge.
const wildCaps = {
  bonnet: { radius: .35, height: .49, depth: .91, stem: .28, lobes: 7, scallop: .024 },
  bell:   { radius: .288, height: .68, depth: 1.08, stem: .226, lobes: 6, scallop: .17 },
  fan:    { radius: .39, height: .43, depth: .42, stem: .19, lobes: 8, scallop: .12 },
  bun:    { radius: .28, height: .22, depth: .86, stem: .39, lobes: 7, scallop: .013 },
};
type WildCap = keyof typeof wildCaps;
// Cupped teardrops, widest below the shoulder of the blossom.
const blossomPetal = ringSurface(10, 9, (a, t) => {
  const w = Math.sin(Math.PI * t) ** .65;
  return {
    x: .49*t + .115*w + .057*Math.cos(a)*w,
    y: -.39*t*t - .055*t + .046*Math.cos(a)*w,
    z: .17*Math.sin(a)*w*(.85 + .32*t),
    shade: .72 + .68*t,
  };
});
const smallSphere = new THREE.SphereGeometry(1, 7, 5);

interface Grove {
  felt: GeometryBatch;
  mushroom: GeometryBatch;
  caps: GeometryBatch;
  centres: THREE.Vector3[];
  snow: GeometryBatch;
  gills: GeometryBatch;
  drops: InstanceCollector;
  dew: InstanceCollector;
  lights: HaloPointInput[];
}

function place(batch: GeometryBatch, geo: THREE.BufferGeometry, matrix: THREE.Matrix4) {
  batch.add(geo, matrix);
  geo.dispose();
}

function placeCap(grove: Grove, geo: THREE.BufferGeometry, matrix: THREE.Matrix4) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const angle = tau * uv.getX(i), t = uv.getY(i);
    uv.setXY(i, Math.cos(angle) * t, Math.sin(angle) * t);
  }
  place(grove.caps, geo, matrix);
}

// A local +X axis points towards the stream on both banks.
function bankFrame(u: number, side: number, offset: number) {
  const f = getPathFrame(u);
  const p = f.pos.addScaledVector(f.right, side * offset);
  const yaw = Math.atan2(f.right.z * side, -f.right.x * side);
  return composeMatrix(p.x, getGroundHeight(p.x, p.z), p.z, 0, yaw, 0);
}

function addParasol(
  grove: Grove, matrix: THREE.Matrix4, radius: number, height: number, bend: number,
  pigment: string, seed: number, shape?: WildCap
) {
  const { mushroom, snow, dew, gills, lights } = grove;
  const wild = shape && wildCaps[shape];
  const large = !wild;
  const lobes = wild?.lobes ?? (pigment === mint ? 6 : 8);
  const columns = lobes * (large ? 9 : 5);
  const depth = radius * (wild?.depth ?? (pigment === mint ? 0.61 : 0.73));
  const wave = (a: number) => 0.5 + 0.5 * Math.cos(a * lobes + seed);
  const scallop = wild?.scallop ?? (pigment === mint ? 0.19 : 0.051);
  const profile = (t: number) => {
    switch (shape) {
      case 'bonnet': return Math.sin(t * 1.97) * (.85 + .19 * t);
      case 'bell': return .82 * Math.sin(t * 2.13) + .29 * t ** 3;
      case 'fan': return Math.sin(t * 1.52);
      case 'bun': return Math.sin(t * 2.19);
      default: return Math.sin(t * 1.78);
    }
  };
  // Two opposed curves meet the cap with a vertical tangent, keeping the
  // luminous funnel joined to the stalk as it sweeps back over the path.
  const sway = large ? (pigment === mint ? 0.36 : 0.27) * radius : radius * .09;
  const stemX = (t: number) => bend * t * t * (3 - 2 * t) - sway * Math.sin(tau * t) * Math.sin(Math.PI * t);
  const stemZ = (t: number) => radius * Math.sin(Math.PI * t) * Math.sin(seed) * 0.15;
  const stem = ringSurface(large ? 22 : 12, large ? 20 : 7, (a, t) => {
    const r = wild
      ? radius * wild.stem * (.82 + .56 * (1 - t) ** 2 + .16 * t ** 6)
      : radius * (0.147 + 0.183 * (1 - t) ** 4 + 0.02 * t ** 7 + 0.006 * Math.cos(11 * a));
    return {
      x: stemX(t) + Math.cos(a) * r, z: stemZ(t) + Math.sin(a) * r,
      y: wild ? -.08 + t * (height + .08 + radius * .08) : -0.15 + t * (height + 0.24),
      shade: wild ? .75 + .95 * t ** 2 : 0.68 + t * 0.22 + 0.85 * t ** 8 + 0.05 * Math.sin(a * 7 + t),
    };
  }, pigment === mint ? '#d3eee0' : '#ffe2c9');
  place(mushroom, stem, matrix);

  const tilt = wild ? -.56 * Math.atan2(bend, height) + .12 * Math.sin(seed) : -.1;
  const cap = matrix.clone().multiply(composeMatrix(bend, height, 0, 0.08 * Math.sin(seed), 0, tilt));
  // The rolled lower edge meets the underside precisely. Scallops deepen towards the rim.
  const rimDepth = (a: number) => radius * (0.035 + scallop * wave(a));
  const rimRadius = (a: number) => radius * (0.96 + 0.07 * wave(a) + 0.02 * Math.cos(a * 3));
  const crown = (a: number, t: number) => {
    const rise = shape === 'bonnet' ? 1 - t ** 1.85 : Math.cos(t * Math.PI * 0.5);
    const curl = shape === 'fan' ? .22 * Math.sin(tau * t) : 0;
    return (rise + curl) * depth - rimDepth(a) * t ** 3;
  };
  const dome = ringSurface(columns, large ? 12 : 8, (a, t) => {
    const r = profile(t) * rimRadius(a);
    const y = crown(a, t);
    return { x: Math.cos(a) * r, z: Math.sin(a) * r, y, shade: 0.8 + 0.24 * wave(a) + 0.15 * (1 - t) };
  }, pigment);
  // A soft colour change through the fleshy lip, strongest on the little caps.
  const tint = new THREE.Color(pigment === mint ? '#def6cd' : pigment === lilac ? '#ffc3ce' : '#ffcf88');
  const colors = dome.attributes.color;
  for (let i = 0; i < colors.count; i++) {
    const t = dome.attributes.uv.getY(i);
    const k = THREE.MathUtils.smoothstep(t, .42, 1) * (wild ? .64 : .24);
    colors.setXYZ(i, colors.getX(i)*(1-k)+tint.r*k, colors.getY(i)*(1-k)+tint.g*k, colors.getZ(i)*(1-k)+tint.b*k);
  }
  placeCap(grove, dome, cap);
  if (large) {
    grove.centres.push(new THREE.Vector3(radius * .68, -radius * .49, .06).applyMatrix4(cap));
  }

  // Alternating warm and dark ridges are baked into one emissive mesh.
  // Three columns per fluting avoid sampling only the zero crossings of the rib pattern.
  const fins = ringSurface(large ? 108 : 30, large ? 7 : 4, (a, t) => {
    const ridge = 0.5 + 0.5 * Math.cos(a * (large ? 36 : 10));
    const r = THREE.MathUtils.lerp(0.06 * radius, rimRadius(a) * profile(1), t);
    // Turn the gills downward into a bright funnel around the stem.
    const y = radius * (0.09 * (1 - t) - 0.41 * (1 - t) ** 8) - rimDepth(a) * t
      - ridge * Math.sin(Math.PI * t) * radius * 0.053;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r, y };
  });
  const uv = fins.attributes.uv;
  const color = fins.attributes.color;
  const rim = new THREE.Color(pigment);
  const inner = new THREE.Color(pigment === mint ? '#ffefaf' : '#ffd49a');
  const hue = new THREE.Color();
  for (let i = 0; i < color.count; i++) {
    const t = uv.getY(i);
    const ridge = Math.cos(uv.getX(i) * tau * (large ? 36 : 10));
    const light = 0.82 + 2.7 * (1 - t) ** 3 + 0.44 * ridge * Math.sin(Math.PI * t);
    hue.copy(inner).lerp(rim, .78 * t ** 1.36);
    color.setXYZ(i, light * hue.r, light * hue.g, light * hue.b);
  }
  place(gills, fins, cap);

  if (large) {
    const skirt = ringSurface(44, 5, (a, t) => {
      const y = height - radius * (0.115 + t * (0.37 + 0.034 * Math.sin(11 * a)));
      const along = (y + 0.15) / (height + 0.24);
      const r = radius * (0.152 + t * t * (0.098 + 0.023 * Math.cos(11 * a)));
      return {
        x: stemX(along) + Math.cos(a) * r, y, z: stemZ(along) + Math.sin(a) * r,
        shade: 1.46 - 0.52 * t + 0.1 * Math.cos(11 * a),
      };
    }, '#ffdfbe');
    place(mushroom, skirt, matrix);
  }
  const frost = ringSurface(columns, 6, (a, v) => {
    const coverage = wild ? .4 + .09 * Math.sin(seed * 13) : .54;
    const t = (coverage + 0.086 * Math.sin(a * 5 + seed) + 0.04 * Math.cos(a * 9)) * v;
    const r = profile(t) * rimRadius(a) * (v === 1 ? 0.95 : 1);
    const y = crown(a, t) + radius * (0.117 - 0.163 * v ** 6);
    return { x: Math.cos(a) * r, y, z: Math.sin(a) * r };
  }, '#fff7fc');
  place(snow, frost, cap);

  if (large) {
    for (let k = 0; k < lobes; k++) {
      const a = (k * tau - seed) / lobes;
      const r = rimRadius(a) * 0.975;
      const s = radius * (0.042 + 0.016 * Math.sin(k * 2 + seed) ** 2);
      const drop = composeMatrix(Math.cos(a) * r, -rimDepth(a) + 0.008, Math.sin(a) * r, -0.08 * Math.sin(seed), 0, 0.1, s, s, s);
      const world = cap.clone().multiply(drop);
      dew.add(world, '#fff5ff');
      // A tiny reflected pinlight stays readable even against a shaded trunk.
      const center = new THREE.Vector3(0, -1.89, 0).applyMatrix4(world);
      gills.add(smallSphere, composeMatrix(center.x - 0.34 * s, center.y + 0.19 * s,
        center.z + 0.81 * s, 0, 0, 0, 0.25 * s, 0.32 * s, 0.22 * s), new THREE.Color(2.6, 2.45, 2.28));
    }
  }
  // Keep the visible aura just below the gills instead of inside the stem.
  lights.push({ pos: new THREE.Vector3(radius * 0.22, -0.18 * radius, 0).applyMatrix4(cap), color: pigment === mint ? '#ffe5a5' : '#ffb581', size: radius * 3.18 });
}

// Independent patches on the two banks. Distance along the path, setback,
// species, tint, scale and number of fruiting bodies in the family.
type Patch = [number, number, WildCap, string, number, number];
type Herb = [number, number, 'fern' | 'berry' | 'bell', number];

function populateBanks(grove: Grove, glow: GeometryBatch, banks: THREE.Matrix4[]) {
  // Intersect each tilted snow pillow in its own unit-sphere coordinates.
  // Use the top surface at the individual root, even for siblings on a slope.
  const unit = new THREE.Sphere(new THREE.Vector3(), 1);
  const down = new THREE.Ray();
  const contact = new THREE.Vector3();
  const drifts = banks.map(world => ({ world, inverse: world.clone().invert() }));
  function rooted(u: number, side: number, distance: number, yaw: number) {
    const frame = bankFrame(u, side, distance);
    const e = frame.elements;
    for (const { world, inverse } of drifts) {
      if (Math.abs(world.elements[14] - e[14]) > 1.6) continue;
      down.origin.set(e[12], 3, e[14]);
      down.direction.set(0, -1, 0);
      if (down.applyMatrix4(inverse).intersectSphere(unit, contact)) {
        e[13] = Math.max(e[13], contact.applyMatrix4(world).y);
      }
    }
    return frame.multiply(composeMatrix(0, -.018, 0, 0, yaw));
  }

  function plant(side: number, patches: Patch[], herbs: Herb[]) {
    for (const [u, offset, kind, color, size, count] of patches) {
      const seed = u * 891 + side;
      const dir = Math.sin(seed) > 0 ? 1 : -1;
      for (let j = 0; j < count; j++) {
        const phase = seed + j * 2.4;
        const scale = size * (j === 0 ? 1 : j === 1 ? .63 : .44);
        const profile = wildCaps[kind];
        const height = profile.height * scale * (1 + .21 * Math.sin(phase * 2.1));
        const radius = profile.radius * scale;
        const along = j === 0 ? 0 : dir * (j === 1 ? 1 : -1) * (.002 + radius * .011);
        const distance = j === 0 ? offset : offset - size * (j === 1 ? .29 : .18);
        const pose = rooted(u + along, side, distance, .74 * Math.cos(phase));
        const bend = height * (j ? .25 : .31 * Math.sin(phase * .77));
        addParasol(grove, pose, radius, height, bend, color, phase, kind);
      }
    }
    for (const [u, distance, species, size] of herbs) {
      const seed = 724 * u + side;
      const pose = rooted(u, side, distance, .59 * Math.sin(seed));
      pose.scale(new THREE.Vector3(size, size, size));
      addSnowPlant(grove.felt, grove.snow, glow, grove.drops, pose, species, seed);
    }
  }

  plant(-1, [
    [.281, 1.73, 'bonnet', peach, 1.09, 2], [.299, 1.32, 'bun', lilac, .87, 1],
    [.316, 1.61, 'bell', blush, 1.05, 3], [.337, 1.8, 'fan', mint, 1.13, 1],
    [.347, 1.32, 'bonnet', peach, .78, 1], [.373, 1.94, 'bell', mint, 1.21, 2],
    [.38, 1.31, 'bun', blush, .9, 1], [.399, 1.7, 'fan', lilac, .92, 2],
    [.418, 1.65, 'bonnet', peach, 1.16, 2], [.442, 1.72, 'bell', lilac, 1.04, 1],
    [.452, 1.34, 'bonnet', mint, .71, 1], [.465, 1.96, 'bun', blush, 1.19, 3],
    [.489, 1.55, 'fan', peach, 1.05, 1], [.514, 1.8, 'bonnet', blush, 1.19, 3],
    [.537, 1.52, 'bell', mint, .89, 1],
  ], [
    [.287, 1.27, 'fern', .82], [.29, 1.58, 'fern', .54], [.305, 1.47, 'berry', .91],
    [.326, 1.28, 'bell', 1.11], [.331, 1.46, 'bell', .66], [.352, 1.88, 'fern', 1.25],
    [.362, 1.26, 'fern', .75], [.369, 1.42, 'berry', .9], [.391, 1.67, 'bell', 1.02],
    [.395, 1.2, 'fern', .61], [.409, 1.39, 'fern', 1.04], [.412, 1.68, 'fern', .63],
    [.425, 1.31, 'berry', .78], [.435, 1.74, 'bell', 1.14], [.456, 1.72, 'fern', .92],
    [.472, 1.33, 'berry', 1.02], [.48, 1.74, 'fern', .64], [.494, 1.26, 'bell', .78],
    [.502, 1.67, 'bell', 1.2], [.526, 1.27, 'fern', .87], [.528, 1.57, 'fern', 1.1],
  ]);
  // Leave the lantern elf and the approach to the letter on the ice clear.
  plant(1, [
    [.288, 1.84, 'bell', mint, 1.18, 1], [.306, 1.61, 'fan', lilac, 1, 2],
    [.322, 1.37, 'bonnet', blush, .85, 1], [.332, 1.8, 'bun', peach, 1.15, 3],
    [.368, 1.55, 'bonnet', lilac, 1.12, 2], [.387, 1.36, 'bell', peach, .84, 1],
    [.392, 1.91, 'fan', blush, 1.05, 1], [.409, 1.58, 'bun', mint, .95, 2],
    [.421, 1.87, 'bonnet', lilac, .91, 1], [.445, 1.83, 'bonnet', peach, 1.23, 2],
    [.458, 1.39, 'bell', mint, 1.02, 1], [.481, 1.84, 'fan', blush, .94, 3],
    [.501, 1.41, 'bun', peach, 1.05, 1], [.52, 1.59, 'bell', lilac, 1.12, 2],
    [.542, 1.82, 'bonnet', peach, .88, 2],
  ], [
    [.278, 1.48, 'berry', 1.06], [.295, 1.35, 'bell', .82], [.311, 1.87, 'fern', 1.14],
    [.316, 1.19, 'fern', .63], [.339, 1.62, 'berry', .81], [.364, 1.83, 'fern', .96],
    [.378, 1.21, 'bell', .93], [.382, 1.55, 'berry', .69], [.402, 1.37, 'fern', 1.12],
    [.415, 1.55, 'bell', 1.04], [.424, 1.49, 'fern', .87], [.427, 1.81, 'fern', .57],
    [.439, 1.96, 'berry', .82], [.449, 1.45, 'fern', .96], [.469, 1.61, 'bell', 1.08],
    [.472, 1.27, 'bell', .67], [.486, 1.49, 'fern', .84], [.495, 1.73, 'berry', .95],
    [.51, 1.22, 'fern', 1.05], [.531, 1.66, 'bell', 1.08], [.536, 1.32, 'berry', .79],
  ]);
}

function addButton(grove: Grove, base: THREE.Matrix4, size: number, pigment: string) {
  const m = base.clone().scale(new THREE.Vector3(size, size, size));
  const foot = ringSurface(size > 0.85 ? 20 : 14, 7, (a, t) => {
    const r = 0.154 + 0.074 * Math.sin(Math.PI * t ** .72) - 0.066 * t;
    return { x: Math.cos(a) * r, y: t * 0.43 - 0.04, z: Math.sin(a) * r, shade: 0.92 + 1.07 * Math.sin(Math.PI * t) };
  }, '#ffcf89');
  place(grove.gills, foot, m);
  const cap = ringSurface(size > 0.85 ? 32 : 16, 9, (a, t) => {
    const r = 0.343 * Math.sin(1.9 * t);
    return { x: Math.cos(a) * r, y: 0.408 + 0.264 * Math.cos(t * 1.9), z: Math.sin(a) * r };
  }, pigment);
  const col = cap.attributes.color;
  const edge = new THREE.Color('#b5e3c6');
  const core = new THREE.Color(pigment);
  const temp = new THREE.Color();
  for (let i = 0; i < col.count; i++) {
    const uv = cap.attributes.uv;
    const amount = THREE.MathUtils.smoothstep(uv.getY(i) + 0.06 * Math.cos(uv.getX(i) * tau * 3), 0.41, 1);
    temp.copy(core).lerp(edge, amount);
    col.setXYZ(i, temp.r, temp.g, temp.b);
  }
  placeCap(grove, cap, m);
  grove.snow.add(smallSphere, m.clone().multiply(composeMatrix(0, 0.664, 0, 0, 0, 0, 0.16, 0.036, 0.16)), '#fff2fb');
  grove.lights.push({ pos: new THREE.Vector3(0, 0.2, 0.21).applyMatrix4(m), color: '#ffe6a8', size: 2 * size });
}

// A forked bough with a tapering tip, a snow ridge and downward-facing ice blossoms.
function addBough(g: Grove, frame: THREE.Matrix4, seed: number) {
  const main = [
    [0, -0.32, 0], [0.19, 1.84, -0.34], [0.58, 3.44, 0.28],
    [1.7, 4.81, 0.52], [3.12, 5.24, 0.16], [4.46, 5.02, -0.24],
  ];
  const twig = [
    main[2], [1.23, 4.56, -0.61], [1.57, 5.15, -1.22], [2.54, 5.73, -1.6],
  ];
  const branch = (path: number[][], radius: number) => {
    const curve = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p)));
    const tube = new THREE.TubeGeometry(curve, 18, 1, 10);
    const attr = tube.attributes.position;
    const n = tube.attributes.normal;
    for (let i = 0; i < attr.count; i++) {
      const t = tube.attributes.uv.getX(i);
      const r = radius * (1.05 - t * 0.9) * (1 + 0.05 * Math.sin(t * 24));
      const p = curve.getPointAt(t).addScaledVector(new THREE.Vector3().fromBufferAttribute(n, i), r);
      attr.setXYZ(i, p.x, p.y, p.z);
    }
    g.felt.add(tube, frame, '#795769');
    tube.dispose();
    for (let j = 4; j < 13; j++) {
      const t = j / 13;
      const p = curve.getPointAt(t);
      const d = curve.getTangentAt(t);
      const r = radius * (1.03 - t * 0.86);
      const snow = composeMatrix(p.x - r * d.y * 0.55, p.y + r * 0.8, p.z, 0, 0, Math.atan2(d.y, d.x), 0.43, r * 0.42, r * 0.88);
      g.snow.add(smallSphere, frame.clone().multiply(snow), '#faf3fc');
    }
  };
  branch(main, 0.42);
  branch(twig, 0.23);
  for (const [i, p] of [main[4], main[5], twig[3]].entries()) {
    const flower = frame.clone().multiply(composeMatrix(p[0], p[1] - 0.07, p[2], 0.22, seed + i, 0.35 * Math.cos(i + seed)));
    for (let j = 0; j < 10; j++) {
      const inner = j % 2 === 1;
      const turn = composeMatrix(0, 0, 0, 0, j*tau/10, 0);
      const size = inner ? .88 : 1 + .095*Math.sin(seed+j);
      const pose = flower.clone().multiply(turn).multiply(
        composeMatrix(0, 0, 0, 0, 0, inner ? -.54 : .08, size, size, size));
      g.mushroom.add(blossomPetal, pose, inner ? '#ffb4ac' : i === 1 ? '#dfb9ed' : '#ffcade');
      if (!inner) g.drops.add(pose.multiply(composeMatrix(.49, -.458, 0, 0, 0, 0, .024, .037, .024)), '#ffe4f3');
    }
    g.gills.add(smallSphere, flower.clone().multiply(composeMatrix(0,-.29,0,0,0,0,.107,.16,.107)), new THREE.Color(2,1.18,.56));
    g.lights.push({ pos: new THREE.Vector3(0, -0.28, 0).applyMatrix4(flower), color: '#ffdcc0', size: 1.9 });
  }
}

export function buildAct2Mushrooms(
  scene: THREE.Scene,
  feltBatch: GeometryBatch,
  snowBatch: GeometryBatch,
  mushBatch: GeometryBatch,
  glowBatch: GeometryBatch,
  crystalMaterial: THREE.Material,
  bulbs: HaloPointInput[],
  pines: PineBatches
): Act2BuildResult {
  const vignettes: VignetteAnchor[] = [];
  const droplets = new InstanceCollector();
  const dew = new InstanceCollector();
  const grove: Grove = {
    caps: new GeometryBatch(), centres: [],
    felt: feltBatch, mushroom: mushBatch, snow: snowBatch, gills: new GeometryBatch(), lights: bulbs, drops: droplets, dew,
  };

  // The tallest caps frame a central gap for the hanging blossoms. Shorter caps
  // repeat further down the path so both the close view and the bend have depth.
  const caps: [number, number, number, number, number, number, string][] = [
    // u, side, distance, cap radius, height, inward bend, color
    [0.285, -1, 2.62, 1.33, 3.94, 0.92, blush], [0.296, 1, 2.43, 1.34, 4.35, 0.94, lilac],
    [0.312, -1, 2.08, 0.95, 2.67, 0.62, mint], [0.325, 1, 2.62, 1.2, 3.15, 0.86, peach],
    [0.34, -1, 2.55, 1.28, 4.63, 1.07, lilac], [0.355, 1, 2.54, 1.34, 3.9, 1.08, blush],
    [0.365, -1, 2.33, 1.48, 3.08, 0.92, peach], [0.376, 1, 2.38, 1.05, 2.74, 0.72, mint],
    [0.392, -1, 2.77, 1.47, 4.33, 1.02, mint], [0.396, 1, 2.67, 1.53, 4.6, 0.97, peach],
    [0.414, -1, 2.54, 0.77, 2.34, 0.48, blush], [0.414, 1, 2.86, 0.82, 2.44, 0.58, lilac],
    [0.436, -1, 2.72, 1.19, 3.39, 1.51, blush], [0.438, 1, 2.79, 1.17, 3.56, 1.49, lilac],
    [0.449, -1, 2.04, 1.02, 2.65, 0.68, lilac], [0.453, 1, 2.08, 0.97, 2.43, 0.61, peach],
    [0.471, -1, 2.23, 1.04, 5.12, 1.16, mint], [0.478, 1, 2.24, 1.09, 4.76, 1.02, mint],
    [0.485, -1, 2.37, 0.96, 2.89, 0.68, blush], [0.496, 1, 2.46, 1.23, 3.46, 0.98, blush],
    [0.509, -1, 2.52, 1.31, 4.37, 0.93, peach], [0.524, 1, 2.18, 1.08, 2.8, 0.76, lilac],
    [0.537, -1, 2.42, 1.18, 3.24, 0.83, mint], [0.545, 1, 2.71, 1.46, 4.12, 1.1, blush],
  ];
  for (const [i, [u, side, dist, r, h, bend, pigment]] of caps.entries()) {
    addParasol(grove, bankFrame(u, side, dist), r, h, bend, pigment, i * 1.73);
  }

  for (const [index, u] of [0.276, 0.328, 0.367, 0.412, 0.455, 0.49, 0.533].entries()) {
    for (const side of [-1, 1]) {
      const m = bankFrame(u + side * 0.006, side, 3.61);
      const scale = 1.03 + 0.11 * Math.cos(index * 2.73 + side);
      addBough(grove, m.scale(new THREE.Vector3(1, scale, 1)), index + side);
    }
  }

  // The lower forks silhouette against the pale fog and leave the path passable.
  for (const [index, u] of [0.311, 0.345, 0.384, 0.467, 0.516].entries()) {
    for (const side of [-1, 1]) {
      const m = bankFrame(u + side * 0.004, side, 3.31);
      m.scale(new THREE.Vector3(0.86, 0.73 + 0.044 * Math.sin(index + side), 0.9));
      addBough(grove, m, index * 1.9 + side);
    }
  }

  const banks: THREE.Matrix4[] = [];
  const drift = new THREE.SphereGeometry(1, 12, 8);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 33; i++) {
      const u = 0.274 + 0.0085 * i + side * 0.002;
      if (side === 1 && Math.abs(u - 0.355) < 0.009) continue;
      const phase = i * 1.71 + side;
      const edge = 1.76 + 0.13 * Math.cos(phase) + (side > 0 && Math.abs(u - 0.435) < 0.011 ? 0.17 : 0);
      const roll = bankFrame(u, side, edge);
      const snowdrift = composeMatrix(0, -0.09, 0, 0.06 * Math.cos(phase), 0.05, -0.18, 0.81 + 0.078 * Math.sin(phase), 0.35 + 0.062 * Math.sin(phase), 1.12 + 0.205 * Math.cos(phase));
      banks.push(roll.multiply(snowdrift));
      snowBatch.add(drift, roll, '#fff9ff', 0.22);
      const mound = composeMatrix(0, -0.12, 0, 0, 0, -0.18, 1.39, 0.69 + 0.094 * Math.sin(phase), 1.32);
      const back = bankFrame(u, side, 2.87).multiply(mound);
      banks.push(back);
      snowBatch.add(drift, back, '#faf4ff', 0.24);
    }
  }
  drift.dispose();
  populateBanks(grove, glowBatch, banks);

  for (let i = 0; i < 10; i++) {
    for (const side of [-1, 1]) {
      const p = new THREE.Vector3().setFromMatrixPosition(bankFrame(0.275 + i * 0.029, side, 6.5 + (i % 2) * 1.35));
      addDistantPine(pines.glaze, pines.snow, p.x, p.y - 0.18, p.z, 2.25 + 0.24 * Math.cos(i), i % 2 ? '#bdb0d6' : '#7cacae', i * 1.1);
    }
  }

  // =========================================================================
  // 3. ACT 2 INTERACTIVE WISH VIGNETTE #3: Lantern Felt Elf under Giant Mushroom
  //    Right bank at u = 0.355 (`巨菇伞下提灯毛毡小精灵守信`)
  // =========================================================================
  {
    const u = 0.355;
    const f = getPathFrame(u);
    const ex = f.pos.x + f.right.x * 1.37;
    const ez = f.pos.z + f.right.z * 1.37;
    const ey = getGroundHeight(ex, ez);
    const yaw = Math.atan2(f.pos.x - f.tangent.x * 1.8 - ex, f.pos.z - f.tangent.z * 1.8 - ez);

    const elfM = composeMatrix(ex, ey, ez, 0, yaw, 0, 1, 1, 1);
    addLanternElf(feltBatch, snowBatch, glowBatch, bulbs, elfM, {
      coatColor: '#9dd6ce',
      hatColor: '#ea93a4',
      scale: 0.95,
    });


  }

  // =========================================================================
  // A low button mushroom on the ice doubles as the fourth wish target.
  const u = 0.435;
  const center = bankFrame(u, 1, 0.55);
  const rippleCenter = new THREE.Vector3().setFromMatrixPosition(center);
  {
    addButton(grove, center, 0.98, '#ffadc5');
    const f = getPathFrame(u);
    const yaw = Math.atan2(-f.tangent.x, -f.tangent.z);
    const cardGroup = new THREE.Group();
    cardGroup.position.copy(rippleCenter).addScaledVector(f.right, 0.44).addScaledVector(f.tangent, -0.32);
    cardGroup.position.y += 0.317;
    cardGroup.rotation.set(-0.22, yaw, -0.18);
    cardGroup.add(createInteractivePolaroidNode('mint', false, 1.34));
    const hitSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 8, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitSphere.position.set(-0.25, 0.24, -0.16);
    cardGroup.add(hitSphere);
    cardGroup.userData = { vignetteId: 'mushroom-ripple', wishIndex: 3 };
    scene.add(cardGroup);

    vignettes.push({
      id: 'mushroom-ripple',
      u,
      starPerch: rippleCenter.clone().add(new THREE.Vector3(0, 0.864, 0)),
      cardCenter: cardGroup.position.clone(),
      clickableObject: cardGroup,
    });
  }

  const gillMesh = new THREE.Mesh(
    grove.gills.finish(),
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  );
  scene.add(gillMesh);

  // Water narrows into a neck at the rim, with a cool reflecting band below.
  const dropProfile = [0.24, 0.31, 0.53, 0.81, 0.97, 0.97, 0.82, 0.52, 0];
  const bead = ringSurface(10, dropProfile.length - 1, (a, t) => {
    const r = dropProfile[Math.round(t * (dropProfile.length - 1))];
    const shade = 0.41 + 0.63 * Math.cos(t * 5.8) ** 2 + 1.16 * t ** 6;
    return { x: Math.cos(a) * r, y: -2.99 * t, z: Math.sin(a) * r, shade };
  }, '#e6eeff');
  scene.add(dew.build(bead, crystalMaterial, false, false));

  const dropGeo = new THREE.SphereGeometry(1, 8, 6);
  const dVerts = dropGeo.attributes.position.count;
  dropGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dVerts * 3).fill(1), 3));
  const dropletInstanced = droplets.build(dropGeo, crystalMaterial, false, false);
  scene.add(dropletInstanced);

  return {
    vignettes,
    caps: grove.caps,
    centres: grove.centres,
    rippleCenter,
    dropletInstanced,
  };
}

import * as THREE from 'three';

export interface ActMood {
  id: 1 | 2 | 3 | 4;
  name: string;
  subtitle: string;
  uRange: [number, number];
  skyTop: THREE.Color;
  skyMid: THREE.Color;
  horizon: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiIntensity: number;
  envIntensity: number;
  fogDensity: number;
  starVisibility: number;
}

export const ACT_MOODS: ActMood[] = [
  {
    id: 1,
    name: '缆车小镇',
    subtitle: '暖窗灯火、红缆车与雪帽邮筒来信',
    uRange: [0.0, 0.265],
    skyTop: new THREE.Color('#81b5e2'),
    skyMid: new THREE.Color('#abd9f6'),
    horizon: new THREE.Color('#ffe5da'),
    hemiSky: new THREE.Color('#dbe6fc'),
    hemiGround: new THREE.Color('#f1d8df'),
    sunColor: new THREE.Color('#fff1df'),
    sunIntensity: 2.40,
    hemiIntensity: 1.02,
    envIntensity: 0.21,
    fogDensity: 0.016,
    starVisibility: 0,
  },
  {
    id: 2,
    name: '微光菇林',
    subtitle: '半透明发光菌褶、冰面涟漪与提灯小精灵',
    uRange: [0.265, 0.54],
    skyTop: new THREE.Color('#99b5e2'),
    skyMid: new THREE.Color('#bfd7f6'),
    horizon: new THREE.Color('#dee6ff'),
    hemiSky: new THREE.Color('#c2d6f0'),
    hemiGround: new THREE.Color('#c29dca'),
    sunColor: new THREE.Color('#ffddce'),
    sunIntensity: 1.35,
    hemiIntensity: 0.76,
    envIntensity: 0.18,
    fogDensity: 0.025,
    starVisibility: 0,
  },
  {
    id: 3,
    name: '糖霜松林',
    subtitle: '马卡龙珍珠彩松、毛线绒球与复古雕花街灯',
    uRange: [0.54, 0.825],
    skyTop: new THREE.Color('#88bae5'),
    skyMid: new THREE.Color('#b0dcf6'),
    horizon: new THREE.Color('#d3ecff'),
    hemiSky: new THREE.Color('#f7e4ec'),
    hemiGround: new THREE.Color('#e2beca'),
    sunColor: new THREE.Color('#fff3e2'),
    sunIntensity: 2.18,
    hemiIntensity: 0.95,
    envIntensity: 0.22,
    fogDensity: 0.017,
    starVisibility: 0,
  },
  {
    id: 4,
    name: '星夜许愿树',
    subtitle: '360° 自由环绕星夜广场 · 万千祝福点亮树梢',
    uRange: [0.825, 1.0],
    skyTop: new THREE.Color('#18244f'),
    skyMid: new THREE.Color('#293976'),
    horizon: new THREE.Color('#66538c'),
    hemiSky: new THREE.Color('#94baff'),
    hemiGround: new THREE.Color('#cc98c5'),
    sunColor: new THREE.Color('#c6d7ff'),
    sunIntensity: 1.06,
    hemiIntensity: 0.76,
    envIntensity: 0.16,
    fogDensity: 0.011,
    starVisibility: 0.99,
  },
];

// Single-source-of-truth winding S-curve across all 4 acts so distant horizon is ALWAYS hidden behind bends
const CONTROL_POINTS: THREE.Vector3[] = [
  new THREE.Vector3(0.0, 0.0, 4.0),
  new THREE.Vector3(0.35, 0.0, -5.0),
  new THREE.Vector3(2.45, 0.0, -14.5), // Act 1 gentle right curve
  new THREE.Vector3(3.15, 0.0, -24.0),
  new THREE.Vector3(1.1, 0.0, -33.5), // Frost crystal arch transition 1 -> 2
  new THREE.Vector3(-2.3, 0.0, -43.0), // Act 2 mushroom tunnel left bend
  new THREE.Vector3(-3.35, 0.0, -52.5),
  new THREE.Vector3(-1.45, 0.0, -62.0),
  new THREE.Vector3(0.85, 0.0, -70.5), // Transition 2 -> 3
  new THREE.Vector3(2.65, 0.0, -79.5), // Act 3 marshmallow pine avenue right bend
  new THREE.Vector3(2.05, 0.0, -89.0),
  new THREE.Vector3(0.45, 0.0, -98.5),
  new THREE.Vector3(0.0, 0.0, -107.5), // Opening onto Act 4 wishing tree plaza
  new THREE.Vector3(0.0, 0.0, -115.5), // Arrival viewpoint in front of tree at z = -128
];

export const TREE_CENTER = new THREE.Vector3(0, 0, -128.5);

export const WALK_CURVE = new THREE.CatmullRomCurve3(CONTROL_POINTS, false, 'catmullrom', 0.45);
WALK_CURVE.arcLengthDivisions = 1600;

interface PathSample {
  u: number;
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
}

const SAMPLE_COUNT = 320;
const PATH_SAMPLES: PathSample[] = [];
const UP = new THREE.Vector3(0, 1, 0);

for (let i = 0; i <= SAMPLE_COUNT; i++) {
  const u = i / SAMPLE_COUNT;
  const pos = WALK_CURVE.getPointAt(u);
  const tangent = WALK_CURVE.getTangentAt(u).normalize();
  const right = new THREE.Vector3().crossVectors(tangent, UP).normalize();
  PATH_SAMPLES.push({ u, pos, tangent, right });
}

export function getPathFrame(u: number): {
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
} {
  const clamped = THREE.MathUtils.clamp(u, 0, 1);
  const pos = WALK_CURVE.getPointAt(clamped);
  const tangent = WALK_CURVE.getTangentAt(clamped).normalize();
  const right = new THREE.Vector3().crossVectors(tangent, UP).normalize();
  return { pos, tangent, right };
}

/**
 * Computes lateral offset (signed), nearest spline u, and half-width of the walkable lane
 * for any (x, z) point so terrain snowdrifts hug the winding lane organically without clipping.
 */
export function getNearestPathInfo(x: number, z: number): {
  dist: number;
  signedOffset: number;
  u: number;
  laneHalfWidth: number;
} {
  let bestIdx = 0;
  let bestD2 = Infinity;
  // The curve is monotone in z. Expand from the nearest z until that axis
  // alone exceeds the best distance, including the end caps of the path.
  let lo = 0, hi = SAMPLE_COUNT;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (PATH_SAMPLES[mid].pos.z > z) lo = mid + 1;
    else hi = mid;
  }
  let left = lo - 1, right = lo;
  while (left >= 0 || right <= SAMPLE_COUNT) {
    const dl = left >= 0 ? Math.abs(z - PATH_SAMPLES[left].pos.z) : Infinity;
    const dr = right <= SAMPLE_COUNT ? Math.abs(z - PATH_SAMPLES[right].pos.z) : Infinity;
    const nearest = Math.min(dl, dr);
    if (nearest * nearest > bestD2) break;
    const i = dl < dr ? left-- : right++;
    const s = PATH_SAMPLES[i];
    const dx = x - s.pos.x;
    const dz = z - s.pos.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestIdx = i;
    }
  }
  const s = PATH_SAMPLES[bestIdx];
  const dx = x - s.pos.x;
  const dz = z - s.pos.z;
  const dist = Math.sqrt(bestD2);
  const signedOffset = dx * s.right.x + dz * s.right.z;

  // Plaza widens smoothly after z < -105
  const plazaBlend = THREE.MathUtils.smoothstep(-z, 104, 118);
  const laneHalfWidth = THREE.MathUtils.lerp(1.75, 19.5, plazaBlend);

  return { dist, signedOffset, u: s.u, laneHalfWidth };
}

/**
 * Single-source-of-truth terrain height function shared by terrain mesh, props, cottages, and camera.
 */
export function getGroundHeight(x: number, z: number): number {
  // Check distance to Act 4 plaza center
  const dxTree = x - TREE_CENTER.x;
  const dzTree = z - TREE_CENTER.z;
  const rPlaza = Math.sqrt(dxTree * dxTree + dzTree * dzTree);

  // Blend both height functions across the entrance. All terrain vertices,
  // props and the walking camera then agree on one continuous snow surface.
  const plazaMix = THREE.MathUtils.smoothstep(-z, 105.5, 112.5);
  let clearing = 0;
  if (plazaMix > 0) {
    // Smooth open circular snow plaza with gentle outer snow berm beyond r = 17m
    const outerRise = THREE.MathUtils.smoothstep(rPlaza, 15.5, 31.0) * 2.35;
    const softUndulation =
      Math.sin(x * 0.28) * Math.cos(z * 0.26) * 0.06 * THREE.MathUtils.smoothstep(rPlaza, 4.0, 14.0);
    // Slight plush mound right under the giant tree trunk
    const trunkMound = Math.exp(-(rPlaza * rPlaza) / 7.5) * 0.24;
    clearing = outerRise + softUndulation + trunkMound;
    if (plazaMix === 1) return clearing;
  }

  const info = getNearestPathInfo(x, z);
  const absOff = Math.abs(info.signedOffset);

  // Walkable path center is gently recessed (y ~ 0.0), flanked by pillowy snow banks
  const bankT = THREE.MathUtils.smoothstep(absOff, info.laneHalfWidth * 0.78, info.laneHalfWidth + 3.4);
  const outerHillT = THREE.MathUtils.smoothstep(absOff, info.laneHalfWidth + 2.5, info.laneHalfWidth + 13.0);
  const pillowNoise =
    (Math.sin(x * 0.65 + z * 0.42) * 0.5 + 0.5) * 0.26 +
    Math.cos(x * 0.31 - z * 0.53) * 0.14;

  // Act 2 ice stream bed sits slightly recessed by -0.04m so snow banks cradle the ice sheet
  const iceBedDip =
    z < -33.5 && z > -69.5 && absOff < info.laneHalfWidth * 0.92
      ? -0.045 * (1 - THREE.MathUtils.smoothstep(absOff, 0.8, info.laneHalfWidth * 0.92))
      : 0;

  const edge = absOff + Math.sin(z * 2.2 + x * 1.2) * .105 + Math.sin(z * 4.13 - x * 3) * .055;
  const innerBank = THREE.MathUtils.smoothstep(edge, .64, 1.64) *
    (1 - THREE.MathUtils.smoothstep(absOff, 1.9, 3.3)) *
    (1 - THREE.MathUtils.smoothstep(-z, 99, 108));
  const drift = .15 + Math.sin(z * 1.79 + x) * .06 + Math.cos(z * 3.8 - x * 2) * .038;
  const path = bankT * (0.42 + pillowNoise * 0.55) + outerHillT * 1.95 + iceBedDip + innerBank * drift;
  return THREE.MathUtils.lerp(path, clearing, plazaMix);
}

export interface InterpolatedMood {
  actId: 1 | 2 | 3 | 4;
  actName: string;
  actSubtitle: string;
  skyTop: THREE.Color;
  skyMid: THREE.Color;
  horizon: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiIntensity: number;
  envIntensity: number;
  fogDensity: number;
  starVisibility: number;
}

const _outMood: InterpolatedMood = {
  actId: 1,
  actName: ACT_MOODS[0].name,
  actSubtitle: ACT_MOODS[0].subtitle,
  skyTop: new THREE.Color(),
  skyMid: new THREE.Color(),
  horizon: new THREE.Color(),
  hemiSky: new THREE.Color(),
  hemiGround: new THREE.Color(),
  sunColor: new THREE.Color(),
  sunIntensity: 2.0,
  hemiIntensity: 1.6,
  envIntensity: 0.66,
  fogDensity: 0.022,
  starVisibility: 0.15,
};

const duskHorizon = new THREE.Color('#ffa995');
const duskSky = new THREE.Color('#8665c4');

export function sampleAtmosphereAt(u: number): InterpolatedMood {
  const centers = [0.17, 0.39, 0.625, 0.955];
  let idxA = 0;
  let idxB = 0;
  let t = 0;

  if (u <= centers[0]) {
    idxA = 0;
    idxB = 0;
    t = 0;
  } else if (u >= centers[3]) {
    idxA = 3;
    idxB = 3;
    t = 0;
  } else {
    for (let i = 0; i < 3; i++) {
      if (u >= centers[i] && u <= centers[i + 1]) {
        idxA = i;
        idxB = i + 1;
        const rawT = (u - centers[i]) / (centers[i + 1] - centers[i]);
        // Hold daylight through the pine village, then cross dusk at the clearing.
        t = i === 2 ? THREE.MathUtils.smoothstep(u, .78, .915)
                    : THREE.MathUtils.smoothstep(rawT, 0.17, 0.86);
        break;
      }
    }
  }

  const a = ACT_MOODS[idxA];
  const b = ACT_MOODS[idxB];
  const active = ACT_MOODS.find((m) => u >= m.uRange[0] && u <= m.uRange[1]) || ACT_MOODS[3];

  _outMood.actId = active.id;
  _outMood.actName = active.name;
  _outMood.actSubtitle = active.subtitle;
  _outMood.skyTop.copy(a.skyTop).lerp(b.skyTop, t);
  _outMood.skyMid.copy(a.skyMid).lerp(b.skyMid, t);
  _outMood.horizon.copy(a.horizon).lerp(b.horizon, t);
  _outMood.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, t);
  _outMood.hemiGround.copy(a.hemiGround).lerp(b.hemiGround, t);
  _outMood.sunColor.copy(a.sunColor).lerp(b.sunColor, t);
  _outMood.sunIntensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t);
  _outMood.hemiIntensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, t);
  _outMood.envIntensity = THREE.MathUtils.lerp(a.envIntensity, b.envIntensity, t);
  _outMood.fogDensity = THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, t);
  _outMood.starVisibility = THREE.MathUtils.lerp(a.starVisibility, b.starVisibility, t);

  if (idxB === 3 && t > 0 && t < 1) {
    const dusk = 4 * t * (1 - t);
    _outMood.horizon.lerp(duskHorizon, dusk * .87);
    _outMood.skyMid.lerp(duskSky, dusk * .68);
  }
  return _outMood;
}

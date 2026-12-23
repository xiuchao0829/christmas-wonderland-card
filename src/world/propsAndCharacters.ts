import * as THREE from 'three';
import { GeometryBatch, createBeveledBox, ringSurface } from './sculptKit';
import type { HaloPointInput } from './dreamMaterials';
import type { OrnamentColor } from '../types/wish';

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();

export function composeMatrix(
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1
): THREE.Matrix4 {
  _p.set(x, y, z);
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

const sharedUnitSphere = new THREE.SphereGeometry(1, 18, 14);
const sharedLowSphere = new THREE.SphereGeometry(1, 10, 8);
const sharedUnitCyl = new THREE.CylinderGeometry(1, 1, 1, 12);
const sharedTaperCyl = new THREE.CylinderGeometry(0.65, 1, 1, 10);
const sharedCone = new THREE.ConeGeometry(1, 1, 14);
const sharedTorus = new THREE.TorusGeometry(1, 0.28, 10, 22);

/**
 * Adds a charming needle-felt Snowman wearing a wool beanie & scarf (`戴围巾的毛毡小雪人`)
 * into `feltBatch` and `snowBatch`. Returns world anchor position if `holdingCard` is used.
 */
export function addFeltSnowman(
  feltBatch: GeometryBatch,
  snowBatch: GeometryBatch,
  baseMatrix: THREE.Matrix4,
  options: {
    scarfColor?: string;
    hatColor?: string;
    scale?: number;
    lookUp?: boolean;
    holdingCard?: boolean;
  } = {}
): THREE.Vector3 {
  const sc = options.scale ?? 1.0;
  const scarfCol = options.scarfColor ?? '#e47280';
  const hatCol = options.hatColor ?? '#e88a96';
  const headPitch = options.lookUp ? -0.34 : 0.05;

  const place = (
    batch: GeometryBatch,
    geo: THREE.BufferGeometry,
    lx: number,
    ly: number,
    lz: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number,
    col: string,
    ao = 0.08
  ) => {
    const local = composeMatrix(lx * sc, ly * sc, lz * sc, rx, ry, rz, sx * sc, sy * sc, sz * sc);
    _m.multiplyMatrices(baseMatrix, local);
    batch.add(geo, _m, col, ao);
  };

  // Plump lower & upper felt snowballs
  place(snowBatch, sharedUnitSphere, 0, 0.34, 0, 0, 0, 0, 0.38, 0.34, 0.38, '#fffaf7', 0.14);
  place(snowBatch, sharedUnitSphere, 0, 0.78, 0, headPitch, 0, 0, 0.27, 0.255, 0.27, '#fffdf9', 0.1);

  // Cozy knitted scarf ring + draped scarf tail
  place(feltBatch, sharedTorus, 0, 0.58, 0, Math.PI * 0.5, 0, 0, 0.23, 0.23, 0.32, scarfCol, 0.1);
  place(feltBatch, sharedUnitCyl, 0.13, 0.44, 0.21, -0.25, 0, -0.18, 0.055, 0.28, 0.035, scarfCol, 0.08);

  // Cute wool beanie hat + fluffy snow pom-pom
  const hy = 0.96;
  const hz = options.lookUp ? -0.05 : 0;
  place(feltBatch, sharedTorus, 0, hy - 0.03, hz, Math.PI * 0.5 + headPitch, 0, 0, 0.23, 0.23, 0.26, '#fff5ef', 0.06);
  place(feltBatch, sharedCone, 0, hy + 0.15, hz - (options.lookUp ? 0.06 : 0), headPitch - 0.12, 0, 0.08, 0.23, 0.34, 0.23, hatCol, 0.1);
  place(snowBatch, sharedLowSphere, 0.03, hy + 0.33, hz - (options.lookUp ? 0.11 : 0.03), 0, 0, 0, 0.075, 0.075, 0.075, '#fffdfb', 0.05);

  // Coal-felt buttons, eyes, blush cheeks & carrot nose
  const eyeY = 0.8 + (options.lookUp ? 0.04 : 0);
  const eyeZ = 0.245;
  place(feltBatch, sharedLowSphere, -0.085, eyeY, eyeZ, 0, 0, 0, 0.024, 0.024, 0.02, '#4a3840', 0);
  place(feltBatch, sharedLowSphere, 0.085, eyeY, eyeZ, 0, 0, 0, 0.024, 0.024, 0.02, '#4a3840', 0);
  place(feltBatch, sharedLowSphere, -0.135, eyeY - 0.04, eyeZ - 0.02, 0, 0, 0, 0.036, 0.024, 0.02, '#f7a8b8', 0);
  place(feltBatch, sharedLowSphere, 0.135, eyeY - 0.04, eyeZ - 0.02, 0, 0, 0, 0.036, 0.024, 0.02, '#f7a8b8', 0);
  place(feltBatch, sharedCone, 0, eyeY - 0.02, eyeZ + 0.055, Math.PI * 0.5 + headPitch, 0, 0, 0.032, 0.12, 0.032, '#ef9a6c', 0);

  // Two tiny chest felt buttons
  place(feltBatch, sharedLowSphere, 0, 0.43, 0.36, 0, 0, 0, 0.024, 0.024, 0.02, '#7d5c65', 0);
  place(feltBatch, sharedLowSphere, 0, 0.31, 0.37, 0, 0, 0, 0.024, 0.024, 0.02, '#7d5c65', 0);

  // Twig arms (either reaching forward to offer a Polaroid card, or cheerful open arms)
  if (options.holdingCard) {
    place(feltBatch, sharedUnitCyl, -0.26, 0.5, 0.22, 0.95, 0.35, 0.45, 0.02, 0.36, 0.02, '#8b634b', 0);
    place(feltBatch, sharedUnitCyl, 0.26, 0.5, 0.22, 0.95, -0.35, -0.45, 0.02, 0.36, 0.02, '#8b634b', 0);
  } else {
    place(feltBatch, sharedUnitCyl, -0.39, 0.48, 0.04, 0, 0, 0.85, 0.02, 0.34, 0.02, '#8b634b', 0);
    place(feltBatch, sharedUnitCyl, 0.39, 0.48, 0.04, 0, 0, -0.85, 0.02, 0.34, 0.02, '#8b634b', 0);
  }

  const cardAnchor = new THREE.Vector3(0, 0.56 * sc, 0.44 * sc).applyMatrix4(baseMatrix);
  return cardAnchor;
}

/**
 * Adds a miniature Pointed-Hat Lantern Felt Elf (`提灯毛毡小精灵`) into the batches,
 * plus registers its warm glowing lantern bulb into `bulbs`.
 */
export function addLanternElf(
  feltBatch: GeometryBatch,
  snowBatch: GeometryBatch,
  glowBatch: GeometryBatch,
  bulbs: HaloPointInput[],
  baseMatrix: THREE.Matrix4,
  options: {
    coatColor?: string;
    hatColor?: string;
    scale?: number;
  } = {}
): THREE.Vector3 {
  const sc = options.scale ?? 1.0;
  const coatCol = options.coatColor ?? '#9dd5cd';
  const hatCol = options.hatColor ?? '#ea93a3';

  const place = (
    batch: GeometryBatch,
    geo: THREE.BufferGeometry,
    lx: number,
    ly: number,
    lz: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number,
    col: string,
    ao = 0.08
  ) => {
    const local = composeMatrix(lx * sc, ly * sc, lz * sc, rx, ry, rz, sx * sc, sy * sc, sz * sc);
    _m.multiplyMatrices(baseMatrix, local);
    batch.add(geo, _m, col, ao);
  };

  // A-line felt cloak body + fluffy white collar
  place(feltBatch, sharedTaperCyl, 0, 0.28, 0, 0, 0, 0, 0.24, 0.52, 0.24, coatCol, 0.14);
  place(snowBatch, sharedTorus, 0, 0.52, 0, Math.PI * 0.5, 0, 0, 0.16, 0.16, 0.22, '#fffaf6', 0.06);

  // Cute round head & rosy cheeks
  place(feltBatch, sharedUnitSphere, 0, 0.67, 0, 0, 0, 0, 0.18, 0.17, 0.18, '#ffe6d8', 0.08);
  place(feltBatch, sharedLowSphere, -0.065, 0.67, 0.165, 0, 0, 0, 0.02, 0.02, 0.018, '#4e3b43', 0);
  place(feltBatch, sharedLowSphere, 0.065, 0.67, 0.165, 0, 0, 0, 0.02, 0.02, 0.018, '#4e3b43', 0);
  place(feltBatch, sharedLowSphere, -0.105, 0.64, 0.15, 0, 0, 0, 0.03, 0.02, 0.018, '#f5a5b6', 0);
  place(feltBatch, sharedLowSphere, 0.105, 0.64, 0.15, 0, 0, 0, 0.03, 0.02, 0.018, '#f5a5b6', 0);

  // Tall whimsical pointed felt hat + snow pom-pom
  place(feltBatch, sharedCone, 0, 0.99, -0.03, -0.16, 0, 0.1, 0.21, 0.48, 0.21, hatCol, 0.1);
  place(snowBatch, sharedLowSphere, 0.03, 1.22, -0.07, 0, 0, 0, 0.06, 0.06, 0.06, '#fffdfb', 0.04);

  // Wooden lantern rod held out to the side + glowing mini lantern
  place(feltBatch, sharedUnitCyl, 0.22, 0.46, 0.16, 0.65, 0, -0.58, 0.018, 0.42, 0.018, '#8a624a', 0);
  place(feltBatch, sharedUnitCyl, 0.36, 0.53, 0.29, 0, 0, 0, 0.065, 0.025, 0.065, '#b88f58', 0);
  place(glowBatch, sharedUnitCyl, 0.36, 0.46, 0.29, 0, 0, 0, 0.052, 0.11, 0.052, '#ffe89c', 0);
  place(feltBatch, sharedUnitCyl, 0.36, 0.39, 0.29, 0, 0, 0, 0.062, 0.022, 0.062, '#b88f58', 0);

  const bulbWorld = new THREE.Vector3(0.36 * sc, 0.46 * sc, 0.29 * sc).applyMatrix4(baseMatrix);
  bulbs.push({ pos: bulbWorld, color: '#ffe596', size: 1.35 });

  return new THREE.Vector3(0.32 * sc, 0.32 * sc, 0.36 * sc).applyMatrix4(baseMatrix);
}

/**
 * Adds a snow-dusted pastel felt flower bush (for Act 1 cottage doorsteps).
 */
export function addSnowyFlowerBush(
  feltBatch: GeometryBatch,
  snowBatch: GeometryBatch,
  x: number,
  y: number,
  z: number,
  scale = 1.0,
  seed = 1
): void {
  const leafColors = ['#8fb59c', '#7fa68d', '#9bc0a8'];
  const flowerColors = ['#f6b4c4', '#fff2d6', '#c8bce8', '#b7e2dc'];

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + seed;
    const r = (0.18 + (i % 2) * 0.08) * scale;
    const lx = x + Math.cos(a) * r;
    const lz = z + Math.sin(a) * r;
    feltBatch.add(
      sharedLowSphere,
      composeMatrix(lx, y + 0.15 * scale, lz, 0, a, 0, 0.22 * scale, 0.17 * scale, 0.22 * scale),
      leafColors[i % leafColors.length],
      0.16
    );
  }
  // Snow cushion cap on top of foliage
  snowBatch.add(
    sharedLowSphere,
    composeMatrix(x, y + 0.27 * scale, z, 0, 0, 0, 0.31 * scale, 0.13 * scale, 0.31 * scale),
    '#fffcfa',
    0.08
  );

  // Cute 5-dot pastel felt blossoms peeking through
  for (let f = 0; f < 5; f++) {
    const a = (f / 5) * Math.PI * 2 + seed * 1.7;
    const fx = x + Math.cos(a) * 0.28 * scale;
    const fz = z + Math.sin(a) * 0.28 * scale;
    const fy = y + (0.2 + (f % 2) * 0.07) * scale;
    const col = flowerColors[(f + seed) % flowerColors.length];
    feltBatch.add(
      sharedLowSphere,
      composeMatrix(fx, fy, fz, 0, 0, 0, 0.068 * scale, 0.055 * scale, 0.068 * scale),
      col,
      0.04
    );
    feltBatch.add(
      sharedLowSphere,
      composeMatrix(fx, fy + 0.015 * scale, fz + 0.015 * scale, 0, 0, 0, 0.028 * scale, 0.028 * scale, 0.028 * scale),
      '#ffe59d',
      0
    );
  }
}

// Pre-built scalloped pine tier geometry cache for lush background enclosure forests
const bgTierGeos: THREE.BufferGeometry[] = [];
const bgSnowGeos: THREE.BufferGeometry[] = [];

function ensureBgPineGeos() {
  if (bgTierGeos.length > 0) return;
  const tiers = [
    { rTop: 0.18, rBot: 1.35, h: 1.45, lobes: 7 },
    { rTop: 0.14, rBot: 1.05, h: 1.3, lobes: 7 },
    { rTop: 0.06, rBot: 0.75, h: 1.15, lobes: 6 },
  ];
  for (const t of tiers) {
    bgTierGeos.push(
      ringSurface(42, 12, (a, v) => {
        const lobe = 0.5 + 0.5 * Math.cos(a * t.lobes);
        const prof = Math.pow(v, 0.82);
        const rBase = THREE.MathUtils.lerp(t.rTop, t.rBot, prof) * (0.88 + 0.15 * lobe * v);
        // 180-degree plush rolled hem at bottom v > 0.84
        const hem = v > 0.84 ? Math.sin(((v - 0.84) / 0.16) * Math.PI) * 0.08 : 0;
        const tuck = v > 0.92 ? ((v - 0.92) / 0.08) * 0.12 : 0;
        const r = Math.max(0.02, rBase + hem - tuck);
        const y = (1 - v) * t.h - lobe * 0.11 * v;
        return { x: Math.cos(a) * r, y, z: Math.sin(a) * r, shade: 0.84 + 0.18 * lobe };
      })
    );
    bgSnowGeos.push(
      ringSurface(42, 10, (a, v) => {
        const lobe = 0.5 + 0.5 * Math.cos(a * t.lobes);
        const vCap = v * 0.86;
        const r =
          THREE.MathUtils.lerp(t.rTop * 1.02, t.rBot * 1.04, Math.pow(vCap, 0.8)) *
          (0.89 + 0.15 * lobe * vCap);
        const thick = Math.sin(v * Math.PI) * 0.13;
        const y = (1 - vCap) * t.h + 0.06 + thick - lobe * 0.1 * vCap;
        return { x: Math.cos(a) * r, y, z: Math.sin(a) * r, shade: 0.94 + 0.06 * lobe };
      })
    );
  }
}

/**
 * Adds a plush snow-hooded winter pine tree into `feltBatch` and `snowBatch` (used to form dense
 * multi-layered forest curtains behind cottages, mushrooms, and plaza perimeter so horizon NEVER leaks).
 */
export function addSnowHoodedPine(
  glazeBatch: GeometryBatch,
  snowBatch: GeometryBatch,
  x: number,
  y: number,
  z: number,
  scale = 1.0,
  foliageColor = '#b7d7d4',
  rotY = 0
): void {
  ensureBgPineGeos();
  // Set the trunk low so that the lowest tier meets the snow.
  glazeBatch.add(
    sharedUnitCyl,
    composeMatrix(x, y + 0.14 * scale, z, 0, rotY, 0, 0.16 * scale, 0.4 * scale, 0.16 * scale),
    '#7d5945',
    0.2
  );
  const heights = [0.04, 0.88, 1.66];
  for (let i = 0; i < 3; i++) {
    const m = composeMatrix(x, y + heights[i] * scale, z, 0, rotY + i * 0.45, 0, scale, scale, scale);
    glazeBatch.add(bgTierGeos[i], m, foliageColor, 0.12);
    snowBatch.add(bgSnowGeos[i], m, '#f7f4f8', 0.08);
  }
}

const ORNAMENT_PALETTE: Record<OrnamentColor, string> = {
  pink: '#f6aec2',
  mint: '#a5e0d6',
  lavender: '#cab4ef',
  gold: '#f9d689',
};

const sharedCardFrameGeo = createBeveledBox(0.36, 0.44, 0.026, 0.01, 2);
const sharedCardPhotoGeo = new THREE.BoxGeometry(0.29, 0.29, 0.03);
const sharedClipGeo = createBeveledBox(0.045, 0.12, 0.045, 0.008, 2);

/**
 * Builds an interactive 3D miniature Polaroid wish card (with glowing pastel photo center
 * and optional tiny wooden clothespin or gold ribbon) for world vignettes and the Wishing Tree!
 */
export function createInteractivePolaroidNode(
  ornamentColor: OrnamentColor,
  withClip = true,
  scale = 1.0
): THREE.Group {
  const group = new THREE.Group();
  group.scale.setScalar(scale);

  const frameMat = new THREE.MeshStandardMaterial({
    color: '#fff8ee',
    roughness: 0.65,
    metalness: 0.04,
    emissive: new THREE.Color('#ffe9c4'),
    emissiveIntensity: 0.24,
  });
  const frameMesh = new THREE.Mesh(sharedCardFrameGeo, frameMat);
  frameMesh.castShadow = true;
  group.add(frameMesh);

  const photoTint = new THREE.Color(ORNAMENT_PALETTE[ornamentColor] || ORNAMENT_PALETTE.pink);
  const photoMat = new THREE.MeshStandardMaterial({
    color: photoTint,
    roughness: 0.42,
    metalness: 0.05,
    emissive: photoTint.clone().lerp(new THREE.Color('#ffe6a3'), 0.42),
    emissiveIntensity: 0.72,
  });
  const photoMesh = new THREE.Mesh(sharedCardPhotoGeo, photoMat);
  photoMesh.position.set(0, 0.035, 0.002);
  photoMesh.name = 'postcard-print';
  group.add(photoMesh);

  if (withClip) {
    const clipMat = new THREE.MeshStandardMaterial({
      color: '#cfa074',
      roughness: 0.75,
      metalness: 0.05,
    });
    const clipMesh = new THREE.Mesh(sharedClipGeo, clipMat);
    clipMesh.position.set(0, 0.23, 0.01);
    group.add(clipMesh);
  }

  return group;
}

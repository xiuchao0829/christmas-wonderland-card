import * as THREE from 'three';
import { TREE_CENTER } from './splinePath';
import { DEFAULT_WISHES } from '../data/defaultWishes';
import { resolveWishPhotoUrl } from '../utils/polaroidArt';
import { GeometryBatch, createBeveledBox } from './sculptKit';
import type { OrnamentColor, WishCard } from '../types/wish';
import type { MountedTreeWishNode, TreeWishAnchorSlot } from './act4WishingTree';

const BAUBLE_COLORS: Record<OrnamentColor, string> = {
  pink: '#f39b9d',
  mint: '#8cd8cd',
  lavender: '#bb99db',
  gold: '#ffce83',
};

function makeFrame() {
  const batch = new GeometryBatch();
  const frame = createBeveledBox(0.41, 0.468, 0.014, 0.005, 3);
  const jaw = createBeveledBox(0.039, 0.103, 0.024, 0.004, 3);
  const pin = new THREE.CylinderGeometry(0.007, 0.007, 0.045, 10);
  const spring = new THREE.TorusGeometry(0.011, 0.003, 6, 12);
  batch.add(frame, undefined, '#fffbf2');
  batch.add(jaw, new THREE.Matrix4().makeTranslation(0, 0.247, 0.019), '#cf874c');
  batch.add(jaw, new THREE.Matrix4().makeTranslation(0, 0.247, -0.019), '#a2663b');
  batch.add(pin, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, 0.25, 0), '#9f672e');
  batch.add(spring, new THREE.Matrix4().makeTranslation(0, 0.25, 0.032), '#ffce72');
  for (const part of [frame, jaw, pin, spring]) part.dispose();
  return batch.finish();
}

function makeCap() {
  const batch = new GeometryBatch();
  const collar = new THREE.CylinderGeometry(0.052, 0.072, 0.065, 16);
  const band = new THREE.TorusGeometry(0.065, 0.009, 6, 18);
  const loop = new THREE.TorusGeometry(0.04, 0.01, 6, 14);
  batch.add(collar, new THREE.Matrix4().makeTranslation(0, 0.222, 0), '#ffd189');
  batch.add(band, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.207, 0), '#ffdb91');
  batch.add(loop, new THREE.Matrix4().makeTranslation(0, 0.279, 0), '#e6bf85');
  for (const part of [collar, band, loop]) part.dispose();
  return batch.finish();
}

// Each hanging photo uses one square in the same small texture. Repeated cards share
// one decode, and a changed wish list can replace photos without replacing materials.
class WishPrints {
  readonly texture: THREE.CanvasTexture;
  readonly plane = new THREE.PlaneGeometry(0.348, 0.348).translate(0, 0.025, 0.010);
  readonly material: THREE.MeshBasicMaterial;
  private readonly context: CanvasRenderingContext2D;
  private readonly columns: number;
  private readonly size = 256;
  private generation = 0;

  constructor(capacity: number) {
    this.columns = Math.ceil(Math.sqrt(capacity));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = this.columns * this.size;
    this.context = canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.material = new THREE.MeshBasicMaterial({ map: this.texture, color: '#fffdf6' });

    const tiles = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    for (let i = 0; i < capacity; i++) {
      tiles.setXY(i, i % this.columns, this.columns - 1 - Math.floor(i / this.columns));
    }
    this.plane.setAttribute('tile', tiles);
    this.material.onBeforeCompile = shader => {
      shader.uniforms.tilesWide = { value: this.columns };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 tile;\nuniform float tilesWide;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (tile + 0.035 + uv * 0.93) / tilesWide;');
    };
  }

  setPhotos(photos: string[]) {
    const generation = ++this.generation;
    const { context, size, columns } = this;
    context.fillStyle = '#c69968';
    context.fillRect(0, 0, context.canvas.width, context.canvas.height);
    this.texture.needsUpdate = true;
    const targets = new Map<string, number[]>();
    photos.forEach((url, i) => {
      const src = resolveWishPhotoUrl(url);
      if (!targets.has(src)) targets.set(src, []);
      targets.get(src)!.push(i);
    });
    for (const [url, indices] of targets) {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.decoding = 'async';
      image.onload = () => {
        if (generation !== this.generation) return;
        const side = Math.min(image.naturalWidth, image.naturalHeight);
        if (side === 0) return;
        for (const i of indices) {
          context.drawImage(image,
            (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side,
            i % columns * size, Math.floor(i / columns) * size, size, size);
        }
        this.texture.needsUpdate = true;
      };
      image.onerror = () => {
        if (generation !== this.generation) return;
        image.onerror = null;
        image.src = resolveWishPhotoUrl('preset://wishing-tree');
      };
      image.src = url;
    }
  }

  dispose() {
    this.generation++;
    this.texture.dispose();
  }
}

// The tree lights travel from the crown to the gifts. Compute a single
// brightness for each whole ornament, including the paper and its print.
function applyCascade(shader: THREE.WebGLProgramParametersWithUniforms, illumination: { value: number }) {
  shader.uniforms.uIllumination = illumination;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      uniform float uIllumination;
      varying float vLit;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      float delay = .8 * (1. - clamp(instanceMatrix[3].y / 14.2, 0., 1.));
      vLit = smoothstep(delay, delay + .14, uIllumination);`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vLit;');
}

function pearlMaterial(illumination: { value: number }) {
  const material = new THREE.MeshPhysicalMaterial({
    roughness: 0.19,
    metalness: 0.12,
    clearcoat: 0.95,
    clearcoatRoughness: 0.12,
    iridescence: 0.36,
    iridescenceIOR: 1.45,
    envMapIntensity: 1.1,
  });
  material.onBeforeCompile = shader => {
    applyCascade(shader, illumination);
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        float facing = clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
        float rim = pow(1. - facing, 2.);
        vec3 pearlTint = mix(vec3(1., .72, .52), vec3(.53, .81, 1.), normal.y * .5 + .5);
        float gold = smoothstep(.17, .36, diffuseColor.g - diffuseColor.b);
        float gleam = pow(max(0., dot(normal, normalize(vec3(-.39, .62, .75)))), 62.);
        float glint = pow(max(0., dot(normal, normalize(vec3(.42, .52, .83)))), 125.);
        float bounce = exp(-pow(abs(normal.y + .51) * 4.6, 2.));
        outgoingLight *= (.73 + .27 * facing) * mix(.64, 1., vLit);
        outgoingLight += pearlTint * (.055 + .41 * rim + bounce * .32) * (.57 + .43 * vLit);
        outgoingLight += (gleam + .57 * glint) * vec3(1.68, 1.27, .94) * (.52 + .48 * vLit);
        outgoingLight += vec3(1.6, .63, .13) * pow(facing, 4.) * (.06 + gold) * vLit;
        #include <opaque_fragment>
      `);
  };
  return material;
}

// Bearing, shelf height, twist around the clip, and resting tilt in radians / metres.
const STATIONS = [
  [-.34, 4.8, .09, -.17], [.56, 7.9, -.13, .21], [-.85, 6.2, .23, .115],
  [.68, 3.1, -.24, -.14], [2.44, 4.7, .15, .14], [3.04, 9.4, -.22, -.13],
];
function chooseStations(slots: TreeWishAnchorSlot[]) {
  const available = slots.filter(s => s.isPolaroidStyle || s.isHeroSlot);
  const selected: TreeWishAnchorSlot[] = [];
  for (const [angle, height] of STATIONS) {
    if (!available.length) break;
    const score = (s: TreeWishAnchorSlot) => s.isHeroSlot ? -100 :
      Math.abs(s.position.y - height) + 4 * (1 - Math.cos(s.outwardYaw - angle));
    const best = available.reduce((a, b) => score(a) < score(b) ? a : b);
    selected.push(best);
    available.splice(available.indexOf(best), 1);
  }
  return selected;
}

// The returned array is exclusively interactive mail. The glass ornaments use
// stable slots of their own; they never act as copies of somebody's letter.
export class TreeOrnaments extends THREE.Group {
  private readonly hitShape = new THREE.BoxGeometry(0.44, 0.505, 0.054);
  private readonly invisible = new THREE.MeshBasicMaterial({ visible: false });
  private readonly prints: WishPrints;
  private readonly cards: THREE.InstancedMesh;
  private readonly pictures: THREE.InstancedMesh;
  private readonly threads: THREE.InstancedMesh;
  private readonly pearls: THREE.InstancedMesh;
  private readonly caps: THREE.InstancedMesh;
  private readonly stations: TreeWishAnchorSlot[];
  private readonly illumination = { value: 1 };
  private mounted: MountedTreeWishNode[] = [];

  constructor(private readonly slots: TreeWishAnchorSlot[]) {
    super();
    this.stations = chooseStations(slots);
    const cardCount = Math.max(1, this.stations.length);
    const pearlCount = slots.length;
    this.prints = new WishPrints(cardCount);
    this.pictures = new THREE.InstancedMesh(this.prints.plane, this.prints.material, cardCount);
    this.cards = new THREE.InstancedMesh(makeFrame(), new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.68, emissive: '#ffdcac', emissiveIntensity: 0.16,
    }), cardCount);
    this.threads = new THREE.InstancedMesh(new THREE.CylinderGeometry(.014, .014, 1, 6), new THREE.MeshStandardMaterial({
      color: '#efbf6b', roughness: .38, metalness: .32,
    }), cardCount);
    this.pearls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.21, 20, 14), pearlMaterial(this.illumination), pearlCount);
    this.caps = new THREE.InstancedMesh(makeCap(), new THREE.MeshStandardMaterial({
      vertexColors: true, metalness: 0.5, roughness: 0.29,
    }), pearlCount);
    for (const mesh of [this.cards, this.pictures, this.threads, this.pearls, this.caps]) {
      mesh.count = 0;
      mesh.boundingSphere = new THREE.Sphere().setFromPoints(slots.map(s => s.position));
      mesh.boundingSphere.radius += 3;
      this.add(mesh);
    }
    for (const item of [this.cards, this.pictures, this.threads, this.caps]) {
      const material = item.material as THREE.Material;
      const compile = material.onBeforeCompile;
      const key = material.customProgramCacheKey();
      material.customProgramCacheKey = () => key + '-tree-cascade';
      material.onBeforeCompile = (shader, renderer) => {
        compile.call(material, shader, renderer);
        applyCascade(shader, this.illumination);
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
          outgoingLight *= mix(.66, 1., vLit);
          #include <opaque_fragment>
        `);
      };
    }
    this.placePearls();
    for (const mesh of [this.cards, this.pictures, this.threads]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
  }

  setIllumination(progress: number) {
    this.illumination.value = THREE.MathUtils.clamp(progress, 0, 1);
  }

  private placePearls() {
    const palette = [BAUBLE_COLORS.pink, BAUBLE_COLORS.mint, BAUBLE_COLORS.lavender];
    let index = 0;
    for (const slot of this.slots) {
      if (slot.isPolaroidStyle || slot.isHeroSlot) continue;
      const transform = new THREE.Matrix4().makeScale(slot.scale, slot.scale, slot.scale).setPosition(slot.position);
      this.pearls.setMatrixAt(index, transform);
      this.caps.setMatrixAt(index, transform);
      const color = slot.slotIndex % 3 === 0 ? BAUBLE_COLORS.gold : palette[index % 3];
      this.pearls.setColorAt(index++, new THREE.Color(color));
    }
    this.pearls.count = this.caps.count = index;
    this.pearls.instanceMatrix.needsUpdate = this.caps.instanceMatrix.needsUpdate = true;
    if (this.pearls.instanceColor) this.pearls.instanceColor.needsUpdate = true;
  }

  sync(wishes: WishCard[], heroId?: string | null): MountedTreeWishNode[] {
    for (const m of this.mounted) this.remove(m.root);
    this.mounted = [];
    const ordered = [...new Map(wishes.map(w => [w.id, w])).values()];
    for (const [index, wish] of ordered.slice(0, this.stations.length).entries()) {
      const anchor = this.stations[index];
      const isHero = wish.id === heroId;
      const baseScale = isHero ? 4.55 : index === 0 ? 3.95 : 2.63;
      const [outwardYaw, , twist, tilt] = STATIONS[index];
      const outward = new THREE.Vector3(Math.sin(outwardYaw), 0, Math.cos(outwardYaw));
      // Bring the enlarged print forward past the snow shelf. Keep a separate
      // logical slot so the arrival animation targets its actual center.
      const radius = Math.hypot(anchor.position.x - TREE_CENTER.x, anchor.position.z - TREE_CENTER.z);
      const position = TREE_CENTER.clone().addScaledVector(outward, radius + (isHero ? 1.08 : .83));
      position.y = anchor.position.y;
      const slot: TreeWishAnchorSlot = {
        ...anchor, position, outwardYaw, isHeroSlot: index === 0, isPolaroidStyle: true, scale: baseScale,
      };
      const root = new THREE.Group();
      root.position.copy(position);
      root.rotation.set(0, outwardYaw + twist, tilt, 'YXZ');
      const facing = new THREE.Vector3(0,0,1).applyQuaternion(root.quaternion);
      root.scale.setScalar(baseScale);
      root.userData = { treeWishId: wish.id, wish, isHeroSlot: isHero };
      const hit = new THREE.Mesh(this.hitShape, this.invisible);
      hit.raycast = (raycaster, hits) => {
        if (root.visible && facing.dot(raycaster.ray.direction) < 0 && outward.dot(raycaster.ray.direction) < 0) {
          THREE.Mesh.prototype.raycast.call(hit, raycaster, hits);
        }
      };
      root.add(hit);
      this.add(root);
      this.mounted.push({ wish, slot, root, baseScale, tilt, pulsePhase: index * 1.83 });
    }
    this.prints.setPhotos(this.mounted.map(node => node.wish.photoUrl));
    this.cards.count = this.pictures.count = this.threads.count = this.mounted.length;
    return this.mounted;
  }

  override updateMatrixWorld(force?: boolean) {
    super.updateMatrixWorld(force);
    for (let i = 0; i < this.mounted.length; i++) {
      const { root, baseScale } = this.mounted[i];
      const m = root.visible ? root.matrix : HIDDEN;
      this.cards.setMatrixAt(i, m);
      this.pictures.setMatrixAt(i, m);
      // Stretch each silk thread from the fixed bough to its swinging wooden peg.
      peg.set(0, 0.29, 0).applyMatrix4(root.matrix);
      hook.copy(root.position).lerp(TREE_CENTER, .55);
      hook.y = root.position.y + .50 + .313 * baseScale;
      direction.subVectors(hook, peg);
      threadScale.set(1, direction.length(), 1);
      threadRotation.setFromUnitVectors(UP, direction.normalize());
      thread.compose(peg.lerp(hook, .5), threadRotation, threadScale);
      this.threads.setMatrixAt(i, root.visible ? thread : HIDDEN);
    }
    this.cards.instanceMatrix.needsUpdate = true;
    this.pictures.instanceMatrix.needsUpdate = true;
    this.threads.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.hitShape.dispose();
    this.invisible.dispose();
    this.prints.dispose();
    for (const mesh of [this.cards, this.pictures, this.threads, this.pearls, this.caps]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
  }
}

const HIDDEN = new THREE.Matrix4().makeTranslation(0, -200, 0);
const UP = new THREE.Vector3(0, 1, 0);
const peg = new THREE.Vector3(), hook = new THREE.Vector3(), direction = new THREE.Vector3();
const threadScale = new THREE.Vector3(), threadRotation = new THREE.Quaternion(), thread = new THREE.Matrix4();

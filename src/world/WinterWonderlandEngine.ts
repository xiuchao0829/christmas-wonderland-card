import { GuideTrail } from './guideTrail';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { TreeFinale } from './treeFinale';
import { PineBatches, pineMaterial } from './glazedPines';
import { fiberMaterial, scatterTufts } from './fibers';
import { bakeLightField, receiveWarmLight } from './lightField';
import { ContactAndFocus, PrintGrade } from './miniatureLens';

import {
  TREE_CENTER,
  getGroundHeight,
  getNearestPathInfo,
  getPathFrame,
  sampleAtmosphereAt,
} from './splinePath';
import {
  GeometryBatch,
  createSoftStar,
} from './sculptKit';
import {
  createBiolumMushroomMaterial,
  createCodeHdrEnvironment,
  createCrystalIceMaterial,
  createFeltMaterial,
  createPearlMaterial,
  createPlushSnowMaterial,
  createPointHalos,
  createSharedGrainField,
  createSkyDomeMesh,
  createUnifiedGroundMaterial,
  type DreamSharedUniforms,
  type HaloPointInput,
} from './dreamMaterials';
import {
  buildAct1Alley,
  type AnimatedCableCar,
  type SmokePuff,
  type VignetteAnchor,
} from './act1Alley';
import { capMaterial, groveSprites } from './groveLight';
import { buildAct2Mushrooms } from './act2Mushrooms';
import { buildAct3CandyPines, type SwayingGarlandItem } from './act3CandyPines';
import {
  buildAct4WishingTree,
  type MountedTreeWishNode,
} from './act4WishingTree';
import { createInteractivePolaroidNode } from './propsAndCharacters';
import { VIGNETTE_SPOTS } from '../data/defaultWishes';
import type { VignetteSpotInfo, WishCard } from '../types/wish';
import { resolveWishPhotoUrl } from '../utils/polaroidArt';
import { musicBoxAudio } from '../utils/musicBoxAudio';

export interface ActiveCalloutScreenState {
  id: string;
  title: string;
  hint: string;
  x: number;
  y: number;
  wish: WishCard;
}

export interface EngineTelemetry {
  u: number;
  mode: 'walk' | 'plaza';
  lighting: boolean;
  actId: 1 | 2 | 3 | 4;
  actName: string;
  actSubtitle: string;
  activeCallout: ActiveCalloutScreenState | null;
}

export interface EngineCallbacks {
  onTelemetry: (state: EngineTelemetry) => void;
  onSelectWish: (wish: WishCard, sourceLabel?: string) => void;
}

export class WinterWonderlandEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private lensPass: ShaderPass;
  private sections: { mesh: THREE.Mesh; bounds: THREE.Box3 }[] = [];
  private readonly groveTime = { value: 0 };
  private pixelHeight = { value: 800 };

  private sharedUniforms: DreamSharedUniforms;
  private disposableResources: Array<{ dispose: () => void }> = [];
  private skyDome!: THREE.Mesh;

  // Lighting
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private frontFillLight: THREE.DirectionalLight;
  private starLight: THREE.PointLight;

  // Guiding Star + Stardust Trail
  private guidingStarGroup: THREE.Group;
  private guidingStarPos = new THREE.Vector3();
  private readonly guideTrail: GuideTrail;
  private readonly previousGuide = new THREE.Vector3();
  private readonly guideDelta = new THREE.Vector3();
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private bank = 0;

  // Dynamic Scene Elements
  private cableCars: AnimatedCableCar[] = [];
  private smokePuffs: SmokePuff[] = [];
  private swayingItems: SwayingGarlandItem[] = [];
  private pauseUntil = 0;
  private releasedStop?: VignetteAnchor;
  private returnProgress = 0;

  returnToPath() {
    if (this.mode !== 'walk') return;
    const stop = this.vignettes.find(v => v.u - this.u > .014 && v.u - this.u < .064);
    if (!stop || stop === this.releasedStop) return;
    this.releasedStop = stop;
    this.returnProgress = 0;
    this.pauseUntil = 0;
    this.targetU = this.u;
  }
  private vignettes: VignetteAnchor[] = [];
  private allVignettes: VignetteAnchor[] = [];
  private journeyCards: WishCard[] | null = null;
  private framingPines: ReturnType<typeof buildAct4WishingTree>['framingPines'] = [];
  private crownStarMesh!: THREE.Mesh;
  private finale: TreeFinale;
  private ornaments!: ReturnType<typeof buildAct4WishingTree>['wishContainer'];
  private treeSlotsSync!: (wishes: WishCard[], heroWishId?: string | null) => MountedTreeWishNode[];
  private mountedTreeWishes: MountedTreeWishNode[] = [];

  // Flying Wish Ascent Animation
  private flyingWishAnim: {
    node: THREE.Group;
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    progress: number;
    wish: WishCard;
  } | null = null;

  // Wishes Data
  private wishes: WishCard[] = [];
  private sharedWishId: string | null = null;
  private sharedWishAutoRevealed = false;

  // Navigation & Camera State
  private u = 0.008;
  private targetU = 0.008;
  private uVelocity = 0;
  private mode: 'walk' | 'plaza' = 'walk';
  private plazaBlend = 0; // 0 = walk spline camera, 1 = 360° spherical orbit around Giant Tree

  // 360° Plaza Orbit State (framed at 22.8m so trunk+gifts+mushrooms AND top Crown Star + starry sky all fit heroically!)
  private orbitTheta = 0.0; // radians around tree (+Z front = 0)
  private targetOrbitTheta = 0.0;
  private orbitPhi = 1.515; // polar angle from +Y
  private targetOrbitPhi = 1.515;
  private orbitRadius = 24.8;
  private targetOrbitRadius = 24.8;

  // Subtle Mouse / Touch Parallax & Pointer Interaction
  private lookParallax = new THREE.Vector2(0, 0);
  private targetParallax = new THREE.Vector2(0, 0);
  private isPointerDown = false;
  private pointerMovedDist = 0;
  private lastPointer = new THREE.Vector2();
  private lastTouchY = 0;
  private pinchStartDist = 0;
  private pinchStartRadius = 15.6;
  private keysDown = new Set<string>();

  private raycaster = new THREE.Raycaster();
  private hoveredWishObject: THREE.Object3D | null = null;

  private rafId = 0;
  private clock = new THREE.Clock();
  private disposed = false;
  private lastTelemetryTime = 0;
  private shadowPosition = new THREE.Vector3(0, -10, 0);

  constructor(
    container: HTMLElement,
    initialWishes: WishCard[],
    sharedWishId: string | null,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.wishes = initialWishes;
    this.sharedWishId = sharedWishId;
    this.callbacks = callbacks;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    // 1. WebGL2 Renderer with Soft Shadow Map & Retina Pixel-Count Cap
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.computeOptimalDpr(width, height));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.pixelHeight.value = this.renderer.domElement.height;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Fog & Responsive Lilliputian Camera
    this.scene = new THREE.Scene();
    const initMood = sampleAtmosphereAt(0);
    this.scene.fog = new THREE.FogExp2(initMood.horizon.getHex(), initMood.fogDensity);

    this.camera = new THREE.PerspectiveCamera(
      this.computeResponsiveFov(width / Math.max(1, height)),
      width / Math.max(1, height),
      0.2,
      230
    );

    this.sharedUniforms = {
      uTime: { value: 0 },
      uSkyTop: { value: initMood.skyTop.clone() },
      uSkyMid: { value: initMood.skyMid.clone() },
      uSkyHorizon: { value: initMood.horizon.clone() },
      uStarVis: { value: initMood.starVisibility },
      uRippleCenter: { value: new THREE.Vector3(0, 0, -56) },
    };

    // Pure-code 256x128 HalfFloat HDR reflection probe
    const hdrEnv = createCodeHdrEnvironment();
    this.scene.environment = hdrEnv;
    this.scene.environmentIntensity = 0.36;
    this.disposableResources.push(hdrEnv);

    // Camera-locked Infinite Sky Dome (never clips on 360° orbit!)
    this.skyDome = createSkyDomeMesh(this.sharedUniforms);
    this.scene.add(this.skyDome);

    // 3. Three-Layer Sunlit Pastel Lighting Rig (zero harsh black shadows!)
    this.hemiLight = new THREE.HemisphereLight(
      initMood.hemiSky.getHex(),
      initMood.hemiGround.getHex(),
      initMood.hemiIntensity
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(initMood.sunColor.getHex(), initMood.sunIntensity);
    this.sunLight.castShadow = true;
    const isMobile = Math.min(width, height) < 768;
    this.sunLight.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
    this.sunLight.shadow.camera.near = 1.0;
    this.sunLight.shadow.camera.far = 68;
    const dShadow = 16;
    this.sunLight.shadow.camera.left = -dShadow;
    this.sunLight.shadow.camera.right = dShadow;
    this.sunLight.shadow.camera.top = dShadow;
    this.sunLight.shadow.camera.bottom = -dShadow;
    this.sunLight.shadow.bias = -0.00028;
    this.sunLight.shadow.normalBias = 0.024;
    this.sunLight.shadow.intensity = 0.82;
    this.sunLight.shadow.radius = 2.5;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight('#c3d6ff', 0.58);
    this.rimLight.position.set(14, 18, -25);
    this.scene.add(this.rimLight);

    this.frontFillLight = new THREE.DirectionalLight('#ffe2d4', 0.25);
    this.frontFillLight.position.set(-6, 7, 22);
    this.scene.add(this.frontFillLight);

    // 4. Build Procedural Materials & Sculpt All 4 Acts
    this.finale = new TreeFinale(this.scene, this.pixelHeight, this.sharedUniforms.uTime);
    this.disposableResources.push(this.finale);
    this.buildEntireWorld();

    // 5. Guiding Star (`引路星`) + Dynamic PointLight + Golden Stardust Trail
    this.guidingStarGroup = this.createGuidingStarNode();
    this.starLight = new THREE.PointLight('#ffb34f', 0.62, 3.4, 1.5);
    this.guidingStarGroup.add(this.starLight);
    this.guidingStarGroup.visible = false;
    this.scene.add(this.guidingStarGroup);

    this.guideTrail = new GuideTrail(this.pixelHeight);
    this.scene.add(this.guideTrail.points);
    this.disposableResources.push(this.guideTrail);
    this.createFallingBokehSnowSystem();

    // Only the scene target needs multisampling and a readable depth buffer.
    // Both shader passes swap buffers, so RenderPass always writes to target 2.
    this.composer = new EffectComposer(this.renderer);
    const target = this.composer.readBuffer;
    target.samples = 4;
    target.depthTexture = new THREE.DepthTexture(target.width, target.height);
    this.composer.writeBuffer.depthBuffer = false;
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.lensPass = new ShaderPass(ContactAndFocus);
    this.lensPass.uniforms.tDepth.value = target.depthTexture;
    this.lensPass.uniforms.clipping.value.set(this.camera.near, this.camera.far);
    this.composer.addPass(this.lensPass);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.385, 0.49, 1.23);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new ShaderPass(PrintGrade));

    // 7. Attach Input Listeners & Start Frame Loop
    this.bindEvents();
    this.updateCameraImmediate();
    this.animate();
  }

  private computeOptimalDpr(w: number, h: number): number {
    const raw = window.devicePixelRatio || 1;
    const isMobile = Math.min(w, h) < 768;
    const maxPixels = isMobile ? 1_050_000 : 2_250_000;
    const maxDpr = isMobile ? 1.5 : 2;
    const capByPixels = Math.sqrt(maxPixels / Math.max(1, w * h));
    return Math.min(raw, maxDpr, Math.max(1, capByPixels));
  }

  private computeResponsiveFov(aspect: number): number {
    return 54 - 5 * THREE.MathUtils.smoothstep(aspect, 0.6, 1.32) + 6 * (1 - THREE.MathUtils.smoothstep(aspect, .41, .56));
  }

  private buildEntireWorld(): void {
    const grainTex = createSharedGrainField();
    this.disposableResources.push(grainTex);

    const groundMat = createUnifiedGroundMaterial(grainTex, this.sharedUniforms);
    const feltMat = createFeltMaterial(grainTex, {
      roughness: 0.84,
      sheenStrength: 0.34,
      autoDetectBrass: true,
    });
    const snowMat = createPlushSnowMaterial(grainTex, true);
    const mushMat = createBiolumMushroomMaterial(grainTex);
    const pearlMat = createPearlMaterial();
    const crystalMat = createCrystalIceMaterial();
    const pines = new PineBatches();
    const glaze = pineMaterial(false, grainTex);
    const icing = pineMaterial(true, grainTex);
    this.disposableResources.push(glaze, icing);
    const glowMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      side: THREE.DoubleSide,
      emissive: new THREE.Color('#ffad48'),
      emissiveIntensity: 2.05,
      roughness: 0.32,
    });

    glowMat.onBeforeCompile = shader => {
      shader.uniforms.illumination = this.finale.light;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float illumination;')
        .replace('#include <emissivemap_fragment>', `
          vec3 pos = cameraPosition - (vec4(vViewPosition,0.) * viewMatrix).xyz;
          float trigger = .8 * (1. - clamp(pos.y/14.2, 0., 1.));
          float brightness = pos.z < -110. ? smoothstep(0.,.13,illumination-trigger) : 1.;
          totalEmissiveRadiance *= vec3(1.6, 1.15, .92) * (.55 + .45 * diffuseColor.rgb) * brightness;
        `);
    };
    this.disposableResources.push(
      groundMat,
      feltMat,
      snowMat,
      mushMat,
      pearlMat,
      crystalMat,
      glowMat
    );

    // 1. Unified High-Detail Snow & Ice-Stream Terrain Mesh
    const terrainGeo = this.buildTerrainGeometry();
    const terrainMesh = new THREE.Mesh(terrainGeo, groundMat);
    terrainMesh.receiveShadow = true;
    this.scene.add(terrainMesh);
    this.disposableResources.push(terrainGeo);

    // Shared Batches across all 4 Acts (massive sculptural detail -> tiny draw calls!)
    const feltBatch = new GeometryBatch();
    const snowBatch = new GeometryBatch();
    const mushBatch = new GeometryBatch();
    const glowBatch = new GeometryBatch();
    const bulbs: HaloPointInput[] = [];

    // Act 1: Felt Cottage Alley + Red Cable Cars + Mailbox & Scarf Snowman Vignettes
    const flowers = new GeometryBatch();
    // Keep the petals soft at rest without defocusing the card or the window.
    const petals = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: .79, metalness: 0, envMapIntensity: .32,
    });
    petals.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 N = normalize(inverseTransformDirection(normal, viewMatrix));
        vec3 key = normalize(vec3(-.48,.83,.38));
        float soft = smoothstep(-.54,.95,dot(N,key));
        float sheen = pow(max(0.,dot(normal,normalize(mat3(viewMatrix)*key+normalize(vViewPosition)))),12.);
        outgoingLight = .63*outgoingLight + diffuseColor.rgb * (vec3(.18,.157,.20)
          + soft*vec3(.67,.59,.5)) + vec3(1.,.88,.74)*sheen*.14;
        #include <opaque_fragment>`);
    };
    petals.customProgramCacheKey = () => 'alley-petals';
    this.disposableResources.push(petals);
    const act1 = buildAct1Alley(this.scene, feltBatch, snowBatch, glowBatch, feltMat, bulbs, pines, flowers);
    this.cableCars = act1.cableCars;
    this.smokePuffs = act1.smokePuffs;

    // Act 2: Frost Arch + Bioluminescent Mushroom Cathedral + Lantern Elf & Ripple Mushroom Vignettes
    const act2 = buildAct2Mushrooms(
      this.scene,
      feltBatch,
      snowBatch,
      mushBatch,
      glowBatch,
      crystalMat,
      bulbs,
      pines
    );
    this.sharedUniforms.uRippleCenter.value.copy(act2.rippleCenter);
    const caps = capMaterial(grainTex, this.groveTime);
    const sprites = groveSprites(act2.centres, this.groveTime, this.pixelHeight);
    this.scene.add(sprites);
    this.disposableResources.push(caps, sprites.geometry, sprites.material);

    // Act 3: Marshmallow Pearl Pine Avenue + Pom-Pom Garlands + Vintage Streetlamps & Bough Clip Vignettes
    const act3 = buildAct3CandyPines(
      this.scene,
      feltBatch,
      snowBatch,
      glowBatch,
      pearlMat,
      bulbs,
      pines
    );
    this.swayingItems = act3.swayingItems;

    // Act 4: Pearl-glazed wishing tree and its snowy clearing
    const finaleStart = bulbs.length;
    const act4 = buildAct4WishingTree(
      this.scene,
      feltBatch,
      snowBatch,
      mushBatch,
      glowBatch,
      bulbs,
      this.sharedUniforms.uTime,
      icing,
      pines,
      this.finale.light
    );
    this.ornaments = act4.wishContainer;
    this.framingPines = act4.framingPines;
    this.disposableResources.push(act4);
    const field = bakeLightField(bulbs);
    this.disposableResources.push(field);
    const receivers = [groundMat, feltMat, snowMat, mushMat, glaze, icing,
      ...this.framingPines.map(({mesh}) => mesh.material)];
    for (const mat of receivers) receiveWarmLight(mat, field, this.finale.light);
    this.crownStarMesh = act4.crownStarMesh;
    const extraVignettes = this.buildExtraVignettes();
    this.allVignettes = [
      ...act1.vignettes,
      ...act2.vignettes,
      ...act3.vignettes,
      ...extraVignettes,
    ].sort((a, b) => a.u - b.u);
    this.applyActiveVignettes();
    this.treeSlotsSync = (wishes, heroId) => {
      if (this.journeyCards && this.journeyCards.length > 0) {
        return act4.syncWishesToTree(this.journeyCards, heroId);
      }
      const hero = wishes.find(w => w.id === heroId);
      const pool = wishes.filter(w => w.id !== heroId);
      const route = pool.length ? this.vignettes.map(v => pool[v.clickableObject.userData.wishIndex % pool.length]) : [];
      return act4.syncWishesToTree(hero ? [hero, ...route] : route, heroId);
    };
    this.mountedTreeWishes = this.treeSlotsSync(this.wishes, this.sharedWishId);

    this.updatePostcards();

    // Mount all merged Batch geometries (Mandatory Render-Tree Completeness guard!)
    const fibers = fiberMaterial(this.pixelHeight, this.finale.light);
    this.disposableResources.push(fibers);
    const mountBatch = (
      batch: GeometryBatch,
      mat: THREE.Material,
      castShadow: boolean,
      receiveShadow: boolean
    ) => {
      if (batch.isEmpty()) return;
      for (const geo of batch.finishSections()) {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = castShadow;
        mesh.receiveShadow = receiveShadow;
        if (mat === snowMat || mat === feltMat) {
          const tufts = scatterTufts(geo, mat === snowMat);
          if (tufts.attributes.position.count) {
            mesh.add(new THREE.Points(tufts, fibers));
            this.disposableResources.push(tufts);
          }
        }
        this.scene.add(mesh);
        this.sections.push({ mesh, bounds: geo.boundingBox! });
        this.disposableResources.push(geo);
      }
    };

    mountBatch(flowers, petals, true, true);
    mountBatch(feltBatch, feltMat, true, true);
    mountBatch(snowBatch, snowMat, true, true);
    mountBatch(pines.glaze, glaze, true, true);
    mountBatch(pines.snow, icing, true, true);
    mountBatch(mushBatch, mushMat, true, true);
    mountBatch(act2.caps, caps, false, true);
    mountBatch(glowBatch, glowMat, false, false);

    // Pack all fairy lights, window glows, lantern halos & tree sparkles into ONE local-space Points halo mesh!
    const haloPoints = createPointHalos(bulbs, this.sharedUniforms.uTime, this.pixelHeight, this.finale.light, finaleStart);
    this.scene.add(haloPoints);
    this.disposableResources.push(haloPoints.geometry, haloPoints.material as THREE.Material);
  }

  private buildTerrainGeometry(): THREE.BufferGeometry {
    const width = 62;
    const length = 182; // z from +12 down to -170
    const segX = 176;
    const segZ = 1040;

    const geo = new THREE.PlaneGeometry(width, length, segX, segZ);
    geo.rotateX(-Math.PI * 0.5);
    // Center Z at -79 so z spans [+12, -170]
    geo.translate(0, 0, -79);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      // Allocate the finest grid to the snow immediately along the path.
      const t = pos.getX(i) / (width * .5);
      const x = (width * .5) * (.31 * t + .69 * t ** 5);
      pos.setX(i, x);
      const z = pos.getZ(i);
      const y = getGroundHeight(x, z);
      const pathInfo = getNearestPathInfo(x, z);
      const offset = pathInfo.signedOffset;
      const verge = THREE.MathUtils.smoothstep(Math.abs(offset), .48, 1.35);
      const frost = z < -68 ? 1 : .18 + .82 * verge;
      const detail = Math.sin(x * 4.2 + z * 2.65) * .026 + Math.sin(x * 6.8 - z * 5.5) * .018
        + Math.sin(x * 13 + z * 10) * Math.cos(x * 9 - z * 10.4) * .016;
      pos.setY(i, y + detail * frost);
      geo.attributes.uv.setXY(i, offset, -z);
      const inLane = 1.0 - THREE.MathUtils.smoothstep(Math.abs(pathInfo.signedOffset), 0.7, pathInfo.laneHalfWidth);

      // Default plush snow vertex color
      let r = 0.99;
      let g = 0.975;
      let b = 0.995;

      // Act 1 cobble bed slightly warm taupe-snow tint under the 3D cobbles
      if (z > -33.5 && inLane > 0.05) {
        r = THREE.MathUtils.lerp(r, 0.93, inLane * 0.55);
        g = THREE.MathUtils.lerp(g, 0.9, inLane * 0.55);
        b = THREE.MathUtils.lerp(b, 0.91, inLane * 0.55);
      }
      // Act 2 icy snow stream mask (`b > r` triggers `vIceMask` in ground shader!)
      else if (z <= -33.5 && z >= -69.5 && inLane > 0.05) {
        const iceBlend =
          inLane *
          THREE.MathUtils.smoothstep(-z, 33.5, 36.5) *
          (1 - THREE.MathUtils.smoothstep(-z, 66.5, 69.5));
        r = THREE.MathUtils.lerp(r, 0.74, iceBlend);
        g = THREE.MathUtils.lerp(g, 0.85, iceBlend);
        b = THREE.MathUtils.lerp(b, 1.0, iceBlend);
      }
      // Act 3 soft marshmallow lane warmth
      else if (z < -69.5 && z > -106 && inLane > 0.05) {
        r = THREE.MathUtils.lerp(r, 0.97, inLane * 0.4);
        g = THREE.MathUtils.lerp(g, 0.945, inLane * 0.4);
        b = THREE.MathUtils.lerp(b, 0.965, inLane * 0.4);
      }

      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }

  private createGuidingStarNode(): THREE.Group {
    const g = new THREE.Group();
    const starMesh = createSoftStar(.214);
    const {geometry: starGeo, material: starMat} = starMesh;
    g.add(starMesh);

    // Centered soft golden halo sprite right at geometric center of Guiding Star (360°-safe!)
    const haloGeo = new THREE.PlaneGeometry(1.08, 1.08);
    const haloMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          // Billboard plane around star center
          vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          mvCenter.xy += position.xy * smoothstep(.5, 2.86, -mvCenter.z);
          mvCenter.z -= .095;
          gl_Position = projectionMatrix * mvCenter;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          if (d > 1.0) discard;
          float glow = exp(-d * d * 4.6) * 0.34;
          vec3 col = vec3(1.66, 1.05, 0.28) * glow;
          gl_FragColor = vec4(col, glow);
        }
      `,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    g.add(haloMesh);

    this.disposableResources.push(starGeo, starMat, haloGeo, haloMat);
    return g;
  }

  private createFallingBokehSnowSystem(): void {
    // Wrap in world space instead of moving the snowfield with the camera.
    const count = 7900;
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        screenHeight: this.pixelHeight,
        time: this.sharedUniforms.uTime,
        stars: this.sharedUniforms.uStarVis,
      },
      vertexShader: /* glsl */ `
        uniform float screenHeight, time, stars;
        varying float opacity, blur;
        void main() {
          vec3 field = vec3(32., 20., 32.);
          float fall = .22 + .53 * position.y;
          vec3 drift = vec3(.4 * sin(position.y*32. + .65*time) + time*.07,
            -fall*time, .25 * sin(time*.83 + position.x*22.));
          vec3 delta = mod(position * field + drift - cameraPosition + field*.5, field) - field*.5;
          vec4 p = viewMatrix * vec4(cameraPosition + delta, 1.);
          float depth = max(-p.z,.1);
          float radius = fract(position.y * 53.221);
          blur = max(1. - smoothstep(1., 4., depth), smoothstep(.91,1.,radius));
          float size = (.032 + radius*.063) * screenHeight / depth;
          gl_PointSize = clamp(size + blur * screenHeight * .017, 2., screenHeight*.073);
          opacity = smoothstep(.35,1.6,depth) * (1. - smoothstep(10.,16.,length(delta)))
                  * (.59 + .35*stars - .42*smoothstep(.3,1.,stars)) * (1. - .68 * blur);
          gl_Position = projectionMatrix * p;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float opacity, blur;
        void main() {
          vec2 d = gl_PointCoord * 2. - 1.;
          float r = dot(d,d);
          float a = mix(exp(-5.3*r), 1.-smoothstep(.14,1.,r), blur);
          gl_FragColor = vec4(1.65,1.54,1.52,a * opacity);
        }
      `,
    });
    const snow = new THREE.Points(geo, mat);
    snow.frustumCulled = false;
    snow.renderOrder = 5;
    this.scene.add(snow);
    this.disposableResources.push(geo, mat);
  }

  // ============================================================================
  // PUBLIC API FOR REACT UI
  // ============================================================================

  private setPostcard(node: THREE.Object3D, wish?: WishCard) {
    const photo = node.getObjectByName('postcard-print');
    if (!(photo instanceof THREE.Mesh) || !wish) return;
    const mat: THREE.MeshStandardMaterial = photo.material;
    const url = resolveWishPhotoUrl(wish.photoUrl);
    if (mat.userData.photo === url) return;
    mat.userData.photo = url;
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      if (this.disposed || mat.userData.photo !== url) return;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const edge = Math.min(image.width, image.height);
      canvas.getContext('2d')!.drawImage(image, (image.width-edge)/2, (image.height-edge)/2,
        edge, edge, 0, 0, 128, 128);
      mat.map?.dispose();
      mat.map = new THREE.CanvasTexture(canvas);
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.color.set('#ffffff');
      mat.emissiveMap = mat.map;
      mat.emissive.set('#ffdeb0');
      mat.emissiveIntensity = .4;
      mat.needsUpdate = true;
    };
    image.src = url;
  }

  private buildExtraVignettes(): VignetteAnchor[] {
    const specs: Array<{
      id: string;
      wishIndex: number;
      side: number;
      offset: number;
      height: number;
      color: 'pink' | 'mint' | 'lavender' | 'gold';
    }> = [
      { id: 'alley-snowman', wishIndex: 1, side: 1, offset: 1.05, height: 0.92, color: 'gold' },
      { id: 'mushroom-elf', wishIndex: 2, side: -1, offset: 1.15, height: 0.96, color: 'lavender' },
      { id: 'pine-bough-clip', wishIndex: 5, side: 1, offset: 1.18, height: 1.15, color: 'pink' },
    ];

    const created: VignetteAnchor[] = [];
    for (const spec of specs) {
      const meta = VIGNETTE_SPOTS.find((s) => s.id === spec.id);
      if (!meta) continue;
      const f = getPathFrame(meta.u);
      const groundPos = f.pos.clone().addScaledVector(f.right, spec.side * spec.offset);
      groundPos.y = getGroundHeight(groundPos.x, groundPos.z);

      const group = new THREE.Group();
      group.position.copy(groundPos);
      const yaw = Math.atan2(-f.tangent.x, -f.tangent.z) + spec.side * -0.22;
      group.rotation.y = yaw;

      // Charming warm wooden signpost holding the Polaroid
      const postMat = new THREE.MeshStandardMaterial({
        color: '#a97455',
        roughness: 0.85,
      });
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.048, spec.height, 8), postMat);
      post.position.y = spec.height * 0.5;
      group.add(post);

      const cardNode = createInteractivePolaroidNode(spec.color, true, 1.44);
      cardNode.position.set(0, spec.height + 0.14, 0.04);
      cardNode.rotation.set(-0.08, 0, spec.side * 0.06);
      group.add(cardNode);

      const hit = new THREE.Mesh(
        new THREE.SphereGeometry(0.76, 8, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hit.position.set(0, spec.height + 0.12, 0);
      group.add(hit);

      group.userData = { vignetteId: spec.id, wishIndex: spec.wishIndex };
      group.visible = false;
      this.scene.add(group);

      const cardCenter = groundPos.clone().add(new THREE.Vector3(0, spec.height + 0.14, 0));
      const starPerch = groundPos.clone().add(new THREE.Vector3(0, spec.height + 0.68, 0));
      created.push({
        id: spec.id,
        u: meta.u,
        starPerch,
        cardCenter,
        clickableObject: group,
      });
    }
    return created;
  }

  private applyActiveVignettes() {
    const count = this.journeyCards ? Math.min(6, Math.max(3, this.journeyCards.length)) : 3;
    const activeIdsByCount: Record<number, string[]> = {
      3: ['alley-mailbox', 'mushroom-ripple', 'pine-streetlamp'],
      4: ['alley-mailbox', 'alley-snowman', 'mushroom-ripple', 'pine-streetlamp'],
      5: ['alley-mailbox', 'alley-snowman', 'mushroom-elf', 'mushroom-ripple', 'pine-streetlamp'],
      6: ['alley-mailbox', 'alley-snowman', 'mushroom-elf', 'mushroom-ripple', 'pine-streetlamp', 'pine-bough-clip'],
    };
    const activeIds = new Set(activeIdsByCount[count] || activeIdsByCount[3]);
    this.vignettes = [];

    let cardOrder = 0;
    for (const anchor of this.allVignettes) {
      const isActive = activeIds.has(anchor.id);
      anchor.clickableObject.visible = isActive;
      if (isActive) {
        anchor.clickableObject.userData.journeyCard = this.journeyCards
          ? this.journeyCards[cardOrder % this.journeyCards.length]
          : undefined;
        cardOrder++;
        this.vignettes.push(anchor);
      } else {
        anchor.clickableObject.userData.journeyCard = undefined;
      }
    }
  }

  private getWishForVignette(clickableObject: THREE.Object3D, fallbackIndex: number): WishCard | undefined {
    if (clickableObject.userData.journeyCard) {
      return clickableObject.userData.journeyCard as WishCard;
    }
    const pool = this.wishes.filter(w => w.id !== this.sharedWishId);
    const wishes = pool.length ? pool : this.wishes;
    return wishes[fallbackIndex % Math.max(1, wishes.length)];
  }

  private updatePostcards() {
    for (const { clickableObject } of this.vignettes) {
      const wish = this.getWishForVignette(clickableObject, Number(clickableObject.userData.wishIndex) || 0);
      if (wish) this.setPostcard(clickableObject, wish);
    }
  }

  setJourneyCards(cards: WishCard[] | null): void {
    this.journeyCards = cards && cards.length >= 3 ? cards.slice(0, 6) : null;
    this.applyActiveVignettes();
    this.updatePostcards();
    if (this.treeSlotsSync) {
      this.mountedTreeWishes = this.treeSlotsSync(this.wishes, this.sharedWishId);
    }
  }

  updateWishes(wishes: WishCard[], sharedWishId: string | null): void {
    this.wishes = wishes;
    this.sharedWishId = sharedWishId;
    this.updatePostcards();
    if (this.treeSlotsSync) {
      this.mountedTreeWishes = this.treeSlotsSync(this.wishes, this.sharedWishId);
    }
  }

  /** Animates a newly created Polaroid wish card onto the Giant Wishing Tree! */
  flyNewWishToTree(wish: WishCard): void {
    this.wishes = [wish, ...this.wishes.filter((w) => w.id !== wish.id)];
    this.sharedWishId = wish.id;
    this.sharedWishAutoRevealed = true;
    this.mountedTreeWishes = this.treeSlotsSync(this.wishes, wish.id);

    const heroMounted = this.mountedTreeWishes[0];
    if (!heroMounted) return;

    // Hide tree target card briefly until flying card lands on it!
    heroMounted.root.visible = false;

    const camForward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const startPos = this.camera.position
      .clone()
      .addScaledVector(camForward, 3.2)
      .add(new THREE.Vector3(0, -0.35, 0));

    const flyingNode = createInteractivePolaroidNode(wish.ornamentColor, true, 1.45);
    this.setPostcard(flyingNode, wish);
    flyingNode.position.copy(startPos);
    this.scene.add(flyingNode);

    // Move orbit slightly toward front (+Z -> theta = 0) so user has front-row view of the card landing!
    this.targetOrbitTheta = 0;
    this.targetOrbitRadius = 22.8;
    this.targetOrbitPhi = 1.515;


    this.flyingWishAnim = {
      node: flyingNode,
      startPos,
      endPos: heroMounted.slot.position.clone(),
      progress: 0,
      wish,
    };

    musicBoxAudio.playWishHangCelebration();
  }

  jumpToPlaza(): void {
    musicBoxAudio.unlockAndStart();
    this.targetU = 0.992;
  }

  replayLighting(): void {
    if (this.mode !== 'plaza' || this.finale.running || this.flyingWishAnim) return;
    musicBoxAudio.unlockAndStart();
    this.targetOrbitTheta = Math.round(this.orbitTheta / (2*Math.PI)) * (2*Math.PI);
    this.targetOrbitRadius = 22.8;
    this.targetOrbitPhi = 1.515;
    this.guidingStarPos.copy(TREE_CENTER).add(new THREE.Vector3(0,1.72,11.2));
    this.resetGuideMotion();
    this.sharedWishAutoRevealed = true;
    this.finale.begin(this.guidingStarPos);
  }

  jumpToWalk(startU = 0.008): void {
    musicBoxAudio.unlockAndStart();
    this.mode = 'walk';
    this.finale.reset();
    this.pauseUntil = 0;
    this.releasedStop = undefined;
    this.u = startU;
    this.targetU = startU;
    this.uVelocity = 0;
    this.plazaBlend = 0;
    this.orbitTheta = this.targetOrbitTheta = 0;
    this.orbitPhi = this.targetOrbitPhi = 1.515;
    this.orbitRadius = this.targetOrbitRadius = 24.8;
    this.targetParallax.set(0, 0);
    this.lookParallax.set(0, 0);
    this.renderer.shadowMap.needsUpdate = true;
  }

  private resetGuideMotion() {
    this.bank = 0;
    this.guidingStarGroup.position.copy(this.guidingStarPos);
    this.guideTrail.reset(this.guidingStarPos);
  }

  // ============================================================================
  // INPUT & RAYCASTING
  // ============================================================================

  private bindEvents(): void {
    const dom = this.renderer.domElement;

    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('touchstart', this.onTouchStart, { passive: false });
    dom.addEventListener('touchmove', this.onTouchMove, { passive: false });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
  }

  private unbindEvents(): void {
    const dom = this.renderer.domElement;
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('touchstart', this.onTouchStart);
    dom.removeEventListener('touchmove', this.onTouchMove);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
  }

  private applyWalkScrollDelta(rawDeltaU: number): void {
    musicBoxAudio.unlockAndStart();

    if (performance.now() < this.pauseUntil && rawDeltaU > 0) return;
    if (rawDeltaU < 0) this.pauseUntil = 0;
    // Soft magnet damping in the ideal foreground viewing zone [-0.06, -0.008] ahead of each vignette!
    let magnetScale = 1.0;
    for (const v of this.vignettes) {
      if (v === this.releasedStop) continue;
      const idealStopU = v.u - 0.032;
      const dist = Math.abs(this.targetU - idealStopU);
      if (dist < 0.026) {
        magnetScale = Math.min(magnetScale, THREE.MathUtils.lerp(0.38, 1.0, dist / 0.026));
      }
    }

    const next = THREE.MathUtils.clamp(this.targetU + rawDeltaU * magnetScale, 0.004, 1.0);
    // Catch a long swipe at the first unvisited letter, then release automatically.
    for (const stop of this.vignettes) {
      if (stop === this.releasedStop) continue;
      const center = stop.u - .032;
      if (this.targetU < center && next >= center) {
        this.targetU = center;
        this.pauseUntil = performance.now() + 850;
        return;
      }
    }
    this.targetU = next;
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    musicBoxAudio.unlockAndStart();

    if (this.finale.running) return;
    if (this.mode === 'plaza' && this.plazaBlend > 0.75) {
      // If user scrolls strongly backward while zoomed out at front, allow backing onto the walk trail,
      // otherwise wheel smoothly zooms in/out around the 15.5m Wishing Tree!
      this.targetOrbitRadius = THREE.MathUtils.clamp(
        this.targetOrbitRadius + e.deltaY * 0.006,
        10.5,
        25
      );
      return;
    }

    const delta = THREE.MathUtils.clamp(e.deltaY, -90, 90) * 0.00011;
    this.applyWalkScrollDelta(delta);
  };

  private onPointerDown = (e: PointerEvent): void => {
    musicBoxAudio.unlockAndStart();
    this.isPointerDown = true;
    this.pointerMovedDist = 0;
    this.lastPointer.set(e.clientX, e.clientY);
  };

  private onPointerMove = (e: PointerEvent): void => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
    this.targetParallax.set(nx, ny);

    if (this.isPointerDown) {
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.pointerMovedDist += Math.hypot(dx, dy);
      this.lastPointer.set(e.clientX, e.clientY);

      if (this.finale.running) return;
      if (this.mode === 'plaza') {
        this.targetOrbitTheta -= dx * 0.0065;
        this.targetOrbitPhi = THREE.MathUtils.clamp(
          this.targetOrbitPhi - dy * 0.0045,
          0.88,
          1.65
        );
      } else if (e.pointerType === 'mouse') {
        // Allow click-drag forward/backward in walk mode on desktop too!
        this.applyWalkScrollDelta(-dy * 0.00065);
      }
    } else {
      this.updateHoverCursor(nx, ny);
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    const wasTap = this.isPointerDown && this.pointerMovedDist < 9;
    this.isPointerDown = false;

    if (wasTap) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
      this.handleTapRaycast(nx, ny);
    }
  };

  private onTouchStart = (e: TouchEvent): void => {
    musicBoxAudio.unlockAndStart();
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      this.pinchStartDist = Math.hypot(dx, dy);
      this.pinchStartRadius = this.targetOrbitRadius;
    } else if (e.touches.length === 1) {
      this.lastTouchY = e.touches[0].clientY;
    }
  };

  private onTouchMove = (e: TouchEvent): void => {
    if (this.finale.running) return;
    if (e.touches.length === 2 && this.mode === 'plaza') {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.max(20, Math.hypot(dx, dy));
      const ratio = this.pinchStartDist / dist;
      this.targetOrbitRadius = THREE.MathUtils.clamp(this.pinchStartRadius * ratio, 10.5, 25);
      return;
    }

    if (e.touches.length === 1 && this.mode === 'walk') {
      e.preventDefault();
      const ty = e.touches[0].clientY;
      const dy = this.lastTouchY - ty; // swipe up -> move forward!
      this.lastTouchY = ty;
      this.applyWalkScrollDelta(dy * 0.00095);
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (['INPUT', 'TEXTAREA'].includes((document.activeElement?.tagName || '').toUpperCase())) {
      return;
    }
    this.keysDown.add(e.key.toLowerCase());
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.key.toLowerCase());
  };

  private getInteractiveTargets(): THREE.Object3D[] {
    const targets: THREE.Object3D[] = [];
    if (this.mode === 'walk') return this.vignettes.filter(v => v.u - this.u < .064 && v.u - this.u > .014).map(v => v.clickableObject);
    if (this.finale.running) return targets;
    for (const {root} of this.mountedTreeWishes) if (root.visible) targets.push(root);
    return targets;
  }

  private findInteractiveRoot(obj: THREE.Object3D | null): THREE.Object3D | null {
    let cur = obj;
    while (cur) {
      if (cur.userData && (cur.userData.vignetteId || cur.userData.treeWishId)) {
        return cur;
      }
      cur = cur.parent;
    }
    return null;
  }

  private pickWish(nx: number, ny: number) {
    const targets = this.getInteractiveTargets();
    if (!targets.length) return null;
    // Keep the canvas in charge of dragging, but allow taps anywhere inside the halo.
    for (const halo of this.halos) {
      if (halo.hidden) continue;
      const r = halo.getBoundingClientRect();
      const x = (nx + 1) * this.container.clientWidth / 2;
      const y = (1 - ny) * this.container.clientHeight / 2;
      if (r.width && Math.hypot(x-r.left-r.width/2, y-r.top-r.height/2) <= r.width/2) {
        const match = targets.find(t => t.uuid === halo.dataset.target);
        if (match) return match;
      }
    }
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hits = this.raycaster.intersectObjects(targets, true);
    return hits.length ? this.findInteractiveRoot(hits[0].object) : null;
  }

  private updateHoverCursor(nx: number, ny: number): void {
    const root = this.pickWish(nx, ny);
    this.hoveredWishObject = root;
    this.renderer.domElement.style.cursor = root ? 'pointer' : this.mode === 'plaza' ? 'grab' : 'default';
  }

  private handleTapRaycast(nx: number, ny: number): void {
    const root = this.pickWish(nx, ny);
    if (!root) return;

    if (this.mode === 'plaza') this.sharedWishAutoRevealed = true;
    if (root.userData.vignetteId) {
      const idx = Number(root.userData.wishIndex) || 0;
      const spot = VIGNETTE_SPOTS.find((s) => s.id === root.userData.vignetteId);
      const wish = this.getWishForVignette(root, idx);
      if (wish) {
        musicBoxAudio.playCardFlip();
        this.callbacks.onSelectWish(wish, spot?.title);
      }
    } else if (root.userData.treeWishId && root.userData.wish) {
      musicBoxAudio.playCardFlip();
      this.callbacks.onSelectWish(
        root.userData.wish as WishCard,
        root.userData.isHeroSlot ? '许愿树上，专门写给你的信' : '许愿圣诞树上的祝福'
      );
    }
  }

  private onResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = w / Math.max(1, h);

    this.camera.aspect = aspect;
    this.camera.fov = this.computeResponsiveFov(aspect);
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(this.computeOptimalDpr(w, h));
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.pixelHeight.value = this.renderer.domElement.height;
  };

  // ============================================================================
  // FRAME UPDATE & GUIDING STAR CHOREOGRAPHY
  // ============================================================================

  private updateCameraImmediate(): void {
    const f = getPathFrame(this.u);
    const groundY = getGroundHeight(f.pos.x, f.pos.z);
    this.camera.position.set(f.pos.x, groundY + 1.12, f.pos.z);
    const ahead = getPathFrame(Math.min(1, this.u + 0.06));
    this.camera.lookAt(ahead.pos.x, getGroundHeight(ahead.pos.x, ahead.pos.z) + 1.65, ahead.pos.z);
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;
    this.sharedUniforms.uTime.value = elapsed;
    if (!this.reducedMotion.matches) this.groveTime.value += dt;
    

    // 1. Keyboard Continuous Navigation Support
    if (this.mode === 'walk') {
      if (this.keysDown.has('arrowup') || this.keysDown.has('w')) {
        this.applyWalkScrollDelta(dt * 0.095);
      }
      if (this.keysDown.has('arrowdown') || this.keysDown.has('s')) {
        this.applyWalkScrollDelta(-dt * 0.095);
      }
    } else if (!this.finale.running) {
      if (this.keysDown.has('arrowleft') || this.keysDown.has('a')) {
        this.targetOrbitTheta += dt * 0.85;
      }
      if (this.keysDown.has('arrowright') || this.keysDown.has('d')) {
        this.targetOrbitTheta -= dt * 0.85;
      }
    }

    // 2. Smooth Damped Travel Progress (`u`) & Walk <-> Plaza 360° Mode Transition
    const prevU = this.u;
    // Trigger smooth auto-arrival as soon as the traveler reaches the giant tree clearing (no stall!)
    if (this.mode === 'walk' && this.targetU > .855 && this.u > .835) {
      this.targetU = Math.max(this.targetU, .995);
    }
    this.u = THREE.MathUtils.lerp(this.u, this.targetU, 1 - Math.exp(-dt * 7.5));
    this.uVelocity = Math.abs(this.u - prevU) / Math.max(0.001, dt);

    if (this.uVelocity > 0.015 && this.mode === 'walk') {
      musicBoxAudio.playTravelShimmer(this.uVelocity * 6.5);
    }

    if (this.u >= 0.915 && this.mode === 'walk') {
      this.mode = 'plaza';
      this.guidingStarPos.copy(TREE_CENTER).add(new THREE.Vector3(0,1.72,11.2));
      this.resetGuideMotion();
      this.previousGuide.copy(this.guidingStarPos);
      this.finale.begin(this.guidingStarPos);
    }
    const finale = this.finale;
    if (finale.advance(dt)) musicBoxAudio.playTreeLighting();
    this.ornaments.setIllumination(finale.light.value);

    const targetPlazaBlend = this.mode === 'plaza' ? 1.0 : 0.0;
    this.plazaBlend = THREE.MathUtils.lerp(
      this.plazaBlend,
      targetPlazaBlend,
      1 - Math.exp(-dt * 3.4)
    );

    // Trigger Friend's Shared Link (`/w/:id`) Hero C-Position Auto-Reveal upon arriving at Plaza!
    if (
      this.mode === 'plaza' &&
      finale.time.value > 3.45 &&
      this.sharedWishId &&
      !this.sharedWishAutoRevealed
    ) {
      this.sharedWishAutoRevealed = true;
      const shared = this.wishes.find((w) => w.id === this.sharedWishId);
      if (shared) {
        musicBoxAudio.playWishHangCelebration();
        this.callbacks.onSelectWish(shared, `来自 ${shared.sender} 的专属圣诞来信`);
      }
    }

    // 3. Atmosphere & Lighting Continuous Per-Act Interpolation
    const mood = sampleAtmosphereAt(this.u);
    const midnight = mood.starVisibility;
    const dim = midnight * (1 - finale.light.value);
    const flash = finale.flash;
    // The path sets the time of day. Lighting the tree illuminates the garlands
    // and nearby snow without returning the sky or the distant fog to daylight.
    this.bloomPass.threshold = 1.23 + .20 * midnight;
    this.bloomPass.strength = .385 + midnight * (-.115 + .09 * flash);
    this.sharedUniforms.uSkyTop.value.copy(mood.skyTop);
    this.sharedUniforms.uSkyMid.value.copy(mood.skyMid);
    this.sharedUniforms.uSkyHorizon.value.copy(mood.horizon);
    this.sharedUniforms.uStarVis.value = mood.starVisibility;

    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(mood.horizon);
    fog.density = mood.fogDensity;

    this.hemiLight.color.copy(mood.hemiSky);
    this.hemiLight.groundColor.copy(mood.hemiGround);
    this.hemiLight.intensity = mood.hemiIntensity * (1 - .12 * dim + flash * .14);
    this.rimLight.intensity = .58 - midnight * .16;
    this.frontFillLight.intensity = .25 - .05 * midnight;
    this.sunLight.color.copy(mood.sunColor);
    this.sunLight.intensity = mood.sunIntensity * (1 - .12 * dim + flash * .18);
    this.scene.environmentIntensity = mood.envIntensity * (1 - .18 * dim);

    // 4. Lilliputian Walk Camera + 360° Plaza Orbit Blending
    this.lookParallax.lerp(this.targetParallax, 1 - Math.exp(-dt * 5.0));

    const curFrame = getPathFrame(this.u);
    const lookU = Math.min(1.0, this.u + 0.065);
    const aheadFrame = getPathFrame(lookU);
    const walkGroundY = getGroundHeight(curFrame.pos.x, curFrame.pos.z);

    // Subtle stride head-bob when walking + gentle breathing when standing still
    const strideBob =
      Math.sin(this.u * 290.0) * Math.min(0.038, this.uVelocity * 0.25) +
      Math.sin(elapsed * 1.6) * 0.012;

    const mushroomValley = THREE.MathUtils.smoothstep(this.u, .23, .32)
      * (1 - THREE.MathUtils.smoothstep(this.u, .475, .56));
    const height = walkGroundY + 2.05 - 0.5 * mushroomValley;
    const reveal = THREE.MathUtils.smoothstep(this.u, .78, .97);
    const walkCamPos = new THREE.Vector3(
      curFrame.pos.x + this.lookParallax.x * 0.11,
      height + strideBob,
      curFrame.pos.z
    );
    const walkLookTarget = new THREE.Vector3(
      aheadFrame.pos.x + this.lookParallax.x * .35,
      height + .27 + this.lookParallax.y * .26 - .11 * mushroomValley,
      aheadFrame.pos.z
    );
    walkLookTarget.lerp(new THREE.Vector3(TREE_CENTER.x, 6.5, TREE_CENTER.z), reveal);

    let activeVignette: { anchor: VignetteAnchor; meta: VignetteSpotInfo } | null = null;
    if (this.mode === 'walk') {
      for (const v of this.vignettes) {
        const d = this.u - v.u;
        // Star perches when traveler is 1m..8m ahead of the vignette (d in [-0.064, -0.004]) so prop is framed heroically!
        if (d > -0.064 && d < -0.014) {
          const meta = VIGNETTE_SPOTS.find((s) => s.id === v.id);
          if (meta) {
            activeVignette = { anchor: v, meta };
            break;
          }
        }
      }
    }

    // Re-arm only after leaving the framing zone, so a return visit still works.
    if (activeVignette?.anchor !== this.releasedStop) this.releasedStop = undefined;
    if (this.releasedStop) {
      this.returnProgress = this.reducedMotion.matches ? 1 : Math.min(1, this.returnProgress + dt / .72);
    }

    // Ease into each stop by distance, leaving the scroll position under user control.
    if (activeVignette) {
      const anchor = activeVignette.anchor;
      const ahead = anchor.u - this.u;
      const blend = THREE.MathUtils.smoothstep(ahead,.014,.026)
        * (1 - THREE.MathUtils.smoothstep(ahead,.039,.064));
      const direction = anchor.cardCenter.clone().sub(walkCamPos).normalize();
      direction.multiplyScalar(walkCamPos.distanceTo(walkLookTarget)).add(walkCamPos);
      const release = this.releasedStop ? THREE.MathUtils.smoothstep(this.returnProgress, 0, 1) : 0;
      walkLookTarget.lerp(direction, blend * (1 - release));
      if (this.releasedStop) activeVignette = null;
    }

    // 360° Plaza Spherical Orbit Camera
    this.orbitTheta = THREE.MathUtils.lerp(
      this.orbitTheta,
      this.targetOrbitTheta,
      1 - Math.exp(-dt * 7.5)
    );
    this.orbitPhi = THREE.MathUtils.lerp(
      this.orbitPhi,
      this.targetOrbitPhi,
      1 - Math.exp(-dt * 7.5)
    );
    this.orbitRadius = THREE.MathUtils.lerp(
      this.orbitRadius,
      this.targetOrbitRadius,
      1 - Math.exp(-dt * 7.5)
    );

    const treeBaseY = getGroundHeight(TREE_CENTER.x, TREE_CENTER.z);
    const anticipation = THREE.MathUtils.smoothstep(this.u, .82, .915) * (1 - finale.ascension);
    // Gently pull the camera back and lift gaze slightly after the tree lights up to frame the fireworks
    const fireworkPullBack = finale.light.value * 3.4;
    const effectiveRadius = this.orbitRadius + fireworkPullBack;
    const plazaPivot = new THREE.Vector3(
      TREE_CENTER.x,
      treeBaseY + 7.65 + finale.light.value * 0.65 - anticipation * 1.02,
      TREE_CENTER.z
    );
    const sinPhi = Math.sin(this.orbitPhi);
    const plazaCamPos = new THREE.Vector3(
      TREE_CENTER.x + effectiveRadius * sinPhi * Math.sin(this.orbitTheta),
      Math.max(
        getGroundHeight(
          TREE_CENTER.x + effectiveRadius * sinPhi * Math.sin(this.orbitTheta),
          TREE_CENTER.z + effectiveRadius * sinPhi * Math.cos(this.orbitTheta)
        ) + 1.15,
        plazaPivot.y + effectiveRadius * Math.cos(this.orbitPhi) - 3.6
      ),
      TREE_CENTER.z + effectiveRadius * sinPhi * Math.cos(this.orbitTheta)
    );

    // Lift the camera into the front orbit on approach. The spline itself
    // continues into the clearing to guide the star and the trail of prints.
    const approach = THREE.MathUtils.smoothstep(this.u, .82, .968);
    const cameraBlend = Math.max(approach, this.plazaBlend);
    walkCamPos.z = Math.max(walkCamPos.z, TREE_CENTER.z + 22.8);
    const finalCamPos = walkCamPos.lerp(plazaCamPos, cameraBlend);
    const finalLookAt = walkLookTarget.lerp(plazaPivot, cameraBlend);

    const aspect = this.camera.aspect;
    const treeFov = 2 * THREE.MathUtils.radToDeg(Math.atan(
      Math.tan(THREE.MathUtils.degToRad(24.8 - anticipation * 1.2 + .48 * flash)) * Math.max(1, .535 / aspect)
    ));
    const fov = THREE.MathUtils.lerp(this.computeResponsiveFov(aspect), treeFov, cameraBlend);
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    const tan = Math.tan(THREE.MathUtils.degToRad(fov * .5));
    this.lensPass.uniforms.lens.value.set(tan * aspect, tan);
    this.lensPass.uniforms.softShadows.value = THREE.MathUtils.smoothstep(this.u,.52,.57);
    this.lensPass.uniforms.focus.value = THREE.MathUtils.lerp(6.7, this.orbitRadius, reveal);
    this.camera.position.copy(finalCamPos);
    this.camera.lookAt(finalLookAt);
    this.finale.faceCamera(this.camera.position);
    // Keep Sky Dome centered on camera so 360° orbit can NEVER cross or clip the sky boundary!
    this.skyDome.position.copy(this.camera.position);

    // Gentle S-curve banking roll during walk mode
    const curveCross = curFrame.tangent.x * aheadFrame.tangent.z - curFrame.tangent.z * aheadFrame.tangent.x;
    this.camera.rotation.z += THREE.MathUtils.clamp(curveCross * 0.22, -0.035, 0.035) * (1 - this.plazaBlend);

    // Keep shadow frustum centered tightly around current focal region!
    const shadowAnchorZ = THREE.MathUtils.lerp(curFrame.pos.z - 10, TREE_CENTER.z, this.plazaBlend);
    const shadowAnchorX = THREE.MathUtils.lerp(curFrame.pos.x, TREE_CENTER.x, this.plazaBlend);
    const shadowPoint = new THREE.Vector3(shadowAnchorX, 2, shadowAnchorZ);
    if (this.shadowPosition.distanceToSquared(shadowPoint) > .08) {
      this.shadowPosition.copy(shadowPoint);
      this.sunLight.target.position.copy(shadowPoint);
      this.sunLight.position.set(shadowAnchorX + 9, 23, shadowAnchorZ - 8);
      this.renderer.shadowMap.needsUpdate = true;
    }
    const range = 43 + 25 * reveal;
    for (const { mesh, bounds } of this.sections) {
      mesh.visible = bounds.distanceToPoint(this.camera.position) < range;
    }

    const sin = Math.sin(this.orbitTheta), cos = Math.cos(this.orbitTheta);
    for (const { mesh, dx, dz } of this.framingPines) {
      const inFront = dx * sin + dz * cos;
      const offset = Math.abs(dx * cos - dz * sin);
      const fade = inFront > 0 ? THREE.MathUtils.smoothstep(offset, 1.65, 3.65) : 1;
      (mesh.material as THREE.Material).opacity = fade;
      mesh.visible = this.u > .58 && fade > .01;
    }

    this.previousGuide.copy(this.guidingStarPos);
    if (this.flyingWishAnim) {
      // Move the new card to its branch.
      this.flyingWishAnim.progress = Math.min(1, this.flyingWishAnim.progress + dt * 0.72);
      const p = this.flyingWishAnim.progress;
      const ease = 1 - Math.pow(1 - p, 3);
      const arcPos = new THREE.Vector3().lerpVectors(
        this.flyingWishAnim.startPos,
        this.flyingWishAnim.endPos,
        ease
      );
      arcPos.y += Math.sin(p * Math.PI) * 1.65;
      this.flyingWishAnim.node.position.copy(arcPos);
      this.flyingWishAnim.node.rotation.y = ease * Math.PI * 2;

      if (p >= 1) {
        this.scene.remove(this.flyingWishAnim.node);
        if (this.mountedTreeWishes[0]) {
          this.mountedTreeWishes[0].root.visible = true;
        }
        this.flyingWishAnim = null;
      }
    }

    if (this.mode === 'plaza') finale.sample(this.guidingStarPos);
    // Bank into each turn, then ease level as the guide comes to rest.
    const delta = this.guideDelta.subVectors(this.guidingStarPos, this.previousGuide);
    const lateral = delta.dot(curFrame.right) / Math.max(.001,dt);
    const lean = this.reducedMotion.matches ? 0 : -.36 * Math.tanh(lateral * .66);
    this.bank = THREE.MathUtils.damp(this.bank, lean, 7, dt);
    this.guidingStarGroup.position.copy(this.guidingStarPos);
    this.guidingStarGroup.quaternion.copy(this.camera.quaternion);
    this.guidingStarGroup.rotateY(-this.bank * .77);
    this.guidingStarGroup.rotateX(.18 * Math.tanh(delta.y / Math.max(.001,dt)));
    this.guidingStarGroup.rotateZ(this.bank);
    // The flying guide becomes the topper at precisely the same location.
    const ascent = this.flyingWishAnim ? 0 : finale.ascension;
    const flying = this.mode === 'plaza' && !finale.settled;
    this.guidingStarGroup.visible = flying;
    this.guidingStarGroup.scale.setScalar(1 + .51 * reveal + 2.32 * ascent);
    this.starLight.intensity = flying ? .21 + reveal * .95 + ascent * 1.6 : 0;
    this.crownStarMesh.visible = finale.settled;
    this.crownStarMesh.scale.setScalar(1 + flash * .075 + .028 * Math.sin(elapsed * 2.1));

    this.guideTrail.update(this.guidingStarPos, dt, Math.max(1, this.guidingStarGroup.scale.x),
      flying && !this.reducedMotion.matches);

    // 7. Update Dynamic World Props (Red Cable Cars, Chimney Smoke, Swaying Garlands, Tree Ornaments, Bokeh Snow)
    this.updateWorldAnimations(dt, elapsed);

    // 8. Render through Calibrated Post-Processing Pipeline
    this.composer.render();
    this.updateHalos(activeVignette?.anchor);

    // 9. Throttled UI Telemetry + Projected 2D Callout Pill Position
    if (elapsed - this.lastTelemetryTime > 0.06) {
      this.lastTelemetryTime = elapsed;
      this.emitTelemetry(mood.actId, mood.actName, mood.actSubtitle, activeVignette);
    }
  };

  private updateWorldAnimations(dt: number, elapsed: number): void {
    // Act 1 Gliding Red Cable Cars
    for (const car of this.cableCars) {
      const raw = (elapsed * car.speed + car.phase) % 1;
      const t = raw < 0 ? raw + 1 : raw;
      // Smooth ping-pong along overhead cable
      const pingPong = t < 0.5 ? t * 2 : (1 - t) * 2;
      const smoothT = pingPong * pingPong * (3 - 2 * pingPong);
      car.mesh.position.lerpVectors(car.start, car.end, smoothT);
      car.mesh.position.y -= Math.sin(smoothT * Math.PI) * car.sag;
      car.mesh.rotation.y = Math.atan2(car.end.x - car.start.x, car.end.z - car.start.z) + Math.PI * 0.5;
      car.mesh.rotation.z = Math.sin(elapsed * 1.9 + car.phase * 6) * 0.045;
    }

    // Act 1 Chimney Rising White Smoke Puffs
    for (const puff of this.smokePuffs) {
      const cycle = (elapsed * 0.36 + puff.phase) % 1;
      puff.mesh.position.set(
        puff.origin.x + Math.sin(elapsed * 1.2 + cycle * 4) * 0.22 * cycle,
        puff.origin.y + cycle * 1.65,
        puff.origin.z + Math.cos(elapsed * 0.9 + cycle * 3) * 0.16 * cycle
      );
      const sc = 0.65 + cycle * 1.45;
      puff.mesh.scale.setScalar(sc);
    }

    // Act 3 Swaying Pom-Pom Garlands & Ribbon Polaroids
    for (const item of this.swayingItems) {
      item.mesh.rotation.z = Math.sin(elapsed * 1.65 + item.phase) * item.amp;
    }

    // Act 4 Giant Crown Star & Hanging Tree Ornaments Subtle Twinkle/Sway
    if (this.crownStarMesh) {
      this.crownStarMesh.rotation.y = this.orbitTheta + Math.sin(elapsed * 0.7) * 0.22;
    }
    for (const node of this.mountedTreeWishes) {
      const isHovered = this.hoveredWishObject === node.root;
      const targetSc = isHovered ? 1.22 : node.wish.id === this.sharedWishId && node.slot.isHeroSlot ? 1.08 + Math.sin(elapsed * 3.2) * 0.05 : 1.0;
      node.root.rotation.z = node.tilt + Math.sin(elapsed * 1.25 + node.pulsePhase) * .032;
      const curMultiplier = node.root.scale.x / node.baseScale;
      const nextMultiplier = THREE.MathUtils.lerp(curMultiplier, targetSc, 0.16);
      node.root.scale.setScalar(node.baseScale * nextMultiplier);
    }

  }

  private readonly halos: HTMLDivElement[] = [];
  private readonly cardScale = new THREE.Vector3();
  private readonly projected = new THREE.Vector3();

  private updateHalos(stop?: VignetteAnchor) {
    let used = 0;
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const show = (card: THREE.Object3D, alpha: number) => {
      const p = this.projected.set(0, 0, .02).applyMatrix4(card.matrixWorld).applyMatrix4(this.camera.matrixWorldInverse);
      if (p.z >= 0 || alpha <= 0) return;
      // Fit the ring to the projected diagonal, including the hanging clip.
      const scale = this.cardScale.setFromMatrixScale(card.matrixWorld).y;
      const diagonal = (stop ? .57 : .625) * scale * h * this.camera.projectionMatrix.elements[5] / (-2*p.z);
      const diameter = THREE.MathUtils.clamp(diagonal * 1.12 + 10, 84, Math.min(w,h)*.84);
      p.applyMatrix4(this.camera.projectionMatrix);
      if (Math.abs(p.x)>1 || Math.abs(p.y)>1) return;
      if (!this.halos[used]) {
        const ring = document.createElement('div');
        ring.className = 'wish-halo';
        ring.setAttribute('aria-hidden','true');
        this.container.appendChild(ring);
        this.halos.push(ring);
      }
      const el = this.halos[used++];
      el.dataset.target = (stop?.clickableObject ?? card).uuid;
      el.hidden = false;
      el.style.width = diameter + 'px';
      el.style.opacity = String(alpha);
      el.style.transform = 'translate3d('+((1+p.x)*w/2)+'px,'+((1-p.y)*h/2)+'px,0) translate(-50%,-50%)';

    };
    if (stop) {
      const d = stop.u - this.u;
      const card = stop.clickableObject.getObjectByName('postcard-print')?.parent;
      if (card) show(card, THREE.MathUtils.smoothstep(d,.014,.023)*(1-THREE.MathUtils.smoothstep(d,.055,.064)));
    }
    for (let i=used; i<this.halos.length; i++) this.halos[i].hidden = true;
  }

  private emitTelemetry(
    actId: 1 | 2 | 3 | 4,
    actName: string,
    actSubtitle: string,
    activeVignette: { anchor: VignetteAnchor; meta: VignetteSpotInfo } | null
  ): void {
    let activeCallout: ActiveCalloutScreenState | null = null;

    if (activeVignette && this.mode === 'walk') {
      const proj = activeVignette.anchor.cardCenter.clone();
      proj.project(this.camera);
      if (proj.z < 1.0 && Math.abs(proj.x) < 0.92 && Math.abs(proj.y) < 0.92) {
        const w = this.container.clientWidth || window.innerWidth;
        const h = this.container.clientHeight || window.innerHeight;
        const wish = this.getWishForVignette(activeVignette.anchor.clickableObject, activeVignette.meta.wishIndex);

        if (wish) {
          activeCallout = {
            id: activeVignette.meta.id,
            title: activeVignette.meta.title,
            hint: activeVignette.meta.hint,
            x: (proj.x * 0.5 + 0.5) * w,
            y: (-proj.y * 0.5 + 0.5) * h,
            wish,
          };
        }
      }
    }

    this.callbacks.onTelemetry({
      u: this.u,
      mode: this.mode,
      lighting: this.finale.running || (this.mode === 'plaza' && !!this.sharedWishId && !this.sharedWishAutoRevealed),
      actId,
      actName,
      actSubtitle,
      activeCallout,
    });
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.unbindEvents();
    for (const halo of this.halos) halo.remove();
    for (const r of this.disposableResources) {
      r.dispose();
    }
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

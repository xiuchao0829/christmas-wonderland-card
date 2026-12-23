import * as THREE from 'three';
import { TREE_CENTER, getGroundHeight } from './splinePath';

interface FireworkPhrase {
  text: string;
  isEnglish?: boolean;
  textPalette: [string, string];
  burstPalette: [string, string, string];
}

const PHRASES: FireworkPhrase[] = [
  {
    text: '圣诞节快乐',
    textPalette: ['#ffe48f', '#fff7df'],
    burstPalette: ['#ff8fb1', '#ffd166', '#fff2cc'],
  },
  {
    text: 'Merry Christmas',
    isEnglish: true,
    textPalette: ['#ffe699', '#fff8e6'],
    burstPalette: ['#ff9ebb', '#ffe082', '#a8e6ff'],
  },
  {
    text: '平安喜乐',
    textPalette: ['#ffe184', '#fff5dc'],
    burstPalette: ['#ff9e80', '#ffd166', '#ffb4c8'],
  },
  {
    text: '岁岁常欢愉',
    textPalette: ['#ffe8a3', '#fff7e8'],
    burstPalette: ['#d4a5ff', '#ff9eb8', '#ffe082'],
  },
  {
    text: '星河长明',
    textPalette: ['#d6f0ff', '#ffffff'],
    burstPalette: ['#80d4ff', '#ffe599', '#c9b6ff'],
  },
  {
    text: '冬日暖阳',
    textPalette: ['#ffd27d', '#fff4d6'],
    burstPalette: ['#ff9a62', '#ffd166', '#ff9eb8'],
  },
  {
    text: '所愿皆成真',
    textPalette: ['#ffe0eb', '#fff7e6'],
    burstPalette: ['#ff8fb1', '#ffd166', '#c4b5fd'],
  },
];

// Starts right as the tree finishes lighting up (TreeFinale light reaches 1 at t = 1.96)
const FIREWORK_START_T = 1.35;
const ROCKET_DURATION = 0.42;
// Tight cycle so the next firework launches right as the previous one finishes fading
const CYCLE_DURATION = 5.4; // ~3.85s real time per phrase, zero dead air

function createRng(seedInit: number) {
  let seed = seedInit >>> 0;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function samplePhrasePoints(
  phrase: FireworkPhrase,
  maxPoints: number,
  rand: () => number
): Array<[number, number]> {
  // 480x130 canvas with step=1 is 4x faster on mobile CPUs while preserving identical crispness
  const width = 480;
  const height = 130;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (phrase.isEnglish) {
    const lines = phrase.text.split(' ');
    if (lines.length === 2) {
      ctx.font = '700 48px Georgia, "Times New Roman", "Playfair Display", serif';
      ctx.fillText(lines[0], width / 2, height * 0.31);
      ctx.fillText(lines[1], width / 2, height * 0.72);
    } else {
      ctx.font = '700 52px Georgia, "Times New Roman", "Playfair Display", serif';
      ctx.fillText(phrase.text, width / 2, height / 2 + 2);
    }
  } else {
    const chars = Array.from(phrase.text);
    const fontSize = chars.length <= 4 ? 67 : 62;
    ctx.font = `600 ${fontSize}px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;
    const spacing = chars.length <= 4 ? 91 : 84;
    const startX = width / 2 - ((chars.length - 1) * spacing) / 2;
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], startX + i * spacing, height / 2 + 2);
    }
  }

  const img = ctx.getImageData(0, 0, width, height).data;
  const candidates: Array<[number, number]> = [];
  const step = 1;
  const aspect = height / width;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const alpha = img[(y * width + x) * 4 + 3];
      if (alpha > 135) {
        const nx = (x / width - 0.5) * 2.0;
        const ny = (0.5 - y / height) * 2.0 * aspect;
        candidates.push([nx, ny]);
      }
    }
  }

  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }

  return candidates.slice(0, maxPoints);
}

export class TreeFireworks {
  readonly group = new THREE.Group();
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly base: number;
  private readonly depthOffset = -8.8;

  constructor(
    time: { value: number },
    height: { value: number },
    clock: { value: number }
  ) {
    this.base = getGroundHeight(TREE_CENTER.x, TREE_CENTER.z);
    const rand = createRng(20261225);

    const origins: number[] = [];
    const targets: number[] = [];
    const colors: number[] = [];
    // aMeta: x = slot index, y = kind (0=letter, 1=chrysanthemum ray, 2=rocket, 3=flash glow), z = seed, w = size
    const meta: number[] = [];

    const centerY = 20.6;
    const worldHalfWidth = 10.6;
    const worldHeightScale = 10.6;

    for (let slot = 0; slot < PHRASES.length; slot++) {
      const phrase = PHRASES[slot];
      const textPal = phrase.textPalette.map((hex) => new THREE.Color(hex));
      const burstPal = phrase.burstPalette.map((hex) => new THREE.Color(hex));
      const cz = this.depthOffset;

      // 1. Three fast rising rocket trails (center + left/right grand shells)
      const shellCenters: Array<[number, number, number]> = [
        [0.0, centerY + 0.3, cz],
        [-8.6, centerY - 1.1 + (slot % 2) * 1.4, cz - 1.2],
        [8.6, centerY - 0.4 - (slot % 2) * 1.0, cz - 1.2],
      ];

      for (let s = 0; s < shellCenters.length; s++) {
        const [sx, sy, sz] = shellCenters[s];
        const rocketParticles = 24;
        const rCol = burstPal[s % burstPal.length];
        for (let i = 0; i < rocketParticles; i++) {
          const frac = i / rocketParticles;
          origins.push(sx * 0.45, 5.5, sz);
          targets.push(sx, sy, sz);
          colors.push(rCol.r, rCol.g, rCol.b);
          meta.push(slot, 2.0, frac, 0.095 + (1 - frac) * 0.08);
        }

        // Flash halo at each burst apex
        origins.push(sx, sy, sz);
        targets.push(sx, sy, sz);
        colors.push(rCol.r, rCol.g, rCol.b);
        meta.push(slot, 3.0, s * 0.3, s === 0 ? 1.8 : 1.35);
      }

      // 2. Crisp high-density text phrase particles
      const pts = samplePhrasePoints(phrase, 1680, rand);
      for (let i = 0; i < pts.length; i++) {
        const [nx, ny] = pts[i];
        const tx = nx * worldHalfWidth;
        const arch = (1.0 - nx * nx) * 0.55;
        const ty = centerY + ny * worldHeightScale + arch;
        const tz = cz + (rand() - 0.5) * 0.14;

        const baseCol = textPal[Math.floor(rand() * textPal.length)];
        const col = baseCol.clone().lerp(new THREE.Color('#ffffff'), rand() * 0.25);

        origins.push(0.0, centerY + 0.3, cz);
        targets.push(tx, ty, tz);
        colors.push(col.r, col.g, col.b);
        meta.push(slot, 0.0, rand(), 0.084 + rand() * 0.036);
      }

      // 3. Grand multi-ring chrysanthemum & willow firework shells on left & right of the text
      for (let s = 1; s < shellCenters.length; s++) {
        const [sx, sy, sz] = shellCenters[s];
        const primaryCol = burstPal[(s - 1) % burstPal.length];
        const secondaryCol = burstPal[s % burstPal.length];
        const rayCount = 46;
        const trailPerRay = 6;

        for (let r = 0; r < rayCount; r++) {
          // Fibonacci sphere distribution for symmetric, breathtaking firework petals
          const yNorm = 1 - (r / (rayCount - 1)) * 2;
          const rSlice = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
          const theta = r * 2.3999632 + slot * 1.7 + s * 2.1;
          const dirX = Math.cos(theta) * rSlice;
          const dirY = yNorm;
          const dirZ = Math.sin(theta) * rSlice * 0.55;
          const shellRadius = 4.2 + rand() * 1.6;

          // Outer chrysanthemum ray with trailing sparks
          for (let k = 0; k < trailPerRay; k++) {
            const trailFrac = k / trailPerRay; // 0 = tip, 1 = tail
            const dist = shellRadius * (1.0 - trailFrac * 0.42);
            const tx = sx + dirX * dist;
            const ty = sy + dirY * dist;
            const tz = sz + dirZ * dist;

            const col = primaryCol.clone().lerp(new THREE.Color('#fff5db'), (1 - trailFrac) * 0.45);
            origins.push(sx, sy, sz);
            targets.push(tx, ty, tz);
            colors.push(col.r, col.g, col.b);
            // Encode trailFrac in seed [0..1]
            meta.push(slot, 1.0, trailFrac, (0.115 - trailFrac * 0.055));
          }

          // Inner contrasting pistil ring
          if (r % 2 === 0) {
            const innerR = shellRadius * 0.48;
            origins.push(sx, sy, sz);
            targets.push(sx + dirX * innerR, sy + dirY * innerR, sz + dirZ * innerR);
            colors.push(secondaryCol.r, secondaryCol.g, secondaryCol.b);
            meta.push(slot, 1.0, 0.15, 0.095);
          }
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(origins, 3));
    geometry.setAttribute('aTarget', new THREE.Float32BufferAttribute(targets, 3));
    geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('aMeta', new THREE.Float32BufferAttribute(meta, 4));

    const material = new THREE.ShaderMaterial({
      uniforms: {
        t: time,
        height,
        clock,
        startT: { value: FIREWORK_START_T },
        rocketDur: { value: ROCKET_DURATION },
        cycleDur: { value: CYCLE_DURATION },
        slotCount: { value: PHRASES.length },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aTarget;
        attribute vec3 aColor;
        attribute vec4 aMeta;
        uniform float t, height, clock, startT, rocketDur, cycleDur, slotCount;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vSparkle;
        varying float vIsGlow;

        void main() {
          float slot = aMeta.x;
          float kind = aMeta.y;
          float seed = aMeta.z;
          float baseSize = aMeta.w;

          float elapsed = t - startT;
          vec3 p = position;
          float alpha = 0.0;
          float size = baseSize;
          float sparkle = 0.0;
          float isGlow = 0.0;

          if (elapsed >= 0.0) {
            float totalLoop = cycleDur * slotCount;
            float loopT = mod(elapsed, totalLoop);
            float localT = loopT - slot * cycleDur;

            if (localT >= 0.0 && localT < cycleDur) {
              if (kind > 2.5) {
                // Burst flash halo
                float bt = localT - rocketDur;
                if (bt > 0.0 && bt < 1.1) {
                  p = aTarget;
                  alpha = smoothstep(0.0, 0.05, bt) * exp(-4.8 * bt) * 0.55;
                  size = baseSize * (0.7 + 1.4 * smoothstep(0.0, 0.35, bt));
                  isGlow = 1.0;
                }
              } else if (kind > 1.5) {
                // Fast rising rocket trail
                float u = localT / rocketDur;
                float trailOffset = seed * 0.3;
                float tu = u - trailOffset;
                if (u > 0.0 && u < 1.02 && tu > 0.0) {
                  float ease = 1.0 - pow(1.0 - clamp(tu, 0.0, 1.0), 2.4);
                  p = mix(position, aTarget, ease);
                  p.x += sin(tu * 16.0 + slot * 5.0) * 0.12 * (1.0 - tu);
                  float headFade = 1.0 - smoothstep(0.9, 1.02, u);
                  alpha = (1.0 - seed * 0.85) * headFade * 1.1;
                  size = baseSize * (1.25 - seed * 0.65);
                }
              } else {
                float bt = localT - rocketDur;
                if (bt > 0.0) {
                  if (kind < 0.5) {
                    // Crisp text particles: explosive bloom, crisp hold, shimmering fall
                    float expand = 1.0 - exp(-8.8 * bt);
                    p = mix(position, aTarget, expand);
                    float driftStart = max(0.0, bt - 3.25);
                    p.y -= 0.24 * driftStart * driftStart + 0.1 * driftStart * seed;

                    float fadeIn = smoothstep(0.0, 0.09, bt);
                    float fadeOut = 1.0 - smoothstep(3.55, 4.75 + seed * 0.22, bt);
                    float twinkle = 0.82 + 0.18 * sin(clock * 8.5 + seed * 47.0);
                    float flash = 1.0 + 0.75 * exp(-bt * 6.0);
                    alpha = fadeIn * fadeOut * twinkle * flash;
                    sparkle = step(0.9, seed);
                    size = baseSize * (0.94 + 0.18 * twinkle);
                  } else {
                    // Grand chrysanthemum/willow rays with trailing drag & graceful droop
                    float trailLag = seed * 0.14;
                    float rt = max(0.0, bt - trailLag);
                    float expand = 1.0 - exp(-3.8 * rt);
                    p = mix(position, aTarget, expand);
                    // Willow gravity droop
                    p.y -= 0.68 * rt * rt;

                    float fadeIn = smoothstep(0.0, 0.05, rt);
                    float fadeOut = 1.0 - smoothstep(1.4, 3.1 - seed * 0.6, rt);
                    float crackle = 0.65 + 0.35 * sin(clock * 15.0 + seed * 83.0 + position.x * 9.0);
                    alpha = fadeIn * fadeOut * crackle * (1.15 - seed * 0.55);
                    sparkle = step(seed, 0.18);
                    size = baseSize * (1.0 - 0.3 * smoothstep(0.0, 2.8, rt));
                  }
                }
              }
            }
          }

          vColor = aColor;
          vAlpha = alpha;
          vSparkle = sparkle;
          vIsGlow = isGlow;

          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float maxPx = isGlow > 0.5 ? 140.0 : 16.0;
          gl_PointSize = clamp(size * (1.0 + sparkle * 0.65) * height / max(1.0, -mvPosition.z), 1.6, maxPx);
          if (alpha < 0.008) gl_Position.w = -1.0;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vSparkle;
        varying float vIsGlow;

        void main() {
          vec2 d = abs(gl_PointCoord * 2.0 - 1.0);
          float r = dot(d, d);
          if (vIsGlow > 0.5) {
            float halo = exp(-r * 4.2) * (1.0 - smoothstep(0.5, 1.0, r));
            gl_FragColor = vec4(vColor * 1.4, halo * vAlpha);
            return;
          }
          // Crisp core for legible text + star glint for firework tips
          float core = exp(-r * 16.0) + 0.1 * exp(-r * 3.8);
          core += vSparkle * 0.7 * exp(-min(d.x, d.y) * 19.0 - r * 4.0);
          vec3 col = vColor * 1.85;
          gl_FragColor = vec4(col, core * vAlpha);
        }
      `,
    });

    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;

    this.group.position.set(TREE_CENTER.x, this.base, TREE_CENTER.z);
    this.group.add(this.points);
  }

  faceCamera(cameraPos: THREE.Vector3) {
    const dx = cameraPos.x - TREE_CENTER.x;
    const dz = cameraPos.z - TREE_CENTER.z;
    this.group.rotation.y = Math.atan2(dx, dz);
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

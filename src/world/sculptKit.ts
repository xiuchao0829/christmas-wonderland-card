import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MarchingCubes } from 'three/examples/jsm/objects/MarchingCubes.js';

/**
 * Material-grouped vertex-color Batch merger (from threejs-dream-architecture):
 * Merges hundreds of high-detail beveled bricks, roof snow cushions, arch moldings,
 * or tree lobes into a single draw call with per-vertex tinting & crevice AO.
 */
export class GeometryBatch {
  private parts: THREE.BufferGeometry[] = [];

  add(
    sourceGeo: THREE.BufferGeometry,
    matrix?: THREE.Matrix4,
    color: THREE.ColorRepresentation = '#ffffff',
    aoTopBright = 0
  ): void {
    const g = sourceGeo.clone();
    if (!g.index) {
      const count = g.attributes.position.count;
      const idx = new Uint32Array(count);
      for (let i = 0; i < count; i++) idx[i] = i;
      g.setIndex(new THREE.BufferAttribute(idx, 1));
    }

    // Keep only position, normal, uv, color so mergeGeometries never fails on mismatched attrs
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'color') {
        g.deleteAttribute(key);
      }
    }

    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }

    const posAttr = g.attributes.position;
    let minY = Infinity;
    let maxY = -Infinity;
    if (aoTopBright > 0) {
      for (let i = 0; i < posAttr.count; i++) {
        const y = posAttr.getY(i);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }

    const baseCol = new THREE.Color(color);
    const existingColor = g.attributes.color;
    const colors = new Float32Array(posAttr.count * 3);
    const spanY = Math.max(0.001, maxY - minY);

    for (let i = 0; i < posAttr.count; i++) {
      let shade = 1.0;
      if (aoTopBright > 0) {
        const ny = (posAttr.getY(i) - minY) / spanY;
        shade = 1.0 - aoTopBright * (1.0 - ny);
      }
      const er = existingColor ? existingColor.getX(i) : 1;
      const eg = existingColor ? existingColor.getY(i) : 1;
      const eb = existingColor ? existingColor.getZ(i) : 1;
      colors[i * 3] = baseCol.r * er * shade;
      colors[i * 3 + 1] = baseCol.g * eg * shade;
      colors[i * 3 + 2] = baseCol.b * eb * shade;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    // The height gradient is local to each sculpt, independent of placement or scale.
    if (matrix) g.applyMatrix4(matrix);
    this.parts.push(g);
  }

  isEmpty(): boolean {
    return this.parts.length === 0;
  }

  /** Keep the visible section of the trail cheap to render and shadow. */
  finishSections(): THREE.BufferGeometry[] {
    const sections = new Map<number, THREE.BufferGeometry[]>();
    for (const part of this.parts) {
      const key = Math.floor(part.attributes.position.getZ(0) / 12);
      if (!sections.has(key)) sections.set(key, []);
      sections.get(key)!.push(part);
    }
    this.parts = [];
    return Array.from(sections.values(), parts => {
      const merged = mergeGeometries(parts, false)!;
      for (const part of parts) part.dispose();
      merged.computeBoundingBox();
      return merged;
    });
  }

  finish(): THREE.BufferGeometry {
    if (this.parts.length === 0) {
      return new THREE.BufferGeometry();
    }
    const merged = mergeGeometries(this.parts, false);
    for (const p of this.parts) {
      p.dispose();
    }
    this.parts = [];
    return merged || new THREE.BufferGeometry();
  }
}

/**
 * Seamless Closed Parametric Ring Surface (`ringSurface` from threejs-dream-architecture):
 * Shares seam vertices at 0 and 2*PI so specular & felt highlights wrap 360° with zero seam line.
 * Callback returns { pos, colorShade } for each (angle, v in [0, 1]).
 */
export function ringSurface(
  columns: number,
  rows: number,
  evaluate: (angle: number, v: number) => { x: number; y: number; z: number; shade?: number },
  baseColor: THREE.ColorRepresentation = '#ffffff',
  winding: 'auto' | 'bottom-up' = 'auto'
): THREE.BufferGeometry {
  const vertCount = columns * (rows + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);
  const col = new THREE.Color(baseColor);

  let ptr = 0;
  let uvPtr = 0;
  let cPtr = 0;

  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    for (let c = 0; c < columns; c++) {
      const u = c / columns;
      const angle = u * Math.PI * 2;
      const sample = evaluate(angle, v);
      positions[ptr++] = sample.x;
      positions[ptr++] = sample.y;
      positions[ptr++] = sample.z;

      uvs[uvPtr++] = u;
      uvs[uvPtr++] = v;

      const s = sample.shade ?? 1.0;
      colors[cPtr++] = col.r * s;
      colors[cPtr++] = col.g * s;
      colors[cPtr++] = col.b * s;
    }
  }

  const indices: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const nextC = (c + 1) % columns;
      const a = r * columns + c;
      const b = r * columns + nextC;
      const d = (r + 1) * columns + c;
      const e = (r + 1) * columns + nextC;
      indices.push(a, d, b, b, d, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // A folded, off-axis lobe can have its centre outside the surface.
  // Keep known bottom-up winding in that case, instead of inferring it
  // from radial normals as for a surface of revolution.
  if (winding === 'bottom-up') return geo;
  const normAttr = geo.attributes.normal;
  let radialDot = 0;
  for (let i = 0; i < vertCount; i++) {
    radialDot +=
      positions[i * 3] * normAttr.getX(i) +
      positions[i * 3 + 2] * normAttr.getZ(i) +
      positions[i * 3 + 1] * normAttr.getY(i) * 0.12;
  }
  if (radialDot < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const tmp = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = tmp;
    }
    geo.setIndex(indices);
    geo.computeVertexNormals();
  }

  return geo;
}

/**
 * Rounded 3D beveled stone / brick / gift box primitive (no harsh razor-sharp 90° edges!).
 */
export function createBeveledBox(
  w: number,
  h: number,
  d: number,
  bevel = 0.06,
  segs = 3
): THREE.BufferGeometry {
  // Concentrate subdivisions on the fillet. Adjacent faces share matching normals.
  const steps = Math.min(5, Math.max(3, 2 * segs - 1));
  const geo = new THREE.BoxGeometry(1, 1, 1, steps, steps, steps);
  const { position, normal } = geo.attributes;
  const radius = Math.min(bevel, w * 0.498, h * 0.498, d * 0.498);
  const inner = new THREE.Vector3(w, h, d).multiplyScalar(0.5).addScalar(-radius);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const edge = (u: number) => Math.sign(u) * Math.max(0, (Math.abs(u) * 2 * steps - 1) / (steps - 1));
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    n.set(edge(p.x), edge(p.y), edge(p.z)).normalize();
    p.set(Math.sign(p.x), Math.sign(p.y), Math.sign(p.z)).multiply(inner).addScaledVector(n, radius);
    position.setXYZ(i, p.x, p.y, p.z);
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geo;
}

/**
 * Plump, tactile 3D 5-pointed star with soft domed faces (for Guiding Star & Tree Topper).
 */
export function createSoftStar(radius: number) {
  const shape = new THREE.Shape();
  const points = Array.from({length:10}, (_,i) => {
    const a = Math.PI/2 + i*Math.PI/5;
    return new THREE.Vector2(Math.cos(a),Math.sin(a)).multiplyScalar(i%2 ? .49 : .99);
  });
  points.forEach((p,i) => {
    const round = i%2 ? .13 : .23;
    const a = p.clone().lerp(points[(i+9)%10],round);
    const b = p.clone().lerp(points[(i+1)%10],round);
    if (i) shape.lineTo(a.x,a.y);
    else shape.moveTo(a.x,a.y);
    shape.quadraticCurveTo(p.x,p.y,b.x,b.y);
  });
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape,{
    depth:.13, bevelSize:.078, bevelThickness:.13, bevelSegments:8, curveSegments:10,
  });
  geometry.translate(0,0,-.065);
  geometry.scale(radius,radius,radius);
  const material = new THREE.ShaderMaterial({
    uniforms:{ radius:{value:radius} },
    vertexShader:`
      uniform float radius;
      varying vec2 p;
      varying vec3 n;
      void main(){
        p=position.xy/radius;
        n=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 p;
      varying vec3 n;
      void main(){
        float d=length(p);
        float rays=.5+.5*sin(5.*atan(p.y, p.x+.00001));
        float heart=exp(-d*d*(10.-5.*rays));
        float rim=1.-clamp(abs(n.z),0.,1.);
        float dust=fract(52.982*fract(dot(floor(p*94.),vec2(.06711,.00584))));
        vec3 gold=mix(vec3(1.86,.92,.24),vec3(1.65,.65,.12),smoothstep(.28,.94,d));
        gold+=vec3(2.8,2.55,1.54)*heart + vec3(.67,.56,.32)*rim;
        gold+=vec3(1.,.85,.51)*(.14*dust+.68*smoothstep(.945,1.,dust));
        gl_FragColor=vec4(gold,1.);
      }`,
  });
  return new THREE.Mesh(geometry, material);
}

/**
 * Static SDF Smooth-Union Sculpting (`MarchingCubes` from threejs-dream-architecture):
 * Evaluates tapered capsule segments with polynomial smooth union, extracts a static
 * BufferGeometry once at startup, and immediately disposes temporary workspace.
 */
export interface SdfCapsule {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  ra: number;
  rb: number;
}

export function bakeSdfCapsulesGeometry(
  capsules: SdfCapsule[],
  halfExtent: THREE.Vector3,
  resolution = 44,
  smoothBlend = 0.14
): THREE.BufferGeometry {
  const dummyMat = new THREE.MeshBasicMaterial();
  const mc = new MarchingCubes(resolution, dummyMat, false, false, 60000);
  mc.isolation = 0;

  const field = mc.field;
  field.fill(-1.0);

  const res = resolution;
  for (let k = 1; k < res - 1; k++) {
    const wz = ((k / (res - 1)) * 2 - 1) * halfExtent.z;
    for (let j = 1; j < res - 1; j++) {
      const wy = ((j / (res - 1)) * 2 - 1) * halfExtent.y;
      for (let i = 1; i < res - 1; i++) {
        const wx = ((i / (res - 1)) * 2 - 1) * halfExtent.x;

        let minDist = 10.0;
        for (let c = 0; c < capsules.length; c++) {
          const cap = capsules[c];
          const pax = wx - cap.ax;
          const pay = wy - cap.ay;
          const paz = wz - cap.az;
          const bax = cap.bx - cap.ax;
          const bay = cap.by - cap.ay;
          const baz = cap.bz - cap.az;
          const baba = bax * bax + bay * bay + baz * baz;
          const h =
            baba > 0.00001
              ? THREE.MathUtils.clamp((pax * bax + pay * bay + paz * baz) / baba, 0, 1)
              : 0;
          const dx = pax - bax * h;
          const dy = pay - bay * h;
          const dz = paz - baz * h;
          const r = cap.ra + (cap.rb - cap.ra) * h;
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - r;

          // Polynomial smooth union (smin)
          const blendH = Math.max(0, smoothBlend - Math.abs(d - minDist)) / smoothBlend;
          minDist = Math.min(d, minDist) - blendH * blendH * smoothBlend * 0.25;
        }

        // MarchingCubes renders surface at field == isolation (0), positive inside
        field[i + j * res + k * res * res] = -minDist;
      }
    }
  }

  mc.update();
  const count = mc.count;
  const posArr = new Float32Array(count * 3);
  const normArr = new Float32Array(count * 3);
  const colArr = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    posArr[i * 3] = mc.positionArray[i * 3] * halfExtent.x;
    posArr[i * 3 + 1] = mc.positionArray[i * 3 + 1] * halfExtent.y;
    posArr[i * 3 + 2] = mc.positionArray[i * 3 + 2] * halfExtent.z;

    normArr[i * 3] = mc.normalArray[i * 3];
    normArr[i * 3 + 1] = mc.normalArray[i * 3 + 1];
    normArr[i * 3 + 2] = mc.normalArray[i * 3 + 2];

    colArr[i * 3] = 1;
    colArr[i * 3 + 1] = 1;
    colArr[i * 3 + 2] = 1;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  out.setAttribute('color', new THREE.BufferAttribute(colArr, 3));

  mc.geometry.dispose();
  dummyMat.dispose();
  return out;
}

/**
 * Auto-instancing helper (`kit()` from threejs-dream-architecture) for high-count pebbles, pearls, etc.
 */
export class InstanceCollector {
  private matrices: THREE.Matrix4[] = [];
  private colors: THREE.Color[] = [];

  add(matrix: THREE.Matrix4, color: THREE.ColorRepresentation = '#ffffff'): void {
    this.matrices.push(matrix.clone());
    this.colors.push(new THREE.Color(color));
  }

  build(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    castShadow = true,
    receiveShadow = true
  ): THREE.InstancedMesh {
    const count = Math.max(1, this.matrices.length);
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    if (this.matrices.length === 0) {
      mesh.count = 0;
    } else {
      for (let i = 0; i < this.matrices.length; i++) {
        mesh.setMatrixAt(i, this.matrices[i]);
        mesh.setColorAt(i, this.colors[i]);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    return mesh;
  }
}

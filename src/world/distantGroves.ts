import { GeometryBatch, ringSurface } from './sculptKit';
import { composeMatrix } from './propsAndCharacters';

// Distant silhouettes share low-resolution templates. The main avenue trees
// retain their detailed scallops, cords, pearls and warm lights.
const skirt = ringSurface(20, 6, (a, t) => {
  const wave = Math.cos(a * 5);
  const r = Math.sin(t * 1.82) * (1 + 0.055 * wave);
  return {
    x: Math.cos(a) * r,
    y: 1.45 * (1 - t) - 0.064 * wave * t,
    z: Math.sin(a) * r,
    shade: 0.88 + wave * 0.09,
  };
});
const cap = ringSurface(20, 5, (a, t) => {
  const wave = Math.cos(a * 5);
  const r = Math.sin(t * 1.66) * (1.05 + 0.055 * wave);
  return {
    x: Math.cos(a) * r,
    y: 1.53 - t * 1.25 - 0.09 * wave * t,
    z: Math.sin(a) * r,
  };
});

export function addDistantPine(
  glazeBatch: GeometryBatch,
  snowBatch: GeometryBatch,
  x: number,
  y: number,
  z: number,
  scale: number,
  color: string,
  yaw: number
) {
  for (let i = 0; i < 3; i++) {
    const r = scale * (1.24 - i * 0.245);
    const m = composeMatrix(x, y + i * scale * 0.82, z, 0, yaw + i * 0.53, 0, r, scale, r);
    glazeBatch.add(skirt, m, color);
    snowBatch.add(cap, m, '#f7f1fb');
  }
}

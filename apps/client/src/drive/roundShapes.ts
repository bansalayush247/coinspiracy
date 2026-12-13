// Round shapes the car view adds of its own: tapering poles and limbs, and soft shadows and pools of light on the ground.
import { packColor, packTraits, type Layer, type MeshWriter } from './mesh.js';
import { faceTone } from './solidPen.js';
import type { V3 } from './types.js';

const still = packTraits(0);

/** Adds a ring-shaped stretch of trunk, bough or cone between two points, `n` sides round. */
export function addLimb(out: MeshWriter, a: V3, b: V3, ra: number, rb: number, color: number, n = 6, layer: Layer = 'solid', traits = still): void {
  const first = out.size;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    const [c, s] = [Math.cos(t), Math.sin(t)];
    const paint = packColor(faceTone(color, [c, s, 0]));
    out.vertex(a[0] + c * ra, a[1] + s * ra, a[2], 0, 0, 0, paint, traits);
    out.vertex(b[0] + c * rb, b[1] + s * rb, b[2], 0, 0, 0, paint, traits);
  }
  for (let i = 0; i < n; i++) {
    const k = first + i * 2;
    out.triangle(k, k + 2, k + 3, layer);
    out.triangle(k, k + 3, k + 1, layer);
  }
}

/** Lays a soft round shadow on the ground. */
export function addShade(out: MeshWriter, x: number, y: number, z: number, rx: number, ry: number, alpha: number, color = 0x24183c, traits = still): void {
  const first = out.size;
  out.vertex(x, y, z, 0, 0, 0.012, packColor(color, alpha), traits);
  const n = 16;
  for (let i = 0; i < n; i++) out.vertex(x + Math.cos((i / n) * Math.PI * 2) * rx, y + Math.sin((i / n) * Math.PI * 2) * ry, z, 0, 0, 0.012, packColor(color, 0), traits);
  for (let i = 0; i < n; i++) out.triangle(first, first + 1 + i, first + 1 + ((i + 1) % n), 'clear');
}

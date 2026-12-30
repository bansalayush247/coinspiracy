// The heaps of cloud round the edge of the sky: where they stand, and the sheet of them that tools/blender/clouds.py renders.
import { smooth } from './gl.js';
import type { StackPlan } from './layerStack.js';

/** How the clouds lie on their sheet: so many side by side and one above the other, and each one's size in pixels. */
export const CLOUD_SHEET = { across: 2, down: 4, width: 768, height: 336 } as const;

/** How many numbers a corner of a cloud is told by: its cloud's place (4) and its own (4). */
export const CLOUD_FLOATS = 8;

// A row of clouds all the way round: how many, half how wide in turns of the head, how high their middles stand and by how
// much that differs, how fast they drift, how deep in the haze they are, and where the first one is.
interface Row {
  readonly count: number;
  readonly half: number;
  readonly middle: number;
  readonly spread: number;
  readonly drift: number;
  readonly deep: number;
  readonly from: number;
}

// Small hazy ones low down come first, then larger ones in front of them.
const ROWS: readonly Row[] = [
  { count: 10, half: 0.19, middle: 0.07, spread: 0.03, drift: 0.0005, deep: 0.42, from: 0.4 },
  { count: 5, half: 0.29, middle: 0.18, spread: 0.07, drift: 0.0009, deep: 0.16, from: 1.7 },
  { count: 3, half: 0.4, middle: 0.35, spread: 0.08, drift: 0.0014, deep: 0.03, from: 2.9 },
];
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const;

/** Every cloud's corners, the farthest first. */
export function cloudBank(): Float32Array {
  const { across, down, width, height } = CLOUD_SHEET;
  const out: number[] = [];
  for (const { count, half, middle, spread, drift, deep, from } of ROWS) {
    for (let i = 0; i < count; i++) {
      // Plain arithmetic scatters them, the same way on every device.
      const odd = (k: number): number => ((i * 0.618034 + from) * k) % 1;
      const round = ((i + 0.62 * odd(7.3)) / count) * Math.PI * 2 + from;
      const w = half * (0.72 + 0.56 * odd(3.7));
      const h = (w * height) / width;
      const y = middle + (odd(5.1) - 0.5) * spread;
      const kind = (i * 5 + Math.round(from * 10)) % (across * down);
      const [u0, v0] = [(kind % across) / across, Math.floor(kind / across) / down];
      for (const [cx, cy] of CORNERS) out.push(round, y, drift, deep, cx * w, cy * h, u0 + (0.5 + cx * 0.5) / across, v0 + (0.5 - cy * 0.5) / down);
    }
  }
  return new Float32Array(out);
}

// Asked for only when needed, since the tools that read the drawings run where there is no Vite.
const urls = (): Readonly<Record<string, string>> => import.meta.glob<string>('../art/sky/*.webp', { eager: true, query: '?url', import: 'default' });

// Alpha says how much sky a cloud hides, and its colours are light from three sides: neither may touch the other.
const AS_IS = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' } as const;

async function fetched(size: readonly [number, number], signal: AbortSignal): Promise<readonly ImageBitmap[]> {
  const url = urls()['../art/sky/clouds.webp'];
  if (url === undefined) throw new Error('no clouds.webp');
  const answer = await fetch(url, { signal });
  if (!answer.ok) throw new Error(`clouds.webp: ${String(answer.status)}`);
  return [await createImageBitmap(await answer.blob(), { ...AS_IS, resizeWidth: size[0], resizeHeight: size[1] })];
}

/** The clouds' sheet, a stack of one; `low` keeps it at half its size, for a slow device. */
export function cloudPlan(low: boolean): StackPlan {
  const by = low ? 2 : 1;
  const size = [(CLOUD_SHEET.across * CLOUD_SHEET.width) / by, (CLOUD_SHEET.down * CLOUD_SHEET.height) / by] as const;
  return {
    layers: 1,
    size,
    standInSize: [1, 1],
    standIn: () => new Uint8Array(4),
    fetch: (signal) => fetched(size, signal),
    finish: (gl) => { smooth(gl, gl.TEXTURE_2D_ARRAY, gl.CLAMP_TO_EDGE, 1); },
  };
}

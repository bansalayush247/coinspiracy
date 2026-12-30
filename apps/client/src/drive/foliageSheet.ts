// The foliage sheet: its pictures, and the dappled patches in the colours of each that stand in for them until they come.
import { FOLIAGE, LAYER_TONES, cellsOf, type Cell, type CellName } from './foliage.js';
import { rng } from '../game/groundPaint.js';
import { smooth } from './gl.js';
import type { StackPlan } from './layerStack.js';
import listed from '../art/foliage/foliage.json' with { type: 'json' };

const CHANNELS = 4;
// Pixels a side of the patches that stand in for a layer, and about how many of them are leaves.
const STAND_IN = 64;
const LEAFY = 0.66;
const SLANT = 2;

const inside = ({ x, y, w, h }: Cell, u: number, v: number): boolean => u >= x && u < x + w && v >= y && v < y + h;

/** A layer as it looks until its picture has come: dabs of its own colour that thin out toward the edges of each cell. */
export function standIn(layer: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(STAND_IN * STAND_IN * CHANNELS);
  const tone = LAYER_TONES[layer] ?? [0, 0, 0];
  const rand = rng(layer * 911 + 7);
  const cells = (Object.keys(listed.cells) as CellName[]).flatMap((name) => cellsOf(name).filter((cell) => cell.layer === layer));
  // Bark fills its layer.
  const whole = cells.every(({ w, h }) => w === 1 && h === 1);
  for (let row = 0; row < STAND_IN; row += 2) {
    for (let column = 0; column < STAND_IN; column += 2) {
      const [u, v] = [(column + 1) / STAND_IN, (row + 1) / STAND_IN];
      const cell = cells.find((one) => inside(one, u, v));
      const off = cell === undefined ? 1 : Math.hypot(((u - cell.x) / cell.w) * 2 - 1, ((v - cell.y) / cell.h) * 2 - 1);
      const there = whole || rand() < LEAFY * Math.min(1, (1.05 - off) * 3);
      const light = 0.75 + rand() * 0.5;
      if (!there) continue;
      for (const at of [0, 1, STAND_IN, STAND_IN + 1]) {
        const spot = (row * STAND_IN + column + at) * CHANNELS;
        for (let k = 0; k < 3; k++) out[spot + k] = Math.min(255, (tone[k] ?? 0) * light);
        out[spot + 3] = 255;
      }
    }
  }
  return out;
}

// Asked for only when needed, since the tools that read the drawings run where there is no Vite.
const urls = (): Readonly<Record<string, string>> => import.meta.glob<string>('../art/foliage/*.webp', { eager: true, query: '?url', import: 'default' });

// Colours are kept multiplied by how much there is of them, so that nothing clear bleeds in when a picture is made smaller.
const AS_IS = { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' } as const;

// The layers in one file, cut apart away from the page's own work.
async function cut(file: number, size: number, signal: AbortSignal): Promise<ImageBitmap[]> {
  const url = urls()[`../art/foliage/foliage-${file}.webp`];
  if (url === undefined) throw new Error(`no foliage-${file}.webp`);
  const answer = await fetch(url, { signal });
  if (!answer.ok) throw new Error(`foliage-${file}.webp: ${answer.status}`);
  const page = await createImageBitmap(await answer.blob(), AS_IS);
  const { across, down, layers, size: edge } = FOLIAGE;
  const count = Math.min(across * down, layers - file * across * down);
  try {
    return await Promise.all(Array.from({ length: count }, (_, i) => createImageBitmap(page, (i % across) * edge, Math.floor(i / across) * edge, edge, edge, { ...AS_IS, resizeWidth: size, resizeHeight: size })));
  } finally {
    page.close();
  }
}

/** The foliage sheet's layers; `low` keeps them at half their size, for a slow device. */
export function foliagePlan(low: boolean): StackPlan {
  const size = FOLIAGE.size >> (low ? 1 : 0);
  const files = Math.ceil(FOLIAGE.layers / (FOLIAGE.across * FOLIAGE.down));
  return {
    layers: FOLIAGE.layers,
    size: [size, size],
    standInSize: [STAND_IN, STAND_IN],
    standIn,
    fetch: async (signal) => (await Promise.all(Array.from({ length: files }, (_, file) => cut(file, size, signal)))).flat(),
    finish: (gl, standsIn) => { smooth(gl, gl.TEXTURE_2D_ARRAY, gl.REPEAT, standsIn ? 1 : SLANT); },
  };
}

// Seamless sheets of grit, grass, sand and grain that give the painted ground its texture (see tools/blender/ground.py).
// Middle grey leaves the paint under it alone, so every district keeps its own colours.
import asphalt from '../art/ground/asphalt.webp';
import concrete from '../art/ground/concrete.webp';
import paving from '../art/ground/paving.webp';
import planks from '../art/ground/planks.webp';
import sand from '../art/ground/sand.webp';
import turf from '../art/ground/turf.webp';
import water from '../art/ground/water.webp';
import type { Ctx } from '../game/groundPaint.js';

/** What a tile of ground is laid with. */
export type GroundSheet = 'asphalt' | 'concrete' | 'paving' | 'planks' | 'sand' | 'turf' | 'water';

const URLS: Readonly<Record<GroundSheet, string>> = { asphalt, concrete, paving, planks, sand, turf, water };
const SHEETS = Object.keys(URLS) as readonly GroundSheet[];
// How many tiles one sheet covers each way.
const TILES = 8;

let loaded: ReadonlyMap<GroundSheet, HTMLImageElement> = new Map();
let coming: Promise<boolean> | null = null;

/** Fetches the sheets once; true if they came, so that ground painted before can be painted again. */
export function loadGroundSheets(): Promise<boolean> {
  coming ??= Promise.all(
    SHEETS.map(async (name) => {
      const image = new Image();
      image.src = URLS[name];
      await image.decode();
      return [name, image] as const;
    }),
  ).then(
    (all) => {
      loaded = new Map(all);
      return true;
    },
    () => {
      coming = null;
      return false;
    },
  );
  return coming;
}

/** Lays the sheets over `size` by `size` tiles from `c0`, `r0`, in tile units; does nothing until they have arrived. */
export function layGroundSheets(ctx: Ctx, c0: number, r0: number, size: number, sheetAt: (c: number, r: number) => GroundSheet | null): void {
  if (loaded.size === 0) return;
  // One path to a sheet, so no seams show between neighbours.
  const paths = new Map<GroundSheet, Path2D>();
  for (let r = r0; r < r0 + size; r++) {
    for (let c = c0; c < c0 + size; c++) {
      const sheet = sheetAt(c, r);
      if (sheet === null) continue;
      const path = paths.get(sheet) ?? new Path2D();
      paths.set(sheet, path);
      path.rect(c, r, 1, 1);
    }
  }
  ctx.save();
  ctx.globalCompositeOperation = 'hard-light';
  for (const [sheet, path] of paths) {
    const image = loaded.get(sheet);
    const pattern = image === undefined ? null : ctx.createPattern(image, 'repeat');
    if (image === undefined || pattern === null) continue;
    pattern.setTransform(new DOMMatrix().scale(TILES / image.naturalWidth));
    ctx.fillStyle = pattern;
    ctx.fill(path);
  }
  ctx.restore();
}

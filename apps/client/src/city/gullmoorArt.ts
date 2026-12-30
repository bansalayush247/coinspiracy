// Everything that stands in Gullmoor, chunk by chunk, as pieces that sort and fade on their own: heaps, hummocks, the
// breaker's yard and the gatehouse compound.
import { tileAt, type Box } from '@byzantine-council/shared';
import { CHUNK, CITY_BUILDINGS, CITY_MAP, SCRAP, TIP_GROUND, tipPartAt, type Scrap } from '@byzantine-council/shared/city';
import { P } from '../beach/beachArt.js';
import { ART_SCALE, TILE_H } from '../game/iso.js';
import { outOf, type Material } from '../game/solid.js';
import { gatehouseParts } from './gatehouseArt.js';
import { HEAP_HEIGHT, drawHeap, drawHummock, drawSkip, heapKindAt, hummockKindAt } from './tipHeaps.js';
import { drawAerial, drawBaler, drawBales, drawBrazier, drawCraneBase, drawOldBoat, drawOldBus, drawTurbineTower, drawTyres, drawWrecks } from './scrapyardArt.js';
import { TALL, type G } from './scrapShapes.js';

/** One thing standing in Gullmoor: how to draw it, what it sorts by, and the screen box that holds it. */
export interface TipPiece {
  readonly draw: (g: G) => void;
  readonly depth: number;
  /** How faint it turns while someone stands behind it; null for what is too thin or too low to hide anyone. */
  readonly faded: number | null;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  /** How far parts too thin to hide anyone, such as a mast, reach past that box, in world pixels. */
  readonly spill?: number;
  /** The name of its picture (see cityPictures.ts); without one it is only drawn. */
  readonly picture?: string;
  /** For a thing shaped like a box, where its back corner lies across the screen: its top falls away to either side of it. */
  readonly peak?: number;
}

type DepthOf = (x: number, y: number) => number;

// How much a one-tile step towards the viewer adds to a piece's depth.
const DEPTH_STEP = TILE_H / 2;

/** The depth of one part of the gatehouse lot: over everyone west or north of it, under everyone south or east. */
export const lotPartDepth = (lot: Box, part: number): number => (lot.c1 + lot.r1 + 2) * DEPTH_STEP - 8 + part;

/** The name of the picture of one part of the gatehouse lot. */
export const lotPartName = (part: number): string => `gate-${String(part)}`;

/** The screen box of a footprint in tiles with things standing `height` tiles tall on it. */
function screenBox({ c0, r0, c1, r1 }: Box, height: number): Pick<TipPiece, 'left' | 'right' | 'top' | 'bottom'> {
  return { left: P(c0, r1 + 1).x, right: P(c1 + 1, r0).x, top: P(c0, r0).y - height * TALL * ART_SCALE, bottom: P(c1 + 1, r1 + 1).y };
}

const tile = (c: number, r: number): Box => ({ c0: c, r0: r, c1: c, r1: r });
const inChunk = (c: number, r: number, cx: number, cy: number): boolean => Math.floor(c / CHUNK) === cx && Math.floor(r / CHUNK) === cy;

/** Gullmoor's pieces whose front corner lies in one chunk; none for the rest of the city. `depthOf` sorts single tiles. */
export function tipPieces(cx: number, cy: number, depthOf: DepthOf): readonly TipPiece[] {
  const pieces: TipPiece[] = [];
  for (const part of ['tip', 'moor'] as const) {
    const { c0, r0, c1, r1 } = TIP_GROUND[part];
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (!inChunk(c, r, cx, cy)) continue;
        const t = tileAt(CITY_MAP, c, r);
        if (t !== 'M' && t !== 'C') continue;
        const depth = depthOf(c + 0.5, r + 0.5);
        if (t === 'C') pieces.push({ depth, faded: 0.3, draw: (g) => { drawSkip(g, c, r); }, ...screenBox(tile(c, r), 1) });
        else if (part === 'tip') pieces.push({ depth, faded: 0.3, draw: (g) => { drawHeap(g, c, r); }, ...screenBox(tile(c, r), HEAP_HEIGHT[heapKindAt(c, r)] + 0.5) });
        else pieces.push({ depth, faded: 0.3, draw: (g) => { drawHummock(g, c, r); }, ...screenBox(tile(c, r), hummockKindAt(c, r) === 'thorn' ? 2 : 1.4) });
      }
    }
  }
  for (const s of SCRAP) {
    const { c0, r0, c1, r1 } = s.box;
    if (!inChunk(c1, r1, cx, cy)) continue;
    const single = c0 === c1 && r0 === r1;
    const { high, faded } = SCRAP_LOOKS[s.kind];
    pieces.push({ depth: single ? depthOf(c0 + 0.5, r0 + 0.5) : (c1 + r1 + 2) * DEPTH_STEP, faded, draw: (g) => { drawScrap(g, s); }, ...screenBox(s.box, high) });
  }
  const lot = CITY_BUILDINGS.find((b) => b.kind === 'gatehouse')?.box;
  if (lot !== undefined && inChunk(lot.c1, lot.r1, cx, cy)) {
    for (const [i, { draw, area: [x0, y0, x1, y1], high, faded }] of gatehouseParts(lot).entries()) {
      pieces.push({ depth: lotPartDepth(lot, i), faded, draw, picture: lotPartName(i), left: P(x0, y1).x, right: P(x1, y0).x, top: P(x0, y0).y - high * TALL * ART_SCALE, bottom: P(x1, y1).y });
    }
  }
  return pieces;
}

// How high each kind of scrap reaches, in tiles, and how faint it turns in front of someone. Masts are too thin to hide anyone.
const SCRAP_LOOKS: Readonly<Record<Scrap['kind'], { readonly high: number; readonly faded: number | null }>> = {
  aerial: { high: 6.4, faded: null },
  turbine: { high: 7.6, faded: null },
  crane: { high: 0.6, faded: 0.4 },
  baler: { high: 1.5, faded: 0.3 },
  bus: { high: 1.4, faded: 0.3 },
  boat: { high: 3, faded: 0.3 },
  wrecks: { high: 1.3, faded: 0.3 },
  tyres: { high: 0.8, faded: 0.3 },
  bales: { high: 1.3, faded: 0.3 },
  brazier: { high: 0.6, faded: null },
};

// What each kind of scrap is mostly made of.
const SCRAP_MADE: Readonly<Record<Scrap['kind'], Material>> = {
  aerial: 'steel', turbine: 'steel', crane: 'steel', baler: 'steel', bus: 'steel', boat: 'wood', wrecks: 'rust', tyres: 'paint', bales: 'rust', brazier: 'rust',
};

function drawScrap(g: G, scrap: Scrap): void {
  outOf(SCRAP_MADE[scrap.kind], () => { drawKind(g, scrap); });
}

function drawKind(g: G, { kind, box: { c0, r0 } }: Scrap): void {
  switch (kind) {
    case 'aerial': drawAerial(g, c0, r0); return;
    case 'turbine': drawTurbineTower(g, c0, r0); return;
    case 'crane': drawCraneBase(g, c0, r0); return;
    case 'baler': drawBaler(g, c0, r0); return;
    case 'bus': drawOldBus(g, c0, r0); return;
    case 'boat': drawOldBoat(g, c0, r0); return;
    case 'wrecks': drawWrecks(g, c0, r0); return;
    case 'tyres': drawTyres(g, c0, r0); return;
    case 'bales': drawBales(g, c0, r0); return;
    case 'brazier': drawBrazier(g, c0, r0); return;
  }
}

/** Whether Gullmoor draws what stands on a tile itself, so the rest of the city leaves it alone. */
export const tipOwns = (c: number, r: number): boolean => tipPartAt(c, r) !== null;

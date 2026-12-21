// What stands on the city's open ground and blocks walkers and cars, as generated from the street view's drawings.
import { z } from 'zod';
import type { Solids, Vec2 } from '../map.js';
import raw from './data/props.json' with { type: 'json' };

/** What kind of drawing a thing on the ground comes from. */
export const PROP_KINDS = ['building', 'quay', 'cargo', 'terminal', 'pier', 'rocks'] as const;
/** One of `PROP_KINDS`. */
export type PropKind = (typeof PROP_KINDS)[number];

/** A thing standing on the ground: a round footprint about its middle, or a box, in tiles. */
export type CityProp =
  | { readonly kind: PropKind; readonly shape: 'round'; readonly x: number; readonly y: number; readonly r: number }
  | { readonly kind: PropKind; readonly shape: 'box'; readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };

// No footprint is wider than this, in tiles: anything bigger is a building and belongs on the map's tiles.
const MOST_WIDE = 4;
const coord = z.number().nonnegative();
const KindSchema = z.strictObject({
  round: z.array(z.tuple([coord, coord, z.number().positive().max(MOST_WIDE / 2)])),
  box: z.array(z.tuple([coord, coord, coord, coord]).refine(([x0, y0, x1, y1]) => x1 >= x0 && y1 >= y0 && x1 - x0 <= MOST_WIDE && y1 - y0 <= MOST_WIDE, 'a box runs from its low corner to its high one')),
});

/** The shape of `data/props.json`: per kind, round footprints as [x, y, r] and boxes as [x0, y0, x1, y1]. */
export const PropsFileSchema = z.strictObject({
  about: z.string(),
  props: z.record(z.enum(PROP_KINDS), KindSchema),
});
/** `data/props.json` as checked by `PropsFileSchema`. */
export type PropsFile = z.infer<typeof PropsFileSchema>;

/** The props in a props file, kind by kind, rounds before boxes. */
export function propsOf(file: PropsFile): CityProp[] {
  return PROP_KINDS.flatMap((kind) => [
    ...file.props[kind].round.map(([x, y, r]): CityProp => ({ kind, shape: 'round', x, y, r })),
    ...file.props[kind].box.map(([x0, y0, x1, y1]): CityProp => ({ kind, shape: 'box', x0, y0, x1, y1 })),
  ]);
}

/** A props file holding `props`, the inverse of `propsOf` up to order. */
export function propsFile(props: readonly CityProp[], about: string): PropsFile {
  const kinds = Object.fromEntries(PROP_KINDS.map((k) => [k, { round: [] as [number, number, number][], box: [] as [number, number, number, number][] }])) as PropsFile['props'];
  for (const p of props) {
    if (p.shape === 'round') kinds[p.kind].round.push([p.x, p.y, p.r]);
    else kinds[p.kind].box.push([p.x0, p.y0, p.x1, p.y1]);
  }
  return { about, props: kinds };
}

/** The low and high corners of a prop's footprint. */
export function propBounds(p: CityProp): readonly [x0: number, y0: number, x1: number, y1: number] {
  return p.shape === 'round' ? [p.x - p.r, p.y - p.r, p.x + p.r, p.y + p.r] : [p.x0, p.y0, p.x1, p.y1];
}

/** Whether a square footprint of half-width `radius` at `pos` overlaps `p` (touching edges do not count). */
export function touchesProp(p: CityProp, pos: Vec2, radius: number): boolean {
  if (p.shape === 'box') return pos.x + radius > p.x0 && pos.x - radius < p.x1 && pos.y + radius > p.y0 && pos.y - radius < p.y1;
  const dx = Math.max(Math.abs(pos.x - p.x) - radius, 0);
  const dy = Math.max(Math.abs(pos.y - p.y) - radius, 0);
  return dx * dx + dy * dy < p.r * p.r;
}

/**
 * How much nearer than its wall margin (PLAYER_RADIUS, CAR_RADIUS) a walker or a car may come to something standing on
 * the ground, in tiles. The margin keeps footprints off walls; against a table or a post a guardian stops where its
 * drawn shoulders meet it, about 0.2 tiles either side of its middle.
 */
export const PROP_GIVE = 0.1;

const ROUND = 0;
const BOX = 1;
// Numbers kept per prop: its shape, then x, y, r, unused, or x0, y0, x1, y1.
const STRIDE = 5;

/**
 * Props filed by the tiles they cover, one bucket per tile, so a test looks only at the few in the tiles a footprint
 * touches: a handful of comparisons per step, however many props the city holds.
 */
export class PropGrid implements Solids {
  readonly #width: number;
  readonly #height: number;
  readonly #props: readonly CityProp[];
  readonly #data: Float64Array;
  // Bucket of tile i: #items[#starts[i]] up to #items[#starts[i + 1]].
  readonly #starts: Int32Array;
  readonly #items: Int32Array;

  constructor(props: readonly CityProp[], width: number, height: number) {
    this.#width = width;
    this.#height = height;
    this.#props = props;
    this.#data = new Float64Array(props.length * STRIDE);
    const tiles = (i: number): [number, number, number, number] => {
      const [x0, y0, x1, y1] = propBounds(props[i] as CityProp);
      return [Math.max(0, Math.floor(x0)), Math.max(0, Math.floor(y0)), Math.min(width - 1, Math.floor(x1)), Math.min(height - 1, Math.floor(y1))];
    };
    const counts = new Int32Array(width * height + 1);
    props.forEach((p, i) => {
      this.#data.set(p.shape === 'round' ? [ROUND, p.x, p.y, p.r, 0] : [BOX, p.x0, p.y0, p.x1, p.y1], i * STRIDE);
      const [c0, r0, c1, r1] = tiles(i);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) counts[r * width + c + 1] = (counts[r * width + c + 1] ?? 0) + 1;
    });
    for (let i = 1; i < counts.length; i++) counts[i] = (counts[i] ?? 0) + (counts[i - 1] ?? 0);
    this.#starts = counts.slice();
    this.#items = new Int32Array(counts[counts.length - 1] ?? 0);
    const fill = counts.slice();
    props.forEach((_, i) => {
      const [c0, r0, c1, r1] = tiles(i);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const at = fill[r * width + c] ?? 0;
          this.#items[at] = i;
          fill[r * width + c] = at + 1;
        }
      }
    });
  }

  /** Every prop, as given. */
  get props(): readonly CityProp[] {
    return this.#props;
  }

  #hits(i: number, x: number, y: number, radius: number): boolean {
    const d = this.#data;
    const o = i * STRIDE;
    if (d[o] === BOX) return x + radius > (d[o + 1] ?? 0) && x - radius < (d[o + 3] ?? 0) && y + radius > (d[o + 2] ?? 0) && y - radius < (d[o + 4] ?? 0);
    const r = d[o + 3] ?? 0;
    const dx = Math.max(Math.abs(x - (d[o + 1] ?? 0)) - radius, 0);
    const dy = Math.max(Math.abs(y - (d[o + 2] ?? 0)) - radius, 0);
    return dx * dx + dy * dy < r * r;
  }

  blocks(pos: Vec2, margin: number, from?: Vec2): boolean {
    const radius = Math.max(0, margin - PROP_GIVE);
    const c0 = Math.max(0, Math.floor(pos.x - radius));
    const c1 = Math.min(this.#width - 1, Math.floor(pos.x + radius));
    const r0 = Math.max(0, Math.floor(pos.y - radius));
    const r1 = Math.min(this.#height - 1, Math.floor(pos.y + radius));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const tile = r * this.#width + c;
        const end = this.#starts[tile + 1] ?? 0;
        for (let k = this.#starts[tile] ?? 0; k < end; k++) {
          const i = this.#items[k] ?? 0;
          if (this.#hits(i, pos.x, pos.y, radius) && (from === undefined || !this.#hits(i, from.x, from.y, radius))) return true;
        }
      }
    }
    return false;
  }

  near(x0: number, y0: number, x1: number, y1: number): boolean {
    for (let r = Math.max(0, Math.floor(y0)); r <= Math.min(this.#height - 1, Math.floor(y1)); r++) {
      for (let c = Math.max(0, Math.floor(x0)); c <= Math.min(this.#width - 1, Math.floor(x1)); c++) {
        const tile = r * this.#width + c;
        if ((this.#starts[tile + 1] ?? 0) > (this.#starts[tile] ?? 0)) return true;
      }
    }
    return false;
  }

  /** The props someone at `pos` with the wall margin `margin` runs into, in the order they were given. */
  at(pos: Vec2, margin: number): CityProp[] {
    const radius = Math.max(0, margin - PROP_GIVE);
    const found = new Set<number>();
    for (let r = Math.max(0, Math.floor(pos.y - radius)); r <= Math.min(this.#height - 1, Math.floor(pos.y + radius)); r++) {
      for (let c = Math.max(0, Math.floor(pos.x - radius)); c <= Math.min(this.#width - 1, Math.floor(pos.x + radius)); c++) {
        const tile = r * this.#width + c;
        for (let k = this.#starts[tile] ?? 0; k < (this.#starts[tile + 1] ?? 0); k++) {
          const i = this.#items[k] ?? 0;
          if (this.#hits(i, pos.x, pos.y, radius)) found.add(i);
        }
      }
    }
    return [...found].sort((a, b) => a - b).map((i) => this.#props[i] as CityProp);
  }
}

/** Every prop in the city, checked once at load so a bad file fails loudly instead of letting walkers through walls. */
export const CITY_PROPS: readonly CityProp[] = Object.freeze(propsOf(PropsFileSchema.parse(raw)));

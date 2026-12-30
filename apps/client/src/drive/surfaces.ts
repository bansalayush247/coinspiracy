// What walls, roofs and streets look like up close: seamless sheets of real materials, modelled and baked by
// tools/blender/surfaces.py. Each comes as three greys side by side, its height, its tone and its mask, and is unpacked a
// little at a time into one texture with a layer for each. A layer that has not come yet changes nothing.
import listed from '../art/surfaces/surfaces.json' with { type: 'json' };
import { smooth, type Painting } from './gl.js';

type Gl = WebGL2RenderingContext;
type Bytes = Uint8Array<ArrayBuffer>;

/**
 * Every sheet by the layer it lies on, in the order they are fetched: what covers most of a street comes first. All are
 * materials but `weather`, which holds what years outdoors do to any of them: stains, the runs rain leaves, and damp.
 */
export const SURFACES = [
  'weather', 'paving', 'asphalt', 'stone', 'brick', 'ashlar', 'stucco', 'plain', 'concrete', 'yard', 'grass', 'boards',
  'ribbed', 'planks', 'slates', 'tiles', 'seams', 'sand', 'dirt', 'steel',
] as const;
/** The name of a sheet. */
export type Surface = (typeof SURFACES)[number];

/** How a sheet is laid. */
export interface SheetSize {
  /** The tiles it covers, across and up. */
  readonly tiles: readonly number[];
  /** The pieces in one of its courses and the courses it has; noughts for one without any. */
  readonly laid: readonly number[];
  /** The tiles from its deepest spot to its highest. */
  readonly deep: number;
  /** The mean of each of its three greys, from 0 to 1: all that is left of it from afar. */
  readonly mean: readonly number[];
}

/** How a sheet is laid, by its name. */
export const sheetOf = (name: Surface): SheetSize => listed[name];
/** The layer a sheet lies on. */
export const layerOf = (name: Surface): number => SURFACES.indexOf(name);

/** Pixels a side of a layer. */
export const SURFACE_SIZE = 512;
/** The byte that stands for level ground and for a tone that changes nothing. */
export const LEVEL = 128;

const CHANNELS = 4;
const PANELS = 3;
/** Pixels between two greys of a sheet, which keep the packing of one out of the other. */
export const GUTTER = 16;
const REACH = 127;
// Sheets on their way or waiting at any one time, so that a small device never holds them all.
const AHEAD = 3;
const STRIPS = 8;
const ROWS = SURFACE_SIZE / STRIPS;
const FINEST_SLANT = 8;

/** Pixels across a sheet whose greys are `size` wide. */
export const sheetWide = (size: number): number => size * PANELS + GUTTER * (PANELS - 1);

/** What a layer holds until its sheet has come: red, green, blue and alpha of every spot. */
export const nothingOn = (name: Surface): readonly [number, number, number, number] => (name === 'weather' ? [LEVEL, 0, 0, 0] : [LEVEL, LEVEL, LEVEL, 0]);

/**
 * Takes some rows of a sheet's three greys apart: heights into a list of their own, tones and masks into the layer's blue
 * and alpha. `pixels` are those rows as a canvas gives them, and `from` the first one's number.
 */
export function takeApart(pixels: Uint8ClampedArray, size: number, from: number, heights: Uint8Array, layer: Uint8Array): void {
  const wide = sheetWide(size);
  const rows = pixels.length / (wide * CHANNELS);
  const next = (size + GUTTER) * CHANNELS;
  for (let row = 0; row < rows; row++) {
    for (let x = 0; x < size; x++) {
      const spot = (row * wide + x) * CHANNELS;
      const at = (from + row) * size + x;
      heights[at] = pixels[spot] ?? 0;
      layer[at * CHANNELS + 2] = pixels[spot + next] ?? LEVEL;
      layer[at * CHANNELS + 3] = pixels[spot + next * 2] ?? 0;
    }
  }
}

/** The same for the sheet of weather, whose three greys are patterns of their own: stains, runs and damp. */
export function takeWeather(pixels: Uint8ClampedArray, size: number, from: number, layer: Uint8Array): void {
  const wide = sheetWide(size);
  const rows = pixels.length / (wide * CHANNELS);
  for (let row = 0; row < rows; row++) {
    for (let x = 0; x < size; x++) {
      for (let k = 0; k < PANELS; k++) layer[((from + row) * size + x) * CHANNELS + k] = pixels[(row * wide + k * (size + GUTTER) + x) * CHANNELS] ?? 0;
    }
  }
}

/**
 * Works out which way some rows of a layer face from their heights, into its red and green: how far each spot leans
 * along its row and up the sheet, from -1 to 1 round the middle grey. The sheet repeats, so its edges look across at each
 * other. `deep` is how many of a pixel's widths the highest spot stands over the lowest, across and up.
 */
export function lean(heights: Uint8Array, size: number, deep: readonly [number, number], from: number, to: number, layer: Uint8Array): void {
  // Each slope is measured over eight spots, or the steps between so few heights would show as terraces.
  const [across, up] = [deep[0] / 255 / 8, deep[1] / 255 / 8];
  for (let y = from; y < to; y++) {
    const [above, here, below] = [((y + size - 1) % size) * size, y * size, ((y + 1) % size) * size];
    for (let x = 0; x < size; x++) {
      const [l, r] = [(x + size - 1) % size, (x + 1) % size];
      const [nw, n, ne] = [heights[above + l] ?? 0, heights[above + x] ?? 0, heights[above + r] ?? 0];
      const [w, e] = [heights[here + l] ?? 0, heights[here + r] ?? 0];
      const [sw, s, se] = [heights[below + l] ?? 0, heights[below + x] ?? 0, heights[below + r] ?? 0];
      const dx = (ne + 2 * e + se - nw - 2 * w - sw) * across;
      const dy = (nw + 2 * n + ne - sw - 2 * s - se) * up;
      const k = REACH / Math.sqrt(1 + dx * dx + dy * dy);
      const at = (here + x) * CHANNELS;
      layer[at] = Math.round(LEVEL - dx * k);
      layer[at + 1] = Math.round(LEVEL - dy * k);
    }
  }
}

/** A layer at half its size, each spot the mean of four. */
export function halved(layer: Uint8Array, size: number): Bytes {
  const half = size / 2;
  const out = new Uint8Array(half * half * CHANNELS);
  for (let y = 0; y < half; y++) {
    for (let x = 0; x < half; x++) {
      const from = (y * 2 * size + x * 2) * CHANNELS;
      for (let k = 0; k < CHANNELS; k++) {
        const sum = (layer[from + k] ?? 0) + (layer[from + CHANNELS + k] ?? 0) + (layer[from + size * CHANNELS + k] ?? 0) + (layer[from + (size + 1) * CHANNELS + k] ?? 0);
        out[(y * half + x) * CHANNELS + k] = (sum + 2) >> 2;
      }
    }
  }
  return out;
}

/** Somewhere for all the sheets: every layer changes nothing until its own has come. */
export function surfaceTexture(gl: Gl, slant: number): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(SURFACE_SIZE) + 1, gl.RGBA8, SURFACE_SIZE, SURFACE_SIZE, SURFACES.length);
  const blank = new Uint32Array(SURFACE_SIZE * SURFACE_SIZE);
  const bytes = new Uint8Array(blank.buffer);
  for (const name of SURFACES) {
    const spot = new Uint8Array(nothingOn(name));
    blank.fill(new Uint32Array(spot.buffer)[0] ?? 0);
    put(gl, name, 0, bytes);
  }
  smooth(gl, gl.TEXTURE_2D_ARRAY, gl.REPEAT, Math.min(FINEST_SLANT, slant));
  return texture;
}

const put = (gl: Gl, name: Surface, level: number, bytes: Bytes): void => {
  gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, level, 0, 0, layerOf(name), SURFACE_SIZE >> level, SURFACE_SIZE >> level, 1, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
};

// Asked for only when needed, since the tools that read the drawings run where there is no Vite.
const urls = (): Readonly<Record<string, string>> => import.meta.glob<string>('../art/surfaces/*.webp', { eager: true, query: '?url', import: 'default' });

async function fetched(name: Surface, signal: AbortSignal): Promise<ImageBitmap | null> {
  const url = urls()[`../art/surfaces/${name}.webp`];
  if (url === undefined) return null;
  try {
    const answer = await fetch(url, { signal, priority: 'low' });
    return answer.ok ? await createImageBitmap(await answer.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }) : null;
  } catch {
    // The street does without it until it is opened again.
    return null;
  }
}

// Turns one sheet into its layer, a strip of rows at a time.
function* layDown(gl: Gl, ctx: CanvasRenderingContext2D, name: Surface, picture: ImageBitmap): Painting {
  const size = SURFACE_SIZE;
  const wide = sheetWide(size);
  ctx.drawImage(picture, 0, 0, wide, size);
  yield;
  const heights = new Uint8Array(size * size);
  const layer = new Uint8Array(size * size * CHANNELS);
  for (let row = 0; row < size; row += ROWS) {
    const { data } = ctx.getImageData(0, row, wide, ROWS);
    if (name === 'weather') takeWeather(data, size, row, layer);
    else takeApart(data, size, row, heights, layer);
    yield;
  }
  if (name !== 'weather') {
    const { tiles: [across = 1, up = 1], deep } = sheetOf(name);
    for (let row = 0; row < size; row += ROWS) {
      lean(heights, size, [(deep * size) / across, (deep * size) / up], row, row + ROWS, layer);
      yield;
    }
  }
  const levels = [layer];
  for (let side = size; side > 1; side /= 2) {
    levels.push(halved(levels.at(-1) ?? layer, side));
    if (side > ROWS) yield;
  }
  levels.forEach((bytes, level) => { put(gl, name, level, bytes); });
  yield;
}

/** Fetches the sheets and unpacks them into the texture that is bound, a little at each step; `return` calls it off. */
export function* paintSurfaces(gl: Gl): Painting {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [sheetWide(SURFACE_SIZE), SURFACE_SIZE];
  const ctx = canvas.getContext('2d', { willReadFrequently: true, alpha: false });
  if (ctx === null) return;
  const stop = new AbortController();
  const here: { readonly name: Surface; readonly picture: ImageBitmap | null }[] = [];
  try {
    for (let [asked, done] = [0, 0]; done < SURFACES.length;) {
      for (; asked < Math.min(SURFACES.length, done + AHEAD); asked++) {
        const name = SURFACES[asked];
        if (name === undefined) continue;
        void fetched(name, stop.signal).then((picture) => {
          if (stop.signal.aborted) picture?.close();
          else here.push({ name, picture });
        });
      }
      const next = here.shift();
      if (next === undefined) {
        yield;
        continue;
      }
      if (next.picture !== null) yield* layDown(gl, ctx, next.name, next.picture);
      next.picture?.close();
      done++;
    }
  } finally {
    stop.abort();
    for (const { picture } of here) picture?.close();
  }
}

// The rooms seen through windows. Every kind has two sheets, its back wall and what stands in its middle, two tiles across
// and repeating along the room, which the walls' shader finds by the window's number. They and the people on two sheets of
// their own are rendered by tools/blender/behindGlass.py.
import { GLIMPSES, type Glimpse } from '../game/solid.js';
import { smooth } from './gl.js';
import type { StackPlan } from './layerStack.js';

/** How tall a home's room is, in tiles. */
export const ROOM_HIGH = 0.86;
/** How tall a shop's room is, in tiles: as tall as its windows. */
export const SHOP_HIGH = 1.2;

/** One sheet's size in pixels, and how many tiles along a room it covers before it repeats. */
export const SHEET = { width: 640, height: 384, tiles: 2 } as const;

/** How a kind of room is finished and lit round its sheets. */
export interface RoomLook {
  /** The glass it is seen through, which decides how tall its room is. */
  readonly glass: 'shop' | 'room';
  /** Its side walls and ceiling. */
  readonly walls: number;
  readonly ceiling: number;
  /** The two colours of its floor, laid as planks, tiles or a speckled carpet. */
  readonly floor: readonly [number, number];
  readonly laid: 'planks' | 'tiles' | 'carpet';
  /** The colour of the light inside. */
  readonly lamp: number;
  /** How far into the room the middle sheet stands, as a share of its depth. */
  readonly middle: number;
  /** The share of places where somebody stands. */
  readonly people: number;
}

// The warm light of a lamp at home.
const WARM = 0xfad699;

/** Every kind of room's finish. */
export const ROOM_LOOKS: Readonly<Record<Glimpse, RoomLook>> = {
  home: { glass: 'room', walls: 0xdcc4a0, ceiling: 0xe6ded0, floor: [0x805c42, 0x9a6e50], laid: 'planks', lamp: WARM, middle: 0.58, people: 0.17 },
  goods: { glass: 'shop', walls: 0xdccbaa, ceiling: 0xe6ded0, floor: [0x7a5a40, 0x8e6a4c], laid: 'planks', lamp: WARM, middle: 0.62, people: 0.55 },
  arcade: { glass: 'shop', walls: 0x2c2048, ceiling: 0x1a1230, floor: [0x221a4a, 0xe0559e], laid: 'carpet', lamp: 0xc8a0ff, middle: 0.52, people: 0.6 },
  fishStalls: { glass: 'shop', walls: 0xdfe8e5, ceiling: 0xd2dcda, floor: [0x7f8a8e, 0x919da0], laid: 'tiles', lamp: 0xeef6ff, middle: 0.42, people: 0.55 },
  tailor: { glass: 'shop', walls: 0x7a3446, ceiling: 0xf0e2cc, floor: [0x84583a, 0x744c32], laid: 'planks', lamp: 0xffdcaa, middle: 0.5, people: 0.45 },
  barber: { glass: 'shop', walls: 0x9fd4c4, ceiling: 0xf2f2ee, floor: [0x23232a, 0xeeece4], laid: 'tiles', lamp: 0xfff4e6, middle: 0.46, people: 0.55 },
  hats: { glass: 'shop', walls: 0x7a9a7a, ceiling: 0xf2eada, floor: [0xb08458, 0x9a7048], laid: 'planks', lamp: 0xffe2b0, middle: 0.5, people: 0.45 },
  surf: { glass: 'shop', walls: 0xe2f2f0, ceiling: 0xf4f6f2, floor: [0xd6c098, 0xc4ac86], laid: 'planks', lamp: 0xfff0d8, middle: 0.5, people: 0.5 },
  cafe: { glass: 'shop', walls: 0xf0dcc0, ceiling: 0xf2e4cc, floor: [0xb46a4c, 0xe6d6bc], laid: 'tiles', lamp: 0xffc888, middle: 0.5, people: 0.6 },
  electronics: { glass: 'shop', walls: 0x46566a, ceiling: 0xe6eaee, floor: [0xc4c8cc, 0xb2b6bc], laid: 'tiles', lamp: 0xe8f2ff, middle: 0.5, people: 0.5 },
  ward: { glass: 'shop', walls: 0xcfe6dc, ceiling: 0xf2f4f2, floor: [0xd4ddd8, 0xc2ccc8], laid: 'tiles', lamp: 0xeef6ff, middle: 0.45, people: 0.3 },
  council: { glass: 'room', walls: 0xa23e44, ceiling: 0xf0e6d4, floor: [0x7a2a2e, 0xc8a048], laid: 'carpet', lamp: 0xffd8a0, middle: 0.6, people: 0.25 },
};

/** How many pairs of sheets homes have, two different rooms on each. */
export const HOMES = 3;

/** The pictures the sheets come in, two sheets to each, in the order they lie in the texture. */
export const ROOM_PICTURES: readonly string[] = GLIMPSES.flatMap((g) => (g === 'home' ? Array.from({ length: HOMES }, (_, i) => `home-${String(i + 1)}`) : [g]));

/** Where a kind of room's back wall lies in the texture; what stands in the middle lies after it. */
export const sheetLayer = (glimpse: Glimpse): number => ROOM_PICTURES.indexOf(glimpse === 'home' ? 'home-1' : glimpse) * 2;

/** The people in the rooms, side by side on the last two layers: the room each takes in tiles, and the floor under their feet. */
export const PEOPLE = { picture: 'people', layer: ROOM_PICTURES.length * 2, sheets: 2, across: 4, wide: 0.5, high: 0.96, underfoot: 0.04 } as const;

const PICTURES: readonly string[] = [...ROOM_PICTURES, PEOPLE.picture];
const LAYERS = PICTURES.length * 2;
// Alpha that says a sheet has nothing there, or gives no light of its own.
const NONE = 2;

// A room's own colour stands in for its back wall until its picture has come, and nothing for what is in it.
function standIn(layer: number): Uint8Array<ArrayBuffer> {
  const kind = GLIMPSES.findLast((g) => sheetLayer(g) <= layer) ?? 'home';
  const { walls } = ROOM_LOOKS[kind];
  return new Uint8Array([(walls >> 16) & 255, (walls >> 8) & 255, walls & 255, NONE]);
}

// Asked for only when needed, since the tools that read the drawings run where there is no Vite.
const urls = (): Readonly<Record<string, string>> => import.meta.glob<string>('../art/glimpses/*.webp', { eager: true, query: '?url', import: 'default' });

// Alpha says what a pixel is, not how solid, so the colours stay as they are.
const AS_IS = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' } as const;

// The two sheets of one picture, cut apart away from the page's own work.
async function cut(name: string, [wide, high]: readonly [number, number], signal: AbortSignal): Promise<ImageBitmap[]> {
  const url = urls()[`../art/glimpses/${name}.webp`];
  if (url === undefined) throw new Error(`no ${name}.webp`);
  const answer = await fetch(url, { signal, priority: 'low' });
  if (!answer.ok) throw new Error(`${name}.webp: ${String(answer.status)}`);
  const picture = await createImageBitmap(await answer.blob(), AS_IS);
  try {
    return await Promise.all([0, 1].map((half) => createImageBitmap(picture, 0, half * SHEET.height, SHEET.width, SHEET.height, { ...AS_IS, resizeWidth: wide, resizeHeight: high })));
  } finally {
    picture.close();
  }
}

/** The rooms' layers; `low` keeps them at half their size, for a slow device. */
export function roomPlan(low: boolean): StackPlan {
  const by = low ? 2 : 1;
  const size = [SHEET.width / by, SHEET.height / by] as const;
  return {
    layers: LAYERS,
    size,
    standInSize: [1, 1],
    standIn,
    fetch: async (signal) => (await Promise.all(PICTURES.map((name) => cut(name, size, signal)))).flat(),
    finish: (gl) => {
      smooth(gl, gl.TEXTURE_2D_ARRAY, gl.REPEAT, 1);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    },
  };
}

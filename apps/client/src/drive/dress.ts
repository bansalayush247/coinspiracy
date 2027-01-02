// What somebody in the street is drawn with: which robe and hood, in which cloth, and all they wear and carry. The same
// look gives the same clothes on every screen, and those who only pass by are told apart by more than their colours.
import type { NeckPiece, PropPiece } from '../game/costumes.js';
import { palette } from '../game/guardianArt.js';
import { mix } from '../game/palette.js';
import { complexionOf, numberOf } from './complexion.js';
import { headParts, hoodDown } from './headwear.js';
import type { PersonLook } from './movers.js';
import type { SlotLook } from './sculpt.js';
import type { V3 } from './types.js';

/** One model somebody is drawn with, its colours, and how it is fitted to the head if it is not made for it. */
export interface Part {
  readonly model: string;
  /** Tells its colours from any others the model is drawn in. */
  readonly key: string;
  readonly looks: () => Readonly<Record<string, SlotLook>>;
  readonly fit?: { readonly scale: number; readonly at: V3 };
  /** Too small to be missed from afar. */
  readonly small?: boolean;
}

/** What an arm is busy with. */
export type Carry = 'phone' | 'book' | 'basket';

/** Everything somebody wears and how they are built. */
export interface Outfit {
  readonly parts: readonly Part[];
  /** The colours of their hands, for those that make a sign. */
  readonly hands: Pick<Part, 'key' | 'looks'>;
  /** Which of the three things that go with their robe hang at the belt. */
  readonly kit: readonly [boolean, boolean, boolean];
  /** How tall they are against others. */
  readonly tall: number;
  readonly left: Carry | null;
  readonly right: Carry | null;
  /** A number of their own, for whatever else sets them apart. */
  readonly own: number;
}

const ROBES = ['a', 'b', 'c', 'd', 'e'] as const;
// Bought and earned robes are each cut their own way; everyone else's is told by their look.
const CUT_OF: Readonly<Record<string, (typeof ROBES)[number]>> = {
  'outfit:blue': 'a', 'outfit:coral': 'b', 'outfit:palm': 'c', 'outfit:orange': 'e', 'outfit:violet': 'd', 'outfit:sand': 'c', 'outfit:yellow': 'a', 'outfit:pink': 'b',
  'outfit:night': 'd', 'outfit:genesis': 'e', 'outfit:keeper': 'c', 'outfit:elder': 'e', 'outfit:signet': 'b', 'outfit:alpine': 'd',
};
const HOOD_OF = { a: 'a', b: 'b', c: 'c', d: 'a', e: 'c' } as const;

const INK = 0x1a1626;
const CREAM = 0xfff1dc;
const LINEN = 0xd2c5a8;
const GOLDS = [0xd8a03e, 0xc9b27c, 0xb9803a, 0xcfc9bc] as const;
const LEATHERS = [0x6b4028, 0x3f2c28, 0x7e5733, 0x54382c] as const;
const BOOTS = [0x3a2a22, 0x231f22, 0x4d3524] as const;
const STRAP = 0x5c4236;
const METALS = [0xd2a64a, 0xb9bdc6, 0xb0793f] as const;
// How far the game's bright colours are pulled toward what real dyes reach, as tools/blender/kit.py does it.
const DYED = { grey: 0.3, dark: 0.86 } as const;
const TALL = { least: 0.96, spread: 0.08 } as const;

const linear = (v: number): number => ((v / 255 + 0.055) / 1.055) ** 2.4;
const shown = (v: number): number => Math.round(Math.max(0, Math.min(1, 1.055 * v ** (1 / 2.4) - 0.055)) * 255);

/** A game colour as real wool takes it: less bright and a little darker. */
export function dyed(color: number): number {
  const [r, g, b] = [linear((color >> 16) & 255), linear((color >> 8) & 255), linear(color & 255)];
  const grey = 0.3 * r + 0.59 * g + 0.11 * b;
  const [R, G, B] = [r, g, b].map((c) => shown((c + (grey - c) * DYED.grey) * DYED.dark)) as [number, number, number];
  return (R << 16) | (G << 8) | B;
}

const pick = <T>(from: readonly [T, ...T[]] | readonly T[], n: number): T => from[n % from.length] as T;

const cloth = (color: number): SlotLook => ({ color, stuff: 'cloth' });

/** The colours of a robe, its hood and its belt, and of the hands that come out of it. */
export function robeLooks({ robe, wear }: PersonLook, own: number, skin: number): Readonly<Record<string, SlotLook>> {
  const wool = dyed(robe.lit);
  const [, , third] = palette(wear.outfit);
  const metal = pick(METALS, own >>> 5);
  const accents = [mix(wool, LINEN, 0.72), mix(wool, INK, 0.5), mix(wool, 0xb9a27a, 0.8)] as const;
  return {
    robe: cloth(wool),
    lining: cloth(mix(wool, INK, 0.74)),
    accent: cloth(pick(accents, own >>> 3)),
    trim: { color: third === undefined ? pick(GOLDS, own >>> 7) : mix(dyed(third), 0xd8a03e, 0.3), stuff: 'cloth', shine: 0.1 },
    leather: { color: pick(LEATHERS, own >>> 9), stuff: 'leather', shine: 0.22 },
    metal: { color: metal, metal: 1, shine: 0.62 },
    rope: cloth(pick([0xc4ad86, 0xa58e6c, 0xd8c9a8], own >>> 11)),
    paper: { color: 0xe3d5b4 },
    boot: { color: pick(BOOTS, own >>> 13), stuff: 'leather', shine: 0.3 },
    hand: { color: skin, stuff: 'skin', shine: 0.2 },
  };
}

const NECKS: Partial<Record<NeckPiece, (color: number) => Readonly<Record<string, SlotLook>>>> = {
  scarf: (color) => ({ scarf: cloth(dyed(color)), fringe: cloth(mix(dyed(color), CREAM, 0.35)) }),
  chain: (color) => ({ chain: { color, metal: 1, shine: 0.7 } }),
};
const PROPS: Partial<Record<PropPiece, { readonly arm: 'left' | 'right' | null; readonly carry: Carry | null; readonly looks: (color: number) => Readonly<Record<string, SlotLook>> }>> = {
  basket: { arm: 'left', carry: 'basket', looks: (color) => ({ cane: { color, stuff: 'straw' }, cloth: cloth(0xe8e0d0), fruit: { color: 0xc24a34, shine: 0.3 }, leaf: { color: 0x6f9a48, shine: 0.15 }, bread: { color: 0xc28a4a, stuff: 'leather' } }) },
  satchel: { arm: null, carry: null, looks: (color) => ({ leather: { color, stuff: 'leather', shine: 0.2 }, metal: { color: 0xd2a64a, metal: 1, shine: 0.6 } }) },
  book: { arm: 'left', carry: 'book', looks: (color) => ({ cover: { color, stuff: 'leather', shine: 0.18 }, paper: { color: 0xe9dfc6 }, metal: { color: 0xd2a64a, metal: 1, shine: 0.6 } }) },
  phone: { arm: 'right', carry: 'phone', looks: (color) => ({ case: { color: 0x17161c, shine: 0.5 }, screen: { color, glow: 0.9, shine: 0.3 } }) },
};
// Every surfboard is shaped its own way as well.
const BOARDS = ['lime', 'sunset', 'ocean', 'lightning', 'guardian', 'genesis', 'reef'] as const;

// Without the skin in them, so that picking another leaves everything at their belt as it was.
const clothesKey = ({ robe, wear, costume }: PersonLook): string => `${String(robe.lit)}|${JSON.stringify({ ...wear, skin: undefined })}|${costume === null ? '' : JSON.stringify(costume)}`;

/** What a look is told apart from others by. */
export const lookKey = (look: PersonLook): string => `${clothesKey(look)}|${String(look.wear.skin ?? '')}`;

/** Dresses somebody. `self` is who they are, which their face and hands go by; their clothes stand in for it if left out. */
export function dress(look: PersonLook, self?: string): Outfit {
  const { wear, costume } = look;
  const key = clothesKey(look);
  const own = numberOf(key);
  const who = self === undefined ? own : numberOf(self);
  const { skin } = complexionOf(who, wear.skin);
  const cut = CUT_OF[wear.outfit] ?? pick(ROBES, own >>> 1);
  const hooded = !hoodDown(look);
  const robe = { key: `robe ${key} ${String(skin)}`, looks: () => robeLooks(look, own, skin) };
  const parts: Part[] = [{ model: `body-${cut}`, ...robe }, { model: `${hooded ? 'hood' : 'cowl'}-${HOOD_OF[cut]}`, ...robe }];
  parts.push(...headParts(look, who));
  let [left, right]: [Carry | null, Carry | null] = [null, null];
  const neck = costume?.neck;
  const neckLooks = neck === undefined ? undefined : NECKS[neck[0]];
  if (neck !== undefined && neckLooks !== undefined) parts.push({ model: `neck-${neck[0]}`, key: `neck ${String(neck[1])}`, looks: () => neckLooks(neck[1]) });
  const strap = (color: number): Part => ({ model: `strap-${cut}`, key: `strap ${String(color)}`, looks: () => ({ strap: { color, stuff: 'leather', shine: 0.15 }, metal: { color: METALS[1], metal: 1, shine: 0.6 } }) });
  const prop = costume?.prop;
  const held = prop === undefined ? undefined : PROPS[prop[0]];
  if (prop !== undefined && held !== undefined) {
    parts.push({ model: `prop-${prop[0]}`, key: `prop ${String(prop[1])}`, looks: () => held.looks(prop[1]) });
    if (prop[0] === 'satchel') parts.push(strap(prop[1]));
    if (held.arm === 'left') left = held.carry;
    if (held.arm === 'right') right = held.carry;
  }
  const board = BOARDS.find((name) => wear.board === `board:${name}`);
  if (board !== undefined) {
    const [deck = 0xb8e45c, rail = CREAM] = palette(`board:${board}`);
    parts.push({ model: `board-${board}`, key: 'board', looks: () => ({ deck: { color: deck, shine: 0.45 }, rail: { color: rail, shine: 0.45 }, mark: { color: mix(deck, INK, 0.55), shine: 0.4 }, fin: { color: mix(rail, INK, 0.5), shine: 0.4 }, strap: { color: STRAP, stuff: 'leather', shine: 0.15 } }) }, strap(STRAP));
  }
  // Nobody has everything at their belt, and whoever carries a bag has less.
  const has = own >>> 15;
  const kit = [(has & 3) !== 0, (has & 12) !== 0 && prop?.[0] !== 'satchel', (has & 16) !== 0 && board === undefined] as const;
  return { parts, hands: robe, kit, tall: TALL.least + (((own >>> 20) % 100) / 100) * TALL.spread, left, right, own };
}

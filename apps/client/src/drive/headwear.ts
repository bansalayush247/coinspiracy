// What people in the street have on their heads: which models from tools/blender/heads.py make up a face, hair, a beard,
// eyewear and a hat, and the colours each of them takes from the catalogue or from a costume.
import { colorNumber, getItem } from '@byzantine-council/shared/economy';
import type { EyePiece, HeadPiece } from '../game/costumes.js';
import { COLORS, mix } from '../game/palette.js';
import type { PersonLook } from './movers.js';
import type { SlotLook } from './sculpt.js';
import type { V3 } from './types.js';

type Looks = Readonly<Record<string, SlotLook>>;

/** How a model is moved to sit where it was not made for: stretched about the head's joint, then moved, in the models' own units. */
export interface HeadFit {
  readonly scale: number;
  readonly at: V3;
}

/** One model on a head, following its bone. */
export interface HeadPart {
  /** The name of its file. */
  readonly model: string;
  /** Tells its colouring from every other one. */
  readonly key: string;
  readonly looks: () => Looks;
  readonly fit?: HeadFit;
}

// A whole number that looks like chance but is always the same for the same person and question.
function chance(who: number, question: number): number {
  let h = Math.imul(who ^ (question * 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
const pickOf = <T>(list: readonly [T, ...T[]], who: number, question: number): T => list[chance(who, question) % list.length] ?? list[0];
const QUESTIONS = { face: 1, skin: 2, hair: 3, color: 4, beard: 5, cut: 6 } as const;

const colorsOf = (id: string): readonly number[] => getItem(id)?.hints.colors.map((c) => colorNumber(c)) ?? [];
const valueOf = (id: string | undefined, category: string): string | null => {
  const item = id === undefined ? undefined : getItem(id);
  return item?.category === category ? item.value : null;
};

const GOLD = 0xd9a441;
const WHITE = 0xffffff;
const BLACK = 0x000000;
const CREAM = 0xf4ead2;
const INK = 0x1a1020;

// ---- Faces ----

/** The faces there are; the second is the softest. */
export const FACES = ['head-bare', 'head-bare-b', 'head-bare-c'] as const;
const SOFT_FACE = FACES[1];
// Guardians' faces are dark; these are what little they differ by.
const SKINS: readonly [number, ...number[]] = [COLORS.face, mix(COLORS.face, 0x3a2620, 0.4), mix(COLORS.face, 0x1c1a26, 0.45), mix(COLORS.face, 0x44303a, 0.35)];
const EYE_WARM = 0xffb648;

function faceLooks(skin: number, brow: number): Looks {
  return {
    skin: { color: skin, stuff: 'skin', shine: 0.35 },
    lips: { color: mix(skin, 0x5a3444, 0.22), stuff: 'skin', shine: 0.45 },
    brow: { color: mix(brow, BLACK, 0.35), stuff: 'hair' },
    eye: { color: mix(COLORS.eye, EYE_WARM, 0.35), glow: 1 },
    iris: { color: EYE_WARM, glow: 1 },
    pupil: { color: 0xfff6dc, glow: 1 },
  };
}

// ---- Hair ----

/** Every style there is a model for, with the one that shows under a hat. */
export const HAIR: Readonly<Record<string, string>> = {
  short: 'hair-short-under', side: 'hair-side-under', buzz: 'hair-buzz', curls: 'hair-curls-under', long: 'hair-long-under', bob: 'hair-bob-under',
  braids: 'hair-braids-under', mohawk: 'hair-mohawk-under', bun: 'hair-bun-under', topknot: 'hair-buzz', afro: 'hair-afro-under',
};
const BULKY: ReadonlySet<string> = new Set(['curls', 'afro', 'mohawk', 'bun', 'topknot']);
const NATURAL: readonly [number, ...number[]] = [0x2b2028, 0x1f191c, 0x33241f, 0x4a3022, 0x6b4229, 0x2b2028, 0x84512f, 0x8f8a86, 0xcfcac2];
const EVERYDAY: readonly [string, ...string[]] = ['short', 'side', 'buzz', 'curls', 'long', 'bob', 'braids', 'afro', 'bun', 'topknot'];
const TIDY: readonly [string, ...string[]] = ['short', 'side', 'buzz', 'side', 'short'];
const FINE: readonly [string, ...string[]] = ['bob', 'long', 'bun', 'curls', 'braids'];
const FLAT: readonly [string, ...string[]] = ['short', 'side', 'bob', 'buzz'];
// The hair of those who have chosen none: it only shows inside their hood, or under a hat.
const PLAIN: readonly [string, ...string[]] = ['short', 'buzz', 'side', 'curls', 'bob', 'buzz'];
const TIE = 0x8c2f39;

function hairLooks(color: number, skin: number): Looks {
  return {
    hair: { color, stuff: 'hair', shine: 0.2 },
    curl: { color, stuff: 'cloth', shine: 0.25 },
    stubble: { color: mix(color, skin, 0.35), stuff: 'cloth' },
    tie: { color: TIE, stuff: 'cloth' },
    bead: { color: COLORS.amulet, metal: 1, shine: 0.75 },
  };
}

// ---- Hats ----

interface Hat {
  readonly model: string;
  /** Other cuts of the same hat; each wearer keeps to one. */
  readonly cuts?: readonly string[];
  /** Its colours, main first. */
  readonly looks: (colors: readonly number[]) => Looks;
  /** Whether hair shows above it, so that none of it is cut away. */
  readonly open?: boolean;
  /** Whether it covers the hair altogether. */
  readonly covers?: boolean;
}

// The colours of a hat's parts; a model only has some of these slots, and looks for no others.
function sewn(main: number, second: number, more: Looks = {}): Looks {
  return {
    main: { color: main, stuff: 'cloth' },
    dark: { color: second, stuff: 'cloth' },
    stitch: { color: mix(main, WHITE, 0.45), stuff: 'cloth' },
    band: { color: mix(main, BLACK, 0.72), stuff: 'cloth', shine: 0.1 },
    badge: { color: CREAM, stuff: 'cloth' },
    mark: { color: GOLD, metal: 1, shine: 0.6 },
    metal: { color: GOLD, metal: 1, shine: 0.75 },
    inside: { color: mix(main, BLACK, 0.55), stuff: 'cloth' },
    peak: { color: INK, stuff: 'leather', shine: 0.75 },
    ...more,
  };
}
const cap = (model: string, more: Looks = {}): Hat => ({ model, looks: ([main = GOLD, second = mix(main, BLACK, 0.3)]) => sewn(main, second, more) });
const costume = (model: string, more: (main: number) => Looks = () => ({}), rest: Partial<Hat> = {}): Hat => ({ model, looks: ([main = GOLD]) => sewn(main, mix(main, BLACK, 0.35), more(main)), ...rest });

/** The hats of the catalogue, by the part of their id after the colon. */
export const HATS: Readonly<Record<string, Hat>> = {
  straw: {
    model: 'hat-straw',
    looks: ([main = 0xf2d48a, second = 0xc9a25a, crown = main, band = 0xe26e52]) => ({
      ...sewn(main, second), main: { color: main, stuff: 'straw' }, dark: { color: second, stuff: 'straw' }, crown: { color: crown, stuff: 'straw' }, band: { color: band, stuff: 'cloth' },
    }),
  },
  cap: cap('hat-surf'),
  bucket: cap('hat-bucket'),
  threshold: {
    model: 'hat-crown',
    looks: ([main = GOLD, second = 0xb8903a]) => ({
      ...sewn(main, second), main: { color: main, metal: 1, shine: 0.85 }, dark: { color: second, metal: 1, shine: 0.7 }, gem: { color: 0x5fd3b0, shine: 1, glow: 0.25 }, velvet: { color: 0x6b1f34, stuff: 'cloth' },
    }),
  },
  signer: cap('hat-signer'),
  archon: {
    model: 'hat-archon',
    looks: ([main = 0xff8a5c, gold = GOLD, panel = CREAM, brim = 0x6a4bb8]) => ({
      ...sewn(main, brim), metal: { color: gold, metal: 1, shine: 0.75 }, badge: { color: panel, stuff: 'cloth' }, dark: { color: brim, stuff: 'cloth' },
    }),
  },
  scholar: { model: 'hat-scholar', looks: ([main = 0x3fa7b5, trim = GOLD]) => sewn(mix(main, BLACK, 0.25), mix(main, BLACK, 0.45), { stitch: { color: trim, stuff: 'cloth', shine: 0.2 } }) },
  'epoch-amber': cap('hat-epoch-amber'),
  'epoch-teal': cap('hat-epoch-teal'),
  'epoch-violet': cap('hat-epoch-violet'),
  'epoch-coral': cap('hat-epoch-coral'),
  'epoch-lime': cap('hat-epoch-lime'),
  'epoch-frost': cap('hat-epoch-frost', { badge: { color: WHITE, stuff: 'cloth' } }),
};

const felt = (main: number): Looks => ({ main: { color: main, stuff: 'cloth', shine: 0.08 } });

/** What costumes put on a head, but for the bun, which is hair. */
export const HEAD_PIECES: Readonly<Record<Exclude<HeadPiece, 'bun'>, Hat>> = {
  bowler: costume('hat-bowler', felt),
  topHat: costume('hat-top', (main) => ({ main: { color: main, stuff: 'cloth', shine: 0.35 }, dark: { color: main, stuff: 'cloth', shine: 0.35 }, band: { color: 0xb8344a, stuff: 'cloth', shine: 0.25 } })),
  beret: costume('hat-beret'),
  headscarf: costume('hat-headscarf', () => ({ hair: { color: 0x2b2028, stuff: 'hair', shine: 0.2 } }), { covers: true }),
  cap: costume('hat-cap'),
  beanie: costume('hat-beanie', (main) => ({ stitch: { color: mix(main, WHITE, 0.35), stuff: 'cloth' } })),
  fedora: costume('hat-fedora', felt),
  chef: costume('hat-chef', (main) => ({ dark: { color: mix(main, BLACK, 0.06), stuff: 'cloth' } })),
  headset: costume('hat-headset', (main) => ({ main: { color: main, shine: 0.45 }, dark: { color: mix(main, BLACK, 0.35), shine: 0.3 }, band: { color: 0x1c1a20, stuff: 'leather', shine: 0.25 }, metal: { color: 0xb8bcc4, metal: 1, shine: 0.7 }, mark: { color: 0x8fe0a0, glow: 1 } }), { open: true }),
  flatcap: costume('hat-flatcap', undefined, { cuts: ['hat-newsboy'] }),
  wideHat: costume('hat-wide', felt),
  rainHat: costume('hat-rain', (main) => ({ main: { color: main, shine: 0.5 }, dark: { color: mix(main, BLACK, 0.12), shine: 0.5 }, stitch: { color: mix(main, BLACK, 0.18), shine: 0.4 } })),
  captain: costume('hat-captain', (main) => ({ dark: { color: main, stuff: 'cloth' }, band: { color: INK, stuff: 'cloth' } })),
  nurse: costume('hat-nurse', () => ({ mark: { color: 0xe0574b, stuff: 'cloth' } }), { open: true }),
};
// Bulky hair lifts a hat that lies on top of it.
const ON_CURLS: HeadFit = { scale: 1.03, at: [0, 0, 0.012] };

// ---- Eyewear ----

const glassLens = (color: number, solid: number): SlotLook => ({ color, solid, shine: 0.9 });
const GLASS = 0xdfe9f5;

function eyeLooks(frame: number, lens: SlotLook, other: SlotLook = lens, metal = 0): Looks {
  return {
    frame: { color: frame, shine: 0.6, metal },
    lens,
    other,
    metal: { color: 0xc9a24c, metal: 1, shine: 0.75 },
    strap: { color: mix(frame, INK, 0.7), stuff: 'leather', shine: 0.2 },
  };
}
const darkLens = (color: number): SlotLook => glassLens(mix(color, INK, 0.25), 0.93);

interface Eyewear {
  readonly model: string;
  readonly looks: (colors: readonly number[]) => Looks;
}

/** The eyewear of the catalogue, by the part of their id after the colon. */
export const SHADES: Readonly<Record<string, Eyewear>> = {
  classic: { model: 'eyes-classic', looks: ([lens = INK, glint = 0x7fd8ff]) => eyeLooks(0x17131c, darkLens(mix(lens, glint, 0.14))) },
  partition: { model: 'eyes-partition', looks: ([left = 0x6a4bb8, right = 0x3fa7b5]) => eyeLooks(0x1d1a26, glassLens(left, 0.9), glassLens(right, 0.9)) },
  keyholder: { model: 'eyes-keyholder', looks: ([frame = GOLD]) => eyeLooks(frame, darkLens(0x4a3414), undefined, 1) },
  pearl: { model: 'eyes-pearl', looks: ([frame = 0xe9e2f2, lens = 0x7fd8c0]) => eyeLooks(frame, glassLens(lens, 0.72)) },
  verdict: { model: 'eyes-verdict', looks: ([lens = 0x5fd3b0, frame = CREAM]) => eyeLooks(frame, glassLens(mix(lens, INK, 0.2), 0.88)) },
};

/** What costumes put over the eyes. */
export const EYE_PIECES: Readonly<Record<EyePiece, Eyewear>> = {
  glasses: { model: 'eyes-glasses', looks: ([frame = GOLD]) => eyeLooks(frame, glassLens(GLASS, 0.14), undefined, 1) },
  monocle: { model: 'eyes-monocle', looks: ([frame = GOLD]) => eyeLooks(frame, glassLens(GLASS, 0.16), undefined, 1) },
  shades: { model: 'eyes-shades', looks: ([color = INK]) => eyeLooks(mix(color, INK, 0.45), glassLens(color, 0.92)) },
  mask: { model: 'eyes-mask', looks: ([color = INK]) => ({ ...eyeLooks(color, glassLens(GLASS, 0.2)), frame: { color, stuff: 'cloth' }, strap: { color, stuff: 'cloth' } }) },
};

// ---- Who wears what ----

// Pieces, and what goes with them, that only sit well with some hair and never with a beard.
const FINE_PIECES: ReadonlySet<HeadPiece> = new Set<HeadPiece>(['bun', 'headscarf', 'nurse', 'wideHat']);
const TIDY_PIECES: ReadonlySet<HeadPiece> = new Set<HeadPiece>(['bowler', 'topHat', 'fedora', 'flatcap', 'captain', 'chef']);
const BEARDED_OF_TEN = 4;

const piece = (model: string, colors: readonly number[], looks: () => Looks, fit?: HeadFit): HeadPart => ({ model, key: `${model} ${colors.join(' ')}`, looks, ...(fit === undefined ? {} : { fit }) });

interface Groomed {
  readonly face: string;
  readonly style: string | null;
  readonly color: number;
  readonly beard: boolean;
}

// The hair, beard and face someone has: what they chose, or for townsfolk what suits what they wear.
function groomed({ wear, costume: worn }: PersonLook, who: number): Groomed {
  const dyed = valueOf(wear.dye, 'dye') === null ? undefined : colorsOf(wear.dye ?? '')[0];
  const chosen = valueOf(wear.hair, 'hair');
  const beard = valueOf(wear.beard, 'beard') !== null;
  const natural = colorsOf('dye:dark')[0] ?? NATURAL[0];
  const style = chosen !== null && chosen in HAIR ? chosen : null;
  const any = pickOf(FACES, who, QUESTIONS.face);
  if (worn === null || worn.head === undefined) return { face: any, style, color: dyed ?? (style === null ? pickOf(NATURAL, who, QUESTIONS.color) : natural), beard };
  const [head, tint] = worn.head;
  const fine = FINE_PIECES.has(head) || worn.neck?.[0] === 'pearls';
  const tidy = !fine && TIDY_PIECES.has(head);
  if (head === 'bun') return { face: SOFT_FACE, style: style ?? 'bun', color: dyed ?? tint, beard };
  const list = head === 'headset' || head === 'nurse' ? FLAT : fine ? FINE : tidy ? TIDY : EVERYDAY;
  const cut = style ?? pickOf(list, who, QUESTIONS.hair);
  const bearded = beard || (tidy && chance(who, QUESTIONS.beard) % 10 < BEARDED_OF_TEN);
  return { face: fine ? SOFT_FACE : any, style: cut, color: dyed ?? pickOf(NATURAL, who, QUESTIONS.color), beard: bearded };
}

/** Whether someone goes with the hood of their robe down: to show their hair, or because of what they have on their head. */
export function hoodDown({ wear, costume: worn }: PersonLook): boolean {
  const style = valueOf(wear.hair, 'hair');
  return (style !== null && style in HAIR) || worn?.head !== undefined || valueOf(wear.hat, 'hat') !== null;
}

/**
 * The models on someone's head, all on its bone: a face, hair, what is worn over the eyes, and the hat. Hair is flattened
 * under a hat, and is some plain cut for those who chose none. `who` stays the same for one person, and settles what
 * their clothes do not: which face they have, and for townsfolk how they wear their hair.
 */
export function headParts(look: PersonLook, who: number): readonly HeadPart[] {
  const { wear, costume: worn } = look;
  const { face, style, color, beard } = groomed(look, who);
  const skin = pickOf(SKINS, who, QUESTIONS.skin);
  const parts: HeadPart[] = [piece(face, [skin, color], () => faceLooks(skin, color))];

  const chosen = valueOf(wear.hat, 'hat');
  const head = worn?.head;
  const hat = chosen !== null ? HATS[chosen] : head === undefined || head[0] === 'bun' ? undefined : HEAD_PIECES[head[0]];
  const cut = style ?? pickOf(PLAIN, who, QUESTIONS.hair);
  if (hat?.covers !== true) {
    const whole = hat === undefined || hat.open === true;
    parts.push(piece(whole ? `hair-${cut}` : (HAIR[cut] ?? `hair-${cut}`), [color, skin], () => hairLooks(color, skin)));
  }
  if (beard) parts.push(piece('hair-beard', [color, skin], () => hairLooks(color, skin)));

  const shades = valueOf(wear.shades, 'shades');
  const eyes = shades !== null ? SHADES[shades] : worn?.eyes === undefined ? undefined : EYE_PIECES[worn.eyes[0]];
  if (eyes !== undefined) {
    const colors = shades !== null ? colorsOf(wear.shades) : [worn?.eyes?.[1] ?? GOLD];
    parts.push(piece(eyes.model, colors, () => eyes.looks(colors)));
  }
  if (hat !== undefined) {
    const colors = chosen !== null ? colorsOf(wear.hat) : [head?.[1] ?? GOLD];
    const lifted = hat.open === true && style !== null && BULKY.has(style) ? ON_CURLS : undefined;
    parts.push(piece(pickOf([hat.model, ...(hat.cuts ?? [])], who, QUESTIONS.cut), colors, () => hat.looks(colors), lifted));
  }
  return parts;
}

// Whoever sits at the wheel of a car in the street: the robe tools/blender/streetCars.py made for sitting in, under the same
// head, hair and hood as they have on foot, but for hats too tall to wear in a car.
import type { Costume } from '../game/costumes.js';
import { NO_WEAR } from '../game/guardianArt.js';
import { mix } from '../game/palette.js';
import type { PersonSeen } from './around.js';
import { dress, type Part } from './dress.js';
import type { PersonLook } from './movers.js';

/** Who drives, and how they are dressed on foot. */
export type Driver = NonNullable<Pick<PersonSeen, 'look' | 'self'>>;

/** Tiles to one unit of a person's model for somebody who sits in a car, and how high up the model they sit, as in streetCars.py. */
export const SEATED = { scale: 0.2115, belt: 0.8 } as const;

/** The robe of drivers nobody knows. */
export const DRIVER_ROBE = 0xa9824e;
const ROBES = [DRIVER_ROBE, 0x6f4a7a, 0x3f6a5c, 0x8a3b3b, 0x4a5a86, 0xb9a27c, 0x5a4636, 0x7a7f86] as const;
const HAIR = ['hair:short', 'hair:bob', 'hair:buzz', 'hair:curls', 'hair:long', 'hair:afro'] as const;
const DYES = ['dye:dark', 'dye:chestnut', 'dye:dark'] as const;
const HEADS: readonly Costume[] = [{ head: ['cap', 0x2b4c7e] }, { head: ['flatcap', 0x55585f] }, { eyes: ['glasses', 0xd9d4e6] }, { head: ['beanie', 0xb8763a] }, { eyes: ['shades', 0x1a1020] }, { head: ['bun', 0x4a2c20] }];
// How dark and how light the folds of a robe are against its cloth.
const FOLDS = { shadow: 0.3, highlight: 0.25 } as const;

// What fits under the roof of a car.
const LOW_HATS: ReadonlySet<string> = new Set(['hat:cap', 'hat:bucket']);
const LOW_PIECES: ReadonlySet<string> = new Set(['bun', 'beret', 'headscarf', 'cap', 'beanie', 'flatcap']);
// What of somebody's outfit is seen over the doors.
const SEEN = /^(hood|cowl|head|hair|eyes|hat|neck)-/;

/** Somebody nobody knows, always the same for the same number. */
export function strangerAt(number: number): Driver {
  const robe = ROBES[number % ROBES.length] ?? DRIVER_ROBE;
  const kind = number % 3;
  const turn = Math.floor(number / 3);
  const wear = kind === 1 ? { ...NO_WEAR, hair: HAIR[turn % HAIR.length] ?? HAIR[0], dye: DYES[turn % DYES.length] ?? DYES[0] } : NO_WEAR;
  return {
    look: { robe: { lit: robe, shadow: mix(robe, 0x000000, FOLDS.shadow), highlight: mix(robe, 0xffffff, FOLDS.highlight) }, wear, costume: kind === 2 ? (HEADS[turn % HEADS.length] ?? null) : null },
    self: `driver ${String(number)}`,
  };
}

// The same clothes without a hat that would go through the roof.
function hatOff({ robe, wear, costume }: PersonLook): PersonLook {
  if (costume?.head === undefined || LOW_PIECES.has(costume.head[0])) return { robe, wear: LOW_HATS.has(wear.hat) ? wear : { ...wear, hat: '' }, costume };
  const { eyes, neck } = costume;
  return { robe, wear: { ...wear, hat: '' }, costume: { ...(eyes === undefined ? {} : { eyes }), ...(neck === undefined ? {} : { neck }) } };
}

/** The models that make up somebody at the wheel: the robe, the hood and the face first, without which nobody is there. */
export function seated({ look, self }: Driver): readonly Part[] {
  const [robe, ...worn] = dress(hatOff(look), self).parts;
  if (robe === undefined) return [];
  return [{ ...robe, model: 'car-driver', looks: () => ({ ...robe.looks(), dark: { color: 0x15121a, stuff: 'cloth' }, stole: { color: 0xd6cfc0, stuff: 'cloth' } }) }, ...worn.filter(({ model }) => SEEN.test(model))];
}

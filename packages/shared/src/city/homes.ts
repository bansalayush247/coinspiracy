// The homes that open in Port Concord: the guardian's own, and the homes of two friends who are always in.
// Every other house and mansion is somebody's private home and stays locked.
import { z } from 'zod';
import { CITY_BUILDINGS, type CityBuilding } from './map.js';
import raw from './tuning/homes.json' with { type: 'json' };

/** Who a home belongs to: the guardian, or one of their friends. */
export const HOME_OWNERS = ['you', 'teo', 'ivy'] as const;
/** Who a home belongs to. */
export type HomeOwner = (typeof HOME_OWNERS)[number];
/** The friends whose homes a guardian can visit. */
export const FRIEND_IDS = ['teo', 'ivy'] as const satisfies readonly HomeOwner[];
/** A friend whose home a guardian can visit. */
export type FriendId = (typeof FRIEND_IDS)[number];

const FriendSchema = z.strictObject({
  name: z.string().min(1).max(24),
  seat: z.int().min(0).max(15),
  hat: z.string().max(40),
  shades: z.string().max(40),
  chats: z.int().min(1).max(20),
});

/** The shape of `tuning/homes.json`: which houses open, by their back corner tile, and how each friend looks. */
export const HomesTuningSchema = z.strictObject({
  homes: z
    .array(z.strictObject({ c0: z.int().min(0), r0: z.int().min(0), owner: z.enum(HOME_OWNERS) }))
    .min(1)
    .max(HOME_OWNERS.length)
    .refine((list) => new Set(list.map((h) => h.owner)).size === list.length, 'each owner has one home'),
  friends: z.strictObject({ teo: FriendSchema, ivy: FriendSchema }),
});
/** The homes' tuning, as checked by `HomesTuningSchema`. */
export type HomesTuning = z.infer<typeof HomesTuningSchema>;
/** How a friend looks and how many things they have to say. */
export type Friend = z.infer<typeof FriendSchema>;

/** The homes' tuning, checked once at load. */
export const HOMES_TUNING: HomesTuning = Object.freeze(HomesTuningSchema.parse(raw));

const isHomeKind = (b: CityBuilding): boolean => b.kind === 'house' || b.kind === 'mansion';

/** Each home's building and owner; throws at load if a listed home is not a house on the map. */
export const HOMES: readonly { readonly building: CityBuilding; readonly owner: HomeOwner }[] = Object.freeze(
  HOMES_TUNING.homes.map((h) => {
    const building = CITY_BUILDINGS.find((b) => b.box.c0 === h.c0 && b.box.r0 === h.r0 && isHomeKind(b));
    if (building === undefined) throw new Error(`no house at ${String(h.c0)},${String(h.r0)} for ${h.owner}`);
    return Object.freeze({ building, owner: h.owner });
  }),
);

const OWNER_BY_SEED = new Map(HOMES.map((h) => [h.building.seed, h.owner]));

/** Whose home the building with this seed is; null if it is not one of the homes that open. */
export const homeOwnerOf = (seed: number): HomeOwner | null => OWNER_BY_SEED.get(seed) ?? null;

/** The friend who lives in the building with this seed; null for the guardian's own home and every other building. */
export function friendOf(seed: number): FriendId | null {
  const owner = homeOwnerOf(seed);
  return owner === null || owner === 'you' ? null : owner;
}

/** The guardian's own home. */
export const MY_HOME: CityBuilding = (() => {
  const mine = HOMES.find((h) => h.owner === 'you');
  if (mine === undefined) throw new Error('the guardian has no home');
  return mine.building;
})();

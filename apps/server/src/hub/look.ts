// What a guardian wears in Beach Town and Port Concord, copied from their profile onto the synced player.
import { isCosmeticId, type Look } from '@byzantine-council/shared/economy';

/** The synced fields a guardian's look is shown with; '' means nothing in that slot. */
export interface Dressable {
  hat: string;
  shades: string;
  outfit: string;
  hair: string;
  dye: string;
  beard: string;
  board: string;
}

/** The synced field a picked skin tone is shown with where faces are seen; 0 leaves it to the guardian's name. */
export interface Skinned {
  skin: number;
}

/** The least time between two look refreshes for one guardian; a refresh asked for sooner waits until then. */
export const LOOK_GAP_MS = 2_000;

const worn = (id: string | null): string => (id !== null && isCosmeticId(id) ? id : '');

/** Puts a profile's look on a synced player, changing only the fields that differ. */
export function dress(player: Dressable, look: Look): void {
  const next: Dressable = { hat: worn(look.hat), shades: worn(look.shades), outfit: worn(look.outfit), hair: worn(look.hair), dye: worn(look.dye), beard: worn(look.beard), board: worn(look.board) };
  for (const key of Object.keys(next) as (keyof Dressable)[]) if (player[key] !== next[key]) player[key] = next[key];
}

/** Puts a profile's picked skin tone on a synced player. */
export function tint(player: Skinned, look: Look): void {
  const skin = look.skin ?? 0;
  if (player.skin !== skin) player.skin = skin;
}

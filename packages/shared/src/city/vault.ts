// The Mint vault: coins carried to its gate on the side of the Mint Hall, or to the counter inside, go into the guardian's
// wallet, where no punch can reach them. Deposits are capped per UTC day, because loose coins on the street are new money.
import type { Vec2 } from '../map.js';
import { DOOR_TUNING } from './interior.js';
import { CITY_BUILDINGS } from './map.js';

export const VAULT_DAILY_LIMIT = 300;

const hall = CITY_BUILDINGS.find((b) => b.kind === 'mintHall');
if (hall === undefined) throw new Error('Port Concord has no Mint Hall');
export const MINT_HALL = hall;

/** The Mint Hall's entrance: the middle of its front (south) face, one step out on the street. */
export const MINT_ENTRANCE: Vec2 = Object.freeze({ x: (hall.box.c0 + hall.box.c1 + 1) / 2, y: hall.box.r1 + 1.5 });

/** Where pockets are emptied: before the vault's own gate, in the middle of the hall's east face and well clear of its entrance. */
export const VAULT_GATE: Vec2 = Object.freeze({ x: hall.box.c1 + 2, y: (hall.box.r0 + hall.box.r1 + 1) / 2 });

/** Whether a guardian at this point on the street stands at the vault's gate. */
export function atVault(pos: Vec2): boolean {
  return Math.hypot(pos.x - VAULT_GATE.x, pos.y - VAULT_GATE.y) <= DOOR_TUNING.vaultReach;
}

// How much of a pocket today's allowance still takes.
export function depositable(pocket: number, depositedToday: number): number {
  return Math.max(0, Math.min(pocket, VAULT_DAILY_LIMIT - depositedToday));
}

// Save code making and hashing. Codes are never stored or logged; only their SHA-256 is kept.
// A plain hash is enough because a code is ~99 random bits: nothing can be guessed offline from a leaked hash.
// A keyed HMAC would tie every code to SESSION_SECRET, so rotating that secret would break all codes.
import { createHash, randomInt } from 'node:crypto';
import { SAVE_CODE_ALPHABET, SAVE_CODE_LENGTH, formatSaveCode } from '@byzantine-council/shared';

/** Limits on save codes; redeem limits are shared across processes when Redis is configured. */
export const SAVE_CODE_LIMITS = {
  /** New codes one profile may make per hour. */
  issuesPerProfilePerHour: 10,
  /** Codes one network may try per hour, right or wrong. */
  redeemsPerNetworkPerHour: 10,
  /** Codes everyone together may try per hour: a cap on guessing however many addresses are used. */
  redeemsPerHour: 1_000,
} as const;

const HASH_PREFIX = 'bc-save-code:v1:';

/** A new code from the crypto RNG, formatted in groups for showing once. */
export function newSaveCode(): { readonly bare: string; readonly shown: string } {
  let bare = '';
  for (let i = 0; i < SAVE_CODE_LENGTH; i += 1) bare += SAVE_CODE_ALPHABET[randomInt(SAVE_CODE_ALPHABET.length)] ?? '';
  return { bare, shown: formatSaveCode(bare) };
}

/** The stored form of a normalized code: 64 lowercase hex characters. */
export function hashSaveCode(bare: string): string {
  return createHash('sha256').update(`${HASH_PREFIX}${bare}`).digest('hex');
}

// Save codes: a written-down backup that brings a guest profile to another browser or device. The server makes
// the code, keeps only a hash of it, and anyone who types it in becomes that profile.
import { z } from 'zod';

/** Status (GET) and making a new code (POST) for the signed-in guest. */
export const SAVE_CODE_PATH = '/api/save-code';
/** Using a code: the browser becomes the profile the code belongs to. */
export const SAVE_CODE_REDEEM_PATH = '/api/save-code/redeem';

/** Letters and digits easy to read aloud and copy by hand: no 0, O, 1, I or L. */
export const SAVE_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
/** Characters per group, as shown and written down. */
export const SAVE_CODE_GROUP_LENGTH = 4;
/** Groups in a code. */
export const SAVE_CODE_GROUPS = 5;
/** Characters in a code, without separators. */
export const SAVE_CODE_LENGTH = SAVE_CODE_GROUP_LENGTH * SAVE_CODE_GROUPS;
/** Bits of randomness in a code: 20 symbols from 31, about 99. */
export const SAVE_CODE_BITS = Math.floor(SAVE_CODE_LENGTH * Math.log2(SAVE_CODE_ALPHABET.length));
/** The longest text the server reads as a typed code, separators and spaces included. */
export const SAVE_CODE_MAX_INPUT = 64;

const SYMBOL = `[${SAVE_CODE_ALPHABET}]`;
const FORMATTED = new RegExp(`^${SYMBOL}{${String(SAVE_CODE_GROUP_LENGTH)}}(-${SYMBOL}{${String(SAVE_CODE_GROUP_LENGTH)}}){${String(SAVE_CODE_GROUPS - 1)}}$`);
const BARE = new RegExp(`^${SYMBOL}{${String(SAVE_CODE_LENGTH)}}$`);
const SEPARATORS = /[\s\-\u2010-\u2015\u2212_.]/g;

/**
 * Reads a typed code: any case, with or without spaces and dashes.
 * @returns the bare code (upper case, no separators), or null if it cannot be a save code
 */
export function normalizeSaveCode(raw: string): string | null {
  if (raw.length > SAVE_CODE_MAX_INPUT) return null;
  const bare = raw.replace(SEPARATORS, '').toUpperCase();
  return BARE.test(bare) ? bare : null;
}

/** A bare code split into dash-separated groups, the way it is shown and written down. */
export function formatSaveCode(bare: string): string {
  const groups: string[] = [];
  for (let i = 0; i < bare.length; i += SAVE_CODE_GROUP_LENGTH) groups.push(bare.slice(i, i + SAVE_CODE_GROUP_LENGTH));
  return groups.join('-');
}

/** Request body for using a code; the server normalizes the text itself. */
export const SaveCodeRedeemSchema = z.strictObject({ code: z.string().max(SAVE_CODE_MAX_INPUT) });

/** Whether the signed-in guest has a save code, and when it was made (ms since the epoch). */
export const SaveCodeStatusSchema = z.strictObject({ createdAt: z.int().min(0).nullable() });
/** Whether the signed-in guest has a save code, and when it was made. */
export type SaveCodeStatus = z.infer<typeof SaveCodeStatusSchema>;

/** A freshly made code, sent once and never again. */
export const SaveCodeIssuedSchema = z.strictObject({ code: z.string().regex(FORMATTED), createdAt: z.int().min(0) });
/** A freshly made code, sent once and never again. */
export type SaveCodeIssued = z.infer<typeof SaveCodeIssuedSchema>;

// Save codes: a written-down backup that brings a guest profile to another browser or device. The server makes
// the code, keeps only a hash of it, and anyone who types it in becomes that profile.
import { z } from 'zod';

/** Status (GET) and making a new code (POST) for the signed-in guest. */
export const SAVE_CODE_PATH = '/api/save-code';
/** Using a code: the browser becomes the profile the code belongs to (in Discord, every launch opens it). */
export const SAVE_CODE_REDEEM_PATH = '/api/save-code/redeem';
/** Discord only: stop opening a code's profile and go back to the player's own Discord profile. */
export const SAVE_CODE_UNLINK_PATH = '/api/save-code/unlink';

/** The `error` a profile route answers (401) when a new save code was made for the profile since this session began. */
export const SIGNED_OUT_ERROR = 'signed_out';

/** A session token as the server hands it to hosts without cookies (Discord); opaque to the client. */
export const SessionTokenSchema = z
  .string()
  .max(128)
  .regex(/^[A-Za-z0-9_-]{22}(\.[A-Za-z0-9_-]{1,43}){2,4}$/);

/**
 * The Discord token exchange's answer. `signedOut` is present when the save code profile this Discord player had opened
 * made a new code since, so the token is for their own Discord profile again.
 */
export const DiscordTokenReplySchema = z.strictObject({ token: SessionTokenSchema, signedOut: z.literal(true).optional() });
/** The Discord token exchange's answer. */
export type DiscordTokenReply = z.infer<typeof DiscordTokenReplySchema>;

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

/**
 * Whether the signed-in guest has a save code, and when it was made (ms since the epoch). `linked` is present only for a
 * Discord player whose launches open a profile from a save code instead of their own.
 */
export const SaveCodeStatusSchema = z.strictObject({ createdAt: z.int().min(0).nullable(), linked: z.literal(true).optional() });
/** Whether the signed-in guest has a save code, and when it was made. */
export type SaveCodeStatus = z.infer<typeof SaveCodeStatusSchema>;

/**
 * A freshly made code, sent once and never again. Making it signs out every other session of the profile; `token` is the
 * maker's fresh session token, present only for hosts without cookies (a cookie maker gets a new cookie instead).
 */
export const SaveCodeIssuedSchema = z.strictObject({ code: z.string().regex(FORMATTED), createdAt: z.int().min(0), token: SessionTokenSchema.optional() });
/** A freshly made code, sent once and never again. */
export type SaveCodeIssued = z.infer<typeof SaveCodeIssuedSchema>;

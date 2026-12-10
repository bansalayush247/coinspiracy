// Port Concord messages. Movement reuses the match's move payload; emotes reuse Beach Town's.
import { z } from 'zod';
import { NicknameSchema } from '../lobby.js';
import { FerryArriveSchema } from './ferry.js';

export const CITY_ROOM = 'city';
// One region server's capacity; more regions come with handoff at their edges.
export const CITY_MAX_PLAYERS = 60;

/** Joining by nickname; `arrive: 'ferry'` lands the guardian at the ferry dock, and nothing else about it comes from the client. */
export const CityJoinSchema = z.strictObject({ nickname: NicknameSchema, arrive: FerryArriveSchema.optional() });

export const CITY_MESSAGES = Object.freeze({
  EMOTE: 'emote',
  JUMP: 'jump',
  PUNCH: 'punch',
  VAULT: 'vault',
  DOOR: 'door',
  REST: 'rest',
  SAVINGS: 'savings',
} as const);

export const DOOR_REASONS = ['in', 'out', 'notAtDoor', 'full', 'tooSoon', 'inCar', 'down', 'fighting', 'locked'] as const;
/** Why a door did or did not open. */
export type DoorReason = (typeof DOOR_REASONS)[number];

/** The outcome of going through a door: in or out, or why not. */
export const DoorResultSchema = z.strictObject({
  ok: z.boolean(),
  inside: z.number().int().min(0).max(65_535),
  reason: z.enum(DOOR_REASONS),
});
export type DoorResult = z.infer<typeof DoorResultSchema>;

export const DEPOSIT_REASONS = ['paid', 'empty', 'notAtVault', 'dailyLimit', 'walletFull', 'noProfile', 'busy', 'error'] as const;
export type DepositReason = (typeof DEPOSIT_REASONS)[number];

// The outcome of a deposit: what went into the wallet, what stayed in the pocket, and today's running total.
export const DepositResultSchema = z.strictObject({
  paid: z.number().int().min(0).max(1_000_000),
  kept: z.number().int().min(0).max(1_000_000),
  reason: z.enum(DEPOSIT_REASONS),
  today: z.number().int().min(0).max(1_000_000),
  limit: z.number().int().min(0).max(1_000_000),
  /** How much of what was paid the Mint is holding, because eSats was at its cap. */
  held: z.number().int().min(0).max(1_000_000),
});
export type DepositResult = z.infer<typeof DepositResultSchema>;

/** Ways to move sats: eSats onto the hardware wallet and back (at the desk at home), and the Mint's hold into eSats or straight onto the hardware wallet (at the Mint counter). */
export const SAVINGS_OPS = ['save', 'spend', 'collect', 'withdraw'] as const;
/** A way to move sats between eSats, the hardware wallet and the Mint's hold. */
export type SavingsOp = (typeof SAVINGS_OPS)[number];
/** A request to move sats; `amount` is needed to save or spend, and ignored by collect and withdraw, which move all they can. */
export const SavingsPayloadSchema = z.strictObject({ op: z.enum(SAVINGS_OPS), amount: z.int().min(1).max(10_000_000).optional() });
export type SavingsPayload = z.infer<typeof SavingsPayloadSchema>;

export const SAVINGS_REASONS = ['done', 'notHere', 'noHardwareWallet', 'insufficientFunds', 'overCap', 'nothingHeld', 'hardwareFull', 'invalidAmount', 'noProfile', 'busy', 'error'] as const;
/** Why a move went through or not. */
export type SavingsReason = (typeof SAVINGS_REASONS)[number];

/** The outcome of a move, with the guardian's eSats balance and savings after it. */
export const SavingsResultSchema = z.strictObject({
  op: z.enum(SAVINGS_OPS),
  reason: z.enum(SAVINGS_REASONS),
  moved: z.int().min(0).max(10_000_000),
  balance: z.int().min(0).max(10_000_000),
  cold: z.int().min(0).max(10_000_000),
  held: z.int().min(0).max(10_000_000),
});
export type SavingsResult = z.infer<typeof SavingsResultSchema>;

export const REST_REASONS = ['healed', 'full', 'notHere', 'down'] as const;
/** Why resting in a bed or at the hospital desk did or did not heal. */
export type RestReason = (typeof REST_REASONS)[number];

/** The outcome of resting: healed to full, or why not. */
export const RestResultSchema = z.strictObject({ ok: z.boolean(), reason: z.enum(REST_REASONS) });
export type RestResult = z.infer<typeof RestResultSchema>;

// A punch the viewer can see: who swung, who it landed on (null for a miss), and whether it knocked them out.
export const PunchLineSchema = z.strictObject({
  from: z.string().min(1).max(32),
  to: z.string().min(1).max(32).nullable(),
  knockedOut: z.boolean(),
});
export type PunchLine = z.infer<typeof PunchLineSchema>;

const DriveSeq = z.int().min(1).max(0xffffffff).optional();
/**
 * A driver's input for one tick: a direction to head for (the touch stick), or pedal and wheel (the keyboard). `seq`
 * numbers it so the server can say which inputs it has run and the driver's client can replay the rest.
 */
export const DrivePayloadSchema = z.union([
  z.strictObject({ dx: z.number().min(-1).max(1), dy: z.number().min(-1).max(1), seq: DriveSeq }),
  z.strictObject({ throttle: z.number().min(-1).max(1), steer: z.number().min(-1).max(1), seq: DriveSeq }),
]);
export type DrivePayload = z.infer<typeof DrivePayloadSchema>;

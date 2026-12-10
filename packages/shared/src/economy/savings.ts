// Spending money and savings. eSats (the ecash wallet) is spending money, capped so nobody keeps their whole stack
// with the Mint; sats paid past the cap wait at the Mint, held for the guardian. A hardware wallet, bought once at
// the electronics store, holds the rest: sats move to and from it at the desk at home. Pocket coins are separate:
// they are carried on the street, and only the Mint vault turns them into eSats.
import { z } from 'zod';
import { err, ok, type Result } from '../result.js';
import { balanceOf, credit, validateWallet, walletFromAmount, type Wallet } from './wallet.js';
import raw from './tuning/savings.json' with { type: 'json' };

/** The catalog id of the hardware wallet; owning it is what lets a guardian keep savings off the Mint. */
export const HARDWARE_WALLET_ID = 'gear:hardware-wallet';

/** The shape of `tuning/savings.json`. */
export const SavingsTuningSchema = z.strictObject({
  spendingCap: z.int().min(100).max(1_000_000),
  maxHeld: z.int().min(1).max(10_000_000),
  maxCold: z.int().min(1).max(10_000_000),
  moveChoices: z.array(z.int().min(1).max(1_000_000)).min(1).max(6),
});
/** Savings tuning: the eSats cap, the most the Mint holds or a hardware wallet keeps, and the amounts offered to move. */
export const SAVINGS_TUNING = Object.freeze(SavingsTuningSchema.parse(raw));
/** The most eSats a guardian can hold; anything paid past it waits at the Mint. */
export const SPENDING_CAP = SAVINGS_TUNING.spendingCap;

/** A guardian's savings: sats on their hardware wallet (`cold`) and sats the Mint is holding for them (`held`). */
export const SavingsSchema = z.strictObject({
  cold: z.int().min(0).max(SAVINGS_TUNING.maxCold),
  held: z.int().min(0).max(SAVINGS_TUNING.maxHeld),
});
/** A guardian's savings. */
export type Savings = Readonly<z.infer<typeof SavingsSchema>>;
/** Savings of a guardian who has never saved. */
export const NO_SAVINGS: Savings = Object.freeze({ cold: 0, held: 0 });

/** Savings as sent to their owner: what is on the hardware wallet, what the Mint holds, the cap, and whether they own a device. */
export const SavingsViewSchema = z.strictObject({
  cold: z.int().min(0).max(SAVINGS_TUNING.maxCold),
  held: z.int().min(0).max(SAVINGS_TUNING.maxHeld),
  cap: z.int().min(0).max(1_000_000),
  hardware: z.boolean(),
});
/** Savings as sent to their owner. */
export type SavingsView = z.infer<typeof SavingsViewSchema>;

/** Why moving sats between eSats, the Mint and a hardware wallet was refused. */
export type SavingsError = 'invalidWallet' | 'invalidAmount' | 'noHardwareWallet' | 'insufficientFunds' | 'overCap' | 'nothingHeld' | 'hardwareFull';

/** The eSats wallet and savings after a move. */
export interface SavingsMove {
  readonly wallet: Wallet;
  readonly savings: Savings;
  /** The sats that moved. */
  readonly moved: number;
}

/** A payment split between eSats and the Mint's hold. */
export interface CappedCredit {
  readonly wallet: Wallet;
  readonly savings: Savings;
  /** Sats that went into eSats. */
  readonly paid: number;
  /** Sats the Mint now holds because eSats was full. */
  readonly held: number;
}

const isAmount = (n: number): boolean => Number.isSafeInteger(n) && n >= 1 && n <= SAVINGS_TUNING.maxCold;

/** How many more sats eSats takes before the cap; 0 when a guardian is already at or over it. */
export const roomUnderCap = (balance: number): number => Math.max(0, SPENDING_CAP - balance);

/**
 * Pays `amount` sats to a guardian: into eSats up to the cap, the rest held at the Mint. Sats past the Mint's own
 * limit are not paid, never clamped into someone else's pocket. A balance already over the cap is left alone.
 */
export function creditCapped(wallet: Wallet, savings: Savings, amount: number): Result<CappedCredit, 'invalidWallet' | 'invalidAmount'> {
  const checked = validateWallet(wallet);
  if (!checked.ok) return err('invalidWallet');
  if (!isAmount(amount)) return err('invalidAmount');
  const want = Math.min(amount, roomUnderCap(balanceOf(checked.value)));
  const paid = want > 0 ? credit(checked.value, want) : null;
  const into = paid?.ok === true ? want : 0;
  const held = Math.min(amount - into, SAVINGS_TUNING.maxHeld - savings.held);
  return ok({
    wallet: paid?.ok === true ? paid.value.wallet : checked.value,
    savings: held > 0 ? { ...savings, held: savings.held + held } : savings,
    paid: into,
    held,
  });
}

/** Moves sats from eSats onto the hardware wallet; the Mint reissues what stays as fresh notes. */
export function saveToHardware(wallet: Wallet, savings: Savings, amount: number, ownsHardware: boolean): Result<SavingsMove, SavingsError> {
  if (!ownsHardware) return err('noHardwareWallet');
  const checked = validateWallet(wallet);
  if (!checked.ok) return err('invalidWallet');
  if (!isAmount(amount)) return err('invalidAmount');
  const balance = balanceOf(checked.value);
  if (amount > balance) return err('insufficientFunds');
  if (savings.cold + amount > SAVINGS_TUNING.maxCold) return err('hardwareFull');
  const rest = walletFromAmount(balance - amount);
  if (!rest.ok) return err('invalidAmount');
  return ok({ wallet: rest.value, savings: { ...savings, cold: savings.cold + amount }, moved: amount });
}

/** Moves sats from the hardware wallet back into eSats, never past the cap. */
export function spendFromHardware(wallet: Wallet, savings: Savings, amount: number, ownsHardware: boolean): Result<SavingsMove, SavingsError> {
  if (!ownsHardware) return err('noHardwareWallet');
  const checked = validateWallet(wallet);
  if (!checked.ok) return err('invalidWallet');
  if (!isAmount(amount)) return err('invalidAmount');
  if (amount > savings.cold) return err('insufficientFunds');
  if (amount > roomUnderCap(balanceOf(checked.value))) return err('overCap');
  const paid = credit(checked.value, amount);
  if (!paid.ok) return err('overCap');
  return ok({ wallet: paid.value.wallet, savings: { ...savings, cold: savings.cold - amount }, moved: amount });
}

/** Takes what the Mint is holding into eSats, as much as fits under the cap. */
export function collectHeld(wallet: Wallet, savings: Savings): Result<SavingsMove, SavingsError> {
  const checked = validateWallet(wallet);
  if (!checked.ok) return err('invalidWallet');
  if (savings.held <= 0) return err('nothingHeld');
  const amount = Math.min(savings.held, roomUnderCap(balanceOf(checked.value)));
  if (amount <= 0) return err('overCap');
  const paid = credit(checked.value, amount);
  if (!paid.ok) return err('overCap');
  return ok({ wallet: paid.value.wallet, savings: { ...savings, held: savings.held - amount }, moved: amount });
}

/** Sends everything the Mint is holding straight to the hardware wallet, as far as it has room. */
export function withdrawHeld(wallet: Wallet, savings: Savings, ownsHardware: boolean): Result<SavingsMove, SavingsError> {
  if (!ownsHardware) return err('noHardwareWallet');
  if (savings.held <= 0) return err('nothingHeld');
  const amount = Math.min(savings.held, SAVINGS_TUNING.maxCold - savings.cold);
  if (amount <= 0) return err('hardwareFull');
  return ok({ wallet, savings: { cold: savings.cold + amount, held: savings.held - amount }, moved: amount });
}

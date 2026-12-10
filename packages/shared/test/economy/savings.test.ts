import { describe, expect, it } from 'vitest';
import {
  NO_SAVINGS,
  SAVINGS_TUNING,
  SPENDING_CAP,
  SavingsTuningSchema,
  balanceOf,
  collectHeld,
  creditCapped,
  roomUnderCap,
  saveToHardware,
  spendFromHardware,
  walletFromAmount,
  withdrawHeld,
  type Wallet,
} from '../../src/economy/index.js';

function walletOf(amount: number): Wallet {
  const w = walletFromAmount(amount);
  if (!w.ok) throw new Error('bad amount');
  return w.value;
}

describe('the eSats cap', () => {
  it('pays into eSats up to the cap and holds the rest at the Mint', () => {
    const out = creditCapped(walletOf(SPENDING_CAP - 300), NO_SAVINGS, 1_000);
    if (!out.ok) throw new Error(out.error);
    expect(out.value.paid).toBe(300);
    expect(out.value.held).toBe(700);
    expect(balanceOf(out.value.wallet)).toBe(SPENDING_CAP);
    expect(out.value.savings).toEqual({ cold: 0, held: 700 });
  });

  it('pays everything into eSats under the cap and leaves savings alone', () => {
    const out = creditCapped(walletOf(100), NO_SAVINGS, 250);
    if (!out.ok) throw new Error(out.error);
    expect(out.value).toMatchObject({ paid: 250, held: 0 });
    expect(out.value.savings).toBe(NO_SAVINGS);
  });

  it('never takes sats from a wallet already over the cap', () => {
    const out = creditCapped(walletOf(SPENDING_CAP + 2_000), NO_SAVINGS, 50);
    if (!out.ok) throw new Error(out.error);
    expect(balanceOf(out.value.wallet)).toBe(SPENDING_CAP + 2_000);
    expect(out.value.held).toBe(50);
    expect(roomUnderCap(SPENDING_CAP + 2_000)).toBe(0);
  });

  it('refuses bad amounts and bad wallets', () => {
    for (const amount of [0, -5, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(creditCapped(walletOf(10), NO_SAVINGS, amount).ok).toBe(false);
    expect(creditCapped([3, 5] as Wallet, NO_SAVINGS, 10)).toEqual({ ok: false, error: 'invalidWallet' });
  });

  it('stops holding at the Mint\'s own limit rather than overflowing', () => {
    const full = { cold: 0, held: SAVINGS_TUNING.maxHeld - 10 };
    const out = creditCapped(walletOf(SPENDING_CAP), full, 100);
    if (!out.ok) throw new Error(out.error);
    expect(out.value.held).toBe(10);
    expect(out.value.savings.held).toBe(SAVINGS_TUNING.maxHeld);
  });
});

describe('the hardware wallet', () => {
  it('needs a hardware wallet for every move to or from it', () => {
    expect(saveToHardware(walletOf(500), NO_SAVINGS, 100, false)).toEqual({ ok: false, error: 'noHardwareWallet' });
    expect(spendFromHardware(walletOf(500), { cold: 500, held: 0 }, 100, false)).toEqual({ ok: false, error: 'noHardwareWallet' });
    expect(withdrawHeld(walletOf(500), { cold: 0, held: 500 }, false)).toEqual({ ok: false, error: 'noHardwareWallet' });
  });

  it('saves eSats onto the hardware wallet and brings them back, conserving every sat', () => {
    const saved = saveToHardware(walletOf(3_000), NO_SAVINGS, 2_000, true);
    if (!saved.ok) throw new Error(saved.error);
    expect(balanceOf(saved.value.wallet)).toBe(1_000);
    expect(saved.value.savings.cold).toBe(2_000);
    const back = spendFromHardware(saved.value.wallet, saved.value.savings, 500, true);
    if (!back.ok) throw new Error(back.error);
    expect(balanceOf(back.value.wallet) + back.value.savings.cold).toBe(3_000);
  });

  it('refuses to save more than eSats holds or bring back more than the device holds', () => {
    expect(saveToHardware(walletOf(100), NO_SAVINGS, 101, true)).toEqual({ ok: false, error: 'insufficientFunds' });
    expect(spendFromHardware(walletOf(0), { cold: 50, held: 0 }, 51, true)).toEqual({ ok: false, error: 'insufficientFunds' });
  });

  it('never brings sats back past the eSats cap', () => {
    expect(spendFromHardware(walletOf(SPENDING_CAP - 10), { cold: 1_000, held: 0 }, 11, true)).toEqual({ ok: false, error: 'overCap' });
    expect(spendFromHardware(walletOf(SPENDING_CAP - 10), { cold: 1_000, held: 0 }, 10, true).ok).toBe(true);
  });
});

describe('sats held at the Mint', () => {
  it('collects as much as fits under the cap and keeps the rest held', () => {
    const out = collectHeld(walletOf(SPENDING_CAP - 400), { cold: 0, held: 1_000 });
    if (!out.ok) throw new Error(out.error);
    expect(out.value.moved).toBe(400);
    expect(out.value.savings.held).toBe(600);
    expect(balanceOf(out.value.wallet)).toBe(SPENDING_CAP);
  });

  it('says why nothing could be collected', () => {
    expect(collectHeld(walletOf(10), NO_SAVINGS)).toEqual({ ok: false, error: 'nothingHeld' });
    expect(collectHeld(walletOf(SPENDING_CAP), { cold: 0, held: 5 })).toEqual({ ok: false, error: 'overCap' });
  });

  it('sends everything held straight to the hardware wallet', () => {
    const wallet = walletOf(SPENDING_CAP);
    const out = withdrawHeld(wallet, { cold: 100, held: 9_000 }, true);
    if (!out.ok) throw new Error(out.error);
    expect(out.value.savings).toEqual({ cold: 9_100, held: 0 });
    expect(out.value.wallet).toBe(wallet);
  });
});

describe('savings tuning', () => {
  it('refuses a cap below a hardware wallet\'s worth of change', () => {
    expect(SavingsTuningSchema.safeParse({ ...SAVINGS_TUNING, spendingCap: 5 }).success).toBe(false);
    expect(SavingsTuningSchema.safeParse({ ...SAVINGS_TUNING, moveChoices: [] }).success).toBe(false);
  });
});

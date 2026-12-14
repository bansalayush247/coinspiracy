// Money on the city HUD (pocket coins are shown apart, by the controller) and the two windows that move savings:
// the hardware wallet desk at home and the Mint counter, which takes in pockets and pays out sats held past the eSats cap.
import { HARDWARE_WALLET_ID, SAVINGS_TUNING, priceOf, type SavingsView } from '@byzantine-council/shared/economy';
import type { SavingsOp, SavingsResult } from '@byzantine-council/shared/city';
import { formatNumber, t, type PlainKey } from '../i18n/index.js';
import { pickPanel, type PickOption } from '../ui/pickPanel.js';
import { el } from '../ui/dom.js';
import { RollingNumber, replay } from '../ui/motion.js';

/** A guardian's eSats balance and savings, as last heard from the server. */
export interface Money {
  readonly balance: number;
  readonly savings: SavingsView;
}

/** The coins a guardian brings to the Mint counter, and how to hand them in. */
export interface Pocket {
  readonly coins: number;
  readonly vault: () => void;
}

/** Asks the server to move sats; `amount` only for saving to or spending from the hardware wallet. */
export type SendMove = (op: SavingsOp, amount?: number) => void;

const SAVE = '#e8b84a';
const SPEND = '#5fb3a8';
const DONE = '#8a7a9a';
const n = (value: number): string => formatNumber(value);

/** The money a guardian has on the HUD: eSats (spending), and saved sats on the hardware wallet or held at the Mint. */
export class MoneyHud {
  readonly #root = el('city-money', HTMLElement);
  readonly #esats = new RollingNumber(el('city-esats', HTMLElement));
  readonly #saved = el('city-saved', HTMLElement);

  /** Shows a guardian's money; null hides it, for a guest without a profile. */
  show(money: Money | null): void {
    const fresh = this.#root.hidden;
    this.#root.hidden = money === null;
    if (money === null) {
      this.#esats.forget();
      return;
    }
    this.#esats.show(money.balance, (v) => `${n(v)} / ${n(money.savings.cap)}`);
    const lines: string[] = [];
    if (money.savings.hardware) lines.push(t('city.coldLine', { n: n(money.savings.cold) }));
    if (money.savings.held > 0) lines.push(t('city.heldLine', { n: n(money.savings.held) }));
    const saved = lines.join(' · ');
    const moved = !fresh && saved !== '' && saved !== this.#saved.textContent;
    this.#saved.textContent = saved;
    this.#saved.hidden = lines.length === 0;
    if (moved) replay(this.#saved, 'went-up');
  }
}

/** The hardware wallet desk at home: save eSats onto the device, or bring sats back to spend, never past the cap. */
export function openKeyDesk(money: Money, send: SendMove): void {
  const { balance, savings } = money;
  const done: PickOption = { label: t('desk.done'), color: DONE, pick: () => { pickPanel().close(); } };
  if (!savings.hardware) {
    pickPanel().choose(t('desk.title'), t('desk.noDevice', { price: n(priceOf(HARDWARE_WALLET_ID) ?? 0) }), [done], t('desk.eyebrow'));
    return;
  }
  const room = Math.max(0, savings.cap - balance);
  const options: PickOption[] = [];
  for (const amount of SAVINGS_TUNING.moveChoices) {
    if (amount < balance) options.push({ label: t('desk.save', { n: n(amount) }), color: SAVE, pick: () => { send('save', amount); } });
  }
  if (balance > 0) options.push({ label: t('desk.saveAll', { n: n(balance) }), color: SAVE, pick: () => { send('save', balance); } });
  for (const amount of SAVINGS_TUNING.moveChoices) {
    if (amount < Math.min(savings.cold, room)) options.push({ label: t('desk.spend', { n: n(amount) }), color: SPEND, pick: () => { send('spend', amount); } });
  }
  const fill = Math.min(savings.cold, room);
  if (fill > 0) options.push({ label: t('desk.spend', { n: n(fill) }), color: SPEND, pick: () => { send('spend', fill); } });
  options.push(done);
  pickPanel().choose(t('desk.title'), t('desk.hint', { esats: n(balance), cap: n(savings.cap), cold: n(savings.cold) }), options, t('desk.eyebrow'));
}

/** The Mint counter: vault what is in the pocket, take held sats into eSats as far as the cap allows, or send them all to the hardware wallet. */
export function openMintSavings(money: Money, send: SendMove, pocket: Pocket): void {
  const { balance, savings } = money;
  const room = Math.max(0, savings.cap - balance);
  const options: PickOption[] = [];
  if (pocket.coins > 0) {
    options.push({ label: `${t('city.vault')} · ${n(pocket.coins)}`, color: SAVE, pick: () => {
      pickPanel().close();
      pocket.vault();
    } });
  }
  if (savings.held > 0 && room > 0) options.push({ label: t('mint.collect', { n: n(Math.min(savings.held, room)) }), color: SPEND, pick: () => { send('collect'); } });
  if (savings.held > 0 && savings.hardware) options.push({ label: t('mint.withdraw', { n: n(savings.held) }), color: SAVE, pick: () => { send('withdraw'); } });
  options.push({ label: t('desk.done'), color: DONE, pick: () => { pickPanel().close(); } });
  const hint =
    savings.held === 0
      ? t('mint.nothingHeld', { cap: n(savings.cap) })
      : savings.hardware
        ? t('mint.heldHint', { held: n(savings.held), room: n(room) })
        : t('mint.heldNoDevice', { held: n(savings.held), room: n(room) });
  pickPanel().choose(t('mint.title'), hint, options, t('mint.eyebrow'));
}

const REFUSED: Readonly<Record<Exclude<SavingsResult['reason'], 'done' | 'overCap'>, PlainKey>> = {
  notHere: 'savings.notHere',
  noHardwareWallet: 'savings.noDevice',
  insufficientFunds: 'savings.notEnough',
  nothingHeld: 'savings.nothingHeld',
  hardwareFull: 'savings.full',
  invalidAmount: 'savings.error',
  noProfile: 'city.vaultNoProfile',
  busy: 'city.vaultBusy',
  error: 'savings.error',
};

/** What to tell a guardian after a move: what moved, or why nothing did. */
export function savingsToast(r: SavingsResult, cap: number): string {
  if (r.reason === 'overCap') return t('savings.overCap', { cap: n(cap) });
  if (r.reason !== 'done') return t(REFUSED[r.reason]);
  const keys: Readonly<Record<SavingsOp, 'desk.saved' | 'desk.spent' | 'mint.collected' | 'mint.withdrawn'>> = {
    save: 'desk.saved',
    spend: 'desk.spent',
    collect: 'mint.collected',
    withdraw: 'mint.withdrawn',
  };
  return t(keys[r.op], { n: n(r.moved) });
}

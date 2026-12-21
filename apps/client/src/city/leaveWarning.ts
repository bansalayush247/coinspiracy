// The warning before leaving Port Concord with coins in the pocket, and the browser's own check before closing the tab.
import { VAULT_DAILY_LIMIT } from '@byzantine-council/shared/city';
import { formatNumber, t, tn } from '../i18n/index.js';
import { el } from '../ui/dom.js';

/** What the warning can say: nothing to lose, or coins the vault can take, can't take without a profile, or can't take today. */
export type PocketAdvice =
  | { readonly kind: 'none' }
  | { readonly kind: 'vault'; readonly coins: number; readonly takes: number }
  | { readonly kind: 'noProfile'; readonly coins: number }
  | { readonly kind: 'full'; readonly coins: number };

/** The warning for a pocket of `coins`, given whether there is a profile to vault into and what went into the vault today. */
export function pocketAdvice(coins: number, hasProfile: boolean, vaultedToday: number): PocketAdvice {
  if (!(coins > 0)) return { kind: 'none' };
  if (!hasProfile) return { kind: 'noProfile', coins };
  const left = VAULT_DAILY_LIMIT - Math.max(0, vaultedToday);
  if (left <= 0) return { kind: 'full', coins };
  return { kind: 'vault', coins, takes: Math.min(coins, left) };
}

const VAULTED_KEY = 'bc.vaultedToday';
const DAY_MS = 86_400_000;

/** Remembers how much the vault has taken this UTC day, as the server last said; only a hint for the warning. */
export function rememberVaulted(today: number, nowMs = Date.now()): void {
  try {
    localStorage.setItem(VAULTED_KEY, JSON.stringify({ day: Math.floor(nowMs / DAY_MS), today }));
  } catch {
    // Storage blocked: the warning assumes the vault still has room.
  }
}

/** How much the vault has taken this UTC day, as far as this browser knows; 0 when it doesn't. */
export function vaultedToday(nowMs = Date.now()): number {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(VAULTED_KEY) ?? 'null');
    if (typeof raw !== 'object' || raw === null) return 0;
    const { day, today } = raw as { day?: unknown; today?: unknown };
    if (day !== Math.floor(nowMs / DAY_MS) || typeof today !== 'number' || !Number.isFinite(today)) return 0;
    return Math.max(0, Math.min(VAULT_DAILY_LIMIT, today));
  } catch {
    return 0;
  }
}

const holdTab = (e: BeforeUnloadEvent): void => {
  e.preventDefault();
};
let holding = false;

/** Asks the browser to check before the tab is closed or reloaded, while `on`; idempotent. */
export function guardTab(on: boolean): void {
  if (on === holding) return;
  holding = on;
  if (on) window.addEventListener('beforeunload', holdTab);
  else window.removeEventListener('beforeunload', holdTab);
}

/** What the player chose in the warning. */
export type LeaveChoice = 'vault' | 'leave' | 'stay';

/** The warning window. */
export class LeaveWarning {
  readonly #root = el('pocket-warn', HTMLElement);
  readonly #amount = el('pocket-warn-amount', HTMLElement);
  readonly #text = el('pocket-warn-text', HTMLParagraphElement);
  readonly #note = el('pocket-warn-note', HTMLParagraphElement);
  readonly #vault = el('pocket-warn-vault', HTMLButtonElement);
  readonly #leave = el('pocket-warn-leave', HTMLButtonElement);
  readonly #stay = el('pocket-warn-stay', HTMLButtonElement);
  #answer: ((choice: LeaveChoice) => void) | null = null;

  constructor() {
    this.#vault.addEventListener('click', () => {
      this.#close('vault');
    });
    this.#leave.addEventListener('click', () => {
      this.#close('leave');
    });
    this.#stay.addEventListener('click', () => {
      this.#close('stay');
    });
    this.#root.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      this.#close('stay');
    });
  }

  /** Whether the window is showing. */
  get isOpen(): boolean {
    return !this.#root.hidden;
  }

  /** Shows the warning for coins at stake and calls `answer` once with the choice; a newer `open` replaces an older one as staying. */
  open(advice: Exclude<PocketAdvice, { kind: 'none' }>, answer: (choice: LeaveChoice) => void): void {
    this.#close('stay');
    this.#answer = answer;
    const { coins } = advice;
    this.#amount.textContent = formatNumber(coins);
    this.#text.textContent = tn(advice.kind === 'vault' ? 'pocket.lost' : advice.kind === 'noProfile' ? 'pocket.noProfile' : 'pocket.full', coins);
    const partial = advice.kind === 'vault' && advice.takes < coins;
    this.#note.hidden = !partial;
    this.#note.textContent = partial ? t('pocket.partial', { n: advice.takes }) : '';
    this.#vault.hidden = advice.kind !== 'vault';
    this.#root.hidden = false;
    (advice.kind === 'vault' ? this.#vault : this.#stay).focus();
  }

  /** Closes the window as staying, if it is open. */
  close(): void {
    this.#close('stay');
  }

  #close(choice: LeaveChoice): void {
    const answer = this.#answer;
    this.#answer = null;
    this.#root.hidden = true;
    answer?.(choice);
  }
}

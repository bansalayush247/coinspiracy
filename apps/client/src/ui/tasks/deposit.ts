// Deposit Gate: split the amount into power-of-two notes, blind them, collect signatures, unblind.
import { NOTE_DENOMINATIONS, type DepositChallenge } from '@byzantine-council/shared';
import { t } from '../../i18n/index.js';
import { h } from '../dom.js';
import { holdToConfirm } from './hold.js';
import { button, formatSats, setPressed, stepper, type MinigameHost } from './types.js';

export const HOLD_MS = 1200;
const SCRAMBLE = '▚▞▙▟▛▜';

function scrambled(seed: number): string {
  return Array.from({ length: 4 }, (_, i) => SCRAMBLE[(seed * 7 + i * 3) % SCRAMBLE.length] ?? '▚').join('');
}

export function depositGame(root: HTMLElement, c: DepositChallenge, host: MinigameHost): void {
  const steps = stepper([t('taskDeposit.stepSplit'), t('taskDeposit.stepBlind'), t('taskDeposit.stepSign'), t('taskDeposit.stepUnblind')]);
  const prompt = h('p', 'prompt');
  const stage = h('div', 'stage');
  const action = button('', 'cta');
  root.append(steps.el, prompt, stage, action);

  let next: (() => void) | null = null;
  action.addEventListener('click', () => {
    next?.();
  });

  const chosen = new Set<number>();
  const total = (): number => [...chosen].reduce((a, b) => a + b, 0);
  let cards: HTMLElement[] = [];

  const tally = h('p', 'tally');
  tally.setAttribute('aria-live', 'polite');
  const chips = NOTE_DENOMINATIONS.map((value) => {
    const chip = button(String(value), 'note-chip');
    chip.dataset['value'] = String(value);
    chip.setAttribute('aria-label', formatSats(value));
    setPressed(chip, false);
    chip.addEventListener('click', () => {
      if (chosen.has(value)) chosen.delete(value);
      else chosen.add(value);
      setPressed(chip, chosen.has(value));
      renderTally();
    });
    return chip;
  });
  const chipRow = h('div', 'chips');
  chipRow.dataset['amount'] = String(c.amount);
  chipRow.append(...chips);
  const renderTally = (): void => {
    const sum = total();
    tally.textContent = t('taskDeposit.tally', { sum: formatSats(sum), target: formatSats(c.amount) });
    tally.classList.toggle('over', sum > c.amount);
    action.disabled = sum !== c.amount;
  };

  const toBlind = (): void => {
    steps.set(1);
    prompt.textContent = t('taskDeposit.promptBlind');
    const notes = [...chosen].sort((a, b) => b - a);
    cards = notes.map((value, i) => {
      const card = h('div', 'ecash');
      card.dataset['stamp'] = t('taskDeposit.stamped');
      card.append(h('b', '', formatSats(value)), h('span', 'serial', scrambled(value + i)));
      return card;
    });
    const wallet = h('div', 'wallet');
    wallet.append(...cards);
    stage.replaceChildren(wallet);
    window.setTimeout(() => {
      for (const card of cards) card.classList.add('blinded');
    }, 60);
    action.disabled = false;
    action.textContent = t('taskDeposit.sendBtn');
    next = toSign;
  };

  const toSign = (): void => {
    steps.set(2);
    prompt.textContent = t('taskDeposit.promptSign');
    action.textContent = t('taskDeposit.holdBtn');
    next = null;
    holdToConfirm(action, {
      durationMs: HOLD_MS,
      onShortPress: () => {
        prompt.textContent = t('taskDeposit.promptShort');
      },
      onFilled: () => {
        for (const card of cards) card.classList.add('stamped');
        steps.set(3);
        prompt.textContent = t('taskDeposit.promptSigned');
        action.textContent = t('taskDeposit.signedBtn');
      },
      onDone: () => {
        action.textContent = t('taskDeposit.unblindBtn');
        next = unblind;
      },
    });
  };

  const unblind = (): void => {
    next = null;
    action.disabled = true;
    for (const card of cards) card.classList.remove('blinded');
    steps.set(4);
    host.submit({ kind: 'deposit', notes: [...chosen] });
  };

  steps.set(0);
  prompt.textContent = t('taskDeposit.promptPick', { amount: formatSats(c.amount) });
  stage.append(chipRow, tally);
  action.textContent = t('taskDeposit.blindBtn');
  renderTally();
  next = toBlind;
}

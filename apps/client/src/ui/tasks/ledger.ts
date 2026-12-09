// Ledger Archive: reject the note with the wrong seal and the one already on the spent list.
import type { LedgerChallenge } from '@byzantine-council/shared';
import { t } from '../../i18n/index.js';
import { h } from '../dom.js';
import { sealRow } from './glyphs.js';
import { button, formatSats, setPressed, type MinigameHost } from './types.js';

export function ledgerGame(root: HTMLElement, c: LedgerChallenge, host: MinigameHost): void {
  const prompt = h('p', 'prompt', t('taskLedger.prompt'));

  const reference = h('div', 'ledger-ref');
  const sealBox = h('div', 'ref-box');
  sealBox.append(h('span', 'label', t('taskLedger.sealLabel')), sealRow(c.seal));
  const spentBox = h('div', 'ref-box');
  const spent = h('ul', 'spent');
  spent.append(...c.spent.map((serial) => h('li', 'serial', serial)));
  spentBox.append(h('span', 'label', t('taskLedger.spentLabel')), spent);
  reference.append(sealBox, spentBox);

  const picked = new Set<number>();
  const action = button(t('taskLedger.action'), 'cta');
  action.disabled = true;
  const grid = h('div', 'note-grid');
  const cards = c.notes.map((note, i) => {
    const card = button('', 'note-card');
    card.dataset['index'] = String(i);
    const amount = h('b', '', formatSats(note.amount));
    amount.dataset['reject'] = t('taskLedger.rejectTag');
    card.append(amount, h('span', 'serial', note.serial), sealRow(note.seal));
    card.setAttribute('aria-label', t('taskLedger.noteAria', { serial: note.serial, amount: formatSats(note.amount) }));
    setPressed(card, false);
    card.addEventListener('click', () => {
      if (picked.has(i)) picked.delete(i);
      else if (picked.size < 2) picked.add(i);
      setPressed(card, picked.has(i));
      action.disabled = picked.size !== 2;
    });
    return card;
  });
  grid.append(...cards);

  action.addEventListener('click', () => {
    if (picked.size !== 2) return;
    action.disabled = true;
    const [a = 0, b = 0] = [...picked];
    host.submit({ kind: 'ledger', reject: [a, b] });
  });
  root.append(prompt, reference, grid, action);
}

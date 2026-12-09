// Academy drills for Signing Isle, Council Isle and Watchtower Peaks. Each shows the federation as a row
// of guardians and asks one question; the server checks the answer.
import { COUNCIL_NAMES, type CouncilChallenge, type DrillAnswer, type PartitionChallenge, type QuorumChallenge, type ThresholdChallenge } from '@byzantine-council/shared';
import { cssColor, seatColors } from '../../game/palette.js';
import { t, tn, type PlainKey } from '../../i18n/index.js';
import { h } from '../dom.js';
import { button, setPressed } from './types.js';

export interface DrillHost {
  submit(answer: DrillAnswer): void;
}

// A row of guardian dots, coloured by seat; `mark` dims or tags some of them.
function federation(count: number, mark: (i: number) => string = () => ''): HTMLElement {
  const row = h('div', 'drill-guardians');
  row.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < count; i++) {
    const dot = h('span', ['g', mark(i)].filter(Boolean).join(' '));
    dot.style.background = cssColor(seatColors(i % 9).lit);
    row.append(dot);
  }
  return row;
}

// One choice among numbered or labelled buttons, then a confirm button.
function choose(root: HTMLElement, prompt: HTMLElement[], options: readonly { label: string; value: number }[], confirm: string, submit: (value: number) => void, wide = false): void {
  const list = h('div', wide ? 'reports drill-options wide' : 'reports drill-options');
  const action = button(confirm, 'cta');
  action.disabled = true;
  let picked: number | null = null;
  const cards = options.map((o) => {
    const card = button('', 'report');
    card.append(h('b', '', o.label));
    setPressed(card, false);
    card.addEventListener('click', () => {
      picked = o.value;
      for (const other of cards) setPressed(other, other === card);
      action.disabled = false;
    });
    return card;
  });
  list.append(...cards);
  action.addEventListener('click', () => {
    if (picked === null) return;
    action.disabled = true;
    submit(picked);
  });
  root.append(...prompt, list, action);
}

function range(from: number, to: number): { label: string; value: number }[] {
  return Array.from({ length: to - from + 1 }, (_, i) => ({ label: String(from + i), value: from + i }));
}

export function thresholdGame(root: HTMLElement, c: ThresholdChallenge, host: DrillHost): void {
  choose(
    root,
    [
      h('p', 'prompt', t('drill.thresholdPrompt', { count: c.guardians })),
      federation(c.guardians),
      h('p', 'hint', t('drill.thresholdHint')),
    ],
    range(1, c.guardians),
    t('drill.thresholdConfirm'),
    (signatures) => {
      host.submit({ kind: 'threshold', signatures });
    },
  );
}

export function quorumGame(root: HTMLElement, c: QuorumChallenge, host: DrillHost): void {
  const honest = c.guardians - c.byzantine;
  choose(
    root,
    [
      h('p', 'prompt', t('drill.quorumPrompt', { guardians: c.guardians, byzantine: c.byzantine })),
      federation(c.guardians, (i) => (i >= honest ? 'byz' : '')),
      h('p', 'hint', t('drill.quorumHint')),
    ],
    range(0, Math.min(honest - 1, 12)),
    t('drill.answer'),
    (rotations) => {
      host.submit({ kind: 'quorum', rotations });
    },
  );
}

export function councilGame(root: HTMLElement, c: CouncilChallenge, host: DrillHost): void {
  const names = COUNCIL_NAMES.slice(0, c.guardians);
  const evidence = h('ul', 'drill-evidence');
  names.forEach((name, i) => {
    const facts: string[] = [];
    if (c.inHall.includes(i)) facts.push(t('drill.councilSeenHall'));
    if (c.signed.includes(i)) facts.push(t('drill.councilSigned', { forgery: String(c.forgery) }));
    const li = h('li', facts.length === 0 ? 'quiet' : '');
    const dot = h('span', 'g');
    dot.style.background = cssColor(seatColors(i).lit);
    li.append(dot, h('b', '', name), h('span', '', facts.length === 0 ? t('drill.councilNothing') : facts.join(' · ')));
    evidence.append(li);
  });
  choose(
    root,
    [
      h('p', 'prompt', t('drill.councilPrompt', { forgery: String(c.forgery) })),
      evidence,
      h('p', 'hint', t('drill.councilHint')),
    ],
    [...names.map((name, i) => ({ label: t('drill.councilRotate', { name }), value: i })), { label: t('drill.councilSkip'), value: -1 }],
    t('drill.councilConfirm'),
    (suspect) => {
      host.submit({ kind: 'council', suspect });
    },
    true,
  );
}

export function partitionGame(root: HTMLElement, c: PartitionChallenge, host: DrillHost): void {
  const letters = ['A', 'B', 'C'];
  const sides = h('div', 'drill-sides');
  let seat = 0;
  c.sides.forEach((size, i) => {
    const box = h('div', 'drill-side');
    const start = seat;
    box.append(h('b', '', tn('drill.partitionSideCount', size, { letter: letters[i] ?? '?' })), federation(size, () => ''));
    box.querySelectorAll<HTMLElement>('.g').forEach((dot, j) => {
      dot.style.background = cssColor(seatColors((start + j) % 9).lit);
    });
    seat += size;
    sides.append(box);
  });
  choose(
    root,
    [h('p', 'prompt', t('drill.partitionPrompt', { count: c.guardians })), sides],
    [...c.sides.map((_, i) => ({ label: t('drill.partitionSide', { letter: letters[i] ?? '?' }), value: i })), { label: t('drill.partitionNone'), value: -1 }],
    t('drill.answer'),
    (side) => {
      host.submit({ kind: 'partition', side });
    },
    true,
  );
}

export const ISLAND_DRILL_TITLES: Readonly<Record<'threshold' | 'quorum' | 'council' | 'partition', PlainKey>> = Object.freeze({
  threshold: 'drill.titleThreshold',
  quorum: 'drill.titleQuorum',
  council: 'drill.titleCouncil',
  partition: 'drill.titlePartition',
});

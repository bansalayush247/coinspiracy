import { NicknameSchema, normalizeRoomCode } from '@byzantine-council/shared';
import { onLocaleChange, t } from '../i18n/index.js';
import { loadStory, storyT } from '../i18n/story.js';
import { el, h } from './dom.js';
import { svg } from './svg.js';

const STORY_ACTS = [
  ['open-story', 'dump', 'The Dump'],
  ['open-ransom', 'ransom', 'The Ransom Call'],
  ['open-insider', 'insider', 'The Insider'],
  ['open-founder', 'founder', 'The Founder’s Coins'],
  ['open-overflow', 'overflow', 'The Overflow'],
  ['open-split', 'split', 'The Split'],
  ['open-receipt', 'receipt', 'The Old Receipt'],
  ['open-alert', 'alert', 'The Last Alert'],
  ['open-dust', 'dust', 'The Dust'],
  ['open-envelope', 'envelope', 'The Envelope'],
  ['open-clock', 'clock', 'The Clock'],
  ['open-book', 'book', 'The Little Book'],
] as const;

export type MenuAction =
  | { readonly kind: 'quick'; readonly nickname: string }
  | { readonly kind: 'create'; readonly nickname: string; readonly ceremony?: boolean }
  | { readonly kind: 'join'; readonly nickname: string; readonly code: string };

const NICKNAME_KEY = 'bc.nickname';

function savedNickname(): string {
  try {
    return localStorage.getItem(NICKNAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function rememberNickname(name: string): void {
  try {
    localStorage.setItem(NICKNAME_KEY, name);
  } catch {
    // storage blocked
  }
}

export class Menu {
  readonly #panel = el('menu', HTMLElement);
  readonly #form = el('menu-form', HTMLFormElement);
  readonly #nickname = el('nickname', HTMLInputElement);
  readonly #code = el('room-code', HTMLInputElement);
  readonly #error = el('menu-error', HTMLParagraphElement);
  readonly #status = el('menu-status', HTMLParagraphElement);
  #completed = new Set<string>();
  onAction: (action: MenuAction) => void = () => undefined;

  constructor() {
    this.#nickname.value = savedNickname();
    this.#translateActs();
    onLocaleChange(() => {
      this.#translateActs();
    });
    this.#form.addEventListener('submit', (e) => {
      e.preventDefault();
      const submitter = e.submitter instanceof HTMLButtonElement ? e.submitter.dataset['action'] : undefined;
      this.#submit(submitter === 'create' || submitter === 'join' ? submitter : 'quick');
    });
    // Enter in the code field means "join", not the form's first button.
    this.#code.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      this.#submit('join');
    });
  }

  show(): void {
    this.#panel.hidden = false;
    if (this.#nickname.value === '') this.#nickname.focus();
  }

  hide(): void {
    this.#panel.hidden = true;
    this.clearMessages();
  }

  prefillCode(code: string): void {
    this.#code.value = code;
    this.#status.textContent = t('menu.prefilled');
  }

  setBusy(busy: boolean, status = ''): void {
    for (const control of this.#form.querySelectorAll('button, input')) {
      if (control instanceof HTMLButtonElement || control instanceof HTMLInputElement) control.disabled = busy;
    }
    this.#form.setAttribute('aria-busy', String(busy));
    this.#status.textContent = status;
  }

  showError(message: string): void {
    this.#error.textContent = message;
  }

  clearMessages(): void {
    this.#error.textContent = '';
    this.#status.textContent = '';
  }

  /** Marks completed story acts on the menu act cards. */
  setCompletedActs(acts: readonly string[]): void {
    this.#completed = new Set(acts);
    this.#renderActs();
  }

  #translateActs(): void {
    void loadStory().then(() => {
      this.#renderActs();
    });
  }

  #renderActs(): void {
    for (const [id, act, title] of STORY_ACTS) {
      const button = document.getElementById(id);
      if (button === null) continue;
      const heading = button.querySelector('.act-title');
      if (heading !== null) heading.textContent = storyT(title);
      const done = this.#completed.has(act);
      button.classList.toggle('done', done);
      let badge = button.querySelector('.act-done');
      if (done) {
        if (badge === null) {
          badge = h('span', 'act-done');
          badge.setAttribute('role', 'img');
          const icon = svg('svg', { viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
          icon.append(svg('path', { d: 'M5 10.5 8.5 14 15 6.5' }));
          badge.append(icon);
          button.append(badge);
        }
        badge.setAttribute('aria-label', t('common.done'));
      } else badge?.remove();
    }
  }

  // The nickname for a visit outside a match; shows the same error as the menu buttons.
  validNickname(): string | null {
    this.clearMessages();
    const nickname = NicknameSchema.safeParse(this.#nickname.value);
    if (!nickname.success) {
      this.showError(t('menu.badNickname'));
      this.#nickname.focus();
      return null;
    }
    rememberNickname(nickname.data);
    return nickname.data;
  }

  #submit(kind: MenuAction['kind']): void {
    this.clearMessages();
    const nickname = NicknameSchema.safeParse(this.#nickname.value);
    if (!nickname.success) {
      this.showError(t('menu.badNickname'));
      this.#nickname.focus();
      return;
    }
    rememberNickname(nickname.data);
    this.#nickname.value = nickname.data;
    if (kind !== 'join') {
      this.onAction({ kind, nickname: nickname.data });
      return;
    }
    const code = normalizeRoomCode(this.#code.value);
    if (code === null) {
      this.showError(t('menu.badCode'));
      this.#code.focus();
      return;
    }
    this.onAction({ kind, nickname: nickname.data, code });
  }
}

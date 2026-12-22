// The save code window: make a code to write down, or type one in to bring a profile to this browser (or, in Discord, to
// every launch). A code is shown once, kept only in this window while it is open, and never stored by the page.
import { SAVE_CODE_MAX_INPUT, normalizeSaveCode, type SaveCodeIssued, type SaveCodeStatus } from '@byzantine-council/shared';
import { intlTag, onLocaleChange, t } from '../i18n/index.js';
import { el, h } from '../ui/dom.js';
import { button } from '../ui/tasks/types.js';
import type { ProfileSummary, SaveCodeMade, SaveCodeUsed } from './api.js';

/** The calls the window needs from the profile API. */
export interface SaveCodeApi {
  saveCodeStatus(): Promise<SaveCodeStatus | null>;
  makeSaveCode(): Promise<SaveCodeMade>;
  useSaveCode(code: string): Promise<SaveCodeUsed>;
  leaveLinkedProfile(): Promise<boolean>;
}

/** What the host lets the window do, and how to start over as the new profile. */
export interface SaveCodeOptions {
  /** False where a switch would not last (a host that signs players in without a way to keep the choice). */
  readonly canSwitch: boolean;
  /** In Discord a code links the player's Discord sign-in to its profile, and there is a way back to their own. */
  readonly discord?: boolean;
  /** Loads the game again as the profile just switched to. */
  readonly reload: () => void;
  /** Wait before reloading, so the welcome line can be read. */
  readonly reloadDelayMs?: number;
  readonly copy?: (text: string) => Promise<void>;
}

/** Whether leaving this profile behind would lose anything the player earned or chose. */
export function hasProgress(p: ProfileSummary): boolean {
  const v = p.progress;
  return v.xp > 0 || p.owned.length > 0 || v.stories.length > 0 || v.chosenTitle !== null || v.frame !== null || p.savings.cold > 0 || p.savings.held > 0 || v.academy.some((a) => a.stars > 0);
}

type Mine = { readonly kind: 'loading' | 'unknown' | 'none' | 'confirmNew' | 'making' } | { readonly kind: 'has'; readonly createdAt: number } | { readonly kind: 'shown'; readonly issued: SaveCodeIssued };

type Use = { readonly kind: 'idle' } | { readonly kind: 'confirm'; readonly code: string } | { readonly kind: 'busy' } | { readonly kind: 'done' };

type Back = 'idle' | 'confirm' | 'busy' | 'done';

function madeOn(ms: number): string {
  return new Intl.DateTimeFormat(intlTag(), { dateStyle: 'long' }).format(ms);
}

function defaultCopy(text: string): Promise<void> {
  return navigator.clipboard.writeText(text);
}

/** The save code dialog. */
export class SaveCodePanel {
  readonly #root = el('savecode', HTMLElement);
  readonly #notice = el('savecode-notice', HTMLParagraphElement);
  readonly #mineBox = el('savecode-mine', HTMLDivElement);
  readonly #useBox = el('savecode-use', HTMLDivElement);
  readonly #mineStatus = h('p', 'savecode-status');
  readonly #useStatus = h('p', 'savecode-status');
  readonly #input = h('input', 'savecode-input');
  #mine: Mine = { kind: 'loading' };
  #use: Use = { kind: 'idle' };
  #back: Back = 'idle';
  #linked = false;
  #signedOut = false;
  #profile: ProfileSummary | null = null;

  constructor(
    private readonly api: SaveCodeApi,
    private readonly options: SaveCodeOptions,
  ) {
    this.#mineStatus.setAttribute('aria-live', 'polite');
    this.#useStatus.setAttribute('aria-live', 'polite');
    this.#input.id = 'savecode-input';
    this.#input.maxLength = SAVE_CODE_MAX_INPUT;
    this.#input.autocomplete = 'off';
    this.#input.spellcheck = false;
    this.#input.setAttribute('autocapitalize', 'characters');
    this.#input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.#submit();
    });
    this.#input.addEventListener('input', () => {
      if (this.#use.kind === 'idle') this.#useStatus.textContent = '';
    });
    el('savecode-close', HTMLButtonElement).addEventListener('click', () => {
      this.close();
    });
    this.#root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close();
    });
    onLocaleChange(() => {
      this.#render();
    });
  }

  /** The profile this browser is on now, to warn before leaving it behind. */
  setProfile(p: ProfileSummary): void {
    this.#profile = p;
  }

  get isOpen(): boolean {
    return !this.#root.hidden;
  }

  /** Opens the window; `signedOut` explains that a newer save code signed this player out and leads with using a code. */
  open(signedOut = false): void {
    this.#mine = { kind: 'loading' };
    this.#use = { kind: 'idle' };
    this.#back = 'idle';
    this.#linked = false;
    this.#signedOut = signedOut;
    this.#input.value = '';
    this.#mineStatus.textContent = '';
    this.#useStatus.textContent = '';
    this.#root.hidden = false;
    this.#render();
    if (signedOut && this.options.canSwitch) this.#input.focus();
    else this.#root.focus();
    void this.#check();
  }

  /** Closes the window and forgets any code shown in it. */
  close(): void {
    this.#root.hidden = true;
    this.#signedOut = false;
    if (this.#mine.kind === 'shown') this.#mine = { kind: 'has', createdAt: this.#mine.issued.createdAt };
    this.#input.value = '';
    this.#mineBox.replaceChildren();
  }

  async #check(): Promise<void> {
    const status = await this.api.saveCodeStatus();
    if (this.#mine.kind !== 'loading') return;
    this.#mine = status === null ? { kind: 'unknown' } : status.createdAt === null ? { kind: 'none' } : { kind: 'has', createdAt: status.createdAt };
    this.#linked = status?.linked === true;
    this.#render();
  }

  async #make(): Promise<void> {
    if (this.#mine.kind === 'making') return;
    const before = this.#mine;
    this.#mine = { kind: 'making' };
    this.#mineStatus.textContent = '';
    this.#render();
    const out = await this.api.makeSaveCode();
    if (out.kind === 'made') {
      this.#mine = { kind: 'shown', issued: out.issued };
    } else {
      this.#mine = before.kind === 'confirmNew' ? { kind: 'loading' } : before;
      this.#mineStatus.textContent = t(out.kind === 'limited' ? 'saveCode.limitedMake' : 'common.failedRetry');
      if (this.#mine.kind === 'loading') void this.#check();
    }
    this.#render();
  }

  #submit(): void {
    if (this.#use.kind === 'busy' || this.#use.kind === 'done') return;
    const bare = normalizeSaveCode(this.#input.value);
    if (bare === null) {
      this.#useStatus.textContent = t('saveCode.badFormat');
      return;
    }
    this.#useStatus.textContent = '';
    if (this.#profile !== null && hasProgress(this.#profile)) {
      this.#use = { kind: 'confirm', code: bare };
      this.#render();
      return;
    }
    void this.#switch(bare);
  }

  async #switch(code: string): Promise<void> {
    this.#use = { kind: 'busy' };
    this.#useStatus.textContent = t('saveCode.using');
    this.#render();
    const out = await this.api.useSaveCode(code);
    if (out.kind === 'switched') {
      this.#use = { kind: 'done' };
      this.#input.value = '';
      this.#useStatus.textContent = t('saveCode.welcome');
      this.#render();
      window.setTimeout(this.options.reload, this.options.reloadDelayMs ?? 1200);
      return;
    }
    this.#use = { kind: 'idle' };
    this.#useStatus.textContent = t(out.kind === 'unknown' ? 'saveCode.unknown' : out.kind === 'limited' ? 'saveCode.limitedUse' : 'common.failedRetry');
    this.#render();
  }

  async #leave(): Promise<void> {
    if (this.#back === 'busy' || this.#back === 'done') return;
    this.#back = 'busy';
    this.#useStatus.textContent = t('saveCode.unlinking');
    this.#render();
    if (await this.api.leaveLinkedProfile()) {
      this.#back = 'done';
      this.#useStatus.textContent = t('saveCode.unlinked');
      this.#render();
      window.setTimeout(this.options.reload, this.options.reloadDelayMs ?? 1200);
      return;
    }
    this.#back = 'confirm';
    this.#useStatus.textContent = t('common.failedRetry');
    this.#render();
  }

  #render(): void {
    if (this.#root.hidden) return;
    this.#notice.hidden = !this.#signedOut;
    this.#notice.textContent = this.#signedOut ? t(this.options.discord === true ? 'saveCode.signedOutDiscord' : 'saveCode.signedOut') : '';
    // A signed-out player came for their code, so the fresh profile's own code waits until next time.
    this.#mineBox.hidden = this.#signedOut && this.options.canSwitch;
    this.#renderMine();
    // While a new code is on screen, only that code is asked about.
    this.#useBox.hidden = this.#mine.kind === 'shown' || !this.options.canSwitch;
    const typing = document.activeElement === this.#input;
    this.#renderUse();
    // Re-rendering moves the input, which would drop the focus of someone typing a code.
    if (typing && !this.#input.disabled) this.#input.focus();
  }

  #renderMine(): void {
    const m = this.#mine;
    const parts: HTMLElement[] = [h('h3', 'savecode-head', t('saveCode.mineTitle'))];
    if (m.kind === 'loading') parts.push(h('p', 'savecode-text', t('saveCode.checking')));
    if (m.kind === 'making') parts.push(h('p', 'savecode-text', t('saveCode.making')));
    if (m.kind === 'unknown') {
      const retry = button(t('saveCode.retry'));
      retry.addEventListener('click', () => {
        this.#mine = { kind: 'loading' };
        this.#render();
        void this.#check();
      });
      parts.push(h('p', 'savecode-text', t('saveCode.checkFailed')), retry);
    }
    if (m.kind === 'none') {
      const make = button(t('saveCode.make'), 'cta');
      make.addEventListener('click', () => void this.#make());
      parts.push(h('p', 'savecode-text', t('saveCode.none')), make);
    }
    if (m.kind === 'has') {
      const again = button(t('saveCode.makeNew'));
      again.addEventListener('click', () => {
        this.#mine = { kind: 'confirmNew' };
        this.#mineStatus.textContent = '';
        this.#render();
      });
      parts.push(h('p', 'savecode-text', t('saveCode.has', { date: madeOn(m.createdAt) })), again);
    }
    if (m.kind === 'confirmNew') {
      const yes = button(t('saveCode.makeNew'), 'cta');
      yes.addEventListener('click', () => void this.#make());
      const no = button(t('saveCode.keepOld'));
      no.addEventListener('click', () => {
        this.#mine = { kind: 'loading' };
        this.#render();
        void this.#check();
      });
      const row = h('div', 'savecode-row');
      row.append(yes, no);
      parts.push(h('p', 'savecode-text savecode-warn', t('saveCode.confirmNewAll')), row);
    }
    if (m.kind === 'shown') parts.push(...this.#shown(m.issued));
    parts.push(this.#mineStatus);
    this.#mineBox.replaceChildren(...parts);
  }

  #shown(issued: SaveCodeIssued): HTMLElement[] {
    const code = h('output', 'savecode-code', issued.code);
    code.setAttribute('aria-label', t('saveCode.codeAria', { code: issued.code.split('').join(' ') }));
    const copy = button(t('saveCode.copy'));
    copy.addEventListener('click', () => {
      const write = this.options.copy ?? defaultCopy;
      write(issued.code).then(
        () => {
          copy.textContent = t('saveCode.copied');
        },
        () => {
          this.#mineStatus.textContent = t('saveCode.copyFailed');
        },
      );
    });
    const codeRow = h('div', 'savecode-row savecode-show');
    codeRow.append(code, copy);
    const warnings = h('ul', 'savecode-warnings');
    for (const key of ['saveCode.warnAnyone', 'saveCode.warnSafe', 'saveCode.warnNobody'] as const) warnings.append(h('li', '', t(key)));
    const done = button(t('saveCode.writtenDown'), 'cta');
    done.addEventListener('click', () => {
      this.#mine = { kind: 'has', createdAt: issued.createdAt };
      this.#mineStatus.textContent = '';
      this.#render();
    });
    return [h('p', 'savecode-text', t('saveCode.shownLead')), codeRow, warnings, done];
  }

  #renderUse(): void {
    const parts: HTMLElement[] = [h('h3', 'savecode-head', t('saveCode.useTitle'))];
    const u = this.#use;
    const label = h('label', 'savecode-text', t('saveCode.useLabel'));
    label.htmlFor = this.#input.id;
    this.#input.placeholder = t('saveCode.placeholder');
    this.#input.disabled = u.kind !== 'idle';
    parts.push(label);
    if (u.kind === 'confirm') {
      const p = this.#profile;
      const sats = p === null ? 0 : p.balance + p.savings.cold + p.savings.held;
      const yes = button(t('saveCode.switch'), 'cta');
      yes.addEventListener('click', () => void this.#switch(u.code));
      const no = button(t('saveCode.cancel'));
      no.addEventListener('click', () => {
        this.#use = { kind: 'idle' };
        this.#render();
        this.#input.focus();
      });
      const row = h('div', 'savecode-row');
      row.append(yes, no);
      const confirm = this.options.discord === true ? 'saveCode.confirmSwitchDiscord' : 'saveCode.confirmSwitch';
      parts.push(this.#input, h('p', 'savecode-text savecode-warn', t(confirm, { rank: String(p?.progress.rank ?? 1), sats })), row);
    } else {
      const go = button(t('saveCode.use'), 'cta');
      go.disabled = u.kind !== 'idle';
      go.addEventListener('click', () => {
        this.#submit();
      });
      const row = h('div', 'savecode-row savecode-enter');
      row.append(this.#input, go);
      parts.push(row);
    }
    if (this.options.discord === true && this.#linked) parts.push(this.#backBox());
    parts.push(this.#useStatus);
    this.#useBox.replaceChildren(...parts);
  }

  // Discord, while a code's profile is open: the way back to the player's own Discord profile.
  #backBox(): HTMLElement {
    const box = h('div', 'savecode-back');
    if (this.#back === 'confirm') {
      const yes = button(t('saveCode.unlink'), 'cta');
      yes.addEventListener('click', () => void this.#leave());
      const no = button(t('saveCode.cancel'));
      no.addEventListener('click', () => {
        this.#back = 'idle';
        this.#useStatus.textContent = '';
        this.#render();
      });
      const row = h('div', 'savecode-row');
      row.append(yes, no);
      box.append(h('p', 'savecode-text savecode-warn', t('saveCode.confirmUnlink')), row);
      return box;
    }
    const back = button(t('saveCode.unlink'));
    back.disabled = this.#back !== 'idle';
    back.addEventListener('click', () => {
      this.#back = 'confirm';
      this.#useStatus.textContent = '';
      this.#render();
    });
    box.append(h('p', 'savecode-text', t('saveCode.linked')), back);
    return box;
  }
}

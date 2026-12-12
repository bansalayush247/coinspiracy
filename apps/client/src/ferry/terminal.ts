// The ferry terminal's departures board: every island the ferry sails to from here, which are boarding and which are
// still locked, and a button that sails to the one picked.
import { ISLANDS } from '@byzantine-council/shared/progression';
import { audio } from '../audio/engine.js';
import { t, type PlainKey } from '../i18n/index.js';
import { PORT_COLORS, PORT_NAMES, isTown, type Departure, type FerryPort } from './routes.js';

const CONCEPTS: Readonly<Partial<Record<FerryPort, PlainKey>>> = {
  mint: 'island.concept.mint',
  signing: 'island.concept.signing',
  council: 'island.concept.council',
  watchtower: 'island.concept.watchtower',
  reef: 'island.concept.reef',
};

/** What the board needs to open: where it stands, its departures, and the guardian's progress for the lock notes. */
export interface TerminalVisit {
  readonly from: FerryPort;
  readonly departures: readonly Departure[];
  readonly rank: number;
  readonly stars: number;
}

const color = (port: FerryPort): string => `#${PORT_COLORS[port].toString(16).padStart(6, '0')}`;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== '') node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** The departures board dialog, built once and reopened at every ferry stop. */
export class FerryTerminal {
  readonly #root = h('section', 'panel modal ferry-terminal');
  readonly #where = h('p', 'eyebrow');
  readonly #board = h('ol', 'ft-board');
  readonly #detail = h('div', 'ft-detail');
  #visit: TerminalVisit | null = null;
  #selected: FerryPort | null = null;
  #returnFocus: HTMLElement | null = null;
  /** Called with the port picked when the guardian sails. */
  onSail: (to: FerryPort) => void = () => undefined;
  /** Called once the board closes, whether by sailing or not. */
  onClosed: () => void = () => undefined;

  constructor(host: HTMLElement | null = document.getElementById('ui')) {
    const root = this.#root;
    root.id = 'ferry-terminal';
    root.hidden = true;
    root.tabIndex = -1;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'ferry-terminal-title');
    const head = h('header', 'modal-head');
    const titles = h('div', 'modal-titles');
    const title = h('h2', '');
    title.id = 'ferry-terminal-title';
    titles.append(this.#where, title);
    const close = h('button', 'modal-close');
    close.type = 'button';
    close.addEventListener('click', () => {
      this.close();
    });
    head.append(titles, close);
    this.#board.setAttribute('role', 'listbox');
    const body = h('div', 'ft-body');
    body.append(this.#board, this.#detail);
    const keys = h('p', 'ft-keys');
    root.append(head, body, keys);
    host?.append(root);
    this.#relabel = () => {
      title.textContent = t('ferry.departures');
      close.textContent = t('common.close');
      keys.textContent = t('ferry.keys');
      this.#board.setAttribute('aria-label', t('ferry.departures'));
    };
    window.addEventListener('keydown', this.#onKey, true);
  }

  readonly #relabel: () => void;

  /** Whether the board is showing. */
  get isOpen(): boolean {
    return !this.#root.hidden;
  }

  /** Opens the board for a stop, with the first departure that is boarding picked. */
  open(visit: TerminalVisit): void {
    this.#visit = visit;
    this.#selected = (visit.departures.find((d) => d.open) ?? visit.departures[0])?.to ?? null;
    this.#returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.#relabel();
    this.#where.textContent = t('ferry.terminalAt', { name: PORT_NAMES[visit.from] });
    this.#root.hidden = false;
    this.#render();
    this.#focusSelected();
  }

  /** Refreshes an open board, as when fresh progress arrives, keeping the pick where it still stands. */
  refresh(visit: TerminalVisit): void {
    if (this.#root.hidden || this.#visit?.from !== visit.from) return;
    const focused = this.#board.contains(document.activeElement);
    this.#visit = visit;
    if (!visit.departures.some((d) => d.to === this.#selected)) this.#selected = visit.departures.find((d) => d.open)?.to ?? null;
    this.#render();
    if (focused) this.#focusSelected();
  }

  /** Closes the board without sailing. */
  close(): void {
    if (this.#root.hidden) return;
    this.#root.hidden = true;
    this.#visit = null;
    this.#returnFocus?.focus({ preventScroll: true });
    this.#returnFocus = null;
    this.onClosed();
  }

  #render(): void {
    const visit = this.#visit;
    if (visit === null) return;
    this.#board.replaceChildren(
      ...visit.departures.map((d) => {
        const item = h('li', '');
        const row = h('button', `ft-row${d.open ? '' : ' locked'}`);
        row.type = 'button';
        row.dataset['port'] = d.to;
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', String(d.to === this.#selected));
        row.tabIndex = d.to === this.#selected ? 0 : -1;
        row.style.setProperty('--port', color(d.to));
        const name = h('span', 'ft-name');
        name.append(h('b', '', PORT_NAMES[d.to]), h('small', '', t(d.town ? 'ferry.town' : 'ferry.explore')));
        const status = h('span', `ft-status${d.open ? ' boarding' : ''}`, d.open ? t('ferry.boarding') : t('ferry.needs', { rank: String(d.rank), stars: String(d.stars) }));
        row.append(h('span', 'ft-isle'), name, status);
        row.addEventListener('click', () => {
          this.#pick(d.to);
        });
        row.addEventListener('dblclick', () => {
          this.#sail();
        });
        item.append(row);
        return item;
      }),
    );
    this.#renderDetail();
  }

  #renderDetail(): void {
    const visit = this.#visit;
    const d = visit?.departures.find((x) => x.to === this.#selected);
    if (visit === null || d === undefined) {
      this.#detail.replaceChildren();
      return;
    }
    const island = ISLANDS.find((i) => i.id === d.to);
    const concept = CONCEPTS[d.to];
    const route = h('div', 'ft-route');
    route.setAttribute('aria-hidden', 'true');
    route.style.setProperty('--from', color(visit.from));
    route.style.setProperty('--to', color(d.to));
    route.append(h('span', '', PORT_NAMES[visit.from]), h('i', ''), h('span', '', PORT_NAMES[d.to]));
    const parts: HTMLElement[] = [route, h('b', 'ft-title', PORT_NAMES[d.to])];
    parts.push(h('span', 'concept', concept !== undefined ? t(concept) : t(d.town ? 'ferry.town' : 'ferry.explore')));
    const about = d.to === 'city' ? t('ferry.aboutCity') : island?.about;
    if (about !== undefined) parts.push(h('p', 'ft-about', about));
    if (!d.open) {
      parts.push(h('p', 'tag left', t('world.opensAt', { rank: String(d.rank), stars: String(d.stars), myRank: String(visit.rank), myStars: String(visit.stars) })));
    }
    const sail = h('button', 'cta ft-sail', d.open ? t('ferry.sailTo', { name: PORT_NAMES[d.to] }) : t('ferry.closed'));
    sail.type = 'button';
    sail.disabled = !d.open;
    sail.addEventListener('click', () => {
      this.#sail();
    });
    parts.push(sail);
    this.#detail.replaceChildren(...parts);
    this.#detail.style.setProperty('--port', color(d.to));
    this.#detail.classList.toggle('town', isTown(d.to));
  }

  #pick(to: FerryPort): void {
    if (to === this.#selected) return;
    this.#selected = to;
    audio.play('click');
    for (const row of this.#board.querySelectorAll<HTMLButtonElement>('.ft-row')) {
      const on = row.dataset['port'] === to;
      row.setAttribute('aria-selected', String(on));
      row.tabIndex = on ? 0 : -1;
    }
    this.#renderDetail();
  }

  #sail(): void {
    const d = this.#visit?.departures.find((x) => x.to === this.#selected);
    if (d === undefined) return;
    if (!d.open) {
      audio.play('refuse');
      return;
    }
    this.#root.hidden = true;
    this.#visit = null;
    this.#returnFocus = null;
    this.onClosed();
    this.onSail(d.to);
  }

  #focusSelected(): void {
    this.#board.querySelector<HTMLButtonElement>('.ft-row[aria-selected="true"]')?.focus({ preventScroll: true });
  }

  #move(step: number): void {
    const list = this.#visit?.departures ?? [];
    const at = list.findIndex((d) => d.to === this.#selected);
    const next = list[(at + step + list.length) % list.length];
    if (next === undefined) return;
    this.#pick(next.to);
    this.#focusSelected();
  }

  // While the board is open it takes the keyboard, so nothing walks, jumps or emotes behind it.
  readonly #onKey = (e: KeyboardEvent): void => {
    if (this.#root.hidden) return;
    if (e.key === 'Tab') {
      this.#trapTab(e);
      return;
    }
    e.stopImmediatePropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      this.close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.code === 'KeyS') {
      e.preventDefault();
      this.#move(1);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.code === 'KeyW') {
      e.preventDefault();
      this.#move(-1);
    } else if (e.key === 'Enter' && !e.repeat) {
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target?.classList.contains('modal-close') === true) return;
      e.preventDefault();
      this.#sail();
    }
  };

  #trapTab(e: KeyboardEvent): void {
    const focusable = [...this.#root.querySelectorAll<HTMLElement>('button:not(:disabled)')].filter((b) => b.tabIndex >= 0);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (first === undefined || last === undefined) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
}

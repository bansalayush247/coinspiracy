// The wardrobe: pick your skin tone, and wear the hats, eyewear, robes, hairstyles and boards you own. A change shows on
// your guardian at once, both as the street sees them up close and as they are drawn from above, while it is saved to your profile.
import { DEFAULT_OWNED, SKIN_TONES, getItem, type CosmeticSlot, type Look } from '@byzantine-council/shared/economy';
import { TONES, complexionOf, numberOf } from '../drive/complexion.js';
import type { Focus, Likeness, Sitter } from '../drive/likeness.js';
import { cssColor } from '../game/palette.js';
import { lookWear, robeColors } from '../game/wear.js';
import { el, h } from '../ui/dom.js';
import { prefersCalm } from '../ui/motion.js';
import { t, type PlainKey } from '../i18n/index.js';
import { guardianPortrait } from './portrait.js';
import type { ProfileSummary } from './api.js';

const SLOTS: readonly { slot: CosmeticSlot; label: PlainKey; optional: boolean }[] = [
  { slot: 'hat', label: 'wardrobe.hats', optional: true },
  { slot: 'shades', label: 'wardrobe.eyewear', optional: true },
  { slot: 'outfit', label: 'wardrobe.robes', optional: false },
  { slot: 'hair', label: 'wardrobe.hair', optional: false },
  { slot: 'dye', label: 'wardrobe.dye', optional: false },
  { slot: 'beard', label: 'wardrobe.beard', optional: true },
  { slot: 'board', label: 'wardrobe.board', optional: true },
];

// The part of the guardian that is looked at once something for it has been picked.
const SHOWN_BY: Readonly<Record<CosmeticSlot | 'skin', Focus>> = { skin: 'face', hat: 'bust', shades: 'face', hair: 'face', dye: 'face', beard: 'face', outfit: 'whole', board: 'whole' };
// How far dragging across the picture turns the guardian, in radians to a pixel.
const DRAG_TURNS = 0.012;

/** The look with another skin tone, counted from 1; null goes back to the one that comes with the player's name. */
export function withSkin(look: Look, tone: number | null): Look {
  const next: { -readonly [K in keyof Look]: Look[K] } = { ...look };
  if (tone === null) delete next.skin;
  else next.skin = tone;
  return next;
}

/** The guardian as the wardrobe's picture shows them: in a seat's colours, with the face that goes with their name. */
export function sitterOf(look: Look, seat: number, name: string): Sitter {
  const wear = lookWear(look);
  return { look: { robe: robeColors(seat, wear), wear, costume: null }, self: name };
}

export class Wardrobe {
  readonly #root = el('wardrobe', HTMLElement);
  readonly #body = el('wardrobe-body', HTMLDivElement);
  readonly #preview = h('div', 'wardrobe-preview');
  readonly #slots = h('div', 'wardrobe-slots');
  #profile: ProfileSummary | null = null;
  // The look just picked, shown while it is being saved.
  #pending: Look | null = null;
  #likeness: Likeness | null = null;
  /** Saves a look; resolves false if it was not saved, and the wardrobe goes back to the saved look. */
  onWear: (look: Look) => Promise<boolean> = () => Promise.resolve(false);
  /** The colour seat to show the guardian in. */
  seat = 0;
  /** The name the guardian goes by, which their face is told by. */
  name: () => string = () => '';
  onClosed: () => void = () => undefined;

  get isOpen(): boolean {
    return !this.#root.hidden;
  }

  constructor() {
    el('wardrobe-close', HTMLButtonElement).addEventListener('click', () => {
      this.close();
    });
    this.#root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close();
    });
    this.#preview.addEventListener('pointerdown', (e) => {
      if (this.#likeness !== null) this.#preview.setPointerCapture(e.pointerId);
    });
    this.#preview.addEventListener('pointermove', (e) => {
      if (this.#preview.hasPointerCapture(e.pointerId)) this.#likeness?.turn(e.movementX * DRAG_TURNS);
    });
  }

  setProfile(p: ProfileSummary): void {
    this.#profile = p;
    if (!this.#root.hidden) this.#render();
  }

  open(): void {
    this.#root.hidden = false;
    this.#render();
    this.#root.focus();
    void this.#sit();
  }

  close(): void {
    if (this.#root.hidden) return;
    this.#root.hidden = true;
    this.#leave();
    this.onClosed();
  }

  get #look(): Look | null {
    return this.#pending ?? this.#profile?.look ?? null;
  }

  // Shows the guardian as the street sees them. Until they are there, and where they cannot be, the drawing is all there is.
  async #sit(): Promise<void> {
    const { Likeness: Live } = await import('../drive/likeness.js').catch(() => ({ Likeness: null }));
    const look = this.#look;
    if (Live === null || look === null || !this.isOpen || this.#likeness !== null) return;
    const canvas = h('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    this.#preview.prepend(canvas);
    this.#likeness = Live.open(canvas, sitterOf(look, this.seat, this.name()), prefersCalm());
    if (this.#likeness === null) canvas.remove();
    else this.#likeness.onReady = () => { this.#preview.classList.add('live'); };
  }

  #leave(): void {
    this.#likeness?.close();
    this.#likeness = null;
    this.#preview.classList.remove('live');
    this.#preview.querySelector('canvas')?.remove();
  }

  #render(): void {
    const p = this.#profile;
    if (p === null) {
      this.#body.replaceChildren(h('p', 'hint', t('wardrobe.loading')));
      return;
    }
    const owned = new Set<string>([...p.owned, ...DEFAULT_OWNED]);
    const look = this.#pending ?? p.look;
    this.#preview.querySelector('.portrait')?.remove();
    this.#preview.append(guardianPortrait(this.seat, lookWear(look)));
    this.#likeness?.show(sitterOf(look, this.seat, this.name()));
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement.dataset['pick'] : undefined;
    const sections = [this.#skin(look)];
    for (const { slot, label, optional } of SLOTS) {
      const section = h('section', 'wardrobe-slot');
      section.append(h('h3', '', t(label)));
      const row = h('div', 'wardrobe-items');
      const ids = [...owned].filter((id) => id.startsWith(`${slot}:`)).sort();
      const current = look[slot];
      if (optional) row.append(this.#chip(null, current === null, slot));
      for (const id of ids) row.append(this.#chip(id, current === id, slot));
      if (ids.length === 0) row.append(h('span', 'hint', t('wardrobe.none')));
      section.append(row);
      sections.push(section);
    }
    // The list and the picture stay where they are, so picking neither scrolls the one back nor starts the other anew.
    this.#slots.replaceChildren(...sections);
    if (this.#slots.parentElement !== this.#body) this.#body.replaceChildren(this.#preview, this.#slots);
    if (focused !== undefined) [...this.#slots.querySelectorAll('button')].find((b) => b.dataset['pick'] === focused)?.focus();
  }

  // The tone that comes with the player's name, or any of the others.
  #skin(look: Look): HTMLElement {
    const section = h('section', 'wardrobe-skin');
    section.append(h('h3', '', t('wardrobe.skin')));
    const row = h('div', 'wardrobe-items');
    const button = (tone: number | null, kind: string, color: number, label: string): HTMLButtonElement => {
      const worn = (look.skin ?? null) === tone;
      const b = h('button', `${kind}${worn ? ' worn' : ''}`);
      b.type = 'button';
      b.dataset['pick'] = `skin ${String(tone)}`;
      b.setAttribute('aria-pressed', String(worn));
      const swatch = h('span', 'swatch');
      swatch.style.background = cssColor(color);
      b.append(swatch);
      if (tone === null) b.append(h('span', '', label));
      else b.setAttribute('aria-label', label);
      b.addEventListener('click', () => {
        const now = this.#look;
        if (now !== null && !worn) this.#wear(withSkin(now, tone), 'skin');
      });
      return b;
    };
    row.append(button(null, 'wardrobe-chip', complexionOf(numberOf(this.name())).skin, t('wardrobe.skinOwn')));
    TONES.slice(0, SKIN_TONES).forEach(({ skin }, i) => {
      row.append(button(i + 1, 'wardrobe-tone', skin, t('wardrobe.skinTone', { number: i + 1, total: SKIN_TONES })));
    });
    section.append(row);
    return section;
  }

  #chip(id: string | null, worn: boolean, slot: CosmeticSlot): HTMLButtonElement {
    const item = id === null ? undefined : getItem(id);
    const b = h('button', `wardrobe-chip${worn ? ' worn' : ''}`);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(worn));
    const swatch = h('span', 'swatch');
    if (item !== undefined) swatch.style.background = item.hints.swatch;
    else swatch.classList.add('none');
    b.append(swatch, h('span', '', item?.name ?? t('wardrobe.nothing')));
    b.dataset['pick'] = `${slot} ${String(id)}`;
    b.addEventListener('click', () => {
      const now = this.#look;
      if (now !== null && !worn) this.#wear({ ...now, [slot]: id }, slot);
    });
    return b;
  }

  // Shows a look at once, and saves it.
  #wear(next: Look, picked: CosmeticSlot | 'skin'): void {
    this.#pending = next;
    this.#likeness?.focus(SHOWN_BY[picked]);
    this.#render();
    void this.onWear(next).then(() => {
      if (this.#pending !== next) return;
      this.#pending = null;
      if (!this.#root.hidden) this.#render();
    });
  }
}

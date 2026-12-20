// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import page from '../index.html?raw';
import { setLocale } from '../src/i18n/index.js';
import { PickPanel } from '../src/ui/pickPanel.js';

const at = (id: string): HTMLElement => {
  const node = document.getElementById(id);
  if (node === null) throw new Error(`no #${id}`);
  return node;
};

beforeEach(() => {
  const doc = new DOMParser().parseFromString(page, 'text/html');
  for (const script of doc.querySelectorAll('script')) script.remove();
  document.body.replaceChildren(...Array.from(doc.body.childNodes, (n) => document.importNode(n, true)));
});
afterEach(() => {
  setLocale('en');
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.replaceChildren();
});

async function openBook(panel: PickPanel): Promise<void> {
  await panel.openShelf(['charter']);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  document.querySelector<HTMLButtonElement>('#pick-list .pick-option')?.click();
}

describe('the pick window', () => {
  it('lists choices and does what is picked', () => {
    const panel = new PickPanel();
    const tea = vi.fn();
    const closed = vi.fn();
    panel.onClosed = closed;
    panel.choose('Kitchen', '', [{ label: 'A cup of tea', color: '#fff', pick: tea }]);
    expect(panel.isOpen).toBe(true);
    expect(at('pick-hint').hidden).toBe(true);
    document.querySelector<HTMLButtonElement>('#pick-list .pick-option')?.click();
    expect(tea).toHaveBeenCalledTimes(1);
    at('pick-close').click();
    panel.close();
    expect(panel.isOpen).toBe(false);
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('turns the page just left away off the new one, and clears it up afterwards', async () => {
    const panel = new PickPanel();
    await openBook(panel);
    const first = at('pick-page').textContent;
    at('pick-next').click();
    const leaf = document.querySelector('.pick-leaf');
    expect(leaf?.textContent).toBe(first);
    expect(leaf?.classList.contains('away')).toBe(true);
    expect(leaf?.getAttribute('aria-hidden')).toBe('true');
    expect(at('pick-page').textContent).not.toBe(first);
    at('pick-prev').click();
    expect(document.querySelectorAll('.pick-leaf')).toHaveLength(1);
    expect(document.querySelector('.pick-leaf')?.classList.contains('under')).toBe(true);
    expect(at('pick-page').classList.contains('back-over')).toBe(true);
    expect(at('pick-page').textContent).toBe(first);
    vi.advanceTimersByTime(2_000);
    expect(document.querySelector('.pick-leaf')).toBeNull();
    expect(at('pick-page').classList.contains('back-over')).toBe(false);
  });

  it('just changes the page for a player who asked for less movement', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const panel = new PickPanel();
    await openBook(panel);
    const first = at('pick-page').textContent;
    at('pick-next').click();
    expect(at('pick-page').textContent).not.toBe(first);
    expect(document.querySelector('.pick-leaf')).toBeNull();
  });

  it('formats verse lines, shows page dots, marks finished books read, and styles notice cards', async () => {
    localStorage.clear();
    const panel = new PickPanel();
    await panel.openShelf(['gullSongs']);
    document.querySelector<HTMLButtonElement>('#pick-list .pick-option')?.click();
    expect(document.querySelectorAll('#pick-page .pick-verse').length).toBeGreaterThanOrEqual(4);
    const dots = document.querySelectorAll('#pick-dots .pick-dot');
    expect(dots).toHaveLength(5);
    (dots[dots.length - 1] as HTMLButtonElement).click();
    at('pick-shelf').click();
    await Promise.resolve();
    expect(document.querySelector('#pick-list .pick-badge')?.textContent).toBe('Read');

    await panel.openBoard('City Hall', ['lostAndFound'], () => undefined);
    expect(document.querySelector('#pick-list .pick-option.is-quest')).not.toBeNull();
    const noteBtn = document.querySelector<HTMLButtonElement>('#pick-list .pick-option.is-note');
    expect(noteBtn).not.toBeNull();
    noteBtn?.click();
    expect(at('pick-paper').classList.contains('is-note')).toBe(true);
    expect(at('pick-dots').hidden).toBe(true);
    expect(document.querySelector('#pick-page .pick-lead')).toBeNull();
  });

  it('heads a chapter with its name, and leaves a primer’s first sentence as prose', async () => {
    const panel = new PickPanel();
    await panel.openShelf(['nightFerry', 'generals']);
    document.querySelector<HTMLButtonElement>('#pick-list .pick-option')?.click();
    expect(document.querySelector('#pick-page .pick-lead')?.textContent).toBe('Chapter One.');
    at('pick-shelf').click();
    await Promise.resolve();
    document.querySelectorAll<HTMLButtonElement>('#pick-list .pick-option')[1]?.click();
    expect(document.querySelector('#pick-page .pick-lead')).toBeNull();
    expect(at('pick-page').textContent).toContain('Picture a ring of generals');
  });
});

// @vitest-environment happy-dom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import page from '../index.html?raw';
import { openMintSavings, type Money } from '../src/city/savingsDesk.js';
import { LOCALES, setLocale } from '../src/i18n/index.js';
import { pickPanel } from '../src/ui/pickPanel.js';

const money = (over: Partial<Money['savings']> = {}, balance = 500): Money => ({ balance, savings: { cold: 0, held: 0, cap: 5_000, hardware: false, ...over } });
const choices = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>('#pick-list .pick-option')];
const words = (): string[] => choices().map((b) => b.textContent);

beforeAll(() => {
  const doc = new DOMParser().parseFromString(page, 'text/html');
  for (const script of doc.querySelectorAll('script')) script.remove();
  document.body.replaceChildren(...Array.from(doc.body.childNodes, (n) => document.importNode(n, true)));
});
afterAll(() => {
  setLocale('en');
  document.body.replaceChildren();
});

describe('the Mint counter', () => {
  it('offers to vault the pocket first, and hands it in once its window has closed', () => {
    const vault = vi.fn(() => { expect(pickPanel().isOpen).toBe(false); });
    const send = vi.fn();
    openMintSavings(money({ held: 300 }), send, { coins: 40, vault });
    expect(words()[0]).toBe('Vault my pocket · 40');
    expect(words()).toHaveLength(3);
    choices()[0]?.click();
    expect(vault).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
  });

  it('still pays out what it holds with coins in the pocket, as when the day’s vaulting is used up', () => {
    const vault = vi.fn();
    const send = vi.fn();
    openMintSavings(money({ held: 300, hardware: true }), send, { coins: 40, vault });
    choices()[1]?.click();
    choices()[2]?.click();
    expect(send.mock.calls).toEqual([['collect'], ['withdraw']]);
    expect(vault).not.toHaveBeenCalled();
    pickPanel().close();
  });

  it('says nothing of the vault to someone with an empty pocket', () => {
    openMintSavings(money({ held: 300 }), vi.fn(), { coins: 0, vault: vi.fn() });
    expect(words().some((w) => w.includes('Vault'))).toBe(false);
    pickPanel().close();
  });

  it('names the pocket and its coins in every language', () => {
    for (const locale of LOCALES) {
      setLocale(locale);
      openMintSavings(money(), vi.fn(), { coins: 75, vault: vi.fn() });
      expect(words()[0], locale).toMatch(/^.{4,} · 75$/u);
    }
    pickPanel().close();
  });
});

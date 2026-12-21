// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VAULT_DAILY_LIMIT } from '@byzantine-council/shared/city';
import page from '../index.html?raw';
import { LeaveWarning, guardTab, pocketAdvice, rememberVaulted, vaultedToday, type LeaveChoice } from '../src/city/leaveWarning.js';

const at = (id: string): HTMLElement => {
  const node = document.getElementById(id);
  if (node === null) throw new Error(`no #${id}`);
  return node;
};

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 20, 15);

beforeEach(() => {
  const doc = new DOMParser().parseFromString(page, 'text/html');
  for (const script of doc.querySelectorAll('script')) script.remove();
  document.body.replaceChildren(...Array.from(doc.body.childNodes, (n) => document.importNode(n, true)));
  localStorage.clear();
});
afterEach(() => {
  guardTab(false);
  localStorage.clear();
  document.body.replaceChildren();
});

describe('what to say before leaving the city', () => {
  it('says nothing about an empty pocket', () => {
    expect(pocketAdvice(0, true, 0)).toEqual({ kind: 'none' });
    expect(pocketAdvice(-5, true, 0)).toEqual({ kind: 'none' });
    expect(pocketAdvice(Number.NaN, false, 0)).toEqual({ kind: 'none' });
  });

  it('offers the vault when it can take the coins', () => {
    expect(pocketAdvice(40, true, 0)).toEqual({ kind: 'vault', coins: 40, takes: 40 });
    expect(pocketAdvice(50, true, VAULT_DAILY_LIMIT - 20)).toEqual({ kind: 'vault', coins: 50, takes: 20 });
  });

  it('does not offer the vault without a profile or with today’s allowance used up', () => {
    expect(pocketAdvice(40, false, 0)).toEqual({ kind: 'noProfile', coins: 40 });
    expect(pocketAdvice(40, true, VAULT_DAILY_LIMIT)).toEqual({ kind: 'full', coins: 40 });
    expect(pocketAdvice(40, true, VAULT_DAILY_LIMIT + 10)).toEqual({ kind: 'full', coins: 40 });
  });
});

describe('what the vault took today', () => {
  it('remembers it for the same UTC day only', () => {
    rememberVaulted(120, NOW);
    expect(vaultedToday(NOW)).toBe(120);
    expect(vaultedToday(NOW + DAY)).toBe(0);
  });

  it('reads anything odd as nothing taken, and never more than the limit', () => {
    localStorage.setItem('bc.vaultedToday', '{nope');
    expect(vaultedToday(NOW)).toBe(0);
    localStorage.setItem('bc.vaultedToday', JSON.stringify({ day: Math.floor(NOW / DAY), today: 'lots' }));
    expect(vaultedToday(NOW)).toBe(0);
    rememberVaulted(VAULT_DAILY_LIMIT * 5, NOW);
    expect(vaultedToday(NOW)).toBe(VAULT_DAILY_LIMIT);
  });
});

describe('the browser’s own check before closing the tab', () => {
  const closing = (): boolean => {
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  };

  it('asks only while switched on', () => {
    expect(closing()).toBe(false);
    guardTab(true);
    guardTab(true);
    expect(closing()).toBe(true);
    guardTab(false);
    expect(closing()).toBe(false);
  });
});

describe('the warning window', () => {
  it('shows the coins and offers the vault, leaving or staying', () => {
    const warning = new LeaveWarning();
    const answer = vi.fn<(choice: LeaveChoice) => void>();
    warning.open({ kind: 'vault', coins: 150, takes: 150 }, answer);
    expect(warning.isOpen).toBe(true);
    expect(at('pocket-warn-amount').textContent).toBe('150');
    expect(at('pocket-warn-text').textContent).toBe('You have 150 coins in your pocket. They’re lost when you leave the city, unless you vault them at the Mint first.');
    expect(at('pocket-warn-note').hidden).toBe(true);
    expect(at('pocket-warn-vault').hidden).toBe(false);
    expect(document.activeElement).toBe(at('pocket-warn-vault'));
    at('pocket-warn-leave').click();
    expect(answer).toHaveBeenCalledExactlyOnceWith('leave');
    expect(warning.isOpen).toBe(false);
  });

  it('says how much the vault can still take today', () => {
    const warning = new LeaveWarning();
    const answer = vi.fn<(choice: LeaveChoice) => void>();
    warning.open({ kind: 'vault', coins: 80, takes: 30 }, answer);
    expect(at('pocket-warn-note').hidden).toBe(false);
    expect(at('pocket-warn-note').textContent).toBe('Today the vault can still take 30 of them. The rest are lost.');
    at('pocket-warn-vault').click();
    expect(answer).toHaveBeenCalledExactlyOnceWith('vault');
  });

  it('offers only leaving or staying when the vault can’t help', () => {
    const warning = new LeaveWarning();
    const answer = vi.fn<(choice: LeaveChoice) => void>();
    warning.open({ kind: 'noProfile', coins: 1 }, answer);
    expect(at('pocket-warn-vault').hidden).toBe(true);
    expect(at('pocket-warn-text').textContent).toContain('You have 1 coin in your pocket. It’s lost');
    expect(document.activeElement).toBe(at('pocket-warn-stay'));
    warning.open({ kind: 'full', coins: 9 }, answer);
    expect(answer).toHaveBeenCalledExactlyOnceWith('stay');
    expect(at('pocket-warn-text').textContent).toContain('the vault has taken all it can for today');
    at('pocket-warn').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(answer).toHaveBeenCalledTimes(2);
    expect(answer).toHaveBeenLastCalledWith('stay');
    expect(warning.isOpen).toBe(false);
  });

  it('answers once, as staying, when closed from outside', () => {
    const warning = new LeaveWarning();
    const answer = vi.fn<(choice: LeaveChoice) => void>();
    warning.open({ kind: 'vault', coins: 5, takes: 5 }, answer);
    warning.close();
    warning.close();
    at('pocket-warn-leave').click();
    expect(answer).toHaveBeenCalledExactlyOnceWith('stay');
  });
});

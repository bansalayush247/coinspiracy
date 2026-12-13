// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RollingNumber, replay } from '../src/ui/motion.js';

const words = (n: number): string => `${String(n)} sats`;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('a number that changes', () => {
  it('is simply written the first time, then counts to each new value', () => {
    const node = document.createElement('b');
    const rolling = new RollingNumber(node);
    rolling.show(500, words);
    expect(node.textContent).toBe('500 sats');
    rolling.show(300, words);
    vi.advanceTimersByTime(120);
    const partway = Number.parseInt(node.textContent, 10);
    expect(partway).toBeLessThan(500);
    expect(partway).toBeGreaterThan(300);
    expect(node.classList.contains('went-down')).toBe(true);
    vi.advanceTimersByTime(2_000);
    expect(node.textContent).toBe('300 sats');
    rolling.show(420, words);
    expect(node.classList.contains('went-up')).toBe(true);
    expect(node.classList.contains('went-down')).toBe(false);
    vi.advanceTimersByTime(2_000);
    expect(node.textContent).toBe('420 sats');
  });

  it('turns to a newer value on the way, and does not start over for the same one', () => {
    const node = document.createElement('b');
    const rolling = new RollingNumber(node);
    rolling.show(0, words);
    rolling.show(1_000, words);
    vi.advanceTimersByTime(300);
    const partway = Number.parseInt(node.textContent, 10);
    rolling.show(1_000, words);
    expect(Number.parseInt(node.textContent, 10)).toBe(partway);
    rolling.show(50, words);
    vi.advanceTimersByTime(2_000);
    expect(node.textContent).toBe('50 sats');
  });

  it('is written at once after it was forgotten, or for a player who asked for less movement', () => {
    const node = document.createElement('b');
    const rolling = new RollingNumber(node);
    rolling.show(10, words);
    rolling.show(900, words);
    rolling.forget();
    vi.advanceTimersByTime(2_000);
    rolling.show(20, words);
    expect(node.textContent).toBe('20 sats');
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    rolling.show(800, words);
    expect(node.textContent).toBe('800 sats');
    expect(node.classList.contains('went-up')).toBe(false);
  });

  it('plays a class from its start even when it is already there', () => {
    const node = document.createElement('b');
    node.className = 'glow';
    replay(node, 'glow');
    expect(node.className).toBe('glow');
  });
});

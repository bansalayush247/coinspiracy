// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import page from '../index.html?raw';
import { setLocale } from '../src/i18n/index.js';
import { PickPanel } from '../src/ui/pickPanel.js';

function loadPage(): void {
  const doc = new DOMParser().parseFromString(page, 'text/html');
  for (const script of doc.querySelectorAll('script')) script.remove();
  document.body.replaceChildren(...Array.from(doc.body.childNodes, (n) => document.importNode(n, true)));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => window.setTimeout(() => {
    cb(performance.now());
  }, 50));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    window.clearTimeout(id);
  });
});

afterEach(() => {
  setLocale('en');
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('PickPanel activities', () => {
  it('runs cooking stages automatically and localizes prompts without requiring clicks', () => {
    loadPage();
    setLocale('es');
    const panel = new PickPanel();
    const done = vi.fn();
    panel.openCooking('Una taza de té', 'cook.tea', done);

    const stage = document.getElementById('pick-cook-stage');
    const step = document.getElementById('pick-cook-step');
    expect(stage?.dataset['activity']).toBe('tea');
    expect(stage?.dataset['phase']).toBe('0');
    expect(step?.textContent).toContain('Hierve agua fresca');
    expect(document.getElementById('pick-cook-act')?.textContent).toBe('Terminar ahora');

    vi.advanceTimersByTime(1600);
    expect(stage?.dataset['phase']).toBe('1');
    expect(step?.textContent).toContain('Infusiona las hojas');

    vi.advanceTimersByTime(3000);
    expect(done).toHaveBeenCalledTimes(1);
    expect(panel.isOpen).toBe(false);
  });

  it('lights candles progressively, responds to stage taps, and finishes on Skip click', () => {
    loadPage();
    const panel = new PickPanel();
    const done = vi.fn();
    panel.openActivity(
      'Harbour Chapel',
      '🕯️',
      [
        { prompt: 'Strike match', action: 'Strike', taps: 1 },
        { prompt: 'Light candles', action: 'Light', taps: 3 },
      ],
      done,
    );

    const stage = document.getElementById('pick-cook-stage');
    expect(stage?.dataset['activity']).toBe('candles');
    stage?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    stage?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(stage?.classList.contains('is-tapped')).toBe(true);
    expect(stage?.classList.contains('lit-1')).toBe(true);

    document.getElementById('pick-cook-act')?.click();
    expect(done).toHaveBeenCalledTimes(1);
    expect(panel.isOpen).toBe(false);
  });

  it('stops timers cleanly if closed before completion', () => {
    loadPage();
    const panel = new PickPanel();
    const done = vi.fn();
    panel.openCooking('Toast and jam', 'cook.toast', done);
    vi.advanceTimersByTime(500);
    panel.close();
    vi.advanceTimersByTime(5000);
    expect(done).not.toHaveBeenCalled();
  });
});

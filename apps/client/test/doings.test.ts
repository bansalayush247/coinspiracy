// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Deed } from '@byzantine-council/shared/city';
import page from '../index.html?raw';
import { Doings, type DeedScene, type Doing } from '../src/deeds/doings.js';
import type { DeedHooks } from '../src/deeds/play.js';
import { deedBar } from '../src/ui/deedBar.js';

class FakeScene implements DeedScene {
  acted: Deed[] = [];
  hooks: DeedHooks | null = null;
  arrive: (() => void) | null = null;
  canAct = true;
  ahead = false;
  act(deed: Deed, hooks: DeedHooks): boolean {
    this.acted.push(deed);
    if (!this.canAct) return false;
    this.hooks = hooks;
    return true;
  }
  stepTo(_to: unknown, done: () => void): void {
    this.arrive = done;
  }
  progress(): { beat: string; t: number } | null {
    return this.hooks === null ? null : { beat: 'sleep', t: 0.5 };
  }
  letGo = vi.fn();
  hurryDeed(): boolean {
    return this.ahead;
  }
  skipDeed(): void {
    this.finish(true);
  }
  finish(skipped = false): void {
    const { hooks } = this;
    this.hooks = null;
    if (skipped) hooks?.reveal?.();
    hooks?.over?.(skipped);
  }
}

let scene: FakeScene;
let sent: string[];
let held: boolean[];
let doings: Doings;
const gone: (() => void)[] = [];
const nap: Doing = { deed: { deed: 'nap' } };
const press = (key: string): void => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
  const doc = new DOMParser().parseFromString(page, 'text/html');
  for (const script of doc.querySelectorAll('script')) script.remove();
  if (document.getElementById('deed-bar') === null) document.body.replaceChildren(...Array.from(doc.body.childNodes, (n) => document.importNode(n, true)));
  scene = new FakeScene();
  sent = [];
  held = [];
  doings = new Doings(scene, (deed) => sent.push(deed.deed), (still) => held.push(still));
  gone.push(() => {
    doings.stop();
  });
});
afterEach(() => {
  for (const stop of gone.splice(0)) stop();
  vi.useRealTimers();
});

describe('doing something', () => {
  it('steps up first, then acts, tells the room, and lets go of the guardian at the end', () => {
    const over = vi.fn();
    const reveal = vi.fn();
    doings.start({ ...nap, at: { x: 1, y: 2 }, over, reveal });
    expect(doings.busy).toBe(true);
    expect(held).toEqual([true]);
    expect(scene.acted).toEqual([]);
    expect(sent).toEqual([]);
    scene.arrive?.();
    expect(scene.acted).toEqual([{ deed: 'nap' }]);
    expect(sent).toEqual(['nap']);
    scene.hooks?.reveal?.();
    scene.finish();
    expect(reveal).toHaveBeenCalledTimes(1);
    expect(over).toHaveBeenCalledWith(false);
    expect(doings.busy).toBe(false);
    expect(held).toEqual([true, false]);
    expect(sent).toEqual(['nap']);
  });

  it('is hurried to its end by a key, but not by the press that began it', () => {
    const reveal = vi.fn();
    const over = vi.fn();
    doings.start({ ...nap, reveal, over });
    press('e');
    expect(doings.busy).toBe(true);
    vi.advanceTimersByTime(400);
    press('x');
    expect(doings.busy).toBe(true);
    press('e');
    expect(over).toHaveBeenCalledWith(true);
    expect(reveal).toHaveBeenCalledTimes(1);
    expect(sent).toEqual(['nap', 'done']);
  });

  it('hurries on to a window that is still to open instead of skipping it', () => {
    const ready = vi.fn();
    doings.start({ deed: { deed: 'read' }, ready });
    scene.ahead = true;
    vi.advanceTimersByTime(400);
    press('Enter');
    expect(doings.busy).toBe(true);
    expect(sent).toEqual(['read']);
    scene.hooks?.ready?.();
    expect(ready).toHaveBeenCalledTimes(1);
    press('Escape');
    expect(doings.busy).toBe(true);
    doings.letGo();
    expect(scene.letGo).toHaveBeenCalledTimes(1);
    expect(sent).toEqual(['read', 'done']);
    doings.letGo();
    expect(scene.letGo).toHaveBeenCalledTimes(1);
  });

  it('does what it was for at once where there is nothing to act out', () => {
    scene.canAct = false;
    const calls: string[] = [];
    doings.start({ ...nap, ready: () => calls.push('ready'), reveal: () => calls.push('reveal'), over: () => calls.push('over') });
    expect(calls).toEqual(['ready', 'reveal', 'over']);
    expect(doings.busy).toBe(false);
    expect(held).toEqual([true, false]);
  });

  it('finishes what is going on before starting something else, and when the guardian leaves', () => {
    const first = vi.fn();
    const second = vi.fn();
    doings.start({ ...nap, over: first });
    doings.start({ deed: { deed: 'bell' }, over: second });
    expect(first).toHaveBeenCalledWith(true);
    expect(doings.busy).toBe(true);
    doings.stop();
    expect(second).toHaveBeenCalledWith(true);
    expect(doings.busy).toBe(false);
  });

  it('can be left while still stepping up, without acting afterwards', () => {
    const over = vi.fn();
    doings.start({ ...nap, at: { x: 1, y: 2 }, over });
    doings.stop();
    expect(over).toHaveBeenCalledWith(true);
    scene.arrive?.();
    expect(scene.acted).toEqual([]);
    expect(doings.busy).toBe(false);
  });

  it('shows the bar while it acts, with a button that hurries it', () => {
    doings.start({ ...nap, caption: (beat) => `now: ${beat}` });
    expect(document.getElementById('deed-bar')?.hidden).toBe(false);
    expect(document.getElementById('deed-step')?.textContent).toBe('now: sleep');
    deedBar().onSkip();
    expect(document.getElementById('deed-bar')?.hidden).toBe(true);
    expect(doings.busy).toBe(false);
  });
});

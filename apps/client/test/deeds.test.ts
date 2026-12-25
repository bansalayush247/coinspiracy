import { afterEach, describe, expect, it } from 'vitest';
import { DISHES, HELD_BEATS, PLAIN_DEEDS, SCRIPTS, scriptOf, type Deed, type ScriptId } from '@byzantine-council/shared/city';
import { CATALOG } from '@byzantine-council/shared/economy';
import type { Act, Cue } from '../src/deeds/act.js';
import { captionOf } from '../src/deeds/captions.js';
import { Clock, track } from '../src/deeds/clock.js';
import { DeedPlay, type DeedHooks } from '../src/deeds/play.js';
import { AT_REST, bend, type ActorPose } from '../src/deeds/pose.js';
import { poseOf, type Place } from '../src/deeds/poses.js';
import type { Stage } from '../src/deeds/stage.js';
import { LOCALES, setLocale } from '../src/i18n/index.js';

const SCRIPT_IDS = Object.keys(SCRIPTS) as ScriptId[];
const place = (facing: 1 | -1, back: boolean): Place => ({ toward: { facing, back }, seat: { dx: 0.9, dy: -0.6, lift: 14 } });
const PLACES: readonly Place[] = [place(1, true), place(-1, true), place(1, false), place(-1, false)];
const AWAY: ReadonlySet<ScriptId> = new Set(['chair', 'nap', 'breathe']);

function run(script: ScriptId, at: Place, with_: { bulky?: boolean; spins?: boolean } = {}): { ms: number; pose: ActorPose }[] {
  const c = new Clock(script);
  const out: { ms: number; pose: ActorPose }[] = [];
  if (c.held !== null) {
    while (c.ms < c.held.to - 20) {
      out.push({ ms: c.ms, pose: poseOf(c, at, with_) });
      c.advance(10);
    }
    c.letGo();
  }
  while (!c.over) {
    out.push({ ms: c.ms, pose: poseOf(c, at, with_) });
    c.advance(10);
  }
  return out;
}

const numbers = (pose: ActorPose): number[] => [pose.dx, pose.dy, pose.lift, pose.rot, pose.sx, pose.sy, pose.sit, pose.bow, pose.over, ...[pose.near, pose.far].flatMap((h) => (h === null ? [] : [h.x, h.y, h.wobble ?? 0]))];

describe('time in an act', () => {
  it('plays each beat in turn and is over after the last', () => {
    for (const script of SCRIPT_IDS) {
      const c = new Clock(script);
      expect(c.beat).toBe(SCRIPTS[script][0]);
      if (c.held !== null) c.letGo();
      c.advance(c.total);
      expect(c.over, script).toBe(true);
      expect(c.beat).toBe(SCRIPTS[script][SCRIPTS[script].length - 1]);
    }
  });

  it('goes round in the beat that waits until it is let go, however long that takes', () => {
    for (const script of Object.keys(HELD_BEATS) as ScriptId[]) {
      const c = new Clock(script);
      for (let i = 0; i < 3_000; i++) c.advance(17);
      expect(c.beat, script).toBe(HELD_BEATS[script]);
      expect(c.over).toBe(false);
      c.letGo();
      expect(c.beat).not.toBe(HELD_BEATS[script]);
      c.advance(c.total);
      expect(c.over).toBe(true);
    }
  });

  it('can hurry to the beat that waits once, and never back to it', () => {
    const c = new Clock('read');
    expect(c.toHeld()).toBe(true);
    expect(c.beat).toBe('reading');
    expect(c.toHeld()).toBe(false);
    c.letGo();
    expect(c.toHeld()).toBe(false);
    expect(new Clock('nap').toHeld()).toBe(false);
  });

  it('can jump ahead for a newcomer, wrapping held beats and stopping past the end of timed ones', () => {
    const held = new Clock('read');
    expect(held.fastForward(100_000)).toBe(false);
    expect(held.beat).toBe('reading');
    expect(held.waiting).toBe(true);

    const timed = new Clock('nap');
    expect(timed.fastForward(500)).toBe(false);
    expect(timed.fastForward(timed.total + 10)).toBe(true);
  });

  it('passes through every key of a track and holds still past its ends', () => {
    const keys = [[0, 2], [0.5, 6], [1, 3]] as const;
    expect([-1, 0, 0.5, 1, 9].map((t) => track(t, keys))).toEqual([2, 2, 6, 3, 3]);
  });
});

describe('how a guardian holds themselves', () => {
  it('is always somewhere that can be drawn', () => {
    for (const script of SCRIPT_IDS) {
      for (const at of PLACES) {
        for (const { ms, pose } of run(script, at, { bulky: true, spins: true })) {
          expect(numbers(pose).every(Number.isFinite), `${script} at ${String(ms)}`).toBe(true);
          expect(Math.min(pose.sx, pose.sy), `${script} at ${String(ms)}`).toBeGreaterThan(0.2);
          expect(pose.sit).toBeGreaterThanOrEqual(0);
          expect(pose.sit).toBeLessThanOrEqual(1.2);
        }
      }
    }
  });

  it('starts and ends standing where they are', () => {
    for (const script of SCRIPT_IDS) {
      for (const at of PLACES) {
        const poses = run(script, at);
        for (const pose of [poses[0]?.pose, poses[poses.length - 1]?.pose]) {
          if (pose === undefined) throw new Error('no pose');
          expect(Math.hypot(pose.dx, pose.dy), script).toBeLessThan(0.06);
          expect(Math.abs(pose.rot), script).toBeLessThan(0.08);
          expect(Math.abs(pose.lift), script).toBeLessThan(2);
          expect(pose.sit, script).toBeLessThan(0.1);
        }
      }
    }
  });

  it('moves smoothly from frame to frame, and leaves the spot only to sit or lie down', () => {
    for (const script of SCRIPT_IDS) {
      const poses = run(script, PLACES[0] ?? place(1, true));
      for (const [i, { ms, pose }] of poses.entries()) {
        const before = poses[i - 1]?.pose ?? pose;
        expect(Math.hypot(pose.dx - before.dx, pose.dy - before.dy), `${script} at ${String(ms)}`).toBeLessThan(0.12);
        expect(Math.abs(pose.lift - before.lift), `${script} at ${String(ms)}`).toBeLessThan(4);
      }
      const farthest = Math.max(...poses.map(({ pose }) => Math.hypot(pose.dx, pose.dy)));
      if (AWAY.has(script)) expect(farthest, script).toBeGreaterThan(0.9);
      else expect(farthest, script).toBeLessThan(0.5);
    }
  });

  it('folds at the belt to sit and to bow, and not at all standing up', () => {
    expect(bend(4, -30, { sit: 0, bow: 0, facing: 1 })).toEqual({ x: 4, y: -30 });
    expect(bend(0, -40, { sit: 1, bow: 0, facing: 1 }).y).toBeGreaterThan(-40);
    expect(bend(0, -40, { sit: 0, bow: 1, facing: 1 }).x).toBeGreaterThan(5);
    expect(bend(0, -40, { sit: 0, bow: 1, facing: -1 }).x).toBeLessThan(-5);
  });
});

function fakeStage() {
  const seen = { struck: 0, rested: 0 };
  const root = {
    setPosition: () => root,
    setDepth: () => root,
  };
  const figure = {
    root,
    pose: AT_REST,
    show: (pose: ActorPose) => {
      figure.pose = pose;
    },
    rest: () => {
      seen.rested += 1;
    },
  };
  const stage = {
    reduced: false,
    silent: false,
    home: { x: 3, y: 4 },
    on: { depthOf: () => 0 },
    figure,
    strike: () => {
      seen.struck += 1;
    },
  };
  return { stage: stage as unknown as Stage, seen };
}

function play(script: ScriptId, cues: (c: Clock, log: string[]) => Cue[], elapsedMs = 0) {
  const log: string[] = [];
  const clock = new Clock(script);
  clock.fastForward(elapsedMs);
  const { stage, seen } = fakeStage();
  const act: Act = {
    pose: () => poseOf(clock, place(1, true)),
    tick: () => undefined,
    cues: cues(clock, log),
    end: () => {
      log.push('put back');
    },
  };
  const hooks: DeedHooks = {
    ready: () => {
      log.push('ready');
    },
    over: (skipped) => {
      log.push(skipped ? 'skipped' : 'over');
    },
  };
  const deed = new DeedPlay(stage, clock, act, hooks, 0, 0);
  let now = 0;
  const on = (ms: number): boolean => {
    let going = true;
    for (const end = now + ms; now < end && going; ) {
      now += 16;
      going = deed.update(now);
    }
    return going;
  };
  return { deed, log, seen, on, clock };
}

describe('playing an act', () => {
  const paid = (c: Clock, log: string[]): Cue[] => [
    { at: c.at('serve', 0.5), run: () => { log.push('served'); } },
    { at: c.at('pay', 0.5), run: () => { log.push('paid'); } },
    { at: c.at('take', 0.5), must: true, run: (hurried) => { log.push(hurried ? 'taken at once' : 'taken'); } },
  ];

  it('fires each cue once, in order, and then is over', () => {
    const { deed, log, on, seen } = play('eat', paid);
    expect(on(20_000)).toBe(false);
    deed.end();
    expect(log).toEqual(['paid', 'served', 'taken', 'put back', 'over']);
    expect(seen).toEqual({ struck: 1, rested: 1 });
  });

  it('still does what must happen, once, when it is cut short', () => {
    const { deed, log, on, clock } = play('eat', paid);
    on(clock.at('pay', 0.7));
    deed.end();
    expect(log).toEqual(['paid', 'taken at once', 'put back', 'skipped']);
  });

  it('opens its window once, waits with it, and ends after it closes', () => {
    const { deed, log, on, clock } = play('read', (c, l) => [{ at: c.at('reading', 0.5), run: () => { l.push('a page'); } }, { at: c.at('close', 0.5), run: () => { l.push('shut'); } }]);
    expect(on(clock.lasts('reading') * 3 + 2_000)).toBe(true);
    expect(log.filter((x) => x === 'ready')).toHaveLength(1);
    expect(log.filter((x) => x === 'a page').length).toBeGreaterThan(1);
    expect(deed.progress).toBeNull();
    expect(deed.letGo()).toBe(true);
    expect(deed.letGo()).toBe(false);
    expect(on(5_000)).toBe(false);
    expect(log[log.length - 1]).toBe('shut');
  });

  it('hurries on to its window rather than past it', () => {
    const { deed, log, on } = play('read', (c, l) => [{ at: c.at('reach', 0.9), run: () => { l.push('a book'); } }]);
    on(100);
    expect(deed.hurry()).toBe(true);
    expect(on(32)).toBe(true);
    expect(log).toEqual(['ready']);
    expect(deed.hurry()).toBe(false);
  });

  it('never jumps ahead after a stall', () => {
    const { deed, log } = play('eat', paid);
    deed.update(60_000);
    expect(log).toEqual([]);
    expect(deed.progress?.beat).toBe('pay');
  });

  it('starts a newcomer partway through an act, quietly applying earlier must cues and skipping sounds', () => {
    const { deed, log, on, clock } = play(
      'read',
      (c, l) => [
        { at: c.at('reach', 0.5), run: () => { l.push('sound'); } },
        { at: c.at('open', 0.5), must: true, run: (hurried) => { l.push(hurried ? 'opened-quietly' : 'opened'); } },
        { at: c.at('close', 0.5), run: () => { l.push('shut'); } },
      ],
      3_000,
    );
    expect(clock.beat).toBe('reading');
    expect(log).toEqual(['opened-quietly']);
    expect(deed.waiting).toBe(true);
    expect(deed.letGo()).toBe(true);
    expect(on(5_000)).toBe(false);
    expect(log).toEqual(['opened-quietly', 'shut']);
  });
});

describe('what the bar says', () => {
  afterEach(() => {
    setLocale('en');
  });

  it('has words for every beat it captions, in every language', () => {
    const deeds: Deed[] = [...CATALOG.map((i) => ({ deed: 'buy' as const, item: i.id })), { deed: 'haircut', item: 'hair:curls' }, ...DISHES.map((dish) => ({ deed: 'cook' as const, dish })), ...PLAIN_DEEDS.map((deed) => ({ deed }))];
    let said = 0;
    for (const locale of LOCALES) {
      setLocale(locale);
      for (const deed of deeds) {
        const caption = captionOf(deed);
        const script = scriptOf(deed, true);
        if (caption === undefined || script === null) continue;
        for (const beat of SCRIPTS[script]) {
          expect(caption(beat), `${locale} ${JSON.stringify(deed)} ${beat}`).not.toBe('');
          said += 1;
        }
      }
    }
    expect(said).toBeGreaterThan(500);
  });
});

import { describe, expect, it } from 'vitest';
import { CITY_MAP, MissionJoinSchema, STORY_ACTS, carriedMarks, checkpointSteps } from '../src/city/index.js';
import { canStand } from '../src/pathfinding.js';
import {
  STORY_KEYS,
  ProgressSchema,
  ProgressViewSchema,
  STORY_CHECKPOINT_MAX_MARKS,
  STORY_CHECKPOINT_MS,
  liveCheckpoint,
  newProgress,
  toProgressView,
  withCheckpoint,
  type StoryCheckpoint,
} from '../src/progression/index.js';

const T0 = Date.UTC(2026, 11, 20, 12);
const SAVED: StoryCheckpoint = { act: 'dump', step: 'dig', marks: ['promisedPell', 'bluffedMags'], x: 30.5, y: 20.5, caught: 2, savedAt: T0 };

describe('story checkpoints', () => {
  it('lets every act be carried on from its early steps up to the start of its work, never a closed step or the first', () => {
    for (const act of Object.values(STORY_ACTS)) {
      const steps = checkpointSteps(act);
      expect(steps.length).toBeGreaterThan(0);
      expect(steps.at(-1)).toBe(act.workStep);
      expect(steps).not.toContain(act.steps[0]);
      expect(steps).not.toContain('done');
      for (const step of steps) {
        expect(act.closed).not.toContain(step);
        expect(act.steps.indexOf(step)).toBeLessThanOrEqual(act.steps.indexOf(act.workStep));
      }
    }
    expect(checkpointSteps(STORY_ACTS.dump)).toEqual(['toDani', 'dani', 'toTip', 'mags', 'dig']);
  });

  it('keeps every act within the marks a checkpoint can hold, and its start somewhere to stand', () => {
    const every = Object.values(STORY_ACTS).flatMap((a) => Object.keys(a.marks));
    const carried = carriedMarks(Object.fromEntries(STORY_KEYS.map((k) => [k, { done: true, honest: true, marks: every }]))).length;
    for (const act of Object.values(STORY_ACTS)) {
      expect(Object.keys(act.marks).length + carried).toBeLessThanOrEqual(STORY_CHECKPOINT_MAX_MARKS);
      for (const mark of Object.keys(act.marks)) expect(mark).toMatch(/^[a-zA-Z]{1,24}$/);
      expect(canStand(CITY_MAP, act.start)).toBe(true);
    }
  });

  it('stores a checkpoint in progress, bounded and strict', () => {
    const progress = withCheckpoint(newProgress(T0), SAVED);
    expect(ProgressSchema.parse(progress).storyCheckpoint).toEqual(SAVED);
    const bad = (change: Partial<Record<keyof StoryCheckpoint, unknown>>) => ProgressSchema.safeParse({ ...progress, storyCheckpoint: { ...SAVED, ...change } }).success;
    expect(bad({ act: 'nowhere' })).toBe(false);
    expect(bad({ step: 'dig dig' })).toBe(false);
    expect(bad({ marks: Array<string>(STORY_CHECKPOINT_MAX_MARKS + 1).fill('x') })).toBe(false);
    expect(bad({ marks: ['__proto__'] })).toBe(false);
    expect(bad({ x: -1 })).toBe(false);
    expect(bad({ y: Number.NaN })).toBe(false);
    expect(bad({ caught: 256 })).toBe(false);
    expect(ProgressSchema.safeParse({ ...progress, storyCheckpoint: { ...SAVED, extra: 1 } }).success).toBe(false);
  });

  it('takes a checkpoint away without touching the rest of progress', () => {
    const before = newProgress(T0);
    const without = withCheckpoint(withCheckpoint(before, SAVED), null);
    expect(without).toEqual(before);
    expect('storyCheckpoint' in without).toBe(false);
  });

  it('expires a checkpoint a week after it was saved', () => {
    expect(STORY_CHECKPOINT_MS).toBe(7 * 86_400_000);
    expect(liveCheckpoint(SAVED, T0)).toEqual(SAVED);
    expect(liveCheckpoint(SAVED, T0 + STORY_CHECKPOINT_MS - 1)).toEqual(SAVED);
    expect(liveCheckpoint(SAVED, T0 + STORY_CHECKPOINT_MS)).toBeNull();
    expect(liveCheckpoint(undefined, T0)).toBeNull();
  });

  it('shows the player only a checkpoint that can still be carried on, and never its marks or place', () => {
    const progress = withCheckpoint(newProgress(T0), SAVED);
    const view = toProgressView(progress, T0 + 1000);
    expect(view.checkpoint).toEqual({ act: 'dump', step: 'dig' });
    expect(ProgressViewSchema.parse(view).checkpoint).toEqual({ act: 'dump', step: 'dig' });
    expect(toProgressView(progress, T0 + STORY_CHECKPOINT_MS)).not.toHaveProperty('checkpoint');
    expect(toProgressView(newProgress(T0), T0)).not.toHaveProperty('checkpoint');
    const older: Record<string, unknown> = { ...view };
    delete older['checkpoint'];
    expect(ProgressViewSchema.safeParse(older).success).toBe(true);
  });

  it('lets a new night ask to carry on, and nothing else', () => {
    expect(MissionJoinSchema.safeParse({ nickname: 'Rook', act: 'dump', resume: true }).success).toBe(true);
    expect(MissionJoinSchema.safeParse({ nickname: 'Rook', act: 'dump', resume: 'yes' }).success).toBe(false);
    expect(MissionJoinSchema.safeParse({ nickname: 'Rook', act: 'dump', resume: true, step: 'dig' }).success).toBe(false);
    expect(MissionJoinSchema.safeParse({ nickname: 'Rook', act: 'dump', resume: true, marks: ['bluffedMags'] }).success).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { FOAM_KINDS, FOAM_SHEET, FOAM_STAGES, foamPiece, paintFoamSheet, type FoamFrames, type FoamKind } from '../src/game/foamPaint.js';

const SCALE = 0.25;
const KINDS = Object.entries(FOAM_KINDS) as [FoamKind, FoamFrames][];
const sheet = paintFoamSheet(SCALE);

const alphaAt = (x: number, y: number): number => sheet[(y * FOAM_SHEET.w * SCALE + x) * 4 + 3] ?? 0;

function frame(kind: FoamKind, pick: number, stage: number): { cover: number; edge: number } {
  const { top, w, h } = FOAM_KINDS[kind];
  const [width, height] = [w * SCALE, h * SCALE];
  let cover = 0;
  let edge = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = alphaAt(pick * width + x, (top + stage * h) * SCALE + y);
      cover += alpha;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) edge = Math.max(edge, alpha);
    }
  }
  return { cover, edge };
}

describe('the foam sheet', () => {
  it('has the size asked for', () => {
    expect(sheet).toHaveLength(FOAM_SHEET.w * SCALE * FOAM_SHEET.h * SCALE * 4);
  });

  it('keeps its kinds of piece apart and inside the sheet', () => {
    let below = 0;
    for (const [, { top, w, h, across, down }] of KINDS) {
      expect(top).toBeGreaterThanOrEqual(below);
      expect(w * across).toBeLessThanOrEqual(FOAM_SHEET.w);
      below = top + h * down;
    }
    expect(below).toBeLessThanOrEqual(FOAM_SHEET.h);
  });

  it('paints something in every piece, and nothing an edge could show by', () => {
    for (const [kind, { across, down }] of KINDS) {
      for (let pick = 0; pick < across; pick++) {
        for (let stage = 0; stage < down; stage++) {
          const { cover, edge } = frame(kind, pick, stage);
          expect(cover, foamPiece(kind, pick, stage)).toBeGreaterThan(0);
          expect(edge, foamPiece(kind, pick, stage)).toBeLessThan(24);
        }
      }
    }
  });

  it('thins the wash out from stage to stage', () => {
    for (let pick = 0; pick < FOAM_KINDS.wash.across; pick++) {
      const covers = Array.from({ length: FOAM_STAGES }, (_, stage) => frame('wash', pick, stage).cover);
      for (let stage = 1; stage < FOAM_STAGES; stage++) expect(covers[stage]).toBeLessThan(covers[stage - 1] ?? 0);
    }
  });
});

describe('foamPiece', () => {
  it('names a piece that is on the sheet for any number and stage', () => {
    expect(foamPiece('wash', 5, 1.7)).toBe('wash-1-1');
    expect(foamPiece('wash', 63, 99)).toBe(`wash-3-${String(FOAM_STAGES - 1)}`);
    expect(foamPiece('wash', 0, -2)).toBe('wash-0-0');
    expect(foamPiece('smoke', -3)).toBe('smoke-3-0');
  });
});

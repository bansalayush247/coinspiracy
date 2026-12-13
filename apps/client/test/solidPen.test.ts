import { describe, expect, it } from 'vitest';
import { MeshWriter } from '../src/drive/mesh.js';
import { buildSolid, withFarSides } from '../src/drive/solidBuild.js';
import { SolidPen, normalOf, type Patch, type Shape } from '../src/drive/solidPen.js';
import { VERTEX_BYTES, type MeshData, type V3 } from '../src/drive/types.js';
import { TALL } from '../src/game/iso.js';
import { P, fan, prism } from '../src/game/isoShapes.js';
import { mix } from '../src/game/palette.js';

const WALL = { x0: 2, y0: 3, x1: 6, y1: 8, height: 2 * TALL, color: 0xccbb99 } as const;
const PANE = 0x336699;

const patches = (shapes: readonly Shape[]): Patch[] => shapes.filter((s): s is Patch => s.kind === 'patch');
const painted = (shapes: readonly Shape[]): Patch[] => patches(shapes).filter((p) => !p.body);
const middle = (pts: readonly V3[]): V3 => [0, 1, 2].map((k) => pts.reduce((sum, p) => sum + (p[k] ?? 0), 0) / pts.length) as unknown as V3;

function house(extra: (g: Parameters<Parameters<SolidPen['draw']>[0]>[0]) => void = () => undefined): SolidPen {
  return new SolidPen().draw((g) => {
    prism(g, WALL.x0, WALL.y0, WALL.x1, WALL.y1, 0, WALL.height, WALL.color);
    extra(g);
  });
}

const paneAt = (y: number): ((g: Parameters<Parameters<SolidPen['draw']>[0]>[0]) => void) => (g) => {
  fan(g, PANE, [P(3, y, 20), P(4, y, 20), P(4, y, 40), P(3, y, 40)]);
};

interface Vertex {
  readonly at: V3;
  readonly toward: number;
  readonly color: number;
}

function vertices({ vertices: bytes }: MeshData): Vertex[] {
  const floats = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  const words = new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  const step = VERTEX_BYTES / 4;
  return Array.from({ length: floats.length / step }, (_, i) => {
    const k = i * step;
    const c = words[k + 6] ?? 0;
    return { at: [floats[k] ?? 0, floats[k + 1] ?? 0, floats[k + 2] ?? 0], toward: floats[k + 5] ?? 0, color: ((c & 255) << 16) | (c & 0xff00) | ((c >>> 16) & 255) };
  });
}

function meshOf(shapes: readonly Shape[]): MeshData {
  const out = new MeshWriter();
  buildSolid(out, shapes, { x: 0, y: 0, z: 0 });
  const mesh = out.finish();
  if (mesh === null) throw new Error('nothing was built');
  return mesh;
}

describe('SolidPen', () => {
  it('keeps a box with all the sides the city view never shows', () => {
    const { blocks, shapes } = house();
    expect(blocks).toEqual([{ x0: 2, y0: 3, z0: 0, x1: 6, y1: 8, z1: 2 }]);
    expect(patches(shapes).map((p) => p.side).sort()).toEqual(['east', 'north', 'south', 'top', 'west']);
  });

  it('lays what is painted on a wall flat against it, however far off it was drawn', () => {
    for (const y of [WALL.y1 - 0.01, WALL.y1 + 0.005, WALL.y1 + 0.06]) {
      const [pane] = painted(house(paneAt(y)).shapes);
      expect(pane?.side).toBe('south');
      expect(pane?.pts.every((p) => Math.abs(p[1] - WALL.y1) < 0.005)).toBe(true);
      expect(pane?.pts.map((p) => p[0]).sort()).toEqual([3, 3, 4, 4]);
    }
  });

  it('leaves something standing well in front of a wall where it is', () => {
    const [sheet] = painted(house(paneAt(WALL.y1 + 0.4)).shapes);
    expect(sheet?.side).toBeNull();
    expect(sheet?.pts[0]?.[1]).toBeCloseTo(WALL.y1 + 0.4, 9);
  });

  it('finds where a line between two projected points runs', () => {
    const { shapes } = new SolidPen().draw((g) => {
      const [a, b] = [P(1, 2, 0), P(1, 2, TALL)];
      g.lineStyle(4, 0x445566, 1);
      g.lineBetween(a.x, a.y, b.x, b.y);
    });
    expect(shapes).toHaveLength(1);
    const [post] = shapes;
    expect(post).toMatchObject({ kind: 'rod', a: [1, 2, 0], b: [1, 2, 1] });
  });

  it('turns what is drawn free-hand into a piece that faces the viewer, at its own place over the last point', () => {
    const { shapes } = new SolidPen().draw((g) => {
      const foot = P(5, 5, 0);
      g.fillStyle(0x44aa55, 1);
      g.fillCircle(foot.x, foot.y - 2 * TALL, 20);
    });
    const [leaf] = shapes;
    if (leaf?.kind !== 'sticker') throw new Error('not a sticker');
    expect(leaf.at).toEqual([5, 5, 0]);
    const [u, v] = [leaf.pts.reduce((s, p) => s + p[0], 0) / leaf.pts.length, leaf.pts.reduce((s, p) => s + p[1], 0) / leaf.pts.length];
    expect(u).toBeCloseTo(0, 6);
    expect(v).toBeCloseTo(1, 6);
  });

  it('ties free-hand drawing to the point it was drawn at, not to a far one projected since', () => {
    const { shapes } = new SolidPen().draw((g) => {
      const posts = [P(2, 2), P(9, 3)];
      for (const post of posts) {
        g.fillStyle(0x24202a, 1);
        g.fillRect(post.x - 8, post.y - 18, 16, 18);
      }
    });
    expect(shapes.map((s) => (s.kind === 'sticker' ? s.at : null))).toEqual([[2, 2, 0], [9, 3, 0]]);
  });

  it('lays a faint dark round on the ground as a shadow', () => {
    const { shapes } = new SolidPen().draw((g) => {
      const foot = P(5, 5, 0);
      g.fillStyle(0x24183c, 0.2);
      g.fillEllipse(foot.x + 8, foot.y + 4, 60, 30);
    });
    const [shadow] = patches(shapes);
    expect(shadow?.pts.every((p) => Math.abs(p[2]) < 1e-9)).toBe(true);
    expect(Math.abs(normalOf(shadow?.pts ?? [])[2])).toBeCloseTo(1, 9);
  });

  it('grows a drawing about the one point its canvas scaling leaves alone', () => {
    const { blocks } = new SolidPen().draw((g) => {
      const foot = P(4, 6);
      g.save();
      g.translateCanvas(foot.x * (1 - 2), foot.y * (1 - 2));
      g.scaleCanvas(2, 2);
      prism(g, 4, 6, 5, 7, 0, TALL, 0x888888);
      g.restore();
      prism(g, 4, 6, 5, 7, 0, TALL, 0x888888);
    });
    const [grown, plain] = blocks;
    for (const [k, v] of Object.entries({ x0: 4, y0: 6, z0: 0, x1: 6, y1: 8, z1: 2 })) expect(grown?.[k as 'x0']).toBeCloseTo(v, 9);
    expect(plain).toEqual({ x0: 4, y0: 6, z0: 0, x1: 5, y1: 7, z1: 1 });
  });
});

describe('buildSolid', () => {
  it('draws later paint nearer the eye than what it covers', () => {
    const mesh = meshOf(house((g) => {
      paneAt(WALL.y1 + 0.01)(g);
      fan(g, 0xffffff, [P(3.2, WALL.y1 + 0.01, 24), P(3.8, WALL.y1 + 0.01, 24), P(3.8, WALL.y1 + 0.01, 36), P(3.2, WALL.y1 + 0.01, 36)]);
    }).shapes);
    const toward = (color: number): number => vertices(mesh).find((v) => v.color === color)?.toward ?? 0;
    expect(toward(PANE)).toBeGreaterThan(0);
    expect(toward(0xffffff)).toBeGreaterThan(toward(PANE));
  });

  it('mixes faint paint into the surface it lies wholly on, so it needs no see-through drawing', () => {
    const mesh = meshOf(house((g) => {
      paneAt(WALL.y1 + 0.01)(g);
      fan(g, 0xffffff, [P(3.2, WALL.y1 + 0.01, 24), P(3.8, WALL.y1 + 0.01, 24), P(3.8, WALL.y1 + 0.01, 36)], 0.5);
    }).shapes);
    expect(mesh.clear).toBe(0);
    expect(vertices(mesh).some((v) => v.color === mix(PANE, 0xffffff, 0.5))).toBe(true);
  });

  it('turns a drawing about its own origin before setting it down', () => {
    const out = new MeshWriter();
    buildSolid(out, [{ kind: 'sticker', at: [1, 0, 0], pts: [[0, 0], [1, 0], [0, 1]], color: 0x123456, alpha: 1, bent: false, halo: false }], { x: 10, y: 20, z: 0.5, turn: Math.PI / 2 });
    const mesh = out.finish();
    const [first] = mesh === null ? [] : vertices(mesh);
    expect(first?.at[0]).toBeCloseTo(10, 5);
    expect(first?.at[1]).toBeCloseTo(21, 5);
    expect(first?.at[2]).toBeCloseTo(0.5, 5);
  });
});

describe('withFarSides', () => {
  it('repeats what is painted on a wall, or stands before it, on the wall opposite', () => {
    const pen = house((g) => {
      paneAt(WALL.y1 + 0.01)(g);
      prism(g, 3, WALL.y1 + 0.1, 3.2, WALL.y1 + 0.3, 0, TALL, 0xffffff);
    });
    const far = withFarSides(pen.shapes, pen.blocks).slice(pen.shapes.length);
    const pane = far.find((s) => s.kind === 'patch' && s.pts.length === 4 && Math.abs(middle(s.pts)[2] - 30 / TALL) < 1e-6);
    expect(pane?.kind === 'patch' ? middle(pane.pts)[1] : NaN).toBeCloseTo(WALL.y0, 1);
    const post = far.filter((s): s is Patch => s.kind === 'patch' && s.body);
    expect(post.length).toBe(5);
    expect(middle(post.flatMap((p) => p.pts))[1]).toBeLessThan(WALL.y0);
  });
});

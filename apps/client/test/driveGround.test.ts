import type { Vec2 } from '@byzantine-council/shared';
import { CITY_HEIGHT, CITY_WIDTH, FERRY_TUNING } from '@byzantine-council/shared/city';
import { describe, expect, it } from 'vitest';
import { coastTileCorners, coastTileOutline } from '../src/city/cityCoast.js';
import { groundHeight, isDeck, isStreet, isWet, levelAt, onLanding, slopesAt } from '../src/drive/groundLevels.js';
import { GROUND_GRADES, wanted } from '../src/drive/groundReach.js';
import { PICTURED, edgeStops, groundMesh } from '../src/drive/groundShape.js';
import { KERB_RISE, SEA_LEVEL, VERTEX_BYTES, type MeshData } from '../src/drive/types.js';

interface Corner {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly pictured: boolean;
}

function cornersOf(mesh: MeshData): Corner[] {
  const bytes = mesh.vertices.slice().buffer;
  const [floats, words] = [new Float32Array(bytes), new Uint32Array(bytes)];
  const stride = VERTEX_BYTES / 4;
  return Array.from({ length: words.length / stride }, (_, i) => ({
    x: floats[i * stride] ?? 0,
    y: floats[i * stride + 1] ?? 0,
    z: floats[i * stride + 2] ?? 0,
    pictured: words[i * stride + 6] === PICTURED,
  }));
}

function picturedArea(mesh: MeshData): number {
  const corners = cornersOf(mesh);
  let area = 0;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => corners[mesh.indices[i + k] ?? 0]);
    if (a === undefined || b === undefined || c === undefined || !a.pictured) continue;
    area += Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2;
  }
  return area;
}

const tiles = Array.from({ length: CITY_WIDTH * CITY_HEIGHT }, (_, i) => ({ c: i % CITY_WIDTH, r: Math.floor(i / CITY_WIDTH) }));
const outlineArea = (line: readonly Vec2[]): number => Math.abs(line.reduce((sum, a, i) => {
  const b = line[(i + 1) % line.length] ?? a;
  return sum + a.x * b.y - b.x * a.y;
}, 0)) / 2;

describe('how high the ground lies', () => {
  it('puts streets and decks at nought, other ground a kerb higher and water at sea level', () => {
    for (const { c, r } of tiles) {
      if (slopesAt(c, r) || onLanding(c + 0.5, r + 0.5)) continue;
      const height = isWet(c, r) ? SEA_LEVEL : isStreet(c, r) || isDeck(c, r) ? 0 : KERB_RISE;
      expect(groundHeight(c + 0.5, r + 0.5)).toBe(height);
    }
  });

  it('never lets a beach rise over the pavement or dip under the sea', () => {
    for (const { c, r } of tiles) {
      if (!slopesAt(c, r)) continue;
      for (const [dx, dy] of [[0, 0], [0.3, 0.7], [0.6, 0.2], [0.95, 0.95]] as const) {
        const height = groundHeight(c + dx, r + dy);
        expect(height).toBeGreaterThanOrEqual(SEA_LEVEL);
        expect(height).toBeLessThanOrEqual(KERB_RISE + 1e-9);
      }
    }
  });

  it('brings the sand up to the boards where a pier meets an islet', () => {
    for (const [x, y] of [[25, 90.3], [18, 99.7], [18, 106.3], [26.7, 99], [30.3, 99]] as const) expect(Math.abs(groundHeight(x, y))).toBeLessThan(0.05);
  });

  it('keeps the ferry landing level with its boards', () => {
    const { x, y } = FERRY_TUNING.stops.city.at;
    expect(groundHeight(x, y)).toBe(0);
    expect(groundHeight(x - 1.8, y - 1.2)).toBe(0);
  });

  it('slopes without a jump anywhere a car or a guardian can walk on sand', () => {
    const step = 0.05;
    for (const { c, r } of tiles) {
      if (!slopesAt(c, r) || isWet(c, r)) continue;
      for (let i = 0; i < 1 / step; i++) {
        const [x, y] = [c + i * step, r + 0.5];
        if (Math.floor(x + step) !== c || onLanding(x, y) || onLanding(x + step, y)) continue;
        expect(Math.abs(groundHeight(x + step, y) - groundHeight(x, y))).toBeLessThan(0.09);
      }
    }
  });
});

describe('the shape of the ground', () => {
  it('covers every dry tile exactly once, as far as the coast rounds it off', () => {
    for (const { c, r } of tiles) {
      // The ferry's landing lies over the tiles it crosses, so those show it and the sand below.
      if (isWet(c, r) || [0, 1].some((dr) => [0, 1].some((dc) => onLanding(c + dc, r + dr)))) continue;
      const mesh = groundMesh(c, r, 1);
      expect(mesh === null ? 0 : picturedArea(mesh)).toBeCloseTo(slopesAt(c, r) ? 1 : outlineArea(coastTileOutline(c, r)), 5);
    }
  });

  it('gives neighbouring tiles the same corners along the edge they share, so no gap can show', () => {
    const along = (c: number, r: number, vertical: boolean, at: number): string => {
      const mesh = groundMesh(c, r, 1);
      const on = mesh === null ? [] : cornersOf(mesh).filter((p) => p.pictured && Math.abs((vertical ? p.x : p.y) - at) < 1e-6);
      const span = on.map((p) => (vertical ? p.y - r : p.x - c)).filter((s) => s >= 0 && s <= 1);
      return [...new Set(span.map((s) => s.toFixed(4)))].sort().join(' ');
    };
    for (const { c, r } of tiles) {
      for (const [dc, dr] of [[1, 0], [0, 1]] as const) {
        const level = levelAt(c, r);
        if (level === null || level !== levelAt(c + dc, r + dr) || coastTileCorners(c, r).length > 0 || coastTileCorners(c + dc, r + dr).length > 0) continue;
        if (!slopesAt(c, r) && !slopesAt(c + dc, r + dr) && edgeStops(c + dc, r + dr, dc === 1).length === 2) continue;
        expect(along(c + dc, r + dr, dc === 1, dc === 1 ? c + 1 : r + 1)).toBe(along(c, r, dc === 1, dc === 1 ? c + 1 : r + 1));
      }
    }
  });

  it('closes every kerb with a plain face from the road up to the pavement', () => {
    const [c, r] = [73, 36];
    expect([isStreet(c, r), levelAt(c + 1, r)]).toStrictEqual([true, KERB_RISE]);
    const mesh = groundMesh(c, r, 1);
    const face = mesh === null ? [] : cornersOf(mesh).filter((p) => !p.pictured && p.x === c + 1);
    expect(Math.max(...face.map((p) => p.z))).toBeCloseTo(KERB_RISE, 6);
    expect(Math.min(...face.map((p) => p.z))).toBeLessThan(0);
  });

  it('takes every quay down below the sea', () => {
    for (const { c, r } of tiles) {
      if (isWet(c, r) || isDeck(c, r) || slopesAt(c, r) || !isWet(c + 1, r) || slopesAt(c + 1, r)) continue;
      const mesh = groundMesh(c, r, 1);
      expect(Math.min(...(mesh === null ? [] : cornersOf(mesh)).map((p) => p.z))).toBeLessThan(SEA_LEVEL);
    }
  });

  it('has nothing to show for open sea', () => {
    expect(groundMesh(112, 112, 16)).toBeNull();
  });
});

describe('which pictures of the ground a car wants', () => {
  it('always keeps more than it can want at once, wherever it stands and whichever way it faces', () => {
    for (const grades of Object.values(GROUND_GRADES)) {
      for (const grade of [grades.wide, grades.sharp]) {
        let most = 0;
        for (let i = 0; i < 8 * 8 * 32; i++) {
          const [x, y, heading] = [64 + ((i % 8) / 8) * grade.size, 64 + ((Math.floor(i / 8) % 8) / 8) * grade.size, (Math.floor(i / 64) / 32) * Math.PI * 2];
          let count = 0;
          for (let r0 = 0; r0 < CITY_HEIGHT; r0 += grade.size) for (let c0 = 0; c0 < CITY_WIDTH; c0 += grade.size) if (wanted({ c0, r0, size: grade.size }, grade, x, y, heading)) count++;
          most = Math.max(most, count);
        }
        expect(most).toBeLessThan(grade.keep);
      }
    }
  });

  it('wants what lies ahead further off than what lies behind', () => {
    const { wide } = GROUND_GRADES.high;
    const [x, y] = [68, 68];
    expect(wanted({ c0: 80, r0: 64, size: 8 }, wide, x, y, 0)).toBe(true);
    expect(wanted({ c0: 80, r0: 64, size: 8 }, wide, x, y, Math.PI)).toBe(false);
  });
});

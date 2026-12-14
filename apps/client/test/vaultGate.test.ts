import { MINT_HALL, VAULT_GATE } from '@byzantine-council/shared/city';
import { describe, expect, it } from 'vitest';
import { HALL_PLINTH, VAULT_MOUTH, drawVaultDoor, drawVaultGate } from '../src/city/vaultGateArt.js';
import { SolidPen, type Patch, type Shape } from '../src/drive/solidPen.js';
import type { V3 } from '../src/drive/types.js';
import { TALL } from '../src/game/iso.js';

type G = Parameters<Parameters<SolidPen['draw']>[0]>[0];

const EAST = MINT_HALL.box.c1 + 0.95;
const SOUTH = MINT_HALL.box.r1 + 0.95;
const WALL = EAST - HALL_PLINTH.inset;
const GOLD = 0xffd27a;

const drawn = (art: (g: G) => void): Shape[] => new SolidPen().draw(art).shapes;
const patches = (shapes: readonly Shape[]): Patch[] => shapes.filter((s): s is Patch => s.kind === 'patch');
const range = (pts: readonly V3[], k: 0 | 1 | 2): readonly [number, number] => [Math.min(...pts.map((p) => p[k])), Math.max(...pts.map((p) => p[k]))];
const onPlaque = ({ pts }: Patch): boolean => range(pts, 1)[0] >= SOUTH - 1e-6;

describe('the vault gate', () => {
  it('stands out of the hall’s east wall, beside where guardians empty their pockets', () => {
    const gate = patches(drawn(drawVaultGate)).filter((p) => !onPlaque(p));
    expect(gate.length).toBeGreaterThan(200);
    for (const { pts } of gate) {
      const [west, east] = range(pts, 0);
      const [north, south] = range(pts, 1);
      expect(west).toBeGreaterThanOrEqual(WALL - 1e-6);
      expect(east).toBeLessThan(VAULT_GATE.x - 0.5);
      expect(Math.max(VAULT_GATE.y - north, south - VAULT_GATE.y)).toBeLessThan(1.6);
    }
    expect(VAULT_MOUTH.y).toBe(VAULT_GATE.y);
    expect(VAULT_MOUTH.x).toBeGreaterThan(WALL);
    expect(VAULT_MOUTH.x).toBeLessThan(VAULT_GATE.x);
  });

  it('points to itself from the front of the hall, toward the corner it is round', () => {
    const plaque = patches(drawn(drawVaultGate)).filter(onPlaque);
    const gold = plaque.filter((p) => p.color === GOLD);
    expect(gold.length).toBeGreaterThan(8);
    const [left, right] = range(plaque.flatMap((p) => p.pts), 0);
    expect(left).toBeGreaterThan((MINT_HALL.box.c0 + MINT_HALL.box.c1 + 1) / 2 + 1);
    expect(right).toBeLessThan(EAST);
    const tip = Math.max(...gold.flatMap((p) => p.pts.map((q) => q[0])));
    const head = gold.find((p) => p.pts.length === 3);
    expect(head?.pts.some((q) => Math.abs(q[0] - tip) < 1e-6)).toBe(true);
  });

  it('writes its name so that someone facing the gate reads it from left to right', () => {
    const over = patches(drawn(drawVaultGate)).filter((p) => !onPlaque(p) && p.color === GOLD);
    const spots = over.map((p) => (range(p.pts, 1)[0] + range(p.pts, 1)[1]) / 2);
    expect(spots[0]).toBeGreaterThan(VAULT_GATE.y);
    expect(spots.at(-1)).toBeLessThan(VAULT_GATE.y);
  });

  it('swings its door clear of the opening, to the side away from the viewer', () => {
    const reach = (open: number): Patch[] => patches(drawn((g) => { drawVaultDoor(g, open); })).filter(({ pts }) => range(pts, 0)[1] > WALL + 0.6 && range(pts, 2)[0] > HALL_PLINTH.high / TALL);
    expect(reach(0)).toHaveLength(0);
    const leaf = reach(1);
    expect(leaf.length).toBeGreaterThan(20);
    for (const { pts } of leaf) if (range(pts, 0)[0] > WALL + 0.6) expect(range(pts, 1)[1]).toBeLessThan(VAULT_GATE.y - 0.7);
  });

  it('can be drawn at any moment of opening and shutting', () => {
    for (let k = 0; k <= 20; k++) {
      for (const { pts } of patches(drawn((g) => { drawVaultDoor(g, k / 20, k * 0.4); }))) for (const p of pts) expect(p.every(Number.isFinite)).toBe(true);
    }
  });
});

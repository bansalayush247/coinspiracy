import { describe, expect, it, vi } from 'vitest';
import { BUILDING_DOORS, layoutFor, type Furniture, type RoomLayout } from '@byzantine-council/shared/city';
import places from '../src/art/rooms/places.json' with { type: 'json' };
import { VESSELS, stoveOf } from '../src/city/interiorArt.js';
import { nearestState, statesOf } from '../src/city/pieceStates.js';
import { liftedPictures, piecePicture, shellPicture } from '../src/city/roomPictures.js';
import { TILE_H, TILE_W } from '../src/game/iso.js';

vi.mock('phaser', () => ({ default: {} }));

const PEOPLE = new Set(['keeper', 'host']);
const ASIDE = TILE_W / 4;
const MARGIN = 8;
const APART = 0.25;
const rooms = BUILDING_DOORS.map(({ building, room }) => ({ seed: building.seed, layout: layoutFor(room, building.seed) }));
const furniture = rooms.flatMap(({ seed, layout }) => layout.furniture.filter((f) => !PEOPLE.has(f.piece)).map((f) => ({ seed, layout, f })));

function pieceNamed(kind: string): { seed: number; layout: RoomLayout; f: Furniture } {
  const found = furniture.find(({ f }) => f.piece === kind);
  if (found === undefined) throw new Error(`no ${kind} in any room`);
  return found;
}

describe('room pictures', () => {
  it('has a floor, walls and a low front for every room', () => {
    for (const { seed, layout } of rooms) {
      const shell = shellPicture(seed, 'shell');
      expect(shell, `room ${String(seed)}`).not.toBeNull();
      expect(shellPicture(seed, 'front'), `front of ${String(seed)}`).not.toBeNull();
      if (shell === null) continue;
      expect(shell.place.x).toBeLessThan(-(layout.d - 1) * (TILE_W / 2));
      expect(shell.place.x + shell.place.w).toBeGreaterThan((layout.w - 1) * (TILE_W / 2));
    }
  });

  it('puts the picture of every piece of furniture where the piece stands', () => {
    for (const { seed, layout, f } of furniture) {
      const place = piecePicture(seed, layout, f)?.place;
      expect(place, `${f.piece} in ${String(seed)}`).toBeDefined();
      if (place === undefined) continue;
      const middle = (f.c + f.w / 2 - f.r - f.d / 2) * (TILE_W / 2);
      const bottom = (f.c + f.w + f.r + f.d) * (TILE_H / 2);
      expect(Math.abs(place.x + place.w / 2 - middle)).toBeLessThan(ASIDE);
      expect(place.y + place.h).toBeLessThan(bottom + MARGIN);
    }
  });

  it('gives people no picture', () => {
    for (const { seed, layout } of rooms) for (const f of layout.furniture.filter((x) => PEOPLE.has(x.piece))) expect(piecePicture(seed, layout, f)).toBeNull();
  });

  it('goes back to the drawing while a deed moves a piece, and to the picture after', () => {
    const { seed, layout, f } = pieceNamed('bell');
    expect(piecePicture(seed, layout, f, { swing: 0.1, pull: 4 })).toBeNull();
    expect(piecePicture(seed, layout, f, {})).toEqual(piecePicture(seed, layout, f));
  });

  it('has a picture for every state a deed can leave or move a piece in', () => {
    for (const { seed, layout, f } of furniture) for (const { name, state } of statesOf(f.piece)) expect(piecePicture(seed, layout, f, state)?.key, `${f.piece} in ${String(seed)}`).toMatch(new RegExp(`-${name}$`));
  });

  it('picks the nearest state', () => {
    expect(nearestState('wardrobe', { open: 0.04 })).toBe('');
    expect(nearestState('wardrobe', { open: 0.57 })).toBe('open3');
    expect(nearestState('vaultDoor', { open: 0, turn: Math.PI * 0.76 })).toBe('turn2');
    expect(nearestState('vaultDoor', { open: 0.98, turn: Math.PI * 1.5 })).toBe('open5');
    expect(nearestState('tv', { glow: 0 })).toBe('glow0');
    expect(nearestState('chair', {})).toBe('');
  });

  it('shows an altar with as many candles burning as were lit', () => {
    const { seed, layout, f } = pieceNamed('candles');
    const keys = [0, 1, 2, 3].map((lit) => piecePicture(seed, layout, f, { lit })?.key);
    expect(keys[0]).toBe(piecePicture(seed, layout, f)?.key);
    expect(new Set(keys).size).toBe(4);
    expect(keys).not.toContain(undefined);
  });

  it('has a picture of each vessel on a hob, and of the lid, inside the picture of the kitchen', () => {
    const kitchens = furniture.filter(({ f }) => f.piece === 'kitchen');
    expect(kitchens).not.toHaveLength(0);
    for (const { seed, layout, f } of kitchens) {
      const lifted = liftedPictures(seed, layout, f);
      expect(lifted).toHaveLength(VESSELS.length + 1);
      expect(new Set(lifted.map((picture) => picture?.key)).size).toBe(lifted.length);
      const whole = piecePicture(seed, layout, f)?.place;
      for (const picture of lifted) {
        expect(picture).not.toBeNull();
        if (picture === null || whole === undefined) continue;
        expect(picture.place.x).toBeGreaterThanOrEqual(whole.x);
        expect(picture.place.y).toBeGreaterThanOrEqual(whole.y);
        expect(picture.place.x + picture.place.w).toBeLessThanOrEqual(whole.x + whole.w);
        expect(picture.place.y + picture.place.h).toBeLessThanOrEqual(whole.y + whole.h);
      }
    }
  });

  it('takes nothing up off furniture that is not cooked on', () => {
    const { seed, layout, f } = pieceNamed('bed');
    expect(liftedPictures(seed, layout, f)).toEqual([]);
  });

  it('stands every vessel on a ring of its own, clear of the worktop and of the resting lid', () => {
    const { layout, f } = pieceNamed('kitchen');
    const { rings, side, rest } = stoveOf(f, layout);
    const length = Math.max(f.w, f.d);
    const places = [...VESSELS.map((v) => rings[v]), side, rest].map(({ along, out }) => ({ a: along * length, out }));
    places.forEach((one, i) => {
      for (const other of places.slice(i + 1)) expect(Math.hypot(one.a - other.a, one.out - other.out)).toBeGreaterThan(APART);
    });
  });

  it('lists no picture that no room asks for', () => {
    expect(Object.keys(places).sort()).toEqual(rooms.map(({ seed }) => String(seed)).sort());
  });
});

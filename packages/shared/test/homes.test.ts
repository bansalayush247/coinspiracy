import { describe, expect, it } from 'vitest';
import { BUILDING_DOORS, CITY_BUILDINGS, FRIEND_IDS, HOMES, HomesTuningSchema, LOCKED_DOORS, MY_HOME, friendOf, generateLayout, homeOwnerOf, layoutFor, layoutProblems, lockedDoorAt } from '../src/city/index.js';

const homeKinds = new Set(['house', 'mansion']);

describe('homes', () => {
  it('opens exactly three homes: the guardian\'s own and one for each friend', () => {
    const open = BUILDING_DOORS.filter((d) => homeKinds.has(d.building.kind));
    expect(open).toHaveLength(3);
    expect(open.filter((d) => d.room === 'flat').map((d) => d.building)).toEqual([MY_HOME]);
    expect(open.filter((d) => d.room === 'friendHome').map((d) => friendOf(d.building.seed)).sort()).toEqual([...FRIEND_IDS].sort());
  });

  it('locks every other house and mansion that has a door', () => {
    const homes = CITY_BUILDINGS.filter((b) => homeKinds.has(b.kind));
    const lockedSeeds = new Set(LOCKED_DOORS.map((d) => d.building.seed));
    for (const b of homes) {
      if (homeOwnerOf(b.seed) === null) expect(BUILDING_DOORS.some((d) => d.building.seed === b.seed)).toBe(false);
      else expect(lockedSeeds.has(b.seed)).toBe(false);
    }
    expect(LOCKED_DOORS.length).toBeGreaterThan(0);
  });

  it('finds a locked door only when no open door is in reach', () => {
    const locked = LOCKED_DOORS[0];
    if (locked === undefined) throw new Error('no locked door');
    expect(lockedDoorAt(locked.at)?.building.seed).toBe(locked.building.seed);
    for (const d of BUILDING_DOORS) expect(lockedDoorAt(d.at)).toBeNull();
  });

  it('puts the friend in every friend\'s home, with a clear place to talk to them', () => {
    for (const h of HOMES.filter((x) => x.owner !== 'you')) {
      const layout = layoutFor('friendHome', h.building.seed);
      expect(layoutProblems('friendHome', layout)).toEqual([]);
      const spot = layout.spots.find((s) => s.kind === 'friend');
      if (spot === undefined) throw new Error('no friend spot');
      expect(layout.furniture.some((f) => f.piece === 'host' && f.c === spot.c && f.r === spot.r - 1)).toBe(true);
    }
    for (let seed = 1; seed <= 200; seed++) expect(generateLayout('friendHome', seed).spots.filter((s) => s.kind === 'friend')).toHaveLength(1);
  });

  it('refuses tuning that gives one owner two homes', () => {
    const twice = { homes: [{ c0: 1, r0: 1, owner: 'teo' }, { c0: 2, r0: 2, owner: 'teo' }], friends: HOMES_FRIENDS };
    expect(HomesTuningSchema.safeParse(twice).success).toBe(false);
  });
});

const HOMES_FRIENDS = {
  teo: { name: 'Teo', seat: 1, hat: '', shades: '', chats: 1 },
  ivy: { name: 'Ivy', seat: 2, hat: '', shades: '', chats: 1 },
};

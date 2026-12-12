import { beachUnlock } from '@byzantine-council/shared/city';
import { ISLANDS } from '@byzantine-council/shared/progression';
import { describe, expect, it } from 'vitest';
import { FERRY_PORTS, PORT_NAMES, departures, isExplorePort, isFerryPort, isTown } from '../src/ferry/routes.js';

describe('departures', () => {
  it('lists every other port and never the one you stand at', () => {
    for (const from of FERRY_PORTS) {
      const list = departures(from, 1, 0);
      expect(list.map((d) => d.to)).not.toContain(from);
      expect(new Set(list.map((d) => d.to)).size).toBe(list.length);
    }
  });

  it('puts the towns first', () => {
    expect(departures('mint', 1, 0).map((d) => d.to).slice(0, 2)).toEqual(['city', 'beach']);
    expect(departures('city', 1, 0)[0]?.to).toBe('beach');
  });

  it('always sails home to Port Concord and to Mint Island', () => {
    const list = departures('beach', 1, 0);
    expect(list.find((d) => d.to === 'city')?.open).toBe(true);
    expect(list.find((d) => d.to === 'mint')?.open).toBe(true);
  });

  it('keeps Beach Town shut until its unlock, by rank or by stars', () => {
    const need = beachUnlock();
    expect(departures('city', need.rank - 1, 0).find((d) => d.to === 'beach')?.open).toBe(false);
    expect(departures('city', need.rank, 0).find((d) => d.to === 'beach')?.open).toBe(true);
    expect(departures('city', 1, need.stars).find((d) => d.to === 'beach')?.open).toBe(true);
  });

  it('opens each explorer island at the same rank as the island map', () => {
    for (const island of ISLANDS.filter((i) => isFerryPort(i.id) && isExplorePort(i.id) && i.rank > 0)) {
      expect(departures('city', island.rank - 1, 0).find((d) => d.to === island.id)?.open).toBe(false);
      expect(departures('city', island.rank, 0).find((d) => d.to === island.id)?.open).toBe(true);
    }
  });

  it('opens every built island in explorer preview', () => {
    expect(departures('city', 1, 0, true).every((d) => d.open)).toBe(true);
  });
});

describe('ports', () => {
  it('tells towns from explorer islands', () => {
    expect(FERRY_PORTS.filter(isTown)).toEqual(['city', 'beach']);
    expect(FERRY_PORTS.filter(isExplorePort)).toEqual(['mint', 'signing', 'council', 'watchtower', 'reef']);
  });

  it('names each archipelago island as the island map does', () => {
    for (const island of ISLANDS) if (isFerryPort(island.id)) expect(PORT_NAMES[island.id]).toBe(island.name);
  });

  it('rejects ids that are not ports', () => {
    expect(isFerryPort('atlantis')).toBe(false);
    expect(isFerryPort('reef')).toBe(true);
  });
});

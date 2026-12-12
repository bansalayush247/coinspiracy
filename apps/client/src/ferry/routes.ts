// Where the ferry calls: the two town islands, where other guardians are, and the archipelago's explorer islands.
import { ferryOpenTo, type FerryIsland } from '@byzantine-council/shared/city';
import { ISLANDS, islandOpen } from '@byzantine-council/shared/progression';
import type { PreviewIslandId } from '../explore/islandObjectives.js';

/** Every port of call, towns first, then the archipelago in its order. */
export const FERRY_PORTS = ['city', 'beach', 'mint', 'signing', 'council', 'watchtower', 'reef'] as const;
/** A place the ferry sails to or from. */
export type FerryPort = (typeof FERRY_PORTS)[number];

/** The ports' names: proper names, the same in every language. */
export const PORT_NAMES: Readonly<Record<FerryPort, string>> = {
  city: 'Port Concord',
  beach: 'Beach Town',
  mint: 'Mint Island',
  signing: 'Signing Isle',
  council: 'Council Isle',
  watchtower: 'Watchtower Peaks',
  reef: 'Lightning Reef',
};

/** Each port's colour on the departures board and the pier sign, matching the island map. */
export const PORT_COLORS: Readonly<Record<FerryPort, number>> = {
  city: 0xffb86b,
  beach: 0xff9a6a,
  mint: 0x5fd3b0,
  signing: 0xffd27a,
  council: 0xa983ff,
  watchtower: 0x7fc8ff,
  reef: 0x4fa7cf,
};

/** One line on the departures board. */
export interface Departure {
  readonly to: FerryPort;
  readonly town: boolean;
  readonly open: boolean;
  readonly rank: number;
  readonly stars: number;
}

/** Whether a port is a town island with a shared room, as opposed to an explorer island played alone. */
export function isTown(port: FerryPort): port is FerryIsland {
  return port === 'city' || port === 'beach';
}

/** Whether a port is one of the explorer islands. */
export function isExplorePort(port: FerryPort): port is PreviewIslandId {
  return !isTown(port);
}

/** Whether a string names a port. */
export function isFerryPort(id: string): id is FerryPort {
  return (FERRY_PORTS as readonly string[]).includes(id);
}

/** The departures from a port for a guardian of this rank with these Academy stars; `all` opens every built island. */
export function departures(from: FerryPort, rank: number, stars: number, all = false): Departure[] {
  return FERRY_PORTS.filter((to) => to !== from).flatMap((to): Departure[] => {
    if (to === 'city') return [{ to, town: true, open: true, rank: 0, stars: 0 }];
    const island = ISLANDS.find((i) => i.id === to);
    if (island === undefined || !island.ready) return [];
    const open = all || (to === 'beach' ? ferryOpenTo('beach', rank, stars) : islandOpen(island, rank, stars));
    return [{ to, town: isTown(to), open, rank: island.rank, stars: island.stars }];
  });
}

// What the street sees through a building's windows: the room its door opens into, where that has a look of its own.
import { roomOf, shopTradeOf, type CityBuilding, type RoomKind, type ShopTrade } from '@byzantine-council/shared/city';
import type { Glimpse } from '../game/solid.js';

/** The room behind each trade's shop windows. */
export const TRADE_GLIMPSES: Readonly<Record<ShopTrade, Glimpse>> = { tailor: 'tailor', barber: 'barber', hats: 'hats', surf: 'surf', cafe: 'cafe' };

/** The room behind the windows of a building that opens into one of these, other than a shop. */
export const ROOM_GLIMPSES: Readonly<Partial<Record<RoomKind, Glimpse>>> = { arcade: 'arcade', fishMarket: 'fishStalls', electronics: 'electronics', hospital: 'ward', cityHall: 'council' };

/** The room seen through a building's windows, by the room its door opens into; undefined where that has no look of its own. */
export function glimpseOf(b: CityBuilding): Glimpse | undefined {
  const room = roomOf(b);
  if (room === 'shop') return TRADE_GLIMPSES[shopTradeOf(b.seed)];
  return room === null ? undefined : ROOM_GLIMPSES[room];
}

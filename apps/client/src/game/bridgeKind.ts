// What a bridge or pier is built of, told from the map alone, for everything that draws one.
import { tileAt, type CitadelMap } from '@byzantine-council/shared';

/** Boards on piles, or the street's own asphalt between stone sides. */
export type BridgeKind = 'timber' | 'road';

/**
 * A bridge tile is a road bridge when its deck runs straight from one `:` street tile to another; a deck that starts
 * from a pavement, or ends over the water, is a timber footbridge or pier.
 */
export function bridgeKindAt(map: CitadelMap, c: number, r: number): BridgeKind {
  const landing = (dc: number, dr: number): string => {
    let [x, y] = [c, r];
    while (tileAt(map, x, y) === '=') [x, y] = [x + dc, y + dr];
    return tileAt(map, x, y);
  };
  const street = (dc: number, dr: number): boolean => landing(dc, dr) === ':' && landing(-dc, -dr) === ':';
  return tileAt(map, c, r) === '=' && (street(1, 0) || street(0, 1)) ? 'road' : 'timber';
}

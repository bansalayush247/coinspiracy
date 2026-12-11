// A ready-made nickname for a first visit, so every menu button works on the first click.

/** Short call signs that read as names in every language the client ships; none is a story character. */
export const STARTER_NAMES = [
  'Heron',
  'Otter',
  'Puffin',
  'Marlin',
  'Coral',
  'Comet',
  'Nova',
  'Cedar',
  'Juniper',
  'Atlas',
  'Echo',
  'Kite',
  'Lumen',
  'Sparrow',
  'Pebble',
  'Orca',
] as const;

/** A name such as `Heron 42`: a call sign and a number from 10 to 99, picked with `random` (0 ≤ x < 1). */
export function starterNickname(random: () => number = Math.random): string {
  const name = STARTER_NAMES[Math.floor(random() * STARTER_NAMES.length)] ?? STARTER_NAMES[0];
  const number = 10 + Math.floor(random() * 90);
  return `${name} ${String(number)}`;
}

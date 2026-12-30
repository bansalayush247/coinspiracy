// What the slots of ships and dock gear are painted or made of. Their names say it: a finish and a colour, such as
// `rusty-c7503c`, as tools/blender/streetShips.py and tools/blender/dockyard.py put them together.
import type { SlotLook } from './sculpt.js';

const FINISHES: Readonly<Record<string, Omit<SlotLook, 'color'>>> = {
  plate: { stuff: 'paint', shine: 0.36 },
  gloss: { shine: 0.5 },
  wood: { stuff: 'leather', shine: 0.2 },
  deck: { stuff: 'leather', shine: 0.05 },
  cloth: { stuff: 'cloth' },
  sail: { stuff: 'cloth', glow: 0.14 },
  net: { stuff: 'straw' },
  metal: { metal: 1, shine: 0.5 },
  rubber: { stuff: 'leather', shine: 0.08 },
  matt: { shine: 0.06 },
  glass: { shine: 0.95 },
  cabin: { shine: 0.95 },
  lamp: { glow: 1, shine: 0.3 },
  // Painted steel left out in salt air, bare cast iron, and timber whose grain runs up a post, along a plank or
  // across it.
  rusty: { stuff: 'steel', shine: 0.28 },
  iron: { stuff: 'steel', shine: 0.16, metal: 0.35 },
  post: { stuff: 'post', shine: 0.06 },
  plank: { stuff: 'plank', shine: 0.06 },
  beam: { stuff: 'beam', shine: 0.06 },
  // Rock fresh from the quarry, whose foot stands in the sea.
  stone: { stuff: 'stone', shine: 0.06 },
  // Clear panes, and lamps that are only lit after dark.
  pane: { shine: 0.9, solid: 0.35 },
  night: { shine: 0.6 },
};
const LIT_CABIN: SlotLook = { color: 0xffd68c, glow: 1, shine: 0.25 };

/** The looks of slots named after their finish and colour; `dark` out, cabins and lamps are lit. */
export function finishLooks(slots: readonly string[], dark: boolean): Readonly<Record<string, SlotLook>> {
  return Object.fromEntries(slots.map((slot): [string, SlotLook] => {
    const [finish = '', color = ''] = slot.split('-');
    const made = FINISHES[finish];
    if (made === undefined || !/^[0-9a-f]{6}$/.test(color)) return [slot, { color: 0x808080 }];
    if (dark && finish === 'cabin') return [slot, LIT_CABIN];
    return [slot, { ...made, color: parseInt(color, 16), ...(dark && finish === 'night' ? { glow: 1 } : {}) }];
  }));
}

/** The names of the finishes there are. */
export const FINISH_NAMES: readonly string[] = Object.keys(FINISHES);

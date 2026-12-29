// The Chronicle's pictures, rendered by tools/blender/chronicle.py.
import fall from '../art/chronicle/fall.webp';
import hands from '../art/chronicle/hands.webp';
import reef from '../art/chronicle/reef.webp';
import rise from '../art/chronicle/rise.webp';
import scales from '../art/chronicle/scales.webp';
import seal from '../art/chronicle/seal.webp';
import storm from '../art/chronicle/storm.webp';
import town from '../art/chronicle/town.webp';
import { h } from '../ui/dom.js';
import type { Motif } from './chapters.js';

const PICTURES: Record<Motif, string> = { fall, seal, hands, scales, storm, reef, town, rise };
const WIDTH = 1040;
const HEIGHT = 520;

/** The chapter's picture; decorative, since the page beside it tells the same scene in words. */
export function illustration(motif: Motif): HTMLImageElement {
  const picture = h('img', 'story-picture');
  picture.alt = '';
  picture.width = WIDTH;
  picture.height = HEIGHT;
  picture.decoding = 'async';
  picture.src = PICTURES[motif];
  return picture;
}

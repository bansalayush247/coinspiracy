// The colouring people in the street are born with: their skin, and the lips, eyes and hair that go with it. It hangs on who
// somebody is and never on what they wear, so that nobody turns into someone else by putting on a hat.
import { mix } from '../game/palette.js';

/** A number that looks like chance but is always the same for the same person and question. */
export function chance(who: number, question: number): number {
  let h = Math.imul(who ^ (question * 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** One of a list, always the same for the same person and question. */
export const pickOf = <T>(list: readonly [T, ...T[]], who: number, question: number): T => list[chance(who, question) % list.length] ?? list[0];

/** What somebody's face and hands are coloured with. */
export interface Complexion {
  readonly skin: number;
  readonly lips: number;
  readonly iris: number;
  /** The colour their hair grows in. */
  readonly hair: number;
}

type Some = readonly [number, ...number[]];

interface Tone {
  readonly skin: number;
  readonly eyes: Some;
  readonly hair: Some;
}

const EYES = { umber: 0x2e1a10, brown: 0x4a2b17, hazel: 0x6e4c28, green: 0x5d6a42, blue: 0x54738a, grey: 0x68747c } as const;
const HAIRS = { black: 0x1c1718, soot: 0x2b2226, umber: 0x35251e, brown: 0x4a3022, chestnut: 0x6b4229, copper: 0x8a4f2c, straw: 0xb08a55, grey: 0x8f8a86, white: 0xcfcac2 } as const;
const DARK: Some = [HAIRS.black, HAIRS.black, HAIRS.soot, HAIRS.umber, HAIRS.soot, HAIRS.grey];
const BROWNS: Some = [HAIRS.black, HAIRS.soot, HAIRS.umber, HAIRS.brown, HAIRS.brown, HAIRS.chestnut, HAIRS.grey, HAIRS.white];
const LIGHT: Some = [HAIRS.umber, HAIRS.brown, HAIRS.chestnut, HAIRS.copper, HAIRS.straw, HAIRS.grey, HAIRS.white];

/** The skin tones of the island, from the palest to the deepest. */
export const TONES: readonly [Tone, ...Tone[]] = [
  { skin: 0xe2b99f, eyes: [EYES.blue, EYES.green, EYES.hazel, EYES.grey, EYES.brown], hair: LIGHT },
  { skin: 0xd6a688, eyes: [EYES.hazel, EYES.brown, EYES.blue, EYES.green], hair: LIGHT },
  { skin: 0xc99673, eyes: [EYES.brown, EYES.hazel, EYES.brown, EYES.green], hair: BROWNS },
  { skin: 0xba845e, eyes: [EYES.brown, EYES.umber, EYES.hazel], hair: BROWNS },
  { skin: 0xa8714c, eyes: [EYES.brown, EYES.umber, EYES.hazel], hair: DARK },
  { skin: 0x8c5a3b, eyes: [EYES.umber, EYES.brown], hair: DARK },
  { skin: 0x6f452e, eyes: [EYES.umber, EYES.brown], hair: DARK },
  { skin: 0x543325, eyes: [EYES.umber], hair: DARK },
];
const QUESTIONS = { tone: 2, hair: 4, iris: 7 } as const;
// The blood under the skin, which lips show most of.
const BLOOD = 0x8f3a38;
const LIPS = 0.34;

/** The colouring of the person this number stands for, in the skin `tone` they picked, counted from 1, if they did. */
export function complexionOf(who: number, tone = 0): Complexion {
  const { skin, eyes, hair } = TONES[tone - 1] ?? pickOf(TONES, who, QUESTIONS.tone);
  return { skin, lips: mix(skin, BLOOD, LIPS), iris: pickOf(eyes, who, QUESTIONS.iris), hair: pickOf(hair, who, QUESTIONS.hair) };
}

/** The number a name or any other text always gives, spread evenly. */
export function numberOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h ^= h >>> 15;
  return Math.imul(h, 0x2c1b3c6d) >>> 0;
}

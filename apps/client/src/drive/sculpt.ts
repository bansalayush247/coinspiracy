// Models made in Blender for the street: people, what they wear, and cars. Each file holds a few levels of detail of one
// model, as `encode` in tools/blender/sculpt.py writes them. The colours are the game's own: a model only says which of
// its slots, such as a robe or a pane of glass, every part belongs to.

/** The most slots and bones a model may have; the shader has room for no more. */
export const MOST = { slots: 16, bones: 12 } as const;

/** Bytes a point takes in one frame: where it is in the model's own steps (3 shorts) and which way it faces (2 bytes). */
export const MOVE_BYTES = 8;
/** Bytes a point keeps through all frames: its slot, how open it lies to the sky, its two bones, its share of the second. */
export const LOOK_BYTES = 8;

/** One level of detail, ready for the graphics card. */
export interface SculptLevel {
  readonly vertices: number;
  /** Every frame's points after each other, `MOVE_BYTES` each. */
  readonly moves: Uint8Array;
  readonly looks: Uint8Array;
  readonly indices: Uint16Array;
  /** How many of the indices are solid; those after them are see-through. */
  readonly solid: number;
}

/** A model: its levels of detail, most first. */
export interface Sculpt {
  readonly slots: readonly string[];
  readonly bones: readonly string[];
  /** The tiles one step of a point's place stands for. */
  readonly step: number;
  readonly frames: number;
  /** The ground it covers through all its frames, and how high it reaches, as made. */
  readonly box: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number; readonly top: number };
  readonly levels: readonly SculptLevel[];
}

const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0;
const isNames = (v: unknown, most: number): v is string[] => Array.isArray(v) && v.length > 0 && v.length <= most && v.every((n) => typeof n === 'string');

interface LevelHeader {
  readonly vertices: number;
  readonly indices: number;
  readonly solid: number;
}

const isLevel = ({ vertices, indices, solid }: Partial<LevelHeader>): boolean =>
  isCount(vertices) && vertices <= 0xffff && isCount(indices) && indices % 3 === 0 && typeof solid === 'number' && solid % 3 === 0 && solid >= 0 && solid <= indices;

interface Header {
  readonly slots: readonly string[];
  readonly bones: readonly string[];
  readonly step: number;
  readonly frames: number;
  readonly box: readonly number[];
  readonly levels: readonly LevelHeader[];
}

function headerOf(text: string): Header {
  const read = JSON.parse(text) as Partial<Header>;
  const { slots, bones, step, frames, box, levels } = read;
  const fits = isNames(slots, MOST.slots) && isNames(bones, MOST.bones) && typeof step === 'number' && step > 0 && isCount(frames)
    && box?.length === 5 && box.every((n) => Number.isFinite(n)) && levels !== undefined && levels.length > 0 && levels.every(isLevel);
  if (!fits) throw new Error('not a model');
  return { slots, bones, step, frames, box, levels };
}

/** Reads a model from an unpacked file. Throws if it is not one. */
export function readSculpt(file: ArrayBuffer): Sculpt {
  const long = new DataView(file).getUint32(0, true);
  const { slots, bones, step, frames, box, levels } = headerOf(new TextDecoder().decode(new Uint8Array(file, 4, long)));
  const bytes = new Uint8Array(file, 4 + long);
  const needed = levels.reduce((sum, { vertices, indices }) => sum + vertices * (5 + frames * 10) + indices * 2, 0);
  if (bytes.length !== needed) throw new Error('a model cut short');
  let at = 0;
  // A column's numbers are told as differences, all their low bytes before their high ones.
  const column = (count: number, each: (i: number, value: number) => void): void => {
    let value = 0;
    for (let i = 0; i < count; i++) {
      value = (value + (bytes[at + i] ?? 0) + ((bytes[at + count + i] ?? 0) << 8)) & 0xffff;
      each(i, value);
    }
    at += count * 2;
  };
  const read = levels.map(({ vertices, indices, solid }): SculptLevel => {
    const looks = new Uint8Array(vertices * LOOK_BYTES);
    for (let k = 0; k < 5; k++) {
      for (let i = 0; i < vertices; i++) looks[i * LOOK_BYTES + k] = bytes[at + i] ?? 0;
      at += vertices;
    }
    const moves = new Uint8Array(vertices * frames * MOVE_BYTES);
    const places = new Int16Array(moves.buffer);
    const facing = new Int8Array(moves.buffer);
    for (let k = 0; k < 5; k++) {
      const before = new Uint16Array(vertices);
      for (let f = 0; f < frames; f++) {
        column(vertices, (i, gap) => {
          const value = ((before[i] ?? 0) + gap) & 0xffff;
          before[i] = value;
          const point = f * vertices + i;
          if (k < 3) places[point * (MOVE_BYTES / 2) + k] = value;
          else facing[point * MOVE_BYTES + 3 + k] = value;
        });
      }
    }
    const list = new Uint16Array(indices);
    column(indices, (i, value) => { list[i] = value; });
    if (list.some((i) => i >= vertices)) throw new Error('a model with loose ends');
    return { vertices, moves, looks, indices: list, solid };
  });
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0, top = 0] = box;
  return { slots, bones, step, frames, box: { x0, y0, x1, y1, top }, levels: read };
}

/** What a surface is made of, by the number the shader knows it as. */
export const STUFFS = { plain: 0, cloth: 1, leather: 2, hair: 3, paint: 4, straw: 5, skin: 6, steel: 7, post: 8, plank: 9, beam: 10, stone: 11 } as const;
/** The name of what a surface is made of. */
export type Stuff = keyof typeof STUFFS;

/** How one slot of a model looks. */
export interface SlotLook {
  /** 0xRRGGBB. */
  readonly color: number;
  readonly stuff?: Stuff;
  /** How clearly it mirrors the sky and the sun, from 0 to 1. */
  readonly shine?: number;
  /** 1 for bare metal, whose mirrored light takes its colour. */
  readonly metal?: number;
  /** How far it stays lit after dark. */
  readonly glow?: number;
  /** How solid a see-through slot is. */
  readonly solid?: number;
}

/** How many numbers the shader is told of each slot. */
export const LOOK_FLOATS = 8;

/** The looks of a model's slots in the order it has them; a slot that is not named is left grey. */
export function looksOf(slots: readonly string[], looks: Readonly<Record<string, SlotLook>>): Float32Array {
  const out = new Float32Array(MOST.slots * LOOK_FLOATS);
  slots.forEach((name, i) => {
    const { color, stuff = 'plain', shine = 0, metal = 0, glow = 0, solid = 1 } = looks[name] ?? { color: 0x808080 };
    out.set([((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, STUFFS[stuff], shine, metal, glow, solid], i * LOOK_FLOATS);
  });
  return out;
}

/** How many numbers a bone is held by: three rows of a turn, a stretch and a move. */
export const BONE_FLOATS = 12;
const AT_REST = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] as const;

/** Every bone at rest, to be moved with `setBone`. */
export function bonesAtRest(): Float32Array {
  const out = new Float32Array(MOST.bones * BONE_FLOATS);
  for (let i = 0; i < MOST.bones; i++) out.set(AT_REST, i * BONE_FLOATS);
  return out;
}

// Unpacks what was packed when the model was made; browsers have had this since 2023.
async function unpacked(answer: Response): Promise<ArrayBuffer> {
  if (answer.body === null) throw new Error('an empty model');
  return new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

// Asked for only when needed, since the tools that read the drawings run where there is no Vite.
const urls = (): Readonly<Record<string, string>> => import.meta.glob<string>('../art/sculpts/*.bin', { eager: true, query: '?url', import: 'default' });

/** Fetches a model by the name of its file. */
export async function fetchSculpt(name: string, signal?: AbortSignal): Promise<Sculpt> {
  const url = urls()[`../art/sculpts/${name}.bin`];
  if (url === undefined) throw new Error(`no ${name}.bin`);
  const answer = await fetch(url, signal === undefined ? {} : { signal });
  if (!answer.ok) throw new Error(`${name}.bin: ${String(answer.status)}`);
  return readSculpt(await unpacked(answer));
}

// The books on Port Concord's shelves, in the player's language. English is bundled; another language's books load
// when that language is picked, and any book it lacks reads in English.
import { z } from 'zod';
import english from './books.en.json' with { type: 'json' };
import { getLocale, onLocaleChange, type Locale } from './index.js';

/** The primers on how a federation keeps money safe, which any shelf may hold. */
export const PRIMER_IDS = ['generals', 'third', 'blind', 'twice', 'powers', 'keepers', 'gateways', 'backups'] as const;
/** The books only a home keeps. */
export const HOME_BOOK_IDS = ['harbourTales', 'gullSongs', 'saltKitchen', 'lighthouseKid', 'nightFerry', 'gullmoorGuide'] as const;
/** The books City Hall keeps. */
export const CIVIC_BOOK_IDS = ['charter', 'harbourHistory', 'councilMinutes', 'mintAudit', 'harbourByelaws'] as const;
/** The books an office keeps. */
export const OFFICE_BOOK_IDS = ['tideTables', 'ledgerCraft', 'merchantLetters', 'cipherNotes', 'portDirectory'] as const;
/** Every book a shelf can hold. */
export const BOOK_IDS = [...PRIMER_IDS, ...HOME_BOOK_IDS, ...CIVIC_BOOK_IDS, ...OFFICE_BOOK_IDS] as const;
/** A book on the shelves. */
export type BookId = (typeof BOOK_IDS)[number];

const BookSchema = z.strictObject({
  title: z.string().min(1).max(80),
  author: z.string().min(1).max(60),
  pages: z.array(z.string().min(1).max(600)).min(1).max(12),
});
/** One book's words: its title, who wrote it, and its pages. */
export type Book = z.infer<typeof BookSchema>;
type Shelf = Partial<Record<BookId, Book>>;

const ENGLISH: Readonly<Record<BookId, Book>> = z.record(z.enum(BOOK_IDS), BookSchema).parse(english);
const ShelfSchema = z.partialRecord(z.enum(BOOK_IDS), BookSchema);

/** Each book's cover colour on the shelf. */
export const BOOK_COLORS: Readonly<Record<BookId, string>> = {
  generals: '#b8564a',
  third: '#3f7f8a',
  blind: '#4a4e8f',
  twice: '#a8823a',
  powers: '#5f8f4e',
  keepers: '#7a4a7e',
  gateways: '#3c7fa6',
  backups: '#6f5c43',
  harbourTales: '#c46a3c',
  gullSongs: '#6f9fbf',
  saltKitchen: '#d19a3e',
  lighthouseKid: '#d4584f',
  nightFerry: '#2f4566',
  gullmoorGuide: '#4f8c76',
  charter: '#8a3b3b',
  harbourHistory: '#5d6f4a',
  councilMinutes: '#6b5a8e',
  mintAudit: '#8f6b32',
  harbourByelaws: '#5a4e7c',
  tideTables: '#2f7f86',
  ledgerCraft: '#4f5a3a',
  merchantLetters: '#9a6b47',
  cipherNotes: '#3d5875',
  portDirectory: '#9c5a4a',
};

const LOADERS: Readonly<Partial<Record<Locale, () => Promise<unknown>>>> = {
  es: async () => (await import('./books.es.json')).default,
  fr: async () => (await import('./books.fr.json')).default,
  sw: async () => (await import('./books.sw.json')).default,
  ha: async () => (await import('./books.ha.json')).default,
  zu: async () => (await import('./books.zu.json')).default,
  hi: async () => (await import('./books.hi.json')).default,
};

const loaded = new Map<Locale, Shelf>();
const loading = new Map<Locale, Promise<void>>();

/** Loads a language's books, once; resolves at once for English, a language already in, or one that failed to load. */
export function loadBooks(locale: Locale = getLocale()): Promise<void> {
  const load = LOADERS[locale];
  if (load === undefined || loaded.has(locale)) return Promise.resolve();
  let pending = loading.get(locale);
  if (pending === undefined) {
    pending = load()
      .then((raw) => {
        const shelf = ShelfSchema.safeParse(raw);
        loaded.set(locale, shelf.success ? shelf.data : {});
      })
      .catch(() => {
        loading.delete(locale);
      });
    loading.set(locale, pending);
  }
  return pending;
}

/** A book in the player's language, or in English if that language does not have it yet. */
export function bookText(id: BookId): Book {
  return loaded.get(getLocale())?.[id] ?? ENGLISH[id];
}

// A heading is a short first sentence that names the page: a chapter, an article or an item, or words in Title Case.
const NAMED = /^(Chapter|Article|Item|Addendum|Preamble)\b/;
const FIRST = /^([^.!?\n]{2,56})\.\s/;

/** Whether a page of a book opens with a heading. Judged on the English, so a page is headed the same in every language. */
export function pageHeaded(id: BookId, page: number): boolean {
  const first = FIRST.exec(ENGLISH[id].pages[page] ?? '')?.[1];
  if (first === undefined) return false;
  if (NAMED.test(first)) return true;
  const words = first.replace(/\([^)]*\)/g, ' ').split(/[\s,:&]+/).filter((w) => w.length >= 5);
  return words.every((w) => /^\p{Lu}/u.test(w));
}

onLocaleChange(() => {
  void loadBooks();
});

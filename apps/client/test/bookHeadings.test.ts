import { describe, expect, it } from 'vitest';
import { BOOK_IDS, bookText, pageHeaded, type BookId } from '../src/i18n/books.js';

const pages = (id: BookId): number[] => bookText(id).pages.map((_, i) => i);

describe('page headings', () => {
  it('head every page of a book made of named parts', () => {
    for (const id of ['saltKitchen', 'nightFerry', 'charter', 'tideTables', 'mintAudit', 'cipherNotes', 'portDirectory'] as const) {
      expect(pages(id).every((i) => pageHeaded(id, i)), id).toBe(true);
    }
  });

  it('leave a primer’s plain sentences alone', () => {
    for (const id of ['generals', 'third', 'blind', 'twice', 'powers', 'keepers', 'gateways', 'backups'] as const) {
      expect(pages(id).some((i) => pageHeaded(id, i)), id).toBe(false);
    }
  });

  it('tell a heading from a short opening sentence in the same book', () => {
    expect(pageHeaded('lighthouseKid', 2)).toBe(false);
    expect(pageHeaded('councilMinutes', 0)).toBe(false);
    expect(pageHeaded('councilMinutes', 1)).toBe(true);
    expect(pageHeaded('merchantLetters', 1)).toBe(false);
    expect(pageHeaded('merchantLetters', 5)).toBe(true);
    expect(pageHeaded('ledgerCraft', 0)).toBe(false);
    expect(pageHeaded('ledgerCraft', 1)).toBe(true);
  });

  it('never head a page that is not there', () => {
    for (const id of BOOK_IDS) expect(pageHeaded(id, bookText(id).pages.length)).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { SAVE_CODE_ALPHABET, SAVE_CODE_BITS, SAVE_CODE_LENGTH, SaveCodeIssuedSchema, SaveCodeRedeemSchema, formatSaveCode, normalizeSaveCode } from '../src/saveCode.js';

const CODE = 'K7QX9MPRW4TZ2HNBCDEF';

describe('save codes', () => {
  it('use an alphabet without look-alike characters and carry at least 80 bits', () => {
    for (const ch of '01OIL') expect(SAVE_CODE_ALPHABET).not.toContain(ch);
    expect(new Set(SAVE_CODE_ALPHABET).size).toBe(SAVE_CODE_ALPHABET.length);
    expect(SAVE_CODE_BITS).toBeGreaterThanOrEqual(80);
    expect(SAVE_CODE_LENGTH).toBe(20);
  });

  it('read any case, spaces and dashes', () => {
    expect(normalizeSaveCode(CODE)).toBe(CODE);
    expect(normalizeSaveCode('k7qx-9mpr-w4tz-2hnb-cdef')).toBe(CODE);
    expect(normalizeSaveCode('  K7QX 9MPR\tW4TZ  2HNB–CDEF ')).toBe(CODE);
    expect(normalizeSaveCode(formatSaveCode(CODE))).toBe(CODE);
  });

  it('refuse text that cannot be a code', () => {
    expect(normalizeSaveCode('')).toBeNull();
    expect(normalizeSaveCode(CODE.slice(1))).toBeNull();
    expect(normalizeSaveCode(`${CODE}2`)).toBeNull();
    expect(normalizeSaveCode(`O${CODE.slice(1)}`)).toBeNull();
    expect(normalizeSaveCode(`1${CODE.slice(1)}`)).toBeNull();
    expect(normalizeSaveCode(`${CODE.slice(0, 19)}é`)).toBeNull();
    expect(normalizeSaveCode(`${CODE}${' '.repeat(60)}`)).toBeNull();
  });

  it('show codes in groups of four', () => {
    expect(formatSaveCode(CODE)).toBe('K7QX-9MPR-W4TZ-2HNB-CDEF');
    expect(SaveCodeIssuedSchema.safeParse({ code: 'K7QX-9MPR-W4TZ-2HNB-CDEF', createdAt: 1 }).success).toBe(true);
    expect(SaveCodeIssuedSchema.safeParse({ code: CODE, createdAt: 1 }).success).toBe(false);
    expect(SaveCodeRedeemSchema.safeParse({ code: CODE, extra: 1 }).success).toBe(false);
    expect(SaveCodeRedeemSchema.safeParse({ code: 'x'.repeat(65) }).success).toBe(false);
  });
});

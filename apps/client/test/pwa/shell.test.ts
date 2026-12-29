import { describe, expect, it } from 'vitest';
import { shellFromBundle, type ShellAsset, type ShellFile } from '../../src/pwa/shell.js';

const picture = (fileName: string, from: string): ShellAsset => ({ type: 'asset', fileName, source: '', originalFileNames: [from] });

const bundle: Readonly<Record<string, ShellFile>> = {
  'assets/index-aaaaaaaa.js': {
    type: 'chunk',
    fileName: 'assets/index-aaaaaaaa.js',
    isEntry: true,
    imports: [],
    code: '',
    viteMetadata: { importedCss: new Set(), importedAssets: new Set(['assets/council-bbbbbbbb.webp', 'assets/storm-cccccccc.webp', 'assets/60-dddddddd.webp', 'assets/turf-eeeeeeee.webp']) },
  },
  'assets/council-bbbbbbbb.webp': picture('assets/council-bbbbbbbb.webp', 'src/art/menu/council.webp'),
  'assets/storm-cccccccc.webp': picture('assets/storm-cccccccc.webp', 'src/art/chronicle/storm.webp'),
  'assets/60-dddddddd.webp': picture('assets/60-dddddddd.webp', 'src/art/city/60.webp'),
  'assets/turf-eeeeeeee.webp': picture('assets/turf-eeeeeeee.webp', 'src/art/ground/turf.webp'),
};

describe('app shell', () => {
  it('keeps the menu and Chronicle pictures for offline use, and leaves the world to be fetched later', () => {
    expect(shellFromBundle(bundle, 'assets').files).toEqual(['assets/council-bbbbbbbb.webp', 'assets/index-aaaaaaaa.js', 'assets/storm-cccccccc.webp']);
  });

  it('still lets every hashed picture be kept once it has been fetched', () => {
    expect(shellFromBundle(bundle, 'assets').hashed).toHaveLength(5);
  });
});

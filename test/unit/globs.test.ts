import { describe, expect, it } from 'vitest';
import { normalizeExcludeGlob } from '../../src/indexer/globs.js';

describe('normalizeExcludeGlob', () => {
  // --- PR #24 review regressions (F#8) ---

  it('F#8: trailing-slash dot-dirs route to `dir` bucket (not extension)', () => {
    // Pre-fix: `.vercel/` → strip `/` → starts with `.` → extension bucket.
    // User intent "exclude the directory" was silently ignored.
    expect(normalizeExcludeGlob('.vercel/')).toEqual({ kind: 'dir', value: '.vercel' });
    expect(normalizeExcludeGlob('.next/')).toEqual({ kind: 'dir', value: '.next' });
    expect(normalizeExcludeGlob('.turbo/')).toEqual({ kind: 'dir', value: '.turbo' });
    expect(normalizeExcludeGlob('.serverless/')).toEqual({ kind: 'dir', value: '.serverless' });
  });

  it('F#8: trailing-slash non-dot dirs route to `dir` bucket too', () => {
    expect(normalizeExcludeGlob('dist/')).toEqual({ kind: 'dir', value: 'dist' });
    expect(normalizeExcludeGlob('build/')).toEqual({ kind: 'dir', value: 'build' });
    expect(normalizeExcludeGlob('vendor\\')).toEqual({ kind: 'dir', value: 'vendor' });
  });
});

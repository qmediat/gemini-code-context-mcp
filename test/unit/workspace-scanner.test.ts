import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clearHashCache } from '../../src/indexer/hasher.js';
import { scanWorkspace } from '../../src/indexer/workspace-scanner.js';

describe('workspace scanner', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'gcctx-scan-'));
    clearHashCache();
  });

  afterEach(() => {
    clearHashCache();
  });

  // --- PR #24 round-4 regressions (eager-path case-insensitive closure) ---

  it('R4#1: excludes `NODE_MODULES/` (mixed-case) on case-insensitive FS', async () => {
    // Simulates macOS (APFS) / Windows (NTFS) where `Node_Modules/` and
    // `node_modules/` resolve to the same inode. Before round-4 the eager
    // scanner iterated in with strict `===`/`startsWith` and uploaded the
    // entire dir to Gemini.
    writeFileSync(join(root, 'index.ts'), 'export const a = 1;');
    mkdirSync(join(root, 'Node_Modules', 'dep'), { recursive: true });
    writeFileSync(join(root, 'Node_Modules', 'dep', 'pkg.ts'), 'export const bad = 1;');

    const result = await scanWorkspace(root, { maxFiles: 1000, maxFileSizeBytes: 100_000 });
    const paths = result.files.map((f) => f.relpath).sort();
    expect(paths).toEqual(['index.ts']);
  });

  it('R4#1: excludes mixed-case lockfile basename (PACKAGE-LOCK.JSON)', async () => {
    // Mirror-image test on the filename side.
    writeFileSync(join(root, 'index.ts'), 'export const a = 1;');
    writeFileSync(join(root, 'PACKAGE-LOCK.JSON'), '{}');

    const result = await scanWorkspace(root, { maxFiles: 1000, maxFileSizeBytes: 100_000 });
    const paths = result.files.map((f) => f.relpath).sort();
    expect(paths).toEqual(['index.ts']);
  });
});

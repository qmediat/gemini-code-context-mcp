/**
 * Verdicts of `uploadWorkspaceFiles` on the Files API uploads and the manifest rows (no network): a fresh stored
 * upload is reused, one near its expiry is re-uploaded, one upload serves equal content, a failed upload is collected.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { GoogleGenAI } from '@google/genai';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uploadWorkspaceFiles } from '../../src/cache/files-uploader.js';
import type { ScannedFile } from '../../src/indexer/workspace-scanner.js';
import { ManifestDb } from '../../src/manifest/db.js';
import { logger } from '../../src/utils/logger.js';
import type { ProgressEmitter } from '../../src/utils/progress.js';

function mkEmitter(): ProgressEmitter {
  return { emit: vi.fn(), stop: vi.fn() };
}

function mkScanned(relpath: string, hash: string, abs: string, size = 100): ScannedFile {
  // v1.13.0 round-2 polish (R2-7): include `mtimeMs` and `memoHit` so the
  // fixture matches the `ScannedFile` interface shape. Tests are excluded
  // from typecheck (`tsconfig.json:exclude`), so omitting these fields used
  // to silently survive — but a future test that reads `entry.file.mtimeMs`
  // (e.g. asserting the uploader populates `files.mtime_ms`) would otherwise
  // surprise contributors with a NULL column on these fixtures.
  return { relpath, contentHash: hash, absolutePath: abs, size, mtimeMs: 0, memoHit: false };
}

function mkClient(uploadImpl: (params: unknown) => Promise<{ uri?: string; name?: string }>) {
  return {
    files: { upload: vi.fn(uploadImpl) },
  } as unknown as GoogleGenAI;
}

describe('uploadWorkspaceFiles', () => {
  let tmp: string;
  let db: ManifestDb;
  const workspaceRoot = '/test/wks';

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'gcctx-uploader-'));
    db = new ManifestDb(join(tmp, 'manifest.db'));
    db.upsertWorkspace({
      workspaceRoot,
      filesHash: 'h0',
      model: 'm',
      systemPromptHash: '',
      cacheId: null,
      cacheExpiresAt: null,
      fileIds: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });

  afterEach(() => {
    db.close();
    rmSync(tmp, { recursive: true, force: true });
  });

  it('reuses an existing fresh upload by content hash (no client.files.upload call)', async () => {
    const now = Date.now();
    db.upsertFile({
      workspaceRoot,
      relpath: 'a.ts',
      contentHash: 'hashA',
      fileId: 'https://generativelanguage.googleapis.com/v1beta/files/old',
      uploadedAt: now - 60 * 1000,
      expiresAt: now + 24 * 3600 * 1000, // 24 h left → safe
    });
    const client = mkClient(async () => {
      throw new Error('should not upload');
    });
    const file = join(tmp, 'a.ts');
    writeFileSync(file, 'x');

    const result = await uploadWorkspaceFiles({
      client,
      manifest: db,
      workspaceRoot,
      files: [mkScanned('a.ts', 'hashA', file)],
      emitter: mkEmitter(),
    });

    expect(result.reusedCount).toBe(1);
    expect(result.uploadedCount).toBe(0);
    expect(client.files.upload).not.toHaveBeenCalled();
    // Reuse path preserves the original upload identity.
    expect(result.files[0]?.fileId).toBe(
      'https://generativelanguage.googleapis.com/v1beta/files/old',
    );
  });

  it('re-uploads when an existing row expires within the cache-build safety margin (< 2 h)', async () => {
    const now = Date.now();
    db.upsertFile({
      workspaceRoot,
      relpath: 'b.ts',
      contentHash: 'hashB',
      fileId: 'https://generativelanguage.googleapis.com/v1beta/files/expiring-soon',
      uploadedAt: now - 46 * 3600 * 1000,
      expiresAt: now + 30 * 60 * 1000, // 30 min left → unsafe
    });
    const client = mkClient(async () => ({
      uri: 'https://generativelanguage.googleapis.com/v1beta/files/fresh',
    }));
    const file = join(tmp, 'b.ts');
    writeFileSync(file, 'x');

    const result = await uploadWorkspaceFiles({
      client,
      manifest: db,
      workspaceRoot,
      files: [mkScanned('b.ts', 'hashB', file)],
      emitter: mkEmitter(),
    });

    expect(result.uploadedCount).toBe(1);
    expect(result.reusedCount).toBe(0);
    expect(client.files.upload).toHaveBeenCalledTimes(1);
    expect(result.files[0]?.fileId).toBe(
      'https://generativelanguage.googleapis.com/v1beta/files/fresh',
    );
  });

  it('in-batch dedup: two files with the same hash share one upload call', async () => {
    const uploadFn = vi.fn(async () => ({
      uri: 'https://generativelanguage.googleapis.com/v1beta/files/shared',
    }));
    const client = { files: { upload: uploadFn } } as unknown as GoogleGenAI;
    const f1 = join(tmp, 'first.ts');
    const f2 = join(tmp, 'duplicate.ts');
    writeFileSync(f1, 'same');
    writeFileSync(f2, 'same');

    const result = await uploadWorkspaceFiles({
      client,
      manifest: db,
      workspaceRoot,
      files: [mkScanned('first.ts', 'hashSAME', f1), mkScanned('duplicate.ts', 'hashSAME', f2)],
      emitter: mkEmitter(),
      concurrency: 4,
    });

    // First wins as upload, second reuses in-batch.
    expect(uploadFn).toHaveBeenCalledTimes(1);
    expect(result.uploadedCount).toBe(1);
    expect(result.reusedCount).toBe(1);
    expect(result.files).toHaveLength(2);
    // Both rows resolve to the SAME fileId (the shared upload).
    expect(result.files[0]?.fileId).toBe(result.files[1]?.fileId);
  });

  it('captures per-file upload failures in failures[] without throwing the whole batch', async () => {
    const uploadFn = vi.fn(async (params: { file: string }) => {
      if (params.file.includes('bad')) {
        throw new Error('quota exceeded');
      }
      return { uri: `https://generativelanguage.googleapis.com/v1beta/files/${params.file}` };
    });
    const client = { files: { upload: uploadFn } } as unknown as GoogleGenAI;

    const ok = join(tmp, 'good.ts');
    const bad = join(tmp, 'bad.ts');
    writeFileSync(ok, 'a');
    writeFileSync(bad, 'b');

    const result = await uploadWorkspaceFiles({
      client,
      manifest: db,
      workspaceRoot,
      files: [mkScanned('good.ts', 'hashOK', ok), mkScanned('bad.ts', 'hashBAD', bad)],
      emitter: mkEmitter(),
    });

    expect(result.uploadedCount).toBe(1);
    expect(result.failedCount).toBe(1);
    expect(result.failures).toEqual([{ relpath: 'bad.ts', error: 'quota exceeded' }]);
    // Successful file lands in `files[]`; failed file is dropped.
    expect(result.files).toHaveLength(1);
    expect(result.files[0]?.relpath).toBe('good.ts');
  });

  it('captures "no identifier" SDK responses as failures (does not throw the batch)', async () => {
    const client = mkClient(async () => ({}));
    const file = join(tmp, 'orphan.ts');
    writeFileSync(file, 'z');

    const result = await uploadWorkspaceFiles({
      client,
      manifest: db,
      workspaceRoot,
      files: [mkScanned('orphan.ts', 'hashZ', file)],
      emitter: mkEmitter(),
    });

    // Pool collects the throw as a failure, not a thrown promise.
    expect(result.failedCount).toBe(1);
    expect(result.failures[0]?.error).toMatch(/no identifier/);
  });

  // v1.13.0 round-2 (FN3, gemini P1): mid-pool aborts must NOT spam
  // `logger.warn('upload failed for X')` for every queued task that didn't
  // start. Pre-fix a 100-file workspace aborted at completed=10 produced
  // ~90 misleading warns before the post-pool guard re-threw signal.reason.
  it('FN3 fix: mid-pool abort suppresses per-task warn-log + failures-collection spam', async () => {
    let uploadCount = 0;
    const controller = new AbortController();
    const canonicalReason = new DOMException('Timed out', 'TimeoutError');
    Object.assign(canonicalReason, { timeoutKind: 'total' as const });

    const upload = vi.fn(async (_params: unknown) => {
      uploadCount += 1;
      if (uploadCount === 1) {
        controller.abort(canonicalReason);
      }
      return { uri: `https://example.invalid/files/${uploadCount}` };
    });
    const client = mkClient(upload);

    // 30 files, concurrency 1 — first upload fires abort, remaining ~29 hit
    // the per-task guard. Pre-fix: 29 warns. Post-fix: 0 warns.
    const files = Array.from({ length: 30 }, (_, i) => {
      const f = join(tmp, `spam${i}.ts`);
      writeFileSync(f, String(i));
      return mkScanned(`spam${i}.ts`, `spam${i}`, f);
    });

    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});

    await expect(
      uploadWorkspaceFiles({
        client,
        manifest: db,
        workspaceRoot,
        files,
        emitter: mkEmitter(),
        concurrency: 1,
        signal: controller.signal,
      }),
    ).rejects.toBe(canonicalReason);

    // CORE assertion: zero "upload failed" warns from abort-induced rejections.
    const uploadFailedWarns = warnSpy.mock.calls
      .map((args) => String(args[0] ?? ''))
      .filter((msg) => msg.startsWith('upload failed for '));
    expect(uploadFailedWarns).toHaveLength(0);

    warnSpy.mockRestore();
  });
});

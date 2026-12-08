/**
 * Verdicts of `TtlWatcher` on the remote Context Cache TTL and the manifest row: what `caches.update` is sent and
 * what expiry is stored (a TTL under 60 s as 60 s), a cache the manifest no longer names is not extended, a cache
 * Google no longer has is dropped from the manifest, a transient failure keeps the row.
 *
 * `tick()` and the `hot` map are private: the cast is intentional, the decision is pinned on the real map state.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { GoogleGenAI } from '@google/genai';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TtlWatcher } from '../../src/cache/ttl-watcher.js';
import { ManifestDb } from '../../src/manifest/db.js';

interface PrivateTick {
  tick(): Promise<void>;
}

function mkClient(updateImpl: (params: unknown) => Promise<unknown>): GoogleGenAI {
  return {
    caches: { update: vi.fn(updateImpl) },
  } as unknown as GoogleGenAI;
}

describe('TtlWatcher', () => {
  let tmp: string;
  let db: ManifestDb;
  const ws = '/test/wks';
  const cacheId = 'cachedContents/abc';

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'gcctx-ttlw-'));
    db = new ManifestDb(join(tmp, 'manifest.db'));
  });

  afterEach(() => {
    db.close();
    rmSync(tmp, { recursive: true, force: true });
  });

  function seedHot(args: { now: number; ttlMs: number; ttlSeconds: number }): TtlWatcher {
    db.upsertWorkspace({
      workspaceRoot: ws,
      filesHash: 'h',
      model: 'm',
      systemPromptHash: '',
      cacheId,
      cacheExpiresAt: args.now + args.ttlMs,
      fileIds: [],
      createdAt: args.now,
      updatedAt: args.now,
    });
    const client = mkClient(async () => ({}));
    const watcher = new TtlWatcher(client, db);
    watcher.markHot(ws, cacheId, args.ttlSeconds);
    return watcher;
  }

  it('refreshes a hot cache that expires within REFRESH_IF_EXPIRES_WITHIN_MS', async () => {
    const now = Date.now();
    // 5 min until expiry → inside refresh window (15 min).
    const watcher = seedHot({ now, ttlMs: 5 * 60 * 1000, ttlSeconds: 3600 });
    const client = (watcher as unknown as { client: GoogleGenAI }).client;

    await (watcher as unknown as PrivateTick).tick();

    expect(client.caches.update).toHaveBeenCalledWith({
      name: cacheId,
      config: { ttl: '3600s' },
    });
    const after = db.getWorkspace(ws);
    // Manifest writeback advances cacheExpiresAt by ttlSeconds.
    expect(after?.cacheExpiresAt).toBeGreaterThan(now + 5 * 60 * 1000);
  });

  it('a TTL under 60 s is refreshed as 60 s, the TTL the cache was created with', async () => {
    const now = Date.now();
    const watcher = seedHot({ now, ttlMs: 5 * 60 * 1000, ttlSeconds: 30 });
    const client = (watcher as unknown as { client: GoogleGenAI }).client;

    await (watcher as unknown as PrivateTick).tick();

    expect(client.caches.update).toHaveBeenCalledWith({ name: cacheId, config: { ttl: '60s' } });
  });

  it('an update answered without an expiry stores 60 s from now for a TTL of 30', async () => {
    const now = Date.parse('2026-11-18T12:00:00.000Z');
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      const watcher = seedHot({ now, ttlMs: 5 * 60 * 1000, ttlSeconds: 30 });

      await (watcher as unknown as PrivateTick).tick();

      expect(db.getWorkspace(ws)?.cacheExpiresAt).toBe(now + 60_000);
    } finally {
      clock.mockRestore();
    }
  });

  it('stores the expiry the API answered, on the row as it stands after the round-trip', async () => {
    const now = Date.now();
    const watcher = seedHot({ now, ttlMs: 3 * 60 * 1000, ttlSeconds: 3600 });
    const client = (watcher as unknown as { client: GoogleGenAI }).client;
    const answeredExpiry = now + 3_000_000;
    vi.mocked(client.caches.update).mockImplementation(async () => {
      // the row is rewritten while the refresh is on the wire
      const row = db.getWorkspace(ws);
      if (row) db.upsertWorkspace({ ...row, filesHash: 'rewritten' });
      return { expireTime: new Date(answeredExpiry).toISOString() } as never;
    });

    await watcher.keepAlive(ws, cacheId, 3600);

    const after = db.getWorkspace(ws);
    expect(after?.cacheExpiresAt).toBe(answeredExpiry);
    expect(after?.filesHash).toBe('rewritten');
  });

  it('evicts cold workspaces (last used > HOT_WINDOW_MS ago) without calling caches.update', async () => {
    const now = Date.now();
    const watcher = seedHot({ now, ttlMs: 5 * 60 * 1000, ttlSeconds: 3600 });
    const client = (watcher as unknown as { client: GoogleGenAI }).client;
    // Force lastUsed into the past beyond HOT_WINDOW_MS (10 min).
    const hot = (watcher as unknown as { hot: Map<string, { lastUsed: number }> }).hot;
    const entry = hot.get(ws);
    if (entry) entry.lastUsed = now - 11 * 60 * 1000;

    await (watcher as unknown as PrivateTick).tick();

    expect(client.caches.update).not.toHaveBeenCalled();
    expect(hot.has(ws)).toBe(false);
  });

  it('evicts when manifest cache_id no longer matches (external rebuild)', async () => {
    const now = Date.now();
    const watcher = seedHot({ now, ttlMs: 5 * 60 * 1000, ttlSeconds: 3600 });
    // Simulate an external rebuild: manifest now has a different cacheId.
    db.upsertWorkspace({
      workspaceRoot: ws,
      filesHash: 'h',
      model: 'm',
      systemPromptHash: '',
      cacheId: 'cachedContents/different',
      cacheExpiresAt: now + 10 * 60 * 1000,
      fileIds: [],
      createdAt: now,
      updatedAt: now,
    });
    const client = (watcher as unknown as { client: GoogleGenAI }).client;

    await (watcher as unknown as PrivateTick).tick();

    expect(client.caches.update).not.toHaveBeenCalled();
    const hot = (watcher as unknown as { hot: Map<string, unknown> }).hot;
    expect(hot.has(ws)).toBe(false);
  });

  it('drops entry + nulls manifest cacheId on 404 / NOT_FOUND from caches.update', async () => {
    const now = Date.now();
    db.upsertWorkspace({
      workspaceRoot: ws,
      filesHash: 'h',
      model: 'm',
      systemPromptHash: '',
      cacheId,
      cacheExpiresAt: now + 5 * 60 * 1000,
      fileIds: [],
      createdAt: now,
      updatedAt: now,
    });
    const client = mkClient(async () => {
      throw new Error('404 NOT_FOUND: cachedContent does not exist');
    });
    const watcher = new TtlWatcher(client, db);
    watcher.markHot(ws, cacheId, 3600);

    await (watcher as unknown as PrivateTick).tick();

    const after = db.getWorkspace(ws);
    expect(after?.cacheId).toBeNull();
    expect(after?.cacheExpiresAt).toBeNull();
    const hot = (watcher as unknown as { hot: Map<string, unknown> }).hot;
    expect(hot.has(ws)).toBe(false);
  });

  it('keeps entry on transient (non-404) update failure', async () => {
    const now = Date.now();
    db.upsertWorkspace({
      workspaceRoot: ws,
      filesHash: 'h',
      model: 'm',
      systemPromptHash: '',
      cacheId,
      cacheExpiresAt: now + 5 * 60 * 1000,
      fileIds: [],
      createdAt: now,
      updatedAt: now,
    });
    const client = mkClient(async () => {
      throw new Error('500 internal');
    });
    const watcher = new TtlWatcher(client, db);
    watcher.markHot(ws, cacheId, 3600);

    await (watcher as unknown as PrivateTick).tick();

    const after = db.getWorkspace(ws);
    expect(after?.cacheId).toBe(cacheId); // unchanged
    const hot = (watcher as unknown as { hot: Map<string, unknown> }).hot;
    expect(hot.has(ws)).toBe(true); // still hot — will retry next tick
  });
});

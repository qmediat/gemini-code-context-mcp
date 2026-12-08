/**
 * Pre-flight workspace size guard (v1.5.0, `WORKSPACE_TOO_LARGE`).
 *
 * Verifies both `ask` and `code` fail-fast with a structured error when the
 * estimated input tokens exceed `inputTokenLimit * workspaceGuardRatio`,
 * WITHOUT calling into `prepareContext` / `generateContent` / the throttle.
 *
 * Background: before v1.5.0, an oversized workspace (e.g. a mid-size project 1.7M tokens
 * vs Gemini 1M context) dispatched the request anyway. Gemini returned
 * `400 INVALID_ARGUMENT` whose message is indistinguishable from transient
 * 400s; the orchestrating sub-agent retried until it exhausted its
 * tool-call budget — the observed "agent exhausted budget retrying".
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { askTool } from '../../src/tools/ask.tool.js';
import type { ToolContext } from '../../src/tools/registry.js';
import { GEMINI_3_PRO } from '../helpers/models.js';
import { forwardingStream } from '../helpers/stream-mock.js';
import { INLINE_CONTEXT, oneFileScan } from '../helpers/workspace.js';

const mocks = vi.hoisted(() => ({
  validateWorkspacePath: vi.fn(),
  scanWorkspace: vi.fn(),
  resolveModel: vi.fn(),
  prepareContext: vi.fn(),
  isStaleCacheError: vi.fn(),
  markCacheStale: vi.fn(),
  // v1.11.0 — `ask` may delegate to `ask_agentic` when the caller opts
  // in via `onWorkspaceTooLarge: 'fallback-to-agentic'`. Mock the
  // module so we can assert on the translation + wrapping without
  // booting the agentic loop.
  askAgenticExecute: vi.fn(),
}));

vi.mock('../../src/indexer/workspace-validation.js', () => ({
  validateWorkspacePath: mocks.validateWorkspacePath,
  WorkspaceValidationError: class extends Error {},
}));
vi.mock('../../src/indexer/workspace-scanner.js', () => ({
  scanWorkspace: mocks.scanWorkspace,
  // v1.13.0 — tools call `buildScanMemo(manifest.getFiles(...))` before
  // `scanWorkspace` to thread the scan memo. Stub returning an empty Map
  // so the call is harmless when scanWorkspace itself is mocked out.
  buildScanMemo: () => new Map<string, never>(),
}));
vi.mock('../../src/gemini/models.js', () => ({
  resolveModel: mocks.resolveModel,
}));
vi.mock('../../src/cache/cache-manager.js', () => ({
  prepareContext: mocks.prepareContext,
  isStaleCacheError: mocks.isStaleCacheError,
  markCacheStale: mocks.markCacheStale,
}));
vi.mock('../../src/tools/ask-agentic.tool.js', () => ({
  askAgenticTool: { execute: mocks.askAgenticExecute },
  runAskAgentic: mocks.askAgenticExecute,
}));

function buildCtx(opts: {
  workspaceGuardRatio?: number;
  dailyBudgetUsd?: number;
  /** v1.14.0+: override cachingMode default for tests that need to assert
   *  per-config behaviour. Unset → defaults to `'implicit'` (the v1.14.0
   *  production default) so existing tests don't regress. */
  cachingMode?: 'explicit' | 'implicit';
}): {
  ctx: ToolContext;
  generateContent: ReturnType<typeof vi.fn>;
  reserve: ReturnType<typeof vi.fn>;
} {
  const generateContent = vi.fn();
  const reserve = vi.fn();
  const throttle = {
    reserve: (...args: unknown[]) => {
      reserve(...args);
      return { delayMs: 0, releaseId: 1 };
    },
    release: vi.fn(),
    cancel: vi.fn(),
    shouldDelay: () => 0,
    recordRetryHint: vi.fn(),
  };
  const ctx = {
    server: {} as ToolContext['server'],
    config: {
      dailyBudgetUsd: opts.dailyBudgetUsd ?? Number.POSITIVE_INFINITY,
      maxFilesPerWorkspace: 2_000,
      maxFileSizeBytes: 1_000_000,
      cacheTtlSeconds: 3_600,
      cacheMinTokens: 1_024,
      tpmThrottleLimit: 80_000,
      forceMaxOutputTokens: false,
      workspaceGuardRatio: opts.workspaceGuardRatio ?? 0.9,
      // v1.14.0: default flip pinned at the test-fixture level so the
      // tool's `requestedCachingMode` resolves through `ctx.config.cachingMode`
      // when the per-call field is unset (matches loadConfig() production).
      cachingMode: opts.cachingMode ?? 'implicit',
      serviceTier: 'standard',
      vertex: false,
    } as ToolContext['config'],
    client: {
      models: {
        generateContent,
        // T20 (v1.7.0): production now calls `generateContentStream`; wrap
        // the existing `generateContent` mock as a single-chunk stream so
        // call-args / mockRejectedValue / mockResolvedValue all keep working.
        generateContentStream: vi.fn(forwardingStream(generateContent)),
        // v1.10.0: `countForPreflight` may call `client.models.countTokens`
        // when the workspace is >50% of `inputTokenLimit`. We mock it with
        // the same `bytes/4` heuristic the production heuristic uses, so
        // tests authored against the v1.5.0-v1.9.x heuristic-only preflight
        // see identical behaviour by default. Per-test overrides via
        // `vi.spyOn(client.models, 'countTokens').mockResolvedValueOnce(...)`
        // are still possible.
        countTokens: vi.fn(
          async (params: { contents: Array<{ parts?: Array<{ text?: string }> }> }) => {
            // Mirror countForPreflight's payload shape (sum text lengths
            // across all parts × 0.25). Doesn't have to be exact; just has
            // to give the SAME tier-2 verdict the heuristic does so the
            // test assertion stays stable.
            let totalBytes = 0;
            for (const content of params.contents ?? []) {
              for (const part of content.parts ?? []) {
                if (typeof part.text === 'string') totalBytes += part.text.length;
              }
            }
            return { totalTokens: Math.ceil(totalBytes / 4) };
          },
        ),
      },
    } as unknown as ToolContext['client'],
    manifest: {
      reserveBudget: vi.fn().mockReturnValue({ id: 1 }),
      finalizeBudgetReservation: vi.fn(),
      cancelBudgetReservation: vi.fn(),
      insertUsageMetric: vi.fn(),
      getFiles: vi.fn(() => []),
    } as unknown as ToolContext['manifest'],
    ttlWatcher: { markHot: vi.fn(), keepAlive: vi.fn() } as unknown as ToolContext['ttlWatcher'],
    progressToken: undefined,
    throttle,
  };
  return { ctx, generateContent, reserve };
}

/**
 * Build a scan result that sums to `totalBytes` worth of workspace — used
 * to trigger the preflight guard at a chosen size. Estimated tokens =
 * `totalBytes / 4 + promptChars / 4`.
 */
function mockScanOfBytes(totalBytes: number): void {
  mocks.scanWorkspace.mockResolvedValue(oneFileScan({ relpath: 'big.ts', size: totalBytes }));
}

function mockModelWithLimit(inputTokenLimit: number | null, supportsCaching = true): void {
  mocks.resolveModel.mockResolvedValue({ ...GEMINI_3_PRO, inputTokenLimit, supportsCaching });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validateWorkspacePath.mockReturnValue(undefined);
  mocks.prepareContext.mockResolvedValue(INLINE_CONTEXT);
  mocks.isStaleCacheError.mockReturnValue(false);
});

describe('ask preflight workspace guard (v1.5.0)', () => {
  // ---------------------------------------------------------------------------
  // v1.11.0 — opt-in `ask` → `ask_agentic` auto-fallback
  // ---------------------------------------------------------------------------

  it('falls back to content[0].text for responseText when agenticResult.structuredContent omits it', async () => {
    // Defensive: an older / non-conformant ask_agentic implementation
    // might omit `responseText` from `structuredContent`. The wrapper
    // must still produce a non-empty `responseText` by reading
    // `content[0].text`.
    mockScanOfBytes(4_000_000);
    mockModelWithLimit(1_048_576);
    const { ctx } = buildCtx({});

    mocks.askAgenticExecute.mockResolvedValueOnce({
      content: [{ type: 'text', text: 'prose only — no responseText' }],
      structuredContent: { iterations: 1 },
    });

    const result = await askTool.execute(
      { prompt: 'q', onWorkspaceTooLarge: 'fallback-to-agentic' },
      ctx,
    );
    expect(result.structuredContent?.responseText).toBe('prose only — no responseText');
  });

  // Removed: pre-fix `fallback path passes through agentic isError flag
  // faithfully` superseded by the more comprehensive test above
  // (`fallback path lifts agentic errorCode + retryable to top of
  // structuredContent`). The pre-fix test asserted
  // `result.structuredContent?.isError === true`, which contradicts the
  // MCP spec convention (`isError` at the root, not nested) and pinned a
  // bug rather than a behaviour.
});

/**
 * Integration-style tests for `code.tool.ts` throttle call sequence.
 *
 * Mirror of `ask-throttle-integration.test.ts` — see there for full
 * rationale. `code.tool.ts` is semantically identical on the throttle
 * integration surface so we test the same 5 scenarios to lock in
 * parity and catch any future divergence.
 */

import { ApiError } from '@google/genai';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type CodeInput, codeTool } from '../../src/tools/code.tool.js';
import type { ToolContext } from '../../src/tools/registry.js';
import type { TpmReservation, TpmThrottle } from '../../src/tools/shared/throttle.js';
import { expectAnswerDespiteUnwrittenUsageRow } from '../helpers/answer-booking.js';
import { GEMINI_3_PRO, GEMINI_4_ARGON, GEMINI_4_HYDROGEN } from '../helpers/models.js';
import { forwardingStream } from '../helpers/stream-mock.js';
import { INLINE_CONTEXT, ONE_FILE_SCAN } from '../helpers/workspace.js';

const mocks = vi.hoisted(() => ({
  validateWorkspacePath: vi.fn(),
  scanWorkspace: vi.fn(),
  resolveModel: vi.fn(),
  prepareContext: vi.fn(),
  isStaleCacheError: vi.fn(),
  markCacheStale: vi.fn(),
}));

vi.mock('../../src/indexer/workspace-validation.js', () => ({
  validateWorkspacePath: mocks.validateWorkspacePath,
  WorkspaceValidationError: class extends Error {},
}));
vi.mock('../../src/indexer/workspace-scanner.js', () => ({
  scanWorkspace: mocks.scanWorkspace,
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

interface ThrottleSpy extends TpmThrottle {
  readonly calls: Array<{ method: string; args: unknown[] }>;
}

function createThrottleSpy(): ThrottleSpy {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  let nextId = 1;
  return {
    calls,
    reserve: (model, est, nowMs) => {
      const id = nextId++;
      calls.push({ method: 'reserve', args: [model, est, nowMs] });
      return { delayMs: 0, releaseId: id } satisfies TpmReservation;
    },
    release: (id, actual, nowMs) => calls.push({ method: 'release', args: [id, actual, nowMs] }),
    cancel: (id) => calls.push({ method: 'cancel', args: [id] }),
    shouldDelay: (model, est, nowMs) => {
      calls.push({ method: 'shouldDelay', args: [model, est, nowMs] });
      return 0;
    },
    recordRetryHint: (model, delay, nowMs) =>
      calls.push({ method: 'recordRetryHint', args: [model, delay, nowMs] }),
  };
}

interface BuildCtxOptions {
  defaultModel?: string;
  readonly tpmThrottleLimit?: number;
  readonly generateContent?: ReturnType<typeof vi.fn>;
  readonly forceMaxOutputTokens?: boolean;
}

function buildCtx(opts: BuildCtxOptions = {}): {
  ctx: ToolContext;
  throttleSpy: ThrottleSpy;
} {
  const throttleSpy = createThrottleSpy();
  const generateContent =
    opts.generateContent ??
    vi.fn().mockResolvedValue({
      text: 'ok',
      candidates: [],
      usageMetadata: {
        promptTokenCount: 1_000,
        cachedContentTokenCount: 0,
        candidatesTokenCount: 100,
        thoughtsTokenCount: 0,
      },
    });

  // T20 (v1.7.0) — production calls generateContentStream; wrap the
  // generateContent mock as a single-chunk stream. See ask-throttle-integration.test.ts.
  const generateContentStream = vi.fn(forwardingStream(generateContent));

  const ctx = {
    server: {} as ToolContext['server'],
    config: {
      dailyBudgetUsd: Number.POSITIVE_INFINITY,
      maxFilesPerWorkspace: 2_000,
      maxFileSizeBytes: 1_000_000,
      cacheTtlSeconds: 3_600,
      cacheMinTokens: 1_024,
      tpmThrottleLimit: opts.tpmThrottleLimit ?? 80_000,
      forceMaxOutputTokens: opts.forceMaxOutputTokens ?? false,
      defaultModel: opts.defaultModel ?? 'latest-pro-thinking',
    } as ToolContext['config'],
    client: {
      models: { generateContent, generateContentStream },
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
    throttle: throttleSpy,
  };

  return { ctx, throttleSpy };
}

const methodSequence = (spy: ThrottleSpy): string[] => spy.calls.map((c) => c.method);

describe('code.tool.ts throttle call sequence (T22b regression)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.validateWorkspacePath.mockReturnValue(undefined);
    mocks.scanWorkspace.mockResolvedValue(ONE_FILE_SCAN);
    mocks.resolveModel.mockResolvedValue({
      ...GEMINI_3_PRO,
      requested: 'latest-pro-thinking',
      inputTokenLimit: 2_000_000,
    });
    mocks.prepareContext.mockResolvedValue(INLINE_CONTEXT);
    mocks.isStaleCacheError.mockReturnValue(false);
  });

  it('a usage row that cannot be written: the answer is returned and the failed write logged', async () => {
    const { ctx, throttleSpy } = buildCtx();
    await expectAnswerDespiteUnwrittenUsageRow(
      'code',
      ctx.manifest,
      () => codeTool.execute({ task: 'refactor' }, ctx),
      'ok',
    );
    expect(methodSequence(throttleSpy)).toEqual(['reserve', 'release']);
  });

  it('real ApiError 429: reserve → recordRetryHint → cancel (primary path)', async () => {
    const apiErr = new ApiError({
      status: 429,
      message: '{"error":{"code":429,"details":[{"retryDelay":"6s"}]}}',
    });
    const generateContent = vi.fn().mockRejectedValue(apiErr);
    const { ctx, throttleSpy } = buildCtx({ generateContent });
    await codeTool.execute({ task: 'x' }, ctx);
    expect(methodSequence(throttleSpy)).toEqual(['reserve', 'recordRetryHint', 'cancel']);
    const hintCall = throttleSpy.calls.find((c) => c.method === 'recordRetryHint');
    expect(hintCall?.args[1]).toBe(6_000);
  });

  it('plain Error with RESOURCE_EXHAUSTED substring: NO hint (tightened gate)', async () => {
    const generateContent = vi
      .fn()
      .mockRejectedValue(new Error('429 RESOURCE_EXHAUSTED {"retryInfo":{"retryDelay":"12s"}}'));
    const { ctx, throttleSpy } = buildCtx({ generateContent });
    await codeTool.execute({ task: 'x' }, ctx);
    expect(methodSequence(throttleSpy)).toEqual(['reserve', 'cancel']);
    expect(throttleSpy.calls.find((c) => c.method === 'recordRetryHint')).toBeUndefined();
  });

  it('non-429 with decoy retryDelay + RESOURCE_EXHAUSTED: NO hint (full poisoning guard)', async () => {
    const generateContent = vi
      .fn()
      .mockRejectedValue(
        new Error('Validation failed: RESOURCE_EXHAUSTED in task text {"retryDelay":"60s"}'),
      );
    const { ctx, throttleSpy } = buildCtx({ generateContent });
    await codeTool.execute({ task: 'x' }, ctx);
    expect(methodSequence(throttleSpy)).toEqual(['reserve', 'cancel']);
    expect(throttleSpy.calls.find((c) => c.method === 'recordRetryHint')).toBeUndefined();
  });

  it('custom wrapper with forged status=429: NO hint (prototype check)', async () => {
    const wrapped = Object.assign(new Error('{"retryDelay":"9s"}'), { status: 429 });
    const generateContent = vi.fn().mockRejectedValue(wrapped);
    const { ctx, throttleSpy } = buildCtx({ generateContent });
    await codeTool.execute({ task: 'x' }, ctx);
    expect(methodSequence(throttleSpy)).toEqual(['reserve', 'cancel']);
    expect(throttleSpy.calls.find((c) => c.method === 'recordRetryHint')).toBeUndefined();
  });
});

describe('code.tool.ts maxOutputTokens precedence (v1.4.0)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.validateWorkspacePath.mockReturnValue(undefined);
    mocks.scanWorkspace.mockResolvedValue(ONE_FILE_SCAN);
    mocks.resolveModel.mockResolvedValue({ ...GEMINI_3_PRO, requested: 'latest-pro-thinking' });
    mocks.prepareContext.mockResolvedValue(INLINE_CONTEXT);
    mocks.isStaleCacheError.mockReturnValue(false);
  });

  function lastGenerateContentCall(gc: ReturnType<typeof vi.fn>): Record<string, unknown> {
    const call = gc.mock.calls[gc.mock.calls.length - 1];
    const firstArg = call?.[0] as { config?: Record<string, unknown> } | undefined;
    return firstArg?.config ?? {};
  }

  it('a Gemini 4 model continues past its per-request limit into one edit answer', async () => {
    mocks.resolveModel.mockResolvedValueOnce(GEMINI_4_ARGON);
    const { ctx } = buildCtx();
    const generateContent = ctx.client.models.generateContent as unknown as ReturnType<
      typeof vi.fn
    >;
    generateContent
      .mockResolvedValueOnce({
        candidates: [{ index: 0, finishReason: 'CONTINUATION', continuationToken: 'tok-1' }],
        usageMetadata: {
          promptTokenCount: 1_000,
          candidatesTokenCount: 3,
          thoughtsTokenCount: 65_533,
        },
      })
      .mockResolvedValueOnce({
        text: 'done',
        candidates: [{ index: 0, finishReason: 'STOP' }],
        usageMetadata: {
          promptTokenCount: 66_536,
          candidatesTokenCount: 4,
          thoughtsTokenCount: 10,
        },
      });
    const result = await codeTool.execute({ task: 'refactor', maxOutputTokens: 262_144 }, ctx);
    expect(generateContent).toHaveBeenCalledTimes(2);
    const config = lastGenerateContentCall(generateContent);
    expect(config).toMatchObject({
      maxOutputTokens: 262_144,
      automaticContinuation: false,
      continuationToken: 'tok-1',
    });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent?.continuationHops).toBe(1);
    expect(result.structuredContent?.thinkingTokens).toBe(65_543);
    expect(result.structuredContent?.uncachedTokens).toBe(67_536);
  });

  describe('on Gemini 4 Argon, which advertises 32 768 output tokens a request', () => {
    it('under a cap the input window cut, a HIGH level reserves the thinking the cut cap leaves', async () => {
      // a HIGH level reserves the cap's headroom: under the cut cap it equals a budget at that headroom
      const reserved = async (thinking: Partial<CodeInput>): Promise<unknown> => {
        mocks.resolveModel.mockResolvedValueOnce({ ...GEMINI_4_ARGON, inputTokenLimit: 200_000 });
        const { ctx } = buildCtx();
        (ctx.config as { dailyBudgetUsd: number }).dailyBudgetUsd = 10;
        (ctx.client.models as unknown as { countTokens: unknown }).countTokens = vi
          .fn()
          .mockResolvedValue({ totalTokens: 170_000 });
        await codeTool.execute({ task: 'refactor', maxOutputTokens: 262_144, ...thinking }, ctx);
        const reserveBudget = ctx.manifest.reserveBudget as unknown as ReturnType<typeof vi.fn>;
        return (reserveBudget.mock.calls[0]?.[0] as { estimatedCostMicros: number })
          .estimatedCostMicros;
      };
      expect(await reserved({ thinkingLevel: 'HIGH' })).toBe(
        await reserved({ thinkingBudget: 32_768 - 1_024 }),
      );
    });
  });

  describe('the ledger of a decode that fails', () => {
    /** A context with a daily cap: the call holds budget reservation 1. */
    const budgeted = () => {
      const built = buildCtx();
      (built.ctx.config as { dailyBudgetUsd: number }).dailyBudgetUsd = 100;
      const generateContent = built.ctx.client.models.generateContent as unknown as ReturnType<
        typeof vi.fn
      >;
      const manifest = built.ctx.manifest as unknown as {
        finalizeBudgetReservation: ReturnType<typeof vi.fn>;
        cancelBudgetReservation: ReturnType<typeof vi.fn>;
      };
      return { ctx: built.ctx, generateContent, manifest };
    };
    const serverError = Object.assign(new Error('Internal error'), { status: 500 });

    beforeEach(() => {
      mocks.resolveModel.mockResolvedValueOnce(GEMINI_4_HYDROGEN);
    });

    it('a continuation request that fails keeps the completed request billed; the result carries its usage', async () => {
      const { ctx, generateContent, manifest } = budgeted();
      generateContent
        .mockResolvedValueOnce({
          candidates: [{ index: 0, finishReason: 'CONTINUATION', continuationToken: 'tok-1' }],
          usageMetadata: {
            promptTokenCount: 10_000,
            candidatesTokenCount: 6,
            thoughtsTokenCount: 65_530,
          },
        })
        .mockRejectedValueOnce(serverError);

      const result = await codeTool.execute({ task: 'refactor', maxOutputTokens: 262_144 }, ctx);

      expect(generateContent).toHaveBeenCalledTimes(2);
      expect(manifest.cancelBudgetReservation).not.toHaveBeenCalled();
      // Hydrogen at 1.50 / 7.50 USD per 1M: 10 000 × 1.50 + 65 536 × 7.50 = 0.50652 USD.
      expect(manifest.finalizeBudgetReservation).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ costUsdMicro: 506_520, uncachedTokens: 10_000 }),
      );
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toMatchObject({
        httpStatus: 500,
        uncachedTokens: 10_000,
        thinkingTokens: 65_530,
        outputTokens: 6,
        costEstimateUsd: 0.5065,
        continuationHops: 1,
      });
    });

    it('a first request that fails releases the reservation whole and reports no usage', async () => {
      const { ctx, generateContent, manifest } = budgeted();
      generateContent.mockRejectedValueOnce(serverError);

      const result = await codeTool.execute({ task: 'refactor', maxOutputTokens: 262_144 }, ctx);

      expect(manifest.cancelBudgetReservation).toHaveBeenCalledWith(1);
      expect(manifest.finalizeBudgetReservation).not.toHaveBeenCalled();
      expect(result.isError).toBe(true);
      expect(result.structuredContent).not.toHaveProperty('costEstimateUsd');
    });
  });
});

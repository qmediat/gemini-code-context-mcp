/**
 * The service tier's money: a flex request is priced at FLEX_PRICE_FACTOR of the standard estimate, in the cost
 * estimate and in the pre-call estimate the budget reservation is made from; a flex request is sent once, so a
 * connection failure never bills it twice. The workspace, the model and the context are mocked;
 * `generateContentStream` records what would be sent.
 */
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { askTool } from '../../src/tools/ask.tool.js';
import { codeTool } from '../../src/tools/code.tool.js';
import type { ToolContext } from '../../src/tools/registry.js';
import { networkAttempts, resolveServiceTier } from '../../src/tools/shared/service-tier.js';
import {
  FLEX_PRICE_FACTOR,
  estimateCostUsd,
  estimatePreCallCostUsd,
} from '../../src/utils/cost-estimator.js';
import { GEMINI_3_PRO } from '../helpers/models.js';
import { okStream } from '../helpers/stream-mock.js';
import { INLINE_CONTEXT, oneFileScan } from '../helpers/workspace.js';

const mocks = vi.hoisted(() => ({
  validateWorkspacePath: vi.fn(),
  scanWorkspace: vi.fn(),
  buildScanMemo: vi.fn(() => new Map()),
  resolveModel: vi.fn(),
  prepareContext: vi.fn(),
  isStaleCacheError: vi.fn(),
  markCacheStale: vi.fn(),
}));

vi.mock('../../src/indexer/workspace-validation.js', () => ({
  validateWorkspacePath: mocks.validateWorkspacePath,
}));
vi.mock('../../src/indexer/workspace-scanner.js', () => ({
  scanWorkspace: mocks.scanWorkspace,
  buildScanMemo: mocks.buildScanMemo,
}));
vi.mock('../../src/gemini/models.js', () => ({ resolveModel: mocks.resolveModel }));
vi.mock('../../src/cache/cache-manager.js', () => ({
  prepareContext: mocks.prepareContext,
  isStaleCacheError: mocks.isStaleCacheError,
  markCacheStale: mocks.markCacheStale,
}));

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'gcc-tier-')));

interface Sent {
  contents: unknown;
  config: Record<string, unknown>;
}

function buildCtx(
  configOverrides: Partial<ToolContext['config']> = {},
  failWith?: () => never,
): { ctx: ToolContext; sent: Sent[] } {
  const sent: Sent[] = [];
  const generateContentStream = vi.fn(async (params: Sent) => {
    sent.push(params);
    if (failWith) failWith();
    return okStream();
  });
  const ctx = {
    server: {} as ToolContext['server'],
    config: {
      dailyBudgetUsd: Number.POSITIVE_INFINITY,
      maxFilesPerWorkspace: 2_000,
      maxFileSizeBytes: 1_000_000,
      cacheTtlSeconds: 3_600,
      cacheMinTokens: 1_024,
      tpmThrottleLimit: 0,
      forceMaxOutputTokens: false,
      serviceTier: 'standard',
      vertex: false,
      defaultModel: 'latest-pro',
      workspaceGuardRatio: 0.8,
      ...configOverrides,
    } as ToolContext['config'],
    client: {
      models: { generateContentStream, generateContent: vi.fn(), countTokens: vi.fn() },
    } as unknown as ToolContext['client'],
    manifest: {
      reserveBudget: vi.fn().mockReturnValue({ id: 1 }),
      finalizeBudgetReservation: vi.fn(),
      cancelBudgetReservation: vi.fn(),
      insertUsageMetric: vi.fn(),
      getFiles: vi.fn(() => []),
    } as unknown as ToolContext['manifest'],
    ttlWatcher: { markHot: vi.fn(), keepAlive: vi.fn() } as unknown as ToolContext['ttlWatcher'],
    throttle: {
      reserve: vi.fn(() => ({ delayMs: 0, releaseId: 1 })),
      release: vi.fn(),
      cancel: vi.fn(),
      shouldDelay: vi.fn(() => 0),
      recordRetryHint: vi.fn(),
    } as unknown as ToolContext['throttle'],
    progressToken: undefined,
  } as unknown as ToolContext;
  return { ctx, sent };
}

const resolved = { ...GEMINI_3_PRO, inputTokenLimit: 2_000_000 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validateWorkspacePath.mockReturnValue(undefined);
  mocks.scanWorkspace.mockResolvedValue(oneFileScan({ root: dir }));
  mocks.resolveModel.mockResolvedValue(resolved);
  mocks.prepareContext.mockResolvedValue({
    ...INLINE_CONTEXT,
    inlineContents: [{ role: 'user', parts: [{ text: 'workspace' }] }],
  });
  mocks.isStaleCacheError.mockReturnValue(false);
});

describe('service tier (1.19.0)', () => {
  it('flex is priced at half: the estimate, the pre-call estimate, and so the budget reservation', () => {
    const base = {
      model: 'gemini-3-pro-preview',
      uncachedInputTokens: 100_000,
      cachedInputTokens: 0,
      outputTokens: 2_000,
    };
    const standard = estimateCostUsd(base);
    expect(estimateCostUsd({ ...base, serviceTier: 'flex' })).toBeCloseTo(
      standard * FLEX_PRICE_FACTOR,
      10,
    );
    const pre = {
      model: 'gemini-3-pro-preview',
      workspaceBytes: 400_000,
      promptChars: 40,
      expectedOutputTokens: 100,
      coverMs: null,
    };
    expect(estimatePreCallCostUsd({ ...pre, serviceTier: 'flex' })).toBeCloseTo(
      estimatePreCallCostUsd(pre) * FLEX_PRICE_FACTOR,
      10,
    );
  });

  it('a flex request is sent once: a connection failure is not re-sent; standard keeps its three attempts', async () => {
    const flex = buildCtx({}, () => {
      throw new TypeError('fetch failed');
    });
    const standard = buildCtx({}, () => {
      throw new TypeError('fetch failed');
    });
    await askTool.execute(
      { prompt: 'q', workspace: dir, serviceTier: 'flex', timeoutMs: 30_000 },
      flex.ctx,
    );
    expect(flex.sent).toHaveLength(1);
    await askTool.execute({ prompt: 'q', workspace: dir, timeoutMs: 30_000 }, standard.ctx);
    expect(standard.sent).toHaveLength(3);
    expect(networkAttempts('flex')).toBe(1);
    expect(networkAttempts('standard')).toBe(3);
  }, 30_000);

  it('on Vertex a per-call flex is refused by name; an operator default of flex runs standard', async () => {
    const { ctx, sent } = buildCtx({ vertex: true, serviceTier: 'flex' });
    const refused = await askTool.execute(
      { prompt: 'q', workspace: dir, serviceTier: 'flex' },
      ctx,
    );
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent?.errorCode).toBe('SERVICE_TIER_UNSUPPORTED');
    expect(sent).toHaveLength(0);
    const defaulted = await askTool.execute({ prompt: 'q', workspace: dir }, ctx);
    expect(defaulted.structuredContent?.serviceTier).toBe('standard');
    expect('serviceTier' in (sent[0]?.config ?? {})).toBe(false);
    const code = await codeTool.execute({ task: 'x', workspace: dir, serviceTier: 'flex' }, ctx);
    expect(code.structuredContent?.errorCode).toBe('SERVICE_TIER_UNSUPPORTED');
    expect(resolveServiceTier(undefined, 'flex', true)).toBe('standard');
  });
});

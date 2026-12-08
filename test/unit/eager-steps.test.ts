/**
 * The extra input tokens the budget reservation of `ask` and `code` charges when no preflight count ran
 * (`src/tools/shared/eager-steps.ts`).
 */

import { describe, expect, it, vi } from 'vitest';
import type { ScanResult } from '../../src/indexer/workspace-scanner.js';
import type { ToolContext } from '../../src/tools/registry.js';
import type { EagerMachinery } from '../../src/tools/shared/eager-call.js';
import { eagerOutputCap, reserveCallBudget } from '../../src/tools/shared/eager-steps.js';
import { GEMINI_4_ARGON } from '../helpers/models.js';
import { ONE_FILE_SCAN } from '../helpers/workspace.js';

/** The machinery the shared steps read: the progress channel, the workspace, the timeout, the trail. */
function machinery(): EagerMachinery {
  return {
    tool: 'ask',
    workspaceRoot: '/ws',
    started: 0,
    requestedTier: 'standard',
    emitter: { emit: vi.fn(), stop: vi.fn() },
    timeout: { timeoutMs: null },
    trail: { reservationId: null },
  } as unknown as EagerMachinery;
}

/** A context with a daily cap, a manifest that reserves and records, and the config the steps read. */
function context(config: Partial<ToolContext['config']> = {}): ToolContext {
  return {
    config: {
      workspaceGuardRatio: 0.9,
      maxFilesPerWorkspace: 2_000,
      maxFileSizeBytes: 1_000_000,
      forceMaxOutputTokens: false,
      dailyBudgetUsd: 10,
      ...config,
    },
    manifest: {
      getFiles: vi.fn(() => []),
      reserveBudget: vi.fn(() => ({ id: 7 })),
    },
  } as unknown as ToolContext;
}

describe('reserveCallBudget', () => {
  /** What the reservation estimated for a call with `extraInputTokens` and no preflight count. */
  function reservedMicros(extraInputTokens: number): number {
    const ctx = context();
    const scan: ScanResult = ONE_FILE_SCAN;
    const refusal = reserveCallBudget(
      machinery(),
      ctx,
      {
        resolved: GEMINI_4_ARGON,
        serviceTier: 'standard',
        estimate: { workspaceBytes: scan.files[0]?.size ?? 0, tokens: 0 },
        count: null,
        bounded: { cap: eagerOutputCap(undefined, ctx, GEMINI_4_ARGON), cut: null },
      },
      { promptChars: 1, extraInputTokens, thinkingTokens: 0 },
    );
    expect(refusal).toBeNull();
    const reserveBudget = ctx.manifest.reserveBudget as unknown as ReturnType<typeof vi.fn>;
    return (reserveBudget.mock.calls[0]?.[0] as { estimatedCostMicros: number })
      .estimatedCostMicros;
  }

  it('with no preflight count, the extra input tokens are charged', () => {
    expect(reservedMicros(400_000)).toBeGreaterThan(reservedMicros(0));
  });
});

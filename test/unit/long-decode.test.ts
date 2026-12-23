import { describe, expect, it } from 'vitest';
import {
  CONTINUATION_REQUEST_OVERHEAD_TOKENS,
  LONG_DECODE_TOTAL_TOKENS,
  boundByInputWindow,
  continuationInputTokens,
  decodedTokensBound,
  resolveOutputCap,
} from '../../src/gemini/long-decode.js';
import { estimateCostUsd, estimatePreCallCostUsd } from '../../src/utils/cost-estimator.js';

const GEMINI_4 = { outputTokenLimit: 65_536, longDecodeTokenLimit: LONG_DECODE_TOTAL_TOKENS };
const O = CONTINUATION_REQUEST_OVERHEAD_TOKENS;

describe('continuation input bound', () => {
  it('bills each continuation request the prompt plus what was decoded before it', () => {
    // 3 requests: request 2 sends P + 65 536, request 3 sends P + 131 072.
    expect(continuationInputTokens(100_000, 196_608, 65_536)).toBe(
      2 * 100_000 + 65_536 + 131_072 + 2 * O,
    );
  });

  it('on a model at 32 768 a request, bounds what each request decoded by the streaming limit, not by 32 768', () => {
    // R = ceil(131 072 / 32 768) = 4; a streaming request decodes up to M = 65 536, so the decode before request k
    // is at most min(k · 65 536, 131 072).
    expect(continuationInputTokens(100_000, 131_072, 32_768)).toBe(
      3 * 100_000 + 65_536 + 131_072 + 131_072 + 3 * O,
    );
  });

  it('reserves at least what a 3-request decode costs at list price', () => {
    const prompt = 100_000;
    const perRequest = 65_536;
    const cap = 3 * perRequest;
    // The worst 3-request decode: every request decodes its whole limit, all of it thinking but 1 000 tokens.
    const billedInput = prompt + (prompt + perRequest) + (prompt + 2 * perRequest);
    const actual = estimateCostUsd({
      model: 'gemini-4-hydrogen',
      uncachedInputTokens: billedInput,
      cachedInputTokens: 0,
      outputTokens: 1_000,
      thinkingTokens: cap - 1_000,
    });
    const reserved = estimatePreCallCostUsd({
      model: 'gemini-4-hydrogen',
      workspaceBytes: (prompt - 25) * 4,
      promptChars: 100,
      expectedOutputTokens: cap,
      perRequestOutputTokens: perRequest,
      // A low thinking tier's reserve: the decode's own tokens are covered by the cap alone.
      thinkingTokens: 2_048,
      coverMs: null,
    });
    expect(reserved).toBeGreaterThanOrEqual(actual);
    // Without the continuation input the reservation would not cover it.
    const firstRequestOnly = estimatePreCallCostUsd({
      model: 'gemini-4-hydrogen',
      workspaceBytes: (prompt - 25) * 4,
      promptChars: 100,
      expectedOutputTokens: cap,
      thinkingTokens: 2_048,
      coverMs: null,
    });
    expect(firstRequestOnly).toBeLessThan(actual);
  });

  it('covers the measured bill: each continuation request billed 89–125 tokens above prompt + decode', () => {
    // No thinking reserve, the whole cap decoded over 16 requests, each continuation billing 125 tokens more than
    // the prompt and the decode before it (the larger of the two measurements).
    const prompt = 500_000;
    let billedInput = 0;
    for (let k = 0; k < 16; k++) billedInput += prompt + k * 65_536 + (k > 0 ? 125 : 0);
    const actual = estimateCostUsd({
      model: 'gemini-4-hydrogen',
      uncachedInputTokens: billedInput,
      cachedInputTokens: 0,
      outputTokens: 1_048_576,
    });
    const reserved = estimatePreCallCostUsd({
      model: 'gemini-4-hydrogen',
      workspaceBytes: prompt * 4,
      promptChars: 0,
      expectedOutputTokens: 1_048_576,
      perRequestOutputTokens: 65_536,
      thinkingTokens: 0,
      coverMs: null,
    });
    expect(reserved).toBeGreaterThanOrEqual(actual);
  });

  it("reserves on the preflight's count when the bytes/4 heuristic undercounts the prompt", () => {
    // The prompt is 300 000 tokens; bytes/4 says 240 000 (a 20 % undercount). Four requests decode the whole cap,
    // settled once Gemini 4's cache writes are billed.
    const at = new Date('2027-01-12T00:00:00Z');
    const prompt = 300_000;
    const cap = 262_144;
    let billedInput = 0;
    for (let k = 0; k < 4; k++) billedInput += prompt + k * 65_536 + (k > 0 ? 125 : 0);
    const actual = estimateCostUsd({
      model: 'gemini-4-hydrogen',
      uncachedInputTokens: billedInput,
      cachedInputTokens: 0,
      outputTokens: 1_000,
      thinkingTokens: cap - 1_000,
      at,
    });
    const estimate = (countedInputTokens: number | undefined) =>
      estimatePreCallCostUsd({
        model: 'gemini-4-hydrogen',
        workspaceBytes: 240_000 * 4,
        promptChars: 0,
        countedInputTokens,
        expectedOutputTokens: cap,
        perRequestOutputTokens: 65_536,
        thinkingTokens: 2_048,
        coverMs: null,
        at,
      });
    expect(estimate(undefined)).toBeLessThan(actual);
    expect(estimate(prompt)).toBeGreaterThanOrEqual(actual);
    // a count below the heuristic never lowers the reservation
    expect(estimate(1_000)).toBe(estimate(undefined));
  });
});

describe('boundByInputWindow', () => {
  it('a cut to one request at a per-request limit of 32 768: the wire holds what is reserved', () => {
    const argon = resolveOutputCap({
      ...GEMINI_4,
      outputTokenLimit: 32_768,
      requested: 262_144,
      forceMax: false,
      fallbackLimit: 65_536,
    });
    const { cap } = boundByInputWindow(argon, 1_015_553, 1_048_576);
    expect(cap).toMatchObject({ wire: 32_768, effective: 32_768, maxRequests: 1 });
    // one streaming request decodes up to 65 536 unless the wire holds it: the bound is the wire's
    expect(decodedTokensBound(cap.effective, cap.perRequest)).toBe(cap.wire);
  });
});

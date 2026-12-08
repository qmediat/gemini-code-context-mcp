import type { GenerateContentResponse, GoogleGenAI } from '@google/genai';
import { describe, expect, it, vi } from 'vitest';
import type { ManifestDb } from '../../src/manifest/db.js';
import { settleFailedCall } from '../../src/tools/shared/call-ledger.js';
import {
  CompletedRequests,
  type DecodeCall,
  type OpenDecodeRequest,
  collectDecode,
  runDecode,
} from '../../src/tools/shared/continuation.js';
import { chunkedStream } from '../helpers/stream-mock.js';

/** One request's stream: a thought, the request's text (if any), and its end with the given finish reason. */
function request(opts: {
  thought: string;
  text?: string;
  finishReason: 'CONTINUATION' | 'STOP' | 'MAX_TOKENS';
  token?: string;
  /** A checkpoint token on a chunk before the end, with no finish reason (the SDK emits them partway through). */
  checkpoint?: string;
  thoughts: number;
  output: number;
  prompt: number;
}): Array<Partial<GenerateContentResponse>> {
  const chunks: Array<Partial<GenerateContentResponse>> = [
    {
      candidates: [
        {
          index: 0,
          content: { role: 'model', parts: [{ text: opts.thought, thought: true }] },
          ...(opts.checkpoint !== undefined ? { continuationToken: opts.checkpoint } : {}),
        },
      ],
    },
  ];
  if (opts.text !== undefined) {
    chunks.push({
      text: opts.text,
      candidates: [{ index: 0, content: { role: 'model', parts: [{ text: opts.text }] } }],
    });
  }
  chunks.push({
    candidates: [
      {
        index: 0,
        finishReason: opts.finishReason as never,
        content: { role: 'model', parts: [] },
        ...(opts.token !== undefined ? { continuationToken: opts.token } : {}),
      },
    ],
    usageMetadata: {
      promptTokenCount: opts.prompt,
      cachedContentTokenCount: 0,
      candidatesTokenCount: opts.output,
      thoughtsTokenCount: opts.thoughts,
      totalTokenCount: opts.prompt + opts.output + opts.thoughts,
    },
  });
  return chunks;
}

function opener(...requests: Array<Array<Partial<GenerateContentResponse>>>): {
  open: OpenDecodeRequest;
  tokens: Array<string | undefined>;
} {
  const tokens: Array<string | undefined> = [];
  const open = vi.fn(async (token: string | undefined) => {
    tokens.push(token);
    const next = requests[tokens.length - 1];
    if (next === undefined) throw new Error('unexpected extra request');
    return chunkedStream(next)();
  });
  return { open, tokens };
}

const LIMITS = { maxRequests: 4, cap: 262_144 };

/** A request that thinks through the per-request limit and stops with CONTINUATION and `token`. */
const stop = (token: string) =>
  request({
    thought: 't',
    finishReason: 'CONTINUATION',
    token,
    thoughts: 65_533,
    output: 3,
    prompt: 1_000,
  });

describe('collectDecode', () => {
  it('continues a CONTINUATION stop with its token and merges the requests into one answer', async () => {
    const { open, tokens } = opener(
      request({
        thought: 'plan A',
        finishReason: 'CONTINUATION',
        token: 'tok-1',
        thoughts: 65_533,
        output: 3,
        prompt: 99_712,
      }),
      request({
        thought: 'plan B',
        text: 'the answer',
        finishReason: 'STOP',
        thoughts: 20_197,
        output: 1_045,
        prompt: 165_373,
      }),
    );
    const decoded = await collectDecode(open, LIMITS, {});
    expect(tokens).toEqual([undefined, 'tok-1']);
    expect(decoded.continuationHops).toBe(1);
    expect(decoded.text).toBe('the answer');
    expect(decoded.thoughtsSummary).toBe('plan A\nplan B');
    expect(decoded.usageMetadata).toEqual({
      promptTokenCount: 265_085,
      cachedContentTokenCount: 0,
      candidatesTokenCount: 1_048,
      thoughtsTokenCount: 85_730,
      totalTokenCount: 265_085 + 1_048 + 85_730,
    });
    expect(decoded.candidates?.[0]?.finishReason).toBe('STOP');
    expect(decoded.candidates?.[0]?.content?.parts?.map((p) => p.text)).toEqual([
      'plan A',
      'plan B',
      'the answer',
    ]);
  });
});

describe('runDecode — the openings of a long decode', () => {
  /** A decode call over a client whose `generateContentStream` is the given mock. */
  const decodeCall = (
    generateContentStream: ReturnType<typeof vi.fn>,
    overrides: Partial<DecodeCall> = {},
  ): DecodeCall => ({
    client: { models: { generateContentStream } } as unknown as GoogleGenAI,
    model: 'gemini-4-hydrogen',
    contents: 'review',
    config: { maxOutputTokens: 262_144 },
    openAttempts: 3,
    label: 'test',
    limits: { maxRequests: 4, cap: 262_144 },
    collector: { signal: new AbortController().signal },
    onRequestOpened: () => {},
    completed: new CompletedRequests(),
    ...overrides,
  });

  it('an abort between two requests sends no further request and counts none on the failed call', async () => {
    const controller = new AbortController();
    const reason = new DOMException('Timed out after 1000 ms (total wall-clock)', 'TimeoutError');
    async function* firstThenAbort(): AsyncGenerator<GenerateContentResponse> {
      for (const chunk of stop('tok-1')) yield chunk as GenerateContentResponse;
      controller.abort(reason);
    }
    const stream = vi.fn().mockImplementationOnce(async () => firstThenAbort());
    const call = decodeCall(stream, { collector: { signal: controller.signal } });
    await expect(runDecode(call)).rejects.toBe(reason);
    expect(stream).toHaveBeenCalledTimes(1);

    const manifest = { insertUsageMetric: vi.fn() } as unknown as ManifestDb;
    const failed = settleFailedCall(manifest, {
      toolName: 'ask',
      reservationId: null,
      entry: {
        workspaceRoot: '/w',
        toolName: 'ask',
        model: 'gemini-4-hydrogen',
        serviceTier: undefined,
        cachingMode: 'implicit',
      },
      completed: call.completed,
      durationMs: 1,
    });
    expect(failed?.continuationHops).toBe(0);
    expect(failed?.thinkingTokens).toBe(65_533);
  });
});

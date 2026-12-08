/** A stall during an `ask_agentic` iteration books 0, and a sandbox refusal of an excluded file names no path to the model. */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { callsTo, runAgentic } from '../helpers/agentic-run.js';

const executions = vi.hoisted(() => ({ delayMs: 0, running: 0, mostAtOnce: 0 }));

vi.mock('../../src/gemini/models.js', () => ({ resolveModel: vi.fn() }));
vi.mock('../../src/indexer/workspace-validation.js', () => ({
  validateWorkspacePath: vi.fn(),
  WorkspaceValidationError: class extends Error {},
}));
// Every executor runs for real, counted while it runs and held for `executions.delayMs` first.
vi.mock('../../src/tools/agentic/workspace-tools.js', async () => {
  type Tools = typeof import('../../src/tools/agentic/workspace-tools.js');
  const actual = await vi.importActual<Tools>('../../src/tools/agentic/workspace-tools.js');
  const counted =
    <A extends unknown[], R>(executor: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      executions.running += 1;
      executions.mostAtOnce = Math.max(executions.mostAtOnce, executions.running);
      try {
        await new Promise((resolve) => setTimeout(resolve, executions.delayMs));
        return await executor(...args);
      } finally {
        executions.running -= 1;
      }
    };
  return {
    ...actual,
    listDirectoryExecutor: counted(actual.listDirectoryExecutor),
    findFilesExecutor: counted(actual.findFilesExecutor),
    readFileExecutor: counted(actual.readFileExecutor),
    grepExecutor: counted(actual.grepExecutor),
  };
});

beforeEach(() => {
  executions.delayMs = 0;
  executions.running = 0;
  executions.mostAtOnce = 0;
});

interface FunctionResponsePart {
  functionResponse: { id?: string; name: string; response: Record<string, unknown> };
}

/** The function responses of the last turn the model was sent before call `index`. */
function responsesSentTo(
  modelCalls: ReadonlyArray<{ contents: unknown[] }>,
  index: number,
): FunctionResponsePart[] {
  const contents = modelCalls[index]?.contents ?? [];
  const last = contents[contents.length - 1] as { role: string; parts: FunctionResponsePart[] };
  expect(last.role).toBe('user');
  return last.parts;
}

describe('ask_agentic tool batch — a timeout', () => {
  const GREP = { calls: [{ name: 'grep', args: { pattern: 'needle' } }] };

  it('a stream that goes silent after its first chunk is aborted as a stall and booked 0', async () => {
    const { result, trace } = await runAgentic({
      input: { stallMs: 1_000 },
      script: [{ ...GREP, hangsMidStream: true }],
    });

    expect(result.structuredContent).toMatchObject({
      errorCode: 'TIMEOUT',
      timeoutKind: 'stall',
      iteration: 1,
      responseText: expect.stringContaining(
        'A request aborted after its stream opened is booked 0',
      ),
    });
    expect(result.structuredContent).not.toHaveProperty('uncachedTokens');
    expect(result.structuredContent).not.toHaveProperty('costEstimateUsd');
    expect(executions.mostAtOnce).toBe(0);
    expect(callsTo(trace, 'ledger', 'insertUsageMetric')).toEqual([]);
  });
});

describe('ask_agentic tool batch — sandbox refusals', () => {
  it('logs a read of an excluded file at debug level with the path asked for; the model gets no path', async () => {
    const { trace, modelCalls } = await runAgentic({
      input: { excludeGlobs: ['b.ts'] },
      script: [{ calls: [{ name: 'read_file', args: { path: 'b.ts' } }] }, { text: 'done' }],
    });

    const debugLines = callsTo(trace, 'log', 'debug').map(([line]) => String(line));
    const refusals = debugLines.filter((line) => line.startsWith('agentic dispatch refused:'));
    expect(refusals).toHaveLength(1);
    expect(refusals[0]).toContain('tool=read_file');
    expect(refusals[0]).toContain('requestedPath=b.ts');
    const [part] = responsesSentTo(modelCalls, 1);
    expect(String(part?.functionResponse.response.error)).not.toContain('b.ts');
  });
});

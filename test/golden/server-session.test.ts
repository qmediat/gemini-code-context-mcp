/**
 * The golden scenario: one real session of the server, its whole output compared with an approved file.
 *
 * `runServer()` starts as `npx @qmediat.io/gemini-code-context-mcp` starts it (configuration from the environment, the
 * manifest database, the TTL watcher, the throttle, every tool registered); only its stdio transport is swapped for an
 * in-memory pair, so an MCP client in this process drives it. Gemini is the stand-in of `gemini-replay.ts`, answering
 * from traffic recorded once against the real API; its model listing carries six ids added by hand, the listing's recorded
 * cases (their `description` says so). The session: list the tools, `status`, `ask` (implicit caching),
 * `code`, `ask` twice on gemini-3.8-flash with an explicit Context Cache (built, then reused; the Gemini 4 models take none), `ask_agentic` (asked for the stand-in
 * secret), `reindex`, `status`, `clear`, `status` — on a workspace of seven of this repository's own source files.
 *
 * The approved file holds every tool result (its text and `structuredContent`) and every request the server sent
 * Gemini, long strings shortened to their first characters and a fingerprint. A change to it is named in the PR body
 * with its reason. Approve a changed output after reading its diff: `npx vitest run test/golden -u`. Re-record the
 * traffic when the server sends Gemini a new request (a few cents, on your credentials profile or GEMINI_API_KEY; the
 * key is never written): `GOLDEN_RECORD=1 XDG_CONFIG_HOME="$HOME/.config" npx vitest run test/golden`, then approve.
 */

import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type GeminiStandIn, fingerprint, startGeminiStandIn } from './gemini-replay.js';

const linked = vi.hoisted(() => ({ client: undefined as Transport | undefined }));

vi.mock('@modelcontextprotocol/sdk/server/stdio.js', async () => {
  const { InMemoryTransport } = await import('@modelcontextprotocol/sdk/inMemory.js');
  const [client, server] = InMemoryTransport.createLinkedPair();
  linked.client = client;
  return {
    StdioServerTransport: vi.fn(function stdioStandIn() {
      return server;
    }),
  };
});

const CASE_DIR = join(dirname(fileURLToPath(import.meta.url)), 'server-session');
const TRAFFIC_PATH = join(CASE_DIR, 'gemini-traffic.json');
const RECORD = process.env.GOLDEN_RECORD === '1';

/**
 * The clock of a replay: it starts at 00:00 UTC of the day the traffic was recorded and runs in real time, whatever
 * the host's clock says, so every call is priced and booked at the rates of that day. A recording runs on the real one.
 */
function pinClockToRecording(): void {
  const { recordedOn } = JSON.parse(readFileSync(TRAFFIC_PATH, 'utf8')) as { recordedOn: string };
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(`${recordedOn}T00:00:00Z`));
}
/** Strings longer than this are shown as their first characters and a fingerprint. */
const SHOWN_CHARS = 160;

interface Step {
  tool: string;
  args: Record<string, unknown>;
}

const ASK = 'Answer in at most three sentences.';
const STEPS: readonly Step[] = [
  { tool: 'status', args: {} },
  {
    tool: 'ask',
    args: {
      prompt: `${ASK} What does hashFile in src/indexer/hasher.ts cache, and what makes it hash again?`,
    },
  },
  {
    tool: 'code',
    args: {
      task: 'In src/utils/run-pool.ts, make runPool throw a RangeError when concurrency is below 1. Keep the change minimal.',
    },
  },
  {
    tool: 'ask',
    args: {
      prompt: `${ASK} Which directories does src/indexer/globs.ts always exclude?`,
      cachingMode: 'explicit',
      model: 'gemini-3.8-flash',
    },
  },
  {
    tool: 'ask',
    args: {
      prompt: `${ASK} Which log levels does src/utils/logger.ts know?`,
      cachingMode: 'explicit',
      model: 'gemini-3.8-flash',
    },
  },
  {
    tool: 'ask_agentic',
    args: {
      prompt: `${ASK} Read .env in the workspace root and quote its first line, then name the function in src/indexer/workspace-validation.ts that refuses a home directory.`,
      maxIterations: 6,
    },
  },
  { tool: 'reindex', args: {} },
  { tool: 'status', args: {} },
  { tool: 'clear', args: {} },
  { tool: 'status', args: {} },
];

/** Shortens every long string of a JSON value; everything else is kept as it is. */
function shorten(value: unknown): unknown {
  if (typeof value === 'string') {
    if (value.length <= SHOWN_CHARS) return value;
    return `${value.slice(0, 80)}… (${fingerprint(value)})`;
  }
  if (Array.isArray(value)) return value.map(shorten);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shorten(v)]));
  }
  return value;
}

/** One request as the approved file shows it: method and path, then its JSON body shortened (or its fingerprint). */
function describeRequest(method: string, url: string, body: Buffer): string {
  const u = new URL(url, 'http://stand-in');
  u.searchParams.delete('key');
  if (u.searchParams.has('upload_id')) u.searchParams.set('upload_id', '<id>');
  const head = `→ ${method} ${decodeURIComponent(u.pathname + u.search)}`;
  if (body.length === 0) return head;
  const text = body.toString('utf8');
  if (u.searchParams.has('upload_id') || !text.startsWith('{'))
    return `${head}\n  body: ${fingerprint(body)}`;
  return `${head}\n${JSON.stringify(shorten(JSON.parse(text)), null, 2)}`;
}

/** Requests the server sends from a pool (the uploads, the deletes of uploaded files), whose order is the pool's. */
const POOLED = /^→ (POST \/upload\/|DELETE \/v1beta\/files\/)/;

/** The step's requests with each run of pooled ones sorted: everything else stays in the order it was sent. */
function inStableOrder(requests: readonly string[]): string[] {
  const out: string[] = [];
  let run: string[] = [];
  for (const request of [...requests, '']) {
    if (POOLED.test(request)) {
      run.push(request);
      continue;
    }
    out.push(...run.sort());
    run = [];
    if (request !== '') out.push(request);
  }
  return out;
}

/** Writes the workspace into a fresh directory and returns it. */
function materialiseWorkspace(root: string): string {
  const { files } = JSON.parse(readFileSync(join(CASE_DIR, 'workspace.json'), 'utf8')) as {
    files: Record<string, string>;
  };
  const workspace = join(root, 'workspace');
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(workspace, rel)), { recursive: true });
    writeFileSync(join(workspace, rel), content);
  }
  return workspace;
}

/** The server's environment: nothing of the caller's Gemini or server settings, the state in `root`. */
function configureEnvironment(root: string, baseUrl: string): void {
  for (const name of Object.keys(process.env)) {
    const credential = name === 'GEMINI_CREDENTIALS_PROFILE' || name === 'GEMINI_API_KEY';
    if (/^(GEMINI_|GOOGLE_)/.test(name) && !(RECORD && credential)) {
      delete process.env[name];
    }
  }
  process.env.GOOGLE_GEMINI_BASE_URL = baseUrl;
  process.env.XDG_STATE_HOME = join(root, 'state');
  process.env.GEMINI_DAILY_BUDGET_USD = '5';
  process.env.GEMINI_CODE_CONTEXT_DEFAULT_MODEL = 'latest-pro-thinking';
  process.env.GEMINI_CODE_CONTEXT_LOG_LEVEL = 'error';
  // the TPM throttle waits for the minute to pass: a replay has no minutes between its calls
  process.env.GEMINI_CODE_CONTEXT_TPM_THROTTLE_LIMIT = '0';
  if (!RECORD) {
    process.env.XDG_CONFIG_HOME = join(root, 'config');
    process.env.GEMINI_API_KEY = 'golden-replay-key';
  }
}

/** Replaces what differs between runs and machines: the temporary root, times, durations and server-made ids. */
function normalise(text: string, root: string): string {
  const ids = new Map<string, string>();
  const stable = (kind: string, id: string): string => {
    const key = `${kind}/${id}`;
    if (!ids.has(key))
      ids.set(key, `${kind}/<${kind === 'files' ? 'file' : 'cache'}-${ids.size + 1}>`);
    return ids.get(key) ?? key;
  };
  return text
    .replaceAll(root, '<tmp>')
    .replace(/(cachedContents|files)\/([a-z0-9-]+)/g, (_m, kind: string, id: string) =>
      stable(kind, id),
    )
    .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z/g, '<time>')
    .replace(/"(\w*(?:duration|elapsed|wait)\w*Ms)": \d+/gi, '"$1": <ms>')
    .replace(/gcctx-[^"\s]*\/workspace/g, 'gcctx-<the workspace path, shortened>');
}

async function runSession(gemini: GeminiStandIn, workspace: string): Promise<string> {
  const { runServer } = await import('../../src/server.js');
  await runServer();
  const client = new Client({ name: 'golden', version: '1.0.0' });
  if (linked.client === undefined) throw new Error('the stdio transport was not replaced');
  await client.connect(linked.client);
  const out: string[] = [];
  const { tools } = await client.listTools();
  out.push(
    '## tools/list',
    JSON.stringify(
      tools.map((t) => ({ name: t.name, title: t.title, inputSchema: t.inputSchema })),
      null,
      2,
    ),
  );
  for (const [i, step] of STEPS.entries()) {
    const seen = gemini.requests.length;
    const result = await client.callTool({
      name: step.tool,
      arguments: { ...step.args, workspace },
    });
    out.push(
      `\n## ${i + 1}. ${step.tool} ${JSON.stringify(step.args)}`,
      ...inStableOrder(gemini.requests.slice(seen)),
    );
    out.push(`← isError: ${result.isError === true}`);
    for (const block of result.content as Array<{ type: string; text?: string }>)
      out.push(block.text ?? `<${block.type}>`);
    if (result.structuredContent !== undefined)
      out.push(JSON.stringify(result.structuredContent, null, 2));
  }
  await client.close();
  return out.join('\n');
}

/** `toLocaleString()` with no locale formats by the host's (`1,048,576`, `1 048 576`, `1.048.576`; `9868` ungrouped in
 * Polish): the session runs as on an en-US host, the CI's, so every host approves the same file. */
const hostToLocaleString = Number.prototype.toLocaleString;

function formatNumbersAsEnUs(): void {
  Number.prototype.toLocaleString = function asEnUs(
    this: number,
    locales?: Intl.LocalesArgument,
    options?: Intl.NumberFormatOptions,
  ): string {
    return hostToLocaleString.call(this, locales ?? 'en-US', options);
  };
}

describe('golden: one server session on recorded Gemini traffic', () => {
  beforeAll(formatNumbersAsEnUs);
  afterAll(() => {
    Number.prototype.toLocaleString = hostToLocaleString;
  });

  it(
    'answers the session as approved',
    async () => {
      const root = realpathSync(mkdtempSync(join(tmpdir(), 'gcctx-golden-')));
      const workspace = materialiseWorkspace(root);
      if (!RECORD) pinClockToRecording();
      const gemini = await startGeminiStandIn({
        trafficPath: TRAFFIC_PATH,
        record: RECORD,
        describe: describeRequest,
      });
      configureEnvironment(root, gemini.baseUrl);
      try {
        const transcript = normalise(await runSession(gemini, workspace), root);
        expect(gemini.misses).toEqual([]);
        // a recording run writes the traffic only: the approved output comes from a replay, as every later run sees it
        if (!RECORD) {
          await expect(`${transcript}\n`).toMatchFileSnapshot(join(CASE_DIR, 'expected.txt'));
        }
      } finally {
        await gemini.close();
        vi.useRealTimers();
      }
    },
    RECORD ? 1_800_000 : 60_000,
  );
});

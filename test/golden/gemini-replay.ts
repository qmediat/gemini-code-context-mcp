/**
 * The Gemini API as the golden scenario sees it: a local HTTP server the SDK reaches through `GOOGLE_GEMINI_BASE_URL`.
 *
 * Replay (the default) answers every request from the recorded traffic file, in arrival order per request key, and
 * sends nothing to the network. Record (`GOLDEN_RECORD=1`) forwards each request to the real API with the SDK's own
 * headers (the API key passes through memory and is never written) and writes the answers to the traffic file.
 * Either way every request is summarised into `requests`, which the scenario prints: what the server sends Gemini is
 * part of the approved output.
 */

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { type IncomingMessage, type Server, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

const UPSTREAM = 'https://generativelanguage.googleapis.com';
/** The only response headers kept: what the SDK reads besides the body (the resumable upload's address and state). */
const KEPT_HEADERS = ['content-type', 'x-goog-upload-url', 'x-goog-upload-status'] as const;

export interface RecordedExchange {
  key: string;
  status: number;
  headers: Record<string, string>;
  body: string;
}

export interface TrafficFile {
  recordedOn: string;
  exchanges: RecordedExchange[];
}

export interface GeminiStandIn {
  baseUrl: string;
  /** One line per request, in arrival order: what the server asked Gemini for. */
  requests: string[];
  /** Requests replay found no recorded answer for (each also in `requests`). */
  misses: string[];
  close(): Promise<void>;
}

/** A Files API upload's first request (its metadata); the bytes follow at the address its answer names. */
export function isUploadStart(method: string, url: URL): boolean {
  return method === 'POST' && url.pathname.endsWith('/files') && !url.searchParams.has('upload_id');
}

/** The request's identity for replay: method and path without the key, plus an upload's file name. */
export function requestKey(method: string, url: string, body: string): string {
  const parsed = new URL(url, 'http://stand-in');
  parsed.searchParams.delete('key');
  const query = parsed.searchParams.toString();
  const base = `${method} ${parsed.pathname}${query ? `?${query}` : ''}`;
  if (isUploadStart(method, parsed)) {
    const meta = JSON.parse(body) as { file?: { displayName?: string } };
    return `${base} [${meta.file?.displayName ?? ''}]`;
  }
  return base;
}

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function pathOnly(absolute: string): string {
  const u = new URL(absolute);
  return `${u.pathname}${u.search}`;
}

const STAND_IN_ORIGIN = 'http://stand-in.invalid';

/** The real API's URL for a request's path: its host is the API's, whatever the path says; a path that names another
 * host (`//host/…`) is refused, since the request carries the caller's key. */
function upstreamUrl(requestPath: string | undefined): URL {
  const asked = new URL(requestPath ?? '/', STAND_IN_ORIGIN);
  if (asked.origin !== STAND_IN_ORIGIN) {
    throw new Error(`the recorder forwards only paths of ${UPSTREAM}: ${requestPath}`);
  }
  const target = new URL(UPSTREAM);
  target.pathname = asked.pathname;
  target.search = asked.search;
  return target;
}

/** Forwards one request to the real API and returns its answer as it will be stored. */
async function forward(req: IncomingMessage, body: Buffer, key: string): Promise<RecordedExchange> {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(req.headers)) {
    if (typeof value === 'string' && !['host', 'connection', 'content-length'].includes(name)) {
      headers[name] = value;
    }
  }
  const init: RequestInit = { method: req.method ?? 'GET', headers };
  if (body.length > 0) init.body = body;
  const res = await fetch(upstreamUrl(req.url), init);
  const kept: Record<string, string> = {};
  for (const name of KEPT_HEADERS) {
    const value = res.headers.get(name);
    if (value !== null) kept[name] = name === 'x-goog-upload-url' ? pathOnly(value) : value;
  }
  return { key, status: res.status, headers: kept, body: await res.text() };
}

function send(res: ServerResponse, exchange: RecordedExchange, baseUrl: string): void {
  const headers = { ...exchange.headers };
  const upload = headers['x-goog-upload-url'];
  if (upload !== undefined) headers['x-goog-upload-url'] = `${baseUrl}${upload}`;
  res.writeHead(exchange.status, headers);
  res.end(exchange.body);
}

/** Takes the next recorded answer for `key`, or `undefined` when replay has none left. */
function nextRecorded(
  queues: Map<string, RecordedExchange[]>,
  key: string,
): RecordedExchange | undefined {
  return queues.get(key)?.shift();
}

function queuesOf(exchanges: readonly RecordedExchange[]): Map<string, RecordedExchange[]> {
  const queues = new Map<string, RecordedExchange[]>();
  for (const e of exchanges) queues.set(e.key, [...(queues.get(e.key) ?? []), e]);
  return queues;
}

export interface StandInOptions {
  trafficPath: string;
  record: boolean;
  /** Turns a request into the line `requests` keeps. */
  describe(method: string, url: string, body: Buffer): string;
}

/** Starts the stand-in on 127.0.0.1; in record mode `close()` writes the traffic file. */
export async function startGeminiStandIn(opts: StandInOptions): Promise<GeminiStandIn> {
  const recorded: RecordedExchange[] = [];
  const queues = opts.record
    ? new Map<string, RecordedExchange[]>()
    : queuesOf((JSON.parse(readFileSync(opts.trafficPath, 'utf8')) as TrafficFile).exchanges);
  const requests: string[] = [];
  const misses: string[] = [];
  let baseUrl = '';
  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const body = await readBody(req);
    const method = req.method ?? 'GET';
    const key = requestKey(method, req.url ?? '/', body.toString('utf8'));
    requests.push(opts.describe(method, req.url ?? '/', body));
    const exchange = opts.record ? await forward(req, body, key) : nextRecorded(queues, key);
    if (exchange === undefined) {
      misses.push(key);
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 500, message: `no recorded answer for ${key}` } }));
      return;
    }
    if (opts.record) recorded.push(exchange);
    send(res, exchange, baseUrl);
  };
  const server: Server = createServer((req, res) => {
    handle(req, res).catch((err: unknown) => {
      misses.push(`${req.method} ${req.url}: ${String(err)}`);
      res.writeHead(502);
      res.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const close = async (): Promise<void> => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (!opts.record) return;
    const file: TrafficFile = {
      recordedOn: new Date().toISOString().slice(0, 10),
      exchanges: recorded,
    };
    writeFileSync(opts.trafficPath, `${JSON.stringify(file, null, 2)}\n`);
  };
  return { baseUrl, requests, misses, close };
}

/** A short, stable fingerprint of a text: its length and the first 12 hex digits of its sha256. */
export function fingerprint(text: string | Buffer): string {
  const hash = createHash('sha256').update(text).digest('hex').slice(0, 12);
  return `${text.length} B sha256:${hash}`;
}

/**
 * Approximate cost estimator for reporting (not billing authoritative).
 *
 * Rates are per million tokens, Standard tier, the rates of Google's pricing page
 * (https://ai.google.dev/gemini-api/docs/pricing, read 2026-10-16) with the dates
 * they take effect. Where the page has a prompt-size tier (≤ 200k / > 200k tokens)
 * the dearer tier is the row: the estimator does not see the prompt's size, so the
 * row stays an upper bound. An unpriced id takes the dearest row of its category.
 * `GEMINI_PRICING_OVERRIDES` (JSON, keyed by model id) replaces a row at run time; the
 * cache-write rule of the Gemini 4 models (`GEMINI_4_CACHE_WRITES`) applies on top of it.
 */

import { continuationInputTokens, decodedTokensBound } from '../gemini/long-decode.js';
import type { CapabilityFlags, ModelCategory } from '../gemini/model-taxonomy.js';
import {
  categorizeModel,
  costTierOf,
  isGemini4Id,
  isTextGenCategory,
} from '../gemini/model-taxonomy.js';
import { parsePricingOverrides } from './pricing-overrides.js';

/** One set of rates, USD per 1M tokens. */
export interface Rates {
  inputPerMillion: number;
  outputPerMillion: number;
  /** Cached tokens are billed at a reduced rate. Optional — falls back to 0.25× input. */
  cachedInputPerMillion?: number;
}

/** Rates that replace a row's from a UTC date on (`YYYY-MM-DD`, inclusive). */
export interface NextRates extends Required<Rates> {
  from: string;
}

export interface PricingEntry extends Rates {
  /** A price change Google has announced: in force from `next.from`. */
  next?: NextRates;
}

/** A rate on input written to Google's implicit cache, for a model family from a UTC date on. */
export interface CacheWriteRule {
  /** UTC date (`YYYY-MM-DD`, inclusive) the rule is in force from. */
  readonly from: string;
  /** The multiple of the input rate a written token is billed at. */
  readonly factor: number;
  /** The fewest input tokens of a request that writes to the cache. */
  readonly minInputTokens: number;
}

/**
 * Cache writes on every Gemini 4 model (aistudio.google.com/docs/caching, read 2026-12-24): from 2027-01-12 a request
 * of at least 4,096 input tokens writes its eligible context to the cache at 1.25x the input rate; cached reads keep
 * their rate; Gemini 3 and earlier models do not change. Google names no time zone: UTC midnight is never later than
 * US time, so an estimate never reads low. The API reports no written-token count, so every uncached input token of
 * such a request is billed as written — an upper bound (Google bills a trailing window of up to 2,050 tokens at 1x).
 */
export const GEMINI_4_CACHE_WRITES: CacheWriteRule = {
  from: '2027-01-12',
  factor: 1.25,
  minInputTokens: 4096,
};

const FLASH_3X: PricingEntry = {
  inputPerMillion: 0.75,
  outputPerMillion: 3.75,
  cachedInputPerMillion: 0.075,
  next: {
    from: '2027-01-01',
    inputPerMillion: 1.5,
    outputPerMillion: 7.5,
    cachedInputPerMillion: 0.15,
  },
};

/** The > 200k-token tier of the 3.x Pro previews (≤ 200k: 2 / 12 / 0.2). */
const PRO_3X_PREVIEW: PricingEntry = {
  inputPerMillion: 4,
  outputPerMillion: 18,
  cachedInputPerMillion: 0.4,
};

/** The 3.1 Flash-Lite rates; the page prices the model once, GA and preview ids alike. */
const FLASH_LITE_31: PricingEntry = {
  inputPerMillion: 0.25,
  outputPerMillion: 1.5,
  cachedInputPerMillion: 0.025,
};

/** Gemini 4 Argon and Carbon: one row on the page, the same rise on 2026-12-01. */
const REASONING_4: PricingEntry = {
  inputPerMillion: 2,
  outputPerMillion: 10,
  cachedInputPerMillion: 0.1,
  next: {
    from: '2026-12-01',
    inputPerMillion: 4,
    outputPerMillion: 20,
    cachedInputPerMillion: 0.2,
  },
};

/**
 * Gemini 4 Hydrogen (read 2026-11-14) and Helium (read 2026-12-24): one rate on the page, flat. The cached rate is 5 %
 * of the input rate, not the Flash line's 10 %.
 */
const FAST_4: PricingEntry = {
  inputPerMillion: 1.5,
  outputPerMillion: 7.5,
  cachedInputPerMillion: 0.075,
};

const DEFAULT_PRICING: Readonly<Record<string, PricingEntry>> = {
  // Read 2026-12-08. Flat: the page lists no dated change and no > 200k-token tier. Below the text-reasoning bound in
  // every component (the 3.x Pro previews' 4 / 18 / 0.4, Carbon's 20 output from 2026-12-01).
  'gemini-4-neon': {
    inputPerMillion: 3,
    outputPerMillion: 15,
    cachedInputPerMillion: 0.15,
  },
  'gemini-4-carbon': REASONING_4,
  // From 2026-12-15 Google routes `gemini-4-argon` to `gemini-4-carbon`, billed at Carbon's rates: this row's.
  'gemini-4-argon': REASONING_4,
  'gemini-4-hydrogen': FAST_4,
  'gemini-helium': FAST_4,
  'gemini-3-pro-preview': PRO_3X_PREVIEW,
  'gemini-3.1-pro-preview': PRO_3X_PREVIEW,
  'gemini-3.8-flash': FLASH_3X,
  'gemini-3.7-flash': FLASH_3X,
  'gemini-3.6-flash': FLASH_3X,
  'gemini-3-flash-preview': {
    inputPerMillion: 0.5,
    outputPerMillion: 3,
    cachedInputPerMillion: 0.05,
  },
  // The page lists it as `gemini-3.1-flash-image` (text input / text and thinking output).
  'gemini-3.1-flash-image-preview': { inputPerMillion: 0.5, outputPerMillion: 3 },
  'gemini-3.5-flash-lite': {
    inputPerMillion: 0.3,
    outputPerMillion: 2.5,
    cachedInputPerMillion: 0.03,
  },
  'gemini-3.1-flash-lite': FLASH_LITE_31,
  'gemini-3.1-flash-lite-preview': FLASH_LITE_31,
  // The > 200k-token tier (≤ 200k: 1.25 / 10 / 0.125).
  'gemini-2.5-pro': { inputPerMillion: 2.5, outputPerMillion: 15, cachedInputPerMillion: 0.25 },
  'gemini-2.5-flash': { inputPerMillion: 0.3, outputPerMillion: 2.5, cachedInputPerMillion: 0.03 },
  'gemini-2.5-flash-lite': {
    inputPerMillion: 0.1,
    outputPerMillion: 0.4,
    cachedInputPerMillion: 0.01,
  },
};

/**
 * Google's rolling aliases and the versioned id each served on 2026-10-16 (measured
 * by the response's `modelVersion`; re-measure when Google moves them). The target
 * only names the category: Google can move an alias to a dearer model between two
 * measurements, so an alias prices at the dearest rate of its target's category.
 */
// Exported for the tests, which check every target is a priced id.
export const ALIAS_TARGET: Readonly<Record<string, string>> = {
  'gemini-pro-latest': 'gemini-3.1-pro-preview',
  'gemini-flash-latest': 'gemini-3.8-flash',
  'gemini-flash-lite-latest': 'gemini-3.5-flash-lite',
};

/** `record[key]` when `key` is the record's own (never a prototype member such as `constructor`). */
function own<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

/** The ids the table prices (an alias is never one of them). Exported for the tests. */
export function isPricedId(id: string): boolean {
  return own(DEFAULT_PRICING, id) !== undefined;
}

/**
 * Conservative defaults for models we've never seen — one for each cost tier
 * the taxonomy assigns, plus an "unknown premium" fallback that assumes the
 * highest rate we know of. The goal is to over-estimate cost for a brand-new
 * model so a budget-capped user gets blocked at the cap instead of silently
 * overshooting it while we wait for a pricing-table update.
 */
const UNKNOWN_PREMIUM_RATE: Rates = { inputPerMillion: 10.5, outputPerMillion: 30 };
const UNKNOWN_FLASH_RATE: Rates = { inputPerMillion: 0.3, outputPerMillion: 2.5 };
const UNKNOWN_LITE_RATE: Rates = { inputPerMillion: 0.1, outputPerMillion: 0.4 };

/**
 * The conservative rate per cost tier, for a model outside the text categories
 * (image, audio, video, agent, unknown): the table prices no such family it could
 * stand for, so a `premium` one gets the highest rate we know of.
 */
const UNKNOWN_RATE_BY_TIER: Readonly<Record<CapabilityFlags['costTier'], Rates>> = {
  premium: UNKNOWN_PREMIUM_RATE,
  standard: UNKNOWN_FLASH_RATE,
  budget: UNKNOWN_LITE_RATE,
  unknown: UNKNOWN_PREMIUM_RATE,
};

/** The cached-input rate a row bills: its own, else the 0.25× input default. */
function cachedRate(row: Rates): number {
  return row.cachedInputPerMillion ?? row.inputPerMillion * 0.25;
}

/** The UTC calendar date of `at`, `YYYY-MM-DD`. */
function utcDate(at: Date): string {
  return at.toISOString().slice(0, 10);
}

/**
 * When rates are read: the instant `at`, or — `onward` — every instant from `at` on,
 * for a call without a timeout, which may settle after any announced change.
 */
interface PriceMoment {
  at: Date;
  onward: boolean;
}

/** The highest of two rate sets, per component. */
function dearerRates(a: Rates, b: Rates): Required<Rates> {
  return {
    inputPerMillion: Math.max(a.inputPerMillion, b.inputPerMillion),
    outputPerMillion: Math.max(a.outputPerMillion, b.outputPerMillion),
    cachedInputPerMillion: Math.max(cachedRate(a), cachedRate(b)),
  };
}

/** The rates of `entry` in force at `at`: its `next` rates from their UTC date on. */
function ratesAt(entry: PricingEntry, at: Date): Rates {
  const next = entry.next;
  if (next === undefined || utcDate(at) < next.from) return entry;
  return next;
}

/**
 * The dearest rates `entry` bills at `at` or at any later dated change, per component:
 * what a call that may settle at any time from `at` on can cost.
 */
function dearestEverRates(entry: PricingEntry, at: Date): Rates {
  const next = entry.next;
  if (next === undefined || utcDate(at) >= next.from) return ratesAt(entry, at);
  return dearerRates(entry, next);
}

/** The rates of `entry` for `moment`. */
function ratesFor(entry: PricingEntry, moment: PriceMoment): Rates {
  return moment.onward ? dearestEverRates(entry, moment.at) : ratesAt(entry, moment.at);
}

/** The rates a call is billed at: a row's, and the input rate of a request the cache-write rule reaches. */
interface BilledRates extends Required<Rates> {
  /** USD per 1M uncached input tokens of a request of at least `GEMINI_4_CACHE_WRITES.minInputTokens`. */
  writtenInputPerMillion: number;
}

/**
 * The multiple of the input rate `id` writes to the cache at for `moment`: the rule's factor on a Gemini 4 id from
 * its date on (for a call that may settle at any later time, always), else 1.
 */
function writeFactor(id: string, moment: PriceMoment): number {
  if (!isGemini4Id(id)) return 1;
  if (!moment.onward && utcDate(moment.at) < GEMINI_4_CACHE_WRITES.from) return 1;
  return GEMINI_4_CACHE_WRITES.factor;
}

/** `rates` with the written-input rate `id` adds for `moment`, never below the one they carry. */
function withWrites(rates: BilledRates, id: string, moment: PriceMoment): BilledRates {
  const written = rates.inputPerMillion * writeFactor(id, moment);
  return { ...rates, writtenInputPerMillion: Math.max(rates.writtenInputPerMillion, written) };
}

/** The rates `rates` bill as model `id` for `moment`. */
function billedAs(rates: Rates, id: string, moment: PriceMoment): BilledRates {
  const plain: BilledRates = {
    inputPerMillion: rates.inputPerMillion,
    outputPerMillion: rates.outputPerMillion,
    cachedInputPerMillion: cachedRate(rates),
    writtenInputPerMillion: rates.inputPerMillion,
  };
  return withWrites(plain, id, moment);
}

/** The highest of two billed rate sets, per component. */
function dearerBilled(a: BilledRates, b: BilledRates): BilledRates {
  const written = Math.max(a.writtenInputPerMillion, b.writtenInputPerMillion);
  return { ...dearerRates(a, b), writtenInputPerMillion: written };
}

/**
 * The dearest rate `rows` have for `moment` in a text category, per component (the
 * highest input, output, cached and written-input rate of its rows): an upper bound for an
 * unpriced model or an alias of that category, or `undefined` for a category no text row prices.
 */
function dearestTextRate(
  category: ModelCategory,
  moment: PriceMoment,
  rows: Readonly<Record<string, PricingEntry>>,
): BilledRates | undefined {
  if (!isTextGenCategory(category)) return undefined;
  let held: BilledRates | undefined;
  for (const [id, entry] of Object.entries(rows)) {
    if (categorizeModel(id) !== category) continue;
    const row = billedAs(ratesFor(entry, moment), id, moment);
    held = held === undefined ? row : dearerBilled(held, row);
  }
  return held;
}

/**
 * Where a model's price can come from, in the order `pricedRow` reads them.
 * Exported with `pricedRow` for the tests.
 */
export interface PricingSources {
  overrides: Readonly<Record<string, PricingEntry>>;
  aliasTarget: Readonly<Record<string, string>>;
  rows: Readonly<Record<string, PricingEntry>>;
}

/**
 * The row that prices `model`, or `undefined` when its category's bound applies:
 * an override of the id itself; for an alias, its target's override (an alias never
 * prices as a row — neither its own nor its target's); else the id's row.
 */
export function pricedRow(model: string, src: PricingSources): PricingEntry | undefined {
  const override = own(src.overrides, model);
  if (override !== undefined) return override;
  const target = own(src.aliasTarget, model);
  if (target !== undefined) return own(src.overrides, target);
  return own(src.rows, model);
}

/** The pricing sources, and the rows the category bound reads: the table with the overrides on top. */
interface LoadedPricing {
  sources: PricingSources;
  boundRows: Readonly<Record<string, PricingEntry>>;
}

let loaded: LoadedPricing | null = null;

function loadPricing(): LoadedPricing {
  if (loaded !== null) return loaded;
  const overrides = parsePricingOverrides(process.env.GEMINI_PRICING_OVERRIDES);
  const boundRows: Record<string, PricingEntry> = Object.assign(
    Object.create(null),
    DEFAULT_PRICING,
  );
  for (const [id, entry] of Object.entries(overrides)) {
    // An alias never prices as a row, so its override never sets a category's bound.
    if (own(ALIAS_TARGET, id) === undefined) boundRows[id] = entry;
  }
  loaded = { sources: { overrides, aliasTarget: ALIAS_TARGET, rows: DEFAULT_PRICING }, boundRows };
  return loaded;
}

/** The rates `model` is billed at for `moment`: the one place a rate is decided, for a reservation and a settlement. */
function pricingFor(model: string, moment: PriceMoment): BilledRates {
  const { sources, boundRows } = loadPricing();
  const row = pricedRow(model, sources);
  if (row) return billedAs(ratesFor(row, moment), model, moment);
  // An alias or an unpriced text model: the dearest rate of its category (an alias's
  // is its measured target's). Anything else: the conservative rate of its cost tier —
  // a model the taxonomy cannot place gets the premium rate rather than flash: better
  // to block an over-budget user than let a never-seen model undercharge past the cap.
  // An unpriced Gemini 4 id priced by a bound or a tier's rate still writes at its rule's rate.
  const categoryId = own(sources.aliasTarget, model) ?? model;
  const bound = dearestTextRate(categorizeModel(categoryId), moment, boundRows);
  if (bound !== undefined) return withWrites(bound, model, moment);
  return billedAs(UNKNOWN_RATE_BY_TIER[costTierOf(categoryId)], model, moment);
}

export interface CostInputs {
  /** The service tier the call runs on; flex halves the price. */
  serviceTier?: 'standard' | 'flex' | undefined;
  model: string;
  uncachedInputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  thinkingTokens?: number;
  /**
   * The moment whose rates apply. Defaults to now: a settled call is priced at the
   * rates in force when it settles; a reservation goes through
   * `estimateReservationUsd`, which covers the call's whole window.
   */
  at?: Date | undefined;
}

/** Google's flex tier is billed at half the standard price for the same model. */
export const FLEX_PRICE_FACTOR = 0.5;

function tierFactor(tier: 'standard' | 'flex' | undefined): number {
  return tier === 'flex' ? FLEX_PRICE_FACTOR : 1;
}

/** Estimated cost in USD (float). Multiply by 1e6 for micros before storing. */
export function estimateCostUsd(input: CostInputs): number {
  return costFor(input, { at: input.at ?? new Date(), onward: false }, 'reported');
}

/** Where a cost's input count comes from: the usage a settled call reported, or a reservation's estimate. */
type InputCount = 'reported' | 'estimated';

function costFor(input: CostInputs, moment: PriceMoment, count: InputCount): number {
  const p = pricingFor(input.model, moment);
  // The rule's size is per request: a call's summed input reaches it whenever one of its requests does (and may when
  // none does), so the written rate is never missed. An estimate can read under the size the real prompt reaches: a
  // reservation bills the written rate whatever its size.
  const inputTokens = input.uncachedInputTokens + input.cachedInputTokens;
  const writes = count === 'estimated' || inputTokens >= GEMINI_4_CACHE_WRITES.minInputTokens;
  const uncachedRate = writes ? p.writtenInputPerMillion : p.inputPerMillion;
  const uncached = (input.uncachedInputTokens / 1_000_000) * uncachedRate;
  const cached = (input.cachedInputTokens / 1_000_000) * p.cachedInputPerMillion;
  const output = (input.outputTokens / 1_000_000) * p.outputPerMillion;
  // Thinking tokens are currently billed as output tokens on Gemini Pro family.
  const thinking = input.thinkingTokens
    ? (input.thinkingTokens / 1_000_000) * p.outputPerMillion
    : 0;
  return (uncached + cached + output + thinking) * tierFactor(input.serviceTier);
}

/**
 * A reservation for a call that may run up to `coverMs` (its timeout; `null`: none):
 * the dearer of the cost at the rates in force at its start and at the end of that
 * window, so a call that crosses a price change settles at or under what it reserved.
 * A call without a timeout reserves at the dearest rate, per component, of every rate
 * in force from its start on.
 */
export function estimateReservationUsd(input: CostInputs, coverMs: number | null): number {
  const start = input.at ?? new Date();
  if (coverMs === null) return costFor(input, { at: start, onward: true }, 'estimated');
  const end = new Date(start.getTime() + coverMs);
  return Math.max(
    costFor(input, { at: start, onward: false }, 'estimated'),
    costFor(input, { at: end, onward: false }, 'estimated'),
  );
}

export function toMicrosUsd(dollars: number): number {
  return Math.round(dollars * 1_000_000);
}

export interface PreCallEstimateInputs {
  serviceTier?: 'standard' | 'flex' | undefined;
  model: string;
  /** Sum of file sizes in bytes — the workspace content that will be sent. */
  workspaceBytes: number;
  /** Length of the user prompt in chars — tokenised at ~4 bytes/token. */
  promptChars: number;
  /** Input tokens beyond the workspace and the prompt (the attachments), counted by Gemini. */
  extraInputTokens?: number | undefined;
  /**
   * The preflight's count of the whole request input, when it ran: the reservation takes the larger of it and the
   * bytes/4 heuristic, which undercounts dense text and is billed once per request of a long decode.
   */
  countedInputTokens?: number | undefined;
  /** Upper bound on output tokens (tool-specific default). */
  expectedOutputTokens: number;
  /**
   * The model's per-request output limit, for a call whose cap (`expectedOutputTokens`) is above it on a model with
   * long decode: the continuation requests bill the prompt again plus what was decoded before them
   * (`continuationInputTokens`), and the estimate adds that input; its output is the decode's bound
   * (`decodedTokensBound`).
   */
  perRequestOutputTokens?: number | undefined;
  /** Thinking budget, passed through as extra output tokens. */
  thinkingTokens?: number;
  /** The call's timeout in ms (`null`: none): the reservation covers the rates of that window. */
  coverMs: number | null;
  /** When the reservation is made. Defaults to now. */
  at?: Date | undefined;
}

/**
 * The input one request of a call is reserved at — and billed at when it reports no usage: the larger of the bytes/4
 * heuristic and the preflight's count, when it ran (the heuristic undercounts dense text).
 */
export function requestInputTokens(heuristic: number, counted: number | undefined): number {
  return Math.max(heuristic, counted ?? 0);
}

/**
 * Pre-call cost estimate used by the budget-reservation path. Charges
 * the workspace content at the UNCACHED rate on purpose — on the first
 * call a cache doesn't exist yet and the reservation must cover that
 * cost; on subsequent calls the cache makes the ACTUAL cost cheaper and
 * the `finalizeBudgetReservation` pass records the lower real value.
 * Over-estimating here = user sees a clear "budget would be exceeded"
 * message instead of a silent cap overshoot.
 */
export function estimatePreCallCostUsd(input: PreCallEstimateInputs): number {
  const workspaceTokens = Math.ceil(Math.max(0, input.workspaceBytes) / 4);
  const promptTokens = Math.ceil(Math.max(0, input.promptChars) / 4);
  const heuristicInput = workspaceTokens + promptTokens + Math.max(0, input.extraInputTokens ?? 0);
  const requestInput = requestInputTokens(heuristicInput, input.countedInputTokens);
  const outputCap = Math.max(0, input.expectedOutputTokens);
  const perRequest = input.perRequestOutputTokens;
  const continuationInput =
    perRequest === undefined ? 0 : continuationInputTokens(requestInput, outputCap, perRequest);
  const call: CostInputs = {
    model: input.model,
    serviceTier: input.serviceTier,
    uncachedInputTokens: requestInput + continuationInput,
    cachedInputTokens: 0,
    outputTokens: perRequest === undefined ? outputCap : decodedTokensBound(outputCap, perRequest),
    at: input.at,
    ...(input.thinkingTokens !== undefined ? { thinkingTokens: input.thinkingTokens } : {}),
  };
  return estimateReservationUsd(call, input.coverMs);
}

/**
 * Raw conversion: `micros → dollars` as a full-precision float. Sub-cent values
 * survive, so `usageMetrics` tracking of e.g. $0.0043 calls remains visible.
 * Use `formatDollarsToCents` when you want 2-decimal presentation.
 */
export function microsToDollars(micros: number): number {
  return micros / 1_000_000;
}

/** Round a dollar amount to cents. Presentation helper. */
export function formatDollarsToCents(dollars: number): number {
  return Math.round(dollars * 100) / 100;
}

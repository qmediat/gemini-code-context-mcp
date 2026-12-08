/**
 * The caching mode a call actually runs with — the one decision `ask` and `code`
 * share before `prepareContext`.
 */

import { GEMINI_4_CODENAMES } from '../gemini/model-taxonomy.js';
import type { ResolvedModel } from '../types.js';
import { logger } from '../utils/logger.js';
import type { ProgressEmitter } from '../utils/progress.js';

/** The Gemini 4 model ids (`gemini-4-argon`, …), from the one list of codenames. */
const GEMINI_4_IDS = GEMINI_4_CODENAMES.map((name) => `\`gemini-4-${name}\``).join(', ');

/** What `'explicit'` turns into when it cannot be honoured — appended to `ask` / `code`'s `cachingMode` description. */
export const CACHING_MODE_FALLBACK_DESCRIPTION = ` A model without \`createCachedContent\` (the Gemini 4 models: ${GEMINI_4_IDS}) runs \`'explicit'\` as \`'implicit'\`; when the Context Cache cannot be built or recorded, the files go without a cache; either way the response says what ran in \`cachingMode\` and why in \`cachingModeNote\`.`;

/** The caching mode a call runs with, and why it differs from the one requested. */
export interface CachingModeChoice {
  readonly mode: 'explicit' | 'implicit';
  /** Set when the requested mode could not be honoured; said to the caller and the log. */
  readonly note: string | null;
}

/**
 * The caching mode a call actually runs with. A model that does not accept
 * `caches.create` (no `createCachedContent` in its actions — the Gemini 4 models)
 * runs an `explicit` request as `implicit`: the files go inline and Gemini's
 * implicit cache applies, with no upload and no create attempt that can only fail.
 */
export function cachingModeFor(
  requested: 'explicit' | 'implicit',
  model: ResolvedModel,
  emitter: ProgressEmitter,
): CachingModeChoice {
  if (requested !== 'explicit' || model.supportsCaching) return { mode: requested, note: null };
  const note = `cachingMode 'explicit' is not available for ${model.resolved} (no createCachedContent) — running implicit: files inline, Gemini's implicit cache applies.`;
  emitter.emit(note);
  logger.warn(note);
  return { mode: 'implicit', note };
}

/** The caching mode a call ran with, as telemetry and the response record it. */
export type RanCachingMode = 'explicit' | 'implicit' | 'inline';

/** What ran, and why it differs from what was asked when it does. */
export interface RanCaching {
  readonly mode: RanCachingMode;
  readonly note: string | null;
}

const CREATE_FAILED_NOTE =
  "cachingMode 'explicit': the Context Cache could not be built or recorded — the files went without a cache; Gemini's implicit cache applies.";

/**
 * The caching mode a prepared context actually ran with: a cache id means the
 * Context Cache served the call (`explicit`); inline-only means the files went
 * inline by choice (`implicit`) or by force (`inline`: no caching allowed, a
 * workspace under the cache floor); neither means the Context Cache could not be
 * built (`caches.create` failed or named no cache) or recorded in the manifest,
 * and the files went without a cache, which Gemini's implicit cache serves
 * (`implicit`).
 */
export function cachingRan(
  prep: { readonly cacheId: string | null; readonly inlineOnly: boolean },
  choice: CachingModeChoice,
): RanCaching {
  if (prep.cacheId !== null) return { mode: 'explicit', note: choice.note };
  if (prep.inlineOnly) {
    return { mode: choice.mode === 'implicit' ? 'implicit' : 'inline', note: choice.note };
  }
  return { mode: 'implicit', note: CREATE_FAILED_NOTE };
}

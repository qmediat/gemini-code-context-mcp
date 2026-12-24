/**
 * Model taxonomy — maps Gemini model IDs to functional categories and
 * capability flags, so the resolver can refuse to dispatch (e.g.) a code
 * review to an image-generation model that happens to share the `pro` token
 * with text-gen models.
 *
 * Design principle: **allowlist-first**. Each category has an explicit list
 * of regex patterns. Unrecognised model IDs fall back to `unknown` — the
 * resolver then refuses to bind them to any alias. This is the inverse of
 * the v1.2.0 approach (blocklist of substrings like `banana`, `lyria`,
 * `research`), which required reactive maintenance whenever Google shipped
 * a new non-text-gen family under a `pro`/`flash` token. Allowlist forces
 * a conscious addition of new families rather than silently admitting them.
 *
 * When Google ships a new model family:
 *   1. Update `CATEGORY_RULES` with the canonical pattern → category entry.
 *   2. Update `docs/models.md` with the new row.
 *   3. Ship a patch release — users who haven't upgraded get the `unknown`
 *      path (aliases fail with actionable error, explicit IDs still work
 *      via direct-pass).
 *
 * The blocklist from v1.2.0 (`NON_TEXT_GEN_MARKERS`) is retained in
 * `models.ts` as belt-and-suspenders defence-in-depth — runs AFTER
 * categorisation to catch any bugs that would let a mis-categorised model
 * through. Shouldn't fire in practice.
 */

/**
 * Functional category a model belongs to. Tools bind to required categories
 * (e.g. `code` needs `text-reasoning`); the resolver refuses to return
 * models outside the required set. Unknown category = no alias picks it.
 */
export type ModelCategory =
  | 'text-reasoning'
  | 'text-fast'
  | 'text-lite'
  | 'image-generation'
  | 'audio-generation'
  | 'video-generation'
  | 'embedding'
  | 'agent'
  | 'unknown';

/**
 * Orthogonal capability flags. Multiple can apply to a single model. Used
 * by the resolver to filter WITHIN a category (e.g. `latest-pro-thinking`
 * needs `text-reasoning` + `supportsThinking: true`).
 */
export interface CapabilityFlags {
  readonly supportsThinking: boolean;
  readonly supportsVision: boolean;
  readonly supportsCodeExecution: boolean;
  /** `premium` (pro-tier), `standard` (flash), `budget` (lite). */
  readonly costTier: 'premium' | 'standard' | 'budget' | 'unknown';
}

/**
 * Rule entry: first match wins. Ordered so more-specific patterns run before
 * more-general ones (e.g. `gemini-3-pro-image` must match `image-generation`
 * before the general `gemini-.*-pro` rule classifies it as `text-reasoning`).
 *
 * Patterns are anchored with `^` where reasonable to avoid substring false
 * positives. Case-insensitive matching catches occasional display-name drift.
 */
interface CategoryRule {
  readonly pattern: RegExp;
  readonly category: ModelCategory;
  readonly costTier: CapabilityFlags['costTier'];
}

/** A Gemini 4 model: its codename and the id Google serves it under. */
export interface Gemini4Model {
  readonly codename: string;
  /** `gemini-4-<codename>`, or the codename alone (`gemini-helium`: Google's id carries no version). */
  readonly id: string;
}

/**
 * The Gemini 4 models in the order Google shipped them (argon 2026-10-13, carbon 2026-11-10, hydrogen 2026-11-12,
 * neon 2026-11-18; helium on the pricing page read 2026-12-24). Among ids of the same version the LATER codename
 * ranks first in the listing — an alias (`latest-pro`) resolves to it — by this declared order, never by the
 * alphabet. A new model is added here and its codename to one tier rule of `CATEGORY_RULES`; the tool descriptions
 * that name the Gemini 4 models read this list.
 */
export const GEMINI_4_MODELS: readonly Gemini4Model[] = [
  { codename: 'argon', id: 'gemini-4-argon' },
  { codename: 'carbon', id: 'gemini-4-carbon' },
  { codename: 'hydrogen', id: 'gemini-4-hydrogen' },
  { codename: 'neon', id: 'gemini-4-neon' },
  { codename: 'helium', id: 'gemini-helium' },
];

/** The Gemini 4 codenames, in the order of `GEMINI_4_MODELS`. */
export const GEMINI_4_CODENAMES: readonly string[] = GEMINI_4_MODELS.map((m) => m.codename);

/** `gemini-4[.N]-<word>…`: a Gemini 4 id with its version. */
const VERSIONED_GEMINI_4 = /^gemini-(4(?:\.\d+)?)-([a-z]*)/i;

/** The Gemini 4 models whose id carries no version (`gemini-helium`): only the ids `GEMINI_4_MODELS` lists. */
const VERSIONLESS_MODELS: readonly Gemini4Model[] = GEMINI_4_MODELS.filter(
  (m) => !VERSIONED_GEMINI_4.test(m.id),
);

/** The versionless model `modelId` is — its id exactly, or its `-preview` twin — or `undefined`. */
function versionlessModelOf(modelId: string): Gemini4Model | undefined {
  const base = modelId.replace(/-preview$/i, '').toLowerCase();
  return VERSIONLESS_MODELS.find((m) => m.id === base);
}

/** What a Gemini 4 id says of itself. */
export interface Gemini4Id {
  /** `4`, `4.1`, …; `4` for a codename's id without a version. */
  readonly version: string;
  /** The word after the version, lower-cased (`argon`, or `flash` for a codename-less id); `''` when none. */
  readonly codename: string;
}

/**
 * The one test of "is this a Gemini 4 model": `gemini-4[.N]-…`, or a versionless id `GEMINI_4_MODELS` lists
 * (`gemini-helium`) or its `-preview` twin; `null` for any other id (`gemini-neon` included).
 */
export function gemini4IdOf(modelId: string): Gemini4Id | null {
  const versioned = VERSIONED_GEMINI_4.exec(modelId);
  if (versioned)
    return { version: versioned[1] ?? '4', codename: (versioned[2] ?? '').toLowerCase() };
  const bare = versionlessModelOf(modelId);
  return bare ? { version: '4', codename: bare.codename } : null;
}

/** True for a Gemini 4 model id (`gemini4IdOf`). */
export function isGemini4Id(modelId: string): boolean {
  return gemini4IdOf(modelId) !== null;
}

/**
 * A Gemini 4 id that is exactly `gemini-4[.N]-<codename>`, or the versionless id `GEMINI_4_MODELS` lists for one of
 * `names`, or its `-preview` twin.
 */
function codenameId(names: readonly string[]): RegExp {
  const bare = VERSIONLESS_MODELS.filter((m) => names.includes(m.codename)).map((m) =>
    m.id.replaceAll('.', '\\.'),
  );
  const forms = [`gemini-4(?:\\.\\d+)?-(?:${names.join('|')})`, ...bare];
  return new RegExp(`^(?:${forms.join('|')})(?:-preview)?$`, 'i');
}

/** The listing rank a codename gives an id (0 for an id without one): a later codename ranks higher. */
export function codenameRank(modelId: string): number {
  const id = gemini4IdOf(modelId);
  return id ? GEMINI_4_CODENAMES.indexOf(id.codename) + 1 : 0;
}

const CATEGORY_RULES: readonly CategoryRule[] = [
  // === Image generation — MUST come before pro/flash text rules ===
  // `nano-banana-*` is Google's image-gen family (pro/flash tiers), IDs
  // like `nano-banana-pro-preview`. Shares the `pro` token with text models
  // but bills at the image tier (~10× text rates).
  { pattern: /^nano-banana/i, category: 'image-generation', costTier: 'premium' },
  // Since 2.1 the family carries the `gemini-` prefix (`gemini-nano-banana-2.1`).
  { pattern: /^gemini-nano-banana(?:-|$)/i, category: 'image-generation', costTier: 'premium' },
  // `*-image` suffix (e.g. `gemini-3-pro-image`) identifies Gemini's native
  // image-output variants.
  { pattern: /-image(?:-|$)/i, category: 'image-generation', costTier: 'premium' },
  // Google's Imagen family — dedicated image generation.
  { pattern: /^imagen-/i, category: 'image-generation', costTier: 'premium' },

  // === Audio generation ===
  // Lyria = Google's music generation family (`lyria-3-pro-preview` etc.).
  { pattern: /^lyria-/i, category: 'audio-generation', costTier: 'premium' },
  // TTS variants — any model with `-tts` suffix or `text-to-speech` in ID.
  // Token-boundary anchoring prevents `-tts-like-foo` false positives.
  { pattern: /(?:^|-)tts(?:-|$)/i, category: 'audio-generation', costTier: 'standard' },
  { pattern: /(?:^|-)text-to-speech(?:-|$)/i, category: 'audio-generation', costTier: 'standard' },
  // Native-audio variants (`gemini-2.5-flash-native-audio-preview-*`) —
  // dialog-native audio generation. Shares `flash` token with text-gen
  // models; must classify before the flash rule.
  { pattern: /(?:^|-)native-audio(?:-|$)/i, category: 'audio-generation', costTier: 'standard' },

  // === Video generation ===
  // Veo = Google's video generation family (`veo-3`, `veo-3.1` etc.).
  { pattern: /^veo-/i, category: 'video-generation', costTier: 'premium' },

  // === Multimodal Live API (bidirectional streaming) ===
  // `gemini-*-live-*` (e.g. `gemini-2.0-flash-live-001`) uses the
  // `bidiGenerateContent` WebRTC/streaming API, NOT `generateContent`.
  // Dispatching a text prompt here returns 400 or an unexpected response
  // shape. Must classify before the flash/pro text rules to avoid
  // admission as text-fast. `agent` category signals "not drop-in
  // replaceable with a text model" (flagged by GPT PR #22 review).
  { pattern: /(?:^|-)live(?:-|$)/i, category: 'agent', costTier: 'standard' },

  // === Interactions API only (not `generateContent`) ===
  // `gemini-omni-*` (`gemini-omni-flash-preview`, `gemini-omni-1.1-flash`) is
  // served only by the Interactions API. `ListModels` still advertises
  // `generateContent` for it, and a text prompt returns
  // 400 "This model only supports Interactions API." Unclassified, the family
  // sorts ahead of every `gemini-N.M-flash` (`o` > digits in the version-desc
  // sort) and `latest-flash` resolves to it. Must classify before the flash rule.
  { pattern: /(?:^|-)omni(?:-|$)/i, category: 'agent', costTier: 'standard' },

  // === Embeddings ===
  // Token-boundary anchoring: matches `text-embedding-004`,
  // `gemini-embedding-001` etc., rejects hypothetical `foo-embedding-like-helper`.
  { pattern: /(?:^|-)embedding(?:-|$)/i, category: 'embedding', costTier: 'budget' },
  { pattern: /^text-embedding/i, category: 'embedding', costTier: 'budget' },

  // === Agents (not drop-in replaceable) ===
  // Deep Research — a specialised research agent, not a conversational model.
  { pattern: /(?:^|-)deep-research(?:-|$)/i, category: 'agent', costTier: 'premium' },
  { pattern: /(?:^|-)research(?:-|$)/i, category: 'agent', costTier: 'premium' },
  // `customtools` variants require a `tools` param on every call; mis-used
  // as a conversational model returns errors.
  { pattern: /(?:^|-)customtools(?:-|$)/i, category: 'agent', costTier: 'premium' },

  // === Text tiers — AFTER all specialisations above ===
  // Lite (budget / smallest). Matches `gemini-3-flash-lite`, `gemini-flash-lite`,
  // `flash-lite`. The single `-lite` rule is a superset of the previously
  // also-listed `flash-lite` rule — the latter was unreachable dead code
  // (Grok PR #22 review finding F); removed.
  { pattern: /-lite(?:-|$)/i, category: 'text-lite', costTier: 'budget' },
  // Flash (standard speed tier).
  { pattern: /^gemini-.*-flash/i, category: 'text-fast', costTier: 'standard' },
  { pattern: /-flash(?:-|$)/i, category: 'text-fast', costTier: 'standard' },
  // Gemini 4 models ship under a codename with no pro/flash token
  // (`gemini-4-argon`, a later `gemini-4.1-argon`, `gemini-helium` without a version). Argon, Carbon and Neon are the
  // reasoning tier: thinking, 3 to 4 / 15 to 20 USD per 1M tokens — premium. Hydrogen and Helium are
  // the fast tier (Hydrogen: Google's successor of 3.8 Flash; both 1.5 / 7.5 USD) — standard.
  // Placed after every specialisation and after the lite / flash rules, so an
  // `-image` / `-tts` / `-live` variant keeps its specialised category and a
  // `-<codename>-lite` / `-<codename>-flash` variant its tier: the more
  // specific tier wins. A codename this list does not name stays `unknown`.
  // A bare codename id or its `-preview` twin only: `gemini-4-carbon-computer-use-preview` is another product
  // and stays `unknown` until a rule names it.
  {
    pattern: codenameId(['argon', 'carbon', 'neon']),
    category: 'text-reasoning',
    costTier: 'premium',
  },
  { pattern: codenameId(['hydrogen', 'helium']), category: 'text-fast', costTier: 'standard' },
  // Pro (reasoning / premium tier). Only reaches here if no specialisation
  // above claimed the model. The `^gemini-pro` rule previously at the end
  // of this list was unreachable because `/-pro(?:-|$)/i` already matches
  // `gemini-pro` (Grok PR #22 review finding K); removed.
  { pattern: /^gemini-.*-pro/i, category: 'text-reasoning', costTier: 'premium' },
  { pattern: /-pro(?:-|$)/i, category: 'text-reasoning', costTier: 'premium' },
];

/**
 * Classify a model by ID. Returns `unknown` for any ID that doesn't match
 * an explicit rule — the resolver then refuses to bind this model to any
 * text-* alias, forcing either a patch release (to extend the rules) or
 * an explicit model ID pass-through from the caller.
 */
export function categorizeModel(modelId: string): ModelCategory {
  if (typeof modelId !== 'string' || modelId.length === 0) return 'unknown';
  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(modelId)) return rule.category;
  }
  return 'unknown';
}

/**
 * Derive the cost tier from the model ID via the same rule set. When no
 * rule matches, tier is `unknown` — the resolver treats this as
 * ineligible for tiered aliases (`latest-pro`, `latest-flash`, `latest-lite`).
 */
export function costTierOf(modelId: string): CapabilityFlags['costTier'] {
  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(modelId)) return rule.costTier;
  }
  return 'unknown';
}

/**
 * Extract capability flags from the model ID plus any metadata already
 * available (supportsThinking is surfaced by `@google/genai`'s `models.list`,
 * vision / code-execution are inferred from ID patterns since the SDK
 * doesn't advertise them consistently).
 */
export function extractCapabilityFlags(
  modelId: string,
  sdkMetadata: { readonly supportsThinking: boolean },
): CapabilityFlags {
  // Single categorisation — CATEGORY_RULES runs a regex loop on every call,
  // and capability derivation previously invoked `categorizeModel` four
  // times per call. Classify once, then derive flags from the local
  // `category` variable (Copilot PR #22 review).
  const category = categorizeModel(modelId);
  return {
    supportsThinking: sdkMetadata.supportsThinking,
    // Every current Gemini text model accepts image and PDF input, the Flash-Lite
    // models included (Google's model page lists them; `countTokens` on
    // gemini-2.5-flash-lite counted an inline PNG and PDF on 2026-10-01); only
    // the embedding and media-generation categories do not.
    supportsVision:
      category !== 'embedding' &&
      category !== 'audio-generation' &&
      category !== 'video-generation',
    // Code execution is an explicit tool flag on generateContent; all
    // current Gemini 2.5+/3.x text models support it. Exclude image /
    // audio / video variants and embeddings.
    supportsCodeExecution:
      category === 'text-reasoning' || category === 'text-fast' || category === 'text-lite',
    costTier: costTierOf(modelId),
  };
}

/**
 * True iff `category` is one of the three text-gen tiers — the categories
 * that `ask` / `code` tools accept via their `requiredCategory` option.
 * Exposed for external diagnostics / tooling (`docs/models.md` alias table
 * derivations, integration tests); the resolver itself does an explicit
 * `requiredCategory.includes(...)` check per call rather than routing
 * through this helper, since `requiredCategory` can legitimately be a
 * narrower subset (`code` → `['text-reasoning']` only).
 */
export function isTextGenCategory(category: ModelCategory): boolean {
  return category === 'text-reasoning' || category === 'text-fast' || category === 'text-lite';
}

/**
 * Error thrown when a resolver call requests a category that the resolved
 * model does NOT satisfy. Actionable message: tells the caller what the
 * resolved model's category actually is and which categories the tool
 * accepts, so they can either pick a different model or file an issue if
 * they believe the taxonomy is wrong.
 */
export class ModelCategoryMismatchError extends Error {
  readonly modelId: string;
  readonly actualCategory: ModelCategory;
  readonly requiredCategory: readonly ModelCategory[];

  constructor(options: {
    modelId: string;
    actualCategory: ModelCategory;
    requiredCategory: readonly ModelCategory[];
  }) {
    const required = options.requiredCategory.join(' | ');
    super(
      `Model '${options.modelId}' is in category '${options.actualCategory}', but this tool requires: ${required}. Pass a model with a compatible category (e.g. 'latest-pro' or a literal model ID from docs/models.md). If you believe '${options.modelId}' is mis-categorised, file an issue at https://github.com/qmediat/gemini-code-context-mcp/issues.`,
    );
    this.name = 'ModelCategoryMismatchError';
    this.modelId = options.modelId;
    this.actualCategory = options.actualCategory;
    this.requiredCategory = options.requiredCategory;
    Object.setPrototypeOf(this, ModelCategoryMismatchError.prototype);
  }
}

# Models guide

Which Gemini model gets picked when you ask for one, why the resolver sometimes
refuses to dispatch, and how to pick the right alias for the job.

## TL;DR

| If you want to… | Pass this as `model` | Resolver picks from category |
|---|---|---|
| Code review / deep analysis / long thinking | `latest-pro-thinking` (default) | `text-reasoning` with `supportsThinking=true` |
| Best available pro-tier text model | `latest-pro` | `text-reasoning` |
| Fast Q&A, moderate reasoning | `latest-flash` | `text-fast` |
| Simple / cheap lookups | `latest-lite` | `text-lite` |
| Vision (screenshots, images) + text | `latest-vision` | `text-reasoning` OR `text-fast` with `supportsVision=true` |
| Specific model you know by ID | `gemini-3-pro-preview`, `gemini-2.5-flash`, etc. | (literal — category-checked against tool requirement) |

The `ask` tool accepts any of the three text tiers; `code` requires
`text-reasoning` specifically (coding benefits from reasoning tokens).

## Why this exists

Google's `models.list()` returns every model your API key can reach — including
image-generation (`nano-banana-pro-preview`, `gemini-3-pro-image`), music
generation (`lyria-3-pro-preview`), video (`veo-3`), TTS (`*-tts`), deep
research agents, and the rest. Many of these share tokens like `pro` or
`flash` with genuine text-gen models. Naively grabbing the first `pro` match
for `latest-pro-thinking` is how a code review call ends up dispatched to an
image generator — with ~10× the pricing, a rejected request shape, and a
quota bucket shared with unrelated services.

**Taxonomy** fixes this by **allowlist-first** classification: each model ID
is matched against a known rule set and assigned a category. Tools declare a
required category; the resolver refuses to dispatch to a model outside that
category. Unknown families (Google ships something we've never seen) land in
the `unknown` bucket and are excluded from every alias — forcing either a
patch release (to extend the rules) or an explicit model ID pass (where the
caller takes responsibility).

## Categories

| Category | What it's for | Example IDs | Accepted by tools |
|---|---|---|---|
| `text-reasoning` | Deep thinking, code review, long analysis | `gemini-4-neon`, `gemini-4-carbon`, `gemini-4-argon`, `gemini-pro-latest`, `gemini-3.1-pro-preview`, `gemini-3-pro-preview`, `gemini-2.5-pro` | `ask`, `code` |
| `text-fast` | Quick Q&A, shallow reasoning | `gemini-helium`, `gemini-4-hydrogen`, `gemini-flash-latest`, `gemini-3.8-flash`, `gemini-3-flash-preview`, `gemini-2.5-flash` | `ask` |
| `text-lite` | Cheapest text gen, simple classification | `gemini-flash-lite-latest`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite-preview`, `gemini-2.5-flash-lite` | `ask` |
| `image-generation` | Text → image (different pricing tier!) | `nano-banana-pro-preview`, `gemini-3-pro-image`, `imagen-4-ultra` | — (not supported by ask/code) |
| `audio-generation` | TTS, music generation, dialog-native audio | `lyria-3-pro-preview`, `*-tts`, `*-native-audio-*` | — |
| `video-generation` | Video synthesis | `veo-3`, `veo-3.1-preview` | — |
| `embedding` | Vector embeddings | `text-embedding-004`, `gemini-embedding-001` | — |
| `agent` | Specialised agents and Interactions-API-only models (not drop-in text models) | `gemini-deep-research-*`, `*-customtools`, `gemini-omni-*` | — |
| `unknown` | Family we haven't classified yet | A newly-released Google model not in our rules | — (aliases refuse; explicit ID pass fails category check) |

Gemini 4 ships its models under a codename with no `pro` / `flash` token. `gemini-4-neon`, `gemini-4-carbon` and
`gemini-4-argon` are the premium reasoning tier; `gemini-4-hydrogen` — Google's successor of 3.8 Flash — and
`gemini-helium` are the fast tier. Helium's id carries no version; Google lists it among the Gemini 4 models, and the
server treats it (and only the versionless ids it lists — `gemini-neon` stays `unknown`) as one (the cache-write rate, implicit caching only, long decode). Hydrogen and Neon take
`thinkingLevel: "XHIGH"` (Argon and Carbon answer it with a 400, Neon answers `MINIMAL` with a 400); which levels
Helium takes is not measured — a level it refuses is Gemini's 400. Among same-tier models the listing order decides an
alias (below): `latest-pro` and `latest-pro-thinking` resolve to `gemini-4-neon` when the key lists it, else
`gemini-4-carbon`; `latest-flash` to `gemini-helium` when the key lists it, else `gemini-4-hydrogen`.
`gemini-4-argon` is deprecated: from 2026-12-15 Google serves `gemini-4-carbon` for it, at Carbon's rates.
`gemini-4-argon` (and a later `gemini-4.N-argon`) is a premium reasoning model, with thinking, 32 768 output tokens on the API and implicit caching
only (it does not offer `createCachedContent`: an `ask` / `code` call with `cachingMode: 'explicit'` runs implicit on it
and says so in `cachingModeNote`, with `cachingMode: 'implicit'` in the response). The open Gemma models listed on the same endpoint (`gemma-4-*`) are
not text tiers here and stay `unknown`.

## Capability flags

Orthogonal to category — multiple can apply to a single model:

| Flag | Meaning |
|---|---|
| `supportsThinking` | Model supports reasoning / extended thinking (Gemini 2.5+, Gemini 3.x) |
| `supportsVision` | Accepts image / PDF input (every text-generation tier, Flash-Lite included since v1.20.0; not embeddings or media generation) |
| `supportsCodeExecution` | Works with the `code_execution` tool (all text-gen tiers) |
| `costTier` | `premium` (pro / Gemini 4 Neon, Carbon and Argon / image-gen / music), `standard` (flash / Gemini 4 Hydrogen and Helium), `budget` (lite / embeddings), `unknown` |

## Aliases

| Alias | Category set | Extra filter | Notes |
|---|---|---|---|
| `latest-pro` | `text-reasoning` | — | Newest pro-tier text model |
| `latest-pro-thinking` | `text-reasoning` | `supportsThinking=true` | The default for every tool when `GEMINI_CODE_CONTEXT_DEFAULT_MODEL` is unset; preferred for deep work |
| `latest-flash` | `text-fast` | — | Faster + cheaper than pro. Resolves to Gemini 4 Helium when listed, else Hydrogen; Hydrogen thinks by default, bound it with `thinkingLevel` |
| `latest-lite` | `text-lite` | — | Cheapest tier; limited capabilities. A GA ID before its `-preview` twin (`gemini-3.1-flash-lite` over `gemini-3.1-flash-lite-preview`), a versioned ID before `gemini-flash-lite-latest` |
| `latest-vision` | `text-reasoning` or `text-fast` | `supportsVision=true` | Screenshot analysis, image Q&A — give the images with `ask`'s `attachments` *(v1.20.0+)* |

Aliases **never** cross category boundaries. If your API key has no model in
the required category, the resolver throws a clear error rather than silently
falling to a different category.

## Examples

### Code review (the primary use case)

```jsonc
// Default — no `model` needed; code uses the configured default (GEMINI_CODE_CONTEXT_DEFAULT_MODEL, then the profile,
// then `latest-pro-thinking`), replaced by `latest-pro-thinking` when that default cannot reason or think.
{ "tool": "code", "task": "Review my PR for memory safety issues" }
```

Resolves to the newest pro-tier text model with thinking support. The model list is ranked by the taxonomy: the
text categories first (reasoning, fast, lite, then the rest), the cost tier, versioned IDs before the rolling unversioned
`-latest` aliases (their target is never newer than the newest versioned ID — measured 2026-10-16: `gemini-pro-latest`
serves `gemini-3.1-pro-preview`, `gemini-flash-latest` `gemini-3.8-flash`, `gemini-flash-lite-latest`
`gemini-3.5-flash-lite`; each alias is priced at the dearest rate of its target's category, see
[cost-model.md](cost-model.md)), the version descending (`3.10` above `3.9`; an ID with a version before one without;
`gemini-helium` is version 4), among Gemini 4 ids of one version the codename Google shipped last (argon, carbon,
hydrogen, neon, helium — never the alphabet), the ID descending, and a GA ID before its `-preview` twin — one order,
whatever order the API lists the models in. So `gemini-5-flash` and `gemini-4.1-flash` win over `gemini-helium`,
which wins over `gemini-4-hydrogen`, which wins over `gemini-3.8-flash`. So `gemini-4-neon` wins over
`gemini-4-carbon` and `gemini-4-argon`, all three over `gemini-3.1-pro-preview` and `gemini-pro-latest`, and every alias resolves to a versioned model whenever one is listed.
Guaranteed to NOT pick up `nano-banana-pro-preview` even if it's in your
model list.

### Quick Q&A (cheap + fast)

```jsonc
{
  "tool": "ask",
  "model": "latest-flash",
  "prompt": "What's the purpose of this config file?"
}
```

Resolves to the latest flash-tier model. Lower cost, lower latency, no
reasoning overhead.

### Vision analysis

```jsonc
{
  "tool": "ask",
  "model": "latest-vision",
  "prompt": "What's in this screenshot?"
}
```

Picks the newest vision-capable text model — prefers pro tier (`gemini-4-neon`, else `gemini-4-carbon`, else `gemini-4-argon`, when listed) but falls
back to flash if pro is unavailable.

### Explicit model ID

```jsonc
{
  "tool": "ask",
  "model": "gemini-2.5-pro",
  "prompt": "..."
}
```

Literal ID is category-checked too — passing `nano-banana-pro-preview` to
`code` throws `ModelCategoryMismatchError` with an actionable message.

### What happens when the wrong category is passed

```jsonc
// This throws:
{
  "tool": "code",
  "model": "nano-banana-pro-preview",
  "task": "..."
}
```

```
ModelCategoryMismatchError: Model 'nano-banana-pro-preview' is in
category 'image-generation', but this tool requires: text-reasoning.
Pass a model with a compatible category (e.g. 'latest-pro' or a literal
model ID from docs/models.md). If you believe 'nano-banana-pro-preview'
is mis-categorised, file an issue at
https://github.com/qmediat/gemini-code-context-mcp/issues.
```

### What happens when Google ships a new model we don't know

```jsonc
{
  "tool": "code",
  "model": "latest-pro",
  "task": "..."
}
```

If your API key has `quantum-gemini-7-supernova-2030` available (a model
our taxonomy doesn't recognise), it lands in category `unknown`.
`latest-pro` requires `text-reasoning` → no match in your available
models → the resolver throws:

```
Alias 'latest-pro' (latest pro-tier text-reasoning model) could not be
resolved — no model in category [text-reasoning] is available for this
API key. Available categories: unknown (1). Either upgrade your Gemini
API tier (https://aistudio.google.com/apikey) or pass a literal model ID
matching the tool's required category (see docs/models.md).
```

Options:
1. Upgrade the MCP server (`npm update` — a patch release adds the new
   family to the taxonomy).
2. Pass the model ID directly without `requiredCategory` enforcement
   (internal utility callers only; production tools set it).
3. Pick an already-supported model from the list above.

## Output length — how to get the model's full 65k capacity

Per [Google's model docs](https://ai.google.dev/gemini-api/docs/models/gemini-2.5-pro), Gemini 3.x / 2.5 Pro have `outputTokenLimit: 65,536`. We expose three layers of control:

| Layer | How | Effect |
|---|---|---|
| **Default (auto)** | (no config) | `maxOutputTokens` omitted from the `generateContent` config. Gemini uses its model-default cap — per Google docs equal to the model's advertised `outputTokenLimit` (65,536 for current pro tier). Model sizes the response to query complexity; short Q&A doesn't reserve full capacity. |
| **MCP-host env override** | `GEMINI_CODE_CONTEXT_FORCE_MAX_OUTPUT=true` | Every `ask` / `code` call explicitly sends `maxOutputTokens = modelOutputLimit` (65,536). Use for code-review workloads that routinely produce long OLD/NEW diff blocks. |
| **Per-call override** | `code({ task, maxOutputTokens: 8192 })` | Tightest — caps ONE call. Overrides both default and env-force. Clamped to model's limit if larger — on Gemini 4 to 1,048,576: a cap above the per-request limit continues the decode in further requests ([tools.md](tools.md#long-decode-on-gemini-4-ask-code)). |

Budget reservation always uses the effective cap (explicit OR model limit) as worst-case, so `GEMINI_DAILY_BUDGET_USD` bounds what a completed call books regardless of which layer applies ([what it does not bound](cost-model.md#what-the-daily-budget-does-not-bound)).

### Example: force max output for all code reviews

MCP host config:

```jsonc
{
  "mcpServers": {
    "gemini-code-context": {
      "command": "npx",
      "args": ["-y", "@qmediat.io/gemini-code-context-mcp"],
      "env": {
        "GEMINI_CODE_CONTEXT_FORCE_MAX_OUTPUT": "true",
        "GEMINI_DAILY_BUDGET_USD": "50"
      }
    }
  }
}
```

Every `code` call now runs at full 65k output capacity. `GEMINI_DAILY_BUDGET_USD=50` sized accordingly.

### Example: cap a specific call tight

```jsonc
{
  "tool": "code",
  "task": "Summarize these changes in ≤200 tokens",
  "maxOutputTokens": 256
}
```

Per-call cap beats any env setting.

## Response metadata

Every `ask` / `code` response includes classification in its structured
content:

```jsonc
{
  "resolvedModel": "gemini-3-pro-preview",
  "requestedModel": "latest-pro-thinking",
  "modelCategory": "text-reasoning",
  "modelCostTier": "premium",
  "fallbackApplied": false,
  // ... other fields
}
```

Use `modelCategory` + `modelCostTier` for billing dashboards or to verify
that an alias resolved to what you expected.

## When to extend the taxonomy

Open a PR against `src/gemini/model-taxonomy.ts` whenever:

- Google announces a new family that shares tokens with existing tiers
  (add pattern before the conflicting rule).
- A `costTier` is mis-reported for an existing family.
- You want to introduce a new user-facing alias.

Rules are ordered — **first match wins** — so specific patterns go before
general ones (`nano-banana` before any `-pro` fallback). Tests in
`test/unit/model-taxonomy.test.ts` lock in the contract; add a case for
every new family you classify.

## See also

- [`docs/configuration.md`](./configuration.md) — env vars, auth tiers, per-call overrides
- [`CHANGELOG.md`](../CHANGELOG.md) — release-level taxonomy changes (search for `T24` or `taxonomy`)
- [`src/gemini/model-taxonomy.ts`](../src/gemini/model-taxonomy.ts) — the rule set itself

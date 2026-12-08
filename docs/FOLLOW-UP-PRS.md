# Follow-up PRs

Real improvements surfaced by `/6step` and `/coderev` analysis that are out of scope for the v1.0 core PR. Each entry is sized, scoped, and ready to split off once a maintainer picks it up.

## Release sequencing — post-v1.2.0 roadmap

**v1.2.0 shipped 2026-04-20** with T21 (`thinkingLevel` parity on `code`) and a security fix (home-workspace reject + expanded excludes). See `CHANGELOG.md` `[1.2.0]` for the complete delta. Remaining thinking-related + reviewer-workflow follow-ups ship as **four small, sequential publishes** rather than one big batch, for the same reasons that held for the v1.2.0 sequencing:

- **Bug attribution:** each release hits npm in isolation — regression maps to exactly one PR.
- **Rollback surface:** reverting one focused commit is cheaper than unwinding a multi-PR merge.
- **Review quality:** T20 is a ~1-day structural refactor. Landing it together with smaller fixes inflates reviewer load and delays work that's already 100 % ready.
- **External testing velocity:** external users get incremental upgrades to test rather than waiting for a big-bang drop.

Each step must fully merge + publish before the next opens:

| Phase | Release | PRs | Scope | Expected size |
|-------|---------|-----|-------|--------------|
| ~~A~~ | ~~**v1.2.0**~~ ✅ SHIPPED | ~~#15, #16, #17, #18~~ | ~~`ask`/`code` thinkingLevel + alias fix + home-reject security~~ | ~~done~~ |
| ~~B~~ | ~~**v1.3.0**~~ ✅ SHIPPED | ~~#19~~ | ~~T22 + T23 bundled — TPM throttle + `structuredContent.responseText` wire-format fix~~ | ~~done~~ |
| ~~B.1~~ | ~~**v1.3.1**~~ ✅ SHIPPED | ~~#20~~ | ~~T22a + T22b + T23a deferred follow-ups — 429 retry-hint wiring + ask/code integration tests + `TextToolResult` type narrowing~~ | ~~done~~ |
| ~~B.2~~ | ~~**v1.3.2**~~ ✅ SHIPPED | ~~#21~~ | ~~Hotfix — 429 gate on retry-hint parser (hint-poisoning defence) + escaped-JSON proxy edge + test comment correctness. PR #20 round-1 GPT + Grok CRITICAL closure.~~ | ~~~20 min~~ |
| ~~C~~ | ~~**v1.4.0**~~ ✅ SHIPPED | ~~#22~~ | ~~T24 — Model taxonomy with allowlist-first category system + output-cap three-layer precedence. Tools bind to required category; resolver refuses to dispatch outside it. Closes the `nano-banana-doing-code-review` class of bug at its root (flips v1.2.0's blocklist defence).~~ | ~~~6 h~~ |
| ~~C.1~~ | ~~**v1.4.1**~~ ✅ SHIPPED | ~~#23~~ | ~~Docs hotfix — README "Upgrading to a new release" subsection documenting the `rm -rf ~/.npm/_npx` workaround for users on the `npx -y` install path who don't see a freshly-published version.~~ | ~~~15 min~~ |
| ~~D~~ | ~~**v1.5.0**~~ ✅ SHIPPED | ~~#24~~ | ~~New `ask_agentic` tool (agentic file access, no eager upload) + preflight workspace-size guard (`WORKSPACE_TOO_LARGE` on `ask`/`code`) + `excludeGlobs` glob-shape classification (extension / filename / dir buckets). Scope diverged from the original T19 plan — oversized-workspace failures were biting reviewer pipelines harder than per-call timeouts, so the agentic path + preflight was prioritised.~~ | ~~~2 days~~ |
| ~~D.1~~ | ~~**v1.5.1**~~ ✅ SHIPPED | ~~#25~~ | ~~App-layer `withNetworkRetry` (`src/gemini/retry.ts`) wrapping every direct `generateContent` call in `ask` / `code` / `ask_agentic` (including the stale-cache retry paths). Covers Node 18+ undici's `TypeError: fetch failed` — a pre-response failure shape the SDK's pinned `p-retry` 4.6.2 cannot recognise. 3 attempts with 1s → 3s → 9s exponential backoff; non-transient errors propagate on the first failure so retry budget is never spent on permanent problems.~~ | ~~~2 h~~ |
| ~~D.2~~ | ~~**v1.5.2**~~ ✅ SHIPPED | ~~#26 + #27~~ | ~~Registry prep + docs accuracy. PR #26: `mcpName: "io.github.qmediat/gemini-code-context-mcp"` added to `package.json` (required by Official MCP Registry for verified publishing), README comparison table reworked with measured benchmarks (670k-token Vite workspace: cold 125 s / $0.60, warm ~14 s / $0.60, inline baseline ~20 s / $2.35 — ~8× faster, ~4× cheaper on cache hit), "Abandoned" softened to "Unmaintained on npm since 2025-07". PR #27: docs-only follow-up — corrected a false claim in the caveat paragraph below the table (previously said v1.1.4 defaulted to `gemini-3.1-pro-preview` while main defaulted to `gemini-2.5-pro`; both actually carry `gemini-2.5-pro`; verified empirically against the npm tarball and main branch).~~ | ~~~1 day~~ |
| ~~D.3~~ | ~~**v1.5.3**~~ ✅ SHIPPED | ~~PR #29~~ | ~~Test-coverage prep patch for v1.6.0/v1.7.0 refactors. T1 unit tests for `cache-manager` (cache-decision branches + in-process mutex), `files-uploader` (hash dedup + safety-margin re-upload + concurrency cap + failure capture), `ttl-watcher` (refresh windows + 404 eviction + re-entrancy guard), `profile-loader` (3-tier resolution order + warn-on-env-key). T2 regression net for `code.tool.ts` parsers (`parseEdits` / `parseCodeBlocks`) — pin contract before T20's stream-collector refactor changes how the response string is assembled. Zero runtime change.~~ | ~~~3–4 h~~ |
| ~~E~~ | ~~**v1.6.0**~~ ✅ SHIPPED | ~~PR #30~~ | ~~T19 — opt-in per-call `timeoutMs` parameter on `ask` / `code` (1s–30min) + `iterationTimeoutMs` on `ask_agentic`. Three new env vars. New `TIMEOUT` errorCode. New module `src/tools/shared/abort-timeout.ts`. `withNetworkRetry` extended with `signal: AbortSignal`. Default disabled — zero behaviour change.~~ | ~~~3–4 h~~ |
| ~~F~~ | ~~**v1.7.0**~~ ✅ SHIPPED | ~~PR #31~~ | ~~T20 — `ask` / `code` migrated to `generateContentStream`. New `src/tools/shared/stream-collector.ts` accumulates chunks into a `CollectedResponse`. Live thinking heartbeat via `onThoughtChunk` → emitter (throttled 1500ms). D#7 — `status` separates settled vs in-flight reserved cost via new `inFlightReservedUsd` / `settledCostUsd` fields (both daily and workspace-scoped). T18 deferred to v1.8+ — re-analysis showed cancel+re-reserve is a no-op for the stale-cache retry case (same estimate); D#7 closes the user-visible symptom. 32 new tests (524 → 556).~~ | ~~~1 day~~ |

**Why T22+T23 bundled (not separate releases):** both fix a single concern ("reviewer workflows don't work today") and each PR alone doesn't deliver user-visible value — TPM throttle without wire-format fix still can't extract review text; wire-format fix without throttle still 429s on back-to-back calls. Bundling keeps the release-note story coherent for external users.

**Why v1.3.0 before v1.4.0/v1.5.0:** T22+T23 unblock code-review workflows we ALREADY use internally for `/coderev`. T19/T20 are polish on top of a working pipeline. Unblocking comes first.

**Why v1.5.1 preempted T19 into the `D.1` slot:** the `TypeError: fetch failed` dropout was empirically observed on a real multi-iteration `ask_agentic` run against a large repo — a 20-iteration loop discarded all completed iterations on a single transient blip. That failure rate was non-trivial (rough estimate ~18–26 % per invocation at 20–30 iterations × 1 % per-call transient rate — `0.99^20 ≈ 0.818` survival). T19's opt-in timeout is a future-facing guard rail; `withNetworkRetry` is present-tense incident closure. Incident closure goes ahead of opt-in polish.

**Why v1.5.2 preceded v1.6.0 (T19):** the Official MCP Registry only accepts a package once `mcpName` is in the published `package.json` — i.e. the registry verifies metadata against the npm tarball at publish time. Without shipping v1.5.2 first, the Registry submission would reject every version we had. `mcpName` is a zero-runtime-cost field (only `mcp-publisher` reads it); bundling it into a feature release would have mixed "distribution prep" with "user-facing scope" in a confusing way for changelog readers. Shipping it as a standalone docs/metadata patch kept the story clean.

**Why T19 precedes T20:** T20's stall detector needs T19's `AbortController` plumbing already in place.

**Non-goal:** skipping a minor version to collapse two features into one release. Keeping 1:1 PR-set : release ratio preserves review/rollback properties.

---

## ~~T1.~~ ✅ SHIPPED v1.5.3 — Unit test coverage for `cache-manager`, `files-uploader`, `ttl-watcher`, `profile-loader`

48 new test cases landed in v1.5.3 (`test/unit/{cache-manager,files-uploader,ttl-watcher,profile-loader}.test.ts`). Mocked `@google/genai` client; covered cache-decision branches, in-process mutex coalescing (with proper microtask pump), hash-based dedup + safety-margin re-upload, parallel pool concurrency cap, refresh windows + 404 eviction + re-entrancy guard, 3-tier auth resolution. No runtime change.

---

## T1-orig. (Original scope — preserved for context)

**Source:** GPT + Gemini + Grok reviews, April 2026.

**Why:** These files contain the product's core logic (caching, upload, auth resolution) and have only integration-test coverage today. A fast-to-run unit layer with mocked SDK would catch regressions in CI without needing a real `GEMINI_API_KEY`.

**Scope:**
- `cache-manager.test.ts` — mock `@google/genai` client; verify cache-key fingerprint matching, reuse path, rebuild-on-mismatch, inline-fallback threshold, pre-rebuild cache deletion, in-process mutex coalescing.
- `files-uploader.test.ts` — mock SDK; verify dedup by hash, safety-margin re-upload when `expires_at` < now+2h, parallel pool respects concurrency, failures collected in `UploadResult.failures` without throwing.
- `ttl-watcher.test.ts` — fake timers; verify refresh trigger (hot + within-window), skip conditions, manifest writeback.
- `profile-loader.test.ts` — env sandbox; verify priority chain (Vertex → credentials-file → env-var → throw).
- **`ask.tool.buildConfig.test.ts`** — mock `GoogleGenAI.models.generateContent`; verify the THREE mutually-exclusive `thinkingConfig` wire shapes actually leave the tool: (a) `thinkingLevel` set → `{ thinkingLevel, includeThoughts: true }` sent, no `thinkingBudget`; (b) `thinkingBudget` set (non-null) → `{ thinkingBudget, includeThoughts: true }` sent, no `thinkingLevel`; (c) neither set → `{ includeThoughts: true }` only. Added in response to PR #16 self-review finding F7 — schema tests alone don't catch drift between the Zod boundary and the `buildConfig` branch logic. Same mocking pattern applies to `code.tool.buildConfig.test.ts` once T21 lands.

**Sizing:** ~4 hours, 5 test files, adds no production deps. Pairs well with a follow-up Vitest mock-setup helper.

---

## ~~T2.~~ ✅ SHIPPED v1.5.3 — Unit tests for `parseEdits` / `parseCodeBlocks` regex in `code.tool.ts`

19 new test cases (`test/unit/code-parsers.test.ts`). Both parsers exported for testability (no behavior change). Coverage: minimal OLD/NEW, insertion (no OLD), multi-file, Unicode filenames, paths with spaces/dots, multi-line preservation, malformed input, language-tag variants, NEW-first regression-pin documenting the regex contract. Locks parser surface so the v1.7.0 streaming refactor can change response assembly without silent drift.

---

## T2-orig. (Original scope — preserved for context)

**Source:** GPT code review.

**Why:** The OLD/NEW diff regex is load-bearing for Claude Code's ability to apply Gemini's output via its Edit tool. Silent parse failures produce an empty `edits: []` array without any signal to the user.

**Scope:** Fixture-driven tests covering: happy path, empty OLD (new file), nested backticks, CRLF line endings, adjacent edits, malformed FILE header, multiple files in one response.

**Sizing:** ~1 hour.

---

## T3. TTL watcher — multi-instance coordination

**Source:** Grok code review (see [`KNOWN-DEFICITS.md`](./KNOWN-DEFICITS.md)).

**Why:** Two MCP servers on the same manifest double `caches.update` traffic. Currently WATCH status — low today, could compound with scale.

**Scope:** Add `last_refresh_at` column to `workspaces`; watcher checks `now - last_refresh_at > TICK_MS/2` before issuing `caches.update`. Soft throttle, no distributed lock needed.

**Sizing:** ~30 min.

**Trigger:** User reports of unexpected `caches.update` billing, or multi-instance usage telemetry.

---

## T4. Windows — native ACL lockdown for credentials file

**Source:** Grok code review (see [`KNOWN-DEFICITS.md`](./KNOWN-DEFICITS.md)).

**Why:** Current v1.0 emits a warning on Windows but doesn't actually restrict ACLs. Enterprise / shared-machine users silently exposed.

**Scope:** Option A — shell out to `icacls` with `/inheritance:r /grant:r "%USERNAME%:F"`. Option B — add `node-windows-acl` native module (platform binary bloat). Prefer A for smaller footprint.

**Sizing:** ~2 hours including a Windows CI job.

**Trigger:** Windows users reaching ≥10 % of installs.

---

## T5. `server.ts` CallToolResult cast cleanup

**Source:** Prior `/6step` self-review.

**Why:** Four `as CallToolResult` casts in `src/server.ts` work around the MCP SDK's union type (which includes `task` variant we don't emit). Loses type safety if the SDK ever adds required fields to our content variant.

**Scope:** Define a local `ContentToolResult` type that tightly matches the SDK's content-variant shape; use that as the handler return type; remove casts.

**Sizing:** ~20 min.

---

## ~~T6.~~ ✅ SHIPPED v1.8.0 — SIGTERM graceful-drain for in-flight tool calls

Shipped 2026-04-27. `src/server.ts` tracks each `CallToolRequestSchema` handler's `tool.execute(...)` promise in `inFlightCalls: Set<Promise<CallToolResult>>`. On `SIGINT`/`SIGTERM`, `drainInFlight(inFlightCalls, drainBudgetMs)` races `Promise.allSettled` against `setTimeout(drainBudgetMs)` — settled calls return their response cleanly; abandoned calls are logged at WARN. Configurable via `GEMINI_CODE_CONTEXT_SHUTDOWN_DRAIN_MS` (default 5000, range `[0, 60000]`). 6 new test cases in `test/unit/server-drain.test.ts` (562 → 568). Closes the reliability triangle started in v1.5.1 → v1.6.0 → v1.7.0 with clean shutdown UX.

---

## T6-orig. (Original scope — preserved for context)

**Source:** Prior `/6step` self-review.

**Why:** `server.close()` in shutdown doesn't await outstanding `generateContent` promises. Users doing a long `ask` during Claude Code restart lose the response.

**Scope:** Track in-flight promises; `Promise.race` against 5 s timeout before closing the transport.

**Sizing:** ~30 lines.

---

## T7. `schema.sql` / inline `SCHEMA_SQL` drift

**Source:** Prior `/6step` self-review.

**Why:** The `.sql` file in `src/manifest/` exists as human-readable documentation; the authoritative copy is inlined as a const in `db.ts`. Nothing pilots synchronization.

**Scope:** Delete the `.sql` file; add a single "source of truth: SCHEMA_SQL in db.ts" comment there explaining intent, OR delete entirely.

**Sizing:** trivial.

---

## T8. Spread-pattern helper

**Source:** Prior `/6step` self-review.

**Why:** `...(input.x !== undefined ? {x: input.x} : {})` appears 5+ times across tools. Helper `pickDefined(obj, keys)` would reduce repetition and prevent "forgot one tool" regressions.

**Scope:** Add `src/utils/objects.ts` with `pickDefined`; refactor call sites.

**Sizing:** ~30 min.

---

## T9. Retry loop-limit configurability for stale-cache self-heal

**Source:** This PR's `#8` fix (stale cache retry).

**Why:** Today the ask/code retry on stale cache is hard-coded to ONE retry. Pathological cases (Gemini service glitch during rebuild) could benefit from limited retries. Or a config knob for users to disable the retry.

**Scope:** Add `GEMINI_CODE_CONTEXT_STALE_CACHE_RETRIES` env var (default 1, max 3). Emit metadata in tool response when a retry was consumed.

**Sizing:** ~1 hour.

**Trigger:** User reports of "stale cache retry loop" or Gemini outages causing repeated rebuilds.

---

## T10. Auth-profile file — encrypted-at-rest option

**Source:** Long-term hardening, not from any specific finding.

**Why:** `~/.config/qmediat/credentials` is chmod 0600 plaintext. Full-disk encryption is the first line of defense, but some organisations require app-level secret storage.

**Scope:** Optional `GEMINI_CODE_CONTEXT_KEYCHAIN=macos|libsecret|dpapi` to store keys in OS keychain instead of plaintext file. Adds native deps (`keytar`-family).

**Sizing:** ~1 day. Delay until someone asks.

---

## T11. Narrow `ToolDefinition.schema` to an object-rooted Zod type

**Source:** Gemini + Grok code review of PR #5 (Apr 2026), partial finding.

**Why:** `ToolDefinition<TInput = unknown>` currently declares `schema: z.ZodSchema<TInput>`, which accepts non-object-rooted Zod schemas (`z.union`, `z.discriminatedUnion`, primitives, `ZodEffects` over non-objects) at compile time. `zod-to-json-schema` then emits `{anyOf: [...]}` or primitive-typed output, and MCP clients reject the `tools/list` response (same failure mode as the v1.0.0 / v1.0.1 ship-blocker). The PR-#5 runtime assert in `buildToolInputSchema` + the SDK round-trip test catch this at server startup, but `tsc` does not.

**Scope:** Constrain `schema` to `z.ZodObject<z.ZodRawShape, …, TInput, TInput>` (or an equivalent helper alias). Each concrete tool already uses `z.object({...})`, so no runtime change — this is pure TypeScript tightening. Complication: the current `src/tools/index.ts` has `as unknown as ReadonlyArray<ToolDefinition<unknown>>` because `ToolDefinition<AskInput>` is not assignable to `ToolDefinition<unknown>` (contravariance on `execute`). The fix should either (a) accept the cast and keep the narrower `schema` bound, or (b) redesign the registry to avoid the heterogeneous-array problem (e.g. a `defineTool<TInput>()` factory that registers through a side-channel).

**Sizing:** ~1 hour for option (a); half a day for option (b) including migrating all 5 tools.

---

## ~~T12.~~ ✅ OBSOLETE 2026-12-08 (the golden scenario reads `tools/list` through the server's own handler) — Extract `buildToolsListResponse()` as a pure function

**Source:** GPT code review of PR #5 (Apr 2026), partial finding.

**Why:** `test/unit/tool-input-schema.test.ts` reproduces the shape of the `tools/list` response (`{name, title, description, inputSchema}`) inline rather than calling the actual `server.ts` handler. If a future refactor adds post-processing to the handler — extra metadata, per-tool annotations, a wrapper around `inputSchema` — the test would pass while the handler ships a broken payload. The current handler is 5 lines, so the drift risk is small, but it grows with every additional field MCP adds (`outputSchema`, `annotations`, etc.).

**Scope:** Extract `buildToolsListResponse(tools: ReadonlyArray<ToolDefinition<unknown>>): ListToolsResult` (or its inferred type) in `src/tools/registry.ts` or a new `src/tools/list-response.ts`. The server handler and the conformance test both call it. Keeps a single source of truth for the on-the-wire shape.

**Sizing:** ~30 min. Touches `src/server.ts`, the new helper, and `test/unit/tool-input-schema.test.ts`.

---

## ~~T13.~~ ✅ CLOSED 2026-12-08 (not written: a test per behaviour, which the golden scenario holds) — Pedagogical mock-schema tests for non-object roots

**Source:** Gemini + Grok code review of PR #5 (Apr 2026).

**Why:** The PR-#5 conformance test loops over the five current production tools, which all use `z.object({...})`. The SDK round-trip assertion catches any future non-object root, but there is no explicit test that documents *which* Zod constructs are forbidden at the root and *why*. New contributors don't get a compiled-in "here's the boundary" when they add a tool with `z.union` or `z.discriminatedUnion`. Adding synthetic test fixtures — "this Zod shape SHOULD be rejected, this one SHOULD pass" — makes the spec surface self-teaching.

**Scope:** In the same test file, add a block that feeds each of `z.union([...])`, `z.discriminatedUnion('k', [...])`, `z.string()`, `z.record(z.string(), z.number())`, `z.object({}).strict()`, `z.object({}).passthrough()`, and a `ZodEffects`-wrapped object to `ListToolsResultSchema.safeParse`, asserting success / failure per the MCP spec.

**Sizing:** ~20 min, ~15 lines of test code. No production code changes. Pairs well with T11.

---

## T37. Settle a call at the rates of the model that answered (`modelVersion`), keep the category bound for the reservation

**Source:** cross-model review of PR #121 (2026-11-14).

**Why:** a rolling alias (`gemini-flash-latest`) and a text id the table does not price settle at the dearest rate of their category. Since Gemini 4 Hydrogen joined the fast tier that bound is 1.5 / 7.5 USD per 1M while Google serves `gemini-3.8-flash` (0.75 / 3.75) under the alias (measured 2026-11-14 by the response's `modelVersion`): the ledger books twice the bill and `GEMINI_DAILY_BUDGET_USD` rejects at half the real spend. The bound is right for a RESERVATION (Google may move the alias mid-call); the settlement can know better.

**Scope:** carry `modelVersion` out of `collectStream` (and the non-streaming `ask_agentic` response); in `ask`, `code` and `ask_agentic` price the settlement by it when it names a priced row, else as today. Test: a `gemini-flash-latest` call whose response names `gemini-3.8-flash` settles at 3.75 USD per 1M output.

---

## T38. `ask_agentic` reserves 4 096 thinking + 4 096 output tokens per iteration, and caps neither on the wire

**Source:** cross-model review of PR #121 (2026-11-14); true for the 3.x Pro defaults before it.

**Why:** the default model now thinks without being asked (Gemini 4 Carbon), so an iteration settles above its reservation more often; the daily budget stays a cap across completed calls (the settlement overwrites the estimate), the preflight acceptance is what is optimistic.

**Scope:** either send `maxOutputTokens` matching the reservation, or reserve from the resolved model's output cap. Decide with a measurement of real iterations on Carbon.

---

## ~~T39.~~ ✅ SHIPPED 2026-11-17 — Split `src/tools/ask-agentic.tool.ts` into modules

**Shipped as:** the tool file is the entry (the input schema, the registration, the call); the loop, the iteration, the dispatcher, the forced-finalization pass, the ledger calls, the no-progress detector, the results and the instructions are modules under `src/tools/agentic/` (`docs/architecture.md`); the largest file of the tool is now `src/tools/agentic/workspace-tools.ts` (30 KB, unchanged), the entry is 18 KB. The split keeps the tool's behaviour apart from the fixes it carries, each in the CHANGELOG: a loop iteration's 429 seeds the throttle's retry hint once (the seeding is `seedRetryHint` in `src/tools/shared/throttle.ts`, the one rule of `ask`, `code` and `ask_agentic`), a pass whose response carries no usage is booked and released at its estimate, and a call without a daily budget writes a usage row per billed pass. Tests were added for the ledger, the tool batch and the call trace, and the two 429 tests of `test/unit/ask-agentic.test.ts` were adjusted to the hint seeded once; the published input schema is the fixture's, and the file's `eslint-suppressions.json` entry is gone — every unit is within the structure limits. The scope below is the entry as written.

**Source:** the reviews of PR #131 (2026-11-17).

**Why:** the file is 107 KB, one tool in one module. It did not fit the review packets of two of the automated reviewers (Codex, Grok), so PR #131 was reviewed with their packet caps raised inside their model windows. A file a reviewer cannot read whole is reviewed in part or at a raised price.

**Scope:** split it by concern (the loop, the sandboxed tools, the budget and throttle settlement, the result) into modules under `src/tools/agentic/` with the tool file as the entry; no behaviour change, the existing tests green unchanged. The immediate next PR after #131.

---

## T40. A reopened continuation request keeps its throttle place while the reopening falls inside its reservation's window

**Source:** the reviews of PR #131 (2026-11-17); named as a limit in `docs/tools.md` (*Between requests*).

**Why:** a continuation request refused at its opening with 429 or 503 gives up its TPM reservation and takes a new one (`DispatchThrottle.renew`, `src/tools/shared/dispatch-throttle.ts`). Behind another call's future-dated reservation the new one can wait a whole minute's window although Google asked for a second or two; the per-minute limit holds, the cost is latency under a `timeoutMs` that already holds a billed request. Measured on the build: two calls of 60 000-token continuations under a 100 000 limit, both refused with a 1 s hint, waited 123 s and 62 s.

**Scope:** a rule in `dispatch-throttle.ts`: the reopening keeps the slot it holds while it falls inside that reservation's window, and takes a new one only past it. Its own PR, with a test of two calls refused at once.

---

## T41. Measure what the API answers to a continuation request whose input passes the model's input window

**Source:** the reviews of PR #131 (2026-11-17).

**Why:** `boundByInputWindow` (`src/gemini/long-decode.ts`) cuts a long decode's cap so that no continuation request's prompt plus decoded tokens pass the input window, on the premise that the API refuses such a request. The premise is assumed, not measured: the repository holds a measurement of what a continuation request bills, none of a refusal at the window. If the API continues past the window, the cut truncates answers it would have finished; if it refuses, the cut is right.

**Scope:** one paid call whose prompt plus decoded tokens come near the model's input window, without the cut, recording what the continuation request answers (the error and its status, or a completed request and its billed input). Then keep the cut, or drop it, and say which in `docs/tools.md` and `docs/cost-model.md`.

---

## ~~T42.~~ ✅ SHIPPED 2026-11-17 — Billed work is booked on every failure path

**Shipped as:** one rule for `ask`, `code` and `ask_agentic`, written in `docs/cost-model.md` ("What is booked when a call fails"): a request is billed once its model call completed (its stream reached its end, or the forced-finalization pass's `generateContent` returned); a stream that failed or was aborted before its end is booked 0, as `ask` already did. Every `ask_agentic` pass is closed once by `closePass` (`src/tools/agentic/ledger.ts`): the iteration marks its call completed the moment its stream ended, so a timeout in its tool batch or a throw while its response is read books it (the usage read, else the estimate) and releases its TPM reservation at that input; only a pass whose call did not complete is cancelled. A pass whose usage read throws is booked at its whole reservation (`passReservedUsage`), one whose response reports no usage at its input estimate. `recordBilledCall` (`src/tools/shared/call-ledger.ts`) is best-effort for the three tools: a failed usage-row insert is logged like a failed finalize, and the paid answer of `ask` / `code` is returned. The probe scenario `iter-malformed` throws inside the stream collector, before the stream's end, so it stays cancelled under that rule. In the same PR: a pass booked before it failed reports its billed fields in the error result, and the message of a booked iteration `TIMEOUT` says it is booked; the docs and the timeout messages say that whether Google bills a request aborted after its stream opened is not measured (T43), and where the daily budget is not a bound. The time bounds of an agentic call stay as they were (a tool batch longer than `stallMs` still ends the call as a stall, now booked): T44. The scope below is the entry as written.


**Source:** the last cross-model reading of PR #133 (2026-11-17), findings X1 and X2; both pre-date the split and are not fixed in it.

**Why:** (1) an `ask_agentic` iteration whose model call completed and then timed out in its tool batch, or threw while its response was read, cancels both reservations: the billed spend is booked 0, where the forced-finalization pass books it (the reading's probe scenarios `iter-timeout-tools` and `iter-malformed`). (2) A failed usage-row insert is logged for `ask_agentic` but still throws out of `settleAnswer` for `ask` and `code`, so a paid answer is lost.

**Scope:** one rule for the three tools. The completed call is settled through `settleBilledPass` on those exits (the flight is marked once the stream completed and keeps its usage; `iterationFailure` settles when marked, cancels otherwise); `recordBilledCall` treats the usage-row insert as best-effort after the answer exists (log and continue, as the finalize already does), with a test per tool and a test of a grep delayed past `iterationTimeoutMs` expecting the reported tokens finalised.

---

## ~~T44.~~ ✅ SHIPPED 2026-11-17 — The time bounds of an agentic call — one table, one mechanism

**Shipped as:** the design note `docs/DESIGN-agentic-time-bounds.md` — today's bounds and the target as one table per path, the five open questions decided — and one mechanism: a `PassClock` per pass (`src/tools/agentic/pass-clock.ts`), one `AbortController`, the pass deadline (`iterationTimeoutMs`) and the current phase's timer (at most two), entered at `tpm-wait`, `opening`, `stream` (the first chunk), `tools` (the call completed) and `finalization`; a phase's default (`phase-defaults.ts`: 600 s for each request's opening, a stream's silence and each request of the forced pass, 120 s without executor progress for the tools) applies only where no knob bounds it; `stallMs` watches a stream's gaps only. The tools phase — `planDispatch` and the batch raced as one — ends at its bound: the workers take no queued call once it fired, the executors get the pass's watch — its signal and its progress report, read together at each checkpoint (the walks of `find_files` / `grep` / `list_directory` per directory and entry, `read_file` around its read, which the signal aborts), a late result is dropped, and the `TIMEOUT` is `retryable: false` with `toolCallsRunning` when tool calls still run after a 1 s grace. The result carries `timeoutPhase` and `timeoutSource` (no new `timeoutKind`), and one hint table names the knob — `ask_agentic`'s, or `ask`'s on its fallback. `ask`'s fallback (`src/tools/ask-agentic-fallback.ts`) forwards the knobs `ask` resolved (per call, else its env vars) — `timeoutMs` → `iterationTimeoutMs`, `stallMs` → `stallMs` — disposes `ask`'s controller at the hand-off and lifts both new fields. The money rule is unchanged: a bound in the tools phase books the completed pass at the bound, one before the stream's end books 0. Unbounded on purpose: the setup (workspace open, model resolution — Q5). The model's regex in `grep` runs synchronously and no timer can end it: T45. The scope below is the entry as written.

**Source:** PR #134 (T42), 2026-11-17. Opened 2026-11-17. Three patches in that PR changed these bounds — the stall watchdog paused at an iteration's stream end, then a 120 s tool-batch ceiling (`timeoutKind: 'tool-batch'`) with the `ask` fallback forwarding `stallMs` as `stallMs` — and each opened another gap in the same mechanism; the PR went back to the bounds of 1.24.0 and this entry carries them.

**Why:** (1) The stall watchdog of an `ask_agentic` iteration stays armed after its stream ended: a tool batch longer than `stallMs` fails the whole call as a false `stall` (`TIMEOUT`, `timeoutKind: 'stall'`; since T42 the pass is booked). The `ask` → `ask_agentic` fallback turns `stallMs` into `iterationTimeoutMs` (`min(timeoutMs, stallMs)`), so there too a batch longer than `stallMs` fails the call. (2) `iterationTimeoutMs` does not end a tool batch that never returns: the abort is checked only after `dispatchToolCallsParallel` returned (`throwIfIterationAborted`, `src/tools/agentic/iteration.ts`), so a hung file system call hangs the call with its reservations in flight.

**Why its own PR:** each bound touched in PR #134 moved a phase of the call from one bound to none — a fallback with only `stallMs` whose request hangs before its first chunk was unbounded (1.24.0 ends it at `stallMs`), `planDispatch` ran outside the batch's bound, and the dispatcher kept starting queued tool calls after the bound fired while the result said `retryable: true`. The bounds need one design, not another patch.

**Design note first (`docs/DESIGN-agentic-time-bounds.md`), before any code, answering:**
- A table of every phase of a call — the TPM wait, a request's opening (before its first chunk), the gaps inside a stream, path resolution (`planDispatch`), the tool batch, the forced-finalization pass — against every knob combination — none; only `stallMs`; only `iterationTimeoutMs` / `timeoutMs`; both; a direct `ask_agentic` call and the `ask` fallback — giving the bound that applies in each cell and the result it ends with (`errorCode`, `timeoutKind`, `retryable`, the booking). Today's cells (1.24.0 and T42) are the first column of that table.
- Whether the executors take an abort signal, and what happens to the tool calls still queued once a bound fired: a `TIMEOUT` is `retryable: true` only if nothing of the call keeps running.
- One mechanism every phase reads (the iteration's `TimeoutController`, extended), never a second timer beside it; whether a new `timeoutKind` is needed, and then every reader of the kind (`ask`'s lift of the fallback's kind, the knob hints, `docs/configuration.md`) changes with it.

**Findings it must close:** PR #134's first cross-model reading X2 (the watchdog armed through the batch); its last reading X1 (a fallback with only `stallMs`: the request's opening, the TPM wait and the forced pass unbounded), X2 (`planDispatch` outside the bound), X3 (queued tool calls started after the bound fired), X5 (`ask`'s docs name `total | stall` only, and a hint naming `iterationTimeoutMs`, which `ask` does not take), X6 (no check that the fallback lifts every kind; timing margins); round r1 codex R1 (the fallback still turns `stallMs` into the per-iteration cap), ds4pro R1 and qwen d2 (a paused watchdog left a hung batch unbounded with only `stallMs` set), qwen d3 (a comment that claimed a later stream re-arms the watchdog).

**Test plan (the tests PR #134 wrote for the bounds and took out with them, to be rewritten against the table):** a batch that outlasts `stallMs` after the stream ended answers (direct call and `ask` fallback); a stream silent after its first chunk is still a stall, booked 0; a batch that never returns ends at `iterationTimeoutMs` when set, and at the table's bound when only `stallMs` or nothing is set, the pass booked and its fields reported; the `ask` fallback reports which knob bound it (`iterTimeoutMs`, `iterTimeoutSource`, `stallMs`) and lifts every `timeoutKind` the agentic call can return; a fallback with only `stallMs` whose request hangs before its first chunk ends at its bound; a path resolution that hangs at the `maxFilesRead` cap ends at the iteration's bound with the pass closed once; no queued tool call starts after the bound fired; F2 (`test/unit/ask-agentic.test.ts`) ends at the timer instead of after the slow executor. Each one red on 1.24.0's code where it changes behaviour, with margins that hold on a CI runner two to three times slower.

---

## T43. Measure what Google bills for a stream aborted after its first chunks

**Source:** the cross-model reading of the T42 PR (2026-11-17), finding X1. Opened 2026-11-17.

**Why:** `ask`, `code` and `ask_agentic` book a request whose stream opened and was then aborted or failed at 0 and give its reservations back (`docs/cost-model.md`, *What is booked when a call fails*). Whether Google bills such a request is not measured, and Google does not document it as far as we found. If it does, `GEMINI_DAILY_BUDGET_USD` and the TPM window are not a bound for it: at most the request's whole input plus what it decoded before the abort is left out of the ledger (*What the daily budget does not bound*), and a `TIMEOUT` is `retryable: true`.

**Scope:** one or two paid calls whose stream is aborted after its first chunks (a `stallMs` or `timeoutMs` that fires mid-decode), comparing the usage page of the key's project and the `usageMetadata` of the partial stream with a completed call. Then decide: book such a request at the estimate (its input, plus the decoded tokens when known), so the budget is a bound again, or keep 0; say which in `docs/cost-model.md` and in `ABORTED_REQUEST_NOTE` (`src/tools/shared/abort-timeout.ts`).

---

## T45. A time bound on the model's regex in `grep`, and `grep`'s walk past its match cap

**Source:** the design note of T44 (`docs/DESIGN-agentic-time-bounds.md`, *Not in scope*, D12), 2026-11-17. Opened 2026-11-17.

**Why:** `grep` compiles the model's pattern and runs it synchronously on every line of every file it walks (`grepLines`, `src/tools/agentic/workspace-tools.ts`). A pattern with catastrophic backtracking (`(a+)+$` on a long line) blocks the event loop inside `regex.test`: no timer of the pass clock can fire, so neither `iterationTimeoutMs` nor the tools default ends the call, and every other call the server is serving stalls with it. Separately, the walk goes on reading every file after it has 100 matches (it only counts them), so a common pattern over a large workspace reads the whole tree.

**Scope:** one of — (a) run the matching in a worker thread with a deadline the pass clock can terminate (`worker_threads`, the pattern and the file text passed in; the cost is a thread per grep); (b) a linear-time engine for the model's pattern (RE2 through `re2-wasm` / `node-re2`, a dependency, and some JavaScript syntax refused — backreferences, lookarounds); (c) refuse patterns a static check marks as super-linear (`safe-regex2` / `recheck`; a heuristic with false positives and negatives) and cap the line length matched. Decide with a measurement of each on a large workspace; then stop the walk once the match cap is reached, reporting `truncated` and a total that says "at least". Its own PR.

---

## T46. One secret-file list for the eager path and the agentic path

**Source:** found while fixing the agentic executors' secret denylist, 2026-11-17. Opened 2026-11-17.

**Why:** the eager path of `ask` / `code` excludes by default the files `docs/security.md` names (`.netrc`, `.pypirc`, `.npmrc`, `.pgpass`, `.git-credentials`, `credentials`) and the secret directories; the agentic sandbox's list is longer (`credentials.json`, `secrets.json`, `secrets.yaml`, `secrets.yml`, `service-account.json`, the dot-env names `.env`, `.env.local`, `.env.development`, `.env.production`, `.env.test` and `.env.staging`, `.htpasswd`, and the key extensions `.pem`, `.key`, …; `src/tools/agentic/sandbox.ts`). So a workspace holding `credentials.json` has it uploaded by `ask` / `code` while `ask_agentic` refuses it.

**Scope:** decide whether the indexer's default excludes take the agentic list (unconditional, as the existing ones are — `includeGlobs` cannot re-enable them); it changes which files `ask` / `code` upload and the workspace hash of a workspace that holds such a file — a public contract, the maintainer's decision; then one list both paths read.

---

## ~~T47.~~ ✅ SHIPPED 2026-11-17 — Split `src/tools/ask.tool.ts` into modules

**Shipped as:** the tool file is the entry (the registration and the call: opened, its stage steps run in order, the failure result, closed; 3.7 KB, 87 lines); the model step, the attachments, the scan, the guard and the `ask_agentic` fallback (handed back pending, returned unawaited), the sizing, the thinking, the request, the answer and the results are modules under `src/tools/ask/` (`docs/architecture.md`); what `ask` and `code` repeated is one piece in `src/tools/shared/` read by both (`eager-call.ts`, `eager-steps.ts`, `eager-answer.ts`, `serviceTierOrRefusal` in `service-tier.ts`), and `code`'s `executeCodeBody` is an orchestrator over those pieces and its own steps in `src/tools/code.tool.ts`. No behaviour change (no CHANGELOG entry; the defect the reading found below the split, a cache create that returns no name, is T51): the existing tests' assertions unchanged, and a differential probe of 247 scenarios (`docs/DESIGN-ask-tool-modules.md`, "Proof plan") traces every result, message, field order, ledger and throttle call identically on `main` and on the branch. Both tool files left `eslint-suppressions.json` and `jscpd-baseline.json` (the repeats 2,599 → 2,215 lines, the suppressions 89 in 31 files → 80 in 28, `reindex`'s `execute` with them); every unit of the entry, `ask/` and the shared pieces is within the structure limits. The scope below is the entry as written.


**Source:** the review of PR #135 (2026-11-17). Opened 2026-11-17.

**Why:** the file is 55 KB, one tool in one module. Beside the change set of PR #135 it did not fit the review packet of one of the automated reviewers (Grok), so that PR was reviewed with that packet's cap raised inside the model's window. PR #135 also touched the file (the `ask_agentic` fallback moved out to `src/tools/ask-agentic-fallback.ts`), so by Rule 2 of `docs/SYSTEMIC.md` the rest of its baseline entries (`complexity` 1, `max-depth` 2, `max-lines-per-function` 1, and its 214 duplicated lines, most of them shared with `src/tools/code.tool.ts`) leave in the next PR.

**Scope:** split it by concern, as T39 did for `ask_agentic` (the input schema and the registration as the entry; the preflight and the workspace guard, the cache and context preparation, the request and its long decode, the settlement, the results as modules), and move what `ask` and `code` repeat into `src/tools/shared/`; no behaviour change, the existing tests green unchanged, a differential probe of the tool's results on `main` against the branch. The immediate next PR after #135.

---

## T48. Three fields in which the results of `ask` and `code` differ

**Source:** the design note of T47 (`docs/DESIGN-ask-tool-modules.md`, decision Q7). Opened 2026-11-17.

**Why:** the split of T47 moves what the two tools repeat into `src/tools/shared/` but builds every result in its own
tool, so each keeps its fields. Three differences stay:

1. `code`'s answer reports no `filesSkippedTooLarge` (`ask` does: `src/tools/ask.tool.ts:934`; `code`'s scan fields,
   `src/tools/code.tool.ts:795-804`, have no such key).
2. `code`'s answer reports no model `fallbackApplied` (`ask`: `src/tools/ask.tool.ts:916`; `code`'s answer,
   `src/tools/code.tool.ts:763-820`, has none).
3. `code`'s `TIMEOUT` before the model resolved carries no `serviceTier` (`src/tools/code.tool.ts:849-857` spreads the
   model audit, empty until `:397`); `ask`'s carries the requested tier (`src/tools/ask.tool.ts:997`, `reportedTier()`).

**Scope:** aligning any of them is a change of a result that callers read — the maintainers' decision, with its own
CHANGELOG entry; not a refactor. After T47 (line numbers above are of `main` before T47).

---

## T49. Move `code`'s schema, parsers and steps into `src/tools/code/`

**Source:** the design note of T47 (`docs/DESIGN-ask-tool-modules.md`, decision Q4). Opened 2026-11-17.

**Why:** after T47 `src/tools/code.tool.ts` is 812 lines: its steps, typed stages and result groups stand apart
inside the file, but one file still holds the input schema, the two parsers, the model choice, the four steps, the
request and the results — past the 600 lines at which Q4 said they move.

**Scope:** layout only, as T39 and T47 did for `ask_agentic` and `ask`: the entry keeps the registration and
`executeCodeBody`; the schema (`code/input.ts`), the parsers, the steps and the results become modules under
`src/tools/code/`, the entry re-exporting what the tests and `src/tools/index.ts` import from it today. No behaviour
change: the existing tests green unchanged and the differential probe of T47 identical on `main` and the branch.

---

## ~~T50.~~ ✅ OBSOLETE 2026-12-08 (the file left the suite in its pruning) — A load-sensitive time bound in `test/unit/agentic-time-bounds.test.ts`

**Source:** the cross-model reading of T47's branch, 2026-11-17. Opened 2026-11-17.

**Why:** "each request of the forced pass, its backoff included, gets the whole finalization default" failed twice
when three suites ran in parallel on one machine, and passes alone. It gives the forced pass a default of 1,500 ms
real time; under load the scripted requests and their backoff take longer than that, so the test measures the
machine, not the rule.

**Scope:** drive the pass clock with a fake clock (vitest's fake timers on the clock the test replaces), or widen the
default the test sets to a margin no loaded runner reaches; then run the file under load (three suites at once) ten
times without a failure.

---

## ~~T51.~~ ✅ SHIPPED 2026-11-17 — A cache create that returns no name is a failed create

**Shipped as:** a create that answers with an empty name or none takes the failed-create path (the warning, the row without a cache id, the files inline). Two defects of the same create step were fixed with it: the stored expiry now reads the TTL the create request sends (whole seconds, at least 60 — a TTL of 30 was recorded as 30 s against Google's 60 s), and a cache whose manifest write fails after a successful create is deleted, best-effort, with a warning that names the manifest write (before, it stayed alive and unrecorded until its TTL). Each has a `### Fixed` line in the CHANGELOG and a test red on the code before it. `doPrepareContext` (260 lines, complexity 32) is an orchestrator over named steps in `src/cache/cache-manager.ts` — the call's start (`startCall`), one row writer (`writeWorkspaceRow`), the inline exit shared by the inline modes and the token floor (`prepareInline`, fed the debug line by `inlineModeLine` / `tokenFloorLine`), the reuse (`reusedCache`), the uploads and their threshold (`uploadForCache`, `assertUploadsComplete`), the create (`buildCache`, `createCache`), the record with the previous cache's delete (`recordCreatedCache`) and the failed-create path (`fallBackInline`, `reportCreateFailure`) — with typed values between them; `invalidateWorkspaceCache` is split the same way and has unit tests now. The split changes no behaviour: across 92 cases of `prepareContext` (reuse, rebuild, the inline modes, the token floor, failed uploads and creates, manifest faults, concurrent calls), every client call, manifest call, log and progress line, the return and the final rows were compared with the fixed code before the split, and with `main` apart from the cases the three fixes change; the unit tests in `test/unit/cache-manager.test.ts` hold the order of the record failure's delete and row write, the reuse test, the in-flight entry, the expiry clock and the purge. `src/cache/cache-manager.ts` left `eslint-suppressions.json` (80 suppressions in 28 files → 77 in 27) and `jscpd-baseline.json` (2,215 → 2,157 lines). The scope below is the entry as written.

**Source:** the cross-model reading of T47's branch, 2026-11-17 (the request `code` builds). Opened 2026-11-17.

**Why:** `doPrepareContext` (`src/cache/cache-manager.ts`) keeps whatever name `caches.create` returned. An empty
name is stored as the cache id: `code` then sends the bare prompt with the inline config and no workspace files
(its contents test `cacheId !== null`, its config tests a truthy id). A create that returns no name at all gives a
context with no cache id and no inline files, on `ask` and `code` alike. Google has not been seen to return either;
nothing checks.

**Scope:** a create without a usable name takes the failed-create path that exists (the warning, the manifest
without a cache id, the files inline); a test red on the code before; a `### Fixed` line in the CHANGELOG. The fix
changes `doPrepareContext`, 181 lines and in `eslint-suppressions.json`: by Rule 2 of `docs/SYSTEMIC.md` it leaves
the baseline in the same PR — split by concern, with a differential probe of `prepareContext`'s results and
manifest writes on `main` and the branch. The immediate next PR after T47.

---

## T52. One mock of `indexer/workspace-validation` for the test suites

**Source:** the review of PR #137 (2026-11-17). Opened 2026-11-17.

**Why:** eight unit suites mock `src/indexer/workspace-validation.js` with a factory of their own. Six of the
factories export the `WorkspaceValidationError` class the workspace refusal tests with `instanceof`
(`src/tools/shared/workspace-refusal.ts`); two — `test/unit/ask-attachments.test.ts` and
`test/unit/service-tier.test.ts` — export only `validateWorkspacePath`, so the first test there that makes the
validation throw stops at the missing export instead of reaching the refusal. No test does so today. The factories
are also a repeat the duplicate baseline holds: adding the class to the two would grow it.

**Scope:** one factory in the test helpers (where the repository's test-helper exemplar keeps them), read by the
eight suites through `vi.mock(path, factory)`; the repeated blocks leave `jscpd-baseline.json`. No production
change.

---

## T53. A live cache orphaned when a call takes the inline path

**Source:** the split of `doPrepareContext` (T51), 2026-11-17. Opened 2026-11-17.

**Why:** two paths of `prepareContext` (`src/cache/cache-manager.ts`) write the workspace row with no cache id
while the cache the previous row named stays alive on Google's side: the inline exit (`ask`'s `noCache`,
`cachingMode: 'implicit'`, `code`'s `codeExecution`) and the token-floor exit (a workspace now below
`cacheMinTokens`), both through `prepareInline`. Nothing deletes that cache and nothing can reuse it, since no row
names it any more: it is billed until its TTL. For example: the row names a live cache and the next call passes
`noCache: true`, or its workspace shrank below the floor — the row is written with no cache id and no `caches.delete`
is sent. The failed-create path (`fallBackInline`) deletes the previous cache after its row write, as a successful
rebuild does.

**Scope:** a cost decision for the maintainers, one of two remedies: keep the pointer on these paths (the next
caching call whose fingerprint matches reuses the cache until its TTL), or delete the cache when the pointer is
dropped (the existing `bestEffortDeleteCache`, as after a rebuild). A test per path, red on the code before; a
CHANGELOG line.

---

## T54. Two concurrent builds for one workspace with different fingerprints

**Source:** the split of `doPrepareContext` (T51), 2026-11-17. Opened 2026-11-17.

**Why:** the in-flight map of `prepareContext` (`inFlightKey`, `src/cache/cache-manager.ts`) coalesces only calls
with the same key. Two calls on one workspace whose keys differ — for example `ask` and `code`, whose system prompts
differ — both upload, both create a cache, both delete the previous cache, and the row keeps the cache of the last
writer: the other cache is untracked until its TTL. For example: the row names `cachedContents/old`, and `ask` and
`code` start at once; both read that row, both create a cache, both send `caches.delete` for `cachedContents/old`,
and the row ends on the cache of the second to write.
The cache a build deletes can also be the one a concurrent call of that cache's own fingerprint is still decoding on: before that call has completed a request its stale-cache retry rebuilds, after one (a later request of a long decode) it fails with its completed requests billed; the per-workspace build lock of the Scope is what would close it.
`ttlSeconds` is not in the key, and need not be: it is a process-wide setting, `config.cacheTtlSeconds`
(`src/config.ts:217`, read from `GEMINI_CODE_CONTEXT_CACHE_TTL_SECONDS`), which the one caller passes unchanged
(`src/tools/shared/eager-answer.ts:69`), so two calls in one process cannot ask for different TTLs. The same race
between two server processes is `docs/KNOWN-DEFICITS.md`'s.

**Scope:** a per-workspace build lock, so a second build for the workspace waits for the first and then decides on
the row it left — a new mechanism, its own PR, with a concurrency test red on the code before; `docs/ACCEPTED-RISKS.md`
then says what the lock holds.

---

## T55. One clock for a cache's stored expiry

**Source:** the cross-model reading of T51's branch, 2026-11-18. Opened 2026-11-18.

**Why:** two writers store a workspace row's `cacheExpiresAt` from different clocks. The create (`createCache`,
`src/cache/cache-manager.ts`) stores the local clock read after the create's answer plus the TTL, so the stored
expiry is later than Google's own by up to the answer's latency. The TTL watcher (`src/cache/ttl-watcher.ts`) stores
the `expireTime` Google answers to `caches.update`, and counts locally only when the answer carries none. A local
count is immune to a skew between this machine's clock and Google's; Google's `expireTime` is exact when the clocks
agree. The reuse test (`isUsableExistingCache`) compares the stored expiry with the local clock without a margin, so
a request can be sent on a cache that expired within that latency; the stale-cache retry of `ask` and `code`
rebuilds it.

**Scope:** a decision for the maintainers, one of two rules: store Google's `expireTime` when the create's answer
carries one (as the watcher does), or keep the local count and give the reuse test a margin. Either way the create
and the watcher store the same clock; a test of the rule red on the code before; a CHANGELOG line.

---

## T56. The tests are not type-checked

**Source:** the review of PR #138, 2026-11-18. Opened 2026-11-18.

**Why:** `tsconfig.json` excludes `test`, so `npm run typecheck` checks no test file. A throw-away config that
includes `test/unit/cache-manager.test.ts` reports two errors there: `mkModel` lacks `longDecodeTokenLimit`, and a
`resolveCreate?.()` call is narrowed to not callable. The review of that PR also found untyped mocks whose assertions
did not type-check.

**Scope:** a `tsconfig` for the tests and a `typecheck:test` step in `npm run typecheck` and in CI, the existing
errors fixed file by file.

---

## ~~T14.~~ ✅ OBSOLETE 2026-11-14 (the import is gone with T15) — Biome rule — restrict `zod-to-json-schema` imports to `registry.ts`

**Source:** Gemini code review of PR #5 (Apr 2026), accepted but low-priority.

**Why:** `buildToolInputSchema` exists specifically to centralise the `zod-to-json-schema` call with the mandatory `$refStrategy: 'none'` and NO `name` option. A careless refactor could re-inline `zodToJsonSchema(...)` in `server.ts` (or elsewhere), bypassing the helper and re-introducing the v1.0.0 / v1.0.1 ship-blocker. The SDK round-trip test catches the regression at test time; the import graph is the current preventive barrier (only `registry.ts` imports the library). A Biome `noRestrictedImports` rule (allowed only in `src/tools/registry.ts`) would close the loophole at lint time.

**Scope:** Add a `noRestrictedImports` rule in `biome.json` with a per-file override for `src/tools/registry.ts`. Biome's override syntax at the time of writing is still evolving — may need to wait for Biome ≥ 1.10 to express per-file exceptions cleanly.

**Sizing:** ~15 min once Biome override support is mature. Low priority — the test catches the regression; this is belt-and-suspenders.

---

## ~~T15.~~ ✅ SHIPPED 2026-11-14 — Migrate from `zod-to-json-schema` to Zod 4's built-in `z.toJSONSchema()`

**Shipped as:** `z.toJSONSchema(schema, { target: 'draft-7', reused: 'inline', io: 'input', override })` — `unrepresentable` stays at Zod's default (a schema that cannot be written fails at startup, before the transport accepts a connection); the override keeps the published 1.22.1 contract (`additionalProperties: false`, no safe-integer bounds), held by `test/fixtures/tools-input-schema.json`. The Dependabot ignore for Zod majors is removed. The scope below is the plan as written in April 2026.

**Source:** Dependabot PR #13 closure (April 2026). Zod 4 is a type-internals rewrite: the `$ZodTypeInternals` shape replaces `ZodTypeDef`, and `zod-to-json-schema@3.x` rejects the new type with `TS2345: Argument of type 'ZodType<unknown, unknown, $ZodTypeInternals<unknown, unknown>>' is not assignable to parameter of type 'ZodType<any, ZodTypeDef, any>'` at the call site in `src/tools/registry.ts`.

**Why:** The MCP SDK (`@modelcontextprotocol/sdk@1.29.x`) already imports `zod/v4` internally; long-term we want our own schemas on Zod 4 too so there's one version of Zod in the runtime. Zod 4 also has a native `z.toJSONSchema()` that produces MCP-compatible output directly — migrating lets us drop the `zod-to-json-schema` dependency entirely.

**Scope:** (1) Bump `zod` to `^4.x` in `package.json`. (2) Replace `zodToJsonSchema(tool.schema, { $refStrategy: 'none' })` in `buildToolInputSchema` with `z.toJSONSchema(tool.schema, { target: 'draft-7', unrepresentable: 'any' })` (or whatever the final v4 API is — check docs at migration time). (3) Re-run the SDK round-trip conformance test in `test/unit/tool-input-schema.test.ts` to confirm the emitted shape still passes `ListToolsResultSchema`. (4) Drop `zod-to-json-schema` from `package.json`. (5) Remove the `zod` major-ignore entry in `.github/dependabot.yml`.

**Sizing:** ~1 hour. Low runtime risk (our 5 tool schemas are all plain `z.object({...})`), but touches the hot `tools/list` path so the SDK validator is the must-pass gate.

**Trigger:** No external signal needed — routine dependency hygiene once a maintainer has the hour.

---

## T16. Drop the vestigial `workspaces.file_ids` column

**Source:** Post-release 6-step bug hunt (B6 and B12, April 2026).

**Why:** The `file_ids` column on the `workspaces` table is written by `upsertWorkspace` (from `prepareContext`) but **never read** in the runtime path — consumers look up file IDs via `findFileRowByHash` against the `files` table. The column carries three latent costs: (1) silent desynchronisation after model-switch rebuilds (operator-visible but functionally irrelevant); (2) a try/catch around its `JSON.parse` that previously swallowed corruption silently (now logs, per B12 in v1.0.3); (3) confusing reviewers into reasoning about "orphan uploads" that aren't actually orphaned.

**Scope:** (1) Add migration `schema_version = '2'` that `ALTER TABLE workspaces DROP COLUMN file_ids` — supported by recent SQLite via better-sqlite3. (2) Remove `fileIds` from `WorkspaceRow` type and `rowToWorkspace` / `upsertWorkspace` methods. (3) Drop the now-dead `JSON.parse` try/catch and the `logger.warn` added in B12. (4) Update `test/unit/manifest-db.test.ts` (the `round-trips a workspace row` assertion includes `fileIds: ['files/1', 'files/2']` that needs to go).

**Sizing:** ~30 min. Pure cleanup; no user-visible change.

**Trigger:** Combine with the next real schema migration to avoid a DB-bump for one trivial change.

---

## ~~T17.~~ ✅ SHIPPED v1.10.0 — Tokenizer-accurate preflight via Gemini `countTokens`

**Closed by:** v1.10.0 (PR #40). Preflight against `inputTokenLimit` now goes through the new `src/gemini/token-counter.ts` two-tier strategy (heuristic for small repos; real `countTokens` API near the cliff). The cost-estimator path (`src/utils/cost-estimator.ts`) still uses `bytes/4` for budget reservation — the heuristic is a documented "true upper bound" approximation for the cost ledger, where the trade-off (cheap, never an API round-trip) outweighs accuracy. The PREFLIGHT-against-context-window path was the genuine failure mode and is now exact.

## T17-orig. (Original scope — preserved for context)

**Source:** 2026-04-19 code review (gpt + grok, 2/3 consensus).

**Why:** The pre-call cost estimator (`src/utils/cost-estimator.ts:124-134`) currently approximates input tokens as `Math.ceil(bytes / 4)` and `Math.ceil(chars / 4)`. This is roughly accurate on ASCII source but undercounts by ~40-50% on dense UTF-8 / CJK / emoji content, so the budget-reservation "true upper bound" claim (same file, lines 115-123) can overshoot by one call on CJK-heavy repos (bounded to a single finalize write per day, not unbounded drain).

**Options:**
1. Ship an official tokenizer (e.g. `@google/generative-ai` `countTokens` call, or a local BPE) and replace the heuristic entirely. Adds a dep + pre-call latency; exact bound.
2. Keep the heuristic but tighten to `Math.ceil(bytes / 3)` (+33% padding) to cover the CJK tail; cheap, still bounded, still occasionally over-estimates on pure ASCII.
3. Document the limitation; accept the single-call overshoot as a known UX quirk.

**Sizing:** Option 1 — half a day (integration + test). Options 2 / 3 — under an hour.

**Trigger:** First user report of a CJK-heavy repo blowing through `GEMINI_DAILY_BUDGET_USD` by more than the per-call estimate.

---

## T25. Telemetry surface for `tokenCountMethod` distribution — *partial in v1.13.0; preflight-distribution counters still pending*

**2026-04-27 update:** v1.13.0 shipped the caching half of the telemetry surface (`caching_mode`, `cached_content_token_count` columns on `usage_metrics`; `cacheStatsLast24h` aggregation on `ManifestDb`; `caching` block on the `status` tool). The preflight-method distribution counters (`preflightHeuristicCount` / `preflightExactFreshCount` / `preflightExactCachedCount` / `preflightFallbackCount`) described below remain unimplemented. Prioritisation reasons: (a) preflight counts are already inspectable per-call via `tokenCountMethod` in `structuredContent`, while caching-mode hit rate is only observable with the new aggregation; (b) the v1.13.0 implicit-cache pivot needed empirical hit-rate data to gate the v1.14.0 default flip — preflight distribution didn't have a similar forcing function. Original scope below remains accurate for the preflight-counter half.

## T25 (original scope — preflight half).

**Source:** 2026-04-26 self-review of v1.10.0 (Phase 2 PR #40, finding F9).

**Why:** v1.10.0 added `tokenCountMethod: 'heuristic' | 'exact' | 'fallback'` and `tokenCountCacheHit: boolean` to every `ask`/`code` structured-content response. Operators running the MCP at scale (or power users curious about preflight provenance) currently have no aggregate view — they have to grep logs for `countTokens preflight failed` lines or post-process structured-content metadata after the fact. A counter on the `status` MCP tool would give one-call visibility into "how often is the API path used?", "what fraction of exact counts hit the LRU?", and "is the fallback rate spiking?" (a leading indicator of `countTokens` API regression).

**Scope:** Add four counters to `manifest` (in-memory or DB-backed): `preflightHeuristicCount`, `preflightExactFreshCount`, `preflightExactCachedCount`, `preflightFallbackCount`. Increment in `countForPreflight` per result branch. Surface in `status.structuredContent.preflight` as both raw counts and percentages. Optionally add a 24h sliding-window view if the manifest path is chosen.

**Sizing:** ~2-3 hours including tests + docs.

**Trigger:** First user / operator report wanting the data, OR first incident where the cause was an unexplained `countTokens` regression that grep-on-logs took too long to surface.

---

## T18. Precise budget accounting during stale-cache retry — *deferred; symptom closed by D#7 in v1.7.0*

**2026-04-25 update (v1.7.0):** Re-analysis during the v1.7.0 streaming refactor showed that the proposed cancel+re-reserve fix is a no-op from the budget-accounting perspective: in the stale-cache retry path, the new estimate is identical to the original (same prompt, same workspace, same expected output), so cancel+re-reserve would just rotate the row id without changing the reserved amount. The user-visible symptom this ticket was meant to address — "concurrent callers see inflated daily totals during the retry window" — is fully closed by D#7 in v1.7.0 (`status` now separates settled from in-flight reserved cost). The remaining T18 scope (a `downsizeBudgetReservation(id, newEstimate)` DB primitive that lets the system revise an in-flight reservation downward when the actual call would be cheaper than estimated) only matters for genuinely high-concurrency setups where multiple callers race the daily cap during a long in-flight window. Stays open for the day a user reports it; not on any near-term release.

---

## T18-orig. (Original scope — preserved for context)

**Source:** 2026-04-19 code review (grok, 1/3 consensus).

**Why:** When `ask` / `code` hit a stale-cache error (Gemini-side cache eviction) and retry once via `markCacheStale` + `prepareContext` rebuild, the original `reservationId` is reused. Concurrent callers during the retry window see the original estimate (sized for the failed call's uncached upload) counted against the daily budget until `finalizeBudgetReservation` writes the real cost. Because the rebuild reuses the same scan and content-hash deduplication avoids re-uploading, real cost is ≤ the reservation estimate — so the bias is toward false-reject (over-reporting) rather than cap bypass. It's a UX / accounting precision issue, not a safety one.

**Scope:** Cleaner design — `cancelBudgetReservation(original)` → re-estimate for the rebuild path → re-reserve. Requires care: a transient race between cancel and re-reserve could let a concurrent call squeak past the cap it would otherwise fail. Needs design discussion on an atomic "adjust reservation" primitive vs cancel+reserve with a short-lived lock.

**Sizing:** 1-2 days including new DB primitive, migration, and tests.

**Trigger:** If a high-concurrency user reports spurious "daily budget cap would be exceeded" errors during cache-rebuild windows.

---

## ~~T19.~~ ✅ SHIPPED v1.6.0 — Opt-in per-call timeout for `ask` / `code` via env var

Shipped 2026-04-25 (PR #30). New module `src/tools/shared/abort-timeout.ts`. Per-call `timeoutMs` schema parameter on `ask` and `code`; per-iteration `iterationTimeoutMs` on `ask_agentic`. Three env-var defaults (`GEMINI_CODE_CONTEXT_*_TIMEOUT_MS`). New `TIMEOUT` errorCode. `withNetworkRetry` extended to honour `signal: AbortSignal` (pre-flight + abortable backoff). Default disabled — zero behaviour change for existing users.

---

## T19-orig. (Original scope — preserved for context)

**Source:** April 2026 user feedback while smoke-testing the `thinkingLevel` PR — "the timeout for thinking mode should be configurable by the MCP server operator, and disabled by default" (original Polish: "timeout przy thinking mode powinien być konfigurowany przez użytkownika serwera MCP, a domyślnie powinien być wyłączony").

**Why:** Today `ask` and `code` delegate to Gemini's `generateContent` with no client-side timeout at all. For thinking-capable models (especially Gemini 3 Pro on `thinkingLevel: HIGH`) a single legitimate call can run 2–3 minutes on complex prompts — which is exactly what we WANT, and why an aggressive default timeout would be harmful. But for operators who want a hard upper bound (CI pipelines, budget-sensitive workloads where a stuck connection costs more than a failed request), there's currently no knob.

**Scope:**
- Add `GEMINI_CODE_CONTEXT_ASK_TIMEOUT_MS` env var — positive integer = per-call timeout in ms, `0` or unset = disabled (today's behaviour). Mirror `GEMINI_CODE_CONTEXT_CODE_TIMEOUT_MS` for `code`.
- Thread `AbortController` through `ask.tool.ts` / `code.tool.ts` `generateContent` call sites. Schedule `controller.abort()` on timeout, clear on successful response.
- Surface timeout as a regular `errorResult("ask failed: timed out after <N>ms (override via GEMINI_CODE_CONTEXT_ASK_TIMEOUT_MS)")`.
- Default: **disabled**. Must NOT ship an aggressive default that kills legitimate long-thinking sessions.
- Document the hard caveat from `@google/genai@1.50.1` types: *"AbortSignal is a client-only operation. Using it to cancel an operation will not cancel the request in the service. You will still be charged usage for any applicable operations."* (node_modules/@google/genai/dist/genai.d.ts:1425-1427). Operators opting in must understand they pay for work Gemini finishes after we disconnect.
- Release reservation via `cancelBudgetReservation` on abort — the estimated cost is still billed server-side, but our manifest shouldn't also keep the reservation row pinned.

**Sizing:** ~2 hours. Small code change (~40 lines in each tool), schema description update, one new env var in `src/config.ts`, 3-4 unit tests mocking `AbortController`.

**Blocked on:** nothing. Can ship anytime after v1.2.

---

## ~~T20.~~ ✅ SHIPPED v1.7.0 — Migrate `ask` / `code` to `generateContentStream`

Shipped 2026-04-25 (PR #31). New module `src/tools/shared/stream-collector.ts` (203 lines) accumulates chunks into a `CollectedResponse` with text concat, last-write-wins for usageMetadata + candidates, throttled `onThoughtChunk` emit (default 1500ms), full abort propagation, and mid-stream-error verbatim re-throw. `ask` and `code` migrated; `withNetworkRetry` wraps stream OPENING (chunk-level resume not supported by Gemini's API). Stale-cache mid-stream → discard partial, open fresh full stream. Live thinking heartbeat visible in Claude Code UI via `"thinking: …"` progress notifications. 20 new unit tests for stream-collector + 4 existing test files updated to mock `generateContentStream` (single-chunk wrapper preserves all existing assertions).

---

## T20-orig. (Original scope — preserved for context)

**Source:** April 2026 user feedback — "check the documentation to see whether there is a way to ping whether thinking is active" (original Polish: "zbadaj w dokumentacji, czy istnieje możliwość pingowania, czy thinking jest aktywne").

**Why:** Gemini API exposes no formal heartbeat/ping for in-progress requests — but `generateContentStream` (SDK: `node_modules/@google/genai/dist/genai.d.ts:8127`) returns an `AsyncGenerator<GenerateContentResponse>` whose successive chunks are a de facto heartbeat. When `includeThoughts: true`, Gemini emits `thought: true` parts progressively while it reasons. A consuming MCP server can forward these as MCP `progress` notifications — the host sees "model is thinking" updates instead of an opaque 3-minute pause.

Today we call `generateContent` (non-streaming) — single round-trip, no signal until completion. That's fine for short Q&A but hostile to long thinking sessions: the user can't tell whether the model is working or the connection is dead, and our `progress` emitter falls silent at the exact moment where the user most wants reassurance.

**Scope:**
- Replace `ctx.client.models.generateContent({...})` with `ctx.client.models.generateContentStream({...})` in `ask.tool.ts` and `code.tool.ts`.
- Iterate the `AsyncGenerator`, accumulating `text` + `candidates` + `usageMetadata` into a single response object compatible with downstream code (parseEdits / parseCodeBlocks / thoughtsSummary extraction).
- Surface in-flight thought chunks as MCP progress notifications via the existing `emitter` (use `emitter.emit('thinking: <first-N-chars>…')` on each thought part, throttled so we don't flood the host).
- Combine with T19: a stall detector ("no chunk for M seconds, abort") is only meaningful on a stream. Document that timeout + stream together give both heartbeat detection AND bounded wall-clock.
- Preserve stale-cache retry (`isStaleCacheError` → `markCacheStale` → rebuild → retry ONCE) — must still work over the streaming API.
- Preserve the response shape we expose to callers — the `textResult(text, metadata)` contract is stable; internals may refactor.

**Sizing:** ~1 day. Biggest wrinkle is collapsing a stream into the non-streaming response shape without losing `usageMetadata` (which typically only appears on the final chunk) and making sure the stale-cache-retry path still gets a second stream if the first dies. Unit tests need an async-iterable mock client. Integration tests already cover the happy path — re-run them.

**Blocked on:** ideally T19 first, so the stream refactor lands with the stall-detector abort path already designed in. If shipped alone, T20 gives heartbeat UX without bounded timeout; if shipped alone, T19 gives bounded timeout without heartbeat signal. Together they close the loop.

**Deliberate non-goal:** this PR does not try to cancel server-side work. Same disclaimer as T19 — `AbortSignal` is client-only.

---

## ~~T21.~~ ✅ SHIPPED v1.4.0 — `thinkingLevel` parity on `code.tool.ts`

Empirically verified 2026-04-25: `code.tool.ts:78` exposes `thinkingLevel` with the Gemini-3 description; `code.tool.ts:113` enforces mutual exclusion with `thinkingBudget` via `.refine()`; `src/tools/shared/thinking.ts` exports `THINKING_LEVELS` + `THINKING_LEVEL_RESERVE` (open question from original scope answered — shared module won, freeing the location for T19/T20 helpers). Released as part of the model-taxonomy work.

---

## T21-orig. (Original scope — preserved for context)

**Source:** April 2026 three-way code review on PR #16 (Gemini consensus) + self-review finding F5.

**Why:** v1.2's `thinkingLevel` parameter (Google's recommended reasoning knob on Gemini 3 — `LOW` / `MEDIUM` / `HIGH`, plus `MINIMAL` for Flash-Lite) ships only on `ask`. The `code` tool still exposes the legacy `thinkingBudget` only, leaving callers without a discrete-tier option on Gemini 3 Pro (where explicit `thinkingBudget` is flagged as "legacy" and may produce "unexpected performance" per ai.google.dev/gemini-api/docs/gemini-3). Asymmetric MCP surface: callers can say `ask({ thinkingLevel: 'HIGH' })` but not `code({ thinkingLevel: 'HIGH' })` — forcing them back to the omit-budget workaround or the problematic low-budget path.

**Scope:**
- Mirror the v1.2 `ask.tool.ts` changes onto `code.tool.ts`:
  - Add `thinkingLevel: z.enum(['MINIMAL','LOW','MEDIUM','HIGH']).optional()` to `codeInputSchema` with a description that mirrors `ask`'s (pointing at Gemini 3 guide + Gemini 2.5 caveat + mutual exclusion).
  - Zod `.refine({ path: [] })` enforcing mutual exclusion with `thinkingBudget` (same message as `ask`).
  - Replace the always-`{ thinkingBudget, includeThoughts, maxOutputTokens }` config build with the three-branch `thinkingConfig` shape from `ask.tool.ts` (tier set → `thinkingLevel`; budget set → `thinkingBudget`; neither → `{ includeThoughts: true }` only).
  - Echo `thinkingLevel` in structured metadata alongside the existing `thinkingBudget`.
  - Reuse `THINKING_LEVEL_RESERVE` from `ask.tool.ts` (export or move to a shared module) for cost-estimate sizing; fall through to the existing `effectiveThinkingBudget` clamp when `thinkingLevel` is absent.
- Update schema tests in `test/unit/tool-input-schema.test.ts` — add cases for `code({ thinkingLevel })`, mutual exclusion, and invalid values (mirror `ask`'s coverage).
- `CHANGELOG.md` entry in `### Added`.
- `docs/configuration.md` per-call-overrides section: add `code({ thinkingLevel: "HIGH" })` example.

**Sizing:** ~1 hour. Essentially copy-paste the `ask` diff with the code-tool's existing thinkingBudget clamp preserved. Testing is quick because the schema contract is identical — reuse the same invalid-value table.

**Blocked on:** nothing. Can ship any time after v1.2.

**Open question:** should `THINKING_LEVEL_RESERVE` live in a `src/tools/shared/thinking.ts` helper (DRY + a home for T19/T20 common utilities), or stay on `ask.tool.ts` as `export const` and get imported by `code.tool.ts`? Prefer the shared module if T19 ships first (so the timeout helper has somewhere to live).

---

## T22. Client-side TPM throttle (Gemini per-minute quota preflight)

**Source:** 2026-04-20 session — empirical observation during PR #17 three-way code review. The Gemini agent attempt hit `429 RESOURCE_EXHAUSTED` on `generate_content_paid_tier_input_token_count` with `quotaValue: 100000` (tokens/minute) TWICE in succession, aborting the review after a cumulative ~10 minutes of retry waits. Full empirical dump in the gitignored `.claude/local-gemini-rate-limits.md` (not committed — per-key observations).

**Why:** Google enforces a per-minute input-token quota (paid Tier 1 Gemini 3 Pro: 100_000 tokens/minute). Our MCP currently has **zero client-side preflight** against this — we discover the limit only when Gemini returns 429, at which point the call is already wasted (we still pay for the failed generate-content API invocation per `@google/genai` d.ts:1425-1427 disclaimer). Effect on UX: code-review workflows that make 2-3 back-to-back `ask`/`code` calls against a workspace with ~108k cached tokens saturate the minute-window on the very first follow-up call. Review aborts, user waits 60 s, retries, possibly 429s again.

Empirically confirmed aggregation quirk: `gemini-pro-latest` (our `latest-pro` alias target) **shares a quota bucket with `gemini-3-pro-image`** server-side — 429s on pro-text requests report `quotaDimensions.model: "gemini-3-pro-image"` even though that's not the model we asked for. This is Google's internal accounting, not our resolver's bug.

**Scope:**
- New env var `GEMINI_CODE_CONTEXT_TPM_THROTTLE_LIMIT` (default `80_000`, `0` disables). 80k leaves ~20 % headroom under the observed Tier 1 100k limit for clock-skew and Google's own accounting noise.
- `src/tools/shared/throttle.ts` — sliding 60-second window of recent input-token usage per `resolvedModel`. Tracked in-memory; survives nothing; cleared on server restart. **Primary API is a reservation lifecycle — `reserve` / `release` / `cancel` — not a read-only `shouldDelay` peek.** A peek-only API has a TOCTOU race: between `peek()` → `await sleep()` → `await generateContent()` → `record()`, a concurrent MCP tool call observes the same pre-peek window and both callers proceed, collectively overshooting the quota. The MCP `CallToolRequestSchema` handler in `src/server.ts` is async, so this race is reachable under any workflow with parallel `ask`/`code` calls (e.g. `/coderev` sub-agent fan-out).
- `reserve(model, estimatedInputTokens, nowMs?) → { delayMs, releaseId }` inserts a provisional `WindowEntry` with the caller's estimate IMMEDIATELY (at `nowMs + delayMs`, so the entry represents the time tokens actually hit Gemini's counter). Subsequent concurrent `reserve` calls see the provisional and back off. `release(id, actualTokens)` overwrites the estimate with `promptTokenCount` (cached + uncached — both count toward Gemini's per-minute budget, empirically confirmed) post-response AND deletes the id from the reservation index so a late `cancel` on the same id becomes a safe no-op (previously the id lingered, letting a buggy caller silently remove an already-accounted entry). `cancel(id)` removes the provisional entry on any pre-dispatch failure. `shouldDelay` is preserved as a read-only peek for diagnostics / tests / progress-message rendering but is NOT the primary API for tool integration.
- Sorted-array invariant: `entries[model]` is kept sorted ascending by `tsMs` via binary-search insert in `reserve` (not naive `push`). A `delayMs = 0` reservation arriving after a future-dated provisional (hint-driven or eviction-driven delay) has a smaller `tsMs` than the provisional's — without sorted-insert, `prune`'s head-only fast-path silently skips expired entries buried mid-array and `computeWindowDelay`'s oldest-first eviction picks the wrong `entries[k].tsMs` to wait for. Empirically demonstrated during the PR #19 review (Copilot + Grok + Gemini independently flagged) — see the regression-test block "sorted-array invariant" in `test/unit/throttle.test.ts`.
- Multi-entry eviction math: when the window is over-limit, iterate oldest-first and evict entries one at a time until `sum(remaining entries) + estimate ≤ limit`, then wait for the last-evicted entry to age out of the 60s window + randomised jitter. The naïve "wait for just the oldest" implementation under-delays whenever ≥2 large entries remain after the oldest ages out (confirmed empirically: 3×40k entries at t=0/5/10s with limit=80k + estimate=30k → naïve computes 52s wait, but after 52s the t=5s and t=10s entries still sit at 80k in-window → next call busts quota).
- Randomised jitter `[1_000, 3_000]` ms (was a 2_000 ms constant). Deterministic jitter let concurrent waiters evicting the same entry compute identical waits and wake at the same millisecond — re-creating the burst the jitter was meant to prevent. Gemini flagged this during PR #19 review; docstring on `JITTER_MIN_MS` / `JITTER_MAX_MS` explains the invariant.
- `ask.tool.ts` + `code.tool.ts` call `reserve` AFTER both the daily-budget reservation AND `prepareContext` (immediately before `generateContent`). Earlier placement (before `prepareContext`) let the reservation's `tsMs` age-anchor minutes before the actual API dispatch on cold-cache calls, so our window could expire while Gemini's still ran — admitting concurrent callers that busted the per-minute quota. Trade-off: two concurrent cold-cache callers will both complete `prepareContext` before one backs off at `reserve` — mostly idempotent via file-hash dedup, minor upload duplication. If `delayMs > 0`, emit a progress message (`"throttle: waiting 23s for TPM window"`) and `await sleep(delayMs)` before proceeding. On successful response, `release(releaseId, promptTokenCount)`. On any error (including stale-cache retry branch), `cancel(releaseId)` before propagating.
- Respect `retryInfo.retryDelay` from any 429 that fires DESPITE preflight — Google's hint is more accurate than our clock; prefer it. `recordRetryHint(model, retryDelayMs)` is **extend-only**: a shorter new hint replacing a longer existing one would let the next reserve compute a smaller `tsMs` than entries already appended under the longer hint — same ordering break the sorted-insert fix closes, via a different trigger. Only the longer expiry wins. `reserve` uses `max(windowDelay, hintDelay)` while the hint is active.
- Track different models in separate windows (empirically `latest-pro` vs `latest-flash` use different buckets — no reason to block flash when pro is saturated).
- Non-monotonic clock handling: maintain a `lastObservedNowMs` floor at the throttle level (not per-entry, since provisional reservations can be future-dated). Clamp each public-method `nowMs` to `max(nowMs, lastObservedNowMs)` so a backward NTP jump doesn't produce negative `ageMs` arithmetic and inflated delays. Using `entry.tsMs` for the clamp (the obvious implementation) breaks multi-entry math by pinning `now` past real-time into scheduled-call time.
- Input sanitisation: non-finite `nowMs` (NaN, ±Infinity) falls back to `Date.now()` rather than poisoning the floor — consistent with `sanitizeTokens`' "coerce bad caller input rather than crash/deadlock" philosophy. Non-finite / non-positive `estimatedInputTokens` and `actualInputTokens` coerce to 0.
- Unit tests in `test/unit/throttle.test.ts` with fake timers — 40 tests covering: disabled path, single-entry math, multi-entry eviction with post-delay invariant assertion, TOCTOU race (second concurrent caller sees first caller's provisional), release-with-actual-{less,greater}-than-estimate, cancel, idempotency of release/cancel on unknown IDs (including release-after-cancel of same id), unique release IDs, explicit-nowMs `release` prune path, `shouldDelay` non-inflation invariant, oversize-estimate lockout (deliberate 60s block after a single over-limit call), per-model isolation, retry hints, non-monotonic clock, non-finite `nowMs` poisoning guard, input validation. Plus 7 regression blocks added post-PR #19 review: **sorted-array invariant** (delay=0-after-future-dated, retry-hint downgrade, mid-array eviction), **release lifecycle** (double-release idempotent, cancel-after-release no-op), **jitter randomisation** (distinct delays across 20 samples, bounded range).

**Sizing:** ~5 hours including the reserve/release/cancel API rework surfaced during code review. Blocker for heavy-review workflows; without this the MCP is effectively single-shot for pro calls with a big cached context.

**Blocked on:** nothing. Ships cleanest alongside T23 in the same PR (both are "make the MCP usable for back-to-back reviews" fixes), or as a standalone v1.3.x if T19's timeout arrives first (the throttle's delay-before-generate is conceptually orthogonal to the timeout-after-generate).

**Do NOT include in this PR:**
- Any change to the daily-budget reservation logic — that's a $ cap, TPM throttle is a rate cap; different constraints, different code paths.
- Cross-process throttle coordination — in-memory only for v1. Two MCP servers on the same key sharing a TPM pool is T22b.
- Unbounded-map cleanup: the `windows` and `hints` maps grow only with distinct resolved-model strings (O(10) in practice via `resolveModel`'s fixed alias list). Each empty entries-array self-deletes on `prune`; each expired hint self-deletes on `activeHint`. Truly unreachable models linger until server restart — accepted as LOW (bounded by upstream's published model list). Revisit if literal user-supplied model IDs ever bypass `resolveModel`.

---

## ~~T22a.~~ ✅ SHIPPED v1.3.1 — Gemini 429 `retryInfo.retryDelay` → `recordRetryHint`

`parseRetryDelayMs` exported from `src/tools/shared/throttle.ts`; wired into `ask.tool.ts` + `code.tool.ts` catch blocks. Closes GPT round-2 "always-cancel under-throttle" finding.

---

## ~~T22b.~~ ✅ SHIPPED v1.3.1 — Ask/code integration tests for throttle lifecycle

**Source:** GPT round-2 review on PR #19 (2026-04-20). Flagged as IMPORTANT; accepted as LOW/deferred by `/6step`.

**Why:** `test/unit/ask-tool.test.ts` and `test/unit/code-tool.test.ts` are schema-only — they validate input parsing but never exercise the execute path. The throttle integration (`reserve` after `prepareContext`, `release` on success with `promptTokenCount`, `cancel` on failure, **cancel+re-reserve on stale-cache retry**) is covered by module-level unit tests for the throttle itself, plus one stale-cache-retry regression test at the throttle level — but no integration test asserts the CALL ORDERING inside ask/code. A future refactor that accidentally drops `cancel` from the retry branch, or reverts `reserve` to before `prepareContext`, wouldn't surface via the current suite.

**Scope:**
- Mock `ctx.client.models.generateContent`, `ctx.throttle`, and `ctx.manifest` in new `test/integration/ask-throttle-integration.test.ts` + `code-throttle-integration.test.ts` (or extend the existing `*-tool.test.ts` files).
- Assert, for each scenario: `prepareContext → reserve → generateContent → release` call ordering; no `reserve` before `prepareContext`; `cancel` called on non-stale errors; `cancel + reserve` (not just `reserve`) on stale-cache retry.
- Cover: happy path, stale-cache success, stale-cache → rebuild fails, non-stale error post-dispatch, disabled throttle (`tpmThrottleLimit=0`).
- Unmocked end-to-end smoke is covered by the manual post-publish test plan in the PR body; this task is about the CI-enforced regression guard.

**Sizing:** ~1–2 hours including the mock harness setup. Small PR, shippable as v1.3.x patch or bundled with T22a.

**Blocked on:** nothing. Can ship any time.

---

## ~~T23a.~~ ✅ SHIPPED v1.3.1 — Narrow `ToolResult.structuredContent` type to match runtime invariant

New `TextToolResult = ToolResult & { structuredContent: Record<string, unknown> }` type; `textResult` + `errorResult` return this narrower type. Scope below kept for historical reference.

**Source:** GPT round-1 and round-2 review on PR #19 (2026-04-20). NIT-level cosmetic typing drift.

**Why:** `ToolResult.structuredContent` at `src/tools/registry.ts:52` is declared `Record<string, unknown> | undefined` (optional). Post-T23, `textResult()` and `errorResult()` ALWAYS set it (with `responseText` at minimum). The declared type under-commits to the runtime behaviour — downstream TS consumers who write `if (result.structuredContent)` get a nominal-truthy-check that's always true, which conveys the wrong mental model and wastes reader attention. Not a correctness bug (the optional annotation is a strict SUPERSET of the always-present behaviour), just a documentation-through-types gap.

**Scope:** Two options — (a) narrow the interface: `structuredContent: Record<string, unknown>` (required); or (b) split the return type: introduce `TextToolResult = ToolResult & { structuredContent: Record<string, unknown> }` and declare `textResult` / `errorResult` as returning `TextToolResult`. Option (b) preserves the loose `ToolResult` type for any future non-textResult caller that might legitimately omit structured content. Prefer (b).

**Sizing:** ~15 minutes, a few lines in `registry.ts` plus any downstream consumer imports (grep confirms none currently use the narrower shape).

**Blocked on:** nothing.

---

## T22a. Wire up Gemini 429 `retryInfo.retryDelay` → `recordRetryHint` (scope)

**Source:** Scope carry-over from T22 (v1.3.0). The throttle module exposes `recordRetryHint(model, retryDelayMs)` and `reserve` already prefers `max(windowDelay, hintDelay)` while a hint is active. What's missing is wiring the hint up from the `ask`/`code` catch branches when Gemini returns a 429.

**Why:** Even with the T22 preflight throttle correct and honest, a misestimate (under-counted UTF-8 / CJK tokens, new model with different cached-token accounting, tier-boundary drift) can still fire a 429. Google's 429 body includes `retryInfo.retryDelay` (typically 2–16 s — shorter than our 60 s window math, because Google's quota counter is more granular than a simple sliding window). Preferring Google's hint over our clock gets retries right faster and avoids the 60 s worst-case wait our pure-window fallback computes.

**Scope:**
- In `ask.tool.ts` + `code.tool.ts` catch blocks (both the primary `generateContent` catch AND the stale-cache-retry catch), detect 429 from `@google/genai`'s `ApiError` (has a `.status: number` field; check `err.status === 429` with an `instanceof` narrowing on `ApiError`).
- Extract `retryInfo.retryDelay` from the error body. `@google/genai`'s ApiError surfaces the body as part of `err.message` (JSON-encoded). A regex on `/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/` reliably captures the "2s" / "15.7s" string form Google uses. Convert to ms, clamp to `[1_000, 60_000]` so a malformed / future-format value can't deadlock.
- Call `ctx.throttle.recordRetryHint(resolved.resolved, retryDelayMs)` before propagating the error (already-cancel-the-reservation path stays).
- Expose the parsing helper as an exported function in `src/tools/shared/throttle.ts` or a sibling module (e.g. `retry-hint.ts`) so tests can validate it without going through Gemini. Ship with fixture-driven unit tests for: happy-path "2s" / "15.7s" / "0.5s", missing field, malformed JSON, non-429 errors.
- Consider: if the response body can be obtained *without* a 429 (some paths surface structured error info on non-429 too), no-op; the hint path is 429-specific.

**Sizing:** ~1–2 hours including tests. Small PR, shippable in a v1.3.x patch.

**Blocked on:** nothing. Ships any time after v1.3.0.

---

## T23. Surface tool response text as a first-class structured field (wire-format fix)

**Source:** 2026-04-20 session — empirical observation during PR #17 Gemini review retries. Three separate agent attempts reported `"API success but content[0].text not surfaced to sub-agent"` despite Gemini returning full review text in the MCP response. Root cause traced to how Claude Code (and likely other MCP hosts) parse tool results when `structuredContent` is present.

**Why:** `src/tools/registry.ts:51` `textResult(text, structured)` returns the MCP-spec-compliant shape `{content: [{type: 'text', text}], structuredContent: {...}}`. Claude Code's tool-result parser — both for the main conversation UI and for sub-agent tool-use results — consumes **only** `structuredContent` when it's present, treating `content[]` as display-only noise. Effect: our reviewer output gets GENERATED and billed (we count tokens, pay for thinking), but the consumer cannot programmatically read the text. This broke the coderev orchestration pattern three times in one session — each agent got "ok with no extractable findings" because the text was unreachable.

Matters more than it looks: the MCP is **fundamentally useless for code review** while this holds, because every reviewer workflow depends on the reviewer's agent being able to read the answer text to write the review file or emit the `top3` JSON. Users can call `ask`/`code` directly in the main conversation and see the text (because Claude Code DOES render `content[0]` in the main UI) — but any workflow that hands off through a sub-agent silently loses the response.

**Scope:**
- Add `responseText: text` as a first-class field in the `structuredContent` object emitted by `textResult()`. Canonical location both hosts and sub-agents can rely on; zero interpretation ambiguity. Exported as a named constant (`RESPONSE_TEXT_KEY`) from `src/tools/registry.ts` so consumers can import the canonical key rather than hard-coding the string.
- Keep existing `content: [{type: 'text', text}]` — required for MCP spec compliance and for hosts that DO render it (main conversation UI). Duplicating a few-KB string across both fields costs essentially nothing vs losing the whole response.
- `textResult` always emits `structuredContent` (never omits it, even when the caller passes no structured arg) — the invariant sub-agents rely on is "every tool response has `.structuredContent.responseText`", not "only tools that pass metadata do". A tool that emits only a narrative string (e.g. `clear`'s "Cleared cache and manifest for X.") used to produce a response with no structured payload → invisible to sub-agent parsers; now always visible.
- **`errorResult` also mirrors its message into `structuredContent.responseText`.** Same wire-format gap afflicts error paths — a sub-agent seeing `isError: true` but empty structured content could not extract the failure detail. After the fix: `isError: true` signals failure, `structuredContent.responseText` carries detail, parallel to success responses.
- Caller's `responseText` key (if any) is overridden by the canonical text. Tools must not shadow the wire-format contract — the test `test/unit/registry-text-result.test.ts` locks this in.
- Automatically propagates across every tool using `textResult`/`errorResult` — `ask`, `code`, `status`, `reindex`, `clear`. No per-tool edits needed.
- New file `test/unit/registry-text-result.test.ts` — 8 tests covering: mirror invariant when no structured arg, preservation of caller metadata alongside `responseText`, `structuredContent.responseText === content[0].text` across sample text sizes (empty / short / multiline / 10k chars), caller-override semantics, always-emit-structuredContent regression guard, and matching invariants for `errorResult`.
- Document in module header in `src/tools/registry.ts` — rationale, the 2026-04-20 empirical observation (three reviewer-agent runs returning "API success but text not surfaced"), and the "sub-agents depend on a single predictable extraction path" constraint.

**Sizing:** ~2 hours — ~15 lines in `registry.ts` plus named export, 8 tests, comment in module header. Easy to verify: re-run the PR #17 coderev after publish and watch agents successfully extract review text.

**Blocked on:** nothing. Ship ASAP — this is blocking code-review workflows today. Good candidate to pair with T22 in a "reviewer-workflow fixes" PR.

**Do NOT include in this PR:**
- Redesigning the tool-result schema — the fix is purely additive; the current shape stays valid.
- Per-field annotations or content-block metadata tricks — option 3 in the original design doc; less clear than the chosen additive field.
- A separate dedicated `docs/wire-format.md` — the rationale lives in `src/tools/registry.ts` comments where the code lives; a standalone doc would drift from the implementation.

---

## T29. Add inode (or 3-tuple) gate to scan memo to close the (mtime, size) collision class

**Source:** PR #45 / 6step round-2 review, finding FN6 (Grok P1 PARTIAL). See [`KNOWN-DEFICITS.md`](./KNOWN-DEFICITS.md) → "v1.13.0 scan memo: `(mtime_ms, size)` collision on atomic file replace".

**Why:** v1.13.0's scan memo at `src/indexer/workspace-scanner.ts:182-189` keys per-file fingerprints on `(mtime_ms, size)` only. Atomic file replacement (`mv`, `git checkout` with mtime preservation, `tar -xf`, build steps with `touch -r`) plus same-byte-count files plus 1-second mtime resolution (FAT/ExFAT) can land on a same-mtime + same-size collision. The memo declares a hit, reuses the stale `content_hash`, and the explicit-cache path silently serves stale workspace context to the model.

**Scope:**
- Schema migration: add `ino INTEGER` column to `files` (additive, nullable; pre-1.13/14 rows always re-hash on the next scan).
- Update `ScanMemoEntry` (`src/indexer/workspace-scanner.ts:61-66`) with `ino: number`. Memo hits require all THREE values to match.
- Update `buildScanMemo` to drop rows where `ino` is null (same pattern as `mtime_ms`/`size`).
- Update the inline-path memo seeder in `src/cache/cache-manager.ts` (`seedScanMemo` helper, FN1 fix) and the uploader's `upsertFile` callers to pass `ino`.
- Cross-platform `stats.ino` semantics: POSIX (Linux/macOS APFS) is straightforward; Windows-NTFS `fs.Stats.ino` is derived from `fileId` and is stable per file but the meaning of "stable" varies on shared drives. Document the platform caveat in code comments + `docs/configuration.md` or the scanner's module header.
- Test: scan memo MISS when ino changes (atomic-replace simulation: `unlink` + `writeFileSync` with the same content size, mtime touched back to original).

**Sizing:** ~3-4 hours. Schema migration + ~30 lines of platform-aware stat handling + 1-2 tests + docs.

**Blocked on:** Operator demand. The trigger is exotic enough that adding a third gate pre-emptively is speculative cost. Revisit when:
- A user reports stale-context answers correlated with `git checkout` / archive extract / build-step `touch -r`.
- Adoption of any deliberate-build-step pattern that resets mtimes to a fixed value (build reproducibility, deterministic-archive workflows).

Until then, the per-call `forceRescan: true` and env-wide `GEMINI_CODE_CONTEXT_FORCE_RESCAN=true` escape hatches cover known-stale scenarios.

**Do NOT include in this PR:**
- Re-hashing every memo hit defensively (defeats the whole memo).
- Switching to a content-derived quick-check (xxhash on first 4 KB) as a memo gate — non-trivial perf characteristics, and the existing approach already covers ~95 % of the warm-rescan win without that complexity.

---

## T33. `ask_agentic` streaming migration — apply heartbeat-aware stall watchdog to agentic loops — ✅ SHIPPED in v1.16.2 (TRIM scope)

**Status:** ✅ **SHIPPED in v1.16.2 (TRIM scope — loop only)** on 2026-04-30. Loop iterations now stream via `generateContentStream` + `collectStream` with `stallMs` watchdog. The post-loop forced-finalization rescue intentionally stays on non-streaming `generateContent` — see scope-exclusion rationale below.

**Source:** Original v1.14.0 plan (split out for focused release pacing — v1.14.0 shipped the `cachingMode` default flip alone since the streaming migration is reliability-only and doesn't affect the user-perceived speed change that drove v1.14.0).

**What shipped (v1.16.2)**:
- `runAgenticIteration()` (then in `src/tools/ask-agentic.tool.ts`, now `src/tools/agentic/iteration.ts`) — replaced per-iteration `generateContent(...)` with `generateContentStream(...)` + `collectStream` (the existing utility from `src/tools/shared/stream-collector.ts`).
- New schema field `stallMs` on `ask_agentic` (range `[1_000, 600_000]`, optional). Behaviour matches `ask`/`code`'s `stallMs`: per-iteration heartbeat reset on every chunk; fires only when the stream goes silent.
- New env var `GEMINI_CODE_CONTEXT_AGENTIC_STALL_MS` for operator-level default.
- Existing `iterationTimeoutMs` stays orthogonal (wall-clock cap; both can be set, whichever fires first wins).
- `createTimeoutController` loop call site now passes composite `{ totalMs, stallMs }` opts.
- TIMEOUT errorResult now surfaces `timeoutKind: 'stall' | 'total'` (the discriminator for which watchdog fired) + `timeoutMs` (the configured TOTAL wall-clock cap, or `null` when disabled — verbatim mirror of `ask.tool.ts:1132`) + `stallMs` (the configured stall watchdog, or `null` when disabled). Operators read `timeoutKind` to route retry policy; reading `timeoutMs` alone yields the configured total budget regardless of which knob actually fired.
- Live `thinking: …` progress events (throttled to ~1.5s by `collectStream`) — UX parity with ask/code.

**ACCEPTED-DEFERRED**: streaming the post-loop forced-finalization rescue pass.

The full v1.6/v1.7 plan recommended converting BOTH the loop AND the rescue to streaming. After 2-of-2 cross-reviewer consultation (gcc-ask: GO full scope; grok: TRIM), TRIM was adopted because:
- The rescue's `apiCallSucceeded` contract was stabilized in v1.15.0 (P3+P4+P5) through 4 review rounds + `/6step` cross-corroboration. Streaming it would re-open that recently-stabilized surface for marginal liveness gain on a once-per-call path.
- Mid-stream failures cannot be retried (Gemini's `generateContentStream` has no resume) — v1.6/v1.7 plan §11 explicitly calls this out. The rescue's transient-failure budget routing depends on knowing whether the API was billed; partial-stream-then-fail blurs that signal.
- Empirical wall-clock dominance is in the LOOP, not the rescue. Streaming where the wall-clock lives gets 80-90% of the value at half the effort and zero risk to recently-stabilized code.
- Rescue cost is ONE call. Stalls there are bounded by `iterationTimeoutMs`. Adequate.

**When to revisit:** if rescue-path stalls become an empirically observed problem (e.g., operator reports of rescue calls that hang for 30+ minutes before `iterationTimeoutMs` fires). Currently zero such reports across the v1.14.x → v1.16.x release cycle.

**Tests pinned in v1.16.2:**
- `fires stall TIMEOUT when stream yields one chunk then goes silent` (stall arms on first chunk per documented edge case in `abort-timeout.ts:173-177`).
- `total fires (timeoutKind=total) when iterationTimeoutMs hits even if stallMs is also set`.
- `timeoutKind="stall" surfaces a knob hint pointing at stallMs (not iterationTimeoutMs)`.
- All existing v1.14.4 + v1.15.0 + v1.16.0 + v1.16.1 tests still green (regression check on rescue scope-exclusion).

---

## T35. `collectStream` — true parts accumulation across chunks (multi-chunk parts-fragmentation) — **RESOLVED in v1.16.3 same-release fold**

**Source:** PR #59 (v1.16.3 hotfix) `/6step` Finding #2 — initially deferred, then escalated to active when end-to-end MCP smoke-test against live Gemini Pro on 2026-05-01 surfaced the empirical multi-file failure (Test 5). T35's deferral premise ("currently zero empirical reports") no longer held.

**Empirical trigger:** Test 5 of the documented v1.16.3 hotfix smoke plan: `ask_agentic({ prompt: "Read package.json, server.json, CHANGELOG.md..." })` against `gemini-pro-latest` returned 400 "Function call default_api:read_file ... missing thought_signature, position 2" — Gemini's `<index of contents array>` content-block error per https://ai.google.dev/gemini-api/docs/thought-signatures. Hotfix-A's content-bearing-parts gate kept ONE chunk (single-FC works) but lost FC1's signature when parallel functionCalls fragmented across separate chunks under last-write-wins.

**Resolution (v1.16.3 same-release fold):** `collectStream` no longer gates / overwrites — it ACCUMULATES `parts` across every chunk verbatim. Empty-text terminator parts, parallel `functionCall` parts, and standalone signature-bearing parts are preserved exactly as Gemini emitted them. The candidate scaffold (`finishReason`, `safetyRatings`, `groundingMetadata`, `citationMetadata`) stays last-write-wins; on stream exit we synthesise the final `candidates` shape by overlaying the accumulated `parts` onto the last seen scaffold. Five new regression tests pin: parallel-FC across 3 chunks (signature on FC1 preserved), executableCode + codeExecutionResult cross-chunk, standalone signature on empty-text terminator, content.role synthesis, candidates-undefined preservation for naked-text streams. See CHANGELOG `[1.16.3]` Fix #2 for full rationale.

**Side-effects verified clean:** `ask_agentic` `iterResult.signatures` extraction operates on the `parts` array — no behavioural change since we still iterate functionCall-bearing parts. Content-aware NO_PROGRESS dedupe (v1.16.0) keys on `(name, args)` pairs in `signatures` — no change. `ask` and `code` text extraction reads concatenated `text` field, not parts — no change. `code.tool.ts` `executableCode` / `codeExecutionResult` extraction now correct (closes T35's secondary class — bonus fix). 771 tests pass.

---

## T36. `collectStream` content-bearing predicate — add `toolCall` for SDK type completeness — **RESOLVED-BY-T35 in v1.16.3**

**Source:** PR #59 (v1.16.3 hotfix) `/6step` Finding #3 — original concern was the `hasContentBearingPart` predicate's coverage of `toolCall`. **Closed because T35 removed the predicate entirely** — the new accumulation contract appends every Part verbatim regardless of its variant, so `toolCall`-only chunks are preserved by construction. No follow-up needed.

---

## T31. `refreshFileFingerprints` — skip memo-hit rows to avoid WAL churn

**Source:** PR #45 / 6step round-3 review, finding #4 (Grok P2 ACCEPTED).

**Why:** v1.13.0's `refreshFileFingerprints` (`src/manifest/db.ts:240-280`) runs one INSERT-with-ON-CONFLICT per scanned file every time `prepareContext` enters an inline / implicit / small-workspace branch. On a 10k-file workspace where every file is a memo hit (mtime+size unchanged since last scan), the method writes 10k WAL frames for rows whose values overwrite themselves. Correctness intact (the transaction wrapper at `db.ts:286-291` amortizes to a single fsync), but the work is wasted and shows up as unnecessary disk I/O on monorepos.

**Scope:**
- Pass the `ScannedFile.memoHit: boolean` (already populated by the scanner) through `seedScanMemo` in `src/cache/cache-manager.ts`.
- Filter `scan.files.filter((f) => !f.memoHit)` before passing to `refreshFileFingerprints`.
- Confirm with a test pin: same-content rescan produces zero `usage_metrics` writes from the memo-seeder code path (or measure `db.prepare('SELECT COUNT(*) FROM files...').get()` row-touch count via SQLite stats).
- Document the invariant: `refreshFileFingerprints` is ONLY called for files whose mtime / size / hash actually changed since the last scan.

**Sizing:** ~30 minutes — small refactor + 1 test + a one-line invariant comment.

**Blocked on:** Operator complaint about WAL bloat on a large monorepo, OR profiling that shows the per-call I/O is meaningful in p99 latency. Likely never visible on workspaces under ~5k files.

---

## T32. Abort-discrimination: handle wrapped-error rejection paths via `isAbortLike(reason, signal)`

**Source:** PR #45 / 6step round-3 bonus check (Grok P2 ACCEPTED).

**Why:** The abort discrimination at `src/cache/files-uploader.ts:226-244` keys on `reason === signal?.reason` (object identity) OR `reason instanceof Error && reason.name === 'AbortError'`. Today's production flow at `:144-148` always throws `signal.reason` directly — the identity check catches every aborted task. But a future caller that wraps the abort reason in a different Error (e.g. `Promise.reject(new Error('upload failed', { cause: signal.reason }))`) would miss BOTH checks: object identity fails (different wrapper Error) AND `name !== 'AbortError'` (it's named whatever the wrapper named it). The wrapped abort would surface as a real failure warn — confusing and inconsistent.

**Scope:**
- Add `isAbortLike(reason: unknown, signal?: AbortSignal): boolean` helper, probably in `src/utils/run-pool.ts` since the pattern repeats across uploaders / agentic loops.
- Walks `reason.cause` chain (capped at 3 levels for cycle safety) checking both identity match against `signal?.reason` and `name === 'AbortError' || name === 'TimeoutError'` at any level.
- Replace the inline check at `files-uploader.ts:233-237` with the helper.
- New test: `Promise.reject(new Error('wrapper', { cause: signal.reason }))` is recognized as abort-like.

**Sizing:** ~1 hour — helper + cause-chain walk + 2-3 tests.

**Blocked on:** Any future code path that wraps abort errors before they surface to the discrimination block. Today's single-throw flow doesn't need this; surface area is bounded.

---

## T30. Bump SCHEMA_VERSION to "2" on the next destructive migration

**Source:** PR #45 / 6step round-2 review, finding FN4 (Gemini P2 ACCEPTED). Reviewer noted: v1.13.0 added 4 columns via `addColumnIfMissing` (idempotent ALTER TABLE) but `SCHEMA_VERSION` (in `src/manifest/db.ts:15`) stayed at `'1'`. The pattern works fine for additive migrations — but the next destructive change (drop/rename column, add NOT NULL, etc.) needs a real version-pivot.

**Why:** SQLite has no `DROP COLUMN` until 3.35; we'll need a version-anchored migration path when a future PR removes the deprecated `file_ids` column on `workspaces` (already flagged in `db.ts:88`) or any other destructive change. Without a version boundary today, the future destructive migration code has to probe-and-pivot per column.

**Scope (when triggered):**
- Bump `SCHEMA_VERSION` to `'2'`.
- Wrap destructive ALTERs in `if (currentVersion < '2') { ...; setVersion('2') }`.
- Add a one-line migration test confirming `'1' → '2'` upgrades preserve existing rows.
- Document the migration in `CHANGELOG.md` for that release.

**Sizing:** ~1-2 hours coupled with whatever destructive change triggers it.

**Blocked on:** Need for a destructive migration. The `addColumnIfMissing` idempotent pattern is sufficient until a column needs to disappear or change shape.

---

## DEF-FLEX-01 — raise the fetch headers timeout for flex-tier calls (2026-10-01, cross-review of 1.19.0)

Google advises client timeouts of 10 minutes or more on the flex tier (1–15 min latency). Node's `fetch` (undici)
waits at most 300 s for the response headers by default; a queued flex stream past that aborts as `fetch failed`.
1.19.0 sends a flex request once (no re-send), so the call fails as `NETWORK_ERROR` (retryable) instead of being
billed three times — but it still fails, and Google quotes 1–15 min of queue on flex. Not reproduced live. Fix: an undici
`Agent` with `headersTimeout` ≥ 15 min set as the SDK's dispatcher when the tier is flex (`httpOptions` or
`setGlobalDispatcher`), with a test on a slow fake server. Owner @qmt, the next release after 1.19.0.

## DEF-FLEX-02 — record the service tier on usage rows (2026-10-01, cross-review of 1.19.0)

`insertUsageMetric` rows carry the halved cost of a flex call but not the tier, so `status` and an audit cannot tell
a flex call from a cheap standard one. Fix: a `serviceTier` column (migration), written by ask/code, shown by `status`.
Owner @qmt, the next release after 1.19.0.

## DEF-FLEX-03 — ask_agentic reports a 429/503 as UNKNOWN (2026-10-01, round 2 of #92)

`ask_agentic` maps a Google 429/503 to `errorCode: 'UNKNOWN'`, `retryable: false` and reads `.status` unguarded,
while ask/code report `RATE_LIMIT` / `OVERLOADED` through `tierErrorMeta` / `statusOf` since 1.19.0. Fix: the same
mapping in the agentic loop's error path (another code area — its own PR). Owner @qmt.

## DEF-SCAN-01 — let a caller re-include a default-excluded build directory (2026-10-06, the bin/ fix)

`DEFAULT_EXCLUDE_DIRS` is unconditional: `includeGlobs` cannot re-include `build/`, `out/`, `target/` or `vendor/`,
which some repos use for source (a `build/` of Gradle scripts, a Go `vendor/` the caller wants read). The bin/ fix
removed the worst case; the general one needs a design, because the same list carries the secret-bearing directories
and the sandbox reads it: a per-call override must split the build/cache entries (overridable) from the secret ones
(never), keep the sandbox and the scan on one rule, and appear in the cache signature so an override never serves a
cache built without it. A design note with a threat model first (`docs/DESIGN-*.md`), its own PR. Owner @qmt.

## DEF-SCAN-02 — the scan has no text test: a binary or non-UTF-8 file that passes the extension rule is indexed (2026-10-07, m3-assets-suite #1407 r3)

`isSourceFile` decides by excluded directories, file names, include extensions and the `#!` of an extensionless file; it
never looks at the bytes. A `.md` or `.txt` with a NUL, or one that is not valid UTF-8 (git's own text test is a NUL in
the first 8000 bytes, so an 8-byte PNG fixture is text to git), is hashed, uploaded and billed as text. `gccrev` (the
skills repo's reviewer through this server) now drops such bytes before it builds its workspace and counts them in
`docs_sanitized`, so the review path is covered; the server's own scan of an arbitrary workspace is not. Fix shape: a
content test beside the extension rule — a NUL in the first 8000 bytes, or a `TextDecoder('utf-8', {fatal: true})`
failure on the buffer `hashFile` already reads — counted as `filesSkippedBinary` on `ask` and `code` (like
`filesSkippedNonSource`); a memo hit must carry the verdict (an optional `text` column, like `mtime_ms` in v1.13.0) or
re-read, so an old memo row never passes a file the test would refuse. Tests: a NUL file and a non-UTF-8 file under an
include extension are skipped and counted; a UTF-8 file with CJK text is not. Owner @qmt.

# Contributing

Thank you for considering a contribution to `@qmediat.io/gemini-code-context-mcp`.

## Development setup

Requires **Node.js >= 22** to run it — **>= 22.18 (or >= 24.11)** to develop it (the lint toolchain's Babel 8). The
tests run offline; a Google Gemini API key is needed only to re-record the golden scenario or to run the live smoke
(`npm run test:integration`).

```bash
git clone https://github.com/qmediat/gemini-code-context-mcp.git
cd gemini-code-context-mcp
npm install
npm run typecheck
npm test
```

The project compiles with TypeScript 7 (the native compiler). Its npm package ships only `tsc` — no `tsserver` —
so an editor set to use the workspace TypeScript version cannot load it from `node_modules`; keep the editor's
bundled TypeScript.

## Local MCP setup (testing your changes)

If you want to test your local changes inside an MCP host (Claude Code, Claude Desktop, Cursor, …), **do not** copy the README's `npx -y @qmediat.io/gemini-code-context-mcp` invocation as-is. That command pulls the **published** version from npm — it ignores your working tree — and additionally fails with `command not found` when launched from inside this repo (the local `package.json` collides with the published name during `npx` resolution).

Two working options:

**Option A — point at your local build (recommended for active development)**

```jsonc
{
  "mcpServers": {
    "gemini-code-context-dev": {
      "command": "node",
      "args": ["/absolute/path/to/gemini-code-context-mcp/dist/index.js"],
      "env": { "GEMINI_CREDENTIALS_PROFILE": "default" }
    }
  }
}
```

Workflow: edit code → `npm run build` → restart your MCP host → test.

**Option B — point at the published version (for verifying a release)**

```jsonc
{
  "mcpServers": {
    "gemini-code-context": {
      "command": "npx",
      "args": ["-y", "@qmediat.io/gemini-code-context-mcp"],
      "cwd": "/path/outside/this/repo",
      "env": { "GEMINI_CREDENTIALS_PROFILE": "default" }
    }
  }
}
```

The `cwd` field tells the MCP host to spawn `npx` from a directory that doesn't contain a same-named `package.json`, sidestepping the resolution conflict. End users never need this — only contributors who keep their MCP host's `cwd` set to the repo do.

**Coexisting prod + dev side-by-side.** Option A's `gemini-code-context-dev` is a different MCP server name from the published `gemini-code-context`, so you can keep BOTH entries in your config simultaneously. Daily usage stays on the stable runtime install (`npm install -g @qmediat.io/gemini-code-context-mcp` → `command: "gemini-code-context-mcp"`); dogfood happens via `gemini-code-context-dev` against the dev tree.

**Isolate the dev manifest DB from prod.** Both processes default to `~/.qmediat/gemini-code-context-mcp/manifest.db` — the SAME SQLite file. Running an experimental branch against prod's manifest can corrupt cache-id pointers, leak Files API uploads, or double-count budget reservations. Set `XDG_STATE_HOME` on the dev entry to a separate directory:

```jsonc
{
  "mcpServers": {
    "gemini-code-context-dev": {
      "command": "node",
      "args": ["/absolute/path/to/gemini-code-context-mcp/dist/index.js"],
      "env": {
        "GEMINI_CREDENTIALS_PROFILE": "default",
        "XDG_STATE_HOME": "/Users/<you>/.qmediat-dev"
      }
    }
  }
}
```

The dev server resolves its state to `<XDG_STATE_HOME>/qmediat/gemini-code-context-mcp/manifest.db` — fully isolated from prod. Credentials profiles are read-only and shared (no need for a separate `XDG_CONFIG_HOME` unless you want a separate API key bucket too).

## Workflow

1. **Fork + branch** — create a feature branch from `main`.
2. **Tests by the rule below** (*Tests*): the golden scenario shows what your change does to every tool; a new test
   only for a fixed serious bug or a verdict.
3. **Keep the diff small** — one logical change per PR. If you need to refactor in the process, submit the refactor as a separate PR first.
4. **Before a commit:** `npm run lint && npm run typecheck && npm run test:golden && npm run test:changed` (the golden
   and the tests your uncommitted change reaches). The whole suite (`npm test`) runs in CI weekly, on demand and
   before a release; a pull request's CI runs the golden and the tests its diff reaches, on Node 24.
5. **Add a CHANGELOG entry** — under the next version heading in `CHANGELOG.md` (Keep a Changelog format: Added / Changed / Fixed / Security), with the semver bump the change implies.
6. **A release** bumps the version and, in the same commit, the README heading `## Supports · version X.Y.Z` with its list re-checked, `server.json` (`version` and every `packages[].version`) and the root of `package-lock.json` — `npm run check:supports` (run by CI and by the release workflow before publishing) fails while one of them differs or is missing; the release workflow also runs `npm run check:addresses`: every address-shaped text in a tracked file is in an allowed domain or its subdomain, or a file that must show other address-shaped text (a git remote with a user, an image name with a scale suffix) adds an exact (file, address) entry to `REPOSITORY_ADDRESSES` in `scripts/check-addresses.mjs`.
7. **Open a PR** against `main` with a clear description and link to any relevant issue.

## Tests

One test holds the rest: if the important things are tested, the less important ones are already inside that test.

| | |
|---|---|
| The golden scenario | `test/golden/server-session.test.ts` — the real server (`runServer()`, only its stdio swapped for an in-memory pair) in one session on recorded Gemini traffic: every tool through the MCP protocol on a workspace of the repository's own files. Its whole output — each tool result and each request the server sends Gemini — is compared with `test/golden/server-session/expected.txt` |
| When your change changes that output | Read the diff, approve it with `npx vitest run test/golden -u`, and say in the PR why each change is right |
| When the server sends Gemini a new request | Re-record the traffic (it spends a few cents of your key): `GOLDEN_RECORD=1 XDG_CONFIG_HOME="$HOME/.config" npx vitest run test/golden`, then approve the output as above. The key comes from your credentials profile (`npm run build && node ./dist/index.js init`) or `GEMINI_API_KEY` and is never written to the traffic file |
| A new test | Only (a) the reproduction of a serious bug you fix — lost or corrupted data, a wrong charge, a security hole, a broken tool —, red before the fix, or (b) a verdict the code gives on its own about money (the daily budget, a price, what is booked), stored data (the manifest database, the credentials file, a cache or file the server creates or deletes on the Gemini account), a publication (what a release may carry) or security (the workspace jail, the secret denylist, the safety preamble) |
| Not written | A test per behaviour, of wording or formatting, of a default or a helper's corner case the golden reaches |
| A pull request | Adds no net test lines, except a reproduction or a verdict. A test that breaks on a right change is deleted, unless it is the golden, a reproduction or a verdict — those are repaired, and the PR says why |
| A test that reaches a file without importing it | Spawning a script or reading a fixture: `vitest --changed` (CI on a pull request) sees only imports, so the file's folder is in `forceRerunTriggers` in `vitest.config.ts` (`scripts/`, `test/fixtures/` today) |
| The live smoke | `test/integration/real-gemini.smoke.test.ts`, with `GEMINI_API_KEY` set: what the recorded traffic cannot show — the API surfaces at the version the client is pinned to |

## Code style

- TypeScript strict mode is non-negotiable.
- No `any` — use `unknown` and narrow.
- Prefer named exports over default exports.
- Biome formats on save; CI enforces `biome check`.
- `npm run lint` also checks the structure (function length, complexity, nesting, a reason on every disable directive,
  no bare `toThrow()`, no test without an assertion), repeated blocks and the baseline ratchet — `docs/SYSTEMIC.md` §1,
  with the files new code follows.

## Questions

Open a GitHub Discussion or email **contact@qmediat.io**.

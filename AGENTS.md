# AGENTS.md

This is a public open-source repository: everything written here ships with the package.

## Work on the code

| | |
|---|---|
| Install | `npm install` |
| Build | `npm run build` |
| Check before a commit | `npm run lint && npm run typecheck && npm run test:golden && npm run test:changed` — the golden scenario and the tests the uncommitted change reaches |
| The whole suite | `npm test` — CI runs it weekly, on demand and before a release; a pull request's CI runs the golden and the tests its diff reaches |
| README "Supports", `server.json` and `package-lock.json` against the package version | `npm run check:supports` |
| Every address-shaped text in a tracked file in an allowed domain or its subdomain, else in `REPOSITORY_ADDRESSES` | `npm run check:addresses` |
| Run the local build | `node ./dist/index.js` |
| `npx` inside this repo | Fails: the repo has the package's name. Use the local build. |

`npx -y @qmediat.io/gemini-code-context-mcp` run from inside this repository answers:

```
sh: gemini-code-context-mcp: command not found
```

`npx` resolves the name to this source tree and finds no matching bin; users running it from their own directories
never see this. Any of these avoids it:

| | |
|---|---|
| Global install | `npm install -g @qmediat.io/gemini-code-context-mcp`, then `"command": "gemini-code-context-mcp"` |
| Local build in the MCP host | `node ./dist/index.js` — CONTRIBUTING.md, *Local MCP setup* |
| `npx` from elsewhere | Set the MCP host's `cwd` to a directory outside this repository |

## Where things are

| | |
|---|---|
| `src/` | The server and its six tools |
| `docs/architecture.md` | How the parts fit |
| `docs/KNOWN-DEFICITS.md` | Known limits |
| `docs/FOLLOW-UP-PRS.md` | Planned work |
| `PLAN.md` | Active work |
| `CONTRIBUTING.md` | Code style, local MCP setup |
| `.claude/local-*.md`, `.claude/INTERNAL-*.md` | Private scratch notes: gitignored, never committed |

## Rules

| | |
|---|---|
| Public repository | No private paths, names or infrastructure |
| Readers | External contributors and users who land here cold: no assumed context |
| Examples in docs | Generic placeholders (`/path/to/...`, `your-org/your-repo`) unless the example is `@qmediat.io/...` |
| TypeScript | Strict, no `any`, no default exports |
| A user-visible change | One CHANGELOG.md entry (the release notes come from it) |
| Tests | One golden scenario (`test/golden/`) holds the rest; a new test only reproduces a fixed serious bug or checks a verdict (money, stored data, a publication, security); otherwise a pull request adds no net test lines — CONTRIBUTING.md, *Tests* |
| Addresses | The addresses this repository publishes for the project are in `qmediat.io` (`contact@`, `security@`, `dev@`); the qmediat team's commits are authored as `dev@qmediat.io`, a contributor's with their own address; no personal or account address in any file; a file that must show other address-shaped text (a git remote with a user, an image name with a scale suffix) adds an exact (file, address) entry to `REPOSITORY_ADDRESSES` in `scripts/check-addresses.mjs` (`npm run check:addresses` enforces it) |
| A release | README "Supports", `server.json` and `package-lock.json` name the new version; the release check fails when one differs |

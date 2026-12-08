/**
 * The four `ask_agentic` workspace tool executors and the sandbox they run in: the jail (path traversal, symlink
 * escape, absolute paths), the secret denylist in every executor, the user's exclude and include globs, and the hard
 * byte, depth and size limits.
 */

import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { defaultMatchConfig } from '../../src/indexer/globs.js';
import {
  SandboxError,
  resolveInsideWorkspace,
  resolveWorkspaceRoot,
} from '../../src/tools/agentic/sandbox.js';
import {
  AGENTIC_LIMITS,
  findFilesExecutor,
  grepExecutor,
  listDirectoryExecutor,
  readFileExecutor,
} from '../../src/tools/agentic/workspace-tools.js';

describe('sandbox: resolveInsideWorkspace', () => {
  let root: string;

  beforeEach(async () => {
    // Use `realpath` for the root — test fixtures must match what the
    // sandbox resolves at runtime. On macOS `/tmp` is a symlink to `/private/tmp`,
    // so without this the jail-check would (correctly) reject everything.
    root = await resolveWorkspaceRoot(mkdtempSync(join(tmpdir(), 'gcctx-agentic-')));
    writeFileSync(join(root, 'keep.ts'), 'export const a = 1;');
    mkdirSync(join(root, 'sub'), { recursive: true });
    writeFileSync(join(root, 'sub', 'nested.ts'), 'export const b = 2;');
  });

  it('resolves a simple relative path inside the workspace', async () => {
    const res = await resolveInsideWorkspace(root, 'keep.ts');
    expect(res.relpath).toBe('keep.ts');
    expect(res.absolutePath).toBe(join(root, 'keep.ts'));
  });

  it('rejects `..` traversal even when the target does not exist', async () => {
    await expect(resolveInsideWorkspace(root, '../outside.ts')).rejects.toThrow(SandboxError);
  });

  it('rejects an absolute path pointing outside the workspace', async () => {
    await expect(resolveInsideWorkspace(root, '/etc/passwd')).rejects.toThrow(SandboxError);
  });

  it('rejects a symlink that points outside the workspace (realpath jail)', async () => {
    // Create symlink /workspace/escape → /etc (outside)
    try {
      symlinkSync('/etc', join(root, 'escape'));
    } catch {
      // Skip on platforms without symlink support (not expected on macOS/Linux).
      return;
    }
    await expect(resolveInsideWorkspace(root, 'escape/passwd')).rejects.toThrow(SandboxError);
  });

  it('rejects a secret-basename file even inside the workspace', async () => {
    writeFileSync(join(root, '.env'), 'SECRET=hunter2');
    await expect(resolveInsideWorkspace(root, '.env')).rejects.toThrow(/secret-basename denylist/);
  });

  it('rejects a secret-extension file (case-insensitive)', async () => {
    writeFileSync(join(root, 'deploy.PEM'), 'key material');
    await expect(resolveInsideWorkspace(root, 'deploy.PEM')).rejects.toThrow(
      /secret-extension denylist/,
    );
  });

  // --- PR #24 review regressions ---

  it('F#7: rejects a basename on the secret denylist case-insensitively (`.ENV`)', async () => {
    writeFileSync(join(root, '.ENV'), 'API_KEY=secret');
    await expect(resolveInsideWorkspace(root, '.ENV')).rejects.toThrow(/secret-basename denylist/);
  });

  it('F#7/F#12: rejects new secret extensions (`.jks`, `.gpg`, `.ppk`)', async () => {
    writeFileSync(join(root, 'keystore.jks'), 'bin');
    writeFileSync(join(root, 'secrets.gpg'), 'bin');
    writeFileSync(join(root, 'id_rsa.ppk'), 'bin');
    await expect(resolveInsideWorkspace(root, 'keystore.jks')).rejects.toThrow(
      /secret-extension denylist/,
    );
    await expect(resolveInsideWorkspace(root, 'secrets.gpg')).rejects.toThrow(
      /secret-extension denylist/,
    );
    await expect(resolveInsideWorkspace(root, 'id_rsa.ppk')).rejects.toThrow(
      /secret-extension denylist/,
    );
  });

  it('F#18: filename-on-default-exclude throws `EXCLUDED_FILENAME` (not reused `EXCLUDED_DIR`)', async () => {
    writeFileSync(join(root, 'package-lock.json'), '{}');
    try {
      await resolveInsideWorkspace(root, 'package-lock.json');
      throw new Error('should have thrown');
    } catch (err) {
      expect((err as { code?: string }).code).toBe('EXCLUDED_FILENAME');
    }
  });
});

describe('readFileExecutor', () => {
  let root: string;

  beforeEach(async () => {
    root = await resolveWorkspaceRoot(mkdtempSync(join(tmpdir(), 'gcctx-agentic-')));
    const lines = Array.from({ length: 10 }, (_, i) => `line ${i + 1}`);
    writeFileSync(join(root, 'small.ts'), lines.join('\n'));
  });

  it('truncates at MAX_READ_BYTES when a single slice exceeds byte budget', async () => {
    // 5000 lines × 50 bytes each = 250k bytes > 200k cap.
    const long = Array.from({ length: 5000 }, () => 'x'.repeat(50)).join('\n');
    writeFileSync(join(root, 'long.ts'), long);
    const res = await readFileExecutor(root, 'long.ts', 1, 5000);
    expect(res.truncated).toBe(true);
    expect(res.truncationReason).toBe('max_bytes');
    expect(Buffer.byteLength(res.content, 'utf8')).toBeLessThanOrEqual(
      AGENTIC_LIMITS.MAX_READ_BYTES,
    );
  });

  it('rejects `.env` via secret denylist (layered defence)', async () => {
    writeFileSync(join(root, '.env'), 'SECRET=x');
    await expect(readFileExecutor(root, '.env')).rejects.toThrow(SandboxError);
  });

  // --- PR #24 review regressions ---

  it('readFile: a directory named like a source file is NON_SOURCE_FILE (not a regular file)', async () => {
    mkdirSync(join(root, 'dir.ts'));
    try {
      await readFileExecutor(root, 'dir.ts', undefined, undefined, defaultMatchConfig({}));
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(SandboxError);
      expect((err as { code?: string }).code).toBe('NON_SOURCE_FILE');
      expect((err as Error).message).toContain('not a regular file');
    }
  });

  it('F#5: returns a metadata stub for files > 1MB instead of allocating full buffer', async () => {
    const big = 'x'.repeat(1_200_000); // 1.2 MB — above HARD_FILE_SIZE_LIMIT (1MB = 5×200k)
    writeFileSync(join(root, 'huge.ts'), big);
    const res = await readFileExecutor(root, 'huge.ts');
    expect(res.truncated).toBe(true);
    expect(res.truncationReason).toBe('max_bytes');
    expect(res.totalBytes).toBeGreaterThan(1_000_000);
    expect(res.content).toContain('file too large to inline');
  });
});

describe('grepExecutor', () => {
  let root: string;

  beforeEach(async () => {
    root = await resolveWorkspaceRoot(mkdtempSync(join(tmpdir(), 'gcctx-agentic-')));
    mkdirSync(join(root, 'src'));
    writeFileSync(
      join(root, 'src', 'a.ts'),
      ['export function foo() {}', 'const bar = 1;', 'export const FOO_BAR = 1;'].join('\n'),
    );
    writeFileSync(join(root, 'src', 'b.ts'), ['import { foo } from "./a";', 'foo();'].join('\n'));
    mkdirSync(join(root, 'node_modules'));
    writeFileSync(join(root, 'node_modules', 'x.ts'), 'FOO_BAR_NM');
  });

  // --- PR #24 review regressions ---

  it('F#11: aborts walk past MAX_WALK_DEPTH and flags truncated', async () => {
    // Build a 25-level deep nested chain (MAX_WALK_DEPTH=20). Walk must
    // stop before exhausting the stack and set `truncated: true`.
    let cur = root;
    for (let i = 0; i < 25; i++) {
      cur = join(cur, `d${i}`);
      mkdirSync(cur);
    }
    writeFileSync(join(cur, 'deep.ts'), 'const deepNeedle = 1;');
    const res = await grepExecutor(root, 'deepNeedle');
    // Match not found (walk aborted before reaching it); truncated=true.
    expect(res.truncated).toBe(true);
  });

  // --- PR #24 round-3 review regressions ---
});

describe('round-3: case-insensitive default excludes', () => {
  let root: string;

  beforeEach(async () => {
    root = await resolveWorkspaceRoot(mkdtempSync(join(tmpdir(), 'gcctx-r3-ci-')));
  });

  it('R3#7: `.SSH/` is SECRET_DENYLIST, not EXCLUDED_DIR', async () => {
    mkdirSync(join(root, '.SSH'), { recursive: true });
    writeFileSync(join(root, '.SSH', 'id_rsa'), 'private');
    try {
      await resolveInsideWorkspace(root, '.SSH/id_rsa');
      throw new Error('should have thrown');
    } catch (err) {
      expect((err as { code?: string }).code).toBe('SECRET_DENYLIST');
    }
  });

  it('R3#7: plain chaff dir `.git/` maps to EXCLUDED_DIR (not SECRET_DENYLIST)', async () => {
    mkdirSync(join(root, '.git'), { recursive: true });
    writeFileSync(join(root, '.git', 'HEAD'), 'ref: refs/heads/main');
    try {
      await resolveInsideWorkspace(root, '.git/HEAD');
      throw new Error('should have thrown');
    } catch (err) {
      expect((err as { code?: string }).code).toBe('EXCLUDED_DIR');
    }
  });
});

// =============================================================================
// v1.9.0 Phase 1 — user `includeGlobs` / `excludeGlobs` plumbed through every
// agentic executor. PRIVACY contract: when `ask` falls back to `ask_agentic`
// on `WORKSPACE_TOO_LARGE` (Phase 3), user-supplied filter globs MUST be
// honoured by all four executors — otherwise a user who excluded `*.env*`
// or `internal-secrets/` gets those paths walked anyway, leaking content
// straight into the model. These tests pin the contract.
// =============================================================================

describe('agentic executors honour user excludeGlobs / includeGlobs (v1.9.0)', () => {
  let root: string;

  beforeEach(async () => {
    root = await resolveWorkspaceRoot(mkdtempSync(join(tmpdir(), 'gcctx-globs-')));
    writeFileSync(join(root, 'app.ts'), 'export const app = 1;');
    writeFileSync(join(root, 'app.test.ts'), 'import { app } from "./app";');
    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(join(root, 'src', 'lib.ts'), 'export const lib = 2;');
    mkdirSync(join(root, 'internal-secrets'), { recursive: true });
    writeFileSync(join(root, 'internal-secrets', 'token.ts'), 'export const TOKEN = "abc";');
    writeFileSync(join(root, 'custom.private.ts'), 'export const PRIVATE = 1;');
  });

  it('readFile: rejects a file matching user excludeGlobs with EXCLUDED_FILE', async () => {
    const { defaultMatchConfig } = await import('../../src/indexer/globs.js');
    const config = defaultMatchConfig({ excludeGlobs: ['custom.private.ts'] });

    try {
      await readFileExecutor(root, 'custom.private.ts', undefined, undefined, config);
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(SandboxError);
      expect((err as { code?: string }).code).toBe('EXCLUDED_FILE');
    }
  });

  it('readFile: rejects a file inside a user-excluded directory', async () => {
    const { defaultMatchConfig } = await import('../../src/indexer/globs.js');
    const config = defaultMatchConfig({ excludeGlobs: ['internal-secrets'] });

    try {
      await readFileExecutor(root, 'internal-secrets/token.ts', undefined, undefined, config);
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(SandboxError);
      // dir-prefix excludes surface as EXCLUDED_FILE here (the file is
      // structurally a source extension; it's the parent path that's
      // excluded). The PRE-v1.9.0 sandbox layer's EXCLUDED_DIR is for
      // default-excluded dirs (node_modules, .git, …); user-supplied
      // dir excludes go through the same isFileIncluded path as filename
      // excludes, hence EXCLUDED_FILE. The message is intentionally
      // generic and path-free to avoid existence-probe oracles (Phase 1.1
      // hardening, /6step Finding #2 — see the dedicated S2/S3 tests
      // further down in this describe block); the path-explicit signal
      // is preserved on `SandboxError.requestedPath` for ops debug logs
      // only (see `dispatchToolCall` in `src/tools/agentic/dispatch.ts`). Caught
      // by Copilot review on PR #39 — the comment used to claim the
      // message cites the path, which was true pre-v1.9.0 only.
      expect((err as { code?: string }).code).toBe('EXCLUDED_FILE');
    }
  });

  it('grep: skips dirs matching user excludeGlobs (no content scanning, no leak)', async () => {
    // Without v1.9.0 plumbing this would scan `internal-secrets/token.ts`
    // and return the line containing "TOKEN" — direct content leak from
    // an excluded dir. With the plumbing, the walk skips the dir before
    // reading any file content.
    writeFileSync(
      join(root, 'internal-secrets', 'token.ts'),
      'export const SECRET_TOKEN_VALUE = "abc";',
    );
    const { defaultMatchConfig } = await import('../../src/indexer/globs.js');
    const config = defaultMatchConfig({ excludeGlobs: ['internal-secrets'] });

    const result = await grepExecutor(root, 'SECRET_TOKEN_VALUE', undefined, config);
    expect(result.matches).toEqual([]);
  });

  // -----------------------------------------------------------------------
  // /6step Phase 1.1 hardening — top-level dir gate (Finding #1) +
  // no-path-leak in error message (Finding #2). Both close path-existence
  // probe oracles that survived the initial Phase 1 plumbing.
  // -----------------------------------------------------------------------

  it('Finding #1: listDirectory rejects the requested directory itself when in user excludeGlobs', async () => {
    // Pre-fix: list_directory('internal-secrets', config) succeeded and
    // returned a (filtered) child list — model could probe path existence.
    // Post-fix: the requested dir is checked against `isPathExcluded`
    // before readdir even fires, throwing SandboxError(EXCLUDED_DIR).
    const { defaultMatchConfig } = await import('../../src/indexer/globs.js');
    const config = defaultMatchConfig({ excludeGlobs: ['internal-secrets'] });

    try {
      await listDirectoryExecutor(root, 'internal-secrets', config);
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(SandboxError);
      expect((err as { code?: string }).code).toBe('EXCLUDED_DIR');
      // Generic message — must NOT leak the excluded path so the error
      // string itself can't be used as an existence oracle.
      expect((err as Error).message).not.toContain('internal-secrets');
    }
  });

  it('Finding #1: grep rejects pathPrefix matching user excludeGlobs', async () => {
    // Same threat as the listDirectory oracle: grep("regex",
    // "internal-secrets") would walk the dir's children (filtered) when
    // the dir exists vs throw NOT_FOUND when it doesn't — existence probe.
    // Post-fix: pathPrefix is gated against user excludes BEFORE the walk.
    const { defaultMatchConfig } = await import('../../src/indexer/globs.js');
    const config = defaultMatchConfig({ excludeGlobs: ['internal-secrets'] });

    try {
      await grepExecutor(root, 'TOKEN', 'internal-secrets', config);
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(SandboxError);
      expect((err as { code?: string }).code).toBe('EXCLUDED_DIR');
      expect((err as Error).message).not.toContain('internal-secrets');
    }
  });

  it('Finding #2: readFile EXCLUDED_FILE error message does not leak the excluded path', async () => {
    // Pre-fix: error message was `file matches an exclude pattern …:
    // ${target.relpath}` — model could read the path back from the error
    // string and confirm existence/structure of paths the user excluded.
    // Post-fix: generic message, third constructor arg (`requestedPath`)
    // preserved for ops logging but no longer in `.message`.
    const { defaultMatchConfig } = await import('../../src/indexer/globs.js');
    const config = defaultMatchConfig({ excludeGlobs: ['custom.private.ts'] });

    try {
      await readFileExecutor(root, 'custom.private.ts', undefined, undefined, config);
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(SandboxError);
      expect((err as { code?: string }).code).toBe('EXCLUDED_FILE');
      // Existence-probe defense: error.message must NOT contain any path
      // component that could differentiate "exists+excluded" from
      // "doesn't exist" (NOT_FOUND).
      expect((err as Error).message).not.toContain('custom.private.ts');
      expect((err as Error).message).not.toContain('private');
      // Internal logging field preserved — the third constructor arg
      // (relPath) is still recorded as `requestedPath`, just not surfaced
      // through `.message` to the model.
      expect((err as { requestedPath?: string }).requestedPath).toBe('custom.private.ts');
    }
  });
});

describe('the secret denylist holds in every executor', () => {
  let root: string;
  /** Dot-env names, built here: no such name is ever typed whole. */
  const DOT_ENV = `.${'env'}`;
  const DOT_ENV_LOCAL = `${DOT_ENV}.local`;
  /** A caller's include globs that make the secret extensions searchable source. */
  const SECRET_EXTENSIONS_AS_SOURCE = defaultMatchConfig({
    includeGlobs: ['**/*.pem', '**/*.key'],
  });

  beforeEach(async () => {
    root = await resolveWorkspaceRoot(mkdtempSync(join(tmpdir(), 'gcctx-agentic-secret-')));
    mkdirSync(join(root, 'sub'));
    const files = [
      'app.ts',
      'credentials.json',
      'secrets.json',
      'secrets.yaml',
      'service-account.json',
      DOT_ENV,
      DOT_ENV_LOCAL,
      'id.pem',
      'server.key',
      'sub/neighbour.ts',
      'sub/secrets.yml',
      'sub/Credentials.JSON',
      'sub/Deploy.PEM',
    ];
    for (const rel of files) writeFileSync(join(root, rel), 'const needle = 1;\n');
  });

  it('list_directory shows the neighbour and hides every denylisted basename and extension, in any case', async () => {
    const top = await listDirectoryExecutor(root, '.');
    const sub = await listDirectoryExecutor(root, 'sub');

    expect(top.entries.map((e) => e.relpath).sort()).toEqual(['app.ts', 'sub']);
    expect(top.totalEntries).toBe(2);
    expect(sub.entries.map((e) => e.relpath)).toEqual(['sub/neighbour.ts']);
  });

  it('find_files lists the neighbours and no denylisted file, even one the include globs admit', async () => {
    const res = await findFilesExecutor(root, '**/*', SECRET_EXTENSIONS_AS_SOURCE);

    expect(res.matches.sort()).toEqual(['app.ts', 'sub/neighbour.ts']);
    expect(res.totalMatches).toBe(2);
  });

  it('grep matches the neighbours and returns no line of a denylisted file', async () => {
    const res = await grepExecutor(root, 'needle', undefined, SECRET_EXTENSIONS_AS_SOURCE);

    expect(res.matches.map((m) => m.relpath).sort()).toEqual(['app.ts', 'sub/neighbour.ts']);
    expect(res.totalMatches).toBe(2);
  });
});

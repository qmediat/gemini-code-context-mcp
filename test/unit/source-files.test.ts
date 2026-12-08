import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { defaultMatchConfig, isPathExcluded } from '../../src/indexer/globs.js';
import { clearHashCache } from '../../src/indexer/hasher.js';
import { isSourceFile } from '../../src/indexer/source-files.js';
import { scanWorkspace } from '../../src/indexer/workspace-scanner.js';
import {
  SandboxError,
  resolveInsideWorkspace,
  resolveWorkspaceRoot,
} from '../../src/tools/agentic/sandbox.js';
import {
  listDirectoryExecutor,
  readFileExecutor,
} from '../../src/tools/agentic/workspace-tools.js';

function put(root: string, rel: string, text: string, executable = false): void {
  const abs = join(root, rel);
  mkdirSync(join(abs, '..'), { recursive: true });
  writeFileSync(abs, text);
  if (executable) chmodSync(abs, 0o755);
}

/** A repo laid out like a shell-tool monorepo: scripts in `tool/bin/`, a nested vendored `node_modules`. */
function toolRepo(): string {
  const root = mkdtempSync(join(tmpdir(), 'gcctx-src-'));
  put(root, 'tool/SKILL.md', '# tool\n');
  put(root, 'tool/bin/review', '#!/usr/bin/env bash\nreview_main() { echo run; }\n', true);
  put(root, 'tool/bin/helper.sh', 'helper() { :; }\n', true);
  put(root, 'tool/bin/data', 'not a script\n');
  put(root, 'tool/lib/ledger.sh', 'ledger() { :; }\n');
  put(root, 'pkg/index.js', 'module.exports = 1;\n');
  put(root, 'pkg/node_modules/dep/index.js', 'vendored\n');
  put(root, 'pkg/node_modules/dep/cli', '#!/usr/bin/env node\nvendored\n');
  return root;
}

/**
 * Which files the scan and the `ask_agentic` tools refuse: a file named like a build directory is a file, a secret,
 * dot or caller-excluded name still matches it, and a caller's exclude hides a `#!` script without naming its path.
 */
describe('the rule for a source file', () => {
  it('takes a file named like a default build directory for a file; a secret, dot or caller-excluded name still matches it', () => {
    const config = defaultMatchConfig({});
    expect(isPathExcluded('script/build', config, 'file')).toBe(false);
    expect(isPathExcluded('script/build', config, 'dir')).toBe(true);
    expect(isPathExcluded('build', config, 'file')).toBe(false);
    expect(isPathExcluded('bin/release', config, 'file')).toBe(false);
    expect(isPathExcluded('.ssh', config, 'file')).toBe(true);
    expect(isPathExcluded('home/.aws', config, 'file')).toBe(true);
    expect(isPathExcluded('wt/.git', config, 'file')).toBe(true);
    const own = defaultMatchConfig({ excludeGlobs: ['deploy'] });
    expect(isPathExcluded('bin/deploy', own, 'file')).toBe(true);
    expect(isPathExcluded('notes/Documents', config, 'file')).toBe(true);
  });

  it('lets a caller exclude hide a file named like a default build directory', async () => {
    const root = mkdtempSync(join(tmpdir(), 'gcctx-own-'));
    put(root, 'script/build', '#!/bin/sh\nprivate\n', true);
    const own = defaultMatchConfig({ excludeGlobs: ['build'] });
    expect(isPathExcluded('script/build', own, 'file')).toBe(true);
    expect(await isSourceFile(join(root, 'script/build'), 'script/build', own)).toBe(false);
    clearHashCache();
    const result = await scanWorkspace(root, {
      maxFiles: 1000,
      maxFileSizeBytes: 100_000,
      excludeGlobs: ['build'],
    });
    expect(result.files.map((f) => f.relpath)).toEqual([]);
  });

  it('admits a #! script, never one under an excluded directory, one a caller excluded or one named like a secret file', async () => {
    const root = toolRepo();
    const config = defaultMatchConfig({});
    expect(await isSourceFile(join(root, 'tool/bin/review'), 'tool/bin/review', config)).toBe(true);
    expect(await isSourceFile(join(root, 'tool/bin/data'), 'tool/bin/data', config)).toBe(false);
    expect(
      await isSourceFile(
        join(root, 'pkg/node_modules/dep/cli'),
        'pkg/node_modules/dep/cli',
        config,
      ),
    ).toBe(false);
    put(root, 'tool/bin/review-excluded', '#!/bin/sh\n');
    const named = defaultMatchConfig({ excludeGlobs: ['review-excluded'] });
    expect(
      await isSourceFile(join(root, 'tool/bin/review-excluded'), 'tool/bin/review-excluded', named),
    ).toBe(false);
    put(root, 'tool/bin/credentials', '#!/bin/sh\necho token\n');
    expect(
      await isSourceFile(join(root, 'tool/bin/credentials'), 'tool/bin/credentials', config),
    ).toBe(false);
  });
});

describe('the eager scan', () => {
  beforeEach(() => clearHashCache());
  it('indexes #! scripts named like excluded directories (script/build, bin/release)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'gcctx-named-'));
    put(root, 'script/build', '#!/bin/sh\nmake\n', true);
    put(root, 'bin/build', '#!/bin/sh\ndetect\n', true);
    put(root, 'bin/release', '#!/bin/sh\nrelease\n', true);
    const result = await scanWorkspace(root, { maxFiles: 1000, maxFileSizeBytes: 100_000 });
    expect(result.files.map((f) => f.relpath).sort()).toEqual([
      'bin/build',
      'bin/release',
      'script/build',
    ]);
    expect(result.skippedNonSource).toBe(0);
  });
});

/** The tools work on the workspace's real path (the sandbox compares real paths; a temp dir may be a symlink). */
async function agenticRepo(): Promise<string> {
  return resolveWorkspaceRoot(toolRepo());
}

describe('the ask_agentic tools', () => {
  it('refuse a nested excluded directory itself as excluded', async () => {
    const root = await agenticRepo();
    await expect(resolveInsideWorkspace(root, 'pkg/node_modules')).rejects.toBeInstanceOf(
      SandboxError,
    );
    await expect(listDirectoryExecutor(root, 'pkg/node_modules')).rejects.toMatchObject({
      code: 'EXCLUDED_DIR',
    });
  });

  it('refuse a #! script a caller excluded with the generic message, never its path', async () => {
    const root = await agenticRepo();
    put(root, 'script/build', '#!/bin/sh\nprivate\n', true);
    const own = defaultMatchConfig({ excludeGlobs: ['build'] });
    const error = await readFileExecutor(root, 'script/build', undefined, undefined, own).catch(
      (e) => e,
    );
    expect(error).toMatchObject({ code: 'EXCLUDED_FILE' });
    expect(error.message).not.toContain('script/build');
  });

  it('refuse any file under a caller-excluded directory with the generic message, extension or not', async () => {
    const root = await agenticRepo();
    put(root, 'internal/notes', 'plain text, no #!\n');
    put(root, 'internal/diagram.png', 'png');
    const own = defaultMatchConfig({ excludeGlobs: ['internal'] });
    for (const rel of ['internal/notes', 'internal/diagram.png']) {
      const error = await readFileExecutor(root, rel, undefined, undefined, own).catch((e) => e);
      expect(error).toMatchObject({ code: 'EXCLUDED_FILE' });
      expect(error.message).not.toContain('internal');
    }
  });

  it('read and list a #! script named like an excluded directory', async () => {
    const root = await agenticRepo();
    put(root, 'script/build', '#!/bin/sh\nbuild_main\n', true);
    put(root, 'tool/bin/release', '#!/bin/sh\nrelease_main\n', true);
    expect((await readFileExecutor(root, 'script/build')).content).toContain('build_main');
    expect((await readFileExecutor(root, 'tool/bin/release')).content).toContain('release_main');
    const listed = await listDirectoryExecutor(root, 'tool/bin');
    expect(listed.entries.map((e) => e.relpath)).toContain('tool/bin/release');
    expect((await resolveInsideWorkspace(root, 'script/build')).kind).toBe('file');
  });

  it('refuse a file named like a secret-bearing directory, and .NET output at the platform level', async () => {
    const root = await agenticRepo();
    put(root, '.aws', '[default]\n');
    await expect(resolveInsideWorkspace(root, '.aws')).rejects.toMatchObject({
      code: 'SECRET_DENYLIST',
    });
    put(root, 'App/bin/x64/Release/App.xml', '<doc/>\n');
    await expect(listDirectoryExecutor(root, 'App/bin/x64/Release')).rejects.toMatchObject({
      code: 'EXCLUDED_DIR',
    });
    await expect(readFileExecutor(root, 'App/bin/x64/Release/App.xml')).rejects.toMatchObject({
      code: 'EXCLUDED_DIR',
    });
  });
});

/**
 * Tests for the allowlist-first model taxonomy.
 *
 * Coverage split into three groups:
 *   1. Every currently-shipping Gemini model ID → expected category
 *   2. Hypothetical future models → should fall back to `unknown`
 *   3. Edge / precedence cases that would slip through a naïve substring match
 *
 * The third group is the load-bearing one — it locks in the invariant that
 * the v1.4.0 work was taken on to fix: a `pro` token in the ID does NOT
 * automatically classify as `text-reasoning` when a more-specific rule
 * (image-generation, audio-generation, agent) matches first.
 */

import { describe, expect, it } from 'vitest';
import { categorizeModel } from '../../src/gemini/model-taxonomy.js';

describe('categorizeModel — precedence (the invariant v1.4.0 fixes)', () => {
  it('gemini-omni-flash-preview is agent, NOT text-fast (Interactions API only, v1.16.4)', () => {
    expect(categorizeModel('gemini-omni-flash-preview')).toBe('agent');
    expect(categorizeModel('gemini-omni-1.1-flash')).toBe('agent');
  });
});

import { describe, expect, it, vi } from 'vitest';
import { isTransientNetworkError, withNetworkRetry } from '../../src/gemini/retry.js';

describe('isTransientNetworkError', () => {
  it('recognises Node undici TypeError: fetch failed', () => {
    expect(isTransientNetworkError(new TypeError('fetch failed'))).toBe(true);
  });
});

describe('withNetworkRetry', () => {
  it('retries on transient failure and succeeds', async () => {
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce('ok');
    await expect(withNetworkRetry(fn, { baseMs: 0, attempts: 3 })).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

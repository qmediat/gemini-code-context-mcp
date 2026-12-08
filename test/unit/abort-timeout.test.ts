/**
 * `abortableSleep` — the throttle wait a timeout or a cancel interrupts.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('abortableSleep — exported for tool-side throttle waits (T19 H1 fix)', () => {
  it('rejects immediately when signal already aborted (pre-flight check)', async () => {
    const { abortableSleep } = await import('../../src/gemini/retry.js');
    const controller = new AbortController();
    controller.abort(new DOMException('pre-aborted', 'TimeoutError'));
    await expect(abortableSleep(60_000, controller.signal)).rejects.toThrow(/pre-aborted/);
  });

  it('rejects when signal fires DURING the sleep (interrupts long wait)', async () => {
    vi.useFakeTimers();
    const { abortableSleep } = await import('../../src/gemini/retry.js');
    const controller = new AbortController();
    const promise = abortableSleep(60_000, controller.signal);
    // Fire abort while sleeping.
    setTimeout(() => controller.abort(new DOMException('mid-sleep', 'TimeoutError')), 100);
    vi.advanceTimersByTime(150);
    await expect(promise).rejects.toThrow(/mid-sleep/);
  });
});

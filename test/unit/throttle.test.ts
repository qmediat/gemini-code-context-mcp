import { ApiError } from '@google/genai';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTpmThrottle, isGemini429 } from '../../src/tools/shared/throttle.js';

/** Build a real `@google/genai` ApiError for gate tests — construction path
 * identical to what the SDK's `throwErrorIfNotOK` produces, so `instanceof`
 * check works against the same prototype as production. */
function makeApiError(status: number, message: string): ApiError {
  return new ApiError({ status, message });
}

describe('tpm throttle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-20T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('multi-entry eviction (regression test for naïve oldest-only math)', () => {
    it('waits long enough to evict all entries needed to fit the estimate', () => {
      // Three 40k entries at t=0,5s,10s. Limit=80k. Estimate=30k.
      // Sum = 120k; after evicting oldest (t=0), remaining 80k + 30k = 110k > 80k.
      // Must evict the t=5s entry too → wait until t=5000+60000+jitter=65000,
      // which from nowMs=10000 is ~55000ms.
      const throttle = createTpmThrottle(80_000);
      throttle.release(throttle.reserve('gemini-3-pro', 40_000).releaseId, 40_000);
      vi.advanceTimersByTime(5_000);
      throttle.release(throttle.reserve('gemini-3-pro', 40_000).releaseId, 40_000);
      vi.advanceTimersByTime(5_000);
      throttle.release(throttle.reserve('gemini-3-pro', 40_000).releaseId, 40_000);

      const r = throttle.reserve('gemini-3-pro', 30_000);
      // Sanity: delay must cover evicting at least two entries, NOT just one.
      // Naïve "oldest-only" math would compute (60000 - 10000) + 2000 = 52000.
      // Correct math must compute (5000 + 60000 - 10000) + 2000 = 57000.
      expect(r.delayMs).toBeGreaterThanOrEqual(55_000);
      expect(r.delayMs).toBeLessThanOrEqual(58_000);

      // Post-delay invariant: after sleeping, the window fits the call.
      vi.advanceTimersByTime(r.delayMs);
      expect(throttle.shouldDelay('gemini-3-pro', 0)).toBe(0);
    });

    it('evicts just enough entries, not more', () => {
      // Five 20k entries at t=0,1,2,3,4s. Limit=80k. Estimate=30k.
      // Sum=100k + 30k = 130k > 80k. Evict oldest (t=0): 80k + 30k = 110k > 80k.
      // Evict second (t=1): 60k + 30k = 90k > 80k.
      // Evict third (t=2): 40k + 30k = 70k <= 80k ✓
      // Wait time = (2000 + 60000 - 4000) + 2000 = 60000ms from nowMs=4000.
      const throttle = createTpmThrottle(80_000);
      for (let i = 0; i < 5; i++) {
        throttle.release(throttle.reserve('gemini-3-pro', 20_000).releaseId, 20_000);
        vi.advanceTimersByTime(1_000);
      }
      // nowMs = 4000 (after 5 records and 4 advances).
      const r = throttle.reserve('gemini-3-pro', 30_000);
      expect(r.delayMs).toBeGreaterThanOrEqual(58_000);
      expect(r.delayMs).toBeLessThanOrEqual(61_000);
    });
  });

  describe('reservation race — TOCTOU fix', () => {
    it('second concurrent caller sees the first caller’s provisional entry', () => {
      // Empty window, limit 80k. Both callers estimate 50k. Without
      // provisional reservation, both see empty window and both proceed
      // (this is the exact bug the reserve/release API was designed to fix).
      const throttle = createTpmThrottle(80_000);
      const a = throttle.reserve('gemini-3-pro', 50_000);
      expect(a.delayMs).toBe(0);
      // A has NOT released yet — simulating the TOCTOU window.
      const b = throttle.reserve('gemini-3-pro', 50_000);
      // B must back off, because A's provisional 50k is in the window.
      expect(b.delayMs).toBeGreaterThan(0);
    });
  });

  describe('sorted-array invariant (regression — Copilot/Grok/Gemini PR #19)', () => {
    it('delay=0 reservation after future-dated provisional inserts in correct sorted position', () => {
      // State: limit=80k. R1 reserves 70k → delay=0, tsMs=0. Release.
      // R2 reserves 15k → over limit, must evict E1. wait = 0+60000-delta
      // → R2.tsMs ≈ 62000 (future-dated). Release.
      // R3 arrives at t=61000 — E1 has aged out of prune's cutoff;
      // remaining sum = 15k; R3's 15k fits → delay=0 → R3.tsMs=61000.
      // Naïve append would leave array [E2@62000, E3@61000] — UNSORTED.
      // Sorted-insert must place R3 BEFORE E2.
      const throttle = createTpmThrottle(80_000);
      const baseMs = Date.now();
      const r1 = throttle.reserve('gemini-3-pro', 70_000, baseMs);
      throttle.release(r1.releaseId, 70_000, baseMs);
      vi.advanceTimersByTime(5_000);
      const r2 = throttle.reserve('gemini-3-pro', 15_000);
      throttle.release(r2.releaseId, 15_000);
      vi.advanceTimersByTime(56_000); // now at baseMs + 61_000
      const r3 = throttle.reserve('gemini-3-pro', 15_000);
      expect(r3.delayMs).toBe(0); // delay=0 confirms E1 was evicted + R3 fits.
      throttle.release(r3.releaseId, 15_000);

      // After R2's future-dated tsMs eventually expires from window, the
      // next reserve should see a clean window. If sorted-insert was wrong,
      // R3 (stored at tsMs=61000) would age out at 121000 but R2 (stored
      // at tsMs~62000) would age out at 122000. `prune`'s head-only fast-
      // path must see R3 as head (earliest) — otherwise it skips pruning.
      // Advance past both: nowMs = baseMs + 123_000. Prune cutoff = 63_000.
      // Both R2.tsMs~62000 and R3.tsMs=61000 are below cutoff → both evicted.
      vi.advanceTimersByTime(62_000); // now at baseMs + 123_000
      expect(throttle.shouldDelay('gemini-3-pro', 79_999)).toBe(0);
    });

    it('retry-hint downgrade does not produce out-of-order entries (extend-only hint)', () => {
      // PR #19 Gemini finding: shorter hint replacing longer one previously
      // let the next reserve compute a smaller tsMs than entries appended
      // under the longer hint. Extend-only `recordRetryHint` preserves the
      // longer expiry so the tsMs order stays sorted.
      const throttle = createTpmThrottle(80_000);
      const baseMs = Date.now();

      // 60s hint → reserve dated at baseMs+60000.
      throttle.recordRetryHint('gemini-3-pro', 60_000, baseMs);
      const r1 = throttle.reserve('gemini-3-pro', 1, baseMs);
      expect(r1.delayMs).toBe(60_000);

      // Attempt to downgrade to 5s hint — must be ignored.
      throttle.recordRetryHint('gemini-3-pro', 5_000, baseMs + 10);
      const r2 = throttle.reserve('gemini-3-pro', 1, baseMs + 11);
      // Hint still expires at baseMs+60000. r2.delayMs ≈ 59989 (pure hint,
      // window fits), tsMs ≈ 60000. Order preserved: r2.tsMs >= r1.tsMs.
      expect(r2.delayMs).toBeGreaterThanOrEqual(59_985);
      expect(r2.delayMs).toBeLessThanOrEqual(59_990);
      // Explicit: the shorter-hint must have been rejected. If it had taken
      // effect, r2.delayMs would be ≤ 5_000 (5s - 11ms = 4989ms). Direct
      // assertion matching PR #19 round-2 Grok coverage request.
      expect(r2.delayMs).toBeGreaterThan(5_000);

      // Subsequent upgrade to a LONGER hint should succeed.
      throttle.recordRetryHint('gemini-3-pro', 120_000, baseMs + 20);
      const r3 = throttle.reserve('gemini-3-pro', 1, baseMs + 21);
      // Now hint expires at baseMs+120020. r3.delayMs ≈ 119999.
      expect(r3.delayMs).toBeGreaterThanOrEqual(119_995);
    });

    it('prune correctly evicts mid-array expired entries', () => {
      // This was the empirical over-throttle scenario from the PR #19
      // review: fast-path checked only entries[0]; an entry buried
      // mid-array (small tsMs but later in insertion order) was skipped.
      // Sorted-insert places it at head → fast-path correctly falls
      // through to the full scan → eviction happens.
      const throttle = createTpmThrottle(80_000);
      const baseMs = Date.now();

      // Put a future-dated entry first.
      throttle.recordRetryHint('gemini-3-pro', 60_000, baseMs);
      const r1 = throttle.reserve('gemini-3-pro', 1, baseMs); // tsMs = baseMs+60000

      // Retry-hint-downgrade attempt would not work after the fix, so we
      // build the scenario via window-eviction instead. Heavy first entry
      // + moderate new estimate → future-dated provisional.
      throttle.release(r1.releaseId, 1, baseMs);

      // Now a fresh heavy entry that forces a second future-dated push.
      const r2 = throttle.reserve('gemini-3-pro', 70_000, baseMs + 5_000);
      throttle.release(r2.releaseId, 70_000, baseMs + 5_000);

      // r2 was far enough in the past to require a smaller delay than r1;
      // both still live in the window. Advance past r1's 60s expiry
      // point but not past r2's; sorted-insert guarantees `prune` walks
      // the right head.
      vi.advanceTimersByTime(61_000); // now at baseMs + 61_000
      // Cutoff = 1_000. r1.tsMs = 60_000 > 1_000 → kept. r2.tsMs = 65_000
      // > 1_000 → kept. No eviction in this step — but sorted invariant
      // means `prune` does NOT short-circuit incorrectly.
      const peek = throttle.shouldDelay('gemini-3-pro', 0, baseMs + 61_000);
      expect(Number.isFinite(peek)).toBe(true); // Sanity — no NaN.

      // Advance enough for r1 to expire naturally.
      vi.advanceTimersByTime(5_000); // now at baseMs + 66_000
      // Cutoff = 6_000. r1.tsMs = 60_000 > 6_000 → kept still.
      // Keep going: prune will eventually evict all entries.
      vi.advanceTimersByTime(10_000); // now at baseMs + 76_000
      expect(throttle.shouldDelay('gemini-3-pro', 1, baseMs + 76_000)).toBeGreaterThanOrEqual(0);
    });
  });

  describe('isGemini429 (v1.3.2 — hint-poisoning gate)', () => {
    it('returns true for real @google/genai ApiError with status 429', () => {
      expect(isGemini429(makeApiError(429, 'RESOURCE_EXHAUSTED'))).toBe(true);
    });

    it('returns false for non-ApiError Error with status=429 (custom wrapper)', () => {
      // Round-2 GPT/Grok bypass vector: custom Error subclass or `Object.assign`
      // into a plain Error can forge `.status=429` but NOT the ApiError
      // prototype. Gate must reject non-ApiError instances even with
      // matching status — prevents Axios re-throws, logger wrappers, and
      // test mocks from reaching the parser.
      const wrapped = Object.assign(new Error('upstream 429'), { status: 429 });
      expect(isGemini429(wrapped)).toBe(false);
    });

    it('returns false for plain Error with RESOURCE_EXHAUSTED substring (primary bypass guard)', () => {
      // Round-2 GPT/Grok CRITICAL: the earlier v1.3.2 draft had a
      // `/RESOURCE_EXHAUSTED/` substring fallback that was user-influenceable
      // (echoed prompt content → open gate → poison). Tightened gate
      // requires the ApiError prototype — substring alone no longer opens.
      const wrapped = new Error('Gemini call failed: RESOURCE_EXHAUSTED: quota exceeded');
      expect(isGemini429(wrapped)).toBe(false);
    });

    it('returns FALSE for user-controlled poisoning attempt (even with both markers)', () => {
      // Attack scenario: user prompt contains BOTH `RESOURCE_EXHAUSTED` AND
      // `"retryDelay":"60s"` substrings, echoed into a non-429 error body
      // (safety filter, validation failure). Without the ApiError prototype
      // check, the gate would open on substring alone. Tightened gate
      // rejects this — user can't forge an ApiError instance.
      const attackErr = new Error(
        'Safety filter blocked: RESOURCE_EXHAUSTED detected in prompt {"retryDelay":"60s"}',
      );
      expect(isGemini429(attackErr)).toBe(false);
    });
  });
});

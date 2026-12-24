/** The manifest and TTL-watcher stubs a mocked `ToolContext` carries in the tool integration tests. */

import { vi } from 'vitest';
import type { ToolContext } from '../../src/tools/registry.js';

/** A manifest that reserves budget id 1 and has no stored files. */
export function stubManifest(): ToolContext['manifest'] {
  return {
    reserveBudget: vi.fn().mockReturnValue({ id: 1 }),
    finalizeBudgetReservation: vi.fn(),
    cancelBudgetReservation: vi.fn(),
    insertUsageMetric: vi.fn(),
    getFiles: vi.fn(() => []),
  } as unknown as ToolContext['manifest'];
}

export function stubTtlWatcher(): ToolContext['ttlWatcher'] {
  return { markHot: vi.fn(), keepAlive: vi.fn() } as unknown as ToolContext['ttlWatcher'];
}

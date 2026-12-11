import type { PoolRollingUpdateRecoveryRun } from '@vates/types'

export function createRollingUpdateRun(
  overrides: Partial<PoolRollingUpdateRecoveryRun> = {}
): PoolRollingUpdateRecoveryRun {
  return {
    runId: 'run-1',
    poolId: 'pool-789' as PoolRollingUpdateRecoveryRun['poolId'],
    status: 'failed',
    startedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    resumable: true,
    hosts: {},
    lastError: null,
    haltedPinnedVms: {},
    vmConflicts: [],
    operatorChanges: [],
    unrestoredItems: [],
    ...overrides,
  }
}

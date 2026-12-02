import { createHostStats } from '@/test/create-host-stats.ts'
import type { XoHost } from '@vates/types'
import type { XapiHostStats, XapiPoolStats } from '@vates/types/common'

type PoolStatsEntry = Partial<XapiHostStats> | { error: Record<string, unknown> }

/**
 * Builds an `XapiPoolStats` from one entry per host. A `Partial<XapiHostStats>`
 * entry goes through {@link createHostStats}; an `{ error }` entry models a host
 * whose stats the pool could not fetch, which the API reports in place of them.
 */
export function createPoolStats(hosts: Record<string, PoolStatsEntry> = {}): XapiPoolStats {
  return Object.fromEntries(
    Object.entries(hosts).map(([hostId, entry]) => [
      hostId as XoHost['id'],
      'error' in entry ? entry : createHostStats(entry),
    ])
  )
}

// The stats of a pool whose host reports its memory only, without free memory
export const POOL_STATS_WITH_MEMORY_ONLY = createPoolStats({ 'host-1': { stats: { memory: [2048, 4096] } } })

// The entry of a host whose stats the pool could not fetch
export const FAILED_HOST_STATS = { error: { code: 'boom' } }

// The pool stats no pool chart card can plot, keyed by what they lack, as the end of a test name
export const POOL_STATS_WITHOUT_SAMPLES = {
  'for a pool without host': createPoolStats(),
  'when the stats of every host failed': createPoolStats({ 'host-1': FAILED_HOST_STATS }),
}

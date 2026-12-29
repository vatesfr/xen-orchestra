import { fetchGet } from '@/shared/utils/fetch.util.ts'

const topologies = ['unknown', 'uplink', 'configuration', 'local', 'private'] as const
export type StrictAdmissionSnapshot = {
  migration?: { topology: (typeof topologies)[number]; blockedVifs: number }
  networkId: string
  poolId: string
  total: number
  inherited: number
  excluded: number
  eligible: boolean
  blockers: { id: string; mode: 'locked' | 'unlocked' | 'unknown' }[]
}

// A missing or inconsistent part of a response must never look like a check
// that found no blockers. The server checks XAPI membership in both directions.
export async function checkVifLocking(poolId: string, networkId: string) {
  const snapshot = await fetchGet<StrictAdmissionSnapshot>(
    `plugins/vdf/pools/${encodeURIComponent(poolId)}/networks/${encodeURIComponent(networkId)}/strict_admission`
  )
  const { total, inherited, excluded, eligible, blockers, migration } = snapshot

  if (
    snapshot.poolId !== poolId ||
    snapshot.networkId !== networkId ||
    ![total, inherited, excluded].every(n => Number.isSafeInteger(n) && n >= 0) ||
    !Array.isArray(blockers) ||
    total !== inherited + excluded + blockers.length ||
    eligible !== (blockers.length === 0) ||
    (migration !== undefined &&
      (migration === null ||
        !topologies.includes(migration.topology) ||
        !Number.isSafeInteger(migration.blockedVifs) ||
        migration.blockedVifs < total - inherited ||
        migration.blockedVifs > total)) ||
    !blockers.every(
      ({ id, mode }) => typeof id === 'string' && id.trim() && ['locked', 'unlocked', 'unknown'].includes(mode)
    ) ||
    new Set(blockers.map(({ id }) => id)).size !== blockers.length
  ) {
    throw new Error('Invalid strict admission preflight response')
  }

  return snapshot
}

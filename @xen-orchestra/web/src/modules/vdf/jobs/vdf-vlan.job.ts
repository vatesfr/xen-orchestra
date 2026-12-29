import { fetchGet, fetchPost } from '@/shared/utils/fetch.util.ts'

const states = ['unavailable', 'idle', 'reload', 'drift', 'retiring', 'cleanup', 'link', 'configured'] as const
export type VlanReport = {
  networkId: string
  poolId: string
  hosts: {
    id: string
    name: string
    state: (typeof states)[number]
    digest?: string
    busy?: boolean
    shared?: boolean
    vlan?: number
    guests?: number
  }[]
  consistent: boolean
  canStage: boolean
  canRemove: boolean
}

const path = (poolId: string, networkId: string) =>
  `plugins/vdf/pools/${encodeURIComponent(poolId)}/networks/${encodeURIComponent(networkId)}/data_admission`

export async function inspectVlan(poolId: string, networkId: string) {
  const report = await fetchGet<VlanReport>(path(poolId, networkId))
  const { hosts, consistent, canStage, canRemove } = report
  if (
    report.poolId !== poolId ||
    report.networkId !== networkId ||
    ![consistent, canStage, canRemove].every(v => typeof v === 'boolean') ||
    !Array.isArray(hosts) ||
    !hosts.length ||
    new Set(hosts.map(h => h.id)).size !== hosts.length ||
    hosts.some(
      h =>
        typeof h.id !== 'string' ||
        !h.id ||
        typeof h.name !== 'string' ||
        !states.includes(h.state) ||
        (h.state !== 'unavailable' &&
          (typeof h.digest !== 'string' ||
            !/^[0-9a-f]{64}$/.test(h.digest) ||
            typeof h.busy !== 'boolean' ||
            typeof h.shared !== 'boolean' ||
            !Number.isInteger(h.vlan) ||
            h.vlan! < 1 ||
            h.vlan! > 4094 ||
            !Number.isSafeInteger(h.guests) ||
            h.guests! < 0))
    ) ||
    (consistent &&
      hosts.some(
        h =>
          h.state === 'unavailable' ||
          h.digest !== hosts[0].digest ||
          h.guests !== hosts[0].guests ||
          h.vlan !== hosts[0].vlan ||
          h.shared !== hosts[0].shared
      )) ||
    ((canStage || canRemove) && (!consistent || hosts.some(h => h.busy || !h.shared || h.state === 'drift'))) ||
    (canStage &&
      (!hosts.some(h => h.state === 'idle') ||
        !hosts[0].guests ||
        hosts.some(h => !['idle', 'reload', 'configured'].includes(h.state))))
  ) {
    throw new Error('Invalid VLAN host inventory')
  }
  return report
}

export function prepareVlan(report: VlanReport, operation: 'stage-shared' | 'unstage') {
  if (!(operation === 'stage-shared' ? report.canStage : report.canRemove)) throw new Error('Recheck the pool')
  return fetchPost(path(report.poolId, report.networkId), {
    operation,
    digest: report.hosts[0].digest,
    members: JSON.stringify(report.hosts.map(h => [h.id, h.state])),
  })
}

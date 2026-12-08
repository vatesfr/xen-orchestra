import type { KubernetesStatus } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'

// Same order as the accents of `KubernetesStatus.vue`: success, info, warning, danger, muted
const KUBERNETES_STATUS_RANKS: Record<Exclude<KubernetesStatus, boolean>, number> = {
  available: 0,
  ready: 1,
  Running: 2,
  Provisioned: 3,
  schedulable: 4,
  yes: 5,
  Pending: 6,
  Provisioning: 7,
  Updating: 8,
  Deleting: 9,
  paused: 10,
  draining: 11,
  'not-available': 12,
  'not-ready': 13,
  Failed: 14,
  Deleted: 15,
  cordoned: 16,
  unknown: 17,
  Unknown: 18,
  no: 19,
}

export function getKubernetesStatusSortValue(status: KubernetesStatus) {
  if (typeof status === 'boolean') {
    return KUBERNETES_STATUS_RANKS[status ? 'yes' : 'no']
  }

  return KUBERNETES_STATUS_RANKS[status]
}

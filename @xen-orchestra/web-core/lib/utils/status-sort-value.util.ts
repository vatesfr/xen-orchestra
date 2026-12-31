import type { Status } from '@core/components/status/VtsStatus.vue'

const STATUS_RANKS: Record<Exclude<Status, boolean>, number> = {
  success: 0,
  connected: 1,
  enabled: 2,
  'at-least-one-enabled': 3,
  allow: 4,
  pending: 5,
  connecting: 6,
  disconnecting: 7,
  'partially-connected': 8,
  'disconnected-from-physical-device': 9,
  skipped: 10,
  interrupted: 11,
  failure: 12,
  'unable-to-connect': 13,
  'unable-to-connect-to-the-pool': 14,
  'physically-disconnected': 15,
  disconnected: 16,
  drop: 17,
  disabled: 18,
}

export function getStatusSortValue(status: Status | undefined) {
  if (status === undefined) {
    return NaN
  }

  if (typeof status === 'boolean') {
    return STATUS_RANKS[status ? 'enabled' : 'disabled']
  }

  return STATUS_RANKS[status]
}

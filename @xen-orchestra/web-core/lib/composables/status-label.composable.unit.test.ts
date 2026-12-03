import type { Status } from '@core/components/status/VtsStatus.vue'
import { useStatusLabel } from '@core/composables/status-label.composable.ts'
import { t } from '@core-test/i18n.ts'
import { mountComposable } from '@core-test/mount-composable.ts'

function mountStatusLabel() {
  return mountComposable(() => useStatusLabel()).wrapper.vm
}

describe('getStatusLabel', () => {
  it.each([
    { status: 'connected' as const, label: 'connected' },
    { status: 'pending' as const, label: 'in-progress' },
    { status: 'physically-disconnected' as const, label: 'disconnected-from-physical-device' },
    { status: true, label: 'enabled' },
    { status: false, label: 'disabled' },
  ])('labels the $status status', ({ status, label }) => {
    expect(mountStatusLabel().getStatusLabel(status)).toBe(t(label))
  })
})

describe('compareStatuses', () => {
  it('orders the statuses by their label', () => {
    const statuses: Status[] = ['connected', 'partially-connected', 'physically-disconnected']

    expect(statuses.sort(mountStatusLabel().compareStatuses)).toEqual([
      'connected',
      'physically-disconnected',
      'partially-connected',
    ])
  })
})

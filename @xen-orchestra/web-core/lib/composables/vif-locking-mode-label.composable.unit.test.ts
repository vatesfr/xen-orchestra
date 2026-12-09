import { useVifLockingModeLabel } from '@core/composables/vif-locking-mode-label.composable.ts'
import { t } from '@core-test/i18n.ts'
import { mountComposable } from '@core-test/mount-composable.ts'
import { VIF_LOCKING_MODE } from '@vates/types'

function mountLockingModeLabel() {
  return mountComposable(() => useVifLockingModeLabel()).wrapper.vm
}

describe('getLockingModeLabel', () => {
  it.each([
    { lockingMode: VIF_LOCKING_MODE.DISABLED, label: 'disabled' },
    { lockingMode: VIF_LOCKING_MODE.LOCKED, label: 'locked' },
    { lockingMode: VIF_LOCKING_MODE.NETWORK_DEFAULT, label: 'network-default' },
    { lockingMode: VIF_LOCKING_MODE.UNLOCKED, label: 'unlocked' },
  ])('labels the $lockingMode locking mode', ({ lockingMode, label }) => {
    expect(mountLockingModeLabel().getLockingModeLabel(lockingMode)).toBe(t(label))
  })

  it('labels an unknown locking mode as the network default', () => {
    expect(mountLockingModeLabel().getLockingModeLabel(undefined)).toBe(t('network-default'))
  })
})

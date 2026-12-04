import { useVifLockingModeLabel, useVifLockingModeLabels } from '@core/composables/vif-locking-mode-label.composable.ts'
import { t } from '@core-test/i18n.ts'
import { mountComposable } from '@core-test/mount-composable.ts'
import { VIF_LOCKING_MODE } from '@vates/types'
import { ref } from 'vue'

function mountLockingModeLabels() {
  return mountComposable(() => useVifLockingModeLabels()).wrapper.vm
}

describe('getLockingModeLabel', () => {
  it.each([
    { lockingMode: VIF_LOCKING_MODE.DISABLED, label: 'disabled' },
    { lockingMode: VIF_LOCKING_MODE.LOCKED, label: 'locked' },
    { lockingMode: VIF_LOCKING_MODE.NETWORK_DEFAULT, label: 'network-default' },
    { lockingMode: VIF_LOCKING_MODE.UNLOCKED, label: 'unlocked' },
  ])('labels the $lockingMode locking mode', ({ lockingMode, label }) => {
    expect(mountLockingModeLabels().getLockingModeLabel(lockingMode)).toBe(t(label))
  })

  it('labels an unknown locking mode as the network default', () => {
    expect(mountLockingModeLabels().getLockingModeLabel(undefined)).toBe(t('network-default'))
  })
})

describe('compareLockingModes', () => {
  it('orders the locking modes by their label', () => {
    const lockingModes = [VIF_LOCKING_MODE.UNLOCKED, VIF_LOCKING_MODE.NETWORK_DEFAULT, VIF_LOCKING_MODE.LOCKED]

    expect(lockingModes.sort(mountLockingModeLabels().compareLockingModes)).toEqual([
      VIF_LOCKING_MODE.LOCKED,
      VIF_LOCKING_MODE.NETWORK_DEFAULT,
      VIF_LOCKING_MODE.UNLOCKED,
    ])
  })
})

describe('useVifLockingModeLabel', () => {
  it('follows the changes of the locking mode', () => {
    const lockingMode = ref<VIF_LOCKING_MODE>(VIF_LOCKING_MODE.LOCKED)
    const { wrapper } = mountComposable(() => ({ label: useVifLockingModeLabel(lockingMode) }))

    lockingMode.value = VIF_LOCKING_MODE.UNLOCKED

    expect(wrapper.vm.label).toBe(t('unlocked'))
  })
})

import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import {
  VM_BULK_POWER_STATE_ACTIONS,
  type VmBulkPowerStateOperation,
} from '@/modules/vm/utils/vm-bulk-power-state-action.util.ts'
import { getVmSkipReason, type SkippedVm, type VmSkipReason } from '@/modules/vm/utils/xo-vm.util.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export type VmPowerStateTargets = ReturnType<typeof useVmPowerStateTargets>

export function useVmPowerStateTargets(rawVms: MaybeRefOrGetter<FrontXoVm[]>, operation: VmBulkPowerStateOperation) {
  const vms = toComputed(rawVms)

  const { t } = useI18n()

  const { getOperation = () => operation, blockedReasonKey } = VM_BULK_POWER_STATE_ACTIONS[operation]

  const partition = computed(() => {
    const targetedVms: FrontXoVm[] = []
    const skippedVms: SkippedVm[] = []

    for (const vm of vms.value) {
      const reason = getVmSkipReason(vm, getOperation(vm))

      if (reason === undefined) {
        targetedVms.push(vm)
      } else {
        skippedVms.push({ vm, reason })
      }
    }

    return { targetedVms, skippedVms }
  })

  const targetedVms = computed(() => partition.value.targetedVms)

  const skippedVms = computed(() => partition.value.skippedVms)

  const skipReasons = computed(() => new Set(skippedVms.value.map(({ reason }) => reason)))

  function getSkipReasonLabel(reason: VmSkipReason) {
    switch (reason) {
      case 'power-state':
        return t('vm-skip-reason:power-state')
      case 'blocked':
        return t(blockedReasonKey)
      case 'guest-tools':
        return t('vm-tools-missing')
    }
  }

  function getHint(errorMessage: string | undefined) {
    if (targetedVms.value.length > 0) {
      return errorMessage
    }

    if (skipReasons.value.has('guest-tools')) {
      return getSkipReasonLabel('guest-tools')
    }

    if (skipReasons.value.has('blocked')) {
      return getSkipReasonLabel('blocked')
    }

    return errorMessage
  }

  return { operation, targetedVms, skippedVms, getSkipReasonLabel, getHint }
}

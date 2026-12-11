import type { VmPowerStateTargets } from '@/modules/vm/composables/use-vm-power-state-targets.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { VM_BULK_POWER_STATE_ACTIONS } from '@/modules/vm/utils/vm-bulk-power-state-action.util.ts'
import { VM_SKIP_REASONS, type VmSkipReason } from '@/modules/vm/utils/xo-vm.util.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { countBy } from 'lodash-es'
import { useI18n } from 'vue-i18n'

const SUMMARY_KEY_BY_SKIP_REASON: Record<VmSkipReason, string> = {
  'power-state': 'n-vms-not-in-compatible-power-state',
  blocked: 'n-vms-protected-against-action',
  'guest-tools': 'n-vms-missing-vm-tools',
}

export function useVmPartialPowerStateDrawer() {
  const { t } = useI18n()

  const { open } = useOverlay({
    component: () => import('@/modules/vm/components/drawer/VmPartialActionDrawer.vue'),
    events: {
      onConfirm: true,
      onCancel: true,
    },
  })

  function openPartialPowerStateDrawer(
    { operation, targetedVms, skippedVms, getSkipReasonLabel }: VmPowerStateTargets,
    onConfirm: () => void
  ) {
    const { titleKey, summaryKey, confirmLabelKey } = VM_BULK_POWER_STATE_ACTIONS[operation]

    const targetedCount = targetedVms.value.length

    const countByReason = countBy(skippedVms.value, 'reason')

    const reasonByVm = new Map(skippedVms.value.map(({ vm, reason }) => [vm.id, reason]))

    const skipSummary = VM_SKIP_REASONS.filter(reason => countByReason[reason] !== undefined).map(reason =>
      t(SUMMARY_KEY_BY_SKIP_REASON[reason], { n: countByReason[reason] })
    )

    return open({
      props: {
        title: t(titleKey),
        summary: [...skipSummary, t(summaryKey, { n: targetedCount, total: targetedCount + skippedVms.value.length })],
        actionableVms: targetedVms.value,
        blockedVms: skippedVms.value.map(({ vm }) => vm),
        actionableLabel: t('ready-vms'),
        blockedLabel: t('skipped-vms'),
        confirmLabel: t(confirmLabelKey, { n: targetedCount }),
        getBlockedReason: (vm: FrontXoVm) => {
          const reason = reasonByVm.get(vm.id)

          return reason === undefined ? undefined : getSkipReasonLabel(reason)
        },
      },
      events: {
        onConfirm,
      },
    })
  }

  return {
    openPartialPowerStateDrawer,
  }
}

import { useVmForceRebootJob } from '@/jobs/vm-force-reboot.job.ts'
import { useVmForceShutdownJob } from '@/jobs/vm-force-shutdown.job.ts'
import { useVmPauseJob } from '@/jobs/vm-pause.job.ts'
import { useVmRebootJob } from '@/jobs/vm-reboot.job.ts'
import { useVmResumeJob } from '@/jobs/vm-resume.job.ts'
import { useVmShutdownJob } from '@/jobs/vm-shutdown.job.ts'
import { useVmStartJob } from '@/jobs/vm-start.job.ts'
import { useVmSuspendJob } from '@/jobs/vm-suspend.job.ts'
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { useVmActionModal } from '@/modules/vm/composables/vm-action-modal.composable.ts'
import {
  areVmToolsDetected,
  getVmsAllowingPowerStateAction,
  type VmPowerStateAction,
} from '@/modules/vm/utils/vm.util.ts'
import { useVmGuestMetricsStore } from '@/stores/xen-api/vm-guest-metrics.store.ts'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import type { VmActions } from '@core/types/object.type.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'

export type VmPowerStateActionItem = LeafActionItem & {
  areGuestToolsMissing?: boolean
}

const GUEST_TOOLS_ACTIONS: VmPowerStateAction[] = ['suspend', 'reboot', 'shutdown']

export function useVmPowerStateActions(rawVms: MaybeRefOrGetter<XenApiVm[]>) {
  const vms = toComputed(rawVms)

  const { t } = useI18n()

  const { getByOpaqueRef: getGuestMetrics } = useVmGuestMetricsStore().subscribe()

  const { openVmActionModal } = useVmActionModal()

  function isVmMissingGuestToolsFor(vm: XenApiVm, action: VmPowerStateAction) {
    return GUEST_TOOLS_ACTIONS.includes(action) && !areVmToolsDetected(getGuestMetrics(vm.guest_metrics))
  }

  function useTargetedVms(action: VmPowerStateAction) {
    const candidateVms = computed(() => getVmsAllowingPowerStateAction(vms.value, action))

    const targetedVms = computed(() => candidateVms.value.filter(vm => !isVmMissingGuestToolsFor(vm, action)))

    const areGuestToolsMissing = computed(() => candidateVms.value.length > 0 && targetedVms.value.length === 0)

    const getHint = (errorMessage: string | undefined) =>
      areGuestToolsMissing.value ? t('vm-tools-missing') : errorMessage

    const confirmedVms = shallowRef<XenApiVm[]>([])

    return { targetedVms, confirmedVms, areGuestToolsMissing, getHint }
  }

  function openConfirmation(
    action: VmActions,
    { targetedVms, confirmedVms }: ReturnType<typeof useTargetedVms>,
    runOnConfirmedVms: () => void
  ) {
    confirmedVms.value = targetedVms.value

    openVmActionModal(action, confirmedVms.value, runOnConfirmedVms)
  }

  const startableVms = useTargetedVms('start')
  const pausableVms = useTargetedVms('pause')
  const suspendableVms = useTargetedVms('suspend')
  const resumableVms = useTargetedVms('resume')
  const rebootableVms = useTargetedVms('reboot')
  const forceRebootableVms = useTargetedVms('force-reboot')
  const shutdownableVms = useTargetedVms('shutdown')
  const forceShutdownableVms = useTargetedVms('force-shutdown')

  const {
    run: startVms,
    canRun: canStartVms,
    isRunning: isStartingVms,
    errorMessage: startVmsErrorMessage,
  } = useVmStartJob(startableVms.targetedVms)

  const {
    run: pauseVms,
    canRun: canPauseVms,
    isRunning: isPausingVms,
    errorMessage: pauseVmsErrorMessage,
  } = useVmPauseJob(pausableVms.targetedVms)

  const {
    run: suspendVms,
    canRun: canSuspendVms,
    isRunning: isSuspendingVms,
    errorMessage: suspendVmsErrorMessage,
  } = useVmSuspendJob(suspendableVms.targetedVms)

  const {
    run: resumeVms,
    canRun: canResumeVms,
    isRunning: isResumingVms,
    errorMessage: resumeVmsErrorMessage,
  } = useVmResumeJob(resumableVms.targetedVms)

  const {
    canRun: canRebootVms,
    isRunning: isRebootingVms,
    errorMessage: rebootVmsErrorMessage,
  } = useVmRebootJob(rebootableVms.targetedVms)

  const {
    canRun: canForceRebootVms,
    isRunning: isForceRebootingVms,
    errorMessage: forceRebootVmsErrorMessage,
  } = useVmForceRebootJob(forceRebootableVms.targetedVms)

  const {
    canRun: canShutdownVms,
    isRunning: isShuttingDownVms,
    errorMessage: shutdownVmsErrorMessage,
  } = useVmShutdownJob(shutdownableVms.targetedVms)

  const {
    canRun: canForceShutdownVms,
    isRunning: isForceShuttingDownVms,
    errorMessage: forceShutdownVmsErrorMessage,
  } = useVmForceShutdownJob(forceShutdownableVms.targetedVms)

  const { run: rebootConfirmedVms } = useVmRebootJob(rebootableVms.confirmedVms)
  const { run: forceRebootConfirmedVms } = useVmForceRebootJob(forceRebootableVms.confirmedVms)
  const { run: shutdownConfirmedVms } = useVmShutdownJob(shutdownableVms.confirmedVms)
  const { run: forceShutdownConfirmedVms } = useVmForceShutdownJob(forceShutdownableVms.confirmedVms)

  const actions = computed(
    (): Record<VmPowerStateAction, VmPowerStateActionItem> => ({
      start: {
        label: t('action:start'),
        icon: 'fa:play',
        onClick: () => startVms({ detached: true }),
        disabled: !canStartVms.value,
        busy: isStartingVms.value,
        hint: startVmsErrorMessage.value,
      },
      pause: {
        label: t('pause'),
        icon: 'fa:pause',
        onClick: () => pauseVms({ detached: true }),
        disabled: !canPauseVms.value,
        busy: isPausingVms.value,
        hint: pauseVmsErrorMessage.value,
      },
      resume: {
        label: t('action:resume'),
        icon: 'fa:play',
        onClick: () => resumeVms({ detached: true }),
        disabled: !canResumeVms.value,
        busy: isResumingVms.value,
        hint: resumeVmsErrorMessage.value,
      },
      suspend: {
        label: t('action:suspend'),
        icon: 'fa:moon',
        onClick: () => suspendVms({ detached: true }),
        disabled: !canSuspendVms.value,
        busy: isSuspendingVms.value,
        hint: suspendableVms.getHint(suspendVmsErrorMessage.value),
        areGuestToolsMissing: suspendableVms.areGuestToolsMissing.value,
      },
      reboot: {
        label: t('action:reboot'),
        icon: 'action:reboot',
        onClick: () => openConfirmation('reboot', rebootableVms, () => rebootConfirmedVms({ detached: true })),
        disabled: !canRebootVms.value,
        busy: isRebootingVms.value,
        hint: rebootableVms.getHint(rebootVmsErrorMessage.value),
        areGuestToolsMissing: rebootableVms.areGuestToolsMissing.value,
      },
      'force-reboot': {
        label: t('action:force-reboot'),
        icon: 'action:force-reboot',
        onClick: () =>
          openConfirmation('force-reboot', forceRebootableVms, () => forceRebootConfirmedVms({ detached: true })),
        disabled: !canForceRebootVms.value,
        busy: isForceRebootingVms.value,
        hint: forceRebootVmsErrorMessage.value,
      },
      shutdown: {
        label: t('action:shutdown'),
        icon: 'action:shutdown',
        onClick: () => openConfirmation('shutdown', shutdownableVms, () => shutdownConfirmedVms({ detached: true })),
        disabled: !canShutdownVms.value,
        busy: isShuttingDownVms.value,
        hint: shutdownableVms.getHint(shutdownVmsErrorMessage.value),
        areGuestToolsMissing: shutdownableVms.areGuestToolsMissing.value,
      },
      'force-shutdown': {
        label: t('action:force-shutdown'),
        icon: 'action:force-shutdown',
        onClick: () =>
          openConfirmation('force-shutdown', forceShutdownableVms, () => forceShutdownConfirmedVms({ detached: true })),
        disabled: !canForceShutdownVms.value,
        busy: isForceShuttingDownVms.value,
        hint: forceShutdownVmsErrorMessage.value,
      },
    })
  )

  return { actions }
}

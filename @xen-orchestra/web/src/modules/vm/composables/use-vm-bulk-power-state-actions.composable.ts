import { useVmActionModal } from '@/modules/vm/composables/use-vm-action-modal.composable.ts'
import { useVmPartialPowerStateDrawer } from '@/modules/vm/composables/use-vm-partial-power-state-drawer.composable.ts'
import {
  useVmPowerStateTargets,
  type VmPowerStateTargets,
} from '@/modules/vm/composables/use-vm-power-state-targets.composable.ts'
import { useVmResume } from '@/modules/vm/composables/use-vm-resume.composable.ts'
import { useXoVmForceRebootJob } from '@/modules/vm/jobs/xo-vm-force-reboot.job.ts'
import { useXoVmForceShutdownJob } from '@/modules/vm/jobs/xo-vm-force-shutdown.job.ts'
import { useXoVmPauseJob } from '@/modules/vm/jobs/xo-vm-pause.job.ts'
import { useXoVmRebootJob } from '@/modules/vm/jobs/xo-vm-reboot.job.ts'
import { useXoVmShutdownJob } from '@/modules/vm/jobs/xo-vm-shutdown.job.ts'
import { useXoVmStartJob } from '@/modules/vm/jobs/xo-vm-start.job.ts'
import { useXoVmSuspendJob } from '@/modules/vm/jobs/xo-vm-suspend.jobs.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import type { VmActions } from '@core/types/object.type.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { VM_OPERATIONS } from '@vates/types'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useVmBulkPowerStateActions(rawVms: MaybeRefOrGetter<FrontXoVm[]>) {
  const vms = toComputed(rawVms)

  const { t } = useI18n()

  const { openVmActionModal } = useVmActionModal()

  const { openPartialPowerStateDrawer } = useVmPartialPowerStateDrawer()

  function runOrExplainSkippedVms(targets: VmPowerStateTargets, run: () => unknown, onDrawerConfirm: () => void) {
    if (targets.skippedVms.value.length > 0) {
      return openPartialPowerStateDrawer(targets, onDrawerConfirm)
    }

    return run()
  }

  function confirmOrExplainSkippedVms(action: VmActions, targets: VmPowerStateTargets, onConfirm: () => void) {
    return runOrExplainSkippedVms(
      targets,
      () => openVmActionModal(action, targets.targetedVms.value, onConfirm),
      onConfirm
    )
  }

  const startTargets = useVmPowerStateTargets(vms, VM_OPERATIONS.START)
  const pauseTargets = useVmPowerStateTargets(vms, VM_OPERATIONS.PAUSE)
  const resumeTargets = useVmPowerStateTargets(vms, VM_OPERATIONS.RESUME)
  const suspendTargets = useVmPowerStateTargets(vms, VM_OPERATIONS.SUSPEND)
  const rebootTargets = useVmPowerStateTargets(vms, VM_OPERATIONS.CLEAN_REBOOT)
  const forceRebootTargets = useVmPowerStateTargets(vms, VM_OPERATIONS.HARD_REBOOT)
  const shutdownTargets = useVmPowerStateTargets(vms, VM_OPERATIONS.CLEAN_SHUTDOWN)
  const forceShutdownTargets = useVmPowerStateTargets(vms, VM_OPERATIONS.HARD_SHUTDOWN)

  const {
    run: startVms,
    canRun: canStartVms,
    isRunning: isStartingVms,
    errorMessage: startVmsErrorMessage,
  } = useXoVmStartJob(startTargets.targetedVms)

  const {
    run: pauseVms,
    canRun: canPauseVms,
    isRunning: isPausingVms,
    errorMessage: pauseVmsErrorMessage,
  } = useXoVmPauseJob(pauseTargets.targetedVms)

  const { resumeVms, canResumeVms, isResumingVms, resumeVmsErrorMessage } = useVmResume(resumeTargets.targetedVms)

  const {
    run: suspendVms,
    canRun: canSuspendVms,
    isRunning: isSuspendingVms,
    errorMessage: suspendVmsErrorMessage,
  } = useXoVmSuspendJob(suspendTargets.targetedVms)

  const {
    run: rebootVms,
    canRun: canRebootVms,
    isRunning: isRebootingVms,
    errorMessage: rebootVmsErrorMessage,
  } = useXoVmRebootJob(rebootTargets.targetedVms)

  const {
    run: forceRebootVms,
    canRun: canForceRebootVms,
    isRunning: isForceRebootingVms,
    errorMessage: forceRebootVmsErrorMessage,
  } = useXoVmForceRebootJob(forceRebootTargets.targetedVms)

  const {
    run: shutdownVms,
    canRun: canShutdownVms,
    isRunning: isShuttingDownVms,
    errorMessage: shutdownVmsErrorMessage,
  } = useXoVmShutdownJob(shutdownTargets.targetedVms)

  const {
    run: forceShutdownVms,
    canRun: canForceShutdownVms,
    isRunning: isForceShuttingDownVms,
    errorMessage: forceShutdownVmsErrorMessage,
  } = useXoVmForceShutdownJob(forceShutdownTargets.targetedVms)

  const powerStateActions = computed((): LeafActionItem[] => [
    {
      label: t('action:start'),
      icon: 'fa:play',
      onClick: () =>
        runOrExplainSkippedVms(
          startTargets,
          () => startVms(),
          () => startVms({ detached: true })
        ),
      disabled: !canStartVms.value,
      busy: isStartingVms.value,
      hint: startTargets.getHint(startVmsErrorMessage.value),
    },
    {
      label: t('pause'),
      icon: 'fa:pause',
      onClick: () =>
        runOrExplainSkippedVms(
          pauseTargets,
          () => pauseVms(),
          () => pauseVms({ detached: true })
        ),
      disabled: !canPauseVms.value,
      busy: isPausingVms.value,
      hint: pauseTargets.getHint(pauseVmsErrorMessage.value),
    },
    {
      label: t('action:resume'),
      icon: 'fa:play',
      onClick: () =>
        runOrExplainSkippedVms(
          resumeTargets,
          () => resumeVms(),
          () => resumeVms()
        ),
      disabled: !canResumeVms.value,
      busy: isResumingVms.value,
      hint: resumeTargets.getHint(resumeVmsErrorMessage.value),
    },
    {
      label: t('action:suspend'),
      icon: 'fa:moon',
      onClick: () =>
        runOrExplainSkippedVms(
          suspendTargets,
          () => suspendVms(),
          () => suspendVms({ detached: true })
        ),
      disabled: !canSuspendVms.value,
      busy: isSuspendingVms.value,
      hint: suspendTargets.getHint(suspendVmsErrorMessage.value),
    },
    {
      label: t('action:reboot'),
      icon: 'action:reboot',
      onClick: () => confirmOrExplainSkippedVms('reboot', rebootTargets, () => rebootVms({ detached: true })),
      disabled: !canRebootVms.value,
      busy: isRebootingVms.value,
      hint: rebootTargets.getHint(rebootVmsErrorMessage.value),
    },
    {
      label: t('action:force-reboot'),
      icon: 'action:force-reboot',
      onClick: () =>
        confirmOrExplainSkippedVms('force-reboot', forceRebootTargets, () => forceRebootVms({ detached: true })),
      disabled: !canForceRebootVms.value,
      busy: isForceRebootingVms.value,
      hint: forceRebootTargets.getHint(forceRebootVmsErrorMessage.value),
    },
    {
      label: t('action:shutdown'),
      icon: 'action:shutdown',
      onClick: () => confirmOrExplainSkippedVms('shutdown', shutdownTargets, () => shutdownVms({ detached: true })),
      disabled: !canShutdownVms.value,
      busy: isShuttingDownVms.value,
      hint: shutdownTargets.getHint(shutdownVmsErrorMessage.value),
    },
    {
      label: t('action:force-shutdown'),
      icon: 'action:force-shutdown',
      onClick: () =>
        confirmOrExplainSkippedVms('force-shutdown', forceShutdownTargets, () => forceShutdownVms({ detached: true })),
      disabled: !canForceShutdownVms.value,
      busy: isForceShuttingDownVms.value,
      hint: forceShutdownTargets.getHint(forceShutdownVmsErrorMessage.value),
    },
  ])

  return {
    powerStateActions,
  }
}
